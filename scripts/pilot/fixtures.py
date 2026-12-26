# Which fixed pieces inside a playne go through each other? (rails.py only sees what moves: an armrest pad stood through the
# Global 8000's doorway edge; owner's photo, 26 Dec 2026.) The still model is taken apart into its connected pieces; a pair counts
# when one's edges go through the other's faces and come out again on the far side, i.e. it is cut right through, not just seated in it.
# Usage: python3 scripts/pilot/fixtures.py [models folder] [ids...]     NEAR=1: only round the entrance door
#        DOOR=1: only what stands in the entrance door's opening or cuts through its frame (should be nothing)
import json, struct, sys, re, os
import numpy as np, trimesh
from trimesh.ray.ray_pyembree import RayMeshIntersector
root = os.path.join(os.path.dirname(__file__), '../..')
folder, ids = sys.argv[1], sys.argv[2:]
def still(path, moving):
    f = open(path, 'rb').read(); n = struct.unpack('<I', f[12:16])[0]; j = json.loads(f[20:20 + n]); B = f[28 + n:]
    V, F, C, N, k = [], [], [], [], 0
    def acc(i):
        a = j['accessors'][i]; v = j['bufferViews'][a['bufferView']]; t = np.dtype({5126: '<f4', 5122: '<i2', 5120: 'i1', 5123: '<u2', 5125: '<u4', 5121: 'u1'}[a['componentType']])
        w = {'SCALAR': 1, 'VEC3': 3, 'VEC2': 2, 'VEC4': 4}[a['type']]; st = v.get('byteStride') or w * t.itemsize; o = v.get('byteOffset', 0) + a.get('byteOffset', 0)
        raw = np.frombuffer(B, np.uint8, (a['count'] - 1) * st + w * t.itemsize, o); return raw[np.arange(a['count'])[:, None] * st + np.arange(w * t.itemsize)].reshape(-1).view(t).reshape(a['count'], w)
    for nd in j['nodes']:
        if 'mesh' not in nd or nd.get('name') != 'body': continue
        for p in j['meshes'][nd['mesh']]['primitives']:
            v = acc(p['attributes']['POSITION']).astype(float); i = acc(p['indices']).reshape(-1, 3).astype(int) if 'indices' in p else np.arange(len(v)).reshape(-1, 3)
            V.append(v + nd.get('translation', [0, 0, 0])); F.append(i + k); k += len(v)
            c = acc(p['attributes']['COLOR_0'])[:, :3].astype(float) if 'COLOR_0' in p['attributes'] else np.ones((len(v), 3)); C.append(c)
    return np.vstack(V), np.vstack(F), np.vstack(C)
def mesh_of(j, B, p):
    def acc(i):
        a = j['accessors'][i]; v = j['bufferViews'][a['bufferView']]; t = np.dtype({5126: '<f4', 5122: '<i2', 5120: 'i1', 5123: '<u2', 5125: '<u4', 5121: 'u1'}[a['componentType']])
        w = {'SCALAR': 1, 'VEC3': 3}[a['type']]; st = v.get('byteStride') or w * t.itemsize; o = v.get('byteOffset', 0) + a.get('byteOffset', 0); raw = np.frombuffer(B, np.uint8, (a['count'] - 1) * st + w * t.itemsize, o); return raw[np.arange(a['count'])[:, None] * st + np.arange(w * t.itemsize)].reshape(-1).view(t).reshape(a['count'], w)
    v = acc(p['attributes']['POSITION']).astype(float); return v, acc(p['indices']).reshape(-1, 3).astype(int) if 'indices' in p else np.arange(len(v)).reshape(-1, 3)
