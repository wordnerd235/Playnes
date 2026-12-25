# Which pictures on a playne are mirrored, and which way is up on them? For everything laid on a place of the paint sheets:
# how much of it is mirrored seen from outside, and where the top of the picture points (left/up/nose).
# Usage: python3 scripts/pilot/writing.py [models folder] [ids...]        ALL=1 also lists the places that are fine
import sys, os, re, json, struct
import numpy as np, trimesh
here = os.path.dirname(os.path.abspath(__file__)); src = open(here + '/rails.py').read(); exec(src[src.index('def load'):src.index('smooth =')])
folder = sys.argv[1] if len(sys.argv) > 1 else here + '/../../public-next/models'
ids = sys.argv[2:] or sorted(f[:-4] for f in os.listdir(folder) if f.endswith('.glb') and os.path.exists(f'{here}/../../src/next/rig-{f[:-4]}.ts'))
def sheet(id, name):
    f = f'{here}/../next/{id if id in ("c172", "f16", "ch47") else "atlas"}.mjs'; t = open(f).read(); m = re.search(r'const ' + name + r' = \{(.*?)\n\};', t, re.S)
    if not m: return None
    W, H = map(int, re.search(r'size: \[(\d+), (\d+)\]', m.group(1)).groups()); return W, H, {k: tuple(map(float, v)) for k, *v in re.findall(r'(\w+): \{ x: (\d+), y: (\d+), w: (\d+), h: (\d+)', m.group(1))}
for id in ids:
    j, acc = load(f'{folder}/{id}.glb'); N = j['nodes']; up = {c: i for i, n in enumerate(N) for c in n.get('children', [])}; tot = {}
    for i, n in enumerate(N):
        if 'mesh' not in n: continue
        M, k = np.eye(4), i
        while k is not None: M = local(N[k]) @ M; k = up.get(k)
        for p in j['meshes'][n['mesh']]['primitives']:
            a = p['attributes']; mat = j['materials'][p['material']]['name'] if 'material' in p else ''
            if 'TEXCOORD_0' not in a: continue
            for nm in ({'playne': ['OUT'], 'cabin': ['IN'], 'display': ['IN']}.get(mat, [])):
                sh = sheet(id, nm) or sheet(id, 'SHEET') or sheet(id, 'ATLAS')
                if not sh: continue
                V = (M @ np.c_[acc(a['POSITION']).astype(float), np.ones(len(acc(a['POSITION'])))].T).T[:, :3]; T = acc(a['TEXCOORD_0']).astype(float)
                if T.max() > 2: T = T / 65535
                F = acc(p['indices']).reshape(-1, 3).astype(int) if 'indices' in p else np.arange(len(V)).reshape(-1, 3)
                q, t = V[F], T[F] * [sh[0], sh[1]]; e1, e2 = q[:, 1] - q[:, 0], q[:, 2] - q[:, 0]; d1, d2 = t[:, 1] - t[:, 0], t[:, 2] - t[:, 0]
                area = np.linalg.norm(np.cross(e1, e2), axis=1) / 2; det = d1[:, 0] * d2[:, 1] - d1[:, 1] * d2[:, 0]; ok = (abs(det) > 1) & (area > 1e-7); c = t.mean(1)
                for name, (x, y, w, h) in sh[2].items():
                    s = ok & (c[:, 0] > x) & (c[:, 0] < x + w) & (c[:, 1] > y) & (c[:, 1] < y + h)
                    if not s.any(): continue
                    dv = (-d2[s, :1] * e1[s] + d1[s, :1] * e2[s]) / det[s, None]; g = -(dv / np.linalg.norm(dv, axis=1)[:, None]); A = area[s]; nn = acc(a['NORMAL']).astype(float) @ M[:3, :3].T; fn = nn[F].sum(1)[s]; geo = np.cross(e1, e2)[s]; b = (det[s] > 0) == ((fn * geo).sum(1) > 0)  # (v runs down: a picture seen the right way turns clockwise)
                    r = tot.setdefault((nm, name), [0, 0, np.zeros(3), np.zeros(3)]); r[0] += A.sum(); r[1] += A[b].sum(); r[2] += (g * A[:, None]).sum(0); r[3] += (fn * A[:, None]).sum(0)
    for (nm, name), (A, B, U, n) in tot.items():
        if B / A > 0.02 or os.environ.get('ALL'): print(f"{id:15s}{nm:4s}{name:10s} mirrored {B/A*100:3.0f}%  of {A:.3f} m2   top points {np.round(U/A,1).tolist()}  faces {np.round(n/max(1e-9,np.linalg.norm(n)),1).tolist()}")
