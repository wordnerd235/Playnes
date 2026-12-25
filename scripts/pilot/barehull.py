"""From the pilots' eyes, how much bare hull (the inside of the outside paint) shows? python3 scripts/pilot/barehull.py <painted models folder> ids...
Looks in 6,000 directions from each pilot's eyes and from between the seats, and lists where bare hull is the first thing seen."""
import re, sys, numpy as np, trimesh
from pathlib import Path
R = Path(__file__).resolve().parents[2]
for i in sys.argv[2:]:
    t = re.sub(r"\s+", " ", (R / f"src/next/rig-{i}.ts").read_text()); m = re.search(r'"?eye"?: \[ ?([-\d.]+), ([-\d.]+), ([-\d.]+)', t); x, y, z = map(float, m.groups())
    sc = trimesh.load(Path(sys.argv[1]) / f"{i}.glb"); ms, own = [], []
    for n in sc.graph.nodes_geometry:
        if n.startswith(("pilot", "canopy", "gear", "wheel")): continue
        T, g = sc.graph[n]; q = sc.geometry[g].copy(); q.apply_transform(T); mat = str(getattr(q.visual.material, "name", "")); ms.append(q); own += [(n.split("_")[0], mat)] * len(q.faces)
    A = trimesh.util.concatenate(ms); k = np.arange(6000) + .5; ph = np.arccos(1 - 2 * k / 6000); th = np.pi * (1 + 5 ** .5) * k; d = np.c_[np.cos(th) * np.sin(ph), np.cos(ph), np.sin(th) * np.sin(ph)]; say = []
    for nm, e in (("captain", (x, y, z)), ("co-pilot", (-x, y, z)), ("between", (0, y + .1, z - .4))):
        loc, ray, tri = A.ray.intersects_location(np.tile(e, (len(d), 1)), d, multiple_hits=False)
        # bare: the outside's material, seen from behind, close by
        b = np.array([own[t_][0] == "body" and own[t_][1] == "playne" and A.face_normals[t_] @ d[r] > .02 for r, t_ in zip(ray, tri)])
        if b.sum(): p = loc[b]; say.append(f"{nm} {b.mean():.1%} e.g. {p[0].round(2).tolist()} {p[len(p)//2].round(2).tolist()} {p[-1].round(2).tolist()}")
    print(f"{i:15s}", "; ".join(say) or "none")
