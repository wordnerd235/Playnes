"""Public-data map patches (test): real aerial photos, terrain and 3D buildings for a few areas,
built only from free public data. No Google, no keys.

  - Photos: USDA NAIP aerial imagery (public domain), via the USGS National Map image service
    (about 0.6 m per pixel, retaken every 2-3 years).
  - Terrain: the AWS Terrain Tiles (Terrarium), which in the US come from USGS 3DEP elevation.
  - Buildings: Overture Maps (OpenStreetMap and other open footprints, ODbL), with heights.

Output (a folder to upload to the map host; see docs/PLAN-sharing-and-google-costs.md):
  <out>/patches.json                  the list of patches: boxes, photo zoom levels, file names
  <out>/<CODE>/img/{z}/{x}/{y}.webp   512-pixel Web Mercator photo tiles (edge tiles fade out)
  <out>/<CODE>/dem.bin.gz             terrain grid (int16 metres, row deltas, gzip)
  <out>/<CODE>/b/tileset.json + *.glb 3D Tiles of the buildings (see photo_buildings.py)

Usage:
  python scripts/world/photo_patches.py <out> [CODE ...]       (photos + terrain)
  python scripts/world/photo_buildings.py <out> [CODE ...]     (buildings, after the above)
"""

import gzip
import io
import json
import math
import sys
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
from PIL import Image

NAIP = (
    "https://imagery.nationalmap.gov/arcgis/rest/services/USGSNAIPImagery/ImageServer/exportImage"
    "?bbox={},{},{},{}&bboxSR=3857&imageSR=3857&size=512,512&format=jpg&compressionQuality=92&f=image"
)
TERRAIN = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"
R = 6378137.0

# Each patch: the outer box (photos down to ~1.9 m), a core box (~0.95 m) and circles around the
# runways (~0.5 m). Zoom numbers are for 512-pixel tiles (one less than the usual 256-pixel ones).
PATCHES = {
    "TRI": {
        "name": "Tri-Cities",
        "outer": (-82.62, 36.27, -82.14, 36.63),
        "core": (-82.52, 36.40, -82.30, 36.56),
        "detail": [(-82.4075, 36.4735, 2.5)],
    },
    "NYC": {
        "name": "New York City",
        "outer": (-74.10, 40.54, -73.68, 40.92),
        "core": (-74.04, 40.62, -73.74, 40.84),
        "detail": [(-73.873, 40.777, 2.0), (-73.786, 40.640, 3.0)],
    },
    # Built the way the whole country would be (photo_airport.py): 1 m photos, 2 m round them, then the
    # national satellite layer ("wide").
    "MOB": {
        "name": "Mobile",
        "outer": (-88.42, 30.55, -87.94, 30.85),
        "core": (-88.36, 30.60, -88.00, 30.80),
        "detail": [(-88.246, 30.6928, 2.6)],  # the runways and the terminal
        "wide": (-88.62, 30.37, -87.74, 31.03),
    },
}
Z_MIN, Z_OUTER, Z_CORE, Z_DETAIL = 9, 15, 16, 17
FADE_M = 700.0  # photos fade into the map around them over this distance at the outer edge
DEM_STEP_M = 15.0


def tile_xy(lon, lat, z):
    n = 2**z
    r = math.radians(lat)
    return (lon + 180) / 360 * n, (1 - math.log(math.tan(r) + 1 / math.cos(r)) / math.pi) / 2 * n


def merc(lon, lat):
    return math.radians(lon) * R, math.log(math.tan(math.pi / 4 + math.radians(lat) / 2)) * R


def tile_range(box, z):
    w, s, e, n = box
    x0, y0 = tile_xy(w, n, z)
    x1, y1 = tile_xy(e, s, z)
    return int(x0), int(x1), int(y0), int(y1)


def tile_bounds(z, x, y):
    size = 2 * math.pi * R / 2**z
    minx = -math.pi * R + x * size
    maxy = math.pi * R - y * size
    return minx, maxy - size, minx + size, maxy


def detail_box(lon, lat, km):
    d = km / 111.32
    dl = d / math.cos(math.radians(lat))
    return (lon - dl, lat - d, lon + dl, lat + d)


def plan(p):
    """Every (z, x, y) photo tile of a patch, plus the availability ranges for the game."""
    ranges = []
    for z in range(Z_MIN, Z_OUTER + 1):
        ranges.append((z, *tile_range(p["outer"], z)))
    ranges.append((Z_CORE, *tile_range(p["core"], Z_CORE)))
    for lon, lat, km in p["detail"]:
        ranges.append((Z_DETAIL, *tile_range(detail_box(lon, lat, km), Z_DETAIL)))
    tiles = set()
    for z, x0, x1, y0, y1 in ranges:
        for x in range(x0, x1 + 1):
            for y in range(y0, y1 + 1):
                tiles.add((z, x, y))
    return sorted(tiles), ranges


def get(url, tries=6):
    for i in range(tries):
        try:
            with urllib.request.urlopen(url, timeout=90) as r:
                return r.read()
        except Exception as e:  # noqa: BLE001 - retry anything (timeouts, 5xx)
            if i == tries - 1:
                raise
            time.sleep(2 + i * 3)
    return b""


