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


BAND = 3.0  # m


def roof_heights(folder):
    """Each building's height from the points on it (_roofs.npz, see main).

    A roof is where most of the points are, all within a few metres; branches hanging over a house are
    spread out above it (they made five-storey houses under Mobile's oaks). So: the 3 m band with
    the most points, the lowest one if several are nearly as full, and its 90th percentile.
    """
    z = np.load(folder / "_roofs.npz")
    who, h, inner, ids = z["who"], z["h"], z["inner"], z["ids"]
    order = np.lexsort((h, who))
    who, h, inner = who[order], h[order], inner[order]
    first = np.searchsorted(who, np.arange(len(ids) + 1))
    out = {}
    for i in range(1, len(ids)):
        a, b = first[i], first[i + 1]
        if not ids[i] or b - a < 5:
            continue
        v = h[a:b]
        mine = v[inner[a:b]]
        if len(mine) >= 8:  # (away from the walls, if there are enough)
            v = mine
        n = np.searchsorted(v, v + BAND, side="right") - np.arange(len(v))  # points in the band starting at each
        k = int(np.flatnonzero(n >= 0.8 * n.max())[0])
        band = v[k : k + n[k]]
        if n[k] < 0.3 * len(v):  # no clear roof: all branches, or a building of many levels
            if len(v) < 60:
                continue
            band = v
        out[str(ids[i])] = round(float(np.percentile(band, 90)), 1)
    return out


