# Does anything on a landing gear leg (its door, the leg itself) cut into its own tyres? And is each tyre clear of the
# wing and body with the gear down? Usage: python3 scripts/pilot/tyres.py [models folder] [ids...]
#   (check builds: CHECK=1, which keep the material names; "rubber" is the tyres)
import sys, os, re, json, struct
import numpy as np, trimesh
from trimesh.ray.ray_pyembree import RayMeshIntersector
here = os.path.dirname(os.path.abspath(__file__))
src = open(here + '/rails.py').read(); exec(src[src.index('def load'):src.index('smooth =')])
gd = open(here + '/geardoors.py').read(); exec(gd[gd.index('def crossing'):gd.index('for id in ids')])
folder = sys.argv[1]; ids = sys.argv[2:] or sorted(f[:-4] for f in os.listdir(folder) if f.endswith('.glb')); bad = 0
for id in ids:
    j, acc = load(f'{folder}/{id}.glb'); N = j['nodes']; by = {n.get('name'): i for i, n in enumerate(N)}
    mat = lambda p: j['materials'][p['material']].get('name', '') if 'material' in p else ''
    def mesh(i, M, want):
        V, F, n = [], [], 0
        for p in j['meshes'][N[i]['mesh']]['primitives'] if 'mesh' in N[i] else []:
            if not want(mat(p)): continue
            v = acc(p['attributes']['POSITION']).astype(float); f = acc(p['indices']).reshape(-1, 3).astype(int) if 'indices' in p else np.arange(len(v)).reshape(-1, 3)
            V.append((M @ np.c_[v, np.ones(len(v))].T).T[:, :3]); F.append(f + n); n += len(v)
        return (np.vstack(V), np.vstack(F)) if V else (None, None)
    say = []
    for leg, wheel in (('gearL', 'wheelL'), ('gearR', 'wheelR'), ('gearN', 'wheelN')):
        if leg not in by or wheel not in by: continue
        M = local(N[by[leg]]); W = M @ local(N[by[wheel]]) if by[wheel] in N[by[leg]].get('children', []) else local(N[by[wheel]])
        tv, tf = mesh(by[wheel], W, lambda m: 'rubber' in m)
        if tv is None: say.append(f'{wheel}: no tyre found'); continue
        RT = RayMeshIntersector(trimesh.Trimesh(tv, tf, process=False))
        for what, node, m in (('leg', by[leg], M), ('playne', by.get('body'), None)):
            if node is None: continue
            for name in sorted({mat(p) for p in j['meshes'][N[node]['mesh']]['primitives']}):
                v, f = mesh(node, m if m is not None else local(N[node]), lambda q: q == name)
                h = np.vstack([crossing(v, f, RT), crossing(tv, tf, RayMeshIntersector(trimesh.Trimesh(v, f, process=False)))])
                if len(h): say.append(f'{wheel} cut by {what} ({name}) at {len(h)} places, y {h[:, 1].min():.2f}-{h[:, 1].max():.2f}')
    bad += len(say); print(f'{id:15s}', '; '.join(say) or 'clear')
print(bad, 'faults')
