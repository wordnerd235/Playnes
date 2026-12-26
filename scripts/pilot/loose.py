# Loose parts: pieces of a playne that touch nothing (they float in the air). Splits each still mesh into its joined-up pieces
# and lists those further than GAP cm from everything else. Usage: python3 scripts/pilot/loose.py [models folder] [ids...]   GAP=1.5
import sys, os, re, json, struct
import numpy as np, trimesh
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from scipy.spatial import cKDTree
here = os.path.dirname(os.path.abspath(__file__)); src = open(here + '/rails.py').read(); exec(src[src.index('def load'):src.index('smooth =')])
folder = sys.argv[1] if len(sys.argv) > 1 else here + '/../../public-next/models'; GAP = float(os.environ.get('GAP', 1.5)) / 100
ids = sys.argv[2:] or sorted(f[:-4] for f in os.listdir(folder) if f.endswith('.glb') and os.path.exists(f'{here}/../../src/next/rig-{f[:-4]}.ts'))
def pieces(V, F):
    u, inv = np.unique(np.round(V / 0.0005).astype(int), axis=0, return_inverse=True); G = inv.ravel()[F]
    e = np.vstack([G[:, [0, 1]], G[:, [1, 2]]]); _, lab = connected_components(coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), shape=(len(u), len(u))), directed=False); return np.unique(lab[G[:, 0]], return_inverse=True)[1]
for id in ids:
    j, acc = load(f'{folder}/{id}.glb'); N = j['nodes']; up = {c: i for i, n in enumerate(N) for c in n.get('children', [])}; groups = {}
    for i, n in enumerate(N):
        if 'mesh' not in n: continue
        M, k, root = np.eye(4), i, i
        while k is not None: M = local(N[k]) @ M; root = k; k = up.get(k)
        for p in j['meshes'][n['mesh']]['primitives']:
            if n.get('name') == 'gearDoors' and j['materials'][p['material']]['name'] == 'dark': continue # (the open bays: they lie on the wing, not on the doors)
            v = acc(p['attributes']['POSITION']).astype(float); v = (M @ np.c_[v, np.ones(len(v))].T).T[:, :3]; f = acc(p['indices']).reshape(-1, 3).astype(int) if 'indices' in p else np.arange(len(v)).reshape(-1, 3)
            g = groups.setdefault(n.get('name'), [[], [], [], 0]); g[0].append(v); g[1].append(f + g[3]); g[2] += [j['materials'][p['material']].get('name', '') if 'material' in p else ''] * len(f); g[3] += len(v)
    out = []
    for name, (V, F, mats, _) in groups.items():
        if re.match(r'pilot|doorS|doorR|doorP|ladder|needle|att|strobe|beacon|canopy|hud|prop|rotor', name or ''): continue
        V, F, mats = np.vstack(V), np.vstack(F), np.array(mats); lab = pieces(V, F); L = lab.max() + 1
        if L < 2: continue
        # points all over every piece (corners, and across big triangles)
        q = V[F]; ar = np.linalg.norm(np.cross(q[:, 1] - q[:, 0], q[:, 2] - q[:, 0]), axis=1) / 2; m = trimesh.Trimesh(V, F, process=False); boxes = np.array([[q[lab == l].reshape(-1, 3).min(0), q[lab == l].reshape(-1, 3).max(0)] for l in range(L)]); near = {}
        order = np.arange(L); tris = [np.flatnonzero(lab == l) for l in range(L)]; par = np.arange(L)
        def find(a):
            while par[a] != a: par[a] = par[par[a]]; a = par[a]
            return a
        def touch(a, b):
            ta, tb = tris[a], tris[b]; lo, hi = np.maximum(boxes[a][0], boxes[b][0]) - GAP, np.minimum(boxes[a][1], boxes[b][1]) + GAP
            ta = ta[((q[ta].max(1) >= lo) & (q[ta].min(1) <= hi)).all(1)]; tb = tb[((q[tb].max(1) >= lo) & (q[tb].min(1) <= hi)).all(1)]
            if not len(ta) or not len(tb): return False
            for x, y in ((ta, tb), (tb, ta)):
                mx = trimesh.Trimesh(V, F[y], process=False); P = q[x].reshape(-1, 3); P = np.unique(np.vstack([P, q[x].mean(1), (q[x][:, 0] + q[x][:, 1]) / 2, (q[x][:, 1] + q[x][:, 2]) / 2, (q[x][:, 0] + q[x][:, 2]) / 2]).round(4), axis=0)
                if len(P) > 1500: P = P[:: len(P) // 1500]
                _, d, _ = trimesh.proximity.closest_point(mx, P)
                if d.min() < GAP: return True
                a0, d0 = q[x][:, [0, 1, 2]].reshape(-1, 3), (q[x][:, [1, 2, 0]] - q[x][:, [0, 1, 2]]).reshape(-1, 3); ln = np.linalg.norm(d0, axis=1); k = ln > 1e-6
                loc, ray, _ = mx.ray.intersects_location(a0[k], d0[k] / ln[k][:, None], multiple_hits=False)
                if len(loc) and (np.linalg.norm(loc - a0[k][ray], axis=1) < ln[k][ray]).any(): return True
            return False
        size = np.array([ar[t].sum() for t in tris]); big = np.argsort(-size)
        for a in big[::-1]:
            c = np.flatnonzero(((boxes[:, 0] <= boxes[a][1] + GAP) & (boxes[:, 1] >= boxes[a][0] - GAP)).all(1)); c = c[np.argsort(-size[c])]
            for b in c:
                if b != a and find(a) != find(b) and touch(a, b): par[find(a)] = find(b)
        roots = np.array([find(a) for a in range(L)]); tot = {r: size[roots == r].sum() for r in set(roots)}; main = max(tot, key=tot.get)
        for r in sorted(tot, key=tot.get, reverse=True):
            if r == main: continue
            s = np.flatnonzero(roots == r); b0, b1 = boxes[s][:, 0].min(0), boxes[s][:, 1].max(0); mt = sorted(set(np.concatenate([mats[tris[t]] for t in s])))
            rest = np.flatnonzero(roots != r); own = np.concatenate([tris[t] for t in s]); oth = np.concatenate([tris[t] for t in rest]); w = .4
            oth = oth[((q[oth].max(1) >= b0 - w) & (q[oth].min(1) <= b1 + w)).all(1)]; gap = 9.
            if len(oth):
                for x, y in ((own, oth), (oth, own)):
                    P = np.unique(np.vstack([q[x].reshape(-1, 3), q[x].mean(1)]).round(4), axis=0); P = P[((P >= b0 - w) & (P <= b1 + w)).all(1)]; P = P[:: max(1, len(P) // 800)]
                    if len(P): gap = min(gap, trimesh.proximity.closest_point(trimesh.Trimesh(V, F[y], process=False), P)[1].min())
            out.append(f"   gap {gap*100:4.1f} cm  {name}: {len(s)} pieces, {'x'.join(f'{d*100:.0f}' for d in b1-b0)} cm at {((b0+b1)/2).round(2).tolist()} {','.join(mt)}")
    print(id, len(out), 'loose'); [print(o) for o in sorted(out, key=lambda o: -float(o.split()[1]))[:60]]
