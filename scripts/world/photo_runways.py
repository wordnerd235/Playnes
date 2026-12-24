"""Where each runway's painted markings really are, for the photo map (see photo_airport.py).

The airport list gives a runway's ends to a few metres; the game paints crisp markings on top of
the photo (up close a photo's dots are half a metre), so they must sit exactly on the photo's own.
For each end this slides the standard threshold stripes and aiming points (FAA AC 150/5340-1)
over the photo until they match best. Ends that don't match well (other markings, a displaced
threshold, an old photo) are left out, and the photo shows alone there.

  patches.json: runways: {MOB: {"ends": [[lat, lon], [lat, lon]], "bars": [true, true], "match": [0.8, 0.7]}}
  (in the order of the airport list's own ends)

Usage: python scripts/world/photo_runways.py <out> <CODE>
"""

import json
import math
import sys
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates

sys.path.insert(0, str(Path(__file__).resolve().parent))
from photo_patches import PATCHES, tile_xy  # noqa: E402

FT = 0.3048
STRIPES = {60: 4, 75: 6, 100: 8, 150: 12, 200: 16}  # threshold stripes by runway width (ft)
STEP = 0.25  # m
ALONG, ACROSS = 25.0, 9.0  # how far to look (m)
GOOD = 0.45


def markings(width_ft):
    """Painted rectangles near a runway's end: (from, to, left, right) in metres from the threshold and centreline."""
    n = STRIPES[min(STRIPES, key=lambda w: abs(w - width_ft))]
    w = 5.75 * FT
    out = []
    for side in (-1, 1):
        for i in range(n // 2):
            a = w + i * 2 * w  # (a double gap in the middle)
            out.append((20 * FT, 170 * FT, *sorted((side * a, side * (a + w)))))
        if width_ft >= 100:
            out.append((1020 * FT, 1170 * FT, *sorted((side * 36 * FT, side * 66 * FT))))
    return out


class Photo:
    def __init__(self, folder):
        self.folder, self.open = folder, {}

    def tile(self, z, x, y):
        if (z, x, y) not in self.open:
            f = self.folder / "_raw" / str(z) / str(x) / f"{y}.jpg"
            self.open[(z, x, y)] = np.asarray(Image.open(f).convert("L"), np.float32) if f.exists() else None
        return self.open[(z, x, y)]

    def at(self, lat, lon):
        """Brightness at points (the sharpest zoom that has them all)."""
        for z in (17, 16):
            n = 2**z * 512
            px = (lon + 180) / 360 * n
            py = (1 - np.arcsinh(np.tan(np.radians(lat))) / math.pi) / 2 * n
            x0, x1, y0, y1 = int(px.min() // 512), int(px.max() // 512), int(py.min() // 512), int(py.max() // 512)
            t = [[self.tile(z, x, y) for x in range(x0, x1 + 1)] for y in range(y0, y1 + 1)]
            if all(v is not None for r in t for v in r):
                return map_coordinates(np.block(t), [py - y0 * 512 - 0.5, px - x0 * 512 - 0.5], order=1)
        return None


def fit(photo, a, b, width_ft):
    kx = 111320 * math.cos(math.radians(a["lat"]))
    dx, dy = (b["lon"] - a["lon"]) * kx, (b["lat"] - a["lat"]) * 111320
    ux, uy = dx / math.hypot(dx, dy), dy / math.hypot(dx, dy)
    s, x = np.arange(-ALONG - 5, 370 + ALONG, STEP), np.arange(-30 - ACROSS, 30 + ACROSS, STEP)
    S, X = np.meshgrid(s, x, indexing="ij")
    where = lambda S, X: (a["lat"] + (uy * S - ux * X) / 111320, a["lon"] + (ux * S + uy * X) / kx)  # noqa: E731
    pic = photo.at(*where(S, X))
    if pic is None:
        return None
    pic = pic - gaussian_filter(pic, 6 / STEP)  # (only the paint's own contrast, not patches of light and dark)
    # The pattern, softened like the photo; compared only where there is paint, and a little round it.
    s2, x2 = np.arange(-5, 370, STEP), np.arange(-30, 30, STEP)
    mark, near = np.zeros((len(s2), len(x2)), np.float32), np.zeros((len(s2), len(x2)), bool)
    for s0, s1, x0, x1 in markings(width_ft):
        i, j = (s2 >= s0) & (s2 < s1), (x2 >= x0) & (x2 < x1)
        mark[np.ix_(i, j)] = 1
        near[np.ix_((s2 >= s0 - 6) & (s2 < s1 + 6), (x2 >= x0 - 2) & (x2 < x1 + 2))] = True
    mark = gaussian_filter(mark, 0.35 / STEP)
    mark -= gaussian_filter(mark, 6 / STEP)
    m = mark[near] - mark[near].mean()
    m /= np.linalg.norm(m)
    ni, nj = np.nonzero(near)
    best = (-1, 0, 0)
    ko, kc = int(ALONG / STEP), int(ACROSS / STEP)

    def score(i, j):
        v = pic[ni + i, nj + j]
        v = v - v.mean()
        return float((v * m).sum() / max(1e-6, np.linalg.norm(v)))

    for step, span in ((3, None), (1, 4)):  # roughly everywhere, then finely round the best
        ci, cj = best[1], best[2]
        for i in range(0, 2 * ko, step) if span is None else range(max(0, ci - span), min(2 * ko, ci + span + 1)):
            for j in range(0, 2 * kc, 2 if span is None else 1) if span is None else range(max(0, cj - span), min(2 * kc, cj + span + 1)):
                best = max(best, (score(i, j), i, j))
    ds, dxx = best[1] * STEP - ALONG, best[2] * STEP - ACROSS
    lat, lon = where(np.array(ds), np.array(dxx))
    # Touchdown bars (500 ft in: three each side) mark a runway for instrument landings, which also has edge lines.
    def bright(s0, s1, x0, x1):
        i = (s >= ds + s0) & (s < ds + s1)
        return float(pic[np.ix_(i, (x >= dxx + x0) & (x < dxx + x1))].mean())

    bars = np.mean([bright(500 * FT, 575 * FT, *sorted((k * a * FT, k * (a + 6) * FT))) for k in (-1, 1) for a in (36, 47, 58)])
    gaps = np.mean([bright(500 * FT, 575 * FT, *sorted((k * a * FT, k * (a + 5) * FT))) for k in (-1, 1) for a in (42, 53)])
    strip = np.mean([bright(s0, s1, x0, x1) for s0, s1, x0, x1 in markings(width_ft)])
    return best[0], ds, dxx, bool(width_ft >= 100 and bars - gaps > 0.3 * strip), [round(float(lat), 7), round(float(lon), 7)]


def main():
    out, code = Path(sys.argv[1]), sys.argv[2]
    w, s, e, n = PATCHES[code]["core"]
    photo, found = Photo(out / code), {}
    seen = {}
    for f in ("usAirports.json",):
        for a in json.loads((Path(__file__).resolve().parents[2] / "src/data" / f).read_text()):
            seen[a["code"]] = a
    for a in seen.values():
        if not (w < a["lon"] < e and s < a["lat"] < n):
            continue
        r = a["runway"]
        got = [fit(photo, r["ends"][i], r["ends"][1 - i], r["widthFt"]) for i in (0, 1)]
        for end, g in zip(r["ends"], got):
            print(f"  {a['code']} {end['id']}: " + ("no photo" if g is None else f"match {g[0]:.2f}, {g[1]:+.1f} m along, {g[2]:+.1f} m across, " + ("touchdown bars" if g[3] else "no touchdown bars")), flush=True)
        if all(g and g[0] >= GOOD for g in got):
            found[a["code"]] = {"ends": [g[4] for g in got], "bars": [g[3] for g in got], "match": [round(g[0], 2) for g in got]}
    index = json.loads((out / "patches.json").read_text())
    index["patches"][code]["runways"] = found
    (out / "patches.json").write_text(json.dumps(index, indent=1))
    print(f"  {len(found)} runways lined up", flush=True)


if __name__ == "__main__":
    main()
