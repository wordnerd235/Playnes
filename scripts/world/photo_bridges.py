"""Bridges for the photo map patches (see photo_patches.py; run after photo_buildings.py).

The aerial photos show bridges lying flat on the water. This lifts them: every road or railway
that OpenStreetMap / Overture marks as a bridge, at least MIN_LEN long, becomes a raised deck
that starts at the ground at both ends and rises over the middle: over water, higher for longer
bridges, as real ones are, to let ships under; over land, a couple of storeys. Pieces of one bridge are joined first, so a bridge split
into several map pieces still makes one smooth arch.

  <out>/<CODE>/br/tileset.json + bridges.glb

Usage: python scripts/world/photo_bridges.py <out> [CODE ...]
"""

import json
import math
import re
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
import pyarrow.parquet as pq
import shapely
from shapely import wkb
from shapely.ops import substring

sys.path.insert(0, str(Path(__file__).resolve().parent))
import airport_buildings as ab  # noqa: E402
from photo_buildings import RELEASE, Dem, col_major, scan_retry, write_glb  # noqa: E402
from photo_patches import PATCHES  # noqa: E402

MIN_LEN = 150.0  # m: shorter bridges (most overpasses) stay as the photo shows them
STEP = 12.0  # m between deck cross-sections
WIDTH = {"motorway": 15, "trunk": 13, "primary": 12, "secondary": 10, "tertiary": 9, "residential": 8, "rail": 9}
DECK = np.array([118, 118, 116], np.float64)
SIDE = np.array([150, 146, 138], np.float64)


def read_segments(box, bridges=True):
    """Roads and railways in a box; only those with a bridge on them, or all of them."""
    out, token = [], None
    while True:
        params = {"list-type": "2", "prefix": f"release/{RELEASE}/theme=transportation/type=segment/", "max-keys": "1000"}
        if token:
            params["continuation-token"] = token
        r = ab.session.get(ab.BUCKET + "/", params=params, timeout=60)
        r.raise_for_status()
        keys = re.findall(r"<Key>([^<]+)</Key>", r.text)
        sizes = [int(x) for x in re.findall(r"<Size>(\d+)</Size>", r.text)]
        out += [(k, s) for k, s in zip(keys, sizes) if k.endswith(".parquet")]
        m = re.search(r"<NextContinuationToken>([^<]+)</NextContinuationToken>", r.text)
        if not m:
            break
        token = m.group(1)
    with ThreadPoolExecutor(6) as ex:
        scans = list(ex.map(lambda kv: scan_retry(kv, box), out))
    hits = [(k, s, w) for k, s, w in scans if w]
    print(f"  segments: {sum(len(w) for _, _, w in hits)} row groups in {len(hits)} files", flush=True)
    cols = ["geometry", "bbox", "subtype", "class", "road_flags", "rail_flags"]
    res = []

    def read(hit):
        key, size, rgs = hit
        pf = pq.ParquetFile(ab.RangeFile(f"{ab.BUCKET}/{key}", size))
        got = []
        for rg in rgs:
            for row in pf.read_row_group(rg, columns=cols).to_pylist():
                flags = (row.get("road_flags") or []) + (row.get("rail_flags") or [])
                spans = [f.get("between") or [0.0, 1.0] for f in flags if "is_bridge" in (f.get("values") or [])]
                if bridges and not spans:
                    continue
                bb = row["bbox"]
                if box[0] < (bb["xmin"] + bb["xmax"]) / 2 < box[2] and box[1] < (bb["ymin"] + bb["ymax"]) / 2 < box[3]:
                    row["spans"] = spans
                    got.append(row)
        return got

    with ThreadPoolExecutor(8) as ex:
        for rows in ex.map(read, hits):
            res += rows
    return res


