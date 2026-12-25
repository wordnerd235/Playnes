"""The free space inside each cabin, for the pilot's body to keep clear of (src/next/room.ts):
    MODELS=<unpainted builds> python3 scripts/pilot/room.py <playne ids...>     writes src/next/rooms/<id>.ts
Head height: on a 5 cm grid, the lowest thing overhead and the highest thing underneath (a headrest,
a table), in cm above the lowest floor. Foot height: on a 2.5 cm grid,
the surface a foot would stand on."""
import base64, json, os, subprocess, sys
import numpy as np
from check import playne
def rig(id):

    return json.loads(subprocess.run(["node", "scripts/pilot/rigs.mjs", id], capture_output=True, text=True, check=True).stdout)
def grid(x0, x1, z0, z1, d): return np.arange(x0 + d / 2, x1, d), np.arange(z0 + d / 2, z1, d)
def dist(f, x, z):
    """How far a point is from a floor area, for telling which floor it belongs to. (A doorway's area is only as wide as
    you may stand in it: its feet's room either side is its own too, and past that it counts for less than the cabin's.)"""
    door = len(f) > 6 and f[6] == 2; side = 0.1 if door else 0
    dx, dz = np.maximum(np.maximum(f[0] - x, x - f[1]), 0), np.maximum(np.maximum(f[2] - z, z - f[3]) - side, 0)
    return dx * .3 + dz + (0.3 * ((dx > 0.12) | (dz > 0)) if door else 0)
os.makedirs("src/next/rooms", exist_ok=True)
for id in sys.argv[1:]:
    c = rig(id); fl = c["floors"]; opened = c["door"].get("parts") or ()
    cab, tag = playne(id, opened)
    # (Belts and other loose things don't count.)
    base = min(f[4] for f in fl); X = 0.95; z0 = min(f[2] for f in fl) - 0.3; z1 = max(s["hip"][2] for s in c["seats"]) + 0.6; z1 = max(z1, max(f[3] for f in fl) + 0.5)
    nx = round(2 * X / 0.05); nz = int(np.ceil((z1 - z0) / 0.05)); d = 0.0125
    xs, zs = grid(-X, X, z0, z0 + nz * 0.05, d); gx, gz = np.meshgrid(xs, zs, indexing="ij"); o = np.stack([gx.ravel(), np.full(gx.size, base + 3.2), gz.ravel()], 1)
    loc, ri, ti = cab.ray.intersects_location(o + [1e-4, 0, 1.3e-4], np.tile([0, -1.0, 0], (len(o), 1)), multiple_hits=True)
    # the floor (or the nearest one) under each point
    P = np.stack([gx.ravel(), gz.ravel()], 1); far = np.stack([dist(f, P[:, 0], P[:, 1]) for f in fl], 1); fy = np.array([f[4] for f in fl])[far.argmin(1)]
    cx = np.minimum((P[:, 0] + X) / 0.05, nx - 1).astype(int); cz = np.minimum((P[:, 1] - z0) / 0.05, nz - 1).astype(int); cell = cx * nz + cz
    hits = [[] for _ in range(nx * nz)]; floor = np.zeros(nx * nz); floor[cell] = fy; y = loc[:, 1]
    for q, h in zip(cell[ri], y): hits[q].append(h)
    hi = np.full(nx * nz, 255, int); lo = np.zeros(nx * nz, int)
    for q, h in enumerate(hits):
        if not h or max(h) < floor[q] + 1.0: continue      # nothing overhead: outside
        a, b = floor[q] + 0.7, floor[q] + 2.3; s = np.sort([a] + [v for v in h if a < v < b]); g = np.diff(s)   # (not the open air over the roof)
        if not len(g): continue
        n = g.argmax()
        hi[q] = np.clip(np.floor((s[n + 1] - base) * 100), 0, 254); lo[q] = np.clip(np.ceil((s[n] - base) * 100), 0, 254) if n else 0
    fx = np.minimum((P[:, 0] + X) / 0.025, 2 * nx - 1).astype(int); fz = np.minimum((P[:, 1] - z0) / 0.025, 2 * nz - 1).astype(int); fc = (fx * 2 * nz + fz)[ri]
    rel = y - fy[ri]; low = (rel > -0.14) & (rel < 0.3); foot = np.zeros(4 * nx * nz, int); np.maximum.at(foot, fc[low], np.clip(np.round((y[low] - base + 0.2) * 200), 1, 255).astype(int))
    # Upright sides just above the floor (furniture, walls): in the way.
    for ax in (0, 2):
        other = np.arange(z0 + d, z0 + nz * .05, d) if ax == 0 else np.arange(-X + d, X, d); D3 = np.eye(3)[ax]
        for lift in (0.06, 0.1):
            for f0 in sorted(set(f[4] for f in fl)):
                o2 = np.zeros((len(other), 3)); o2[:, ax] = (-X if ax == 0 else z0) - .5; o2[:, 1] = f0 + lift; o2[:, 2 - ax] = other + 1.1e-4
                l2, r2, t2 = cab.ray.intersects_location(o2, np.tile(D3, (len(o2), 1)), multiple_hits=True)
                k = (np.abs(cab.face_normals[t2][:, 1]) < .5) & (np.abs(l2[:, 0]) < X - 1e-3) & (l2[:, 2] > z0) & (l2[:, 2] < z0 + nz * .05 - 1e-3); l2 = l2[k]
                if not len(l2): continue
                near = np.stack([dist(f, l2[:, 0], l2[:, 2]) for f in fl], 1).argmin(1)
                l2 = l2[np.abs(np.array([f[4] for f in fl])[near] - f0) < .03]
                foot[((l2[:, 0] + X) / .025).astype(int) * 2 * nz + ((l2[:, 2] - z0) / .025).astype(int)] = 255
    # (Surfaces: half centimetres above 20 cm under the lowest floor; 0: none.)
    b64 = lambda b: base64.b64encode(bytes(b)).decode()
    def rle(v):
        v = np.asarray(v).astype("u1"); cut = np.flatnonzero(np.diff(v)) + 1; at = np.concatenate([[0], cut]); out = []
        for q, n in zip(v[at], np.diff(np.concatenate([at, [len(v)]]))):
            while n > 0: out += [min(n, 255), q]; n -= 255
        return b64(np.array(out, "u1"))
    open(f"src/next/rooms/{id}.ts", "w").write(f"// Made by scripts/pilot/room.py from the {id} model: the free space inside its cabin.\nexport default {{ x: {-X}, z: {z0:.4f}, nx: {nx}, nz: {nz}, y: {base:.4f}, hi: \"{rle(hi)}\", lo: \"{rle(lo)}\", foot: \"{rle(foot)}\" }};\n")
    print(id, nx, nz, os.path.getsize(f"src/next/rooms/{id}.ts") // 1024, "KB", flush=True)
