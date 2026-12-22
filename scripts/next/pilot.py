"""The new pilot (sample, NOT in the game): one smooth body with a painted face and a uniform cut
to it. Run:  python3 scripts/next/pilot.py <MakeHuman data folder> <out.glb> [cap|nocap]
The body, its face shapes and its joints come from MakeHuman's CC0 art; everything worn, the
painting and the baked shadows are made here."""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import io, json
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter
from mh import Body, normals, quads_to_tris
from glb import Glb

DATA, OUT = sys.argv[1], sys.argv[2]
CAP = "nocap" not in sys.argv[3:]
SIZE = 2048 if "big" in sys.argv[3:] else 1024
rng = np.random.default_rng(7)
sm = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
srgb = lambda h: np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)]) / 255

# The look.
SKIN, HAIR, IRIS = srgb("#d9a27e"), srgb("#4a2f20"), srgb("#5b7a4a")
JACKET, TROUSER, SHIRT, TIE, GOLD = srgb("#1d2a44"), srgb("#1b2740"), srgb("#f1f2f4"), srgb("#14181f"), srgb("#d8ac48")

# ------------------------------------------------------------------ the body
b = Body(DATA)
for g in ("male", "female"):
    k = 0.72 if g == "male" else 0.28
    for r in ("caucasian", "asian", "african"): b.target(f"macrodetails/{r}-{g}-young", k / 3)
    b.target(f"macrodetails/universal-{g}-young-averagemuscle-averageweight", k)
for s in ("l-eye", "r-eye"):
    b.target(f"eyes/{s}-scale-incr", 0.8); b.target(f"eyes/{s}-height2-incr", 0.3)
for n, k in (("head/head-round", .4), ("head/head-age-decr", .5), ("nose/nose-scale-vert-decr", .35), ("nose/nose-scale-horiz-decr", .25),
             ("mouth/mouth-angles-up", .8), ("mouth/mouth-scale-horiz-incr", .3), ("mouth/mouth-dimples-in", .4), ("head/head-fat-incr", .1)): b.target(n, k)
b.v *= 0.1
floor = b.v[b.fv[b.faces("body")]].reshape(-1, 3)[:, 1].min()
b.v[:, 1] -= floor
v = b.v
top_bone = np.array(b.bone_names)[np.argmax(b.w, 1)]
J = {n: b.joint(*a) for n, a in dict(
    hips=("spine05",), spine=("spine04",), chest=("spine02",), neck=("neck01",), head=("head",), headTop=("head", "tail"),
    upperArmL=("upperarm01.L",), foreArmL=("lowerarm01.L",), handL=("wrist.L",), upperArmR=("upperarm01.R",), foreArmR=("lowerarm01.R",), handR=("wrist.R",),
    shoulderL=("clavicle.L",), shoulderR=("clavicle.R",),
    thighL=("upperleg01.L",), shinL=("lowerleg01.L",), footL=("foot.L",), thighR=("upperleg01.R",), shinR=("lowerleg01.R",), footR=("foot.R",)).items()}

# A slightly storybook head: a touch bigger, about its joint.
HEADK = 1.07
wh = sm(J["neck"][1] + 0.02, J["head"][1] + 0.03, v[:, 1]) * (np.abs(v[:, 0]) < 0.13)
v += (J["head"] + (v - J["head"]) * HEADK - v) * wh[:, None]

CURL = 42
# The joints the game would move (it has 11 rigid ones today).
RIG = [("hips", None), ("spine", "hips"), ("chest", "spine"), ("neck", "chest"), ("head", "neck"),
       ("shoulderL", "chest"), ("upperArmL", "shoulderL"), ("foreArmL", "upperArmL"), ("handL", "foreArmL"),
       ("shoulderR", "chest"), ("upperArmR", "shoulderR"), ("foreArmR", "upperArmR"), ("handR", "foreArmR"),
       ("thighL", "hips"), ("shinL", "thighL"), ("footL", "shinL"), ("thighR", "hips"), ("shinR", "thighR"), ("footR", "shinR")]
RN = [r[0] for r in RIG]
def rig_of(bone):
    s = {"L": "L", "R": "R"}.get(bone[-1], "") if "." in bone else ""
    n = bone.split(".")[0]
    if n.startswith(("spine05", "root", "pelvis")): return "hips"
    if n.startswith(("spine04", "spine03")): return "spine"
    if n.startswith(("spine", "breast")): return "chest"
    if n.startswith("neck"): return "neck"
    if n.startswith(("clavicle", "shoulder")): return "shoulder" + s
    if n.startswith("upperarm"): return "upperArm" + s
    if n.startswith("lowerarm"): return "foreArm" + s
    if n.startswith(("wrist", "finger", "metacarpal")): return "hand" + s
    if n.startswith("upperleg"): return "thigh" + s
    if n.startswith("lowerleg"): return "shin" + s
    if n.startswith(("foot", "toe")): return "foot" + s
    return "head"
# Fingers at rest: gently curled, as hands hang and as they hold a control wheel. (Built in:
# the game moves whole hands only.)
_shape = v.copy()
for s_ in "LR":
    for f_ in range(1, 6):
        bones = [f"finger{f_}-{k}.{s_}" for k in (1, 2, 3)]; T_ = np.eye(4)
        for k, bn in enumerate(bones):
            o_, e_ = b.joint(bn), b.joint(bn, "tail"); d_ = e_ - o_; d_ /= np.linalg.norm(d_)
            ax = np.cross(d_, [0, -1.0, 0] if f_ > 1 else [0, -.6, -.6]); ax /= np.linalg.norm(ax); a_ = np.radians(CURL * ((.95, 1.0, .7)[k] if f_ > 1 else (.25, .35, .4)[k]))
            K = np.array([[0, -ax[2], ax[1]], [ax[2], 0, -ax[0]], [-ax[1], ax[0], 0]]); R_ = np.eye(3) + np.sin(a_) * K + (1 - np.cos(a_)) * K @ K
            L_ = np.eye(4); L_[:3, :3] = R_; L_[:3, 3] = o_ - R_ @ o_; T_ = T_ @ L_
            i_ = b.bone_names.index(bn); _shape += b.w[:, i_:i_ + 1] * (v @ T_[:3, :3].T + T_[:3, 3] - v)
v[:] = _shape
W = np.zeros((len(v), len(RN)))
for i, n in enumerate(b.bone_names): W[:, RN.index(rig_of(n))] += b.w[:, i]
W /= np.maximum(W.sum(1, keepdims=True), 1e-9)

# ------------------------------------------------------------------ parts
parts = []  # dicts: v, tri, uv (atlas 0..1 per vertex, y down), w, zone
def add(zone, pv, tri, uv, w, **k):
    parts.append(dict(zone=zone, v=np.asarray(pv, float), tri=np.asarray(tri, int), uv=np.asarray(uv, float), w=np.asarray(w, float), **k))

def split(faces_v, faces_uv):
    """Quads with a place in space (index) and a place in the picture per corner -> one vertex per pair."""
    key = np.stack([faces_v.reshape(-1), *np.round(faces_uv.reshape(-1, 2) * 1e6).astype(int).T], 1)
    u, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
    return u[:, 0], faces_uv.reshape(-1, 2)[first], inv.reshape(-1, 4)

# Where each piece sits in the picture: x, y, width, height.
CH = dict(head=(.005, .005, .59, .50), torso=(.005, .515, .59, .30), armL=(.605, .515, .19, .30), armR=(.803, .515, .19, .30), legL=(.005, .825, .28, .17), legR=(.295, .825, .28, .17),
          hands=(.585, .825, .41, .17), hair=(.605, .005, .39, .20), cap=(.605, .215, .39, .125), collar=(.605, .35, .39, .06), front=(.605, .42, .19, .085), eye=(.803, .42, .08, .08), shoe=(.89, .42, .105, .085))
def place(ch, u, w):
    x, y, a, c = CH[ch]; return np.stack([x + np.clip(u, 0, 1) * a, y + np.clip(w, 0, 1) * c], -1)

body = b.faces("body")
bone = top_bone[b.fv]                              # per corner
cen = v[b.fv].mean(1)
is_ = lambda pre: np.array([[x.startswith(pre) for x in r] for r in bone[body]]).mean(1) > 0.5
uvq = b.vt[b.ft[body]]
uvc = uvq.mean(1)
# The separate pieces of MakeHuman's own picture layout, told apart by where they sit in it.
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
ft = b.ft[body]
e = np.concatenate([ft[:, [k, (k + 1) % 4]] for k in range(4)])
lab = connected_components(coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), shape=(len(b.vt),) * 2), False)[1][ft[:, 0]]
def piece(u, w): return lab == lab[np.argmin(np.linalg.norm(uvc - [u, w], axis=1))]
mouth_inside = piece(0.84, 0.07)
face_chart = piece(0.75, 0.48) | piece(0.04, 0.59) | piece(0.12, 0.59)
hand_chart = piece(0.45, 0.08) | piece(0.68, 0.08)
foot_chart = piece(0.11, 0.08) | piece(0.28, 0.08)
c = cen[body]
# Neck: down to a little below the collar.
torso_chart = piece(0.38, 0.6)
NECK_Y = J["neck"][1]
neck = torso_chart & (np.abs(c[:, 0]) < 0.085) & (c[:, 1] > NECK_Y - 0.035) & is_(("neck", "head", "spine", "clavicle", "shoulder", "jaw", "special"))