def deck(line_m, dem_at, to_lonlat, width):
    """Raised deck along a line (local metres): vertices (lon, lat, h), colours, faces."""
    L = line_m.length
    n = max(2, int(L / STEP) + 1)
    pts = np.array([line_m.interpolate(t, normalized=True).coords[0] for t in np.linspace(0, 1, n)])
    ll = to_lonlat(pts)
    ground = dem_at(ll[:, 0], ll[:, 1])
    s = np.linspace(0, L, n)
    g0, g1 = ground[0], ground[-1]
    base = g0 + (g1 - g0) * s / L
    if np.mean(ground < 0.5) > 0.25:
        # Over water: the longer the bridge, the higher it climbs to let ships under.
        rise = min(45.0, 8.0 + 0.02 * L)
        ramp = min(L / 3, 450.0)
    else:
        # Over land (an elevated road or railway): about two storeys up.
        rise = 7.0
        ramp = min(L / 3, 120.0)
    t = np.clip(np.minimum(s, L - s) / ramp, 0, 1)
    h = base + rise * t * t * (3 - 2 * t)
    h = np.maximum(h, ground + 1.5)
    h[0], h[-1] = g0 + 0.3, g1 + 0.3
    d = np.gradient(pts, axis=0)
    d /= np.maximum(np.linalg.norm(d, axis=1, keepdims=True), 1e-9)
    nrm = np.stack([-d[:, 1], d[:, 0]], -1)
    left, right = pts + nrm * width / 2, pts - nrm * width / 2
    thick = 1.8
    # Per cross-section: left top, right top, right bottom, left bottom.
    ring = np.stack([left, right, right, left], 1)  # n x 4 x 2
    z = np.stack([h, h, h - thick, h - thick], 1)
    v2 = ring.reshape(-1, 2)
    verts = np.column_stack([to_lonlat(v2), z.reshape(-1)])
    cols = np.zeros((len(verts), 3))
    faces = []
    for k in range(n - 1):
        a, b = k * 4, (k + 1) * 4
        # top (lt, rt), right side (rt, rb), bottom (rb, lb), left side (lb, lt)
        for i0, i1 in ((0, 1), (1, 2), (2, 3), (3, 0)):
            faces += [[a + i0, b + i0, b + i1], [a + i0, b + i1, a + i1]]
    cols[:] = SIDE * 0.85
    cols[0::4] = cols[1::4] = DECK
    # End caps.
    for a, flip in ((0, False), ((n - 1) * 4, True)):
        f = [[a, a + 1, a + 2], [a, a + 2, a + 3]]
        faces += [x[::-1] for x in f] if flip else f
    # Wound so every face looks outward.
    return verts, np.clip(cols, 0, 255).astype(np.uint8), np.array(faces, np.int64)[:, ::-1].copy()


def build(out, code):
    t0 = time.time()
    index = json.loads((out / "patches.json").read_text())
    info = index["patches"][code]
    folder = out / code
    dem = Dem(folder, info["grid"])
    w, s, e, n = PATCHES[code]["outer"]
    lat0 = (s + n) / 2
    kx = 111320 * math.cos(math.radians(lat0))
    inset = info["fadeM"]
    box = (w + inset / kx, s + inset / 111320, e - inset / kx, n - inset / 111320)
    rows = read_segments(box)
    print(f"  {len(rows)} bridge segments, {time.time() - t0:.0f} s", flush=True)

    to_m = lambda xy: np.column_stack([(xy[:, 0] - w) * kx, (xy[:, 1] - s) * 111320])  # noqa: E731
    to_ll = lambda xy: np.column_stack([w + xy[:, 0] / kx, s + xy[:, 1] / 111320])  # noqa: E731
    groups = {}
    for row in rows:
        try:
            g = wkb.loads(row["geometry"])
        except Exception:  # noqa: BLE001
            continue
        if g.geom_type != "LineString":
            continue
        gm = shapely.transform(g, to_m)
        cls = "rail" if row.get("subtype") == "rail" else (row.get("class") or "residential")
        for a, b in row["spans"]:
            piece = substring(gm, a, b, normalized=True)
            if piece.geom_type == "LineString" and piece.length > 1:
                groups.setdefault(cls, []).append(piece)
    verts, cols, faces, nv, count = [], [], [], 0, 0
    for cls, pieces in groups.items():
        merged = shapely.line_merge(shapely.MultiLineString(pieces))
        lines = list(merged.geoms) if merged.geom_type == "MultiLineString" else [merged]
        for ln in lines:
            if ln.length < MIN_LEN:
                continue
            v, c, f = deck(ln, dem.at, to_ll, WIDTH.get(cls, 8))
            verts.append(v)
            cols.append(c)
            faces.append(f + nv)
            nv += len(v)
            count += 1
    if not verts:
        print("  no bridges")
        return
    v = np.concatenate(verts)
    bdir = folder / "br"
    bdir.mkdir(parents=True, exist_ok=True)
    centre = (float(v[:, 0].mean()), float(v[:, 1].mean()), 0.0)
    frame = write_glb(bdir / "bridges.glb", {"roof": (v, np.concatenate(cols), np.concatenate(faces), None)}, centre)
    region = [math.radians(float(v[:, 0].min())), math.radians(float(v[:, 1].min())), math.radians(float(v[:, 0].max())),
              math.radians(float(v[:, 1].max())), float(v[:, 2].min()), float(v[:, 2].max())]
    ts = {"asset": {"version": "1.1"}, "geometricError": 500,
          "root": {"boundingVolume": {"region": region}, "geometricError": 0, "refine": "ADD", "transform": col_major(frame),
                   "content": {"uri": "bridges.glb"}}}
    (bdir / "tileset.json").write_text(json.dumps(ts, separators=(",", ":")))
    index = json.loads((out / "patches.json").read_text())
    index["patches"][code]["bridges"] = {"tileset": f"{code}/br/tileset.json", "count": count, "v": int(time.time())}
    (out / "patches.json").write_text(json.dumps(index, indent=1))
    print(f"  {count} bridges, {(bdir / 'bridges.glb').stat().st_size / 1e6:.1f} MB, {time.time() - t0:.0f} s", flush=True)


def main():
    out = Path(sys.argv[1])
    for code in sys.argv[2:] or list(PATCHES):
        print(code, flush=True)
        build(out, code)


if __name__ == "__main__":
    main()
