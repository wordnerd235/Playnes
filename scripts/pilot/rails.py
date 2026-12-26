# What do the stairs' handrails, and the door itself, go through while a jet's door opens? And how far do the moving door and
# stairs reach into the cabin, moment by moment (someone is standing there)?
# Usage: python3 scripts/pilot/rails.py [models folder] [ids...]      (default: public-next/models, all airstairs)
import json, struct, sys, re, os
import numpy as np, trimesh
from trimesh.ray.ray_pyembree import RayMeshIntersector
root = os.path.join(os.path.dirname(__file__), '../..')
folder = sys.argv[1] if len(sys.argv) > 1 else root + '/public-next/models'
ids = sys.argv[2:] or sorted(f[4:-3] for f in os.listdir(root + '/src/next') if f.startswith('rig-') and '"airstair"' in open(f'{root}/src/next/{f}').read())
T = [i / 40 for i in range(41)]
def load(p):
    f = open(p, 'rb').read(); n = struct.unpack('<I', f[12:16])[0]; j = json.loads(f[20:20 + n]); B = f[28 + n:]
    def acc(i):
        a = j['accessors'][i]; v = j['bufferViews'][a['bufferView']]; t = np.dtype({5126: '<f4', 5122: '<i2', 5120: 'i1', 5123: '<u2', 5125: '<u4', 5121: 'u1'}[a['componentType']])
        w = {'SCALAR': 1, 'VEC3': 3, 'VEC2': 2, 'VEC4': 4}[a['type']]; st = v.get('byteStride') or w * t.itemsize; o = v.get('byteOffset', 0) + a.get('byteOffset', 0)
        raw = np.frombuffer(B, np.uint8, (a['count'] - 1) * st + w * t.itemsize, o); idx = np.arange(a['count'])[:, None] * st + np.arange(w * t.itemsize)
        return raw[idx].reshape(-1).view(t).reshape(a['count'], w)
    return j, acc
def local(nd):
    M = np.eye(4)
    if 'matrix' in nd: return np.array(nd['matrix']).reshape(4, 4).T
    q = nd.get('rotation', [0, 0, 0, 1]); M = trimesh.transformations.quaternion_matrix([q[3], *q[:3]]); M[:3, :3] = M[:3, :3] * np.array(nd.get('scale', [1, 1, 1])); M[:3, 3] = nd.get('translation', [0, 0, 0]); return M
