# Is every landing gear leg joined to the playne? Follows each leg up from its wheel: it has to go in
# through the skin of the wing or the body. Also says how much of the leg's top sticks out above the wing.
# Usage: python3 scripts/pilot/gear.py [models folder] [ids...]      (default: public-next/models, all)
import sys, os, re, json, struct
import numpy as np, trimesh
from trimesh.ray.ray_pyembree import RayMeshIntersector
here = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, here)
src = open(here + '/rails.py').read(); exec(src[src.index('def load'):src.index('smooth =')])
folder = sys.argv[1] if len(sys.argv) > 1 else here + '/../../public-next/models'
ids = sys.argv[2:] or sorted(f[:-4] for f in os.listdir(folder) if f.endswith('.glb') and os.path.exists(f'{here}/../../src/next/rig-{f[:-4]}.ts'))
bad = 0
for id in ids:
    j, acc = load(f'{folder}/{id}.glb'); up = {c: i for i, n in enumerate(j['nodes']) for c in n.get('children', [])}
    def world(i):
        M = np.eye(4)
        while i is not None: M = local(j['nodes'][i]) @ M; i = up.get(i)
        return M
    def mesh(i):
        V, F, n = [], [], 0
        for p in j['meshes'][j['nodes'][i]['mesh']]['primitives']:
            v = acc(p['attributes']['POSITION']).astype(float); f = acc(p['indices']).reshape(-1, 3).astype(int) if 'indices' in p else np.arange(len(v)).reshape(-1, 3)
            V.append(v); F.append(f + n); n += len(v)
        return trimesh.Trimesh(np.vstack(V), np.vstack(F), process=False).apply_transform(world(i))
    name = lambda i: j['nodes'][i].get('name') or ''
    still = trimesh.util.concatenate([mesh(i) for i, n in enumerate(j['nodes']) if 'mesh' in n and not re.match(r'gear|wheel|prop|pilot|rotor|door', name(i))])
    R = RayMeshIntersector(still)
    for i, n in enumerate(j['nodes']):
        if 'mesh' not in n or not re.fullmatch(r'gear[LRN]\d?', name(i)): continue
        m = mesh(i); top = m.vertices[:, 1].max(); P = m.vertices[m.vertices[:, 1] > top - 0.03]; c = P.mean(0); low = m.vertices[:, 1].min()
        # straight up from below the leg's top: where does it meet the playne?
        q = np.array([c + [dx, 0, dz] for dx in (-.02, 0, .02) for dz in (-.02, 0, .02)]); q[:, 1] = low
        loc, ray, _ = R.intersects_location(q, np.tile([0., 1, 0], (len(q), 1)), multiple_hits=True)
        ys = sorted(loc[:, 1]); first = min((loc[ray == r][:, 1].min() for r in set(ray)), default=None) if len(ys) else None
        if first is None: say, no = 'nothing above the leg', True
        else:
            into = top - first; over = [y for y in ys if y > top]
            no = into < 0.02; say = f'goes {into*100:.0f} cm in' if not no else f'STOPS {-into*100:.0f} cm below the playne'
            if not no and not over: say += ', and comes out at the top'; no = True
        bad += no; print(f"{'NOT JOINED ' if no else 'ok         '}{id:15s}{name(i):7s} top at x {c[0]:.2f} y {top:.2f} z {c[2]:.2f}: {say}")
print(f'{bad} legs not joined')
