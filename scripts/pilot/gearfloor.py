"""Does a wheel leg come through the cabin or cockpit floor, wheels down, up or on the way?
python3 scripts/pilot/gearfloor.py <models folder> ids..."""
import json, os, re, struct, sys, numpy as np, trimesh
from trimesh.ray.ray_pyembree import RayMeshIntersector
here = os.path.dirname(os.path.abspath(__file__)); src = open(here + '/rails.py').read(); exec(src[src.index('def load'):src.index('smooth =')])
bad = 0
for id in sys.argv[2:]:
    j, acc = load(f'{sys.argv[1]}/{id}.glb'); N = j['nodes']; by = {n.get('name'): i for i, n in enumerate(N)}; rig = re.sub(r'\s+', ' ', open(f'{here}/../../src/next/rig-{id}.ts').read())
    deg = json.loads(re.search(r'"retractDeg": (\{.*?\})', rig).group(1)); front = float(re.search(r'"seat": \{ "hip": \[ [-\d.]+, [-\d.]+, ([-\d.]+)', rig).group(1)) + .94   # (the footwell's front wall)
    def mesh(i, only=''):
        V, F, n = [], [], 0
        for p in j['meshes'][N[i]['mesh']]['primitives']:
            if only not in j['materials'][p['material']].get('name', ''): continue
            v = acc(p['attributes']['POSITION']).astype(float); f = acc(p['indices']).reshape(-1, 3).astype(int) if 'indices' in p else np.arange(len(v)).reshape(-1, 3); V.append(v); F.append(f + n); n += len(v)
        return np.vstack(V), np.vstack(F)
    at = lambda V, M: (M @ np.c_[V, np.ones(len(V))].T).T[:, :3]
    V, F = mesh(by['body'], 'cabin'); C = trimesh.Trimesh(at(V, local(N[by['body']])), F, process=False); R = RayMeshIntersector(C); say = []
    for leg in ('gearN', 'gearL', 'gearR'):
        if leg not in by: continue
        worst = (0, 0, None)
        for t in np.linspace(0, 1, 7):
            a = np.radians(deg.get(leg, 90) * t); c, s = np.cos(a), np.sin(a); M = local(N[by[leg]]) @ np.array([[1, 0, 0, 0], [0, c, -s, 0], [0, s, c, 0], [0, 0, 0, 1]])
            for i in [by[leg]] + N[by[leg]].get('children', []):
                if 'mesh' not in N[i]: continue
                V, F = mesh(i); v = trimesh.sample.sample_surface(trimesh.Trimesh(at(V, M if i == by[leg] else M @ local(N[i])), F, process=False), 900, seed=1)[0]; v = v[v[:, 2] < front]
                if not len(v): continue
                loc, ray, tri = R.intersects_location(v, np.tile([0, -1.0, 0], (len(v), 1)), multiple_hits=False); h = np.full(len(v), 9.0); h[ray] = v[ray][:, 1] - loc[:, 1]; up = np.zeros(len(v), bool); up[ray] = C.face_normals[tri][:, 1] > .7
                ok = up & (h > .012) & (h < .6) & R.intersects_any(v, np.tile([0, 1.0, 0], (len(v), 1)))
                # (Under a floor after all? Then the first thing overhead is a floor's underside.)
                l2, r2, t2 = R.intersects_location(v, np.tile([0, 1.0, 0], (len(v), 1)), multiple_hits=False); ok[r2[C.face_normals[t2][:, 1] > .7]] = False; ok[r2[(l2[:, 1] - v[r2][:, 1] < .06)]] = False
                if ok.any(): k = np.argmax(np.where(ok, h, 0)); worst = max(worst, (float(h[k]), round(float(t), 2), v[k].round(2).tolist()), key=lambda q: q[0])
        if worst[0]: say.append(f"{leg} {worst[0]*100:.0f} cm over the floor, folded {worst[1]:.0%}, at {worst[2]}"); bad += 1
    print(f"{id:15s}", '; '.join(say) or 'clear')
print('legs through a floor:', bad)
