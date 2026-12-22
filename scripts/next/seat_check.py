"""Does a posed pilot poke through anything in the cabin? (samples, not in the game)

    python3 scripts/next/seat_check.py <shapes c172.glb, unpainted> <pilot.glb> [painted c172.glb out.glb]

Every edge of the pilot's surface is tested against every surface of the playne. Each crossing is
listed by body part and playne part, with how deep it goes. Touching the seat, the pedals and
the control wheel is meant to happen; anything else is a fault (exit code 1). With the last two
names it also writes the playne with the pilot in it, for a look."""
import json, struct, sys
import numpy as np, trimesh

def load(f):
    b = open(f, "rb").read(); n = struct.unpack("<I", b[12:16])[0]; return json.loads(b[20:20 + n]), b[28 + n:]
def acc(J, B, i):
    a = J["accessors"][i]; v = J["bufferViews"][a["bufferView"]]; dt = {5126: "<f4", 5121: "u1", 5123: "<u2", 5125: "<u4"}[a["componentType"]]; k = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}[a["type"]]
    return np.frombuffer(B, dt, a["count"] * k, v.get("byteOffset", 0) + a.get("byteOffset", 0)).reshape(-1, k).astype(float)
def tr(nd):
    x, y, z, w = nd.get("rotation", [0, 0, 0, 1]); R = np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)], [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])
    M = np.eye(4); M[:3, :3] = R * np.array(nd.get("scale", [1, 1, 1])); M[:3, 3] = nd.get("translation", [0, 0, 0]); return M
def worlds(J):
    par = {c: i for i, nd in enumerate(J["nodes"]) for c in nd.get("children", [])}
    def w(i): return (w(par[i]) if i in par else np.eye(4)) @ tr(J["nodes"][i])
    return [w(i) for i in range(len(J["nodes"]))]

JP, BP = load(sys.argv[1]); WP = worlds(JP); V, F, tag = [], [], []; o = 0
for i, nd in enumerate(JP["nodes"]):
    if nd["name"] in ("pilot", "propDisc", "prop"): continue
    for pr in JP["meshes"][nd["mesh"]]["primitives"]:
        p = acc(JP, BP, pr["attributes"]["POSITION"]); t = acc(JP, BP, pr["indices"]).astype(int).reshape(-1, 3)
        V.append(p @ WP[i][:3, :3].T + WP[i][:3, 3]); F.append(t + o); o += len(p); m = JP["materials"][pr["material"]]["name"]; tag += [f"{nd['name']}/{m}"] * len(t)
V, F, tag = np.concatenate(V), np.concatenate(F), np.array(tag); cab = trimesh.Trimesh(V, F, process=False)
J, B = load(sys.argv[2]); W = worlds(J); sk = J["skins"][0]; ib = acc(J, B, sk["inverseBindMatrices"]).reshape(-1, 4, 4).transpose(0, 2, 1); M = np.array([W[n] for n in sk["joints"]]) @ ib; nm = np.array([J["nodes"][n]["name"] for n in sk["joints"]])
bad = {}; ok = {}; top = -9; allp = []
for pr in J["meshes"][0]["primitives"]:
    a = pr["attributes"]; p, jj, ww = acc(J, B, a["POSITION"]), acc(J, B, a["JOINTS_0"]).astype(int), acc(J, B, a["WEIGHTS_0"]); t = acc(J, B, pr["indices"]).astype(int).reshape(-1, 3)
    q = np.einsum("nk,nkij,nj->ni", ww, M[jj], np.c_[p, np.ones(len(p))])[:, :3]; allp.append(q); top = max(top, q[:, 1].max())
    e = np.unique(np.sort(np.concatenate([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]]), 1), axis=0); d = q[e[:, 1]] - q[e[:, 0]]; L = np.linalg.norm(d, axis=1); k = L > 1e-7; e, d, L = e[k], d[k], L[k]
    loc, ri, ti = cab.ray.intersects_location(q[e[:, 0]], d / L[:, None], multiple_hits=False); s = np.linalg.norm(loc - q[e[ri, 0]], axis=1); h = s < L[ri]
    who = nm[jj[np.arange(len(jj)), ww.argmax(1)]]
    for l_, r_, t_ in zip(loc[h], ri[h], ti[h]):
        part, what = who[e[r_, 0]], tag[t_]
        fine = what == "body/seat" or (part.startswith("hand") and what in ("body/dark", "body/paint") and l_[2] > .74) or (part.startswith(("foot", "shin")) and what == "body/metal") or (what in ("body/metal", "body/dark") and part in ("hips", "thighL", "thighR") and l_[1] < 1.10)
        (ok if fine else bad).setdefault((part, what), []).append(l_)
