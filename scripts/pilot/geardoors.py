# Do the landing gear doors touch the legs or wheels, gear down and on its way up? And does a leg show inside another part
# (an intake)? Usage: python3 scripts/pilot/geardoors.py [models folder] [ids...]
import sys, os, re, json, struct
import numpy as np, trimesh
from trimesh.ray.ray_pyembree import RayMeshIntersector
here = os.path.dirname(os.path.abspath(__file__))
src = open(here + '/rails.py').read(); exec(src[src.index('def load'):src.index('smooth =')])
folder = sys.argv[1] if len(sys.argv) > 1 else here + '/../../public-next/models'
ids = sys.argv[2:] or sorted(f[:-4] for f in os.listdir(folder) if f.endswith('.glb') and os.path.exists(f'{here}/../../src/next/rig-{f[:-4]}.ts'))
def crossing(V, F, R):
    e = np.unique(np.sort(np.vstack([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]), 1), axis=0); a, b = V[e[:, 0]], V[e[:, 1]]; L = np.linalg.norm(b - a, axis=1); k = L > 1e-6; a, b, L = a[k], b[k], L[k]
    loc, ray, _ = R.intersects_location(a, (b - a) / L[:, None], multiple_hits=False)
    return loc[np.linalg.norm(loc - a[ray], axis=1) < L[ray]] if len(loc) else np.zeros((0, 3))
for id in ids:
    j, acc = load(f'{folder}/{id}.glb'); N = j['nodes']; by = {n.get('name'): i for i, n in enumerate(N)}
    if 'gearDoors' not in by: print(id, 'no gear doors'); continue
    deg = json.loads(re.search(r'"retractDeg": (\{.*?\})', re.sub(r'\s+', ' ', open(f'{here}/../../src/next/rig-{id}.ts').read())).group(1))
    m_ = re.search(r'"retractShift": (\{.*?\})', re.sub(r'\s+', ' ', open(f'{here}/../../src/next/rig-{id}.ts').read())); shift = json.loads(m_.group(1)) if m_ else {}
    def mesh(i):
        V, F, n = [], [], 0
        for p in j['meshes'][N[i]['mesh']]['primitives']:
            if N[i].get('name') == 'gearDoors' and j['materials'][p['material']]['name'] == 'dark': continue # (the open bay the leg comes out of)
            v = acc(p['attributes']['POSITION']).astype(float); f = acc(p['indices']).reshape(-1, 3).astype(int) if 'indices' in p else np.arange(len(v)).reshape(-1, 3); V.append(v); F.append(f + n); n += len(v)
        return np.vstack(V), np.vstack(F)
    at = lambda V, M: (M @ np.c_[V, np.ones(len(V))].T).T[:, :3]
    D, DF = mesh(by['gearDoors']); D = at(D, local(N[by['gearDoors']])); RD = RayMeshIntersector(trimesh.Trimesh(D, DF, process=False)); say = []
    for leg in ('gearL', 'gearR', 'gearN'):
        if leg not in by: continue
        hits = []
        for t in np.linspace(0, 1, 9):
            a = np.radians(deg.get(leg, 90) * t * t * (3 - 2 * t)); c, s = np.cos(a), np.sin(a); M = local(N[by[leg]]) @ np.array([[1, 0, 0, 0], [0, c, -s, 0], [0, s, c, 0], [0, 0, 0, 1]]); M[:3, 3] += np.array(shift.get(leg, [0, 0, 0])) * t * t * (3 - 2 * t)
            for i in [by[leg]] + N[by[leg]].get('children', []):
                if 'mesh' not in N[i]: continue
                V, F = mesh(i); V = at(V, M if i == by[leg] else M @ local(N[i])); RL = RayMeshIntersector(trimesh.Trimesh(V, F, process=False))
                h = np.vstack([crossing(V, F, RD), crossing(D, DF, RL)])
                if len(h): hits.append((round(t, 2), N[i]['name'], h.mean(0).round(2).tolist()))
        if hits: say.append(f"{leg}: " + ('DOWN ' if hits[0][0] == 0 else '') + f"{len(hits)} moments, first {hits[0]}")
    print(f"{id:15s}", '; '.join(say) or 'clear')
