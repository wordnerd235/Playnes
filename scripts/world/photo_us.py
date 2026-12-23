"""The national photo map's base layer: a real-colour satellite picture of the lower 48 states.

Source: the ESA WorldCover 2021 Sentinel-2 yearly median picture (10 m, cloud-free, evenly lit, no
seams between states), licence CC BY 4.0. The credit must be shown wherever it is used:
"© ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021)".

Not used by the game yet. Makes 512-pixel Web Mercator WebP tiles <out>/<z>/<x>/<y>.webp:
zoom 12 (15 m a pixel) from the picture's half-size copy, or zoom 13 (7.5 m, all the detail the
picture has; four times the download). (The zooms below it still need their own step.) It can be
stopped and started again: it works in blocks of 8 x 8 tiles and skips the ones already made (<out>/done/).

Usage: python scripts/world/photo_us.py <out> <squares.json> [zoom=12] [workers=4] [w,s,e,n]
  squares.json: {"lat,lon west": [key, bytes]} of the one-degree squares (made by --list)
Needs rasterio, numpy, pillow.
"""

import json
import math
import os
import re
import sys
import time
import urllib.parse
import urllib.request
from concurrent.futures import ProcessPoolExecutor, as_completed
from pathlib import Path

HOST = "https://esa-worldcover-s2.s3.amazonaws.com/"
os.environ.setdefault("GDAL_DISABLE_READDIR_ON_OPEN", "EMPTY_DIR")
os.environ.setdefault("CPL_VSIL_CURL_ALLOWED_EXTENSIONS", ".tif")
os.environ.setdefault("GDAL_HTTP_MERGE_CONSECUTIVE_RANGES", "YES")
os.environ.setdefault("GDAL_HTTP_MAX_RETRY", "5")
os.environ.setdefault("GDAL_HTTP_RETRY_DELAY", "2")
os.environ.setdefault("GDAL_CACHEMAX", "256")
if os.environ.get("SSL_CERT_FILE"):
    os.environ.setdefault("CURL_CA_BUNDLE", os.environ["SSL_CERT_FILE"])

T = 512
N = 8  # tiles along a block's side
R = 20037508.342789244
US = (-125.0, 24.3, -66.7, 49.5)


def squares_list(path):
    out = {}
    for lat in range(24, 50):
        tok = None
        while True:
            u = f"{HOST}?list-type=2&prefix=rgbnir/2021/N{lat:02d}/" + (f"&continuation-token={urllib.parse.quote(tok)}" if tok else "")
            r = urllib.request.urlopen(u, timeout=60).read().decode()
            for k, size in re.findall(r"<Key>(.*?)</Key>.*?<Size>(\d+)", r):
                m = re.search(r"N(\d\d)W(\d\d\d)_S2RGB", k)
                if m and 66 <= int(m[2]) <= 125:
                    out[f"{m[1]},{m[2]}"] = [k, int(size)]
            t = re.search(r"<NextContinuationToken>(.*?)<", r)
            if not t:
                break
            tok = t[1]
    Path(path).write_text(json.dumps(out))
    print(len(out), "squares")


def tile_x(lon, z):
    return (lon + 180) / 360 * 2**z


def tile_y(lat, z):
    return (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * 2**z


def lon_of(x, z):
    return x / 2**z * 360 - 180


def lat_of(y, z):
    return math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * y / 2**z))))


def picture(a):
    """Reflectance (x 10,000) to screen colours: haze off, a soft shoulder so deserts, salt and snow keep
    their detail, and a little more colour (the yearly median is a bit grey)."""
    import numpy as np

    x = a.astype("float32")
    x -= np.array([150, 190, 170], "float32")[:, None, None]
    x = np.clip(x, 0, None) / 10000
    y = 1 - np.exp(-x * 6.6)
    y = y ** (1 / 1.75)
    grey = 0.3 * y[0] + 0.59 * y[1] + 0.11 * y[2]
    y = grey + (y - grey) * 1.12
    return (np.clip(y, 0, 1) * 255 + 0.5).astype("uint8")


