"""3D buildings for the public-data map patches (see photo_patches.py; run that first).

Reads every building in a patch from Overture Maps (only the parts of the dataset that cover the
patch, with HTTP range requests), and writes them as 3D Tiles:

  <out>/<CODE>/b/tileset.json
  <out>/<CODE>/b/L1_<i>_<j>.glb   big or tall buildings, 4 km squares, seen from far away
  <out>/<CODE>/b/L2_<i>_<j>.glb   everything else, 1 km squares, loaded when you get close
  <out>/<CODE>/tall.bin.gz        buildings 15 m or taller, for the game's crash checks

Each building is its real footprint pushed up to its height (from OpenStreetMap / Overture when
known, otherwise a guess from its size), standing on the lowest ground under it. The roof takes
its colour from the aerial photo; walls are a lighter, greyer version, with simple sun shading
baked in (the game draws them unlit). Geometry is Draco-compressed.

Usage: python scripts/world/photo_buildings.py <out> [CODE ...] [--release 2026-11-18.0]
Needs: pyarrow, requests, shapely, DracoPy, mapbox_earcut, numpy, pillow.
"""

import gzip
import json
import math
import struct
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import DracoPy
import mapbox_earcut as earcut
import numpy as np
import pyarrow.parquet as pq
import shapely
from PIL import Image
from shapely import wkb

sys.path.insert(0, str(Path(__file__).resolve().parent))
import airport_buildings as ab  # noqa: E402  (Overture range reader)
from photo_patches import PATCHES, Z_OUTER, tile_xy  # noqa: E402

RELEASE = "2026-11-18.0"
MIN_AREA = 25.0  # m²: skip sheds
BIG_H, BIG_AREA = 25.0, 2500.0
L1_M, L2_M = 4000.0, 1000.0
TALL_M = 15.0
SUN = np.array([-0.45, -0.55, 0.70])
SUN = SUN / np.linalg.norm(SUN)
WALL_TINT = np.array([206, 201, 191], np.float64)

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


def read_buildings(box):
    files = ab.list_files(RELEASE)
    with ThreadPoolExecutor(16) as ex:
        scans = list(ex.map(lambda kv: ab.scan_file(kv[0], kv[1], [box]), files))
    hits = [(k, s, w) for k, s, w in scans if w]
    print(f"  {sum(len(w) for _, _, w in hits)} row groups in {len(hits)} files", flush=True)
    cols = ["geometry", "bbox", "height", "num_floors", "class", "min_height"]
    out = []

    def read(hit):
        key, size, rgs = hit
        pf = pq.ParquetFile(ab.RangeFile(f"{ab.BUCKET}/{key}", size))
        have = set(pf.schema_arrow.names)
        res = []
        for rg in rgs:
            t = pf.read_row_group(rg, columns=[c for c in cols if c in have])
            for row in t.to_pylist():
                bb = row["bbox"]
                cx, cy = (bb["xmin"] + bb["xmax"]) / 2, (bb["ymin"] + bb["ymax"]) / 2
                if box[0] < cx < box[2] and box[1] < cy < box[3]:
                    res.append(row)
        return res

    with ThreadPoolExecutor(8) as ex:
        for rows in ex.map(read, hits):
            out += rows
    return out


def building_mesh(poly, base, top, roof_rgb):
    """Vertices (lon, lat, h), colours and triangles for one footprint (with courtyards)."""
    rings = [np.asarray(poly.exterior.coords)[:-1]] + [np.asarray(r.coords)[:-1] for r in poly.interiors]
    rings = [r for r in rings if len(r) >= 3]
    if not rings:
        return None
    # Roof: earcut on local metres.
    lat0 = rings[0][0][1]
    k = math.cos(math.radians(lat0))
    flat = np.concatenate(rings)
    loc = np.stack([flat[:, 0] * k, flat[:, 1]], -1)
    ends = np.cumsum([len(r) for r in rings]).astype(np.uint32)
    tri = earcut.triangulate_float64(loc, ends).reshape(-1, 3)
    if len(tri) == 0:
        return None
    # Earcut's winding follows the input; make roof triangles face up (counter-clockwise from above).
    a, b, c = loc[tri[:, 0]], loc[tri[:, 1]], loc[tri[:, 2]]
    cross = (b[:, 0] - a[:, 0]) * (c[:, 1] - a[:, 1]) - (b[:, 1] - a[:, 1]) * (c[:, 0] - a[:, 0])
    tri[cross < 0] = tri[cross < 0][:, [0, 2, 1]]
    verts = [np.column_stack([flat, np.full(len(flat), top)])]
    cols = [np.tile(roof_rgb, (len(flat), 1))]
    faces = [tri]
    n = len(flat)
    wall_base = roof_rgb * 0.45 + WALL_TINT * 0.55
    for ri, r in enumerate(rings):
        # Outer ring counter-clockwise, holes clockwise, so wall normals point outwards.
        area2 = np.sum(r[:, 0] * np.roll(r[:, 1], -1) - np.roll(r[:, 0], -1) * r[:, 1])
        if (ri == 0) != (area2 > 0):
            r = r[::-1]
        p0 = r
        p1 = np.roll(r, -1, axis=0)
        m = len(r)
        quad = np.empty((m * 4, 3))
        quad[0::4, :2], quad[0::4, 2] = p0, base
        quad[1::4, :2], quad[1::4, 2] = p1, base
        quad[2::4, :2], quad[2::4, 2] = p1, top
        quad[3::4, :2], quad[3::4, 2] = p0, top
        d = (p1 - p0) * np.array([k, 1])
        nrm = np.stack([d[:, 1], -d[:, 0], np.zeros(m)], -1)
        nrm /= np.maximum(np.linalg.norm(nrm, axis=1, keepdims=True), 1e-9)
        shade = 0.58 + 0.42 * np.clip(nrm @ SUN, 0, 1) / max(1e-9, math.hypot(SUN[0], SUN[1]))
        shade = np.clip(shade, 0.55, 1.0)
        wc = np.repeat(np.clip(wall_base[None, :] * shade[:, None], 0, 255), 4, axis=0)
        idx = n + np.arange(m)[:, None] * 4
        f = np.concatenate([idx + np.array([0, 1, 2]), idx + np.array([0, 2, 3])])
        verts.append(quad)
        cols.append(wc)
        faces.append(f)
        n += m * 4
    return np.concatenate(verts), np.concatenate(cols).astype(np.uint8), np.concatenate(faces).astype(np.uint32)