for id in ids:
    rig = re.sub(r'\s+', ' ', open(f'{root}/src/next/rig-{id}.ts').read())
    V, F, C = still(f'{folder}/{id}.glb', None)
    eye = json.loads(re.search(r'"eye": (\[[^\]]*\])', rig)[1]); z = json.loads(re.search(r'"stairs": \{ "z": (\[[^\]]*\])', rig)[1]) if '"stairs"' in rig else [eye[2] - 1, eye[2] - 1]
    K = np.unique(np.round(V, 4), axis=0, return_inverse=True)[1].reshape(-1)[F]; good = (K[:, 0] != K[:, 1]) & (K[:, 1] != K[:, 2]) & (K[:, 0] != K[:, 2]); F, K = F[good], K[good]
    lab = trimesh.graph.connected_component_labels(np.vstack([K[:, :2], K[:, 1:]]), node_count=K.max() + 1)[K[:, 0]]
    SHELL = []; T = V[F]; lo, hi = T.min(1), T.max(1); a = np.argsort(lab, kind='stable'); starts = np.flatnonzero(np.r_[True, np.diff(lab[a]) != 0]); P = []
    for s, e in zip(starts, np.r_[starts[1:], len(a)]):
        q = a[s:e]; l, h = lo[q].min(0), hi[q].max(0)
        # (Inside, from a little behind the entrance door to the instrument panel, or all of it; not the hull's own big shells.)
        if h[2] < (z[0] - .7 if os.environ.get('NEAR') else -99) or l[2] > eye[2] + 1.2 or (h - l)[2] > 3.2 and (h - l)[0] > 1: SHELL.append(q); continue
        P.append((l, h, q))
    out = []
    if os.environ.get('DOOR'):
        f = open(f'{folder}/{id}.glb', 'rb').read(); n = struct.unpack('<I', f[12:16])[0]; j = json.loads(f[20:20 + n]); nd = next(q for q in j['nodes'] if q.get('name') == 'door'); b = [j['accessors'][p['attributes']['POSITION']] for p in j['meshes'][nd['mesh']]['primitives']]; t = np.array(nd['translation'])
        dl, dh = np.min([q['min'] for q in b], 0) + t, np.max([q['max'] for q in b], 0) + t; M = .035 # (the frame round it)
        ys = np.sort(np.unique(np.round([p[1][1] for p in P if p[2].size < 400 and p[0][2] < dh[2] and p[1][2] > dl[2]], 2))); bad = []
        for l, h, q in P:
            # Sample the piece's faces; count what lies in the opening's box: from the skin to a hand's width inside the lining, above the floor.
            t3 = V[F[q]]; area = np.linalg.norm(np.cross(t3[:, 1] - t3[:, 0], t3[:, 2] - t3[:, 0]), axis=1); 
            if area.sum() < 1e-5: continue
            r = np.random.default_rng(1); pick = r.choice(len(q), 4000, p=area / area.sum()); u = np.sort(r.random((4000, 2)), axis=1); pts = t3[pick, 0] * u[:, :1] + t3[pick, 1] * (u[:, 1:] - u[:, :1]) + t3[pick, 2] * (1 - u[:, 1:])
            fl = json.loads(re.search(r'"floors": (\[.*?\] \])', rig)[1]); foot = max([g[4] for g in fl if g[2] < dh[2] and g[3] > dl[2]] + [dl[1]])
            # (The lining's inner face at this height, from the door's own inside.)
            inn = pts[(pts[:, 2] > dl[2] - M) & (pts[:, 2] < dh[2] + M) & (pts[:, 1] > foot + .05) & (pts[:, 1] < dh[1] - .1)]
            if not len(inn): continue
            dv = DV if (DV := globals().get('DV_' + id)) is not None else None
            if dv is None:
                dv = np.vstack([trimesh.Trimesh(*mesh_of(j, f[28 + n:], p)).sample(6000, seed=1) for p in j['meshes'][nd['mesh']]['primitives']]) + t; globals()['DV_' + id] = dv
            k = np.round((inn[:, 1] - dl[1]) / .05).astype(int); wall = {b: dv[np.abs(dv[:, 1] - dl[1] - b * .05) < .05][:, 0].min() for b in np.unique(k)}; w = np.array([wall[b] for b in k]); deep = inn[:, 0] - (w - .05); e = inn[deep > 0]
            if len(e) < 8: continue
            rgb = C[F[q].reshape(-1)].mean(0) / (1 if C.max() <= 1 else C.max()); size = h - l
            z_in = np.minimum(e[:, 2] - (dl[2] - M), dh[2] + M - e[:, 2]).max()
            bad.append((z_in, f"   {z_in * 100:.0f} cm into the doorway, x {e[:, 0].min():.2f}-{e[:, 0].max():.2f} y {e[:, 1].min():.2f}-{e[:, 1].max():.2f} z {e[:, 2].min():.2f}-{e[:, 2].max():.2f}: size {' '.join(f'{v:.2f}' for v in size)} at {' '.join(f'{v:.2f}' for v in (l + h) / 2)} rgb {'/'.join(f'{v:.2f}' for v in rgb)}"))
        # (And what the wall, its door frame included, cuts through round the opening.)
        big = np.concatenate(SHELL); m = (hi[big][:, 2] > dl[2] - .1) & (lo[big][:, 2] < dh[2] + .1) & (hi[big][:, 0] > .2) & (hi[big][:, 1] > foot); big = big[m]; RS = RayMeshIntersector(trimesh.Trimesh(V, F[big], process=False)); ES = V[F[big]][:, [[0, 1], [1, 2], [2, 0]]].reshape(-1, 2, 3)
        def through(E, R):
            L = np.linalg.norm(E[:, 1] - E[:, 0], axis=1); E, L = E[L > .003], L[L > .003]
            if not len(E): return np.zeros((0, 3))
            p, r, _ = R.intersects_location(E[:, 0], (E[:, 1] - E[:, 0]) / L[:, None], multiple_hits=True); d = np.linalg.norm(p - E[r, 0], axis=1); return p[(d > 5e-4) & (d < L[r] - 5e-4)]
        for l, h, q in P:
            if h[2] < dl[2] - .08 or l[2] > dh[2] + .08 or h[0] < .2: continue
            e = ES[((ES.min(1) <= h) & (ES.max(1) >= l)).all(1)]; c = np.vstack([through(V[F[q]][:, [[0, 1], [1, 2], [2, 0]]].reshape(-1, 2, 3), RS), through(e, RayMeshIntersector(trimesh.Trimesh(V, F[q], process=False))) if len(e) else np.zeros((0, 3))])
            c = c[(c[:, 2] > dl[2] - .08) & (c[:, 2] < dh[2] + .08) & (c[:, 1] > foot + .05) & (c[:, 1] < dh[1] + .05)]
            if len(c) > 2: size = h - l; bad.append((0, f"   the wall cuts it, {len(c)} edges, x {c[:, 0].min():.2f}-{c[:, 0].max():.2f} y {c[:, 1].min():.2f}-{c[:, 1].max():.2f} z {c[:, 2].min():.2f}-{c[:, 2].max():.2f}: size {' '.join(f'{v:.2f}' for v in size)} at {' '.join(f'{v:.2f}' for v in (l + h) / 2)}"))
        print(f'{id}: door z {dl[2]:.2f}-{dh[2]:.2f}, {len(bad)} pieces in the doorway'); [print(b[1]) for b in sorted(bad, reverse=True)[:30]]; continue
    def edges(q):
        E = np.vstack([V[F[q]][:, [0, 1]], V[F[q]][:, [1, 2]], V[F[q]][:, [2, 0]]]); return E[np.linalg.norm(E[:, 1] - E[:, 0], axis=1) > .003]
    rays = {}
    def cut(i, k): # where piece i's edges go through piece k's faces
        if k not in rays: rays[k] = RayMeshIntersector(trimesh.Trimesh(V, F[P[k][2]], process=False))
        E = edges(P[i][2]); m = ((E.min(1) <= P[k][1]) & (E.max(1) >= P[k][0])).all(1); E = E[m]
        if not len(E): return np.zeros((0, 3))
        L = np.linalg.norm(E[:, 1] - E[:, 0], axis=1); D = (E[:, 1] - E[:, 0]) / L[:, None]; p, r, _ = rays[k].intersects_location(E[:, 0], D, multiple_hits=True); d = np.linalg.norm(p - E[r, 0], axis=1); return p[(d > 5e-4) & (d < L[r] - 5e-4)]
    LO, HI = np.array([p[0] for p in P]), np.array([p[1] for p in P])
    for i in range(len(P)):
        for k in np.flatnonzero((LO[i] < HI - .004).all(1) & (HI[i] > LO + .004).all(1)):
            if k <= i: continue
            h = np.vstack([cut(i, k), cut(k, i)])
            if len(h) < 4: continue
            # (How far through: the reach of the cut, along its thinnest direction it says how thick the thing cut is.)
            size = h.max(0) - h.min(0); out.append((float(np.sort(size)[1]), len(h), h.mean(0).round(2).tolist(), i, k))
    out.sort(reverse=True); print(f'{id}: {len(P)} pieces, {len(out)} pairs cut through each other')
    for s, n, c, i, k in out[:int(os.environ.get('SHOW', 25))]:
        d = lambda q: f"[{' '.join(f'{v:.2f}' for v in (P[q][0] + P[q][1]) / 2)} size {' '.join(f'{v:.2f}' for v in P[q][1] - P[q][0])} rgb {'/'.join(f'{v:.2f}' for v in C[F[P[q][2]].reshape(-1)].mean(0) / (1 if C.max() <= 1 else C.max()))}]"
        print(f'   {s * 100:.0f} cm at {c}: {d(i)} x {d(k)}')
