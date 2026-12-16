"""Real trees from laser scans, for the photo map (run after photo_trees.py).

USGS publishes airborne laser scans (3DEP) as cloud-optimised point clouds (Entwine Point Tiles
on AWS, s3://usgs-lidar-public). This reads the coarser levels of a scan over a patch (about one
point per 10 m², enough to find canopy and its height) and replaces the photo-guessed tree
squares (photo_trees.py) wherever the scan reaches:

  a 12 m square has trees when enough of its laser points are 2.5 m or more above the ground,
  outside buildings, and came back as one of several echoes from one pulse (leaves and branches
  split a pulse; roofs and ground return it once). Its tree height is the 90th percentile of
  those points above the ground.

  <out>/<CODE>/trees.bin.gz    (rewritten) one bit per square, as photo_trees.py
  <out>/<CODE>/treeh.bin.gz    tree height per square, uint8 metres (0: unknown, use a guess)

Usage: python scripts/world/photo_lidar.py <out> <CODE> <EPT dataset name> [max depth]
       e.g. python scripts/world/photo_lidar.py out NYC NY_NewYorkCity 5
Needs: laspy, lazrs, numpy, pillow, shapely, scipy.
"""

import gzip
import io
import json
import math
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import laspy
import numpy as np
import requests
from PIL import Image, ImageDraw
from scipy.ndimage import binary_dilation
from shapely import wkb

sys.path.insert(0, str(Path(__file__).resolve().parent))
from photo_buildings import Dem, read_rows  # noqa: E402

EPT = "https://s3-us-west-2.amazonaws.com/usgs-lidar-public"
R = 6378137.0
MIN_HAG = 2.5
session = requests.Session()


def get(url):
    for attempt in range(5):
        try:
            r = session.get(url, timeout=120)
            r.raise_for_status()
            return r.content
        except Exception:  # noqa: BLE001  (flaky network: try again)
            if attempt == 4:
                raise
            time.sleep(2 + attempt * 3)


def merc(lon, lat):
    return lon * math.pi / 180 * R, math.log(math.tan((90 + lat) * math.pi / 360)) * R


