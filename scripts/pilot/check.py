"""Does a posed pilot poke through anything in the playnes?
    node scripts/pilot/pose.mjs <folder> seats && python3 scripts/pilot/check.py <folder> [playne ids...]
Every edge of the pilot's surface is tested against every surface of the playne it sits in. A
crossing is listed with the part of the pilot, the playne's part and how far the pilot goes beyond it.
Sinking a few cm into the seat, hands on the controls and feet on the pedals are meant to happen."""
import json, os, struct, sys
import numpy as np, trimesh
D = sys.argv[1] if len(sys.argv) > 1 else ""; only = sys.argv[2:]
def load(f):
    b = open(f, "rb").read(); n = struct.unpack("<I", b[12:16])[0]; return json.loads(b[20:20 + n]), b[28 + n:]
def acc(J, B, i):
    a = J["accessors"][i]; v = J["bufferViews"][a["bufferView"]]; dt = {5126: "<f4", 5121: "u1", 5123: "<u2", 5125: "<u4", 5120: "i1"}[a["componentType"]]; k = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}[a["type"]]
    return np.frombuffer(B, dt, a["count"] * k, v.get("byteOffset", 0) + a.get("byteOffset", 0)).reshape(-1, k).astype(float)
def tr(nd):
    if "matrix" in nd: return np.array(nd["matrix"]).reshape(4, 4).T
    x, y, z, w = nd.get("rotation", [0, 0, 0, 1]); R = np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)], [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])
    M = np.eye(4); M[:3, :3] = R * np.array(nd.get("scale", [1, 1, 1])); M[:3, 3] = nd.get("translation", [0, 0, 0]); return M
def playne(id, opened=()):
    # (MODELS=<folder>: unpainted builds, whose named materials tell a seat from a wall)
    f = next(p for p in (os.environ.get("MODELS", "-") + f"/{id}.glb", f"public-next/models/{id}.glb", f"public/models/{id}.glb") if os.path.exists(p)); J, B = load(f); 
    for q in opened or ():   # the door open
        a = np.radians(q["deg"]) / 2; nd = next(x for x in J["nodes"] if x.get("name") == q["node"]); R = tr({"rotation": [np.sin(a) * (q["axis"] == k) for k in "xyz"] + [np.cos(a)], "translation": [q.get("slide", 0), 0, 0]}); nd["matrix"] = (tr(nd) @ R).T.reshape(-1).tolist()
    par = {c: i for i, nd in enumerate(J["nodes"]) for c in nd.get("children", [])}
    W = lambda i: (W(par[i]) if i in par else np.eye(4)) @ tr(J["nodes"][i]); V, F, T, o = [], [], [], 0
    for i, nd in enumerate(J["nodes"]):
        if nd.get("name") == "ladder" and not opened: continue   # (only there while the door is open)
        if "mesh" not in nd or nd.get("name") in ("pilot", "propDisc", "prop", "burner"): continue
        for pr in J["meshes"][nd["mesh"]]["primitives"]:
            p = acc(J, B, pr["attributes"]["POSITION"]); M = W(i); V.append(p @ M[:3, :3].T + M[:3, 3]); t = acc(J, B, pr["indices"]).astype(int).reshape(-1, 3) if "indices" in pr else np.arange(len(p)).reshape(-1, 3); F.append(t + o); o += len(p); T += [f"{nd.get('name')}/{J['materials'][pr['material']].get('name')}"] * len(t)
    return trimesh.Trimesh(np.concatenate(V), np.concatenate(F), process=False), np.array(T)
if __name__ == "__main__":
    LIST = [l for l in json.load(open(D + "/list.json")) if not only or l["id"] in only]; faults = 0; cache = {}
    for l in LIST:
        if l["id"] not in cache: cache = {l["id"]: playne(l["id"], l.get("open"))}
        cab, tag = cache[l["id"]]; q = np.fromfile(f"{D}/{l['file']}.v", "<f4").reshape(-1, 3).astype(float); t = np.fromfile(f"{D}/{l['file']}.i", "<u2").reshape(-1, 3); who = np.array(l["joints"])[np.fromfile(f"{D}/{l['file']}.w", "u1")]
        e = np.unique(np.sort(np.concatenate([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]]), 1), axis=0); d = q[e[:, 1]] - q[e[:, 0]]; L = np.linalg.norm(d, axis=1); k = L > 1e-7; e, d, L = e[k], d[k], L[k]
        loc, ri, ti = cab.ray.intersects_location(q[e[:, 0]], d / L[:, None], multiple_hits=False); h = np.linalg.norm(loc - q[e[ri, 0]], axis=1) < L[ri]; bad = {}
        for l_, r_, t_ in zip(loc[h], ri[h], ti[h]): bad.setdefault((who[e[r_, 0]], tag[t_]), []).append(l_)
        rows = []
        for (part, what), pts in sorted(bad.items(), key=lambda x: -len(x[1])):
            pts = np.array(pts); w = what.lower(); up = part in ("head", "neck"); arm = part.startswith(("fore", "arm", "hand")); leg = part.startswith(("leg", "shin", "foot")) or part == "hips"
            ok = ("seat" in w or "leather" in w or "fabric" in w or "cloth" in w or "belt" in w) and not up or part.startswith("hand") and not any(s in w for s in ("wall", "glass", "skin", "headliner")) and l["kind"] == "pilot" or part.startswith("foot") and l["kind"] != "pax" and "metal" in w
            if (leg or part in ("torso", "chest", "hips")) and pts[:, 1].max() < l["hip"][1] - .02 and np.hypot(*(pts[:, [0, 2]] - np.array(l["hip"])[[0, 2]]).T).max() < .43: ok = True   # sat on the cushion and its belts
            if not ok: rows.append(f"{part}>{what} x{len(pts)} {pts.min(0).round(2).tolist()}..{pts.max(0).round(2).tolist()}")
        if rows: faults += 1; print(f"{l['id']} seat {l['seat']} {l['kind']} ({l['who']}, fit {l['fit']:.2f}, top {q[:, 1].max():.2f}): " + "; ".join(rows[:5]))
    print(f"{len(LIST)} pilots checked, {faults} with something to look at")
