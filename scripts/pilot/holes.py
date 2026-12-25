# Holes in a cabin: looks round from every seat and along the floor, in all directions, and reports what
# should never be seen: the inside of a thing (you look into it through a gap) and the outer skin.
# Usage: python3 scripts/pilot/holes.py [models folder] [ids...]     (SHOW=n lists places)
#        The folder holds check builds, which keep the material names (CHECK=1; see docs/HANDOFF.md).
import sys, os, re, json, struct
import numpy as np, trimesh
from collections import Counter, defaultdict
from trimesh.ray.ray_pyembree import RayMeshIntersector
here = os.path.dirname(os.path.abspath(__file__))
src = open(here + '/rails.py').read(); exec(src[src.index('def load'):src.index('smooth =')])
folder = sys.argv[1]; ids = sys.argv[2:] or sorted(f[:-4] for f in os.listdir(folder) if f.endswith('.glb'))
SHOW = int(os.environ.get('SHOW', 0)); n = 24000; k = np.arange(n) + .5; ph = np.arccos(1 - 2 * k / n); th = np.pi * (1 + 5 ** .5) * k
D = np.c_[np.cos(th) * np.sin(ph), np.cos(ph), np.sin(th) * np.sin(ph)]
for id in ids:
    j, acc = load(f'{folder}/{id}.glb'); up = {c: i for i, x in enumerate(j['nodes']) for c in x.get('children', [])}
    def world(i):
        M = np.eye(4)
        while i is not None: M = local(j['nodes'][i]) @ M; i = up.get(i)
        return M
    V, F, own, m = [], [], [], 0
    for i, x in enumerate(j['nodes']):
        if 'mesh' not in x or re.match(r'pilot|prop|rotor', x.get('name') or ''): continue
        W = world(i)
        for p in j['meshes'][x['mesh']]['primitives']:
            mat = j['materials'][p['material']]; v = acc(p['attributes']['POSITION']).astype(float); f = acc(p['indices']).reshape(-1, 3).astype(int) if 'indices' in p else np.arange(len(v)).reshape(-1, 3)
            V.append(trimesh.transform_points(v, W)); F.append(f + m); m += len(v); own += [(x.get('name') or '?', mat.get('name') or '?', bool(mat.get('doubleSided')), mat.get('alphaMode') == 'BLEND')] * len(f)
    M = trimesh.Trimesh(np.vstack(V), np.vstack(F), process=False); R = RayMeshIntersector(M); A = M.vertices[M.faces]; N = np.cross(A[:, 1] - A[:, 0], A[:, 2] - A[:, 0]); N /= np.maximum(np.linalg.norm(N, axis=1), 1e-12)[:, None]
    two = np.array([o[2] for o in own]); glass = np.array([o[3] for o in own])
    rig = open(f'{here}/../../src/next/rig-{id}.ts').read(); C = json.loads(re.sub(r',(\s*[}\]])', r'\1', rig[rig.index('"cabin": ') + 9:][:json.JSONDecoder().raw_decode(rig[rig.index('"cabin": ') + 9:])[1]]))
    eyes = [np.add(s['hip'], [0, .72, 0]) for s in C['seats']] + [np.array([(f[0] + f[1]) / 2, f[4] + 1.35, z]) for f in C.get('floors', []) if (f[6] if len(f) > 6 else 0) != 2 and f[5] - f[4] > 1.2 for z in np.arange(f[2] + .15, f[3], .5)]
    bad = Counter(); where = defaultdict(list); total = 0
    for e in eyes:
        o = np.tile(e, (n, 1)); d = D; alive = np.arange(n); seen = {}
        for _ in range(4): # (glass is looked through)
            t = R.intersects_first(o[alive], d[alive]); hit = t >= 0; alive, t = alive[hit], t[hit]
            if not len(alive): break
            see = glass[t]
            for r, q in zip(alive[~see], t[~see]): seen[r] = q
            dist = np.einsum('ij,ij->i', A[t, 0] - o[alive], N[t]) / np.einsum('ij,ij->i', d[alive], N[t]); o = o.copy(); o[alive[see]] += d[alive[see]] * (dist[see] + 1e-3)[:, None]; thru = alive[see]; alive = thru
        first = R.intersects_first(np.tile(e, (n, 1)), D)
        for r, q in seen.items():
            total += 1; outside = glass[first[r]] # (seen through a window)
            back = N[q] @ D[r] > 0 and (not two[q] or own[q][1] in ('leather', 'wood')); skin = own[q][1] in ('skin', 'paint') and not outside and N[q] @ D[r] < 0 and own[q][0] == 'body' and own[q][1] == 'skin'
            if back or skin:
                pt = o[r] + D[r] * ((A[q, 0] - o[r]) @ N[q] / (D[r] @ N[q]))
                if np.linalg.norm(pt - e) < 4 and not outside: key = ('INTO ' if back else 'SKIN ') + '/'.join(own[q][:2]); bad[key] += 1; where[key].append((e, pt))
    print(f'{id:15s} {len(eyes)} places, {1000 * sum(bad.values()) / max(1, total):.1f} per thousand:', ', '.join(f'{a} {b}' for a, b in bad.most_common(8)))
    for key, L in where.items():
        c = Counter(tuple(np.round(p / .15).astype(int)) for _, p in L)
        for g, q in c.most_common(SHOW): E = next(e for e, p in L if tuple(np.round(p / .15).astype(int)) == g); P = np.mean([p for e, p in L if tuple(np.round(p / .15).astype(int)) == g], 0); print('     ', key, q, 'at', np.round(P, 2).tolist(), 'seen from', np.round(E, 2).tolist())
