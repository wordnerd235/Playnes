# What does the pilot see of the outer skin from inside? Rays from the pilot's eye and from along the aisle, all round: the first
# face met should never be the painted outer skin (white slivers under the side windows, the HondaJet's blue door frame; 26 Dec 2026).
# Usage: python3 scripts/pilot/seen.py [models folder] [ids...]      SHOW=n: that many places
import json, struct, sys, re, os
import numpy as np, trimesh
from trimesh.ray.ray_pyembree import RayMeshIntersector
root = os.path.join(os.path.dirname(__file__), '../..'); folder, ids = sys.argv[1], sys.argv[2:]
for id in ids:
    f = open(f'{folder}/{id}.glb', 'rb').read(); n = struct.unpack('<I', f[12:16])[0]; j = json.loads(f[20:20 + n]); B = f[28 + n:]
    rig = re.sub(r'\s+', ' ', open(f'{root}/src/next/rig-{id}.ts').read()); eye = json.loads(re.search(r'"eye": (\[[^\]]*\])', rig)[1]); fl = json.loads(re.search(r'"floors": (\[.*?\] \])', rig)[1])
    def acc(i):
        a = j['accessors'][i]; v = j['bufferViews'][a['bufferView']]; t = np.dtype({5126: '<f4', 5122: '<i2', 5120: 'i1', 5123: '<u2', 5125: '<u4', 5121: 'u1'}[a['componentType']])
        w = {'SCALAR': 1, 'VEC3': 3, 'VEC2': 2, 'VEC4': 4}[a['type']]; st = v.get('byteStride') or w * t.itemsize; o = v.get('byteOffset', 0) + a.get('byteOffset', 0); raw = np.frombuffer(B, np.uint8, (a['count'] - 1) * st + w * t.itemsize, o); return raw[np.arange(a['count'])[:, None] * st + np.arange(w * t.itemsize)].reshape(-1).view(t).reshape(a['count'], w)
    up = {c: i for i, q in enumerate(j['nodes']) for c in q.get('children', [])}
    def world(i):
        M = np.eye(4)
        while i is not None:
            q = j['nodes'][i]; r = q.get('rotation', [0, 0, 0, 1]); L = trimesh.transformations.quaternion_matrix([r[3], *r[:3]]); L[:3, :3] *= np.array(q.get('scale', [1, 1, 1])); L[:3, 3] = q.get('translation', [0, 0, 0]); M = L @ M; i = up.get(i)
        return M
    V, F, tag, names, k = [], [], [], [], 0
    for i, q in enumerate(j['nodes']):
        if 'mesh' not in q or q.get('name') in ('pilot', 'canopy') or re.match(r'prop|glass', q.get('name') or ''): continue
        for p in j['meshes'][q['mesh']]['primitives']:
            v = acc(p['attributes']['POSITION']).astype(float); v = v @ world(i)[:3, :3].T + world(i)[:3, 3]; t = acc(p['indices']).reshape(-1, 3).astype(int) if 'indices' in p else np.arange(len(v)).reshape(-1, 3)
            V.append(v); F.append(t + k); k += len(v); tag += [len(names)] * len(t); m = j['materials'][p['material']] if 'material' in p else {}; names.append((q.get('name'), m.get('name', '?')))
    V, F, tag = np.vstack(V), np.vstack(F), np.array(tag); R = RayMeshIntersector(trimesh.Trimesh(V, F, process=False))
    g = np.arange(60000) + .5; ph = np.arccos(1 - 2 * g / 60000); th = np.pi * (1 + 5 ** .5) * g; D = np.stack([np.cos(th) * np.sin(ph), np.cos(ph), np.sin(th) * np.sin(ph)], 1)
    aisle = max(q[4] for q in fl if q[0] < 0 < q[1]); spots = [('pilot', eye), ('co-pilot', [-eye[0], *eye[1:]])] + [(f'aisle {z:.1f}', [0, aisle + 1.3 if max(q[5] for q in fl if q[0] < 0 < q[1]) - aisle > 1.55 else aisle + 1.1, z]) for z in np.arange(min(q[2] for q in fl if q[0] < 0 < q[1]) + .4, eye[2] - .6, 1.0)]
    total = 0
    for who, o in spots:
        t = R.intersects_first(np.tile(o, (len(D), 1)), D); hit = t >= 0; nm = np.array([f'{a}/{b}' for a, b in names])[tag[np.maximum(t, 0)]]; skin = hit & np.array([x in ('body/skin', 'door/skin') for x in nm]); total += skin.sum()
        if skin.any() and os.environ.get('SHOW'):
            loc = V[F[t[skin]]].mean(1); d = D[skin]; key = np.round(loc / .25).astype(int); u, c = np.unique(key, axis=0, return_counts=True)
            for a, b in sorted(zip(c, u.tolist()), reverse=True)[:int(os.environ['SHOW'])]: q = loc[(key == b).all(1)].mean(0).round(2); print(f'     {who}: {a} rays at {q.tolist()} {nm[skin][(key == b).all(1)][0]}')
        if not skin.any(): continue
        print(f'   {id} {who}: {skin.sum() / 600:.2f}% of the view is the outer skin')
    print(f'{id}: {total} rays, materials {sorted(set(b for a, b in names if a == "body"))}')
