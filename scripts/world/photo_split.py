"""Cut a finished photo-map area into pieces, so the game loads only what is near the playne (an area can then
be of any size), and pack its photos for R2 (the maps worker serves single files out of the packs).

Usage: python scripts/world/photo_split.py <built folder> <CODE> <out> [--name=MOB1] [--trees=t2]
--trees: only the trees again, for an area already there, in a new folder (its list then points to it).
The built folder is what photo_airport.py and the scripts after it leave. A piece is a zoom 11 map square (about
14-16 km). Written to <out>:
  patches.json            the list of areas (others already in it are kept)
  <name>/h/<x>_<y>.gz     ground heights of a piece (grid header, then whole metres, differences along each row)
  <name>/t/<x>_<y>.gz     trees (one bit a quarter of a square, photo_roads.py; without it one a square), their heights, and tall buildings
  <name>/ground.gz        coarse heights of the whole area, always loaded
  <name>/b/               buildings: tileset.json points to one <x>_<y>.json per piece
  <name>/br/              bridges
  <name>/img/<z>/<x>/<y>.webp   photos up to zoom 10
  <name>/img/<x>_<y>.pack       photos from zoom 11 down in a piece: see pack()
A new build of an area needs a new name: files are kept by browsers for a week.
"""

import gzip
import json
import math
import shutil
import struct
import sys
from pathlib import Path

import numpy as np

PZ = 11
COARSE = 8  # every 8th height (about 240 m)


def lon_of(x, z=PZ):
    return x / 2**z * 360 - 180


def lat_of(y, z=PZ):
    return math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * y / 2**z))))


def x_of(lon, z=PZ):
    return math.floor((lon + 180) / 360 * 2**z)


