# Do the moving surfaces (rudder, elevators, ailerons, flaps, slats, spoilers) cut into the playne or into each
# other? Moves each one through its whole travel, as src/game/planeView.ts does, and says how far from its hinge
# it cuts in, and how deep from the surface's end. (Right at the hinge a surface always sits a little inside its
# slot, and its ends lie against their neighbours: up to 1.5 cm there is left out.)
# Usage: python3 scripts/pilot/surfaces.py [models folder] [ids...]      (default: public-next/models, all)
import sys, os, re, json, struct
import numpy as np, trimesh
from trimesh.ray.ray_pyembree import RayMeshIntersector
here = os.path.dirname(os.path.abspath(__file__))
src = open(here + '/rails.py').read(); exec(src[src.index('def load'):src.index('smooth =')])
folder = sys.argv[1] if len(sys.argv) > 1 else here + '/../../public-next/models'
ids = sys.argv[2:] or sorted(f[:-4] for f in os.listdir(folder) if f.endswith('.glb') and os.path.exists(f'{here}/../../src/next/rig-{f[:-4]}.ts'))
TRAVEL = {'rudder': (-20, 20), 'elev': (-16, 16), 'ail': (-18, 18), 'flap': (0, -35), 'slat': (0, 21), 'spoiler': (0, 45)}
bad = 0
for id in ids:
    j, acc = load(f'{folder}/{id}.glb'); up = {c: i for i, n in enumerate(j['nodes']) for c in n.get('children', [])}
    def world(i, deg=0):
        M = local(j['nodes'][i]) @ trimesh.transformations.rotation_matrix(np.radians(deg), [1, 0, 0]); i = up.get(i)
        while i is not None: M = local(j['nodes'][i]) @ M; i = up.get(i)
        return M
    def mesh(i):
        V, F, n = [], [], 0
        for p in j['meshes'][j['nodes'][i]['mesh']]['primitives']:
            v = acc(p['attributes']['POSITION']).astype(float); f = acc(p['indices']).reshape(-1, 3).astype(int) if 'indices' in p else np.arange(len(v)).reshape(-1, 3)
            V.append(v); F.append(f + n); n += len(v)
        return trimesh.Trimesh(np.vstack(V), np.vstack(F), process=False)
    nm = lambda i: j['nodes'][i].get('name') or ''
    kind = lambda n: next((k for k in TRAVEL if re.fullmatch(k + '[LR]?', n)), None)
    move = {nm(i): i for i, n in enumerate(j['nodes']) if 'mesh' in n and kind(nm(i))}
    parts = {n: mesh(i) for n, i in move.items()}
    still = trimesh.util.concatenate([mesh(i).apply_transform(world(i)) for i, n in enumerate(j['nodes']) if 'mesh' in n and nm(i) not in move and not re.match(r'gear|wheel|prop|pilot|rotor|door|beacon|strobe|burner', nm(i))])
    S = RayMeshIntersector(still)
    def cuts(E, inter):
        o, e = E[:, 0], E[:, 1]; L = np.linalg.norm(e - o, axis=1); k = L > .002; o, e, L = o[k], e[k], L[k]; D = (e - o) / L[:, None]
        loc, ray, _ = inter.intersects_location(o, D, multiple_hits=True); return loc[np.linalg.norm(loc - o[ray], axis=1) < L[ray] - 1e-4]
    def edges(m):
        # every edge, and a few lines across the big flat pieces
        d = m.copy(); d = d.subdivide().subdivide() if len(d.faces) < 4000 else d; return d.vertices[d.edges_unique]
    said = []; GAP = .015
    def trim(m, by):
        # the same surface, this much shorter at both ends
        m = m.copy(); x = m.vertices[:, 0]; lo, hi = x.min(), x.max(); m.vertices[:, 0] = np.clip(x, lo + by, hi - by); return m
    def ends(q, m): x = m.vertices[:, 0]; return np.minimum(q[:, 0] - x.min(), x.max() - q[:, 0])
    for n, i in move.items():
        a, b = TRAVEL[kind(n)]; worst = {}
        for t in (0, .25, .5, .75, 1):
            deg = a + (b - a) * t; W = world(i, deg); inv = np.linalg.inv(W); m = parts[n]; E = edges(trim(m, GAP)); chord = np.ptp(m.vertices[:, 2])
            Ew = trimesh.transform_points(E.reshape(-1, 3), W).reshape(-1, 2, 3)
            others = {'playne': S}
            for o, k in move.items():
                if o == n or (o, n) in worst: continue
                ka = kind(o)
                for od in {TRAVEL[ka][0], 0, TRAVEL[ka][1]}: others[f'{o}@{od}'] = RayMeshIntersector(trim(parts[o], GAP).apply_transform(world(k, od)))
            for o, inter in others.items():
                p = cuts(Ew, inter)
                if not len(p): continue
                q = trimesh.transform_points(p, inv); d = np.abs(q[:, 2]); far = d > max(.05, .14 * chord)
                if far.any():
                    w = d[far].max(); dp = np.percentile(ends(q[far], m), 90); g = p[far][d[far].argmax()]
                    if w > worst.get(o.split('@')[0], (0,))[0]: worst[o.split('@')[0]] = (w, deg, np.round(g, 2).tolist(), int(far.sum()), dp)
        for o, (w, deg, g, c, dp) in worst.items(): said.append(f'     {n} at {deg:.0f} deg cuts into {o}: up to {w*100:.0f} cm behind its hinge, {dp*100:.0f} cm in from its end, {c} places, e.g. {g}')
    bad += len(said); print(f'{id:15s}', 'clear' if not said else f'{len(said)} clashes'); print('\n'.join(said)) if said else None
print(bad, 'clashes')
