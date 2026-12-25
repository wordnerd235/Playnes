"""No trees on the roads, for the photo map (run after photo_trees.py and photo_lidar.py, before photo_split.py).

Trees are kept as 12 m squares, and the game stands a tree anywhere inside one: squares with trees along both sides
of a road put some in the middle of it. This cuts each square in four and clears the quarters where a tree would
stand on, or hang far over, a road or railway (Overture / OpenStreetMap), wider for bigger roads.

  <out>/<CODE>/treeq.bin.gz    one bit per 6 m quarter square, rows north to south, west to east

Usage: python scripts/world/photo_roads.py <out> CODE ...
"""

import gzip
import json
import math
import sys
import time
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from shapely import wkb
from shapely.affinity import scale

sys.path.insert(0, str(Path(__file__).resolve().parent))
from photo_bridges import read_segments  # noqa: E402

# Metres from the middle line to the edge (each carriageway of a motorway has its own line), and how far a trunk keeps off.
HALF = {"motorway": 8, "trunk": 7.5, "primary": 7.5, "secondary": 6.5, "tertiary": 5, "residential": 4, "unclassified": 4, "living_street": 3.5, "service": 3, "track": 2, "rail": 3}
KEEP = {"motorway": 6, "trunk": 5, "primary": 5, "secondary": 4.5, "tertiary": 4, "residential": 3, "unclassified": 3, "living_street": 2.5, "service": 1.5, "track": 1, "rail": 3}
PX = 1.5  # metres per pixel of the drawing
BLOCK = 512  # squares drawn at a time


def main():
    out = Path(sys.argv[1])
    for code in sys.argv[2:]:
        t0 = time.time()
        index = json.loads((out / "patches.json").read_text())
        t = index["patches"][code]["trees"]
        W, H, west, north, dx, dy = t["width"], t["height"], t["west"], t["north"], t["stepLon"], t["stepLat"]
        bits = np.unpackbits(np.frombuffer(gzip.decompress((out / code / "trees.bin.gz").read_bytes()), np.uint8))[: W * H].reshape(H, W)
        rows = read_segments((west, north - H * dy, west + W * dx, north), bridges=False)
        # In pixels from the grid's corner (north up), as strips.
        cell = dy * 111320 / PX  # pixels per square
        strips = []
        for r in rows:
            c = "rail" if r.get("subtype") == "rail" else r.get("class")
            if c not in HALF:
                continue
            g = scale(wkb.loads(r["geometry"]), 1 / dx * cell, -1 / dy * cell, origin=(0, 0))
            g = type(g)([(x - west / dx * cell, y + north / dy * cell) for x, y in g.coords]) if g.geom_type == "LineString" else None
            # (A tree is anywhere in its quarter: its middle keeps 2 m more.)
            if g is not None:
                strips.append(g.buffer((HALF[c] + KEEP[c] + 2) / PX, quad_segs=3))
        print(f"{code}: {len(rows)} roads, {len(strips)} drawn, {time.time() - t0:.0f} s", flush=True)
        q = np.repeat(np.repeat(bits, 2, 0), 2, 1)
        before = q.mean()
        bounds = np.array([s.bounds for s in strips])
        for r0 in range(0, H, BLOCK):
            for c0 in range(0, W, BLOCK):
                h, w = min(BLOCK, H - r0), min(BLOCK, W - c0)
                X0, Y0, pw, ph = c0 * cell, r0 * cell, math.ceil(w * cell), math.ceil(h * cell)
                img = Image.new("L", (pw, ph), 0)
                d = ImageDraw.Draw(img)
                for i in np.flatnonzero((bounds[:, 0] < X0 + pw) & (bounds[:, 2] > X0) & (bounds[:, 1] < Y0 + ph) & (bounds[:, 3] > Y0)):
                    d.polygon([(x - X0, y - Y0) for x, y in strips[i].exterior.coords], fill=1)
                a = np.asarray(img)
                ys = np.minimum(((np.arange(2 * h) + 0.5) * cell / 2).astype(int), ph - 1)
                xs = np.minimum(((np.arange(2 * w) + 0.5) * cell / 2).astype(int), pw - 1)
                q[2 * r0 : 2 * (r0 + h), 2 * c0 : 2 * (c0 + w)] &= a[np.ix_(ys, xs)] == 0
        print(f"  trees on {before * 100:.1f}% before, {q.mean() * 100:.1f}% after, {time.time() - t0:.0f} s", flush=True)
        (out / code / "treeq.bin.gz").write_bytes(gzip.compress(np.packbits(q).tobytes(), 9))
        index = json.loads((out / "patches.json").read_text())
        index["patches"][code]["trees"]["quarters"] = f"{code}/treeq.bin.gz"
        (out / "patches.json").write_text(json.dumps(index, indent=1))


if __name__ == "__main__":
    main()
