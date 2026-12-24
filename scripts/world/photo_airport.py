"""A photo map area built the way the whole country would be (see photo_patches.py for the area's boxes):

  - "core":  1 m aerial photos (zoom 16)      - "outer": 2 m aerial photos (zoom 15)
  - "wide":  the national satellite layer (photo_us.py, zoom 12), its colours fitted to the photos and
             blended into them over 1.5 km, so no edge shows.

The photos were taken on different days: their broad colours (over a couple of km) are drawn most of the way to the
satellite layer's, and wide water (ESA WorldCover's land and water map) takes the satellite layer's colour, with the
photo's own ripples, ships and bridges kept.

The photos are asked for in pieces of 4 x 4 tiles, eight at once: about seven times faster than one by one.

Usage: python scripts/world/photo_airport.py <out> <CODE> <folder of the national layer, with 12/x/y.webp>
Then, in this order: photo_trees.py, photo_lidar.py (also measures the buildings), photo_buildings.py, photo_bridges.py.
Upload with PREFIX=next/ (photo_upload.py): Test3 reads that list as well as the main one (src/world/photoData.ts).
"""

import gzip
import io
import json
import math
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from multiprocessing import Pool
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.ndimage import binary_dilation, binary_erosion, distance_transform_edt, gaussian_filter

sys.path.insert(0, str(Path(__file__).resolve().parent))
from photo_patches import FADE_M, NAIP, PATCHES, Z_CORE, Z_DETAIL, Z_MIN, Z_OUTER, detail_box, fade_alpha, fill_gaps, get, merc, shrunk_tile, terrain_grid, tile_bounds, tile_range  # noqa: E402

K = 4  # tiles along a piece's side
Z_BASE = 12
BLEND_M = 1500.0
WIDE_DEM_M = 30.0
EVEN = 0.75  # how much of the photos' broad colour difference is taken out
LAND = "/vsicurl/https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_{}_Map.tif"


def cells(box, z):
    x0, x1, y0, y1 = tile_range(box, z)
    return [(z, x, y) for x in range(x0, x1 + 1) for y in range(y0, y1 + 1)]


def raw(folder, t):
    return folder / "_raw" / str(t[0]) / str(t[1]) / f"{t[2]}.jpg"


def fetch_piece(folder, z, px, py, want):
    todo = [t for t in want if not raw(folder, t).exists()]
    if not todo:
        return 0
    a, b = tile_bounds(z, px * K, py * K), tile_bounds(z, px * K + K - 1, py * K + K - 1)
    url = NAIP.replace("512,512", f"{512 * K},{512 * K}").format(a[0], b[1], b[2], a[3])
    im = Image.open(io.BytesIO(get(url))).convert("RGB")
    im = fill_gaps(im) or im
    for t in todo:
        x, y = (t[1] - px * K) * 512, (t[2] - py * K) * 512
        f = raw(folder, t)
        f.parent.mkdir(parents=True, exist_ok=True)
        im.crop((x, y, x + 512, y + 512)).save(f.with_suffix(".tmp"), "JPEG", quality=92)
        f.with_suffix(".tmp").rename(f)
    return len(todo)


def inside(box, z, x, y, metres):
    """0 at the box's edge and outside, 1 from `metres` inside it, for each pixel of a tile."""
    w, s, e, n = box
    bx0, by0 = merc(w, s)
    bx1, by1 = merc(e, n)
    fade = metres / math.cos(math.radians((s + n) / 2))
    minx, miny, maxx, maxy = tile_bounds(z, x, y)
    c = (np.arange(512) + 0.5) / 512
    xs, ys = minx + c * (maxx - minx), maxy - c * (maxy - miny)
    d = np.minimum(np.minimum(xs - bx0, bx1 - xs)[None, :], np.minimum(ys - by0, by1 - ys)[:, None]) / fade
    t = np.clip(d, 0, 1)
    return (t * t * (3 - 2 * t)).astype(np.float32)