def fade_alpha(p, z, x, y):
    """Alpha mask (0-255) fading the photo out near the patch's outer edge, or None if solid."""
    w, s, e, n = p["outer"]
    bx0, by0 = merc(w, s)
    bx1, by1 = merc(e, n)
    # Mercator metres are stretched by 1/cos(lat); fade over real metres.
    k = 1 / math.cos(math.radians((s + n) / 2))
    fade = FADE_M * k
    minx, miny, maxx, maxy = tile_bounds(z, x, y)
    if minx - bx0 > fade and bx1 - maxx > fade and miny - by0 > fade and by1 - maxy > fade:
        return None
    xs = minx + (np.arange(512) + 0.5) / 512 * (maxx - minx)
    ys = maxy - (np.arange(512) + 0.5) / 512 * (maxy - miny)
    dx = np.minimum(xs - bx0, bx1 - xs)[None, :]
    dy = np.minimum(ys - by0, by1 - ys)[:, None]
    d = np.minimum(dx, dy) / fade
    t = np.clip(d, 0, 1)
    t = t * t * (3 - 2 * t)
    return (t * 255).astype(np.uint8)


WATER = np.array([62, 76, 74], np.float32)


def fill_gaps(im):
    """NAIP has no pictures over some open water (it comes back black): paint those parts with
    the tile's own water colour (or a typical one), softly blended at the edges."""
    a = np.asarray(im.convert("RGB"), np.float32)
    gap = a.sum(2) <= 9
    if gap.mean() < 0.002:
        return None
    from PIL import ImageFilter

    m = Image.fromarray((gap * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(5)).filter(ImageFilter.GaussianBlur(2))
    m = np.asarray(m, np.float32)[:, :, None] / 255
    bright = a.sum(2)
    water = a[(~gap) & (bright > 120) & (bright < 330) & (a[:, :, 2] >= a[:, :, 0])]
    colour = np.median(water, axis=0) if len(water) > 3000 else WATER
    out = a * (1 - m) + colour[None, None, :] * m
    return Image.fromarray(np.clip(out, 0, 255).astype(np.uint8))


def raw_tile(out, t):
    """The plain photo for one tile (cached as JPEG), fetched from the NAIP service."""
    z, x, y = t
    f = out / "_raw" / str(z) / str(x) / f"{y}.jpg"
    if not f.exists():
        data = get(NAIP.format(*tile_bounds(z, x, y)))
        f.parent.mkdir(parents=True, exist_ok=True)
        fixed = fill_gaps(Image.open(io.BytesIO(data)))
        if fixed is not None:
            fixed.save(f.with_suffix(".tmp"), "JPEG", quality=92)
        else:
            f.with_suffix(".tmp").write_bytes(data)
        f.with_suffix(".tmp").rename(f)
    return f


def shrunk_tile(out, t):
    """A zoomed-out tile made from its four (already made) children, cached as JPEG."""
    z, x, y = t
    f = out / "_raw" / str(z) / str(x) / f"{y}.jpg"
    if f.exists():
        return f
    big = Image.new("RGB", (1024, 1024))
    for dx in (0, 1):
        for dy in (0, 1):
            c = out / "_raw" / str(z + 1) / str(2 * x + dx) / f"{2 * y + dy}.jpg"
            if c.exists():
                big.paste(Image.open(c).convert("RGB"), (dx * 512, dy * 512))
    f.parent.mkdir(parents=True, exist_ok=True)
    big.resize((512, 512), Image.LANCZOS).save(f.with_suffix(".tmp"), "JPEG", quality=92)
    f.with_suffix(".tmp").rename(f)
    return f


def photo_tile(out, code, p, t, raw):
    z, x, y = t
    f = out / code / "img" / str(z) / str(x) / f"{y}.webp"
    if f.exists():
        return 0
    im = Image.open(raw).convert("RGB")
    a = fade_alpha(p, z, x, y)
    if a is not None:
        im = im.convert("RGBA")
        im.putalpha(Image.fromarray(a))
    f.parent.mkdir(parents=True, exist_ok=True)
    tmp = f.with_suffix(".tmp")
    im.save(tmp, "WEBP", quality=76, method=5)
    tmp.rename(f)
    return f.stat().st_size


def despike(g):
    """Bridge towers and piers left in the elevation data stick up out of the water as green
    spikes. On low flat ground (around sea level) knock anything well above its surroundings
    back down; hills and mountains are left alone."""
    from scipy.ndimage import median_filter

    med = median_filter(g, size=9)
    spike = (med < 6) & (g > med + 6)
    return np.where(spike, med, g)


def terrain_grid(p, step=DEM_STEP_M):
    """Heights (m) on a regular lat/lon grid over the outer box, from Terrarium z14 tiles."""
    w, s, e, n = p["outer"]
    lat0 = (s + n) / 2
    step_lat = step / 111320
    step_lon = step / (111320 * math.cos(math.radians(lat0)))
    W = int(round((e - w) / step_lon)) + 1
    H = int(round((n - s) / step_lat)) + 1
    z = 14
    x0, x1, y0, y1 = tile_range(p["outer"], z)
    mos = np.zeros(((y1 - y0 + 1) * 256, (x1 - x0 + 1) * 256), np.float32)

    def fetch(xy):
        x, y = xy
        im = np.asarray(Image.open(io.BytesIO(get(TERRAIN.format(z=z, x=x, y=y)))).convert("RGB"), np.float32)
        return x, y, im[:, :, 0] * 256 + im[:, :, 1] + im[:, :, 2] / 256 - 32768

    with ThreadPoolExecutor(16) as ex:
        for x, y, h in ex.map(fetch, [(x, y) for x in range(x0, x1 + 1) for y in range(y0, y1 + 1)]):
            mos[(y - y0) * 256 : (y - y0 + 1) * 256, (x - x0) * 256 : (x - x0 + 1) * 256] = h
    # A few broken points (32,767 m high): the nearest good one's height. (No US ground is over 4,500 m.)
    bad = (mos > 4500) | (mos < -500)
    if bad.any():
        from scipy.ndimage import binary_dilation, distance_transform_edt

        near = distance_transform_edt(binary_dilation(bad, iterations=2), return_distances=False, return_indices=True)
        mos = mos[near[0], near[1]]
    lons = w + np.arange(W) * step_lon
    lats = n - np.arange(H) * step_lat
    n2 = 2**z
    px = ((lons + 180) / 360 * n2 - x0) * 256 - 0.5
    r = np.radians(lats)
    py = ((1 - np.log(np.tan(r) + 1 / np.cos(r)) / math.pi) / 2 * n2 - y0) * 256 - 0.5
    PX, PY = np.meshgrid(px, py)
    ix = np.clip(np.floor(PX).astype(int), 0, mos.shape[1] - 2)
    iy = np.clip(np.floor(PY).astype(int), 0, mos.shape[0] - 2)
    fx = np.clip(PX - ix, 0, 1)
    fy = np.clip(PY - iy, 0, 1)
    g = (mos[iy, ix] * (1 - fx) + mos[iy, ix + 1] * fx) * (1 - fy) + (mos[iy + 1, ix] * (1 - fx) + mos[iy + 1, ix + 1] * fx) * fy
    g = np.maximum(g, -5)  # sea and rivers: Terrarium can dip below 0 offshore
    return np.round(despike(g)).astype(np.int16), {"west": w, "north": n, "stepLon": step_lon, "stepLat": step_lat, "width": W, "height": H}


def main():
    out = Path(sys.argv[1])
    codes = sys.argv[2:] or [c for c, p in PATCHES.items() if "wide" not in p]
    index_f = out / "patches.json"
    index = json.loads(index_f.read_text()) if index_f.exists() else {"patches": {}}
    index["attribution"] = (
        "Aerial photos: USDA NAIP via USGS. Terrain: USGS 3DEP via AWS Terrain Tiles. "
        "Buildings: © OpenStreetMap contributors and others, via Overture Maps (ODbL)."
    )
    for code in codes:
        p = PATCHES[code]
        tiles, ranges = plan(p)
        print(f"{code}: {len(tiles)} photo tiles", flush=True)
        t0 = time.time()
        raw_dir = out / code
        fetch = [t for t in tiles if t[0] >= Z_OUTER]
        done = 0
        with ThreadPoolExecutor(16) as ex:
            for _ in ex.map(lambda t: raw_tile(raw_dir, t), fetch):
                done += 1
                if done % 250 == 0:
                    print(f"  fetched {done}/{len(fetch)}, {time.time() - t0:.0f} s", flush=True)
        for z in range(Z_OUTER - 1, Z_MIN - 1, -1):
            level = [t for t in tiles if t[0] == z]
            with ThreadPoolExecutor(8) as ex:
                list(ex.map(lambda t: shrunk_tile(raw_dir, t), level))
        total = 0
        with ThreadPoolExecutor(8) as ex:
            for size in ex.map(lambda t: photo_tile(out, code, p, t, raw_dir / "_raw" / str(t[0]) / str(t[1]) / f"{t[2]}.jpg"), tiles):
                total += size
        print(f"  photos: {len(tiles)} tiles, {total / 1e6:.0f} MB, {time.time() - t0:.0f} s", flush=True)
        dem, grid = terrain_grid(p)
        delta = dem.copy()
        delta[:, 1:] = np.diff(dem, axis=1)
        (out / code / "dem.bin.gz").write_bytes(gzip.compress(delta.astype("<i2").tobytes(), 9))
        print(f"  terrain {grid['width']}x{grid['height']}, {int(dem.min())}..{int(dem.max())} m", flush=True)
        prev = index["patches"].get(code, {})
        index["patches"][code] = {
            **prev,
            "name": p["name"],
            "box": p["outer"],
            "fadeM": FADE_M,
            "tiles": [list(r) for r in ranges],
            "grid": grid,
        }
        index_f.write_text(json.dumps(index, indent=1))
    print("done")


if __name__ == "__main__":
    main()