def block(job):
    out, z, bx, by, squares = job
    import numpy as np
    import rasterio
    from PIL import Image
    from rasterio.enums import Resampling
    from rasterio.transform import from_bounds
    from rasterio.warp import reproject

    size = T * N
    side = 2 * R / 2**z * N
    west, north = -R + bx * side, R - by * side
    dst_t = from_bounds(west, north - side, west + side, north, size, size)
    acc = np.zeros((3, size, size), "uint16")
    half = z <= 12
    for la in range(math.floor(lat_of((by + 1) * N, z)), math.floor(lat_of(by * N, z)) + 1):
        for lo in range(math.floor(lon_of(bx * N, z)), math.floor(lon_of((bx + 1) * N, z)) + 1):
            sq = squares.get(f"{la:02d},{-lo:03d}")
            if not sq:
                continue
            for attempt in range(4):
                try:
                    one = np.zeros_like(acc)
                    with rasterio.open(f"/vsicurl/{HOST}{sq[0]}", **({"overview_level": 0} if half else {})) as d:
                        reproject(
                            rasterio.band(d, [1, 2, 3]), one, dst_transform=dst_t, dst_crs="EPSG:3857",
                            src_nodata=0, dst_nodata=0, resampling=Resampling.cubic, warp_mem_limit=256,
                        )
                    break
                except Exception:  # (a dropped connection: try again, and say so if it keeps failing)
                    if attempt == 3:
                        raise
                    time.sleep(3 * (attempt + 1))
            acc = np.where(acc == 0, one, acc)
    have = acc.any(axis=0)
    n = b = 0
    if have.any():
        rgb = picture(acc).transpose(1, 2, 0)
        # Gaps (salt flats now dry, now wet; ships' wakes): the nearest colour. Open sea beyond the
        # picture: from the nearest water's colour to deep blue within 150 pixels.
        if not have.all():
            from scipy.ndimage import distance_transform_edt

            far, near = distance_transform_edt(~have, return_indices=True)
            sea = np.clip((far - 40) / 110, 0, 1)[..., None]
            rgb = (rgb[near[0], near[1]] * (1 - sea) + np.array([20, 40, 62]) * sea + 0.5).astype("uint8")
        for ty in range(N):
            for tx in range(N):
                s = (slice(ty * T, ty * T + T), slice(tx * T, tx * T + T))
                if not have[s].any():
                    continue
                p = Path(out) / str(z) / str(bx * N + tx)
                p.mkdir(parents=True, exist_ok=True)
                f = p / f"{by * N + ty}.webp"
                Image.fromarray(rgb[s]).save(f, quality=78, method=2)
                n += 1
                b += f.stat().st_size
    d = Path(out) / "done"
    d.mkdir(exist_ok=True)
    (d / f"{z}_{bx}_{by}").write_text(f"{n} {b}")
    return n, b


def main():
    if sys.argv[1] == "--list":
        return squares_list(sys.argv[2])
    out, squares = Path(sys.argv[1]), json.loads(Path(sys.argv[2]).read_text())
    z = int(sys.argv[3]) if len(sys.argv) > 3 else 12
    workers = int(sys.argv[4]) if len(sys.argv) > 4 else 4
    w, s, e, n = map(float, sys.argv[5].split(",")) if len(sys.argv) > 5 else US
    out.mkdir(parents=True, exist_ok=True)
    jobs = []
    for bx in range(int(tile_x(w, z)) // N, int(tile_x(e, z)) // N + 1):
        for by in range(int(tile_y(n, z)) // N, int(tile_y(s, z)) // N + 1):
            near = {}
            for la in range(math.floor(lat_of((by + 1) * N, z)), math.floor(lat_of(by * N, z)) + 1):
                for lo in range(math.floor(lon_of(bx * N, z)), math.floor(lon_of((bx + 1) * N, z)) + 1):
                    k = f"{la:02d},{-lo:03d}"
                    if k in squares:
                        near[k] = squares[k]
            if near and not (out / "done" / f"{z}_{bx}_{by}").exists():
                jobs.append((str(out), z, bx, by, near))
    print(len(jobs), "blocks to make", flush=True)
    t0, tiles, size, bad = time.time(), 0, 0, 0
    with ProcessPoolExecutor(workers) as ex:
        fs = {ex.submit(block, j): j for j in jobs}
        for i, f in enumerate(as_completed(fs)):
            try:
                a, b = f.result()
                tiles, size = tiles + a, size + b
            except Exception as err:
                bad += 1
                print("failed", fs[f][1:4], str(err)[:160], flush=True)
            if i % 25 == 24 or i == len(jobs) - 1:
                t = time.time() - t0
                print(f"{i + 1}/{len(jobs)} blocks, {tiles} tiles, {size / 1e6:.0f} MB, {t / 60:.0f} min, about {t / (i + 1) * (len(jobs) - i - 1) / 60:.0f} min left, {bad} failed", flush=True)


if __name__ == "__main__":
    main()
