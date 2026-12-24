"""3D buildings for the public-data map patches (see photo_patches.py; run that first).

Reads every building in a patch from Overture Maps (only the parts of the dataset that cover the
patch, with HTTP range requests), and writes them as 3D Tiles:

  <out>/<CODE>/b/tileset.json
  <out>/<CODE>/b/L1_<i>_<j>.glb   big or tall buildings, 4 km squares, seen from far away
  <out>/<CODE>/b/L2_<i>_<j>.glb   everything else, 1 km squares, loaded when you get close
  <out>/<CODE>/tall.bin.gz        buildings 15 m or taller, for the game's crash checks

Each building is its real footprint pushed up to its height (from OpenStreetMap / Overture when
known, otherwise a guess from its size), standing on the lowest ground under it. Buildings that
OpenStreetMap maps in parts (setbacks, towers, spires) are drawn part by part. Roofs follow the
mapped shape (gabled, hipped, pyramid, dome), and small houses get a pitched roof when nothing is
known; flat roofs take their colour from the aerial photo. Walls use repeating window textures
(photo_shapes.py / photo_textures.py) picked by building type, tinted by the mapped facade colour
or a likely one, with simple sun shading baked in (the game draws them unlit). Geometry is
Draco-compressed.

Usage: python scripts/world/photo_buildings.py <out> [CODE ...] [--release 2026-11-18.0]
Run photo_textures.py too (the wall textures every tile points at).
Needs: pyarrow, requests, shapely, DracoPy, mapbox_earcut, numpy, pillow.
"""

import gzip
import json
import math
import struct
import sys
import time
import zlib
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import DracoPy
import numpy as np
import pyarrow.parquet as pq
import shapely
from PIL import Image
from shapely import wkb

sys.path.insert(0, str(Path(__file__).resolve().parent))
import airport_buildings as ab  # noqa: E402  (Overture range reader)
from photo_patches import PATCHES, Z_OUTER, tile_xy  # noqa: E402
import photo_landmarks as landmarks  # noqa: E402
import photo_shapes as shapes  # noqa: E402

RELEASE = "2026-11-18.0"
MIN_AREA = 25.0  # m²: skip sheds
BIG_H, BIG_AREA = 25.0, 2500.0
L1_M, L2_M = 4000.0, 1000.0
TALL_M = 15.0
ROOF_PHOTO_MAX_H = 40.0  # m: taller buildings lean in the photos, so their roofs keep one colour
# Plain roof colours for houses whose photo shows tree tops instead of the roof.
ROOF_GREYS = [(92, 92, 96), (118, 112, 106), (78, 80, 86), (128, 122, 116), (104, 86, 76)]

A_WGS = 6378137.0
E2 = 6.69437999014e-3


def ecef(lon, lat, h):
    lo, la = np.radians(lon), np.radians(lat)
    N = A_WGS / np.sqrt(1 - E2 * np.sin(la) ** 2)
    return np.stack([(N + h) * np.cos(la) * np.cos(lo), (N + h) * np.cos(la) * np.sin(lo), (N * (1 - E2) + h) * np.sin(la)], -1)


def enu_frame(lon, lat, h):
    """4x4 matrix (column-major list) from east-north-up metres at a point to Earth-centred XYZ."""
    lo, la = math.radians(lon), math.radians(lat)
    e = np.array([-math.sin(lo), math.cos(lo), 0])
    n = np.array([-math.sin(la) * math.cos(lo), -math.sin(la) * math.sin(lo), math.cos(la)])
    u = np.array([math.cos(la) * math.cos(lo), math.cos(la) * math.sin(lo), math.sin(la)])
    o = ecef(lon, lat, h)
    m = np.eye(4)
    m[:3, 0], m[:3, 1], m[:3, 2], m[:3, 3] = e, n, u, o
    return m


