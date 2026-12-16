"""Where the trees are, for the photo map patches (see photo_patches.py and photo_buildings.py).

Looks at the patch's own aerial photos (zoom Z_OUTER, about 2 m per pixel) and marks every
12 m square that is mostly tree canopy: rough, darkish texture (woods with or without leaves),
or dark leafy green. Building footprints and water are left out. The game stands its 3D tree
pictures on these squares near the playne, so woods and street trees get some height.

  <out>/<CODE>/trees.bin.gz   one bit per square, rows north to south, west to east
                              (row-major, packed with numpy.packbits)

Usage: python scripts/world/photo_trees.py <out> [CODE ...]
"""

import gzip
import json
import math
import sys
import time
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import uniform_filter
from shapely import wkb

sys.path.insert(0, str(Path(__file__).resolve().parent))
from photo_buildings import read_rows  # noqa: E402
from photo_patches import PATCHES, Z_OUTER, tile_xy  # noqa: E402

CELL_M = 12.0


def canopy(a):
    """Per-pixel tree canopy guess for one photo tile (H x W x 3 floats)."""
    R, G, B = a[..., 0], a[..., 1], a[..., 2]
    lum = (R + G + B) / 3
    m1 = uniform_filter(lum, 5)
    sd = np.sqrt(np.maximum(uniform_filter(lum * lum, 5) - m1 * m1, 0))
    rough = uniform_filter(sd, 7)
    mlum = uniform_filter(lum, 7)
    exg = uniform_filter(2 * G - R - B, 7)
    # Leaf-off woods: rough, darkish, brown rather than grass green, not blue/grey (building
    # shadows, water). Pastures are lighter and greener; lawns and water are smooth.
    woods = (rough > 12) & (mlum < 100) & (exg < 12) & (uniform_filter(B, 7) < uniform_filter(np.maximum(R, G), 7) + 2)
    # Summer canopy: dark, clearly green, with a little texture.
    leafy = (exg > 16) & (mlum < 95) & (rough > 6)
    return uniform_filter((woods | leafy).astype(np.float32), 9) > 0.5


def build(out, code):
    t0 = time.time()
    index = json.loads((out / "patches.json").read_text())
    info = index["patches"][code]
    folder = out / code
    w, s, e, n = PATCHES[code]["outer"]
    lat0 = (s + n) / 2
    kx = 111320 * math.cos(math.radians(lat0))
    step_lon, step_lat = CELL_M / kx, CELL_M / 111320
    W, H = int((e - w) / step_lon), int((n - s) / step_lat)
    hits = np.zeros((H, W), np.float32)
    seen = np.zeros((H, W), np.float32)
    x0, y0 = [int(v) for v in tile_xy(w, n, Z_OUTER)]
    x1, y1 = [int(v) for v in tile_xy(e, s, Z_OUTER)]
    zn = 2**Z_OUTER
    for tx in range(x0, x1 + 1):
        for ty in range(y0, y1 + 1):
            f = folder / "_raw" / str(Z_OUTER) / str(tx) / f"{ty}.jpg"
            if not f.exists():
                continue
            a = np.asarray(Image.open(f).convert("RGB"), np.float32)
            c = canopy(a)
            px = (tx + (np.arange(512) + 0.5) / 512) / zn
            py = (ty + (np.arange(512) + 0.5) / 512) / zn
            lon = px * 360 - 180
            lat = np.degrees(np.arctan(np.sinh(math.pi * (1 - 2 * py))))
            cx = ((lon - w) / step_lon).astype(int)
            cy = ((n - lat) / step_lat).astype(int)
            ok_x, ok_y = (cx >= 0) & (cx < W), (cy >= 0) & (cy < H)
            if not ok_x.any() or not ok_y.any():
                continue
            gy, gx = np.meshgrid(cy[ok_y], cx[ok_x], indexing="ij")
            sub = c[np.ix_(ok_y, ok_x)]
            np.add.at(hits, (gy, gx), sub)
            np.add.at(seen, (gy, gx), 1)
    trees = (hits > 0.55 * np.maximum(seen, 1)) & (seen > 0)
    print(f"  photo scan {time.time() - t0:.0f} s, {trees.mean() * 100:.0f}% trees before buildings", flush=True)
    # No trees on or right against buildings.
    img = Image.new("1", (W, H), 0)
    draw = ImageDraw.Draw(img)
    for row in read_rows((w, s, e, n)):
        try:
            g = wkb.loads(row["geometry"])
        except Exception:  # noqa: BLE001
            continue
        for p in (g.geoms if g.geom_type == "MultiPolygon" else [g] if g.geom_type == "Polygon" else []):
            pts = [((x - w) / step_lon, (n - y) / step_lat) for x, y in p.exterior.coords]
            if len(pts) >= 3:
                draw.polygon(pts, fill=1, outline=1)
    trees &= ~np.asarray(img, bool)
    print(f"  {trees.mean() * 100:.0f}% of squares have trees, {time.time() - t0:.0f} s", flush=True)
    (folder / "trees.bin.gz").write_bytes(gzip.compress(np.packbits(trees, axis=None).tobytes(), 9))
    index = json.loads((out / "patches.json").read_text())  # re-read: other scripts may have written
    index["patches"][code]["trees"] = {"file": f"{code}/trees.bin.gz", "west": w, "north": n, "stepLon": step_lon,
                                       "stepLat": step_lat, "width": W, "height": H}
    (out / "patches.json").write_text(json.dumps(index, indent=1))


def main():
    out = Path(sys.argv[1])
    for code in sys.argv[2:] or list(PATCHES):
        print(code, flush=True)
        build(out, code)


if __name__ == "__main__":
    main()
