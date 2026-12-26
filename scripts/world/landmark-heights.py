"""Writes src/data/landmarkHeights.json: how high (m above the sea) to fly past each landmark of
src/data/landmarks.ts: 170 m over the highest ground within 2.5 km, or 60 m over what stands there;
and the height of the ground at the landmark itself.
Run:  python3 scripts/world/landmark-heights.py <folder for the elevation tiles>   (the same as hills.py)
"""
import io, json, math, os, subprocess, sys, urllib.request
import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
DIR = sys.argv[1]; Z = 11
L = json.loads(subprocess.check_output(["node", "-e", 'import("%s/src/data/landmarks.ts").then(m=>console.log(JSON.stringify(m.LANDMARKS)))' % ROOT], stderr=subprocess.DEVNULL))


def dem(la, lo):
    n = 2 ** Z; x = (lo + 180) / 360 * n; y = (1 - math.asinh(math.tan(math.radians(la))) / math.pi) / 2 * n
    p = f"{DIR}/{int(x)}_{int(y)}.bin"
    if not os.path.exists(p):
        b = urllib.request.urlopen(f"https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{Z}/{int(x)}/{int(y)}.png", timeout=60).read()
        a = np.asarray(Image.open(io.BytesIO(b)).convert("RGB")).astype(float)
        np.clip(a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768, -100, 6000).round().astype("<i2").tofile(p)
    return float(np.fromfile(p, "<i2").reshape(256, 256)[int(y % 1 * 256), int(x % 1 * 256)])


out = {}
for m in L:
    kx = 111320 * math.cos(math.radians(m["lat"]))
    top = max(dem(m["lat"] + n / 111320, m["lon"] + e / kx) for n in range(-2500, 2501, 100) for e in range(-2500, 2501, 100) if n * n + e * e < 2500 ** 2)
    here = dem(m["lat"], m["lon"])
    out[m["id"]] = [round(max(top + 170, here + m.get("tall", 0) * 0.3048 + 60)), round(here)]
    print(m["id"], round(top), *out[m["id"]])
open(f"{ROOT}/src/data/landmarkHeights.json", "w").write("{\n" + ",\n".join(f'"{k}": [{a}, {b}]' for k, (a, b) in out.items()) + "\n}\n")