class Dem:
    def __init__(self, folder, grid):
        self.g = grid
        raw = np.frombuffer(gzip.decompress((folder / "dem.bin.gz").read_bytes()), "<i2").reshape(grid["height"], grid["width"])
        self.h = np.cumsum(raw.astype(np.int32), axis=1).astype(np.float32)

    def at(self, lon, lat):
        g = self.g
        x = np.clip((np.asarray(lon) - g["west"]) / g["stepLon"], 0, g["width"] - 1.001)
        y = np.clip((g["north"] - np.asarray(lat)) / g["stepLat"], 0, g["height"] - 1.001)
        x0, y0 = np.floor(x).astype(int), np.floor(y).astype(int)
        fx, fy = x - x0, y - y0
        h = self.h
        return (h[y0, x0] * (1 - fx) + h[y0, x0 + 1] * fx) * (1 - fy) + (h[y0 + 1, x0] * (1 - fx) + h[y0 + 1, x0 + 1] * fx) * fy


class Photo:
    """Roof colours from the patch's own photo tiles (zoom Z_OUTER, about 1.9 m per pixel)."""

    def __init__(self, folder):
        self.folder = folder
        self.cache = {}

    def colour(self, lon, lat):
        fx, fy = tile_xy(lon, lat, Z_OUTER)
        x, y = int(fx), int(fy)
        key = (x, y)
        if key not in self.cache:
            f = self.folder / "_raw" / str(Z_OUTER) / str(x) / f"{y}.jpg"
            self.cache[key] = np.asarray(Image.open(f).convert("RGB"), np.float32) if f.exists() else None
        im = self.cache[key]
        if im is None:
            return np.array([150, 148, 145], np.float32)
        px, py = int((fx - x) * 512), int((fy - y) * 512)
        patch = im[max(0, py - 2) : py + 3, max(0, px - 2) : px + 3].reshape(-1, 3)
        return np.median(patch, axis=0)


def guess_height(area, row):
    h = ab.height_of(row)
    if h:
        return h
    if area < 150:
        return 7.0
    if area < 600:
        return 9.0
    if area < 3000:
        return 11.0
    return 13.0


COLS = ["id", "geometry", "bbox", "height", "num_floors", "class", "subtype", "min_height", "is_underground", "has_parts",
        "roof_shape", "roof_height", "facade_color", "facade_material", "roof_color", "building_id"]


def scan_retry(kv, box):
    """Which row groups of an Overture file cover the box, retrying a flaky connection."""
    for attempt in range(5):
        try:
            return ab.scan_file(kv[0], kv[1], [box])
        except Exception:  # noqa: BLE001
            time.sleep(2 + attempt * 3)
    return ab.scan_file(kv[0], kv[1], [box])


def read_rows(box, kind="building"):
    files = ab.list_files(RELEASE, kind)
    with ThreadPoolExecutor(8) as ex:
        scans = list(ex.map(lambda kv: scan_retry(kv, box), files))
    hits = [(k, s, w) for k, s, w in scans if w]
    print(f"  {kind}: {sum(len(w) for _, _, w in hits)} row groups in {len(hits)} files", flush=True)
    out = []

    def read(hit):
        key, size, rgs = hit
        pf = pq.ParquetFile(ab.RangeFile(f"{ab.BUCKET}/{key}", size))
        have = set(pf.schema_arrow.names)
        res = []
        for rg in rgs:
            t = pf.read_row_group(rg, columns=[c for c in COLS if c in have])
            for row in t.to_pylist():
                bb = row["bbox"]
                cx, cy = (bb["xmin"] + bb["xmax"]) / 2, (bb["ymin"] + bb["ymax"]) / 2
                if box[0] < cx < box[2] and box[1] < cy < box[3] and not row.get("is_underground"):
                    res.append(row)
        return res

    with ThreadPoolExecutor(8) as ex:
        for rows in ex.map(read, hits):
            out += rows
    return out