smooth = lambda k: k * k * (3 - 2 * k)
for id in ids:
    j, acc = load(f'{folder}/{id}.glb'); rig = re.sub(r'\s+', ' ', open(f'{root}/src/next/rig-{id}.ts').read())
    if os.path.exists(f'{folder}/{id}.rig.json'): rig = re.sub(r'\s+', ' ', open(f'{folder}/{id}.rig.json').read())
    d = rig[rig.index('"door": {'):]; parts = json.loads(d[d.index('['):d.index(' ], "stowed"') + 2]); stowed = float(re.search(r'"stowed": ([\d.]+)', d)[1])
    fl = json.loads(re.search(r'"floors": (\[.*?\] \])', rig)[1]); sill = json.loads(re.search(r'"sill": (\[.*?\])', rig)[1])
    by = {p['node']: p for p in parts}; names = {n.get('name'): i for i, n in enumerate(j['nodes'])}; up = {c: i for i, n in enumerate(j['nodes']) for c in n.get('children', [])}
    def mesh(i):
        nd = j['nodes'][i]; V = []; F = []; n = 0; Ms = []
        if 'mesh' not in nd: return None
        for p in j['meshes'][nd['mesh']]['primitives']:
            v = acc(p['attributes']['POSITION']).astype(float); a = j['accessors'][p['attributes']['POSITION']]
            f = acc(p['indices']).reshape(-1, 3).astype(int) if 'indices' in p else np.arange(len(v)).reshape(-1, 3)
            V.append(v); F.append(f + n); n += len(v)
        return trimesh.Trimesh(np.vstack(V), np.vstack(F), process=False)
    def world(i, t):
        M = np.eye(4)
        while i is not None:
            nd = j['nodes'][i]; L = local(nd); p = by.get(nd.get('name'))
            if p:
                own = smooth(min(1, max(0, (t - p['when'][0]) / (p['when'][1] - p['when'][0])))) if p.get('when') else smooth(t)
                R = trimesh.transformations.rotation_matrix(np.radians(p['deg'] * own), {'x': [1, 0, 0], 'y': [0, 1, 0], 'z': [0, 0, 1]}[p['axis']]); S = np.eye(4); S[0, 3] = p.get('slide', 0) * own; L = L @ S @ R
            M = L @ M; i = up.get(i)
        return M
    moving = {n: mesh(names[n]) for n in by if n in names}
    still = [mesh(i).apply_transform(world(i, 0)) for i, n in enumerate(j['nodes']) if n.get('name') not in by and 'mesh' in n and not re.match(r'prop|gear|wheel|flap|slat', n.get('name') or '') and n.get('name') != 'pilot']
    whole = trimesh.util.concatenate(still); SE = whole.vertices[whole.edges_unique]; S = RayMeshIntersector(whole); floor = max(f[4] for f in fl if f[6] == 2) if fl else 0
    def crossings(E, inter):
        o, e = E[:, 0], E[:, 1]; L = np.linalg.norm(e - o, axis=1); k = L > .004; o, e, L = o[k], e[k], L[k]; D = (e - o) / L[:, None]
        loc, ray, tri = inter.intersects_location(o, D, multiple_hits=False); ok = np.linalg.norm(loc - o[ray], axis=1) < L[ray] - 1e-4; TRI.extend(tri[ok] if inter is S else []); return loc[ok]
    out = {}; reach = []; TRI = []
    ONLY = os.environ.get("MOMENTS"); T = [float(x) for x in ONLY.split(",")] if ONLY else T
    for t in T:
        W = {n: m.copy().apply_transform(world(names[n], t)) for n, m in moving.items() if m is not None}
        for r in [q for q in W if q.startswith('doorRail') or q.startswith('doorPost')]:
            m = W[r]; E = m.vertices[m.edges_unique]
            hit = {}
            for o in W:
                if o == 'door' or (o == 'doorRail' and r.startswith('doorRail') and o != r): hit[o] = crossings(E, RayMeshIntersector(W[o]))
            st = trimesh.util.concatenate([W[o] for o in W if o == 'doorStairLow' or o.startswith('doorTread')]); hit['steps'] = crossings(E, RayMeshIntersector(st))
            for k, h in hit.items():
                if len(h) > 3: out.setdefault((r, k), []).append((t, len(h), h.mean(0).round(2).tolist()))
        for r in W: # (anything that moves, through the playne: its edges through the playne's faces, and the other way round)
            if r == 'door' and t < .1: continue # (shut, it is meant to touch its frame)
            h = crossings(W[r].vertices[W[r].edges_unique], S); g = SE[((SE.min(1) <= W[r].bounds[1]) & (SE.max(1) >= W[r].bounds[0])).all(1)]; k = crossings(g, RayMeshIntersector(W[r])) if len(g) else np.zeros((0, 3))
            h = np.vstack([h, k])
            if r == 'door' and len(h): # (but for its hinge, and the frame its edges slide along)
                H = world(names[r], t)[:3, 3]; z0, z1 = W[r].bounds[:, 2]; h = h[(np.minimum(h[:, 2] - z0, z1 - h[:, 2]) > .006) & (np.hypot(h[:, 0] - H[0], h[:, 1] - H[1]) > .05)]
            if len(h): out.setdefault((r, 'playne'), []).append((t, len(h), h.mean(0).round(2).tolist()))
        A = np.vstack([m.vertices for m in W.values()]); q = A[(A[:, 1] > sill[1] + .15)]; reach.append(q[:, 0].min() if len(q) else 9)
    print(f"{id}: folded reach {reach[0]:.2f} (stowed {stowed}), furthest in while moving {min(reach):.2f} at t={T[int(np.argmin(reach))]:.2f}")
    print('   reach', ' '.join(f'{r:.2f}' for r in reach[::4]))
    for (r, k), h in out.items(): w = max(h, key=lambda x: x[1]); print(f"   {r} through {k}: t {h[0][0]:.2f}-{h[-1][0]:.2f} ({len(h)} moments), worst {w[1]} edges at t={w[0]:.2f} {w[2]}; open: {next((x[1] for x in h if x[0] == 1), 0)}, shut: {next((x[1] for x in h if x[0] == 0), 0)}")
    if TRI and os.environ.get('WHAT'): # which pieces of the playne are in the way
        M = trimesh.util.concatenate(still); K = np.unique(np.round(M.vertices, 4), axis=0, return_inverse=True)[1].reshape(-1)[M.faces]
        lab = trimesh.graph.connected_component_labels(np.vstack([K[:, :2], K[:, 1:]]), node_count=K.max() + 1)[K[:, 0]]
        for c in np.unique(lab[np.unique(TRI)]): v = M.triangles[lab == c].reshape(-1, 3); print('   in the way:', v.min(0).round(2), v.max(0).round(2), int((lab[TRI] == c).sum()), 'hits', len(v) // 3, 'triangles')
