# How far does the open entrance door's shell reach into the playne's body (cm), and how wide a gap is left at the sill?
# Usage: python3 scripts/pilot/doorshell.py <models folder> [ids...]
import sys, os, re, json, numpy as np, trimesh
from trimesh.ray.ray_pyembree import RayMeshIntersector
sys.argv, args = sys.argv[:1] + [sys.argv[1], '-'], sys.argv[1:]
src = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'rails.py')).read(); __file__ = os.path.abspath(__file__)
exec(src[:src.index("for id in ids:")])
folder, ids = args[0], args[1:] or [l.strip() for l in open(os.environ['IDS'])]
for id in ids:
    j, acc = load(f'{folder}/{id}.glb'); rig = re.sub(r'\s+', ' ', open(f'{root}/src/next/rig-{id}.ts').read())
    d = rig[rig.index('"door": {'):]; deg = json.loads(d[d.index('['):d.index(' ], "stowed"') + 2])[0]['deg']
    names = {n.get('name'): n for n in j['nodes']}
    def tri(n):
        out = []
        for p in j['meshes'][n['mesh']]['primitives']:
            v = acc(p['attributes']['POSITION']).astype(float); v = (local(n) @ np.c_[v, np.ones(len(v))].T).T[:, :3] if n['name'] != 'door' else v
            f = acc(p['indices']).reshape(-1, 3).astype(int) if 'indices' in p else np.arange(len(v)).reshape(-1, 3); out.append(v[f])
        return np.vstack(out)
    body = tri(names['body']); m = trimesh.Trimesh(body.reshape(-1, 3), np.arange(len(body) * 3).reshape(-1, 3), process=False); R = RayMeshIntersector(m)
    h = np.array(names['door']['translation']); shell = tri(names['door']); worst = {}
    for t in (.3, .6, 1):
        a = np.radians(deg * smooth(t)); c, s = np.cos(a), np.sin(a); P = shell.reshape(-1, 3) @ np.array([[c, s, 0], [-s, c, 0], [0, 0, 1]]) + h
        # inside: below the sill, the skin lies further out (to the left) than the point
        P = P[(P[:, 1] < h[1] - .02)]
        if not len(P): continue
        o = P.copy(); o[:, 0] = 6; loc, ray, _ = R.intersects_location(o, np.tile([-1., 0, 0], (len(o), 1)), multiple_hits=False); depth = loc[:, 0] - P[ray][:, 0]; k = depth.argmax() if len(depth) else 0
        if len(depth): worst[t] = (round(depth[k] * 100, 1), P[ray][k].round(2).tolist(), int((depth > .01).sum()))
    print(id, 'into the body, cm:', worst)
