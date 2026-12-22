"""Puts a painted playne together (Test3): the unpainted shapes from build-models.mjs, the pictures,
and only the materials in use. Shading directions, places on the picture and colours are stored in
fewer bytes (the files come out about half the size)."""
import json, struct
import numpy as np
from glb import Glb
SIZE = {5126: 4, 5121: 1, 5123: 2, 5125: 4, 5120: 1, 5122: 2}
def read(f):
    b = open(f, "rb").read(); n = struct.unpack("<I", b[12:16])[0]; return json.loads(b[20:20 + n]), b[28 + n:]
def acc(J, B, i):
    a = J["accessors"][i]; v = J["bufferViews"][a["bufferView"]]; k = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}[a["type"]]
    return np.frombuffer(B, {5126: "<f4", 5121: "u1", 5123: "<u2", 5125: "<u4"}[a["componentType"]], a["count"] * k, v.get("byteOffset", 0) + a.get("byteOffset", 0)).reshape(-1, k)
def pack(src, dst, materials):
    """materials(g, names) -> {name in the source: glTF material dict}; g is the new file, for its pictures."""
    J, B = read(src); g = Glb(); mats = materials(g); ids = {}
    def view(a, target):
        g.view(a.tobytes(), target); return len(g.j["bufferViews"]) - 1
    def put(a, ct, typ, norm=False, target=34962, stride=None, mm=False):
        d = {"bufferView": view(a, target), "componentType": ct, "count": len(a), "type": typ}
        if stride: g.j["bufferViews"][-1]["byteStride"] = stride
        if norm: d["normalized"] = True
        if mm: d["min"], d["max"] = a.min(0).tolist(), a.max(0).tolist()
        g.j["accessors"].append(d); return len(g.j["accessors"]) - 1
    tris = draws = 0
    for nd in J["nodes"]:
        k = {q: nd[q] for q in ("name", "translation", "rotation", "children") if q in nd}
        if "mesh" in nd and nd["name"] != "pilot":
            ps = []
            for pr in J["meshes"][nd["mesh"]]["primitives"]:
                a = pr["attributes"]; name = J["materials"][pr["material"]]["name"]
                if name not in mats: raise SystemExit(f"{dst}: no material for {name} in {nd['name']}")
                if name not in ids: ids[name] = g.material(name=name, **mats[name])
                p, n, c, t = acc(J, B, a["POSITION"]), acc(J, B, a["NORMAL"]).astype(float), acc(J, B, a["COLOR_0"]), acc(J, B, pr["indices"]).astype(np.uint32)
                n = n / (np.linalg.norm(n, axis=1, keepdims=True) + 1e-9); n8 = np.c_[np.round(n * 127), np.zeros(len(n))].astype("i1")
                q = {"POSITION": put(p.astype("<f4"), 5126, "VEC3", mm=True), "NORMAL": put(n8, 5120, "VEC3", True, stride=4), "COLOR_0": put(c.astype("u1"), 5121, "VEC4", True)}
                if "TEXCOORD_0" in a and "baseColorTexture" in mats[name]["pbrMetallicRoughness"]: q["TEXCOORD_0"] = put(np.round(np.clip(acc(J, B, a["TEXCOORD_0"]), 0, 1) * 65535).astype("<u2"), 5123, "VEC2", True)
                big = len(p) > 65535; ps.append({"attributes": q, "indices": put(t.reshape(-1).astype("<u4" if big else "<u2"), 5125 if big else 5123, "SCALAR", target=34963), "material": ids[name]}); tris += len(t) // 3; draws += 1
            g.j["meshes"].append({"name": nd["name"], "primitives": ps}); k["mesh"] = len(g.j["meshes"]) - 1
        g.node(**k)
    g.j["scenes"] = J["scenes"]; g.j["extensionsUsed"] = ["KHR_mesh_quantization"]; g.j["extensionsRequired"] = ["KHR_mesh_quantization"]
    if any("KHR_materials_unlit" in m.get("extensions", {}) for m in g.j["materials"]): g.j["extensionsUsed"].append("KHR_materials_unlit")
    n = g.save(dst); return n, tris, draws
