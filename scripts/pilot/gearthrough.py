# Does the landing gear come out through the top or sides of the wing or body on its way up, and do the parts of one leg
# (a brace, its own small door) run through each other? Owner, 29 Dec 2026, the Blackbird: "The landing gear has parts going
# through flaps." (geardoors.py only looked at the separate doors.) Usage: python3 scripts/pilot/gearthrough.py [folder] [ids...]
import sys, os, re, json, struct
import numpy as np, trimesh
from trimesh.ray.ray_pyembree import RayMeshIntersector
from scipy.spatial import cKDTree
here = os.path.dirname(os.path.abspath(__file__))
src = open(here + '/rails.py').read(); exec(src[src.index('def load'):src.index('smooth =')])
folder = sys.argv[1] if len(sys.argv) > 1 else here + '/../../public-next/models'
ids = sys.argv[2:] or sorted(f[:-4] for f in os.listdir(folder) if f.endswith('.glb') and os.path.exists(f'{here}/../../src/next/rig-{f[:-4]}.ts'))
at = lambda V, M: (M @ np.c_[V, np.ones(len(V))].T).T[:, :3]
for id in ids:
    j, acc = load(f'{folder}/{id}.glb'); N = j['nodes']; by = {n.get('name'): i for i, n in enumerate(N)}; mats = [m['name'] for m in j['materials']]
    deg = json.loads(re.search(r'"retractDeg": (\{.*?\})', re.sub(r'\s+', ' ', open(f'{here}/../../src/next/rig-{id}.ts').read())).group(1))
    m_ = re.search(r'"retractShift": (\{.*?\})', re.sub(r'\s+', ' ', open(f'{here}/../../src/next/rig-{id}.ts').read())); shift = json.loads(m_.group(1)) if m_ else {}
    if not deg or 'gearL' not in by: print(f'{id:15s} fixed gear'); continue
    def mesh(i, skip=()):
        V, F, n = [], [], 0
        for p in j['meshes'][N[i]['mesh']]['primitives']:
            if mats[p['material']] in skip: continue
            v = acc(p['attributes']['POSITION']).astype(float); f = acc(p['indices']).reshape(-1, 3).astype(int) if 'indices' in p else np.arange(len(v)).reshape(-1, 3); V.append(v); F.append(f + n); n += len(v)
        return np.vstack(V), np.vstack(F)
    kids = {k for n in N for k in n.get('children', [])}
    B, BF, k = [], [], 0
    for name in ('body', 'ailL', 'ailR', 'elevL', 'elevR', 'flapL', 'flapR'):
        if name not in by or 'mesh' not in N[by[name]]: continue
        v, f = mesh(by[name], ()); v = at(v, local(N[by[name]])); B.append(v); BF.append(f + k); k += len(v)
    R = RayMeshIntersector(trimesh.Trimesh(np.vstack(B), np.vstack(BF), process=False)); say = []; G = trimesh.Trimesh(np.vstack(B), np.vstack(BF), process=False); C3 = cKDTree(np.vstack([G.vertices, G.triangles_center, trimesh.sample.sample_surface(G, 400000, seed=1)[0]]))
    near = lambda P: C3.query(P)[0]
    for leg in ('gearL', 'gearR', 'gearN'):
        if leg not in by: continue
        worst = None
        for t in np.linspace(0, 1, 17)[1:-1]:
            a = np.radians(deg.get(leg, 90) * t * t * (3 - 2 * t)); c, s = np.cos(a), np.sin(a); M = local(N[by[leg]]) @ np.array([[1, 0, 0, 0], [0, c, -s, 0], [0, s, c, 0], [0, 0, 0, 1]]); M[:3, 3] += np.array(shift.get(leg, [0, 0, 0])) * t * t * (3 - 2 * t)
            for i in [by[leg]] + N[by[leg]].get('children', []):
                if 'mesh' not in N[i]: continue
                V, F = mesh(i); V = at(V, M if i == by[leg] else M @ local(N[i])); V = np.vstack([V, V[F].mean(1)])
                # Out through the top: nothing of the playne above the spot, and something of it below.
                up = R.intersects_any(V + [0, .001, 0], np.tile([0., 1, 0], (len(V), 1))); loc, ray, _ = R.intersects_location(V, np.tile([0., -1, 0], (len(V), 1)), multiple_hits=False)
                d = np.zeros(len(V)); d[ray] = V[ray, 1] - loc[:, 1]; d[up] = 0; far = np.argsort(-d)[:300]; far = far[d[far] > .012]
                if not len(far): continue
                # (How far from the nearest skin, not how far above what lies below.)
                d[:] = 0; d[far] = near(V[far]); q = d.argmax()
                if d[q] > .012 and (worst is None or d[q] > worst[0]): worst = (round(float(d[q]), 3), round(float(t), 2), N[i]['name'], V[q].round(2).tolist())
        if worst: say.append(f'{leg}: {worst[0]*100:.0f} cm out of the top at {worst[1]}, {worst[2]} {worst[3]}')
        # Parts of the leg against its own plates: pieces that share no corner, one long and thin (a tube), one flat (a door).
        V, F = mesh(by[leg]); m = trimesh.Trimesh(V, F, process=False); m.merge_vertices(merge_tex=True, merge_norm=True); parts = m.split(only_watertight=False)
        flat = [p for p in parts if min(p.bounding_box_oriented.primitive.extents) < .12 and sorted(p.bounding_box_oriented.primitive.extents)[1] > .2]
        for p in flat:
            RP = RayMeshIntersector(p)
            for o in parts:
                if o is p: continue
                e = o.edges_unique; A, C = o.vertices[e[:, 0]], o.vertices[e[:, 1]]; L = np.linalg.norm(C - A, axis=1); g = L > .02; A, C, L = A[g], C[g], L[g]
                if not len(A): continue
                loc, ray, _ = RP.intersects_location(A, (C - A) / L[:, None], multiple_hits=False)
                if not len(loc): continue
                h = np.linalg.norm(loc - A[ray], axis=1); ok = (h > .02) & (h < L[ray] - .03)
                if ok.any(): say.append(f'{leg}: a part runs through its door at {(loc[ok].mean(0) + local(N[by[leg]])[:3, 3]).round(2).tolist()}')
    print(f'{id:15s}', '; '.join(say) or 'clear')
