"""Writes src/data/hills.ts: the ground's height around the airports that have hills in the way of a
normal climb or approach (guided flights plan round them: src/game/flightPlan.ts).

Per airport a 48 x 48 grid of 500 m squares centred on it, each the square's highest ground (so a ridge
is never missed), in steps of 20 m above the field, one byte each (base64).
Ground: public elevation tiles (AWS terrain tiles, zoom 11, about 60 m a dot), kept in the folder given.
Run:  python3 scripts/world/hills.py <folder for the tiles>
"""
import base64, concurrent.futures as cf, io, json, math, os, subprocess, sys, urllib.request
import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
DIR = sys.argv[1]; Z = 11; N = 48; CELL = 500.0; STEP = 20.0
os.makedirs(DIR, exist_ok=True)
AIR = json.loads(subprocess.check_output(["node", "-e", 'import("%s/src/data/airports.ts").then(m=>console.log(JSON.stringify(m.ALL_AIRPORTS.map(a=>({code:a.code,lat:a.lat,lon:a.lon,ends:a.runway.ends})))))' % ROOT], stderr=subprocess.DEVNULL))


def tile(la, lo):
    n = 2 ** Z
    return (lo + 180) / 360 * n, (1 - math.asinh(math.tan(math.radians(la))) / math.pi) / 2 * n


def fetch(t):
    p = f"{DIR}/{t[0]}_{t[1]}.bin"
    if os.path.exists(p):
        return
    b = urllib.request.urlopen(f"https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{Z}/{t[0]}/{t[1]}.png", timeout=60).read()
    a = np.asarray(Image.open(io.BytesIO(b)).convert("RGB")).astype(float)
    np.clip(a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768, -100, 6000).round().astype("<i2").tofile(p)


CACHE = {}


def dem(la, lo):
    """Heights at arrays of points."""
    n = 2 ** Z
    X = (lo + 180) / 360 * n; Y = (1 - np.arcsinh(np.tan(np.radians(la))) / math.pi) / 2 * n
    out = np.zeros(la.shape)
    for k in set(zip(X.astype(int).ravel().tolist(), Y.astype(int).ravel().tolist())):
        if k not in CACHE:
            fetch(k); CACHE[k] = np.fromfile(f"{DIR}/{k[0]}_{k[1]}.bin", "<i2").reshape(256, 256)
        m = (X.astype(int) == k[0]) & (Y.astype(int) == k[1])
        out[m] = CACHE[k][((Y[m] - k[1]) * 256).astype(int), ((X[m] - k[0]) * 256).astype(int)]
    return out


out = {}
for a in AIR:
    CACHE.clear()
    field = (a["ends"][0]["elevFt"] + a["ends"][1]["elevFt"]) / 2 * 0.3048
    kx = 111320 * math.cos(math.radians(a["lat"])); sub = 9
    off = (np.arange(N * sub) + 0.5) / sub * CELL - N * CELL / 2
    E, NN = np.meshgrid(off, off)  # row = north
    h = dem(a["lat"] + NN / 111320, a["lon"] + E / kx) - field
    g = h.reshape(N, sub, N, sub).max(axis=(1, 3))
    c = (np.arange(N) + 0.5) * CELL - N * CELL / 2
    d = np.hypot(*np.meshgrid(c, c))
    # In the way of anything? A normal path is 3 degrees; count what reaches over half of that.
    if not ((g > np.maximum(40, d * 0.026)) & (d < 12000)).any():
        continue
    out[a["code"]] = base64.b64encode(np.clip(np.ceil(np.maximum(g, 0) / STEP), 0, 255).astype(np.uint8).tobytes()).decode()
open(f"{ROOT}/src/data/hills.ts", "w").write(
    "// Made by scripts/world/hills.py: the highest ground in each 500 m square round the airports with hills\n"
    "// near them, 48 x 48 squares (rows go north, columns east), in 20 m steps above the field.\n"
    "export const HILLS: Record<string, string> = {\n" + "".join(f'  {k}: "{v}",\n' for k, v in sorted(out.items())) + "};\n")
print(len(out), "airports", os.path.getsize(f"{ROOT}/src/data/hills.ts") // 1024, "KB")