class Base:
    """The national layer over the wide box, as one picture."""

    def __init__(self, folder, box):
        x0, x1, y0, y1 = tile_range(box, Z_BASE)
        self.x0, self.y0 = x0 - 1, y0 - 1
        self.a = np.zeros(((y1 - y0 + 3) * 512, (x1 - x0 + 3) * 512, 3), np.uint8)
        for x in range(x0 - 1, x1 + 2):
            for y in range(y0 - 1, y1 + 2):
                f = folder / str(Z_BASE) / str(x) / f"{y}.webp"
                if f.exists():
                    self.a[(y - self.y0) * 512 : (y - self.y0 + 1) * 512, (x - self.x0) * 512 : (x - self.x0 + 1) * 512] = np.asarray(Image.open(f).convert("RGB"))
        self.water = self.wide_water()
        self.fill_sea()
        self.im = Image.fromarray(self.a)

    def wide_water(self):
        """Water at least about 200 m across (0..1, soft at the shore), on this picture's grid."""
        import rasterio
        from rasterio.enums import Resampling
        from rasterio.transform import from_bounds
        from rasterio.warp import reproject

        h, w = self.a.shape[:2]
        a = tile_bounds(Z_BASE, self.x0, self.y0)
        b = tile_bounds(Z_BASE, self.x0 + w // 512 - 1, self.y0 + h // 512 - 1)
        lon = lambda x: math.degrees(x / 6378137.0)  # noqa: E731
        lat = lambda y: math.degrees(math.atan(math.sinh(y / 6378137.0)))  # noqa: E731
        got = np.zeros((h, w), np.uint8)
        for la in range(int(lat(b[1]) // 3) * 3, int(lat(a[3]) // 3) * 3 + 1, 3):
            for lo in range(int(lon(a[0]) // 3) * 3, int(lon(b[2]) // 3) * 3 + 1, 3):
                one = np.zeros_like(got)
                with rasterio.open(LAND.format(f"N{la:02d}W{-lo:03d}")) as d:
                    reproject(rasterio.band(d, 1), one, dst_transform=from_bounds(a[0], b[1], b[2], a[3], w, h), dst_crs="EPSG:3857", resampling=Resampling.nearest)
                got = np.where(got == 0, one, got)
        wet = (got == 80) | (got == 0)
        disc = np.hypot(*np.mgrid[-5:6, -5:6]) <= 5.5
        wide = binary_erosion(wet, disc, border_value=1)
        wide = binary_dilation(wide, disc, iterations=1) & wet
        return gaussian_filter(wide.astype(np.float32), 1.2)

    def fill_sea(self):
        """The satellite picture has holes in some bays (painted deep blue by photo_us.py, for the open sea):
        the colour of the water around them instead."""
        c = self.a.astype(np.int16)
        hole = (np.abs(c - np.array([20, 40, 62])).max(2) <= 40) & (c[..., 2] - c[..., 0] > 25) & (self.water > 0.9)
        hole = binary_erosion(hole, iterations=8)
        if hole.any():  # (the blue starts some 130 pixels before the hole itself)
            hole = (distance_transform_edt(~hole) < 135) & (self.water > 0.5)
        if hole.any():
            near = distance_transform_edt(hole, return_indices=True)[1]
            v = self.a[near[0], near[1]].astype(np.float32)
            v = np.stack([gaussian_filter(v[..., k], 25) for k in range(3)], -1)
            m = gaussian_filter(hole.astype(np.float32), 6)[..., None]
            self.a = np.clip(self.a * (1 - m) + v * m, 0, 255).astype(np.uint8)
            print(f"  {hole.mean() * 100:.1f}% of the satellite picture was a hole in the water", flush=True)

    def part(self, pics, z, x, y):
        """One tile's piece (512 x 512) of a picture, or of three, that covers the same ground as this one."""
        f = 2.0 ** (Z_BASE - z)
        k = pics[0].size[0] / self.a.shape[1] * 512
        box = tuple((v * f - o) * k for v, o in ((x, self.x0), (y, self.y0), (x + 1, self.x0), (y + 1, self.y0)))
        got = [np.asarray(g.resize((512, 512), Image.BILINEAR, box=box)) for g in pics]
        return got[0] if len(got) == 1 else np.stack(got, -1)

    def even_out(self, folder, box):
        """What to add to the photos so that their broad colours come close to this picture's."""
        h, w = self.a.shape[:2]
        q = 8  # (worked out on an eighth of the size: only broad colours matter here)
        small = lambda g: np.asarray(Image.fromarray(g).resize((w // q, h // q), Image.BOX), np.float32)  # noqa: E731
        pic, ok = np.zeros((h // q, w // q, 3), np.float32), np.zeros((h // q, w // q), np.float32)
        c = 512 // q
        for z, x, y in cells(box, Z_BASE):
            s = (slice((y - self.y0) * c, (y - self.y0 + 1) * c), slice((x - self.x0) * c, (x - self.x0 + 1) * c))
            pic[s] = np.asarray(Image.open(raw(folder, (z, x, y))).convert("RGB").resize((c, c), Image.BOX), np.float32)
            ok[s] = inside(box, z, x, y, 60)[q // 2 :: q, q // 2 :: q] >= 1
        ok *= small(self.water) < 0.05
        sig = 110 / q  # (110 of the full picture's pixels, 13 m each)
        n = np.maximum(gaussian_filter(ok, sig), 1e-3)
        mine = small(self.a)
        d = np.stack([gaussian_filter((mine[..., k] - pic[..., k]) * ok, sig) / n for k in range(3)], -1)
        shift = np.clip(d * EVEN, -45, 45).astype(np.float32)
        self.shift = [Image.fromarray(shift[..., k]) for k in range(3)]
        self.sea = [Image.fromarray(gaussian_filter(self.a[..., k].astype(np.float32), 3)) for k in range(3)]
        self.wet = [Image.fromarray(self.water)]
        print(f"  photos' broad colours moved by {np.abs(shift[ok > 0.5]).mean():.0f} on average", flush=True)

    def photo(self, folder, t):
        a = np.asarray(Image.open(raw(folder, t)).convert("RGB"), np.float32)
        out = a + self.part(self.shift, *t)
        m = self.part(self.wet, *t)[..., None]
        if m.max() > 0.01:
            sig = 24 * 2 ** (t[0] - Z_CORE) if t[0] > Z_BASE else 2
            fine = a - np.stack([gaussian_filter(a[..., k], sig, mode="nearest") for k in range(3)], -1)
            out = out * (1 - m) + (self.part(self.sea, *t) + fine * 0.8) * m
        return out

    def tile(self, z, x, y):
        f = 2.0 ** (Z_BASE - z)
        box = ((x * f - self.x0) * 512, (y * f - self.y0) * 512, ((x + 1) * f - self.x0) * 512, ((y + 1) * f - self.y0) * 512)
        w, h = self.im.size
        if box[0] < 0 or box[1] < 0 or box[2] > w or box[3] > h:  # (a far-out tile: only part of it is in the area)
            big = Image.new("RGB", (512, 512))
            k = 512 / (box[2] - box[0])
            small = self.im.resize((max(1, round(w * k)), max(1, round(h * k))), Image.LANCZOS)
            big.paste(small, (round(-box[0] * k), round(-box[1] * k)))
            return np.asarray(big, np.float32)
        return np.asarray(self.im.resize((512, 512), Image.BICUBIC if z > Z_BASE else Image.LANCZOS, box=box), np.float32)

    def fit(self, folder, box):
        """Colours: the straight-line change (each new colour from the three old ones) that brings this layer
        closest to the photos where both exist."""
        A, B = [], []
        for t in cells(box, Z_BASE):
            f = raw(folder, t)
            m = inside(box, *t, 300) >= 1
            if not f.exists() or not m.any():
                continue
            p = np.asarray(Image.open(f).convert("RGB").resize((128, 128), Image.BOX), np.float32)
            q = np.asarray(Image.fromarray(self.tile(*t).astype(np.uint8)).resize((128, 128), Image.BOX), np.float32)
            m = m[2::4, 2::4] & (self.part([Image.fromarray(self.water)], *t)[2::4, 2::4] < 0.02)
            A.append(q[m]); B.append(p[m])
        A, B = np.concatenate(A), np.concatenate(B)
        M = np.linalg.lstsq(np.column_stack([A, np.ones(len(A))]), B, rcond=None)[0]
        fitted = np.column_stack([A, np.ones(len(A))]) @ M
        # (A best fit is always a little flat: give it back most of the photos' own contrast.)
        k = 1 + 0.8 * (B.std(0) / np.maximum(fitted.std(0), 1) - 1)
        mean = B.mean(0)
        print(f"  national layer's colours fitted: off by {np.abs(A - B).mean():.0f} before, {np.abs(fitted - B).mean():.0f} after", flush=True)
        for i in range(0, self.a.shape[0], 512):
            v = self.a[i : i + 512].reshape(-1, 3).astype(np.float32)
            out = (np.column_stack([v, np.ones(len(v), np.float32)]) @ M - mean) * k + mean
            out[v.sum(1) == 0] = 0
            wet = self.water[i : i + 512].reshape(-1, 1)
            out = out * (1 - wet) + v * wet
            self.a[i : i + 512] = np.clip(out, 0, 255).reshape(-1, self.a.shape[1], 3).astype(np.uint8)
        self.im = Image.fromarray(self.a)


SHARED = ()  # what the helpers (separate processes) all use


def finish(t):
    base, folder, p, look = SHARED
    z, x, y = t
    flat = None
    f = folder / "img" / str(z) / str(x) / f"{y}.webp"
    if z >= Z_CORE:
        a = base.photo(folder, t)
    elif z >= Z_BASE:
        m = inside(p["outer"], z, x, y, BLEND_M)[..., None]
        a = base.tile(z, x, y) if m.min() < 1 else 0
        if m.max() > 0:
            a = a * (1 - m) + base.photo(folder, t) * m
    else:
        a = base.tile(z, x, y)
    im = Image.fromarray(np.clip(a + 0.5, 0, 255).astype(np.uint8))
    if z == Z_BASE:  # (the pictures further out are made from these)
        flat = np.asarray(im)
    alpha = fade_alpha(look, z, x, y)
    if alpha is not None:
        im.putalpha(Image.fromarray(alpha))
    f.parent.mkdir(parents=True, exist_ok=True)
    im.save(f, "WEBP", quality=78, method=4)
    return t, f.stat().st_size, flat


def main():
    out, code, base_dir = Path(sys.argv[1]), sys.argv[2], Path(sys.argv[3])
    p = PATCHES[code]
    folder = out / code
    t0 = time.time()
    core, outer = cells(p["core"], Z_CORE), cells(p["outer"], Z_OUTER)
    have = set(core)
    near = [t for t in outer if not all((Z_CORE, 2 * t[1] + i, 2 * t[2] + j) in have for i in (0, 1) for j in (0, 1))]
    jobs = {}
    fine = sorted({t for d in p["detail"] for t in cells(detail_box(*d), Z_DETAIL)})  # the airport itself: 0.5 m
    for t in core + near + fine:
        jobs.setdefault((t[0], t[1] // K, t[2] // K), []).append(t)
    print(f"{code}: {len(core)} photos at 1 m, {len(near)} more at 2 m, {len(fine)} at 0.5 m, in {len(jobs)} pieces", flush=True)
    with ThreadPoolExecutor(8) as ex:
        n = 0
        for i, got in enumerate(ex.map(lambda kv: fetch_piece(folder, *kv[0], kv[1]), sorted(jobs.items()))):
            n += got
            if i % 20 == 19:
                print(f"  {i + 1}/{len(jobs)} pieces, {n} photos, {time.time() - t0:.0f} s", flush=True)
        for z in range(Z_OUTER, Z_MIN - 1, -1):  # zoomed-out ones, made from the ones above
            list(ex.map(lambda t: shrunk_tile(folder, t), cells(p["outer"], z)))
    base = Base(base_dir, p["wide"])
    base.fit(folder, p["outer"])
    base.even_out(folder, p["outer"])
    look = {"outer": p["wide"]}

    ranges = [(z, *tile_range(p["wide"] if z <= Z_BASE else p["outer"], z)) for z in range(Z_MIN, Z_OUTER + 1)] + [(Z_CORE, *tile_range(p["core"], Z_CORE))]
    ranges += [(Z_DETAIL, *tile_range(detail_box(*d), Z_DETAIL)) for d in p["detail"]]
    todo = [(z, x, y) for z, x0, x1, y0, y1 in ranges for x in range(x0, x1 + 1) for y in range(y0, y1 + 1)]
    global SHARED
    SHARED = (base, folder, p, look)
    size = 0
    with Pool(4) as pool:
        for i, ((_, x, y), n, flat) in enumerate(pool.imap_unordered(finish, [t for t in todo if t[0] >= Z_BASE], 8)):
            size += n
            if flat is not None:
                base.a[(y - base.y0) * 512 : (y - base.y0 + 1) * 512, (x - base.x0) * 512 : (x - base.x0 + 1) * 512] = flat
            if i % 1000 == 999:
                print(f"  {i + 1}/{len(todo)} map pictures, {time.time() - t0:.0f} s", flush=True)
    base.im = Image.fromarray(base.a)
    size += sum(finish(t)[1] for t in todo if t[0] < Z_BASE)
    print(f"  {len(todo)} map pictures, {size / 1e6:.0f} MB, {time.time() - t0:.0f} s", flush=True)
    dem, grid = terrain_grid(look, WIDE_DEM_M)
    delta = dem.copy()
    delta[:, 1:] = np.diff(dem, axis=1)
    (folder / "dem.bin.gz").write_bytes(gzip.compress(delta.astype("<i2").tobytes(), 9))
    index_f = out / "patches.json"
    index = json.loads(index_f.read_text()) if index_f.exists() else {"patches": {}}
    index["attribution"] = (
        "Aerial photos: USDA NAIP via USGS. Terrain: USGS 3DEP via AWS Terrain Tiles. Buildings: © OpenStreetMap contributors and others, via "
        "Overture Maps (ODbL). Beyond the photos: © ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021)."
    )
    index["patches"][code] = {**index["patches"].get(code, {}), "name": p["name"], "box": p["wide"], "fadeM": FADE_M, "tiles": [list(r) for r in ranges], "grid": grid}
    index_f.write_text(json.dumps(index, indent=1))
    print(f"  terrain {grid['width']}x{grid['height']}, {int(dem.min())}..{int(dem.max())} m; done, {time.time() - t0:.0f} s", flush=True)


if __name__ == "__main__":
    main()
