# Surfaces of different colours in the same spot: the graphics chip can't tell which is in front, and they flash
# like a strobe as you move (the yellow edges of the stairs' steps, owner's picture, 28 Dec 2026).
# Every triangle of every playne, with the door shut and open, only where somebody can see it.
# Usage: python3 scripts/pilot/samespot.py [models folder] [ids...]      (default: public-next/models, all)
#   NEAR=0.0004  how close together counts, in metres;  LIST=99  how many places to name
import sys, os, re, json, io, struct
import numpy as np, trimesh
from PIL import Image
from trimesh.ray.ray_pyembree import RayMeshIntersector
here = os.path.dirname(os.path.abspath(__file__)); root = here + '/../..'
src = open(here + '/rails.py').read(); exec(src[src.index('def load'):src.index('for id in ids:')])
folder = sys.argv[1] if len(sys.argv) > 1 else root + '/public-next/models'
ids = sys.argv[2:] or sorted(f[:-4] for f in os.listdir(folder) if f.endswith('.glb') and os.path.exists(f'{root}/src/next/rig-{f[:-4]}.ts'))
NEAR = float(os.environ.get('NEAR', .0004)); LIST = int(os.environ.get('LIST', 12)); rng = np.random.default_rng(1); bad = 0
SKIP = re.compile(r'prop(Blur|Disc)|rotorBlur|pilot')
for id in ids:
    path = f'{folder}/{id}.glb'; j, acc = load(path); f = open(path, 'rb').read(); B = f[28 + struct.unpack('<I', f[12:16])[0]:]
    up = {c: i for i, n in enumerate(j['nodes']) for c in n.get('children', [])}; by = {}
    rig = re.sub(r'\s+', ' ', open(f'{root}/src/next/rig-{id}.ts').read())
    if '"door": {' in rig:
        d = rig[rig.index('"door": {'):]
        try: by = {p['node']: p for p in json.loads(d[d.index('['):d.index(' ], "stowed"') + 2])}
        except ValueError: pass
    # Eyes inside: standing and crouching all along where people can walk, and in every seat.
    EYES = []; fl = re.search(r'"floors": (\[.*?\] \])', rig)
    for x0, x1, z0, z1, y, top, *_ in (json.loads(fl[1]) if fl else []):
        for z in np.arange(z0, z1 + .01, .45): EYES += [np.array([x, h, z]) for x in {x0, x1} for h in (min(y + 1.6, top - .1), y + 1.05)]
    for h in re.findall(r'"hip": (\[.*?\])', rig): h = json.loads(h); EYES += [np.array([h[0], h[1] + .68, h[2] + dz]) for dz in (-.1, .1)]
    pics = {}
    def pic(t):
        if t not in pics: v = j['bufferViews'][j['images'][j['textures'][t]['source']]['bufferView']]; pics[t] = np.asarray(Image.open(io.BytesIO(B[v.get('byteOffset', 0):v.get('byteOffset', 0) + v['byteLength']])).convert('RGB')).astype(float) / 255
        return pics[t]
    def world(i, t):
        M = np.eye(4)
        while i is not None:
            nd = j['nodes'][i]; L = local(nd); p = by.get(nd.get('name'))
            if p: L = L @ trimesh.transformations.rotation_matrix(np.radians(p['deg'] * t), {'x': [1, 0, 0], 'y': [0, 1, 0], 'z': [0, 0, 1]}[p['axis']]); L[:3, 3] += L[:3, 0] * p.get('slide', 0) * t
            M = L @ M; i = up.get(i)
        return M
    # Every triangle: corners in its node, picture place, corner colours, material, node
    P, U, C, Mt, Nd = [], [], [], [], []
    for i, nd in enumerate(j['nodes']):
        if 'mesh' not in nd or SKIP.search(nd.get('name') or ''): continue
        for p in j['meshes'][nd['mesh']]['primitives']:
            a = p['attributes']; v = acc(a['POSITION']).astype(float); q = acc(p['indices']).reshape(-1, 3).astype(int) if 'indices' in p else np.arange(len(v)).reshape(-1, 3)
            def norm(k):
                x = acc(a[k]).astype(float); T = j['accessors'][a[k]]; return x / {5121: 255, 5123: 65535, 5120: 127, 5122: 32767}[T['componentType']] if T.get('normalized') else x
            if j['accessors'][a['POSITION']].get('normalized'): v = norm('POSITION')
            P.append(v[q]); U.append(norm('TEXCOORD_0')[q] if 'TEXCOORD_0' in a else np.zeros((len(q), 3, 2))); C.append(norm('COLOR_0')[q][:, :, :3] if 'COLOR_0' in a else np.ones((len(q), 3, 3)))
            Mt.append(np.full(len(q), p.get('material', 0))); Nd.append(np.full(len(q), i))
    P, U, C, Mt, Nd = map(np.concatenate, (P, U, C, Mt, Nd)); mats = j['materials']; found = {}
    # which pieces hang together (a box, a cushion), and each one's size: to say what is meant
    _, K = np.unique(np.round(np.concatenate([P.reshape(-1, 3), np.repeat(Nd, 3)[:, None]], 1), 4), axis=0, return_inverse=True); K = K.reshape(-1, 3)
    piece = trimesh.graph.connected_component_labels(np.vstack([K[:, :2], K[:, 1:]]), node_count=K.max() + 1)[K[:, 0]]
    def paint(tri, w):
        out = np.zeros((len(tri), 3)); uv = (U[tri] * w[:, :, None]).sum(1); vc = (C[tri] * w[:, :, None]).sum(1)
        for m in np.unique(Mt[tri]):
            k = Mt[tri] == m; r = mats[m].get('pbrMetallicRoughness', {}); c = np.array(r.get('baseColorFactor', [1, 1, 1, 1])[:3]) ** (1 / 2.2)
            if 'baseColorTexture' in r: g = pic(r['baseColorTexture']['index']); h, l = g.shape[:2]; c = c * g[np.clip((uv[k][:, 1] % 1 * h).astype(int), 0, h - 1), np.clip((uv[k][:, 0] % 1 * l).astype(int), 0, l - 1)]
            out[k] = c
        return out * np.clip(vc, 0, 1) ** (1 / 2.2)
    for t in ([0, 1] if by else [0]):
        W = {i: world(i, t) for i in np.unique(Nd)}; X = np.empty_like(P)
        for i, M in W.items(): k = Nd == i; X[k] = P[k] @ M[:3, :3].T + M[:3, 3]
        N = np.cross(X[:, 1] - X[:, 0], X[:, 2] - X[:, 0]); A = np.linalg.norm(N, axis=1); ok = A > 1e-9; N = N / np.maximum(A, 1e-12)[:, None]
        # spots on every triangle: one per 2 square cm, at least 2, at most 60
        n = np.where(ok, np.clip(A / 2 / 2e-4, 2, 60), 0).astype(int); T = np.repeat(np.arange(len(P)), n); w = rng.dirichlet([1.2, 1.2, 1.2], len(T)); o = (X[T] * w[:, :, None]).sum(1)
        S = RayMeshIntersector(trimesh.Trimesh(X.reshape(-1, 3), np.arange(len(X) * 3).reshape(-1, 3), process=False)); H = NEAR * 1.5
        loc, ray, hit = S.intersects_location(o + N[T] * H, -N[T], multiple_hits=False)
        gap = H - np.linalg.norm(loc - (o + N[T] * H)[ray], axis=1); dot = (N[T[ray]] * N[hit]).sum(1)
        k = (hit != T[ray]) & (np.abs(gap) < NEAR) & (np.abs(dot) > .999); ray, hit, loc, gap, dot = ray[k], hit[k], loc[k], gap[k], dot[k]; a = T[ray]
        if not len(ray): continue
        # the same spot on the other one, and both colours there
        e0, e1, q = X[hit, 1] - X[hit, 0], X[hit, 2] - X[hit, 0], loc - X[hit, 0]; d00, d01, d11, d20, d21 = [(x * y).sum(1) for x, y in ((e0, e0), (e0, e1), (e1, e1), (q, e0), (q, e1))]
        den = d00 * d11 - d01 * d01; v1 = (d11 * d20 - d01 * d21) / den; v2 = (d00 * d21 - d01 * d20) / den; wb = np.stack([1 - v1 - v2, v1, v2], 1)
        k = (wb.min(1) > -.01); ca, cb = paint(a, w[ray]), paint(hit, wb); diff = np.abs(ca - cb).max(1); diff = np.maximum(diff, .4 * diff / np.maximum(np.maximum(ca, cb).max(1), .1)); k &= diff > .1 # (dark ones too: sunlight shows them; owner, 29 Dec)
        ray, hit, loc, a, diff, gap, dot = ray[k], hit[k], loc[k], a[k], diff[k], gap[k], dot[k]
        if not len(ray): continue
        # can it be seen? From outside: one of 40 looks out from it goes off without meeting anything. Inside: nothing stands between it and one of the EYES.
        def side(D): q = np.sign((D * N[a]).sum(1)); return q, (q > 0) | (dot < 0) # (two that face the same way: only from the front)
        seen = np.zeros(len(ray), bool)
        for _ in range(40):
            D = rng.normal(size=(len(ray), 3)); D /= np.linalg.norm(D, axis=1)[:, None]; q, k = side(D); D[~k] *= -1; q = np.sign((D * N[a]).sum(1)); free = np.ones(len(ray), bool); free[S.intersects_location(loc + N[a] * q[:, None] * .002, D, multiple_hits=False)[1]] = False; seen |= free
        for e in EYES:
            k = np.flatnonzero(~seen); D = e - loc[k]; L = np.linalg.norm(D, axis=1); D /= L[:, None]; q = np.sign((D * N[a[k]]).sum(1)); g = ((q > 0) | (dot[k] < 0)) & (np.abs((D * N[a[k]]).sum(1)) > .05); k, D, L, q = k[g], D[g], L[g], q[g]
            if not len(k): continue
            l2, r2, _ = S.intersects_location(loc[k] + N[a[k]] * q[:, None] * .002, D, multiple_hits=False); free = np.ones(len(k), bool); free[r2] = np.linalg.norm(l2 - loc[k][r2], axis=1) > L[r2] - .02; seen[k[free]] = True
        for r, h, p, d, g, sg in zip(a[seen], hit[seen], loc[seen], diff[seen], gap[seen], dot[seen]):
            key = (tuple(sorted((int(piece[r]), int(piece[h])))), t); found.setdefault(key, []).append((p, d, g, N[r], sg))
    rows = {}
    for (who, t), v in found.items(): rows.setdefault(who, (t, v))
    rows = sorted(rows.items(), key=lambda x: -sum(q[1] for q in x[1][1])); spots = sum(len(v) for _, (_, v) in rows); bad += sum(len(v) > 25 for _, (_, v) in rows)
    print(f'{id}: {len(rows)} pairs of pieces, {spots} spots (2 square cm each)')
    def tell(c):
        k = np.flatnonzero(piece == c); M = world(Nd[k[0]], 0); v = P[k].reshape(-1, 3) @ M[:3, :3].T + M[:3, 3]; col = paint(k[:400], np.full((len(k[:400]), 3), 1 / 3)).mean(0)
        return f"{j['nodes'][Nd[k[0]]].get('name') or 'body'}/{mats[Mt[k[0]]]['name']} {'x'.join(f'{x:.2f}' for x in np.ptp(v, 0))} #{''.join(f'{int(x * 255):02x}' for x in col)}"
    for (a, b), (t, v) in rows[:LIST]:
        q = np.array([x[0] for x in v]); print(f"   {tell(a)} + {tell(b)} at {q.min(0).round(2).tolist()}..{q.max(0).round(2).tolist()} facing {v[0][3].round(1).tolist()} x{len(v)} colours {np.mean([x[1] for x in v]):.2f} apart {np.mean([abs(x[2]) for x in v]) * 1000:.2f} mm{' opposite' if np.mean([x[4] for x in v]) < 0 else ''}{' (door open)' if t else ''}")
sys.exit(1 if bad else 0) # (a few spots are only where two parts cross)