def y_of(lat, z=PZ):
    return math.floor((1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * 2**z)


def gz(path, *parts):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(gzip.compress(b"".join(parts), 9, mtime=0))


def heights(a, west, north, dlon, dlat):
    """Grid header (4 doubles, 2 ints, 8 bytes spare) and the heights as differences along each row."""
    d = a.astype(np.int16).copy()
    d[:, 1:] = np.diff(a.astype(np.int16), axis=1)
    return struct.pack("<4d2i8x", west, north, dlon, dlat, a.shape[1], a.shape[0]) + d.astype("<i2").tobytes()


def pack(path, files):
    """4-byte length, a JSON index {"z/x/y": [offset, length]} (offsets from the end of the index), the files."""
    index, off = {}, 0
    for k, p in files:
        n = p.stat().st_size
        index[k] = [off, n]
        off += n
    js = json.dumps(index, separators=(",", ":")).encode()
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("wb") as f:
        f.write(struct.pack("<I", len(js)) + js)
        for _, p in files:
            f.write(p.read_bytes())


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    src, code, out = Path(args[0]), args[1], Path(args[2])
    name = next((a[7:] for a in sys.argv if a.startswith("--name=")), code + "1")
    built = json.loads((src / "patches.json").read_text())
    info = built["patches"][code]
    here, to = src / code, out / name
    w, s, e, n = info["box"]
    xs, ys = range(x_of(w), x_of(e) + 1), range(y_of(n), y_of(s) + 1)

    g = info["grid"]
    dem = np.frombuffer(gzip.decompress((here / "dem.bin.gz").read_bytes()), "<i2").reshape(g["height"], g["width"])
    dem = np.cumsum(dem, axis=1, dtype=np.int16)
    # Coarse: every 8th, up to and past the edge.
    ri, ci = (np.minimum(np.arange(0, k + COARSE, COARSE), k - 1) for k in dem.shape)
    only = next((a[8:] for a in sys.argv if a.startswith("--trees=")), None)
    if not only:
        gz(to / "ground.gz", heights(dem[np.ix_(ri, ci)], g["west"], g["north"], g["stepLon"] * COARSE, g["stepLat"] * COARSE))

    t = info["trees"]
    bits = np.unpackbits(np.frombuffer(gzip.decompress((here / "trees.bin.gz").read_bytes()), np.uint8))[: t["width"] * t["height"]].reshape(t["height"], t["width"])
    high = np.frombuffer(gzip.decompress((src / t["heights"]).read_bytes()), np.uint8).reshape(bits.shape) if t.get("heights") else np.zeros_like(bits)
    # Quarters of squares, with the roads clear.
    quarters = np.unpackbits(np.frombuffer(gzip.decompress((src / t["quarters"]).read_bytes()), np.uint8))[: 4 * bits.size].reshape(2 * t["height"], 2 * t["width"]) if t.get("quarters") else None
    tall = np.frombuffer(gzip.decompress((src / info["buildings"]["tall"]).read_bytes()), "<i4").reshape(-1, 4)

    def cut(grid, W, S, E, N, margin):
        """The rows and columns of a grid that cover a box."""
        c0 = max(0, math.floor((W - grid["west"]) / grid["stepLon"]) - margin)
        c1 = min(grid["width"], math.floor((E - grid["west"]) / grid["stepLon"]) + 2 + margin)
        r0 = max(0, math.floor((grid["north"] - N) / grid["stepLat"]) - margin)
        r1 = min(grid["height"], math.floor((grid["north"] - S) / grid["stepLat"]) + 2 + margin)
        return r0, r1, c0, c1

    for x in xs:
        for y in ys:
            W, E, N, S = lon_of(x), lon_of(x + 1), lat_of(y), lat_of(y + 1)
            r0, r1, c0, c1 = cut(g, W, S, E, N, 1)
            if not only:
                gz(to / "h" / f"{x}_{y}.gz", heights(dem[r0:r1, c0:c1], g["west"] + c0 * g["stepLon"], g["north"] - r0 * g["stepLat"], g["stepLon"], g["stepLat"]))
            r0, r1, c0, c1 = cut(t, W, S, E, N, 0)
            b, h = bits[r0:max(r0, r1), c0:max(c0, c1)], high[r0:max(r0, r1), c0:max(c0, c1)]
            lon, lat = tall[:, 0] / 1e6, tall[:, 1] / 1e6
            mine = tall[(lon >= W) & (lon < E) & (lat > S) & (lat <= N)]
            r1, c1 = max(r0, r1), max(c0, c1)
            if quarters is not None:
                b = quarters[2 * r0 : 2 * r1, 2 * c0 : 2 * c1]
                h = h * b.reshape(r1 - r0, 2, c1 - c0, 2).any((1, 3))
            else:
                h = h * b
            head = struct.pack("<4d2i2i", t["west"] + c0 * t["stepLon"], t["north"] - r0 * t["stepLat"], t["stepLon"], t["stepLat"], c1 - c0, r1 - r0, len(mine), int(quarters is not None))
            gz(to / (only or "t") / f"{x}_{y}.gz", head, mine.astype("<i4").tobytes(), np.packbits(b).tobytes(), h.astype(np.uint8).tobytes())

    if only:
        lf = out / "patches.json"
        listed = json.loads(lf.read_text())
        listed["patches"][code]["pieces"]["trees"] = only
        lf.write_text(json.dumps(listed, indent=1))
        print(f"{code}: trees again, in {to / only}")
        return

    # Buildings: a small list for each piece, and one over them.
    ts = json.loads((here / "b" / "tileset.json").read_text())
    groups = {}
    for c in ts["root"]["children"]:
        r = c["boundingVolume"]["region"]
        groups.setdefault((x_of(math.degrees((r[0] + r[2]) / 2)), y_of(math.degrees((r[1] + r[3]) / 2))), []).append(c)
    kids = []
    (to / "b").mkdir(parents=True, exist_ok=True)
    for (x, y), cs in sorted(groups.items()):
        rs = np.array([c["boundingVolume"]["region"] for c in cs])
        region = [*rs[:, :2].min(0), *rs[:, 2:4].max(0), rs[:, 4].min(), rs[:, 5].max()]
        root = {"boundingVolume": {"region": region}, "geometricError": ts["root"]["geometricError"], "refine": "ADD", "children": cs}
        (to / "b" / f"{x}_{y}.json").write_text(json.dumps({"asset": ts["asset"], "geometricError": ts["root"]["geometricError"], "root": root}, separators=(",", ":")))
        kids.append({"boundingVolume": {"region": region}, "geometricError": ts["root"]["geometricError"], "refine": "ADD", "content": {"uri": f"{x}_{y}.json"}})
    ts["root"]["children"] = kids
    (to / "b" / "tileset.json").write_text(json.dumps(ts, separators=(",", ":")))
    for f in (here / "b").glob("*.glb"):
        shutil.copyfile(f, to / "b" / f.name)
    if info.get("bridges"):
        shutil.copytree(here / "br", to / "br", dirs_exist_ok=True)
    shutil.copytree(src / "tex", out / "tex", dirs_exist_ok=True)

    packs = {}
    for f in (here / "img").glob("*/*/*.webp"):
        z, x, y = int(f.parts[-3]), int(f.parts[-2]), int(f.stem)
        if z < PZ:
            p = to / "img" / str(z) / str(x) / f.name
            p.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(f, p)
        else:
            packs.setdefault((x >> (z - PZ), y >> (z - PZ)), []).append((f"{z}/{x}/{y}", f))
    for (x, y), fs in packs.items():
        pack(to / "img" / f"{x}_{y}.pack", sorted(fs))

    # Heights at the runway ends: the game flattens runways before their piece has come.
    ends = {}
    for a in json.loads(Path("src/data/usAirports.json").read_text()):
        r = a["runway"]["ends"]
        if all(w < q["lon"] < e and s < q["lat"] < n for q in r):
            ends[a["code"]] = [round(float(bilinear(dem, g, q["lat"], q["lon"])), 3) for q in r]
    new = {k: v for k, v in info.items() if k not in ("trees", "grid")}
    new.update(dir=name, pieces={"z": PZ, "x": [xs[0], xs[-1]], "y": [ys[0], ys[-1]], "ends": ends})
    new["buildings"] = {"tileset": f"{name}/b/tileset.json", "count": info["buildings"]["count"]}
    if info.get("bridges"):
        new["bridges"] = {"tileset": f"{name}/br/tileset.json", "count": info["bridges"]["count"]}
    lf = out / "patches.json"
    listed = json.loads(lf.read_text()) if lf.exists() else {"patches": {}, "attribution": built["attribution"]}
    listed["patches"][code] = new
    listed["attribution"] = built["attribution"]
    lf.write_text(json.dumps(listed, indent=1))
    size = sum(f.stat().st_size for f in to.rglob("*") if f.is_file())
    print(f"{code}: {len(xs) * len(ys)} pieces, {len(packs)} photo packs, {len(groups)} building lists, runways {ends}, {size / 1e6:.0f} MB")


def bilinear(d, g, lat, lon):
    x, y = (lon - g["west"]) / g["stepLon"], (g["north"] - lat) / g["stepLat"]
    i, j = int(x), int(y)
    fx, fy = x - i, y - j
    return (d[j, i] * (1 - fx) + d[j, i + 1] * fx) * (1 - fy) + (d[j + 1, i] * (1 - fx) + d[j + 1, i + 1] * fx) * fy


if __name__ == "__main__":
    main()