def main():
    out, code, name = Path(sys.argv[1]), sys.argv[2], sys.argv[3]
    max_depth = int(sys.argv[4]) if len(sys.argv) > 4 else 5
    t0 = time.time()
    index = json.loads((out / "patches.json").read_text())
    info = index["patches"][code]
    t = info["trees"]
    W, H = t["width"], t["height"]
    west, north, slon, slat = t["west"], t["north"], t["stepLon"], t["stepLat"]
    east, south = west + W * slon, north - H * slat
    folder = out / code
    dem = Dem(folder, info["grid"])

    # Buildings (a little wider), at a quarter of the square size, so roofs never count as trees.
    q = 4
    img = Image.new("1", (W * q, H * q), 0)
    draw = ImageDraw.Draw(img)
    for row in read_rows((west, south, east, north)):
        try:
            g = wkb.loads(row["geometry"])
        except Exception:  # noqa: BLE001
            continue
        for p in g.geoms if g.geom_type == "MultiPolygon" else [g] if g.geom_type == "Polygon" else []:
            pts = [((x - west) / slon * q, (north - y) / slat * q) for x, y in p.exterior.coords]
            if len(pts) >= 3:
                draw.polygon(pts, fill=1, outline=1)
    built = binary_dilation(np.asarray(img, bool), iterations=1)
    print(f"  buildings mask {time.time() - t0:.0f} s", flush=True)

    ept = json.loads(get(f"{EPT}/{name}/ept.json"))
    b = ept["bounds"]
    hier = json.loads(get(f"{EPT}/{name}/ept-hierarchy/0-0-0-0.json"))
    mx0, my0 = merc(west, south)
    mx1, my1 = merc(east, north)
    nodes = []
    for key in hier:
        d, x, y, _z = (int(v) for v in key.split("-"))
        if d > max_depth:
            continue
        size = (b[3] - b[0]) / 2**d
        nx0, ny0 = b[0] + x * size, b[1] + y * size
        if nx0 > mx1 or nx0 + size < mx0 or ny0 > my1 or ny0 + size < my0:
            continue
        nodes.append(key)
    print(f"  {len(nodes)} point-cloud pieces to read (depth <= {max_depth})", flush=True)

    total = np.zeros(H * W, np.int32)
    veg = np.zeros(H * W, np.int32)
    hag_cells, hag_vals = [], []

    def load(key):
        las = laspy.read(io.BytesIO(get(f"{EPT}/{name}/ept-data/{key}.laz")))
        return (np.asarray(las.x), np.asarray(las.y), np.asarray(las.z), np.asarray(las.classification),
                np.asarray(las.return_number), np.asarray(las.number_of_returns))

    done = 0
    with ThreadPoolExecutor(12) as ex:
        for x, y, z, cls, rn, nr in ex.map(load, nodes):
            done += 1
            keep = (cls == 1) | (cls == 2)
            x, y, z, cls, rn, nr = x[keep], y[keep], z[keep], cls[keep], rn[keep], nr[keep]
            lon = x / R * 180 / math.pi
            lat = (2 * np.arctan(np.exp(y / R)) - math.pi / 2) * 180 / math.pi
            cx = ((lon - west) / slon).astype(np.int64)
            cy = ((north - lat) / slat).astype(np.int64)
            ok = (cx >= 0) & (cx < W) & (cy >= 0) & (cy < H)
            cx, cy, lon, lat, z, cls, rn, nr = cx[ok], cy[ok], lon[ok], lat[ok], z[ok], cls[ok], rn[ok], nr[ok]
            cell = cy * W + cx
            np.add.at(total, cell, 1)
            hag = z - dem.at(lon, lat)
            bx = np.clip(((lon - west) / slon * q).astype(np.int64), 0, W * q - 1)
            by = np.clip(((north - lat) / slat * q).astype(np.int64), 0, H * q - 1)
            v = (cls == 1) & (hag > MIN_HAG) & (hag < 60) & (nr > 1) & ~built[by, bx]
            np.add.at(veg, cell[v], 1)
            hag_cells.append(cell[v])
            hag_vals.append(hag[v].astype(np.float32))
            if done % 50 == 0:
                print(f"  {done}/{len(nodes)} pieces, {time.time() - t0:.0f} s", flush=True)

    covered = total >= 3
    tree = covered & (veg >= 2) & (veg >= 0.2 * total)
    cells = np.concatenate(hag_cells)
    vals = np.concatenate(hag_vals)
    order = np.argsort(cells, kind="stable")
    cells, vals = cells[order], vals[order]
    starts = np.searchsorted(cells, np.arange(H * W))
    ends = np.searchsorted(cells, np.arange(H * W), side="right")
    th = np.zeros(H * W, np.uint8)
    for i in np.flatnonzero(tree):
        hv = vals[starts[i] : ends[i]]
        th[i] = int(np.clip(np.percentile(hv, 90), 3, 40))

    # Keep the photo's guess where the scan doesn't reach (outside the city).
    old = np.unpackbits(np.frombuffer(gzip.decompress((folder / "trees.bin.gz").read_bytes()), np.uint8))[: H * W].astype(bool)
    final = np.where(covered, tree, old)
    print(f"  scan covers {covered.mean() * 100:.0f}% of the patch; trees in {tree[covered].mean() * 100:.0f}% of it "
          f"(photo guess said {old[covered].mean() * 100:.0f}%), median height {np.median(th[tree]) if tree.any() else 0:.0f} m", flush=True)
    (folder / "trees.bin.gz").write_bytes(gzip.compress(np.packbits(final).tobytes(), 9))
    (folder / "treeh.bin.gz").write_bytes(gzip.compress(th.tobytes(), 9))
    index = json.loads((out / "patches.json").read_text())
    index["patches"][code]["trees"]["heights"] = f"{code}/treeh.bin.gz"
    index["patches"][code]["trees"]["source"] = f"laser scan {name} (USGS 3DEP) where it reaches, else the photos"
    (out / "patches.json").write_text(json.dumps(index, indent=1))
    print(f"  done, {time.time() - t0:.0f} s", flush=True)


if __name__ == "__main__":
    main()