def show(d):
    for k, l_ in sorted(d.items(), key=lambda x: -len(x[1])): l_ = np.array(l_); print("  ", *k, len(l_), "from", l_.min(0).round(2), "to", l_.max(0).round(2))
print("touching, as meant:"); show(ok); print("POKING THROUGH:" if bad else "nothing pokes through"); show(bad)
# how far the body sinks into the seat's back, measured straight back
seat = cab.submesh([np.nonzero(tag == "body/seat")[0]], append=True); A = np.concatenate(allp); hx = np.median(A[:, 0]); near = A[(np.abs(A[:, 0] - hx) < .16) & (A[:, 1] > .97)]
dr = np.array([0, .3, 1]) / np.linalg.norm([0, .3, 1]); loc, ri, ti = seat.ray.intersects_location(near, np.tile(dr, (len(near), 1)), multiple_hits=False); q = np.linalg.norm(loc - near[ri], axis=1); q = q[q < .09]
print(f"deepest into the seat's back: {100 * (q.max() if len(q) else 0):.1f} cm")
print(f"top of the head {top:.3f} m; the ceiling lining is at 1.805")
if len(sys.argv) > 4:
    A_, BA = load(sys.argv[3]); C, BC = load(sys.argv[2]); BA = bytearray(BA) + b"\0" * (-len(BA) % 4); off = len(BA); n = {k: len(A_.get(k, [])) for k in ("bufferViews", "accessors", "materials", "nodes", "meshes", "textures", "images")}
    for v in C["bufferViews"]: v["byteOffset"] = v.get("byteOffset", 0) + off
    for x in C["accessors"]: x["bufferView"] += n["bufferViews"]
    for x in C.get("images", []): x["bufferView"] += n["bufferViews"]
    for x in C.get("textures", []): x["source"] += n["images"]
    for m in C["materials"]:
        for x in (m, m.get("pbrMetallicRoughness", {})):
            for v in x.values():
                if isinstance(v, dict) and "index" in v: v["index"] += n["textures"]
    for me in C["meshes"]:
        for pr in me["primitives"]: pr["attributes"] = {k: v + n["accessors"] for k, v in pr["attributes"].items()}; pr["indices"] += n["accessors"]; pr["material"] += n["materials"]
    for nd in C["nodes"]:
        nd["name"] = "p_" + nd["name"]
        if "children" in nd: nd["children"] = [c + n["nodes"] for c in nd["children"]]
        if "mesh" in nd: nd["mesh"] += n["meshes"]; nd["skin"] = 0
    s = C["skins"][0]; s["joints"] = [x + n["nodes"] for x in s["joints"]]; s["inverseBindMatrices"] += n["accessors"]; s["skeleton"] += n["nodes"]
    for k in n: A_[k] = A_.get(k, []) + C.get(k, [])
    A_["skins"] = C["skins"]; A_["scenes"][0]["nodes"] += [x + n["nodes"] for x in C["scenes"][0]["nodes"]]
    BA += BC; A_["buffers"] = [{"byteLength": len(BA)}]; js = json.dumps(A_, separators=(",", ":")).encode(); js += b" " * (-len(js) % 4)
    open(sys.argv[4], "wb").write(struct.pack("<III", 0x46546C67, 2, 28 + len(js) + len(BA)) + struct.pack("<II", len(js), 0x4E4F534A) + js + struct.pack("<II", len(BA), 0x004E4942) + bytes(BA))
sys.exit(1 if bad else 0)