def write_glb(path, pieces, centre):
    """Draco-compressed glTF in the tile's own east-north-up frame (glTF is y-up). One primitive per
    material: "roof" (vertex colours only) and each wall texture (vertex colours tint the texture,
    which the map host serves from tex/)."""
    lon0, lat0, h0 = centre
    frame = enu_frame(lon0, lat0, h0)
    bufs, prims, accessors, views, materials, images, textures = [], [], [], [], [], [], []
    off = 0
    webp = False
    for mat, (v, cols, faces, uv) in sorted(pieces.items(), key=lambda kv: kv[0] != "roof"):
        p = ecef(v[:, 0], v[:, 1], v[:, 2]) - frame[:3, 3]
        enu = p @ frame[:3, :3]  # columns e, n, u
        pos = np.stack([enu[:, 0], enu[:, 2], -enu[:, 1]], -1).astype(np.float32)
        faces = faces.astype(np.uint32)
        if uv is None:
            draco = DracoPy.encode(pos, faces, quantization_bits=16, compression_level=7, colors=cols)
            ids = {"POSITION": 1, "COLOR_0": 0}
        else:
            draco = DracoPy.encode(pos, faces, quantization_bits=16, compression_level=7, colors=cols,
                                   tex_coord=uv.astype(np.float64), tex_coord_quantization_bits=12)
            ids = {"POSITION": 2, "COLOR_0": 0, "TEXCOORD_0": 1}
        a0 = len(accessors)
        accessors.append({"componentType": 5125, "count": int(faces.size), "type": "SCALAR"})
        accessors.append({"componentType": 5126, "count": len(pos), "type": "VEC3", "min": pos.min(0).tolist(), "max": pos.max(0).tolist()})
        accessors.append({"componentType": 5121, "normalized": True, "count": len(pos), "type": "VEC3"})
        attrs = {"POSITION": a0 + 1, "COLOR_0": a0 + 2}
        if uv is not None:
            accessors.append({"componentType": 5126, "count": len(pos), "type": "VEC2"})
            attrs["TEXCOORD_0"] = a0 + 3
        views.append({"buffer": 0, "byteOffset": off, "byteLength": len(draco)})
        pad = (-len(draco)) % 4
        bufs.append(draco + b"\0" * pad)
        off += len(draco) + pad
        pbr = {"baseColorFactor": [1, 1, 1, 1], "metallicFactor": 0, "roughnessFactor": 1}
        if uv is not None and mat.startswith("photo/"):
            # The patch's own aerial photo tile (<CODE>/img/z/x/y.webp, next to <CODE>/b/).
            images.append({"uri": f"../img/{mat[6:]}.webp"})
            textures.append({"extensions": {"EXT_texture_webp": {"source": len(images) - 1}}, "sampler": 1})
            pbr["baseColorTexture"] = {"index": len(textures) - 1}
            webp = True
        elif uv is not None:
            images.append({"uri": f"../../tex/{mat}.jpg"})
            textures.append({"source": len(images) - 1, "sampler": 0})
            pbr["baseColorTexture"] = {"index": len(textures) - 1}
        materials.append({"pbrMetallicRoughness": pbr, "extensions": {"KHR_materials_unlit": {}}})
        prims.append({
            "attributes": attrs, "indices": a0, "material": len(materials) - 1, "mode": 4,
            "extensions": {"KHR_draco_mesh_compression": {"bufferView": len(views) - 1, "attributes": ids}},
        })
    binchunk = b"".join(bufs)
    gltf = {
        "asset": {"version": "2.0", "generator": "playnes photo_buildings"},
        "extensionsUsed": ["KHR_draco_mesh_compression", "KHR_materials_unlit"],
        "extensionsRequired": ["KHR_draco_mesh_compression"],
        "scene": 0,
        "scenes": [{"nodes": [0]}],
        "nodes": [{"mesh": 0}],
        "meshes": [{"primitives": prims}],
        "materials": materials,
        "accessors": accessors,
        "bufferViews": views,
        "buffers": [{"byteLength": len(binchunk)}],
    }
    if textures:
        # Repeat both ways, mipmapped so windows blur smoothly with distance instead of shimmering.
        # Roof photos stop at their tile's edge (a roof just over it shows the edge pixels).
        gltf["samplers"] = [{"magFilter": 9729, "minFilter": 9987, "wrapS": 10497, "wrapT": 10497},
                            {"magFilter": 9729, "minFilter": 9987, "wrapS": 33071, "wrapT": 33071}]
        gltf["images"] = images
        gltf["textures"] = textures
    if webp:
        gltf["extensionsUsed"].append("EXT_texture_webp")
        gltf["extensionsRequired"].append("EXT_texture_webp")
    js = json.dumps(gltf, separators=(",", ":")).encode()
    js += b" " * ((-len(js)) % 4)
    total = 12 + 8 + len(js) + 8 + len(binchunk)
    with open(path, "wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, total))
        f.write(struct.pack("<II", len(js), 0x4E4F534A) + js)
        f.write(struct.pack("<II", len(binchunk), 0x004E4942) + binchunk)
    return frame


def col_major(m):
    return [float(v) for v in m.T.reshape(-1)]


def build(out, code):
    p = PATCHES[code]
    index = json.loads((out / "patches.json").read_text())
    info = index["patches"][code]
    folder = out / code
    dem = Dem(folder, info["grid"])
    photo = Photo(folder)
    w, s, e, n = p["outer"]
    lat0 = (s + n) / 2
    kx = 111320 * math.cos(math.radians(lat0))
    inset = info["fadeM"] * 0.5
    box = (w + inset / kx, s + inset / 111320, e - inset / kx, n - inset / 111320)
    t0 = time.time()
    rows = read_rows(box)
    parts = read_rows(box, "building_part")
    print(f"  {len(rows)} buildings and {len(parts)} building parts read, {time.time() - t0:.0f} s", flush=True)
    # Measured heights (photo_lidar.py) before the ones guessed from pictures.
    f = folder / "_heights.json"
    measured = json.loads(f.read_text()) if f.exists() else {}
    for row in rows:
        if row.get("id") in measured:
            h = max(2.5, measured[row["id"]])
            # A house-sized footprint and tall: branches over it after all, unless the map says so too.
            if h > 9.5 and wkb.loads(row["geometry"]).area * 111320**2 * math.cos(math.radians(box[1])) < 250:
                h = min(h, max(9.0, row.get("height") or 0))
            row["height"] = h
    print(f"  {len(measured)} heights from the laser scan", flush=True)
    city = code == "NYC"
    parts_of = {}
    for pr in parts:
        parts_of.setdefault(pr.get("building_id"), []).append(pr)
    by_id = {r.get("id"): r for r in rows}
    orphan = [pr for bid, prs in parts_of.items() if bid not in by_id for pr in prs]

    # Footprints, to tell detached houses from rowhouses that share walls.
    outlines = []
    for row in rows:
        try:
            outlines.append(wkb.loads(row["geometry"]))
        except Exception:  # noqa: BLE001
            outlines.append(None)
    tree = shapely.STRtree([g if g is not None else shapely.Point(0, 0) for g in outlines])
    touch = 0.6 / 111320

    def attached(i, poly):
        hits = tree.query(shapely.buffer(poly, touch), predicate="intersects")
        return any(j != i for j in hits)

    cells = {}  # (level, i, j) -> list of (lon0, lat0, pieces)
    tall = []
    kept = n_parts = n_pitched = 0
    tol = 0.6 / 111320

    def polys_of(row):
        try:
            g = wkb.loads(row["geometry"])
        except Exception:  # noqa: BLE001
            return []
        return list(g.geoms) if g.geom_type == "MultiPolygon" else [g] if g.geom_type == "Polygon" else []

    def local(poly, lon0, lat0):
        kxl = 111320 * math.cos(math.radians(lat0))
        return shapely.transform(poly, lambda xy: np.column_stack([(xy[:, 0] - lon0) * kxl, (xy[:, 1] - lat0) * 111320]))

    ranges = info["tiles"]

    def photo_roof(lon, lat, h, big):
        """The photo tile a roof shows, or "roof" (one colour) for towers: the photos see tall
        buildings leaning (their roofs drawn off their footprints), so only low ones get photos."""
        if h > ROOF_PHOTO_MAX_H:
            return "roof"
        for z in ((15,) if big else (16, 15)):
            fx, fy = tile_xy(lon, lat, z)
            x, y = int(fx), int(fy)
            if any(rz == z and x0 <= x <= x1 and y0 <= y <= y1 for rz, x0, x1, y0, y1 in ranges):
                return f"photo/{z}/{x}/{y}"
        return "roof"

    def solid_of(P, row, poly, ground, lon0, lat0, fallback_h, area_all, simple, joined=False, big=False):
        """One building or part as walls and roof in local metres; returns its top (m above sea)."""
        nonlocal n_pitched
        h = ab.height_of(row) or fallback_h
        minh = row.get("min_height") or 0
        if minh >= h:
            return None
        lp = local(shapely.simplify(poly, tol, preserve_topology=True), lon0, lat0)
        if lp.is_empty or lp.geom_type != "Polygon" or lp.area < 4:
            return None
        face, tint = shapes.style(row, h, area_all, city)
        roof, rh = shapes.roof_plan(row, h, area_all, city, simple, joined)
        c = poly.representative_point()
        rgb = photo.colour(c.x, c.y)
        if row.get("roof_color"):
            rgb = np.array(shapes.parse_colour(row["roof_color"]) or rgb, np.float64)
        leafy = rgb[1] > rgb[0] + 4 and rgb[1] >= rgb[2]  # trees hang over the roof in the photo
        if leafy and not row.get("roof_color"):
            rgb = np.array(ROOF_GREYS[zlib.crc32(str(row.get("id", "")).encode()) % len(ROOF_GREYS)], np.float64)
        rmat = "roof" if leafy else photo_roof(c.x, c.y, h, big)
        if rmat != "roof":
            rgb = np.array([255.0, 255.0, 255.0])  # the photo itself is the colour
        if roof != "flat":
            rgb = rgb * 0.85  # the photo sees sunlit roofs; slopes read better a little darker
        z0 = ground + minh if minh else ground - 1.0
        if not shapes.solid(P, lp, z0, ground, ground + h, roof, rh, face, tint, rgb, rmat):
            return None
        if roof in ("gabled", "hipped"):
            n_pitched += 1
        return ground + h

    def place(lon0, lat0, P, h, area, tops):
        nonlocal kept
        pieces = P.done()
        if not pieces:
            return
        x, y = (lon0 - w) * kx, (lat0 - s) * 111320
        big = h >= BIG_H or area >= BIG_AREA
        size = L1_M if big else L2_M
        key = (1 if big else 2, int(x // size), int(y // size))
        cells.setdefault(key, []).append((lon0, lat0, pieces))
        kept += 1
        for (cx, cy, r, top, hh) in tops:
            if hh >= TALL_M:
                tall.append((cx, cy, min(r, 200), top))

    for ri, row in enumerate(rows + [{"_orphan": True, **pr} for pr in orphan]):
        polys = polys_of(row)
        if not polys:
            continue
        outline = shapely.union_all(polys) if len(polys) > 1 else polys[0]
        area = outline.area * kx * 111320
        if area < MIN_AREA and not row.get("_orphan"):
            continue
        c = outline.representative_point()
        lon0, lat0 = c.x, c.y
        ring = np.concatenate([np.asarray(p.exterior.coords) for p in polys])
        ground = float(np.min(dem.at(ring[:, 0], ring[:, 1])))
        P = shapes.Pieces()
        tops = []
        prs = [] if row.get("_orphan") else parts_of.get(row.get("id"), [])
        hb = guess_height(area, row)
        if prs:
            hmax = 0
            for pr in prs:
                # Parts share the building's look unless they say otherwise.
                mixed = {k: row.get(k) for k in ("class", "subtype", "facade_material", "facade_color", "roof_color")}
                mixed.update({k: v for k, v in pr.items() if v is not None})
                mixed["id"] = row.get("id")
                for pp in polys_of(pr):
                    top = solid_of(P, mixed, pp, ground, lon0, lat0, hb, area, False, big=hb >= BIG_H or area >= BIG_AREA)
                    if top is not None:
                        pa = pp.area * kx * 111320
                        tops.append((pp.representative_point().x, pp.representative_point().y, math.sqrt(pa / math.pi), top, top - ground))
                        hmax = max(hmax, top - ground)
                        n_parts += 1
            place(lon0, lat0, P, hmax, area, tops)
            continue
        for poly in polys:
            pa = poly.area * kx * 111320
            if pa < MIN_AREA:
                continue
            joined = pa < 400 and ri < len(rows) and attached(ri, poly)
            hh = guess_height(pa, row)
            top = solid_of(P, row, poly, ground, lon0, lat0, hh, pa, True, joined, big=hh >= BIG_H or area >= BIG_AREA)
            if top is not None:
                tops.append((poly.representative_point().x, poly.representative_point().y, math.sqrt(pa / math.pi), top, top - ground))
        place(lon0, lat0, P, hb if not ab.height_of(row) else ab.height_of(row), area, tops)
    for name, lon, lat, stand, builder in landmarks.LANDMARKS:
        if not (w < lon < e and s < lat < n):
            continue
        ground = float(dem.at(lon, lat))
        P = shapes.Pieces()
        landmarks.add_to(P, builder, ground + stand)
        place(lon, lat, P, stand + 46, 1000, [(lon, lat, 6.0, ground + stand + 46, stand + 46)])
        print(f"  landmark: {name}", flush=True)
    print(f"  {kept} buildings kept ({n_parts} parts, {n_pitched} pitched roofs) in {len(cells)} squares", flush=True)

    bdir = folder / "b"
    bdir.mkdir(parents=True, exist_ok=True)
    tiles = {}
    total = 0
    for (lvl, i, j), items in sorted(cells.items()):
        merged = {}
        for lon0, lat0, pieces in items:
            kxl = 111320 * math.cos(math.radians(lat0))
            for mat, (v, c, f, uv) in pieces.items():
                g = np.column_stack([lon0 + v[:, 0] / kxl, lat0 + v[:, 1] / 111320, v[:, 2]])
                if mat.startswith("photo/"):
                    # Where in its photo tile each roof corner is (glTF: v = 0 at the top, north).
                    z, tx, ty = (int(k) for k in mat.split("/")[1:])
                    r = np.radians(g[:, 1])
                    fx = (g[:, 0] + 180) / 360 * 2**z
                    fy = (1 - np.log(np.tan(r) + 1 / np.cos(r)) / math.pi) / 2 * 2**z
                    uv = np.column_stack([fx - tx, fy - ty])
                m = merged.setdefault(mat, [[], [], [], [], 0])
                m[0].append(g)
                m[1].append(c)
                m[2].append(f + m[4])
                if uv is not None:
                    m[3].append(uv)
                m[4] += len(g)
        pieces = {mat: (np.concatenate(m[0]), np.clip(np.concatenate(m[1]), 0, 255).astype(np.uint8), np.concatenate(m[2]),
                        np.concatenate(m[3]) if m[3] else None) for mat, m in merged.items()}
        v = np.concatenate([p[0] for p in pieces.values()])
        size = L1_M if lvl == 1 else L2_M
        cw = w + i * size / kx
        cs = s + j * size / 111320
        clon = float(v[:, 0].mean())
        clat = float(v[:, 1].mean())
        name = f"L{lvl}_{i}_{j}.glb"
        frame = write_glb(bdir / name, pieces, (clon, clat, 0.0))
        total += (bdir / name).stat().st_size
        tiles[(lvl, i, j)] = {
            "region": [math.radians(float(v[:, 0].min())), math.radians(float(v[:, 1].min())), math.radians(float(v[:, 0].max())), math.radians(float(v[:, 1].max())), float(v[:, 2].min()), float(v[:, 2].max())],
            "transform": col_major(frame),
            "uri": name,
            "cell": (cw, cs),
        }
    # Tileset: root -> 4 km squares (big buildings) -> 1 km squares (the rest), "ADD" refinement.
    hmin = min(t["region"][4] for t in tiles.values())
    hmax = max(t["region"][5] for t in tiles.values())
    l1 = {}
    for (lvl, i, j), t in tiles.items():
        if lvl == 1:
            l1.setdefault((i, j), {"content": t, "kids": []})
    for (lvl, i, j), t in tiles.items():
        if lvl == 2:
            key = (int(i * L2_M // L1_M), int(j * L2_M // L1_M))
            l1.setdefault(key, {"content": None, "kids": []})["kids"].append(t)

    def region_of(ts):
        r = [t["region"] for t in ts]
        return [min(x[0] for x in r), min(x[1] for x in r), max(x[2] for x in r), max(x[3] for x in r), min(x[4] for x in r), max(x[5] for x in r)]

    children = []
    for (i, j), node in sorted(l1.items()):
        everything = ([node["content"]] if node["content"] else []) + node["kids"]
        tnode = {"boundingVolume": {"region": region_of(everything)}, "geometricError": 60, "refine": "ADD", "children": []}
        if node["content"]:
            tnode["content"] = {"uri": node["content"]["uri"]}
            tnode["transform"] = node["content"]["transform"]
        for k in node["kids"]:
            kid = {"boundingVolume": {"region": k["region"]}, "geometricError": 0, "content": {"uri": k["uri"]}}
            if "transform" in tnode:
                # A child's transform is relative to its parent's.
                kid["transform"] = col_major(np.linalg.inv(np.array(tnode["transform"]).reshape(4, 4).T) @ np.array(k["transform"]).reshape(4, 4).T)
            else:
                kid["transform"] = k["transform"]
            tnode["children"].append(kid)
        children.append(tnode)
    ts = {
        "asset": {"version": "1.1"},
        "geometricError": 2000,
        "root": {
            "boundingVolume": {"region": [math.radians(w), math.radians(s), math.radians(e), math.radians(n), hmin, hmax]},
            "geometricError": 800,
            "refine": "ADD",
            "children": children,
        },
    }
    (bdir / "tileset.json").write_text(json.dumps(ts, separators=(",", ":")))
    arr = np.array(tall, np.float64).reshape(-1, 4)
    packed = np.column_stack([np.round(arr[:, 0] * 1e6), np.round(arr[:, 1] * 1e6), np.round(arr[:, 2]), np.round(arr[:, 3])]).astype("<i4")
    (folder / "tall.bin.gz").write_bytes(gzip.compress(packed.tobytes(), 9))
    index = json.loads((out / "patches.json").read_text())  # re-read: other scripts may have written
    # "v" changes with every build, so players' browsers fetch the new tiles instead of cached ones.
    index["patches"][code]["buildings"] = {"tileset": f"{code}/b/tileset.json", "tall": f"{code}/tall.bin.gz", "count": kept, "v": int(time.time())}
    (out / "patches.json").write_text(json.dumps(index, indent=1))
    print(f"  {len(tiles)} tiles, {total / 1e6:.1f} MB, {len(tall)} tall buildings, {time.time() - t0:.0f} s", flush=True)


def main():
    global RELEASE
    args = sys.argv[1:]
    if "--release" in args:
        i = args.index("--release")
        RELEASE = args[i + 1]
        del args[i : i + 2]
    out = Path(args[0])
    for code in args[1:] or list(PATCHES):
        print(code, flush=True)
        build(out, code)


if __name__ == "__main__":
    main()