def write_glb(path, verts_lonlath, cols, faces, centre):
    """Draco-compressed glTF in the tile's own east-north-up frame (glTF is y-up)."""
    lon0, lat0, h0 = centre
    frame = enu_frame(lon0, lat0, h0)
    p = ecef(verts_lonlath[:, 0], verts_lonlath[:, 1], verts_lonlath[:, 2]) - frame[:3, 3]
    enu = p @ frame[:3, :3]  # columns e, n, u
    pos = np.stack([enu[:, 0], enu[:, 2], -enu[:, 1]], -1).astype(np.float32)
    draco = DracoPy.encode(pos, faces, quantization_bits=16, compression_level=7, colors=cols)
    pad = (-len(draco)) % 4
    binchunk = draco + b"\0" * pad
    gltf = {
        "asset": {"version": "2.0", "generator": "playnes photo_buildings"},
        "extensionsUsed": ["KHR_draco_mesh_compression", "KHR_materials_unlit"],
        "extensionsRequired": ["KHR_draco_mesh_compression"],
        "scene": 0,
        "scenes": [{"nodes": [0]}],
        "nodes": [{"mesh": 0}],
        "meshes": [{"primitives": [{
            "attributes": {"POSITION": 1, "COLOR_0": 2},
            "indices": 0,
            "material": 0,
            "mode": 4,
            "extensions": {"KHR_draco_mesh_compression": {"bufferView": 0, "attributes": {"POSITION": 1, "COLOR_0": 0}}},
        }]}],
        "materials": [{"pbrMetallicRoughness": {"baseColorFactor": [1, 1, 1, 1], "metallicFactor": 0, "roughnessFactor": 1}, "extensions": {"KHR_materials_unlit": {}}}],
        "accessors": [
            {"componentType": 5125, "count": int(faces.size), "type": "SCALAR"},
            {"componentType": 5126, "count": len(pos), "type": "VEC3", "min": pos.min(0).tolist(), "max": pos.max(0).tolist()},
            {"componentType": 5121, "normalized": True, "count": len(pos), "type": "VEC3"},
        ],
        "bufferViews": [{"buffer": 0, "byteOffset": 0, "byteLength": len(draco)}],
        "buffers": [{"byteLength": len(binchunk)}],
    }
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
    rows = read_buildings(box)
    print(f"  {len(rows)} buildings read, {time.time() - t0:.0f} s", flush=True)

    cells = {}  # (level, i, j) -> list of meshes
    tall = []
    kept = 0
    tol = 0.6 / 111320
    for row in rows:
        try:
            g = wkb.loads(row["geometry"])
        except Exception:  # noqa: BLE001
            continue
        polys = list(g.geoms) if g.geom_type == "MultiPolygon" else [g] if g.geom_type == "Polygon" else []
        for poly in polys:
            c = poly.representative_point()
            area = poly.area * kx * 111320
            if area < MIN_AREA:
                continue
            poly = shapely.simplify(poly, tol, preserve_topology=True)
            if poly.is_empty or poly.geom_type != "Polygon":
                continue
            h = guess_height(area, row)
            ring = np.asarray(poly.exterior.coords)
            base = float(np.min(dem.at(ring[:, 0], ring[:, 1])))
            minh = row.get("min_height") or 0
            if minh and minh >= h:
                continue
            top = base + h
            mesh = building_mesh(poly, base + (minh or 0) - (0 if minh else 1.0), top, photo.colour(c.x, c.y))
            if mesh is None:
                continue
            x, y = (c.x - w) * kx, (c.y - s) * 111320
            big = h >= BIG_H or area >= BIG_AREA
            size = L1_M if big else L2_M
            key = (1 if big else 2, int(x // size), int(y // size))
            cells.setdefault(key, []).append(mesh)
            kept += 1
            if h >= TALL_M:
                r = math.sqrt(area / math.pi)
                tall.append((c.x, c.y, min(r, 200), top))
    print(f"  {kept} buildings kept in {len(cells)} squares", flush=True)

    bdir = folder / "b"
    bdir.mkdir(parents=True, exist_ok=True)
    tiles = {}
    total = 0
    for (lvl, i, j), meshes in sorted(cells.items()):
        v = np.concatenate([m[0] for m in meshes])
        c = np.concatenate([m[1] for m in meshes])
        offs = np.cumsum([0] + [len(m[0]) for m in meshes[:-1]])
        f = np.concatenate([m[2] + o for m, o in zip(meshes, offs)])
        size = L1_M if lvl == 1 else L2_M
        cw = w + i * size / kx
        cs = s + j * size / 111320
        clon = float(v[:, 0].mean())
        clat = float(v[:, 1].mean())
        name = f"L{lvl}_{i}_{j}.glb"
        frame = write_glb(bdir / name, v, c, f, (clon, clat, 0.0))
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
    info["buildings"] = {"tileset": f"{code}/b/tileset.json", "tall": f"{code}/tall.bin.gz", "count": kept}
    index["patches"][code] = info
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