FIRST_VT = np.zeros(len(v), int); FIRST_VT[b.fv[body].reshape(-1)] = b.ft[body].reshape(-1)
FIRST_VT[b.fv[body[face_chart]].reshape(-1)] = b.ft[body[face_chart]].reshape(-1)
# Head and neck: wrapped round, wider at the front of the face.
hz = 0.5 * (v[b.fv[body[face_chart]]][..., 2].min() + v[b.fv[body[face_chart]]][..., 2].max()) - 0.015
hy0, hy1 = NECK_Y - 0.06, v[b.fv[body[face_chart]]][..., 1].max() + 0.002
def head_uv(p):
    th = np.arctan2(p[..., 0], p[..., 2] - hz) / np.pi
    return th, (hy1 - p[..., 1]) / (hy1 - hy0)
HU = lambda th: 0.5 + 0.485 * (1.42 * th - 0.42 * th ** 3)
hf = body[(face_chart | neck) & ~mouth_inside]
th, hv = head_uv(v[b.fv[hf]])
th = np.where(th - th[:, :1] > 1, th - 2, np.where(th - th[:, :1] < -1, th + 2, th))
i, uv, q = split(b.fv[hf], np.stack([np.where(np.abs(th) <= 1, HU(th), 0.5 + np.sign(th) * (0.485 + 0.097 * (np.abs(th) - 1))), hv], -1))
add("skin", v[i], quads_to_tris(q), place("head", uv[:, 0], uv[:, 1]), W[i], src=i, mh=np.array([b.vt[t] for t in FIRST_VT[i]]))

mf = body[mouth_inside]; mi, _, mq = split(b.fv[mf], b.vt[b.ft[mf]])
add("mouth", v[mi], quads_to_tris(mq), place("front", np.full(len(mi), .991), np.full(len(mi), .26)), W[mi])
# Hands, from a little above the wrist.
hh = body[hand_chart]
for s in (1, -1):
    f = hh[np.sign(cen[hh][:, 0]) == s]
    uvh = b.vt[b.ft[f]]; lo, hi = np.array([0.365, 0.005]), np.array([0.77, 0.2])
    i, uv, q = split(b.fv[f], (uvh - lo) / (hi - lo))
    add("skin", v[i], quads_to_tris(q), place("hands", uv[:, 0], 1 - uv[:, 1]), W[i], src=i)

# --- the uniform: the body's own surface, moved out and smoothed
def region(mask):
    f = body[mask]; i, uv, q = split(b.fv[f], b.vt[b.ft[f]]); return i, uv, q
