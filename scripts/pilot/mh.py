"""Reads the MakeHuman base body (CC0 art: https://github.com/makehumancommunity/makehuman) and
shapes it with its targets. Lengths come out in metres, y up, facing +z, the figure's left at +x."""
import json, os
import numpy as np

class Body:
    def __init__(self, data):
        self.data = data
        v, vt, faces, groups, g = [], [], [], [], None
        for line in open(f"{data}/3dobjs/base.obj"):
            p = line.split()
            if not p: continue
            if p[0] == "v": v.append([float(x) for x in p[1:4]])
            elif p[0] == "vt": vt.append([float(x) for x in p[1:3]])
            elif p[0] == "g": g = p[1]
            elif p[0] == "f":
                q = [[int(a) - 1 for a in c.split("/")[:2]] for c in p[1:]]
                if len(q) == 3: q.append(q[0])
                faces.append(q); groups.append(g)
        self.v0 = np.array(v); self.v = self.v0.copy(); self.vt = np.array(vt)
        f = np.array(faces); self.fv, self.ft = f[:, :, 0], f[:, :, 1]
        self.group = np.array(groups)
        skel = json.load(open(f"{data}/rigs/default.mhskel"))
        self.bones, self.jointv = skel["bones"], skel["joints"]
        w = json.load(open(f"{data}/rigs/default_weights.mhw"))["weights"]
        self.bone_names = list(self.bones)
        self.w = np.zeros((len(v), len(self.bone_names)))
        for b, l in w.items():
            for i, x in l: self.w[int(i), self.bone_names.index(b)] = x

    def target(self, name, k=1.0):
        path = f"{self.data}/targets/{name}.target"
        for line in open(path):
            if line[0] == "#": continue
            p = line.split()
            if len(p) == 4: self.v[int(p[0])] += k * np.array([float(x) for x in p[1:]])

    def joint(self, bone, end="head"):
        """Where a bone starts (head) or ends (tail)."""
        return self.v[self.jointv[self.bones[bone][end]]].mean(0)

    def faces(self, *names):
        return np.nonzero(np.isin(self.group, names))[0]

def normals(v, tri):
    n = np.zeros_like(v)
    fn = np.cross(v[tri[:, 1]] - v[tri[:, 0]], v[tri[:, 2]] - v[tri[:, 0]])
    for k in range(3): np.add.at(n, tri[:, k], fn)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)

def quads_to_tris(q):
    t = np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]])
    return t[(t[:, 0] != t[:, 1]) & (t[:, 1] != t[:, 2]) & (t[:, 0] != t[:, 2])]
