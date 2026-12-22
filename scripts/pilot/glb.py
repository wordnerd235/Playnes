"""A small glTF writer: skinned, textured, morphing meshes."""
import json, struct
import numpy as np

class Glb:
    def __init__(self):
        self.bin = bytearray(); self.j = {"asset": {"version": "2.0", "generator": "playnes scripts/next"}, "scene": 0, "scenes": [{"nodes": []}], "nodes": [], "meshes": [], "accessors": [], "bufferViews": [], "materials": [], "buffers": []}
    def view(self, data, target=None):
        while len(self.bin) % 4: self.bin.append(0)
        o = len(self.bin); self.bin += data
        v = {"buffer": 0, "byteOffset": o, "byteLength": len(data)}
        if target: v["target"] = target
        self.j["bufferViews"].append(v); return len(self.j["bufferViews"]) - 1
    def acc(self, a, typ, target=34962, norm=False, minmax=False):
        ct = {"float32": 5126, "uint16": 5123, "uint32": 5125, "uint8": 5121}[a.dtype.name]
        d = {"bufferView": self.view(a.tobytes(), target), "componentType": ct, "count": len(a), "type": typ}
        if norm: d["normalized"] = True
        if minmax: d["min"], d["max"] = a.min(0).tolist(), a.max(0).tolist()
        self.j["accessors"].append(d); return len(self.j["accessors"]) - 1
    def node(self, **k): self.j["nodes"].append(k); return len(self.j["nodes"]) - 1
    def material(self, **k): self.j["materials"].append(k); return len(self.j["materials"]) - 1
    def image(self, data, mime):
        self.j.setdefault("images", []).append({"bufferView": self.view(data), "mimeType": mime})
        self.j.setdefault("samplers", [{"magFilter": 9729, "minFilter": 9987, "wrapS": 10497, "wrapT": 10497}])
        self.j.setdefault("textures", []).append({"source": len(self.j["images"]) - 1, "sampler": 0}); return len(self.j["textures"]) - 1
    def prim(self, pos, nor, tri, mat, uv=None, col=None, joints=None, weights=None, morphs=None):
        a = {"POSITION": self.acc(pos.astype("float32"), "VEC3", minmax=True), "NORMAL": self.acc(nor.astype("float32"), "VEC3")}
        if uv is not None: a["TEXCOORD_0"] = self.acc(uv.astype("float32"), "VEC2")
        if col is not None: a["COLOR_0"] = self.acc((np.clip(np.c_[col, np.ones(len(col))] if col.shape[1] == 3 else col, 0, 1) * 255).round().astype("uint8"), "VEC4", norm=True)
        if joints is not None:
            a["JOINTS_0"] = self.acc(joints.astype("uint8"), "VEC4"); a["WEIGHTS_0"] = self.acc(weights.astype("float32"), "VEC4")
        idx = tri.reshape(-1).astype("uint16" if len(pos) < 65536 else "uint32")
        p = {"attributes": a, "indices": self.acc(idx, "SCALAR", 34963), "material": mat}
        if morphs: p["targets"] = [{"POSITION": self.acc(m.astype("float32"), "VEC3", minmax=True)} for m in morphs]
        return p
    def save(self, path):
        while len(self.bin) % 4: self.bin.append(0)
        self.j["buffers"] = [{"byteLength": len(self.bin)}]
        js = json.dumps(self.j, separators=(",", ":")).encode(); js += b" " * (-len(js) % 4)
        with open(path, "wb") as f:
            f.write(struct.pack("<III", 0x46546C67, 2, 28 + len(js) + len(self.bin)))
            f.write(struct.pack("<II", len(js), 0x4E4F534A) + js + struct.pack("<II", len(self.bin), 0x004E4942) + bytes(self.bin))
        return 28 + len(js) + len(self.bin)