def relax(p, idx, q, steps, k=0.5, pin=None):
    """Smooths a piece of the body (corners that share a body point move together)."""
    u, inv = np.unique(idx, return_inverse=True)
    P = np.zeros((len(u), 3)); P[inv] = p
    e = np.unique(np.sort(np.concatenate([inv[q][:, [a, (a + 1) % 4]] for a in range(4)]), 1), axis=0)
    e = e[e[:, 0] != e[:, 1]]
    n = np.bincount(e.reshape(-1), minlength=len(u)).astype(float)
    cnt = np.bincount(np.sort(inv[q][:, [[0, 1], [1, 2], [2, 3], [3, 0]]].reshape(-1, 2), 1) @ np.array([len(u), 1]))
    edge = np.nonzero(cnt == 1)[0]; rim = np.unique(np.concatenate([edge // len(u), edge % len(u)]))
    er = np.stack([edge // len(u), edge % len(u)], 1)
    nr = np.bincount(er.reshape(-1), minlength=len(u)).astype(float)
    for _ in range(steps):
        a = np.zeros_like(P); np.add.at(a, e[:, 0], P[e[:, 1]]); np.add.at(a, e[:, 1], P[e[:, 0]])
        t = a / n[:, None]
        r = np.zeros_like(P); np.add.at(r, er[:, 0], P[er[:, 1]]); np.add.at(r, er[:, 1], P[er[:, 0]])
        t[rim] = r[rim] / nr[rim, None]
        P += (t - P) * k
    return P[inv]
def outward(p, idx, q):
    u, inv = np.unique(idx, return_inverse=True); P = np.zeros((len(u), 3)); P[inv] = p
    return normals(P, quads_to_tris(inv[q]))[inv]

crotch = cen[body][torso_chart & (np.abs(c[:, 0]) < 0.01)][:, 1].min()
HEM = crotch + 0.045
arm = is_(("upperarm", "lowerarm")) & torso_chart
legs = is_(("upperleg", "lowerleg")) & torso_chart
jk = torso_chart & ~(neck & (c[:, 1] > NECK_Y + 0.0)) & (c[:, 1] > HEM) & ~(is_("neck") & (c[:, 1] > NECK_Y + 0.012))
i, uv, q = region(jk)
p = v[i].copy()
wa = W[i][:, [RN.index(n) for n in ("upperArmL", "foreArmL", "handL", "upperArmR", "foreArmR", "handR")]].sum(1)
p = relax(p, i, q, 14)
# Cloth hangs across the chest instead of following it: the front is replaced by a much smoother
# surface through the same points (each point: the best flat fit to everything within a few cm).
qa = np.linalg.norm(np.cross(p[q[:, 2]] - p[q[:, 0]], p[q[:, 3]] - p[q[:, 1]]), axis=1)
area = np.zeros(len(p)); np.add.at(area, q.reshape(-1), np.repeat(qa, 4)); np_u, np_inv = np.unique(i, return_inverse=True)
fr = (p[:, 2] > 0.0) & (wa < 0.5)
X = np.c_[np.ones(fr.sum()), p[fr][:, :2]]; Z = p[fr][:, 2]
for m in np.nonzero(fr)[0]:
    x0, y0 = p[m, :2]
    k = np.exp(-((X[:, 1] - x0) ** 2 + (X[:, 2] - y0) ** 2) / (2 * 0.042 ** 2)) * area[fr]
    A = X - [0, x0, y0]; M = (A * k[:, None]).T @ A
    z = np.linalg.solve(M + np.eye(3) * 1e-9, (A * k[:, None]).T @ Z)[0]
    f = sm(HEM, HEM + 0.12, y0) * (1 - sm(1.28, 1.38, y0)) * (1 - sm(0.115, 0.16, abs(x0)))
    p[m, 2] += (z + 0.006 - p[m, 2]) * f
p = relax(p, i, q, 4)
n = outward(p, i, q)
# Room in the cloth: more at the waist and hem (it hangs straight from the chest), a loose sleeve.
y = p[:, 1]
hang = (1 - sm(HEM, HEM + 0.30, y)) * 0.012 + np.exp(-((y - (J["spine"][1] + 0.03)) / 0.09) ** 2) * 0.012
room = (0.016 + hang) * (1 - wa) + 0.013 * wa
p = p + n * room[:, None]
p = relax(p, i, q, 5)
rn = np.hypot(p[:, 0], p[:, 2] - J["neck"][2]); k = 1 - sm(.056, .076, rn)
p[:, 1] = np.where(p[:, 1] > NECK_Y - .016, p[:, 1] + (NECK_Y - .016 - p[:, 1]) * k, p[:, 1])
jacket = dict(i=i, uv=uv, q=q, v=p)

tr = torso_chart & (legs | (is_(("pelvis", "root", "spine05", "spine04")))) & (c[:, 1] < HEM + 0.05) & (c[:, 1] > J["footL"][1] - 0.03)
i, uv, q = region(tr)
p = relax(v[i].copy(), i, q, 8); n = outward(p, i, q)
for s, side in ((1, "L"), (-1, "R")):
    # Straight legs: no narrower than a tube that hangs from the thigh.
    a0, a1, a2 = J["thigh" + side], J["shin" + side], J["foot" + side]
    m = np.sign(p[:, 0]) == s
    yy = p[m, 1]
    ax = np.stack([np.interp(yy, [a2[1], a1[1], a0[1]], [q_[k_] for q_ in (a2, a1, a0)]) for k_ in (0, 2)], 1)
    d = p[m][:, [0, 2]] - ax; r = np.linalg.norm(d, axis=1)
    want = np.interp(yy, [a2[1] - 0.03, a1[1], a0[1] - 0.12], [0.068, 0.072, 0.075])
    t = 1 - sm(a0[1] - 0.16, a0[1] - 0.08, yy)
    r2 = np.maximum(r + 0.012, want * (1 + 0.10 * (np.abs(d[:, 1]) / np.maximum(r, 1e-6)) ** 2))
    pp = p[m]; new = ax + d * (r2 / np.maximum(r, 1e-6))[:, None]
    pp[:, 0] += (new[:, 0] - pp[:, 0]) * t; pp[:, 2] += (new[:, 1] - pp[:, 2]) * t
    pp += n[m] * (0.010 * (1 - t))[:, None]
    p[m] = pp
p = relax(p, i, q, 4)
trousers = dict(i=i, uv=uv, q=q, v=p)

def wrap(P, q, ax0, ax1, ref, ch, bias=0.0):
    """A place in the picture for a sleeve, leg or trunk: round it, and along it from ax0 to ax1.
    `ref` = the side that gets the middle of the picture. Cut on the far side."""
    pts = [ax0, *ax1] if isinstance(ax1, list) else [ax0, ax1]
    seg = [np.linalg.norm(y_ - x) for x, y_ in zip(pts, pts[1:])]; L = sum(seg); c_ = P[q]
    dirs = [(y_ - x) / l_ for x, y_, l_ in zip(pts, pts[1:], seg)]
    best = np.full(c_.shape[:2], 9.0); along = np.zeros(c_.shape[:2]); C0 = np.zeros(c_.shape); Dd = np.zeros(c_.shape); s0 = 0
    for k, (x, d, l_) in enumerate(zip(pts, dirs, seg)):
        t = (c_ - x) @ d; tc = np.clip(t, 0 if k else -9, l_ if k < len(seg) - 1 else 9); near_ = np.linalg.norm(c_ - x - tc[..., None] * d, axis=-1)
        m = near_ < best; best[m] = near_[m]; along[m] = (s0 + tc[m]) / L; C0[m] = (x + tc[..., None] * d)[m]
        # the direction turns smoothly through the bend
        a_ = d if k == 0 else dirs[k - 1]; z_ = dirs[k + 1] if k < len(seg) - 1 else d
        f_ = np.clip(t / l_, 0, 1)[..., None]; dd_ = np.where(f_ < .5, (a_ + d) / 2 * (1 - 2 * f_) + d * 2 * f_, d * (2 - 2 * f_) + (d + z_) / 2 * (2 * f_ - 1)); Dd[m] = dd_[m]
        s0 += l_
    Dd /= np.linalg.norm(Dd, axis=-1, keepdims=True)
    rr_ = ref - Dd * (Dd @ ref)[..., None]; rr_ /= np.linalg.norm(rr_, axis=-1, keepdims=True); oo_ = np.cross(Dd, rr_)
    rel = c_ - C0; th = np.arctan2((rel * oo_).sum(-1), (rel * rr_).sum(-1)) / np.pi
    m = np.arctan2(np.sin(th * np.pi).sum(1), np.cos(th * np.pi).sum(1)) / np.pi
    th = m[:, None] + (th - m[:, None] + 1) % 2 - 1
    f = np.clip(th, -1.06, 1.06); f = np.where(np.abs(f) <= 1, (1 + bias) * f - bias * f ** 3, f)
    return np.stack([0.5 + 0.47 * f, along], -1)

def rolled(P, i, q, inward, depth):
    """Closes a cut edge (hem, cuff) with a lip that turns back inside, so cloth has thickness."""
    ed = {}
    for fi, f in enumerate(q):
        for a in range(4):
            x, y_ = f[a], f[(a + 1) % 4]
            if x != y_: ed.setdefault(tuple(sorted((x, y_))), []).append((x, y_, fi, a))
    N = normals(P, quads_to_tris(q)); lip = {}; nv = []; nf = []; own = []
    for l in ed.values():
        if len(l) != 1: continue
        x, y_, fi, a = l[0]
        for z in (x, y_):
            if z not in lip: lip[z] = len(P) + len(nv); nv.append(P[z] - N[z] * inward + depth(P[z]))
        nf.append([y_, x, lip[x], lip[y_]]); own.append((fi, a))
    add_i = np.zeros(len(nv), int)
    for z, k in lip.items(): add_i[k - len(P)] = i[z]
    return np.r_[P, nv], np.r_[i, add_i], np.r_[q, nf], own

def weld(d):
    u, inv = np.unique(d["i"], return_inverse=True); P = np.zeros((len(u), 3)); P[inv] = d["v"]
    return P, u, inv[d["q"]]
def cloth(d, zone, depth, charts):
    P, ii, q = weld(d); P, ii, q, own = rolled(P, ii, q, 0.010, depth)
    w = W[ii]; fc = P[q].mean(1); grp = charts["of"](w[q].mean(1), fc)
    for name, (a0, a1, ref, bias) in charts["list"].items():
        f = q[grp == name]
        if not len(f): continue
        uv_ = wrap(P, f, a0, a1, ref, name, bias)
        k, uvv, qq = split(f, uv_)
        add(zone, P[k], quads_to_tris(qq), place(name, uvv[:, 0], uvv[:, 1]), W[ii[k]], chart=name, weld=ii[k], lipped=k >= len(np.unique(d["i"])))
ai = lambda n: RN.index(n)
CUFF = {}
def jack_of(w, fc):
    g = np.full(len(w), "torso ", dtype="<U6")
    for s_ in "LR": g[w[:, [ai("upperArm" + s_), ai("foreArm" + s_), ai("hand" + s_)]].sum(1) > 0.55] = "arm" + s_
    return np.char.strip(g)
F, UP = np.array([0, 0, 1.0]), np.array([0, 1.0, 0])
top_y = jacket["v"][:, 1].max() + 0.012
arm_axis = {s_: (J["upperArm" + s_] + (J["upperArm" + s_] - J["foreArm" + s_]) * 0.22, [J["foreArm" + s_], J["hand" + s_] + (J["hand" + s_] - J["foreArm" + s_]) * 0.10]) for s_ in "LR"}
cloth(jacket, "jacket", lambda p_: np.array([0, 0.012, 0]) if p_[1] < HEM + 0.05 and abs(p_[0]) < 0.25 else np.zeros(3),
      dict(of=jack_of, list={"torso": (np.array([0, top_y, 0.0]), np.array([0, HEM - 0.015, 0.0]), F, 0.42), **{"arm" + s_: (*arm_axis[s_], np.array([0.6 if s_ == "L" else -0.6, 0.6, 0.5]), 0.0) for s_ in "LR"}}))
cloth(trousers, "trousers", lambda p_: np.array([0, 0.012, 0]),
      dict(of=lambda w, fc: np.where(fc[:, 0] > 0, "legL", "legR"), list={"leg" + s_: (np.array([k_ * .1, HEM + .06, 0.0]), np.array([J["foot" + s_][0], J["foot" + s_][1] - 0.035, 0.0]), F, 0.0) for s_, k_ in (("L", 1), ("R", -1))}))

# --- shoes: sections along the foot
def loft(rings, closed=True):
    n, m = len(rings), len(rings[0]); P = np.concatenate(rings)
    t = []
    for a in range(n - 1):
        for k in range(m if closed else m - 1):
            x, y_, z, w_ = a * m + k, a * m + (k + 1) % m, (a + 1) * m + (k + 1) % m, (a + 1) * m + k
            t += [[x, y_, z], [x, z, w_]]
    return P, np.array(t)
def rigid(n, name):
    w = np.zeros((n, len(RN))); w[:, RN.index(name)] = 1; return w
def grid_uv(n, m, ch, box=(0, 0, 1, 1)):
    a, k = np.meshgrid(np.arange(n) / (n - 1), np.arange(m) / m, indexing="ij")
    return place(ch, box[0] + k.reshape(-1) * box[2], box[1] + a.reshape(-1) * box[3])
fz = v[b.fv[body[is_(("foot", "toe")) & ~torso_chart]]].reshape(-1, 3)
for s, side in ((1, "L"), (-1, "R")):
    foot_ = fz[np.sign(fz[:, 0]) == s]; ank = J["foot" + side]
    heel, toe = foot_[:, 2].min() - 0.008, foot_[:, 2].max() + 0.014
    fx = lambda z: np.interp(z, [heel, ank[2], toe], [foot_[foot_[:, 2] < heel + 0.04][:, 0].mean(), ank[0] * 0.4 + 0.6 * foot_[:, 0].mean(), foot_[foot_[:, 2] > toe - 0.07][:, 0].mean()])
    rings = []
    L = toe - heel
    for t in (0.0, 0.03, 0.09, 0.18, 0.28, 0.40, 0.52, 0.64, 0.75, 0.85, 0.93, 0.98, 1.0):
        z = heel + L * t
        hw = np.interp(t, [0, .03, .09, .18, .30, .45, .62, .75, .85, .93, .98, 1], [.006, .021, .030, .034, .034, .036, .045, .047, .043, .033, .020, .006]) * 1.02
        ht = np.interp(t, [0, .03, .09, .18, .28, .40, .52, .64, .75, .85, .93, .98, 1], [.045, .080, .100, .105, .104, .088, .072, .060, .052, .046, .038, .028, .016])
        ring = []
        for k in range(20):
            a = 2 * np.pi * k / 20
            ca, sa = np.cos(a), np.sin(a)
            x = np.sign(ca) * abs(ca) ** 0.75 * hw * (1 if sa < 0.1 else 1 - 0.30 * sa * np.interp(t, [.2, .5], [0.9, 0.55]))
            yy = 0.012 + (ht - 0.012) * max(sa, 0) ** 0.9 if sa > 0 else 0.012 * (1 + max(sa * 2.2, -1))
            ring.append([fx(z) + x * s, yy, z])
        rings.append(ring)
    P, t = loft(rings); 
    if s < 0: t = t[:, ::-1]
    add("shoe", P, t[:, ::-1], grid_uv(13, 20, "shoe"), rigid(len(P), "foot" + side))

# --- things laid on the jacket: found by looking straight at its front
import trimesh
from trimesh.ray.ray_pyembree import RayMeshIntersector
def solid(zones):
    vs, ts, o = [], [], 0
    for d in parts:
        if d["zone"] in zones: vs.append(d["v"]); ts.append(d["tri"] + o); o += len(d["v"])
    return trimesh.Trimesh(np.concatenate(vs), np.concatenate(ts), process=False)
front_ray = RayMeshIntersector(solid(("jacket",)))
def onto(xy):
    """Where the jacket's front is, straight behind each (x, y)."""
    xy = np.asarray(xy, float).reshape(-1, 2); o = np.c_[xy, np.full(len(xy), 1.0)]
    loc, ri, _ = front_ray.intersects_location(o, np.tile([0, 0, -1.0], (len(o), 1)), multiple_hits=False)
    z = np.full(len(xy), np.nan); z[ri] = loc[:, 2]
    bad = np.isnan(z)
    if bad.any(): z[bad] = [z[~bad][np.argmin(np.linalg.norm(xy[~bad] - q_, axis=1))] for q_ in xy[bad]]
    return z
V_TOP, V_BOT, V_HW = NECK_Y - 0.012, 1.185, 0.058   # the opening: a V from the collar to the button
def v_half(y): return V_HW * np.clip((y - V_BOT) / (V_TOP - V_BOT), 0, 1) ** 0.85
z_front = onto  # before the opening is pushed in
_zc = {}
def panel(zone, xy, lift, back, chart_box, weights="chest", ch="front", thick=True):
    """A thin shaped piece lying on the front: xy is a grid [rows][cols][2]."""
    xy = np.asarray(xy, float); n, m = xy.shape[:2]
    z = z_front(xy.reshape(-1, 2)) + np.broadcast_to(np.asarray(lift, float), (n, m)).reshape(-1)
    P = np.c_[xy.reshape(-1, 2), z]; t = []
    for a in range(n - 1):
        for k in range(m - 1):
            A, B_, C_, D = a * m + k, a * m + k + 1, (a + 1) * m + k + 1, (a + 1) * m + k
            t += [[A, B_, C_], [A, C_, D]]
    t = np.array(t); nn = normals(P, t)
    if nn[:, 2].mean() < 0: t = t[:, ::-1]
    # a skirt down to the cloth, so it has an edge
    rim = [(0, k) for k in range(m)] + [(a, m - 1) for a in range(1, n)] + [(n - 1, k) for k in range(m - 2, -1, -1)] + [(a, 0) for a in range(n - 2, 0, -1)]
    ri = [a * m + k for a, k in rim]; o = len(P); Q = P[ri].copy(); Q2 = P[ri].copy(); Q2[:, 2] -= back
    sk = []
    for a in range(len(ri)):
        b_ = (a + 1) % len(ri); sk += [[o + a, o + len(ri) + a, o + b_], [o + b_, o + len(ri) + a, o + len(ri) + b_]]
    g_u, g_v = np.meshgrid(np.linspace(.04, .96, m), np.linspace(.04, .96, n)); uv = np.stack([g_u, g_v], -1).reshape(-1, 2)
    uv = np.r_[uv, uv[ri], uv[ri]]; x, y_, w_, h_ = chart_box
    PP = np.r_[P, Q, Q2]
    near = trimesh_near(PP)
    add(zone, PP, np.r_[t, sk], place(ch, x + uv[:, 0] * w_, y_ + uv[:, 1] * h_), near)
over_ray = RayMeshIntersector(solid(("jacket",)))
_kd = None
def trimesh_near(P):
    """Moves with the cloth right under it."""
    global _kd
    from scipy.spatial import cKDTree
    if _kd is None:
        j = [d for d in parts if d["zone"] == "jacket"]; _kd = (cKDTree(np.concatenate([d["v"] for d in j])), np.concatenate([d["w"] for d in j]))
    dd, ii_ = _kd[0].query(P, k=4); k = 1 / (dd + 1e-3); k /= k.sum(1, keepdims=True); return (_kd[1][ii_] * k[..., None]).sum(1)

# Lapels: along the V, wide at the chest, with the notch below the collar.
R_ = 15
for s in (1, -1):
    rows = []
    for t in np.linspace(0, 1, R_):
        yy = V_TOP - 0.028 + (V_BOT - 0.004 - V_TOP + 0.028) * t
        w_ = np.interp(t, [0, .10, .22, .30, .34, .55, .8, 1], [.030, .040, .050, .056, .057, .044, .022, .004])
        inner = v_half(yy) - 0.002
        rows.append([[s * (inner + w_ * k), yy + 0.022 * k * np.interp(t, [0, .3, 1], [0.2, 1, .1])] for k in np.linspace(0, 1, 5)])
    panel("lapel", rows, np.array([0.0075, .009, .0085, .007, .0045]), 0.006, (0.0 if s > 0 else 0.25, 0, 0.23, 1))
# The opening itself: shirt, set back under the jacket's edge.
shirt = [[[v_half(yy) * k * 1.12, yy] for k in np.linspace(-1, 1, 9)] for yy in np.linspace(V_TOP - 0.004, V_BOT + 0.004, 12)]
panel("shirt", shirt, 0.0035, 0.0, (0.5, 0, .23, 1))
# Tie: a knot and a blade.
def tie_w(y): return np.interp(y, [V_BOT - .01, V_TOP - .035, V_TOP - .032, V_TOP - .004], [.024, .0125, .0135, .019])
tie_w0 = tie_w
def tie_w(y): return np.minimum(tie_w0(y), v_half(y) + .0015)
tie = [[[tie_w(yy) * k, yy] for k in np.linspace(-1, 1, 7)] for yy in np.linspace(V_TOP - 0.002, V_BOT + 0.001, 16)]
bulge = np.array([[(0.0065 + (0.0085 if yy > V_TOP - .034 else 0)) + (1 - k * k) * (0.004 if yy > V_TOP - .034 else .002) for k in np.linspace(-1, 1, 7)] for yy in np.linspace(V_TOP - 0.002, V_BOT + 0.001, 16)])
panel("tie", tie, bulge, 0.006, (0.75, 0, .23, 1))
# Breast pocket flaps and side pocket flaps.
for s in (1, -1):
    for (cx, cy, hw, hh) in ((0.088, 1.215, .034, .010), (0.098, HEM + 0.125, .042, .013)):
        if s < 0 or cy < 1.1 or True:
            panel("flap", [[[s * (cx + hw * k), cy + 0.006 * k * 0 - hh * r * (1 + 0.25 * (1 - abs(k)))] for k in np.linspace(-1, 1, 7)] for r in (-1, 0, 1)], 0.0032, 0.004, (0.985, 0, .012, .05))

def dome(c0, nrm, r, h, zone, w, ch="front", box=(0.985, .1, .012, .05), n=10, rings=3, sx=1.0, upv=UP):
    nrm = nrm / np.linalg.norm(nrm); a = np.cross(upv, nrm); a /= np.linalg.norm(a); c2 = np.cross(nrm, a)
    P = [c0 + nrm * h]; t = []
    for k in range(1, rings + 1):
        f = k / rings
        for j in range(n):
            g_ = 2 * np.pi * j / n; P.append(c0 + (a * np.cos(g_) * sx + c2 * np.sin(g_)) * r * f + nrm * h * np.sqrt(max(0, 1 - f ** 2.6)))
    for j in range(n):
        t.append([0, 1 + j, 1 + (j + 1) % n])
        for k in range(rings - 1):
            A, B_ = 1 + k * n + j, 1 + k * n + (j + 1) % n; t += [[A, A + n, B_ + n], [A, B_ + n, B_]]
    P = np.array(P); x, y_, w_, h_ = box
    add(zone, P, t, place(ch, np.full(len(P), x + w_ / 2), np.full(len(P), y_ + h_ / 2)), w(P) if callable(w) else w)
for (bx, by) in ((0.0, V_BOT - 0.018), (0.0, V_BOT - 0.098), (0.0, V_BOT - 0.178), (0.088, 1.200), (-0.088, 1.200)):
    z = onto([[bx, by]])[0] + (0.004 if bx else 0); dome(np.array([bx, by, z]), F + UP * 0.05, .0075, .004, "gold", trimesh_near, n=12)
# Wings on the chest: a disc and two swept feathers.
wx, wy = 0.088, 1.262
dome(np.array([wx, wy, onto([[wx, wy]])[0]]), F, .0085, .005, "gold", trimesh_near, n=12)
for s in (1, -1):
    panel("gold", [[[wx + s * (0.006 + 0.030 * k), wy + 0.006 * (1 - k ** 1.5) - r * 0.007 * (1 - k * 0.75) + 0.002 * k] for k in np.linspace(0, 1, 6)] for r in (-1, 0, 1)], 0.003, .003, (0.985, .1, .012, .05))

# --- collars: bands round the neck
def neck_at(th, y):
    """How far the neck's oval reaches in direction th (0 = front)."""
    return 1 / np.sqrt((np.sin(th) / NRX) ** 2 + (np.cos(th) / NRZ) ** 2)
NECK_PTS = v[np.unique(b.fv[body[(torso_chart | face_chart) & (np.abs(c[:, 0]) < 0.10) & (c[:, 1] < NECK_Y + 0.09) & (c[:, 1] > NECK_Y - 0.05)]])]
_n = []
for y_ in np.arange(NECK_Y + .01, NECK_Y + .075, .008):
    m_ = NECK_PTS[np.abs(NECK_PTS[:, 1] - y_) < .009]
    if len(m_) > 8: _n.append((np.ptp(m_[:, 0]) / 2, y_, m_[:, 2].min(), m_[:, 2].max()))
if 'neck' in sys.argv: print(NECK_Y, np.array(_n))
NRX = min(_n)[0] + .003
# (the skin's front at collar height: a level cut, below the chin)
def _cut(y_, back):
    m_ = NECK_PTS[(np.abs(NECK_PTS[:, 1] - y_) < .008) & (np.abs(NECK_PTS[:, 0]) < .02)]; return m_[:, 2].min() if back else m_[:, 2].max()
_z0, _z1 = _cut(NECK_Y + .030, True), _cut(NECK_Y - .004, False); NZ, NRZ = (_z0 + _z1) / 2, (_z1 - _z0) / 2 + .003
def band(zone, prof, span, n, box, close=False, w="neck", drop=0.0, lay=0.004):
    """prof: (out from the neck, height) pairs; span: how far round (radians each side from the back)."""
    rows = []
    for th in np.linspace(-span, span, n):
        ph = np.pi + th
        fr_ = np.cos(ph) * 0.5 + 0.5; r0 = neck_at(ph, 0)
        k = abs(th) / span
        rows.append([[np.sin(ph) * (r0 + o_(k)), NECK_Y + h_(k) - drop * fr_, NZ + np.cos(ph) * (r0 + o_(k))] for o_, h_ in prof])
    P, t = loft(rows, closed=False)
    # What folds over lies on the shoulders, not in them.
    o_k = np.tile([o_(0) for o_, _ in prof], n).reshape(n, -1); f_ = sm(.012, .030, o_k); loc, ri, _ = over_ray.intersects_location(P + [0, .2, 0], np.tile([0, -1.0, 0], (len(P), 1)), multiple_hits=False)
    y_on = np.full(len(P), -9.0); y_on[ri] = loc[:, 1]; need = np.where(o_k > .02, (y_on + lay - P[:, 1]).reshape(n, -1), 0).max(1).clip(0, .05)
    need = gaussian_filter(np.maximum.reduce([np.roll(need, k_) if 0 else np.interp(np.arange(n) + k_, np.arange(n), need) for k_ in (-1, 0, 1)]), 1.6, mode="nearest")
    P[:, 1] += (f_ * need[:, None]).reshape(-1)
    nm = normals(P, t); 
    if nm.reshape(n, len(prof), 3)[:, -2:, 1].mean() < 0: t = t[:, ::-1]
    a, k_ = np.meshgrid(np.arange(n) / (n - 1), np.arange(len(prof)) / (len(prof) - 1), indexing="ij")
    ww = np.zeros((len(P), len(RN))); f = sm(NECK_Y - 0.02, NECK_Y + 0.05, P[:, 1]) * 0.55; ww[:, ai("neck")] = f; ww[:, ai("chest")] = 1 - f
    add(zone, P, t, place("collar", box[0] + a.reshape(-1) * box[2], box[1] + k_.reshape(-1) * box[3]), ww, hh=np.where(np.minimum(a, 1 - a).reshape(-1) < .5 / (n - 1), 1.0, k_.reshape(-1)))
K = lambda x: (lambda k: x)
band("shirt", [(K(.004), K(-.02)), (K(.003), K(.012)), (lambda k: .0035 + .001 * k, lambda k: .034 - .014 * k ** 2), (lambda k: .008 + .002 * k, lambda k: .036 - .014 * k ** 2), (lambda k: .013 + .008 * k ** 4, lambda k: .018 - .016 * k ** 2), (lambda k: .0165 + .010 * k ** 4, lambda k: -.004 - .022 * k ** 3)], np.pi - 0.13, 37, (0, 0, 1, .48), drop=0.030)
band("lapel", [(K(.014), K(-.025)), (K(.012), K(.0)), (K(.014), lambda k: .020 - .008 * k ** 2), (K(.021), lambda k: .021 - .009 * k ** 2), (K(.033), lambda k: .000 - .010 * k ** 2), (lambda k: .050 + .004 * k, lambda k: -.034 - .004 * k ** 2)], np.pi - 0.72, 29, (0, .52, 1, .48), drop=0.040)

# The jacket is open at the front and round the neck: take away what the shirt and collar cover.
for d in parts:
    if d["zone"] != "jacket" or d["chart"] != "torso": continue
    x_, y_, z_ = d["v"].T; under = ((z_ > 0) & (np.abs(x_) < np.maximum(v_half(y_) - .004, 0)) & (y_ > V_BOT + .02)) | ((np.hypot(x_ / (NRX + .016), (z_ - NZ) / (NRZ + .016)) < 1) & (y_ > NECK_Y - .05))
    d["tri"] = d["tri"][~under[d["tri"]].any(1)]
# --- eyes
EYES = []
for s, side in ((1, "l"), (-1, "r")):
    e_ = v[np.unique(b.fv[b.faces(f"helper-{side}-eye")])]; ctr = (e_.min(0) + e_.max(0)) / 2; r = np.ptp(e_, axis=0).max() / 2 * 0.985
    EYES.append((ctr, r)); P = [ctr + F * r]; t = []; uv = [[.5, .5]]; n_, rg = 20, 9
    for k in range(1, rg + 1):
        a = k / rg * 1.75
        for j in range(n_):
            g_ = 2 * np.pi * j / n_; dirv = np.array([np.sin(a) * np.cos(g_), np.sin(a) * np.sin(g_), np.cos(a)])
            P.append(ctr + dirv * r * (1 + 0.035 * np.exp(-(a / 0.35) ** 2))); uv.append([.5 + .5 * a / 1.75 * np.cos(g_), .5 - .5 * a / 1.75 * np.sin(g_)])
    for j in range(n_):
        t.append([0, 1 + j, 1 + (j + 1) % n_])
        for k in range(rg - 1): A, B_ = 1 + k * n_ + j, 1 + k * n_ + (j + 1) % n_; t += [[A, A + n_, B_ + n_], [A, B_ + n_, B_]]
    uv = np.array(uv); add("eye", P, t, place("eye", uv[:, 0], uv[:, 1]), rigid(len(P), "head"), local=uv)
    for k in (2,):  # (the upper lashes; the lower ones are painted, lightly)
        i_, uv_, q_ = split(b.fv[b.faces(f"helper-{side}-eyelashes-{k}")], b.vt[b.ft[b.faces(f"helper-{side}-eyelashes-{k}")]])
        ld = v[i_] - ctr; ll = np.linalg.norm(ld, axis=1, keepdims=True); lv = ctr + ld / ll * np.minimum(ll, r * 1.02 + (ll - r) * .45) if True else 0
        add("lash", lv + F * 0.0006, quads_to_tris(q_), place("front", np.full(len(i_), .991), np.full(len(i_), .2)), W[i_])
EY = EYES[0][0][1]; EX = EYES[0][0][0]; EZ = EYES[0][0][2]

# --- hair: the scalp moved out, in locks that run from the crown
CROWN = np.array([-0.012, hy1, hz - 0.045])
def hairline(deg):
    return EY + np.interp(deg, [0, 18, 32, 46, 56, 62, 70, 80, 98, 108, 122, 140, 180], [.071, .071, .073, .062, .036, .004, -.010, .012, .016, -.022, -.052, -.066, -.070])
def fray(p, k=1.0):
    a_ = np.arctan2(p[:, 0], p[:, 2] - hz); return k * (0.010 * (streak(a_, 0 * a_, 230, 11) - .5) + 0.007 * (streak(a_, 0 * a_, 610, 12) - .5))
def deg_of(p): return np.degrees(np.abs(np.arctan2(p[:, 0], p[:, 2] - hz)))
main_face = piece(0.75, 0.48)
hq = b.fv[body[main_face]]
keep = (v[hq].reshape(-1, 3)[:, 1].reshape(-1, 4) > hairline(deg_of(v[hq].reshape(-1, 3))).reshape(-1, 4) - 0.012).any(1) & (cen[body[main_face]][:, 1] > EY - 0.09)
u, inv = np.unique(hq[keep], return_inverse=True); tri_ = quads_to_tris(inv.reshape(-1, 4))
Pn = normals(v, quads_to_tris(b.fv[body]))[u]
from trimesh.remesh import subdivide_loop
P0, t0 = subdivide_loop(v[u], tri_, iterations=2); N0 = normals(P0, t0)
_streak = {}
def streak(x, r_, freq, seed):
    """Random streaks across x (round the crown), slowly changing along r."""
    if seed not in _streak: _streak[seed] = np.random.default_rng(seed).random((16, 4096))
    T_ = _streak[seed]; u_ = (x / (2 * np.pi) % 1) * freq; k = u_.astype(int); f = u_ - k; f = f * f * (3 - 2 * f); w_ = np.clip(r_ * 28, 0, 14.99); j = w_.astype(int); g_ = w_ - j
    at = lambda jj: T_[jj, k % freq] * (1 - f) + T_[jj, (k + 1) % freq] * f
    return at(j) * (1 - g_) + at(j + 1) * g_
def lock_noise(p):
    d = p - CROWN; ph = np.arctan2(d[:, 0], d[:, 2]); r = np.linalg.norm(d, axis=1)
    ph = ph + r * 1.8                                         # a gentle swirl
    return streak(ph, r, 26, 1), streak(ph, r * 1.4, 71, 2), ph, r
above = P0[:, 1] - hairline(deg_of(P0))
edge = sm(-0.004, 0.034, above)
big, mid, _, _ = lock_noise(P0)
top_ = sm(EY + 0.05, EY + 0.12, P0[:, 1])
if CAP: thick = 0.0035 + 0.0035 * big + 0.0020 * mid
else: thick = 0.0045 + 0.004 * big + 0.0025 * mid + top_ * (0.013 + 0.009 * big + 0.003 * mid + 0.013 * sm(-0.03, 0.08, P0[:, 2] - hz))
P1 = P0 + N0 * (thick * edge - 0.0015 * (1 - edge))[:, None] + UP * (0.004 * top_ * edge)[:, None]
kf = (above[t0] > -0.006).all(1)
if CAP: kf &= (P0[t0][:, :, 1] < EY + 0.085).any(1)
t1 = t0[kf]; uu, ii = np.unique(t1, return_inverse=True); t1 = ii.reshape(-1, 3); P1 = P1[uu]
th = np.arctan2(P1[:, 0] - CROWN[0], P1[:, 2] - CROWN[2]) / np.pi; tq = th[t1]; tq = np.where(tq - tq[:, :1] > 1, tq - 2, np.where(tq - tq[:, :1] < -1, tq + 2, tq))
kk = np.stack([np.repeat(np.arange(len(t1)), 3), t1.reshape(-1), np.round(tq.reshape(-1) * 1e5).astype(int)], 1)
un, fi_, iv = np.unique(kk[:, 1:], axis=0, return_index=True, return_inverse=True); iv = iv.reshape(-1)
rr = np.linalg.norm(P1 - CROWN, axis=1); hv_ = rr[un[:, 0]] / rr.max()
add("hair", P1[un[:, 0]], iv.reshape(-1, 3), place("hair", .5 + .46 * np.clip(tq.reshape(-1)[fi_], -1.05, 1.05), hv_), rigid(len(un), "head"))

# --- the captain's cap
if CAP:
    sel = v[np.unique(b.fv[body[main_face]])]; bandpts = sel[np.abs(sel[:, 1] - (EY + 0.070)) < 0.012]
    cz = (bandpts[:, 2].min() + bandpts[:, 2].max()) / 2; ra, rb = np.ptp(bandpts[:, 0]) / 2 + 0.009, np.ptp(bandpts[:, 2]) / 2 + 0.010
    tilt = np.radians(-7); cy = EY + 0.050
    def cap_pt(a, r, h, fwd=0.0):
        p_ = np.array([np.sin(a) * ra * r, h, np.cos(a) * rb * r + fwd]); ct, st = np.cos(tilt), np.sin(tilt)
        return np.array([p_[0], cy + p_[1] * ct - p_[2] * st, cz + p_[1] * st + p_[2] * ct])
    n_ = 40; ang = 2 * np.pi * np.arange(n_) / n_
    lift = lambda a: 0.5 + 0.5 * np.cos(a)
    prof = [(1.0, .000, 0), (1.004, .004, 0), (1.004, .034, 0), (1.0, .037, 0), (1.10, .050, .006), (1.24, .064, .016), (1.30, .071, .022), (1.27, .078, .026), (1.12, .083, .026), (.82, .086, .022), (.45, .087, .015), (.02, .087, .012)]
    rings = [[cap_pt(a, r, h + up_ * lift(a), 0.006 if r > 1.05 else 0) for a in ang] for r, h, up_ in prof]
    P, t = loft(rings); t = t[:, ::-1]
    if (normals(P, t) * (P - P.mean(0))).sum() < 0: t = t[:, ::-1]
    # (one more column so the picture doesn't run backwards at the join)
    rows = [r + [r[0]] for r in rings]; P, t = loft(rows, closed=False)
    if (normals(P, t) * (P - P.mean(0))).sum() < 0: t = t[:, ::-1]
    hh = np.array([0, .03, .30, .34, .46, .58, .66, .72, .80, .88, .95, 1])
    a, k_ = np.meshgrid(hh, np.linspace(0, 1, n_ + 1), indexing="ij")
    add("cap", P, t, place("cap", k_.reshape(-1) * 0.72, a.reshape(-1)), rigid(len(P), "head"), hh=a.reshape(-1))
    # visor: a curved brim over the brow
    rows = []
    for f in np.linspace(0, 1, 5):
        rows.append([cap_pt(a_, 1.0 + 0.0 * f, 0.004 - 0.020 * f * np.cos(a_ * 1.15) ** 2 - .012 * f * f, 0.058 * f ** 0.9 * np.cos(a_ / 1.16 * (np.pi / 2) / (np.pi / 2)) ** 0.8) for a_ in np.linspace(-1.12, 1.12, 21)])
    P, t = loft(rows, closed=False)
    if normals(P, t)[:, 1].mean() < 0: t = t[:, ::-1]
    under = P - UP * 0.0025; m_ = 21; o = len(P); edge_ = [4 * m_ + k for k in range(m_)]
    tt = np.r_[t, t[:, ::-1] + o, [[edge_[k], edge_[k] + o, edge_[k + 1]] for k in range(m_ - 1)], [[edge_[k + 1], edge_[k] + o, edge_[k + 1] + o] for k in range(m_ - 1)]]
    a, k_ = np.meshgrid(np.linspace(0, 1, 5), np.linspace(0, 1, m_), indexing="ij"); uv = place("cap", .74 + .25 * k_.reshape(-1), .45 * a.reshape(-1))
    add("visor", np.r_[P, under], tt, np.r_[uv, uv], rigid(2 * len(P), "head"))
    # badge: a gold oval between two sprays, and the cord above the visor
    fc_, fn_ = cap_pt(0, 1.012, .046), np.array([0, 0.25, 1.0])
    dome(fc_, fn_, .0125, .006, "gold", lambda P_: rigid(len(P_), "head"), n=14, sx=.85)
    for s in (1, -1): dome(cap_pt(s * .20, 1.02, .043), np.array([s * .22, .2, 1]), .0085, .0035, "gold", lambda P_: rigid(len(P_), "head"), n=12, sx=2.0)
    rows = [[cap_pt(a_, 1.012 + .010 * np.cos(g_), .0085 + .0032 * np.sin(g_)) for g_ in np.linspace(0, 2 * np.pi, 7)] for a_ in np.linspace(-1.12, 1.12, 21)]
    P, t = loft(rows, closed=False)
    add("gold", P, t, place("front", np.full(len(P), .991), np.full(len(P), .125)), rigid(len(P), "head"))

# ------------------------------------------------------------------ shadows baked from the shape itself
allv = np.concatenate([d["v"] for d in parts]); off = np.cumsum([0] + [len(d["v"]) for d in parts])
allt = np.concatenate([d["tri"] + o for d, o in zip(parts, off)])
def welded_normals(d):
    u, inv = np.unique(np.round(d["v"] * 1e5).astype(int), axis=0, return_inverse=True); inv = inv.reshape(-1)
    P = np.zeros((len(u), 3)); P[inv] = d["v"]; return normals(P, inv[d["tri"]])[inv]
for d in parts: d["n"] = welded_normals(d)
alln = np.concatenate([d["n"] for d in parts])
ray = RayMeshIntersector(trimesh.Trimesh(allv, allt, process=False))
RAYS = 96; h_ = (np.arange(RAYS) + .5) / RAYS; g_ = np.pi * (1 + 5 ** .5) * np.arange(RAYS)
D = np.stack([np.sqrt(h_) * np.cos(g_), np.sqrt(h_) * np.sin(g_), np.sqrt(1 - h_)], 1)
ta = np.cross(alln, np.where(np.abs(alln[:, 1:2]) < .9, [[0, 1.0, 0]], [[1.0, 0, 0]])); ta /= np.maximum(np.linalg.norm(ta, axis=1, keepdims=True), 1e-9); bi = np.cross(alln, ta)
occ = np.zeros(len(allv))
for r in range(RAYS):
    dd = ta * D[r, 0] + bi * D[r, 1] + alln * D[r, 2]
    loc, ri, _ = ray.intersects_location(allv + alln * 0.0015, dd, multiple_hits=False)
    dist = np.linalg.norm(loc - allv[ri], axis=1); np.add.at(occ, ri, np.clip(1 - dist / 0.22, 0, 1) ** 1.3)
ao = 1 - occ / RAYS
for d, o in zip(parts, off): d["ao"] = ao[o:o + len(d["v"])]

# ------------------------------------------------------------------ the picture
S = SIZE; top_t = np.full((S, S), -1e9, "f4"); pos_t = np.zeros((S, S, 3), "f4"); ao_t = np.ones((S, S), "f4"); zone_t = np.full((S, S), -1, int); ext = np.zeros((S, S, 2), "f4")
for pi, d in enumerate(parts):
    e_ = d.get("mh", d.get("local")); e_ = np.c_[d["hh"], d["hh"]] if e_ is None and "hh" in d else e_
    e_ = np.zeros((len(d["v"]), 2)) if e_ is None else e_
    uvp = d["uv"] * S - 0.5; order = d["tri"]
    # Where two layers share a spot (inside of an eye socket or hem), the outer one is painted.
    rank = np.hypot(d["v"][:, 0], d["v"][:, 2] - hz) if d["zone"] == "skin" else -d["lipped"].astype(float) if "lipped" in d else np.zeros(len(d["v"]))
    for t in order:
        a_, b_, c_ = uvp[t]; lo = np.maximum(np.floor(np.minimum(np.minimum(a_, b_), c_)).astype(int), 0); hi = np.minimum(np.ceil(np.maximum(np.maximum(a_, b_), c_)).astype(int), S - 1)
        den = (b_[0] - a_[0]) * (c_[1] - a_[1]) - (c_[0] - a_[0]) * (b_[1] - a_[1])
        xs, ys = np.meshgrid(np.arange(lo[0], hi[0] + 1), np.arange(lo[1], hi[1] + 1))
        if abs(den) < 1e-9: continue
        w1 = ((xs - a_[0]) * (c_[1] - a_[1]) - (c_[0] - a_[0]) * (ys - a_[1])) / den; w2 = ((b_[0] - a_[0]) * (ys - a_[1]) - (xs - a_[0]) * (b_[1] - a_[1])) / den
        eps = -0.35 / max(1, abs(den) ** .5); m = (w1 >= eps) & (w2 >= eps) & (w1 + w2 <= 1 - eps)
        if not m.any(): continue
        x_, y_, w1, w2 = xs[m], ys[m], w1[m][:, None], w2[m][:, None]; w0 = 1 - w1 - w2
        rk = rank[t].min() if "lipped" in d else (rank[t[0]] * w0 + rank[t[1]] * w1 + rank[t[2]] * w2)[:, 0]
        ok_ = rk >= top_t[y_, x_] - 1e-6
        if not np.any(ok_): continue
        if np.ndim(rk): x_, y_, w0, w1, w2, rk = x_[ok_], y_[ok_], w0[ok_], w1[ok_], w2[ok_], rk[ok_]
        elif not ok_.all(): x_, y_, w0, w1, w2 = x_[ok_], y_[ok_], w0[ok_], w1[ok_], w2[ok_]
        top_t[y_, x_] = rk
        pos_t[y_, x_] = d["v"][t[0]] * w0 + d["v"][t[1]] * w1 + d["v"][t[2]] * w2
        ao_t[y_, x_] = (d["ao"][t[0]] * w0 + d["ao"][t[1]] * w1 + d["ao"][t[2]] * w2)[:, 0]
        ext[y_, x_] = e_[t[0]] * w0 + e_[t[1]] * w1 + e_[t[2]] * w2; zone_t[y_, x_] = pi
# flat swatches (gold, lashes) get a solid patch
rgb = np.ones((S, S, 3), "f4") * .5; rough = np.full((S, S), .8, "f4"); metal = np.zeros((S, S), "f4")
def noise(scale, seed=1):
    n_ = np.random.default_rng(seed).normal(size=(S, S)); return gaussian_filter(n_.astype("f4"), scale, mode="wrap") * scale * 3.5
weave = noise(.6, 2); soft = noise(6 * S / 1024, 3); mix = lambda a_, b_, t: a_ + (b_ - a_) * np.clip(t, 0, 1)[..., None]
for pi, d in enumerate(parts):
    m = zone_t == pi
    if not m.any(): continue
    P = pos_t[m]; z = d["zone"]; A = ao_t[m]; col = None; ro = .85; me = 0.0
    if z == "skin":
        head = P[:, 1] > NECK_Y - .1
        col = np.tile(SKIN, (len(P), 1)); col = col * (1 + .018 * soft[m] + .008 * weave[m])[:, None]
        ro = np.full(len(P), .52)
        if d.get("mh") is not None:
            mh = ext[m]; ax = np.abs(P[:, 0])
            my = v[b.fv[body[face_chart]]].reshape(-1, 3); 
            blush = np.exp(-(((ax - .043) / .020) ** 2 + ((P[:, 1] - (EY - .034)) / .017) ** 2)) * (P[:, 2] > hz)
            nose = np.exp(-((ax / .012) ** 2 + ((P[:, 1] - (EY - .040)) / .012) ** 2)) * (P[:, 2] > EZ)
            col = mix(col, np.array([.86, .47, .40]), .30 * blush + .16 * nose)
            ear = (mh[:, 0] < .3); col = mix(col, np.array([.86, .50, .42]), .22 * ear)
            f = np.hypot((mh[:, 0] - .909) / .0118, (mh[:, 1] - .4833) / .0172); lip = 1 - sm(.80, 1.02, f)
            col = mix(col, np.array([.73, .37, .34]), .82 * lip); col *= (1 - .35 * np.exp(-((f - .16) / .10) ** 2) * (f < .5))[:, None]
            ro = ro - .16 * lip
            for sy in (.5170, .4497):
                # the lash line: a dark edge along the lids, heavier above
                du, dv = mh[:, 0] - .8390, mh[:, 1] - sy; g_ = np.hypot(du / .0030, dv / .0088)
                col = mix(col, np.array([.16, .10, .09]), (1 - sm(.65, 1.05, g_)) * np.where(du < 0, .85, .28))
                col *= (1 - .10 * np.exp(-((np.hypot(du / .0090, dv / .0125) - 1) / .35) ** 2) * (du < 0))[:, None]
            # brows: short strokes along an arch
            t = (ax - .0135) / .040; arch = EY + .0215 + .0065 * np.sin(np.clip(t, 0, 1) * 2.3) - .0035 * np.clip(t, 0, 1.3) ** 3
            half = .0046 * np.clip(1.08 - t ** 2 * .75, .15, 1) * sm(-.12, .10, t); dy = (P[:, 1] - arch) / np.maximum(half, 1e-4)
            stroke = .5 + .5 * np.sin((ax * 1.0 + (P[:, 1] - arch) * -.55) * 3400 + 2 * np.sin(ax * 900)); inside = (t > -.1) & (t < 1.12) & (P[:, 2] > hz)
            br = np.exp(-np.abs(dy) ** 3) * inside * (.80 + .20 * stroke) * (1 - sm(.90, 1.12, t))
            col = mix(col, HAIR * .62, .90 * br); ro = ro + .4 * br
            # hair roots under the hairline
            ab = P[:, 1] - hairline(deg_of(P)) + fray(P); root = sm(-.007, .010, ab) * (P[:, 1] > EY - .10) * (~ear)
            col = mix(col, HAIR * .7, .92 * root); ro = ro + .2 * root
        else:
            kn = noise(3, 5)[m]; col = mix(col, np.array([.80, .47, .38]), .06 + .05 * kn)
        A = np.clip(A, 0, 1); col = col * (1 - (1 - A)[:, None] * np.array([.62, .69, .72]))
    elif z in ("jacket", "trousers", "lapel", "flap"):
        base = TROUSER if z == "trousers" else JACKET * (1.10 if z in ("lapel", "flap") else 1.0)
        col = np.tile(base, (len(P), 1)) * (1 + .055 * weave[m] + .03 * soft[m])[:, None]; ax = np.abs(P[:, 0])
        def seam(dist, w_=.0011): return np.exp(-(dist / w_) ** 2)
        line = np.zeros(len(P))
        if z == "jacket" and d["chart"] == "torso":
            fr_ = P[:, 2] > 0
            line += seam(P[:, 0] - .017) * (P[:, 1] < V_BOT) * fr_ + .6 * seam(P[:, 0]) * ~fr_ * (P[:, 1] < 1.36)
            line += .5 * seam(ax - (.070 + .10 * np.abs(P[:, 1] - 1.05) ** 1.0)) * fr_ * (P[:, 1] < 1.17) * (P[:, 1] > HEM + .14)
            line += .8 * seam(P[:, 1] - HEM - .012, .0009)
        if z == "jacket" and d["chart"] != "torso":
            s_ = d["chart"][-1]; a0, a1 = J["foreArm" + s_], J["hand" + s_]; al = (P - a0) @ (a1 - a0) / np.linalg.norm(a1 - a0) ** 2
            for q_ in (.795, .840, .885, .930):
                k = 1 - sm(.0105, .0135, np.abs(al - q_)); col = mix(col, GOLD * (1 + .10 * weave[m])[:, None], k)
        if z == "trousers":
            cx = np.where(P[:, 0] > 0, 1, -1) * np.interp(P[:, 1], [J["footL"][1], J["shinL"][1], J["thighL"][1]], [J["footL"][0], J["shinL"][0], J["thighL"][0]])
            crease = np.exp(-((P[:, 0] - cx) / .0022) ** 2) * (P[:, 2] > 0) * (P[:, 1] < .82); col = col * (1 + .14 * crease)[:, None]
        col = col * (1 - .55 * np.clip(line, 0, 1))[:, None]; col = col * (.30 + .70 * np.clip(A, 0, 1) ** 1.1)[:, None]; ro = .88
    elif z == "shirt":
        col = np.tile(SHIRT, (len(P), 1)) * (1 + .010 * weave[m])[:, None] * (.45 + .55 * A)[:, None]; ro = .8
        if "hh" in d: col = col * (1 - .22 * np.exp(-((ext[m][:, 0] - .93) / .022) ** 2) - .16 * sm(.97, 1.0, ext[m][:, 0]))[:, None]
    elif z == "tie":
        col = np.tile(TIE * 1.35, (len(P), 1)) * (1 + .10 * np.sign(np.sin((P[:, 0] + P[:, 1]) * 700)))[:, None] * (.4 + .6 * A)[:, None]; ro = .45
    elif z == "mouth": col = np.tile([.30, .10, .10], (len(P), 1)); ro = .5
    elif z == "gold": col = np.tile(GOLD, (len(P), 1)); ro = .28; me = 1.0
    elif z == "lash": col = np.tile([.07, .05, .05], (len(P), 1)); ro = .7
    elif z == "shoe": col = np.tile([.035, .035, .04], (len(P), 1)) * (.5 + .5 * A)[:, None]; col[P[:, 1] < .012] *= .6; ro = np.where(P[:, 1] < .012, .8, .22)
    elif z == "eye":
        q_ = ext[m] - .5; r_ = np.hypot(q_[:, 0], q_[:, 1]) * 2 * 1.75; an = np.arctan2(q_[:, 1], q_[:, 0]); RI = .47
        white = np.array([.93, .92, .90]); col = np.tile(white, (len(P), 1)); col = mix(col, np.array([.80, .52, .48]), .35 * sm(.65, 1.3, r_))
        fib = .5 + .5 * np.sin(an * 34 + 3 * np.sin(an * 7)) * sm(.15, .3, r_); iris = IRIS * (.62 + .55 * fib)[:, None] * (1.25 - .55 * (r_ / RI) ** 2)[:, None]; iris = mix(iris, np.array([.62, .45, .22]), .55 * np.exp(-((r_ - .22) / .07) ** 2))
        iris = iris * (1 - .75 * sm(.38, .47, r_))[:, None]; col = mix(iris, col, sm(RI - .02, RI + .035, r_)); col = mix(np.array([.02, .02, .02]) * np.ones((len(P), 1)), col, sm(.17, .20, r_))
        col = col * (1 - .42 * sm(-.05, .40, P[:, 1] * 0 + (-q_[:, 1]) * 1.75 * 1.0) )[:, None]
        hl = np.exp(-(((q_[:, 0] * 3.5 + .12) / .055) ** 2 + ((q_[:, 1] * 3.5 + .16) / .055) ** 2)); col = mix(col, np.ones(3), .95 * (hl > .4)); ro = .08
    elif z == "hair":
        bg, md, ph, r_ = lock_noise(P); s1, s2 = streak(ph, r_ * 1.7, 190, 4), streak(ph, r_ * 2, 520, 6)
        col = np.tile(HAIR, (len(P), 1)) * (.42 + .30 * bg + .30 * md + .34 * s1 + .30 * s2)[:, None] * (.35 + .65 * A)[:, None]; ro = .62
    elif z == "cap":
        h__ = ext[m][:, 0]; bnd = (h__ > .02) & (h__ < .33); col = np.tile(JACKET * .92, (len(P), 1)) * (1 + .06 * weave[m])[:, None]
        col[bnd] = np.array([.05, .055, .07]) * (1 + .25 * np.sign(np.sin(pos_t[m][bnd][:, 1] * 2600)))[:, None]; col = col * (.4 + .6 * A)[:, None]; ro = np.where(bnd, .6, .9)
    elif z == "visor": col = np.tile([.025, .026, .03], (len(P), 1)); ro = .34
    rgb[m] = np.clip(col, 0, 1); rough[m] = ro; metal[m] = me
# Spread each patch's edge outwards, so nothing bleeds in between them.
known = zone_t >= 0
for _ in range(max(6, S // 128)):
    for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
        k2 = np.roll(known, (dy, dx), (0, 1)) & ~known
        for a_ in (rgb, rough, metal): a_[k2] = np.roll(a_, (dy, dx), (0, 1))[k2]
        known = known | k2
def swatch(u, w, c_, ro, me):
    x_, y_ = (place("front", np.array([u]), np.array([w]))[0] * S).astype(int); k = max(3, S // 340); rgb[y_ - k:y_ + k, x_ - k:x_ + k] = c_; rough[y_ - k:y_ + k, x_ - k:x_ + k] = ro; metal[y_ - k:y_ + k, x_ - k:x_ + k] = me
swatch(.991, .125, GOLD, .28, 1.0); swatch(.991, .26, [.30, .10, .10], .5, 0); swatch(.991, .2, [.05, .035, .035], .7, 0); swatch(.991, .025, JACKET * 1.08, .88, 0)
pic = Image.fromarray((rgb * 255 + .5).astype("uint8")); orm = Image.fromarray((np.stack([np.ones((S, S)), rough, metal], -1) * 255).astype("uint8")).resize((S // 2, S // 2), Image.BOX)

# ------------------------------------------------------------------ the file
def png(im, q_=90):
    f = io.BytesIO(); im.save(f, "JPEG", quality=q_, subsampling=0); return f.getvalue()
g = Glb(); base = g.image(png(pic), "image/jpeg"); mr = g.image(png(orm, 88), "image/jpeg")
mat = g.material(name="pilot", pbrMetallicRoughness=dict(baseColorTexture=dict(index=base), metallicRoughnessTexture=dict(index=mr), metallicFactor=1, roughnessFactor=1))
two = g.material(name="pilotThin", doubleSided=True, pbrMetallicRoughness=dict(baseColorTexture=dict(index=base), metallicRoughnessTexture=dict(index=mr), metallicFactor=1, roughnessFactor=1))
def group(zs, m):
    d_ = [(d, o) for d, o in zip(parts, off) if (d["zone"] in zs)]
    if not d_: return None
    vv = np.concatenate([d["v"] for d, _ in d_]); nn__ = np.concatenate([d["n"] for d, _ in d_]); uu_ = np.concatenate([d["uv"] for d, _ in d_]); ww = np.concatenate([d["w"] for d, _ in d_]); o = np.cumsum([0] + [len(d["v"]) for d, _ in d_])
    tt = np.concatenate([d["tri"] + q_ for (d, _), q_ in zip(d_, o)])
    jj = np.argsort(-ww, 1)[:, :4]; w4 = np.take_along_axis(ww, jj, 1); w4 /= np.maximum(w4.sum(1, keepdims=True), 1e-9)
    return g.prim(vv, nn__, tt, m, uv=uu_, joints=jj, weights=w4), len(tt)
thin = ("shoe", "lapel", "shirt", "flap", "tie", "lash", "hair", "visor", "gold")
solids = tuple(sorted({d["zone"] for d in parts} - set(thin)))
prims = [x for x in (group(solids, mat), group(thin, two)) if x]
# Skeleton, standing at ease: arms down, elbows a little bent.
def quat(a_, b_):
    a_, b_ = a_ / np.linalg.norm(a_), b_ / np.linalg.norm(b_); c_ = np.cross(a_, b_); w_ = 1 + a_ @ b_; q_ = np.r_[c_, w_]; return q_ / np.linalg.norm(q_)
def qmul(a_, b_): return np.r_[a_[3] * b_[:3] + b_[3] * a_[:3] + np.cross(a_[:3], b_[:3]), a_[3] * b_[3] - a_[:3] @ b_[:3]]
qinv = lambda q_: q_ * [-1, -1, -1, 1]
world = {n: np.array([0, 0, 0, 1.0]) for n in RN}
seat_ = next((a[5:] for a in sys.argv if a.startswith("seat=")), None)
hips_at, fit = J["hips"], 1.0
if seat_:
    # Sitting: seat= a file with the seat's hip point, lean, hands and feet (playne metres).
    st = json.load(open(seat_)); hip = np.array(st["hip"], float); fit = st.get("fit", 1.0)
    def turn(ax, a): ax = np.array(ax, float) / np.linalg.norm(ax); return np.r_[ax * np.sin(a / 2), np.cos(a / 2)]
    def rot(q, p): u_ = q[:3]; return p + 2 * np.cross(u_, np.cross(u_, p) + q[3] * p)
    rec = st["rec"]; X_ = np.array([1.0, 0, 0])
    # hips, belly and chest lean back with the seat; the neck brings the head upright again
    world["hips"] = turn(X_, -rec); world["spine"] = turn(X_, -rec * 1.0); world["chest"] = turn(X_, -rec * .85); world["neck"] = turn(X_, -rec * .35); world["head"] = turn(X_, st.get("nod", 0.0))
    for s_ in "LR": world["shoulder" + s_] = world["chest"]
    def at(n):
        p_ = dict(RIG)[n]; return hip if p_ is None else at(p_) + rot(world[p_], (J[n] - J[p_]) * fit)
    def reach(a, b_, c_, end, goal, pole):
        """Two bones from a to c_ reaching for goal, bending toward pole."""
        o_ = at(a); l1, l2 = np.linalg.norm(J[b_] - J[a]) * fit, np.linalg.norm(J[c_] - J[b_]) * fit; d_ = np.array(goal, float) - o_; L_ = min(np.linalg.norm(d_), (l1 + l2) * .995); d_ /= np.linalg.norm(d_)
        ca = np.clip((l1 * l1 + L_ * L_ - l2 * l2) / (2 * l1 * L_), -1, 1); pl = np.array(pole, float); pl -= d_ * (pl @ d_); pl /= np.linalg.norm(pl)
        mid = o_ + l1 * (d_ * ca + pl * np.sqrt(1 - ca * ca)); tip = o_ + d_ * L_
        world[a] = quat(J[b_] - J[a], mid - o_); world[b_] = quat(J[c_] - J[b_], tip - mid); return tip, mid
    for i_, (s_, k) in enumerate((("L", 1), ("R", -1))):
        tip, mid = reach("upperArm" + s_, "foreArm" + s_, "hand" + s_, None, st["hands"][i_], st.get("elbow", [k * .7, -1, -.1]) if k > 0 else [-.7, -1, -.1])
        # hands: fingers forward and in, round the control wheel, thumbs up
        f0 = J["hand" + s_] - J["foreArm" + s_]; aim = quat(f0, np.array([-k * .25, .10, 1.0])); up0 = rot(aim, np.array([0, 1.0, 0])); fd = rot(aim, f0 / np.linalg.norm(f0))
        want = np.array([-k * .15, 0, 0]) + np.array([k * 1.0, .35, 0]); want -= fd * (want @ fd); want /= np.linalg.norm(want); up0 -= fd * (up0 @ fd); up0 /= np.linalg.norm(up0)
        world["hand" + s_] = qmul(turn(fd, np.arctan2(np.cross(up0, want) @ fd, up0 @ want)), aim)
        tip, mid = reach("thigh" + s_, "shin" + s_, "foot" + s_, None, st["feet"][i_], [0, 1, .3])
        world["foot" + s_] = turn(X_, st.get("toe", -.35))
    hips_at = hip
elif "tpose" not in sys.argv:
    for s_, k in (("L", 1), ("R", -1)):
        world["upperArm" + s_] = quat(J["foreArm" + s_] - J["upperArm" + s_], np.array([k * .20, -1, .02])); world["foreArm" + s_] = quat(J["hand" + s_] - J["foreArm" + s_], np.array([k * .06, -1, .22]))
        world["hand" + s_] = qmul(quat(J["hand" + s_] - J["foreArm" + s_], np.array([k * .03, -1, .16])), np.array([0, 0, 0, 1.0]))
        world["thigh" + s_] = quat(J["shin" + s_] - J["thigh" + s_], np.array([k * .035, -1, .03])); world["shin" + s_] = quat(J["foot" + s_] - J["shin" + s_], np.array([k * .035, -1, -.02]))
ids = {}
for n, par in RIG:
    q_ = world[n] if par is None else qmul(qinv(world[par]), world[n]); tr_ = J[n] - J[par] if par else hips_at
    ids[n] = g.node(name=n, translation=[float(x) for x in tr_], rotation=[float(x) for x in q_], **({} if par or fit == 1 else dict(scale=[fit] * 3)))
    if par: g.j["nodes"][ids[par]].setdefault("children", []).append(ids[n])
ibm = np.zeros((len(RN), 16), "f4")
for k, n in enumerate(RN): ibm[k] = np.array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, *(-J[n]), 1])
g.j["skins"] = [dict(joints=[ids[n] for n in RN], inverseBindMatrices=g.acc(ibm, "MAT4", None), skeleton=ids["hips"])]
g.j["meshes"].append(dict(name="pilot", primitives=[x[0] for x in prims])); me_ = g.node(name="pilot", mesh=0, skin=0)
g.j["scenes"][0]["nodes"] = [ids["hips"], me_]
size = g.save(OUT)
if "atlas" in sys.argv: pic.save(OUT + ".png")
print(f"{OUT}: {size // 1024} KB, {sum(x[1] for x in prims)} triangles, {len(prims)} draws;", {z: sum(len(d['tri']) for d in parts if d['zone'] == z) for z in sorted({d['zone'] for d in parts})})