def main():
    out, code, name = Path(sys.argv[1]), sys.argv[2], sys.argv[3]
    max_depth = int(sys.argv[4]) if len(sys.argv) > 4 else 5
    tree_depth = int(sys.argv[5]) if len(sys.argv) > 5 else max_depth  # trees need fewer points than roofs
    t0 = time.time()
    index = json.loads((out / "patches.json").read_text())
    info = index["patches"][code]
    t = info["trees"]
    W, H = t["width"], t["height"]
    west, north, slon, slat = t["west"], t["north"], t["stepLon"], t["stepLat"]
    east, south = west + W * slon, north - H * slat
    folder = out / code
    dem = Dem(folder, info["grid"])

    # Buildings (a little wider), at a quarter of the square size, so roofs never count as trees;
    # and which building each small square belongs to (a little narrower), to measure their roofs.
    q = 4
    img = Image.new("1", (W * q, H * q), 0)
    whose = Image.new("I", (W * q, H * q), 0)
    draw, dwho = ImageDraw.Draw(img), ImageDraw.Draw(whose)
    ids = [None]
    for row in read_rows((west, south, east, north)):
        try:
            g = wkb.loads(row["geometry"])
        except Exception:  # noqa: BLE001
            continue
        ids.append(row.get("id"))
        for p in g.geoms if g.geom_type == "MultiPolygon" else [g] if g.geom_type == "Polygon" else []:
            pts = [((x - west) / slon * q, (north - y) / slat * q) for x, y in p.exterior.coords]
            if len(pts) >= 3:
                draw.polygon(pts, fill=1, outline=1)
                dwho.polygon(pts, fill=len(ids) - 1)
    built = binary_dilation(np.asarray(img, bool), iterations=1)
    whose = np.asarray(whose, np.int32)
    # Squares wholly inside a building count more: at the edges, trees hang over.
    inner = whose > 0
    for ax in (0, 1):
        for d in (1, -1):
            inner &= np.roll(whose, d, ax) == whose
    print(f"  buildings mask {time.time() - t0:.0f} s", flush=True)

    ept = json.loads(get(f"{EPT}/{name}/ept.json"))
    b = ept["bounds"]
    mx0, my0 = merc(west, south)
    mx1, my1 = merc(east, north)
    nodes, lists = [], ["0-0-0-0"]
    with ThreadPoolExecutor(12) as ex:
        while lists:  # (a big scan's list of pieces comes in several files: -1 means "see that file")
            files = ex.map(lambda k: json.loads(get(f"{EPT}/{name}/ept-hierarchy/{k}.json")), lists)
            lists = []
            for hier in files:
                for key, count in hier.items():
                    d, x, y, _z = (int(v) for v in key.split("-"))
                    if d > max_depth:
                        continue
                    size = (b[3] - b[0]) / 2**d
                    nx0, ny0 = b[0] + x * size, b[1] + y * size
                    if nx0 > mx1 or nx0 + size < mx0 or ny0 > my1 or ny0 + size < my0:
                        continue
                    if count == -1:
                        lists.append(key)
                    else:
                        nodes.append(key)
    nodes = sorted(set(nodes))
    print(f"  {len(nodes)} point-cloud pieces to read (depth <= {max_depth})", flush=True)

    total = np.zeros(H * W, np.int32)
    veg = np.zeros(H * W, np.int32)
    hag_cells, hag_vals, roof_ids, roof_vals, roof_in, ground_off = [], [], [], [], [], []

    def load(key):
        las = laspy.read(io.BytesIO(get(f"{EPT}/{name}/ept-data/{key}.laz")))
        return (int(key.split("-")[0]), np.asarray(las.x), np.asarray(las.y), np.asarray(las.z), np.asarray(las.classification),
                np.asarray(las.return_number), np.asarray(las.number_of_returns))

    def chunks():  # (a few at a time: the pieces of a big scan don't fit in memory all at once)
        with ThreadPoolExecutor(12) as ex:
            for i in range(0, len(nodes), 96):
                yield from ex.map(load, nodes[i : i + 96])

    done = 0
    for depth, x, y, z, cls, rn, nr in chunks():
        done += 1
        keep = (cls == 1) | (cls == 2) | (cls == 6)
        x, y, z, cls, rn, nr = x[keep], y[keep], z[keep], cls[keep], rn[keep], nr[keep]
        lon = x / R * 180 / math.pi
        lat = (2 * np.arctan(np.exp(y / R)) - math.pi / 2) * 180 / math.pi
        bx = np.floor((lon - west) / slon * q).astype(np.int64)
        by = np.floor((north - lat) / slat * q).astype(np.int64)
        ok = (bx >= 0) & (bx < W * q) & (by >= 0) & (by < H * q)
        bx, by, lon, lat, z, cls, rn, nr = bx[ok], by[ok], lon[ok], lat[ok], z[ok], cls[ok], rn[ok], nr[ok]
        hag = z - dem.at(lon, lat)
        if (cls == 2).any() and depth == tree_depth:
            ground_off.append(np.median(hag[cls == 2]))
        # Roofs: hit once (leaves let part of the light through and count twice or more).
        who = whose[by, bx]
        rf = (who > 0) & (cls != 2) & (nr == 1) & (hag > 1.5) & (hag < 200)
        roof_ids.append(who[rf])
        roof_vals.append(hag[rf].astype(np.float32))
        roof_in.append(inner[by[rf], bx[rf]])
        if depth <= tree_depth:
            cell = (by // q) * W + bx // q
            total += np.bincount(cell, minlength=H * W).astype(np.int32) if len(cell) > 200000 else 0
            if len(cell) <= 200000:
                np.add.at(total, cell, 1)
            v = (cls == 1) & (hag > MIN_HAG) & (hag < 60) & (nr > 1) & ~built[by, bx]
            np.add.at(veg, cell[v], 1)
            hag_cells.append(cell[v].astype(np.int32))
            hag_vals.append(hag[v].astype(np.float32))
        if done % 200 == 0:
            print(f"  {done}/{len(nodes)} pieces, {time.time() - t0:.0f} s", flush=True)
    print(f"  the scan's ground is {np.median(ground_off):.1f} m above the map's (should be near 0)", flush=True)

    np.savez(folder / "_roofs.npz", who=np.concatenate(roof_ids).astype(np.int32), h=np.concatenate(roof_vals), inner=np.concatenate(roof_in),
             ids=np.array([i or "" for i in ids]))
    heights = roof_heights(folder)
    (folder / "_heights.json").write_text(json.dumps(heights))
    v = list(heights.values())
    print(f"  {len(heights)} of {len(ids) - 1} buildings measured, median {np.median(v) if v else 0:.1f} m, highest {max(v, default=0):.0f} m", flush=True)

    covered = total >= 3
    tree = covered & (veg >= 2) & (veg >= 0.2 * total)
    cells = np.concatenate(hag_cells)
    vals = np.concatenate(hag_vals)
    order = np.lexsort((vals, cells))  # by square, then by height: the 90th percentile is simply a place in the list
    cells, vals = cells[order], vals[order]
    where = np.flatnonzero(tree)
    first = np.searchsorted(cells, where)
    n = np.searchsorted(cells, where, side="right") - first
    th = np.zeros(H * W, np.uint8)
    th[where] = np.clip(vals[first + (0.9 * (n - 1)).astype(np.int64)], 3, 40).astype(np.uint8)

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
