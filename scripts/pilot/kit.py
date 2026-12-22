"""The pilot kit for Test3: one body with a painted face, two outfits, seven kinds of hair (each also
as it sits under a hat), five hats, glasses and three expressions, sharing one skeleton. The game
(src/next/pilot.ts) picks the pieces, dyes the picture and joins them into one model.
Run:  python3 scripts/pilot/kit.py <MakeHuman data folder> <out.glb>, then scripts/pilot/slim.mjs
The body, its face shapes and its joints come from MakeHuman's CC0 art; everything worn, the
hair, the painting and the baked shadows are made here."""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import io, json
import numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt, gaussian_filter
from mh import Body, normals, quads_to_tris
from glb import Glb

DATA, OUT = sys.argv[1], sys.argv[2]
SIZE = 1024
rng = np.random.default_rng(7)
sm = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
srgb = lambda h: np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)]) / 255

# The colours it is painted in. Whatever the player can choose is stored as "how much lighter or
# darker than the dye" and dyed by the game; the rest (shirt, gold, eyes' white) stays as painted.
SKIN, HAIR, IRIS = srgb("#d9a27e"), srgb("#4a2f20"), srgb("#5b7a4a")
JACKET, TROUSER, SHOE, SHIRT, TIE, GOLD = srgb("#1d2a44"), srgb("#1b2740"), srgb("#2a2b2f"), srgb("#f1f2f4"), srgb("#14181f"), srgb("#d8ac48")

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
PIECE = "head"
parts = []  # dicts: v, tri, uv (atlas 0..1 per vertex, y down), w, zone
def add(zone, pv, tri, uv, w, **k):
    parts.append(dict(piece=PIECE, zone=zone, v=np.asarray(pv, float), tri=np.asarray(tri, int), uv=np.asarray(uv, float), w=np.asarray(w, float), **k))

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
hy0, hy1 = NECK_Y - 0.085, v[b.fv[body[face_chart]]][..., 1].max() + 0.002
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
# Hands, from a little above the wrist; with a T-shirt the arms are bare too.
hh = body[hand_chart]
for PIECE, s in ((p_, s_) for p_ in ("jacket", "tee") for s_ in (1, -1)):
    f = hh[np.sign(cen[hh][:, 0]) == s]
    uvh = b.vt[b.ft[f]]; lo, hi = np.array([0.365, 0.005]), np.array([0.77, 0.2])
    i, uv, q = split(b.fv[f], (uvh - lo) / (hi - lo))
    add("skin", v[i], quads_to_tris(q), place("hands", uv[:, 0], 1 - uv[:, 1]), W[i], src=i)
PIECE = "jacket"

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
SLEEVE = 0.60
def along_arm(P):
    r = np.full(len(P), -9.0)
    for s_, k_ in (("L", 1), ("R", -1)):
        a0, a1 = J["upperArm" + s_], J["foreArm" + s_]; m = np.sign(P[:, 0]) == k_; r[m] = ((P[m] - a0) @ (a1 - a0)) / ((a1 - a0) @ (a1 - a0))
    return r
def top_of(jk, tee):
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
        f = sm(HEM, HEM + 0.12, y0) * (1 - sm(1.28, 1.38, y0)) * (1 - sm(0.115, 0.16, abs(x0))) * (.75 if tee else 1)
        p[m, 2] += (z + 0.006 - p[m, 2]) * f
    p = relax(p, i, q, 4)
    n = outward(p, i, q)
    # Room in the cloth: more at the waist and hem (it hangs straight from the chest), a loose sleeve.
    y = p[:, 1]
    hang = (1 - sm(HEM, HEM + 0.30, y)) * 0.012 + np.exp(-((y - (J["spine"][1] + 0.03)) / 0.09) ** 2) * 0.012
    room = (0.014 + hang * 1.15) * (1 - wa) + (0.014 + .012 * sm(.15, SLEEVE, along_arm(p))) * wa if tee else (0.016 + hang) * (1 - wa) + 0.013 * wa
    p = p + n * room[:, None]
    p = relax(p, i, q, 5)
    rn = np.hypot(p[:, 0], p[:, 2] - J["neck"][2]); k = 1 - sm(.056, .076, rn)
    p[:, 1] = np.where(p[:, 1] > NECK_Y - .016, p[:, 1] + (NECK_Y - .016 - p[:, 1]) * k, p[:, 1])
    return dict(i=i, uv=uv, q=q, v=p)
jacket = top_of(jk, False)
# The T-shirt: the same body, thinner cloth, sleeves to just above the elbow.
arm_all = is_(("upperarm", "lowerarm", "wrist")) & torso_chart
tee = top_of(jk & ~(arm_all & (along_arm(c) > SLEEVE)), True)
# (the sleeves end in a clean line: their last ring slides along the arm to it)
_e = np.sort(np.stack([tee["q"], np.roll(tee["q"], -1, 1)], -1).reshape(-1, 2), 1); _w = tee["i"][_e]; _w = np.sort(_w, 1); _u, _n = np.unique(_w, axis=0, return_counts=True)
_rim = np.isin(tee["i"], _u[(_n == 1) & (_u[:, 0] != _u[:, 1])]) & (np.abs(tee["v"][:, 0]) > .2) & (tee["v"][:, 1] > HEM + .06)
for s_, k_ in (("L", 1), ("R", -1)):
    ax_ = J["foreArm" + s_] - J["upperArm" + s_]; m_ = _rim & (np.sign(tee["v"][:, 0]) == k_); tee["v"][m_] += ax_ * (SLEEVE - along_arm(tee["v"][m_]))[:, None]
    # (and stand off the arm a little)
    al_ = along_arm(tee["v"]); m_ = (np.sign(tee["v"][:, 0]) == k_) & (al_ > .25) & (al_ < SLEEVE + .01) & (tee["v"][:, 1] > HEM + .06); on_ = J["upperArm" + s_] + al_[:, None] * ax_; r_ = np.linalg.norm(tee["v"] - on_, axis=1); m_ &= r_ < .085
    tee["v"][m_] += ((tee["v"] - on_) / r_[:, None] * (.011 * sm(.25, SLEEVE, al_))[:, None])[m_]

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
def hem_at(s_):
    """Where a T-shirt's sleeve ends in the arm's picture."""
    a, f = np.linalg.norm(J["foreArm" + s_] - J["upperArm" + s_]), np.linalg.norm(J["hand" + s_] - J["foreArm" + s_]); return (.22 + SLEEVE) * a / (1.22 * a + 1.10 * f)
def cloth(d, zone, depth, charts):
    P, ii, q = weld(d); P, ii, q, own = rolled(P, ii, q, 0.010, depth)
    if zone == "tee":   # nothing hangs below the sleeves' hems
        al_ = along_arm(P)
        for s_, k_ in (("L", 1), ("R", -1)):
            ax_ = J["foreArm" + s_] - J["upperArm" + s_]; m_ = (np.sign(P[:, 0]) == k_) & (al_ > SLEEVE + .002) & (np.linalg.norm(P - J["upperArm" + s_] - al_[:, None] * ax_, axis=1) < .11) & (np.arange(len(P)) >= len(np.unique(d["i"]))); P[m_] += ax_ * (SLEEVE - .05 - al_[m_])[:, None]; print("sleeve lip", s_, m_.sum())
    w = W[ii]; fc = P[q].mean(1); grp = charts["of"](w[q].mean(1), fc)
    for name, (a0, a1, ref, bias) in charts["list"].items():
        f = q[grp == name]
        if not len(f): continue
        uv_ = wrap(P, f, a0, a1, ref, name, bias)
        if zone == "tee" and name.startswith("arm"): uv_[..., 1] = np.minimum(uv_[..., 1], hem_at(name[-1]) - .004)   # (below that line the picture is bare arm)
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
TOP_LIST = lambda: {"torso": (np.array([0, top_y, 0.0]), np.array([0, HEM - 0.015, 0.0]), F, 0.42), **{"arm" + s_: (*arm_axis[s_], np.array([0.6 if s_ == "L" else -0.6, 0.6, 0.5]), 0.0) for s_ in "LR"}}
cloth(jacket, "jacket", lambda p_: np.array([0, 0.012, 0]) if p_[1] < HEM + 0.05 and abs(p_[0]) < 0.25 else np.zeros(3),
      dict(of=jack_of, list={"torso": (np.array([0, top_y, 0.0]), np.array([0, HEM - 0.015, 0.0]), F, 0.42), **{"arm" + s_: (*arm_axis[s_], np.array([0.6 if s_ == "L" else -0.6, 0.6, 0.5]), 0.0) for s_ in "LR"}}))
PIECE = "tee"
cloth(tee, "tee", lambda p_: np.array([0, 0.010, 0]) if p_[1] < HEM + 0.05 and abs(p_[0]) < 0.25 else np.zeros(3), dict(of=jack_of, list=TOP_LIST()))
for s_, k_ in (("L", 1), ("R", -1)):
    f_ = arm_all & (along_arm(c) > SLEEVE - .28) & (np.sign(c[:, 0]) == k_)
    a_uv = wrap(v, b.fv[body[f_]], arm_axis[s_][0], arm_axis[s_][1], np.array([0.6 * k_, 0.6, 0.5]), "arm" + s_)
    a_uv[..., 1] = np.maximum(a_uv[..., 1], hem_at(s_) + .004)
    i, uv, q = split(b.fv[body[f_]], a_uv)
    add("skin", v[i], quads_to_tris(q), place("arm" + s_, uv[:, 0], uv[:, 1]), W[i], src=i, bare=True)
nk2 = torso_chart & ~neck & (np.hypot(c[:, 0], (c[:, 2] - J["neck"][2]) * .9) < .088) & (c[:, 1] > NECK_Y - .072) & (c[:, 1] < NECK_Y + .02) & (c[:, 2] > J["neck"][2] - .012)
t2, h2 = head_uv(v[b.fv[body[nk2]]]); t2 = np.where(t2 - t2[:, :1] > 1, t2 - 2, np.where(t2 - t2[:, :1] < -1, t2 + 2, t2))
i, uv, q = split(b.fv[body[nk2]], np.stack([np.where(np.abs(t2) <= 1, HU(t2), .5 + np.sign(t2) * (.485 + .097 * (np.abs(t2) - 1))), h2], -1)); add("skin", v[i] - outward(v[i].copy(), i, q) * (.014 * (1 - sm(NECK_Y - .050, NECK_Y - .018, v[i][:, 1])))[:, None], quads_to_tris(q), place("head", uv[:, 0], uv[:, 1]), W[i], src=i, mh=np.array([b.vt[t] for t in FIRST_VT[i]]))
PIECE = "legs"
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
    k = np.minimum(k * m / (m - 1), 1)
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
        rings.append(ring + [ring[0]])   # (one more, so the picture doesn't run backwards at the join)
    P, t = loft(rings, closed=False)
    if s < 0: t = t[:, ::-1]
    add("shoe", P, t[:, ::-1], grid_uv(13, 21, "shoe"), rigid(len(P), "foot" + side))

PIECE = "jacket"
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

PIECE = "tee"
over_ray = RayMeshIntersector(solid(("tee",)))
band("teeband", [(K(.036), K(-.046)), (K(.0240), K(-.0210)), (K(.0200), K(-.0145)), (K(.0165), K(-.0150)), (K(.0140), K(-.0230)), (K(.0120), K(-.034))], np.pi, 41, (0, .52, 1, .48), drop=0.026, lay=.0050)
PIECE = "jacket"
# The jacket is open at the front and round the neck: take away what the shirt and collar cover.
for d in parts:
    if d["zone"] == "tee" and d["chart"] == "torso":   # the T-shirt's neck opening
        x_, y_, z_ = d["v"].T; r_ = np.hypot(x_ / (NRX + .017), (z_ - NZ) / (NRZ + .017)); under = (r_ < 1) & (y_ > NECK_Y - .056); d["tri"] = d["tri"][~under[d["tri"]].all(1)]
        d["v"][under, 0] /= r_[under]; d["v"][under, 2] = NZ + (z_[under] - NZ) / r_[under]; d["v"][under, 1] -= .004   # (its edge follows the neckband, under it)
    if d["zone"] != "jacket" or d["chart"] != "torso": continue
    x_, y_, z_ = d["v"].T; under = ((z_ > 0) & (np.abs(x_) < np.maximum(v_half(y_) - .004, 0)) & (y_ > V_BOT + .02)) | ((np.hypot(x_ / (NRX + .016), (z_ - NZ) / (NRZ + .016)) < 1) & (y_ > NECK_Y - .05))
    d["tri"] = d["tri"][~under[d["tri"]].any(1)]
for d in parts:   # the skin round the neck dips under the clothes, never up through them
    if d["piece"] == "head" and d["zone"] == "skin":
        x_, y_, z_ = d["v"].T; r_ = np.hypot(x_ / NRX, (z_ - NZ) / NRZ); d["v"][:, 1] -= .022 * sm(1.10, 1.45, r_) * (1 - sm(NECK_Y - .012, NECK_Y + .02, y_))
# --- eyes
PIECE = "eyes"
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
        add("lash", lv + F * 0.0006, quads_to_tris(q_), place("front", np.full(len(i_), .991), np.full(len(i_), .2)), W[i_], src=i_)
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
from trimesh.remesh import subdivide_loop
from scipy.spatial import cKDTree
P0, t0 = subdivide_loop(v[u], tri_, iterations=2); N0 = normals(P0, t0)
_streak = {}
def streak(x, r_, freq, seed):
    """Random streaks across x (round the crown), slowly changing along r."""
    if seed not in _streak: _streak[seed] = np.random.default_rng(seed).random((16, 4096))
    T_ = _streak[seed]; u_ = (x / (2 * np.pi) % 1) * freq; k = u_.astype(int); f = u_ - k; f = f * f * (3 - 2 * f); w_ = np.clip(r_ * 28, 0, 14.99); j = w_.astype(int); g_ = w_ - j
    at = lambda jj: T_[jj, k % freq] * (1 - f) + T_[jj, (k + 1) % freq] * f
    return at(j) * (1 - g_) + at(j + 1) * g_
above = P0[:, 1] - hairline(deg_of(P0)); edge = sm(-0.004, 0.030, above); top_ = sm(EY + 0.05, EY + 0.12, P0[:, 1])
unit = lambda a: a / np.maximum(np.linalg.norm(a, axis=-1, keepdims=True), 1e-9)
BAND = EY + 0.082     # what a hat covers starts here

def shell(thick, pole, hat, shade=None, turns=1.0, uvs=None, only=None):
    """The hair close to the head: the scalp moved out, combed away from (or toward) `pole`."""
    d = P0 - pole; th = np.arctan2(d[:, 0], d[:, 2] if abs(pole[2] - hz) < .06 else d[:, 1]); r = np.linalg.norm(d, axis=1)
    lumps = streak(th, r, 34, 1) * .6 + streak(th, r * 1.4, 81, 2) * .4
    P1 = P0 + N0 * ((thick(P0) * (.70 + .60 * lumps)) * edge - 0.0015 * (1 - edge))[:, None]
    kf = (above[t0] > -0.006).all(1)
    if only is not None: kf &= only[t0].any(1)
    if hat: kf &= (P0[t0][:, :, 1] < BAND + .012).any(1)
    t1 = t0[kf]; uu, ii = np.unique(t1, return_inverse=True); t1 = ii.reshape(-1, 3); a_ = th[uu] / np.pi
    tq = a_[t1]; tq = np.where(tq - tq[:, :1] > 1, tq - 2, np.where(tq - tq[:, :1] < -1, tq + 2, tq)); ids_ = np.arange(t1.size)
    pi_ = t1.reshape(-1); key = np.stack([pi_, np.round(tq.reshape(-1) * 1e5).astype(int)], 1); un, fi_, iv = np.unique(key, axis=0, return_index=True, return_inverse=True)
    w_ = uu[un[:, 0]]; uv = np.stack([.5 + .47 * np.clip(tq.reshape(-1)[fi_], -1.05, 1.05), np.clip(r[w_] / .27, 0, 1)], 1) if uvs is None else uvs[w_]
    sh = np.ones(len(un)) * .82 if shade is None else shade[w_]; sh = sh * (.72 + .45 * lumps[w_])
    add("hair", P1[w_], iv.reshape(-1, 3), place("hair", uv[:, 0], uv[:, 1]), rigid(len(un), "head"), vc=np.clip(sh, 0, 1))

# What hair lies on and falls over: the head, neck and jacket.
_o = [d for d in parts if d["piece"] == "head" and d["zone"] == "skin"] + [d for d in parts if d["zone"] in ("jacket", "lapel") and d["piece"] == "jacket"]
_V, _T, _k = [], [], 0
for d in _o: _V.append(d["v"]); _T.append(d["tri"] + _k); _k += len(d["v"])
_V, _T = np.concatenate(_V), np.concatenate(_T); _N = normals(_V, _T); _wv, _wi = np.unique(np.round(_V * 1e5).astype(int), axis=0, return_inverse=True); _wi = _wi.reshape(-1)
_m = np.zeros((len(_wv), 3)); np.add.at(_m, _wi, _N); _N = unit(_m)[_wi]; TREE = cKDTree(_V)
def off_surface(p):
    d, i = TREE.query(p, k=3); w = 1 / (d + 1e-3); w /= w.sum(1, keepdims=True)
    n = unit((_N[i] * w[..., None]).sum(1)); return ((p[:, None] - _V[i]) * _N[i]).sum(-1) @ np.ones(3) / 3 if False else (((p[:, None] - _V[i]) * _N[i]).sum(-1) * w).sum(1), n

def locks(root, flow, length, width, lift, steps, tip=.12, stiff=.55, seed=0, tilt=.35, dark=(.55, 1.0), belly=.30, cling=None):
    """Locks of hair: ribbons with a rounded back that grow from `root`, following flow(p, k, d)
    and staying `lift(t)` clear of whatever they lie on."""
    g = np.random.default_rng(seed); M = len(root); p = root.copy(); _, n = off_surface(p); d = unit(flow(p, 0, n)); path, nor = [p.copy()], [n]
    length = np.broadcast_to(length, M); st = (length / steps)[:, None]
    for k in range(1, steps + 1):
        t = k / steps; s_, n = off_surface(p); want = flow(p, t, n); want = want - n * np.minimum((want * n).sum(1), 0)[:, None] * (s_ < lift(t) + .004)[:, None]
        d = unit(d * stiff + unit(want) * (1 - stiff)); p = p + d * st; s_, n = off_surface(p); p = p + n * np.clip(lift(t) - s_, 0, .02)[:, None]
        if cling: p = p - n * (np.clip(s_ - cling(t), 0, .03) * .7 * (p[:, 1] > NECK_Y + .07))[:, None]; d = unit(p - path[-1])
        path.append(p.copy()); nor.append(n)
    A = np.stack(path, 1); N_ = np.stack(nor, 1); T_ = unit(np.gradient(A, axis=1)); sd_ = np.cross(N_, T_); fb = np.cross(np.stack([A[..., 0], 0 * A[..., 0], A[..., 2] - hz], -1), T_); weak = np.linalg.norm(sd_, axis=-1, keepdims=True) < .25; side = unit(np.where(weak, sd_ + unit(fb) * .3, sd_)); up_ = unit(np.cross(T_, side))
    tt = np.linspace(0, 1, steps + 1); prof = np.interp(tt, [0, .12, .45, .8, 1], [.55, .9, 1, .72, tip]); w_ = np.broadcast_to(width, M)[:, None] * prof
    roll = (g.random(M) - .5)[:, None, None] * tilt; side = unit(side + up_ * roll)
    ring = np.stack([A - side * w_[..., None], A + up_ * (w_ * belly)[..., None], A + side * w_[..., None]], 2)       # M, steps+1, 3, 3
    n3 = np.stack([unit(up_ - side * .75), up_, unit(up_ + side * .75)], 2)
    V_ = ring.reshape(-1, 3); idx = np.arange(M * (steps + 1) * 3).reshape(M, steps + 1, 3); tr_ = []
    for a in range(2):
        q = np.stack([idx[:, :-1, a], idx[:, :-1, a + 1], idx[:, 1:, a + 1], idx[:, 1:, a]], -1).reshape(-1, 4); tr_.append(q[:, [0, 1, 2]]); tr_.append(q[:, [0, 2, 3]])
    fc = np.concatenate(tr_); wrong = (np.cross(V_[fc[:, 1]] - V_[fc[:, 0]], V_[fc[:, 2]] - V_[fc[:, 0]]) * n3.reshape(-1, 3)[fc].sum(1)).sum(1) < 0; fc[wrong] = fc[wrong][:, ::-1]   # (all facing out)
    u0 = g.random(M) * .86; uv = np.zeros(ring.shape[:3] + (2,)); uv[..., 0] = u0[:, None, None] + np.array([0, .06, .12]); uv[..., 1] = tt[None, :, None]
    sh = (dark[0] + (dark[1] - dark[0]) * np.sqrt(tt))[None, :, None] * (.80 + .30 * g.random(M))[:, None, None] * np.array([.78, 1.0, .78])
    vv_ = uv.reshape(-1, 2); ww = np.zeros((len(V_), len(RN))); f = sm(NECK_Y - .02, NECK_Y + .06, V_[:, 1]) * .5 + .5; ww[:, RN.index("head")] = f; ww[:, RN.index("chest")] = 1 - f
    add("hair", V_, fc, place("hair", vv_[:, 0], vv_[:, 1]), ww, vc=np.clip(np.broadcast_to(sh, ring.shape[:3]).reshape(-1), 0, 1), n0=n3.reshape(-1, 3))

def roots(count, where, seed=1):
    """Evenly scattered starting points on the scalp."""
    k = where(P0) & (above > .001); P_ = P0[k]; g = np.random.default_rng(seed); cand = P_[g.permutation(len(P_))]; r = np.sqrt(len(P_) * .0000045 / max(count, 1)) if False else None
    lo, hi = .001, .06
    for _ in range(14):
        r = (lo + hi) / 2; chosen = []
        for p_ in cand:
            if not chosen or np.min(np.sum((np.array(chosen) - p_) ** 2, 1)) > r * r: chosen.append(p_)
        if len(chosen) > count: lo = r
        else: hi = r
    return np.array(chosen)

g_ = np.random.default_rng(5); back = hz - .10
def grav(p, t, n): return np.tile([0, -1.0, 0], (len(p), 1))
PART = 0.032
def hair_short(hat):
    # sides and back cut close; the top longer, parted at the side and swept over
    front = sm(-.04, .08, P0[:, 2] - hz)
    shell(lambda P: .0055 + top_ * (0 if hat else .007), CROWN, hat, shade=np.full(len(P0), .92) - .20 * (1 - sm(0, .045, above)))
    if hat: return
    hi = roots(90, lambda P: P[:, 1] > EY + .080 + .014 * (P[:, 2] < hz - .03), 4)
    def top_flow(p, t, n):
        f = sm(-.05, .06, p[:, 2] - hz); s_ = np.where(p[:, 0] > PART, 1.0, -1.0); far = sm(.02, .07, np.abs(p[:, 0]))
        return np.stack([s_ * (1.0 - .35 * f * (1 - far)), -.35 * far, .62 * f - .85 * (1 - f)], 1)
    fr = sm(.0, .08, hi[:, 2] - hz)
    locks(hi, top_flow, (.046 + .024 * fr) * (1 - .30 * (hi[:, 0] > PART)) + .010 * g_.random(len(hi)), .0125, lambda t: .0125 + .009 * np.sin(np.pi * min(1, .15 + t * .8)) - .010 * t ** 1.5, 7, seed=5, stiff=.45, tip=.25, dark=(.72, 1.0), cling=lambda t: .014 + .009 * np.sin(np.pi * min(1, .15 + t * .8)) - .010 * t ** 1.5)
def hair_buzz(hat): shell(lambda P: .0032 + 0 * P[:, 0], CROWN, hat, shade=np.full(len(P0), .80))
def hair_spiky(hat):
    shell(lambda P: .0045 + top_ * (0 if hat else .006), CROWN, hat, shade=np.full(len(P0), .92) - .20 * (1 - sm(0, .045, above)))
    if hat: return
    hi = roots(74, lambda P: P[:, 1] > EY + .084, 9); j_ = np.random.default_rng(8).normal(0, .22, (len(hi), 3))
    locks(hi, lambda p, t, n: n * .85 + np.array([0, .75, .30]) + j_, .040 + .016 * g_.random(len(hi)), .0125, lambda t: .004, 4, seed=6, tip=.03, stiff=.5, belly=.75, dark=(.42, 1.08))
def hair_curly(hat):
    # Coils: round lumps all over, each with rings painted on it.
    C_ = roots(190, lambda P: P[:, 1] > -9, 12); dd, ii = cKDTree(C_).query(P0, k=2); r = dd[:, 0] / .0125; g = np.random.default_rng(3); hgt = .75 + .5 * g.random(len(C_)); u0 = g.random(len(C_)) * .7
    lump = np.sqrt(np.clip(1 - (np.minimum(r, 1.0) ** 2) * .85, 0, 1)) * hgt[ii[:, 0]]
    base = np.where(P0[:, 1] > BAND - .01, .002, .016) if hat else .010 + .016 * top_ + .006
    amp = np.where(P0[:, 1] > BAND - .01, .001, .010) if hat else .015
    P1 = P0 + N0 * ((base + amp * lump) * sm(-.004, .014, above))[:, None]
    kf = (above[t0] > -0.006).all(1)
    if hat: kf &= (P0[t0][:, :, 1] < BAND + .012).any(1)
    t1 = t0[kf]; uu, ii2 = np.unique(t1, return_inverse=True); uv = np.stack([u0[ii[:, 0]] + .20 * np.minimum(r, 1.4), .30 + .4 * ((P0 * 40) % 1)[:, 0] * 0], 1)[uu]
    add("hair", P1[uu], ii2.reshape(-1, 3), place("hair", uv[:, 0], uv[:, 1]), rigid(len(uu), "head"), vc=np.clip(.34 + .78 * lump[uu], 0, 1), dense=True)
def hair_long(hat):
    """One smooth sheet of hair: combed from the crown, parted at the front, falling beside the face
    and down the back, with strands sculpted in it. (Loose locks looked ragged from behind.)"""
    NC, NT, ND = 46, 13, 20                                   # columns a side, rows over the top, rows hanging
    C = np.array([0, EY + .030, hz - .012]); hem0 = NECK_Y - .085; lift_ = .0045 if hat else .0110
    skull = trimesh.Trimesh(P0, t0, process=False); face_ = trimesh.Trimesh(*[(q_["v"], q_["tri"]) for q_ in parts if q_["piece"] == "head" and q_["zone"] == "skin"][0], process=False)
    def reach(o, d):
        """How far out from o the head goes, along d."""
        out = np.zeros(len(o))
        for m_ in (skull, face_):
            loc, ray, _ = m_.ray.intersects_location(o, d, multiple_hits=True); np.maximum.at(out, ray, np.linalg.norm(loc - o[ray], axis=1))
        return out
    coat = [(q_["v"], q_["tri"]) for q_ in parts if q_["piece"] == "jacket" and q_["zone"] in ("jacket", "lapel")]
    coat = trimesh.util.concatenate([trimesh.Trimesh(*q_, process=False) for q_ in coat])
    def reach_coat(o, d):
        out = np.zeros(len(o)); loc, ray, _ = coat.ray.intersects_location(o, d, multiple_hits=True); np.maximum.at(out, ray, np.linalg.norm(loc - o[ray], axis=1)); return out
    def opening(y): return np.interp(y, [NECK_Y - .10, NECK_Y, EY - .075, EY - .02, EY + .022, EY + .046, EY + .058, EY + .067, EY + .072], [42, 50, 64, 68, 60, 44, 26, 8, 0])   # degrees from straight ahead
    U = np.linspace(0, 1, NC + 1) ** 1.15; sides = []
    ph = np.linspace(.04, np.pi / 2, NT); down = np.linspace(0, 1, ND + 1)[1:]
    for s_ in (1, -1):
        rows = []; R_prev = None; part_ = 14 * s_ * 0
        for k in range(NT + ND):
            top = k < NT
            if top:
                y_ = np.full(NC + 1, C[1])
                a_ = np.radians(180 * U)
                for it_ in range(24):                               # (where the edge is depends on the height, and the height on where the edge is)
                    d_ = np.stack([s_ * np.sin(a_) * np.sin(ph[k]), np.full(NC + 1, np.cos(ph[k])), np.cos(a_) * np.sin(ph[k])], 1); r_ = reach(np.tile(C, (NC + 1, 1)), d_)
                    y_ = C[1] + d_[:, 1] * r_; e_ = np.where(d_[:, 1] * 0 + np.sin(ph[k]) > .55, opening(y_), 0); a_ = a_ * .6 + .4 * np.radians(e_ + (180 - e_) * U)
                r_ = r_ + lift_ * (.55 + .45 * np.sin(ph[k])); pt = C + d_ * r_[:, None]; R_prev = r_ * np.sin(ph[k]); y_ = pt[:, 1]
                if k == NT - 1:
                    # How far out the collar and shoulders are below: the hair widens to fall over them, and ends where it comes to rest on a shoulder.
                    y0_ = y_; ys_ = np.arange(EY - .06, hem0 - .03, -.006); jr = np.zeros((len(ys_), NC + 1))
                    for j_, yy in enumerate(ys_):
                        e_ = opening(np.full(NC + 1, yy)); aj = np.radians(e_ + (180 - e_) * U); jr[j_] = reach_coat(np.tile([0, yy, C[2]], (NC + 1, 1)), np.stack([s_ * np.sin(aj), 0 * aj, np.cos(aj)], 1))
                    rest = np.array([next((ys_[j_] for j_ in range(len(ys_)) if jr[j_, c_] > R_prev[c_] + .030), -9) for c_ in range(NC + 1)])
                    rest = np.convolve(np.pad(np.maximum(rest, hem0 - .02), 4, "edge"), np.ones(9) / 9, "valid")
            else:
                t = down[k - NT]; a180 = 180 * U; hem = hem0 + .030 * np.interp(a180, [0, 60, 110, 180], [.2, 1.0, .6, 0]) + .020 * (streak(np.radians(a180) * s_ + 4, 0 * U, 40, 41) - .5) + .014 * (streak(np.radians(a180) * s_ + 4, 0 * U, 97, 42) - .5)
                hem = np.maximum(hem, rest + (hem - hem0) * .5 - .012); y_ = y0_ + (hem - y0_) * t; e_ = opening(y_); a_ = np.radians(e_ + (180 - e_) * U); d_ = np.stack([s_ * np.sin(a_), 0 * a_, np.cos(a_)], 1); o_ = np.stack([0 * y_, y_, 0 * y_ + C[2]], 1)
                r_ = reach(o_, d_) * (y_ > EY - .09); R_prev = np.maximum(r_ + lift_, R_prev - .0016 * (1 + 1.2 * sm(.3, .8, t)))
                R_prev = np.maximum(R_prev, np.where(ys_[:, None] >= hem - .012, jr + .010 - .45 * np.maximum(0, y_ - ys_[:, None]) - 9 * (ys_[:, None] > y_ + .006), 0).max(0)); pt = o_ + d_ * R_prev[:, None]
            rows.append(pt)
        sides.append(np.stack(rows))                             # rows, columns, 3
    full = np.concatenate([sides[0], sides[1][:, -2::-1]], 1); nr, nc = full.shape[:2]      # left edge, round the back, right edge
    uu_ = np.concatenate([U, 2 - U[-2::-1]]) / 2; tt = np.concatenate([np.linspace(0, .34, NT), .34 + .66 * down])
    # Smooth across, then lay it on the neck, collar and shoulders.
    def smooth(q, n_):
        for _ in range(n_):
            m_ = q.copy(); m_[:, 1:-1] += .5 * (q[:, :-2] + q[:, 2:]) - q[:, 1:-1] * 1; m_[:, 1:-1] = q[:, 1:-1] * .5 + .25 * (q[:, :-2] + q[:, 2:]); q = m_; m_ = q.copy(); m_[2:-1] = q[2:-1] * .5 + .25 * (q[1:-2] + q[3:]); q = m_
        return q
    def clear(q, by):
        f = q.reshape(-1, 3).copy(); lowq = f[:, 1] < EY + .02; s1, n1 = off_surface(f); f += n1 * np.clip(by - s1, 0, .03)[:, None] * lowq[:, None]; return f.reshape(q.shape)
    full = smooth(full, 3)
    for _ in range(8): full = smooth(clear(full, .012), 1)
    full = clear(full, .009)
    # Strands: grooves that run down the sheet, deeper toward the ends.
    th = uu_ * 2 * np.pi; G = np.stack([streak(th, 0 * th + .05 * t_, 26, 43) * .62 + streak(th, 0 * th + .09 * t_, 61, 44) * .38 for t_ in tt]); G = (G - G.mean()) / (G.std() + 1e-9); G = np.clip(G, -1.8, 1.8)
    idx = np.arange(nr * nc).reshape(nr, nc); q = np.stack([idx[:-1, :-1], idx[1:, :-1], idx[1:, 1:], idx[:-1, 1:]], -1).reshape(-1, 4); tri = quads_to_tris(q); flat = full.reshape(-1, 3); n_ = normals(flat, tri)
    if (n_.reshape(nr, nc, 3)[NT + 3, nc // 2, 2]) > 0: tri = tri[:, ::-1]; n_ = -n_
    amp = (.0010 + .0030 * sm(.10, .75, tt))[:, None]; edge_ = np.minimum(uu_, 1 - uu_); part = np.exp(-(edge_ / .012) ** 2)[None] * (1 - sm(.18, .30, tt))[:, None]
    N3 = n_.reshape(nr, nc, 3); outer = full + N3 * (G * amp - part * (.30 * lift_))[..., None]
    inner = full - N3 * (.0045 + .0030 * sm(.25, .5, tt))[:, None, None]; inner = np.where((tt > .5)[:, None, None], clear(inner, .0025), inner)
    vc = np.clip((.86 + .17 * G) * (1 - .35 * part) * (1 - .10 * sm(.8, 1, tt))[:, None], .30, 1)
    ww = lambda P: (lambda f: np.stack([np.where(np.arange(len(RN)) == RN.index("head"), f_, np.where(np.arange(len(RN)) == RN.index("chest"), 1 - f_, 0)) for f_ in f]))(sm(NECK_Y - .02, NECK_Y + .06, P[:, 1]) * .5 + .5)
    uv = np.stack([np.tile(.03 + .94 * uu_, (nr, 1)), np.tile(tt[:, None], (1, nc))], -1).reshape(-1, 2)
    def keep_(t_, P): return t_[(P[t_][:, :, 1] < BAND + .012).any(1)] if hat else t_
    def put(P, t_, shade, uv_, n_):
        t_ = keep_(t_, P); k_, i_ = np.unique(t_, return_inverse=True); add("hair", P[k_], i_.reshape(-1, 3), place("hair", uv_[k_, 0], uv_[k_, 1]), ww(P[k_]), vc=shade[k_], n0=n_[k_])
    NO = normals(outer.reshape(-1, 3), tri); NO3 = NO.reshape(nr, nc, 3)
    put(outer.reshape(-1, 3), tri, vc.reshape(-1), uv, NO)
    # The inside, darker, joined to the outside round the face and along the ends.
    lo_ = NT - 3; I = inner[lo_:]; ni = len(I); id2 = np.arange(ni * nc).reshape(ni, nc); q2 = np.stack([id2[:-1, :-1], id2[1:, :-1], id2[1:, 1:], id2[:-1, 1:]], -1).reshape(-1, 4); t2 = quads_to_tris(q2)
    if not np.array_equal(tri[0], quads_to_tris(q)[0]): t2 = t2[:, ::-1]
    put(I.reshape(-1, 3), t2[:, ::-1], np.full(ni * nc, .42), uv.reshape(nr, nc, 2)[lo_:].reshape(-1, 2), -NO3[lo_:].reshape(-1, 3))
    for A_, B_, uvA, nA in [(outer[k_], inner[k_], uv.reshape(nr, nc, 2)[k_], NO3[k_]) for k_ in (-1, (slice(lo_, None), 0), (slice(lo_, None), -1))]:   # (lit like the outside beside them)
        m_ = len(A_); P_ = np.concatenate([A_, B_]); a0 = np.arange(m_ - 1); t3 = np.concatenate([np.stack([a0, a0 + 1, a0 + m_ + 1], 1), np.stack([a0, a0 + m_ + 1, a0 + m_], 1)]); put(np.concatenate([P_, P_]), np.concatenate([t3, t3[:, ::-1] + 2 * m_]), np.full(4 * m_, .6), np.concatenate([uvA] * 4), np.concatenate([nA] * 4))
    # The scalp under it, so the parting shows hair and no gap opens.
    shell(lambda P: .0022 + 0 * P[:, 0], np.array([0, hy1 + .004, hz + .01]), hat, shade=np.full(len(P0), .98), only=(deg_of(P0) < 60) & (P0[:, 1] > EY + .02) & (P0[:, 1] < hy1 - .012) & (P0[:, 2] > hz + .02))
def tail(at, out, L, count, spread, seed, w0=.0115):
    g = np.random.default_rng(seed); a = 2 * np.pi * np.arange(count) / count; rr = .010 * np.sqrt(g.random(count) * .8 + .2); r0 = at + np.stack([np.cos(a) * rr, np.sin(a) * rr, 0 * a], 1)
    sway = np.stack([np.cos(a) * spread, np.sin(a) * spread * .4, np.sin(a) * spread], 1)
    def fl(p, t, n): return out * (1 - t) ** 2 * 1.6 + np.array([0, -1.0, 0]) * (.10 + 1.5 * t) + sway * np.sin(np.pi * min(1, t * 1.15)) * (1 if t < .75 else -.6)
    locks(r0, fl, L * (.86 + .2 * g.random(count)), w0, lambda t: .006 + .010 * t, 10, seed=seed + 1, stiff=.55, tip=.10, tilt=1.2, dark=(.70, 1.0), belly=.5)
def ring_(at, axis, r, thick, zone="dark", n=14, w="head"):
    axis = axis / np.linalg.norm(axis); a = unit(np.cross(axis, [1.0, .01, 0])); c2 = np.cross(axis, a); g2 = np.linspace(0, 2 * np.pi, 7)[:-1]
    P, t = [], []
    for k in range(n):
        q = 2 * np.pi * k / n; o_ = a * np.cos(q) + c2 * np.sin(q); P += [at + o_ * (r + thick * np.cos(h)) + axis * thick * 1.6 * np.sin(h) for h in g2]
        for j in range(6): x, y_ = k * 6 + j, k * 6 + (j + 1) % 6; X, Y = ((k + 1) % n) * 6 + j, ((k + 1) % n) * 6 + (j + 1) % 6; t += [[x, X, Y], [x, Y, y_]]
    add(zone, np.array(P), t, place("front", np.full(len(P), .991), np.full(len(P), .33)), rigid(len(P), w))
def back_at(y): m = (np.abs(P0[:, 1] - y) < .006) & (np.abs(P0[:, 0]) < .02); return P0[m][:, 2].min()
def hair_ponytail(hat):
    y_ = EY + (.012 if hat else .070); T_ = np.array([0, y_, back_at(y_) - .010]); shell(lambda P: .0055 + 0 * P[:, 0] + (0 if hat else .0035 * top_), T_, hat)
    ring_(T_ + [0, .004, -.008], np.array([0, .45, -1.0]), .0115, .0035); tail(T_ + [0, .004, -.010], np.array([0, .45, -1.0]), .235, 22, .32, 31)
def hair_bun(hat):
    y_ = EY + (-.012 if hat else .088); T_ = np.array([0, y_, back_at(y_) - .006]); shell(lambda P: .0055 + 0 * P[:, 0] + (0 if hat else .0035 * top_), T_, hat)
    ax = unit(np.array([0, .10 if hat else .55, -1.0])); ctr = T_ + ax * .018; a = unit(np.cross([1.0, 0, 0], ax)); c2 = np.cross(ax, a); R_b = .034; P, uv, t, sh = [], [], [], []; n1, n2 = 26, 12
    for k in range(n2 + 1):
        ph = np.pi * k / n2 * .97
        for j in range(n1 + 1):
            q = 2 * np.pi * j / n1; tw = q * 3 + ph * 4.2; gr = .5 + .5 * np.cos(tw); r = R_b * (.93 + .11 * gr) * (1 - .10 * np.sin(q * 1 + ph * 2)); P.append(ctr + (a * np.cos(q) + c2 * np.sin(q)) * r * np.sin(ph) + ax * r * .74 * np.cos(ph)); uv.append([.06 + .86 * ((q / (2 * np.pi) * 3 + ph * .67) % 1 * .30 + .3), ph / np.pi]); sh.append(.50 + .55 * gr)
        if k:
            for j in range(n1): A, B_ = (k - 1) * (n1 + 1) + j, k * (n1 + 1) + j; t += [[A, B_, B_ + 1], [A, B_ + 1, A + 1]]
    uv = np.array(uv); add("hair", np.array(P), t, place("hair", uv[:, 0], uv[:, 1]), rigid(len(P), "head"), vc=np.clip(sh, 0, 1))
    ring_(T_ + ax * .002, ax, .0225, .0045)
for st in ("short", "buzz", "spiky", "curly", "long", "ponytail", "bun"):
    for hat in (False, True):
        PIECE = f"hair.{st}{'.hat' if hat else ''}"; globals()["hair_" + st](hat)

# --- hats. Each sits on the same band round the head.
sel = v[np.unique(b.fv[body[main_face]])]; bandpts = sel[np.abs(sel[:, 1] - (EY + 0.070)) < 0.012]
cz = (bandpts[:, 2].min() + bandpts[:, 2].max()) / 2; ra, rb = np.ptp(bandpts[:, 0]) / 2 + 0.010, np.ptp(bandpts[:, 2]) / 2 + 0.011
tilt = np.radians(-7); cy = EY + 0.050
def cap_pt(a, r, h, fwd=0.0):
    p_ = np.array([np.sin(a) * ra * r, h, np.cos(a) * rb * r + fwd]); ct, st = np.cos(tilt), np.sin(tilt)
    return np.array([p_[0], cy + p_[1] * ct - p_[2] * st, cz + p_[1] * st + p_[2] * ct])
def turned(zone, rows, hh, uw=.72, w="head", **k):
    """A shape turned round the head: rows of points, `hh` = where each row is in the picture."""
    rows = [r + [r[0]] for r in rows]; P, t = loft(rows, closed=False); m_ = len(rows[0])
    if (normals(P, t) * (P - P.mean(0))).sum() < 0: t = t[:, ::-1]
    a, k_ = np.meshgrid(hh, np.linspace(0, 1, m_), indexing="ij"); add(zone, P, t, place("cap", k_.reshape(-1) * uw, a.reshape(-1)), rigid(len(P), w), hh=a.reshape(-1), ang=k_.reshape(-1), **k)
n_ = 44; ang = 2 * np.pi * np.arange(n_) / n_ + np.pi   # (the picture's join is at the back)
def brim(zone, reach, span, droop, curl, n=25, thick=.0025, rise=.004, uv0=(.74, .25, .45)):
    rows = []
    for f in np.linspace(0, 1, 6): rows.append([cap_pt(a_, 1.004, rise - droop * f * np.cos(a_ * np.pi / 2 / span * .92) - curl * f * (a_ / span) ** 2, reach * f ** .92 * np.cos(a_ / span * np.pi / 2 * .97) ** .62) for a_ in np.linspace(-span, span, n)])
    P, t = loft(rows, closed=False)
    if normals(P, t)[:, 1].mean() < 0: t = t[:, ::-1]
    und = P - UP * thick; o = len(P); e_ = [5 * n + k for k in range(n)]; tt = np.r_[t, t[:, ::-1] + o, [[e_[k], e_[k] + o, e_[k + 1]] for k in range(n - 1)], [[e_[k + 1], e_[k] + o, e_[k + 1] + o] for k in range(n - 1)]]
    a, k_ = np.meshgrid(np.linspace(0, 1, 6), np.linspace(0, 1, n), indexing="ij"); uv = place("cap", uv0[0] + uv0[1] * k_.reshape(-1), .02 + uv0[2] * a.reshape(-1)); add(zone, np.r_[P, und], tt, np.r_[uv, uv], rigid(2 * o, "head"), hh=np.r_[a.reshape(-1), a.reshape(-1)])
def tube(zone, pts, r, n=7, sw=.33, w="head"):
    pts = np.asarray(pts, float); T_ = unit(np.gradient(pts, axis=0)); ref = np.array([0, .3, 1.0]); a = unit(np.cross(T_, ref)); c2 = np.cross(T_, a); g2 = np.linspace(0, 2 * np.pi, n + 1); r = np.broadcast_to(r, len(pts))
    P, t = loft([[p + (x * np.cos(q) + y_ * np.sin(q)) * r_ for q in g2] for p, x, y_, r_ in zip(pts, a, c2, r)], closed=False)
    add(zone, P, t, place("front", np.full(len(P), .991), np.full(len(P), sw)), rigid(len(P), w))
# the captain's cap
PIECE = "hat.pilotCap"
lift = lambda a: 0.5 + 0.5 * np.cos(a)
prof = [(1.0, .000, 0), (1.004, .004, 0), (1.004, .034, 0), (1.0, .037, 0), (1.10, .050, .006), (1.24, .064, .016), (1.30, .071, .022), (1.27, .078, .026), (1.12, .083, .026), (.82, .086, .022), (.45, .087, .015), (.02, .087, .012)]
turned("cap", [[cap_pt(a, r, h + up_ * lift(a), 0.006 if r > 1.05 else 0) for a in ang] for r, h, up_ in prof], np.array([0, .03, .30, .34, .46, .58, .66, .72, .80, .88, .95, 1]))
brim("visor", .056, 1.14, .020, .010)
dome(cap_pt(0, 1.012, .046), np.array([0, 0.25, 1.0]), .0125, .006, "gold", lambda P_: rigid(len(P_), "head"), n=14, sx=.85)
for s in (1, -1): dome(cap_pt(s * .20, 1.02, .043), np.array([s * .22, .2, 1]), .0085, .0035, "gold", lambda P_: rigid(len(P_), "head"), n=12, sx=2.0)
tube("gold", [cap_pt(a_, 1.016, .0090) for a_ in np.linspace(-1.12, 1.12, 21)], .0032, sw=.125)
for s in (1, -1): dome(cap_pt(s * 1.13, 1.012, .0095), np.array([s, 0, .45]), .0058, .0042, "gold", lambda P_: rigid(len(P_), "head"), n=10)
# baseball cap
PIECE = "hat.baseball"; H_ = hy1 + .013 - cy
prof = [(1.0, .000), (1.01, .003), (1.012, .30), (1.0, .52), (.945, .70), (.83, .84), (.64, .94), (.40, .985), (.02, 1.0)]
turned("ball", [[cap_pt(a, r, (h if h > .01 else h) * H_ if h >= .3 else h, .004 * (h > .2)) for a in ang] for r, h in prof], np.array([0, .04, .30, .46, .60, .72, .83, .92, 1]))
brim("ballbrim", .072, 1.02, .016, .020)
dome(cap_pt(0, 0, H_ - .002, .004), UP, .007, .005, "ball", lambda P_: rigid(len(P_), "head"), ch="cap", box=(.30, .9, .02, .05), upv=F)
# beanie: ribbed, with a turned-up edge and a bobble
PIECE = "hat.beanie"; H_ = hy1 + .022 - cy + .012; B0 = -.014
prof = [(1.02, B0), (1.075, B0 + .002), (1.085, B0 + .020), (1.075, B0 + .036), (1.035, B0 + .039), (1.04, .055), (1.0, .55), (.90, .74), (.74, .87), (.52, .955), (.28, .99), (.02, 1.0)]
turned("beanie", [[cap_pt(a, r, h if h < .1 else h * H_, 0) for a in ang] for r, h in prof], np.array([0, .03, .16, .30, .34, .40, .62, .74, .83, .90, .96, 1]))
g2 = np.random.default_rng(2); pc = cap_pt(0, 0, H_ + .012); P, uv, t = [], [], []
for k in range(9):
    for j in range(15):
        a_, q = 2 * np.pi * (j % 14) / 14, np.pi * k / 8; r = .023 * (1 + .10 * np.sin(a_ * 5 + k * 2.1) * np.sin(q)); P.append(pc + r * np.array([np.sin(q) * np.cos(a_), np.cos(q), np.sin(q) * np.sin(a_)])); uv.append([.76 + .22 * j / 14, .05 + .5 * k / 8])
    if k:
        for j in range(14): A, B_ = (k - 1) * 15 + j, k * 15 + j; t += [[A, A + 1, B_ + 1], [A, B_ + 1, B_]]
uv = np.array(uv); add("pom", np.array(P), t, place("cap", uv[:, 0], uv[:, 1]), rigid(len(P), "head"))
# flight helmet: a smooth shell over the ears, open at the face, dark visor pushed up
PIECE = "hat.helmet"
_h = [d for d in parts if d["piece"] == "head" and "mh" in d][0]; ears = _h["v"][(np.abs(_h["v"][:, 1] - EY + .012) < .045) & (_h["v"][:, 2] < hz + .03)]; ears = ears[np.abs(ears[:, 0]) > np.abs(ears[:, 0]).max() - .012]; EARX, EARY, EARZ = np.abs(ears[:, 0]).max(), (ears[:, 1].min() + ears[:, 1].max()) / 2, (ears[:, 2].min() + ears[:, 2].max()) / 2
print("ears", np.round([EARX, EARY - EY, EARZ - hz], 3))
hx, hyT, hyB, hzr = max(EARX + .010, ra + .014), hy1 + .024, EY - .062, rb + .020; hc = np.array([0, EY + .012, cz - .004])
def low(a):  # the lower edge: over the brow in front, below the ears at the sides
    q = np.abs((a + np.pi) % (2 * np.pi) - np.pi); return hyB + (EY + .050 - hyB) * (1 - sm(.70, 1.02, q)) + .014 * sm(2.2, np.pi, q)
def helm(a, f, out=0.0):
    y0 = low(a); y_ = y0 + (hyT - y0) * f; k = np.clip((y_ - hc[1]) / (hyT - hc[1]), 0, 1); r = np.sqrt(np.clip(1 - k ** 2.3, 0, 1)) * (1 - .06 * np.clip((hc[1] - y_) / .07, 0, 1) ** 2); return np.array([np.sin(a) * (hx + out) * r, y_ + out * k, hc[2] + np.cos(a) * (hzr + out) * r])
fs = 1 - (1 - np.linspace(0, 1, 13)) ** 1.6; n_h = 56; ah = 2 * np.pi * np.arange(n_h) / n_h + np.pi
rows = [[helm(a, 0.0) * [.93, 1, .95] + [0, .002, hc[2] * .05] for a in ah]] + [[helm(a, min(f, .9995)) for a in ah] for f in fs]; turned("helmet", rows, np.r_[0, .03 + .97 * fs])
tube("dark", [helm(a, 0.0) for a in np.r_[ah, ah[0]]], .0042, n=6)
vr = [[helm(a, f, .0065) for a in np.linspace(-1.05, 1.05, 23)] for f in np.linspace(.05, .66, 7)]; P, t = loft(vr, closed=False)
if (normals(P, t) * (P - hc)).sum() < 0: t = t[:, ::-1]
add("glass", P, t, place("front", np.full(len(P), .991), np.full(len(P), .42)), rigid(len(P), "head")); e0 = vr[0] + [r[-1] for r in vr[1:]] + vr[-1][::-1][1:] + [r[0] for r in vr[::-1][1:]]; tube("dark", e0, .0028, n=5)
for s in (1, -1): dome(helm(s * 1.13, .36, .002), np.array([s, .1, .35]), .015, .010, "dark", lambda P_: rigid(len(P_), "head"), n=14, box=(.985, .33, .012, 0))
# headset
PIECE = "hat.headset"
top_h = hy1 + .021; tube("dark", [np.array([np.sin(a) * (EARX + .013), EARY + .012 + (top_h - EARY - .012) * np.cos(a) ** .85, EARZ - .004 + .010 * np.cos(a)]) for a in np.linspace(-np.pi / 2 * .985, np.pi / 2 * .985, 25)], np.interp(np.linspace(0, 1, 25), [0, .25, .5, .75, 1], [.0042, .0058, .0085, .0058, .0042]), n=8)
for s in (1, -1):
    for r, h, x0, z_ in ((.034, .016, -.010, "pad"), (.031, .016, .004, "dark")):
        c0 = np.array([s * (EARX + x0), EARY, EARZ + .002]); dome(c0, np.array([s, 0, 0.0]), r, h, z_, lambda P_: rigid(len(P_), "head"), n=20, rings=4, sx=.80, box=(.985, .33 if z_ == "dark" else .52, .012, 0))
MOUTH = v[b.fv[body[mouth_inside]]].reshape(-1, 3); my_, mz_ = MOUTH[:, 1].mean(), v[np.unique(b.fv[body[main_face]])]; mz_ = mz_[(np.abs(mz_[:, 1] - my_) < .01) & (np.abs(mz_[:, 0]) < .02)][:, 2].max()
c0 = np.array([EARX + .010, EARY - .016, EARZ + .016]); c1 = np.array([.024, my_ - .006, mz_ + .014]); tube("dark", [c0 * (1 - t) ** 2 + np.array([EARX + .012, my_ + .004, mz_ - .018]) * 2 * t * (1 - t) + c1 * t * t for t in np.linspace(0, 1, 13)], .0022, n=6)
dome(c1 + [0, 0, -.004], np.array([-.3, 0, 1.0]), .0085, .008, "pad", lambda P_: rigid(len(P_), "head"), n=12, box=(.985, .52, .012, 0))
# --- glasses: thin dark frames
PIECE = "glasses"
for (ctr, r), s in zip(EYES, (1, -1)):
    c_ = np.array([ctr[0] * 1.03, ctr[1] - .003, ctr[2] + r + .0105]); q = np.linspace(0, 2 * np.pi, 27); se = lambda x: np.sign(x) * np.abs(x) ** .72
    tube("dark", [c_ + np.array([se(np.cos(a)) * .0225, se(np.sin(a)) * .0172, -.10 * (np.cos(a) * s > 0) * abs(np.cos(a)) * .035]) for a in q], .0014, n=5)
    tube("dark", [np.array([s * abs(c_[0]) + s * .0222, c_[1] + .006, c_[2] - .003]), np.array([s * (EARX - .010), c_[1] + .008, c_[2] - .030]), np.array([s * (EARX - .012), EARY + .018, EARZ + .012]), np.array([s * (EARX - .012), EARY + .004, EARZ - .012])], .0013, n=5)
br_ = np.array([EYES[0][0][0] * 1.03 - .0222, EYES[0][0][1] + .003, EYES[0][0][2] + EYES[0][1] + .0105]); tube("dark", [br_ * [k, 1, 1] + [0, .0022 * (1 - k * k), .0015 * (1 - k * k)] for k in np.linspace(-1, 1, 7)], .0014, n=5)
# ------------------------------------------------------------------ shadows baked from the shape itself
def welded_normals(d):
    u, inv = np.unique(np.round(d["v"] * 1e5).astype(int), axis=0, return_inverse=True); inv = inv.reshape(-1)
    P = np.zeros((len(u), 3)); P[inv] = d["v"]; return normals(P, inv[d["tri"]])[inv]
BODYN = normals(v, quads_to_tris(b.fv[body]))
for d in parts:
    d["n"] = welded_normals(d)
    if d["zone"] == "skin": d["n"] = BODYN[d["src"]]                       # one skin: no seams where pieces meet
    if "n0" in d: d["n"] = unit(d["n0"])
    if d["zone"] == "hair" and "n0" not in d and not d.get("dense"): d["n"] = unit(d["n"])
RAYS = 96
def shade_of(which, blockers, reach_=0.22):
    """How open to the sky every point of the pieces `which` is, with `blockers` around it (0..1)."""
    B_ = [d for d in parts if d["piece"] in blockers]; o = np.cumsum([0] + [len(d["v"]) for d in B_])
    ray = RayMeshIntersector(trimesh.Trimesh(np.concatenate([d["v"] for d in B_]), np.concatenate([d["tri"] + k for d, k in zip(B_, o)]), process=False))
    L_ = [d for d in parts if d["piece"] in which]; o = np.cumsum([0] + [len(d["v"]) for d in L_]); allv, alln = np.concatenate([d["v"] for d in L_]), np.concatenate([d["n"] for d in L_])
    h_ = (np.arange(RAYS) + .5) / RAYS; g_ = np.pi * (1 + 5 ** .5) * np.arange(RAYS); D = np.stack([np.sqrt(h_) * np.cos(g_), np.sqrt(h_) * np.sin(g_), np.sqrt(1 - h_)], 1)
    ta = np.cross(alln, np.where(np.abs(alln[:, 1:2]) < .9, [[0, 1.0, 0]], [[1.0, 0, 0]])); ta /= np.maximum(np.linalg.norm(ta, axis=1, keepdims=True), 1e-9); bi = np.cross(alln, ta); occ = np.zeros(len(allv))
    for r in range(RAYS):
        dd = ta * D[r, 0] + bi * D[r, 1] + alln * D[r, 2]; loc, ri, _ = ray.intersects_location(allv + alln * 0.0015, dd, multiple_hits=False)
        np.add.at(occ, ri, np.clip(1 - np.linalg.norm(loc - allv[ri], axis=1) / reach_, 0, 1) ** 1.3)
    for d, k in zip(L_, o): d["ao"] = 1 - occ[k:k + len(d["v"])] / RAYS
shade_of(("head", "eyes", "legs", "jacket"), ("head", "eyes", "legs", "jacket")); shade_of(("tee",), ("head", "legs", "tee"))
_ja = [d["ao"].copy() for d in parts if d["piece"] == "head"]; shade_of(("head",), ("head", "eyes", "tee"))
HATS = ("pilotCap", "baseball", "beanie", "helmet", "headset"); shade_of([f"hat.{h}" for h in HATS] + ["glasses"], ("head",), .10)
for d in parts: d.setdefault("ao", np.ones(len(d["v"])))

# ------------------------------------------------------------------ the picture
S = SIZE
def noise(scale, seed=1):
    n_ = np.random.default_rng(seed).normal(size=(S, S)); return gaussian_filter(n_.astype("f4"), scale, mode="wrap") * scale * 3.5
weave = noise(.6, 2); soft = noise(6 * S / 1024, 3); mix = lambda a_, b_, t: a_ + (b_ - a_) * np.clip(t, 0, 1)[..., None]
SWATCH = {.125: (GOLD, .28, 1.0), .26: ([.30, .10, .10], .5, 0), .2: ([.05, .035, .035], .7, 0), .025: (None, .88, 0), .33: ([.055, .058, .065], .42, 0), .42: ([.03, .045, .07], .06, 0), .52: ([.085, .088, .095], .85, 0)}
SHADE_MAX = 1.6
def paint(pieces):
    """Paints the pieces' places in the picture. Returns the shade (colour over dye), the dyes'
    weights and the shine. Dyes by place: head skin/brows/scalp; clothes the garment; see pilot.ts."""
    sel = [d for d in parts if d["piece"] in pieces]
    top_t = np.full((S, S), -1e9, "f4"); pos_t = np.zeros((S, S, 3), "f4"); ao_t = np.ones((S, S), "f4"); zone_t = np.full((S, S), -1, int); ext = np.zeros((S, S, 2), "f4")
    for pi, d in enumerate(sel):
        e_ = d.get("mh", d.get("local")); e_ = np.c_[d["hh"], d.get("ang", d["hh"])] if e_ is None and "hh" in d else e_
        if d["zone"] == "pom": e_ = d["uv"]
        e_ = np.zeros((len(d["v"]), 2)) if e_ is None else e_
        uvp = d["uv"] * S - 0.5; order = d["tri"]
        # Where two layers share a spot (inside of an eye socket or hem), the outer one is painted.
        rank = np.full(len(d["v"]), -5.0) if d.get("bare") else np.hypot(d["v"][:, 0], d["v"][:, 2] - hz) if d["zone"] == "skin" else -d["lipped"].astype(float) if "lipped" in d else np.zeros(len(d["v"]))
        for t in order:
            a_, b_, c_ = uvp[t]; lo = np.maximum(np.floor(np.minimum(np.minimum(a_, b_), c_)).astype(int), 0); hi = np.minimum(np.ceil(np.maximum(np.maximum(a_, b_), c_)).astype(int), S - 1)
            den = (b_[0] - a_[0]) * (c_[1] - a_[1]) - (c_[0] - a_[0]) * (b_[1] - a_[1])
            if abs(den) < 1e-9: continue
            xs, ys = np.meshgrid(np.arange(lo[0], hi[0] + 1), np.arange(lo[1], hi[1] + 1))
            w1 = ((xs - a_[0]) * (c_[1] - a_[1]) - (c_[0] - a_[0]) * (ys - a_[1])) / den; w2 = ((b_[0] - a_[0]) * (ys - a_[1]) - (xs - a_[0]) * (b_[1] - a_[1])) / den
            eps = -0.35 / max(1, abs(den) ** .5); m = (w1 >= eps) & (w2 >= eps) & (w1 + w2 <= 1 - eps)
            if not m.any(): continue
            x_, y_, w1, w2 = xs[m], ys[m], w1[m][:, None], w2[m][:, None]; w0 = 1 - w1 - w2
            rk = np.full(len(x_), rank[t].min()) if "lipped" in d else (rank[t[0]] * w0 + rank[t[1]] * w1 + rank[t[2]] * w2)[:, 0]
            ok_ = rk >= top_t[y_, x_] - 1e-6
            if not ok_.any(): continue
            x_, y_, w0, w1, w2, rk = x_[ok_], y_[ok_], w0[ok_], w1[ok_], w2[ok_], rk[ok_]
            top_t[y_, x_] = rk; pos_t[y_, x_] = d["v"][t[0]] * w0 + d["v"][t[1]] * w1 + d["v"][t[2]] * w2
            ao_t[y_, x_] = (d["ao"][t[0]] * w0 + d["ao"][t[1]] * w1 + d["ao"][t[2]] * w2)[:, 0]; ext[y_, x_] = e_[t[0]] * w0 + e_[t[1]] * w1 + e_[t[2]] * w2; zone_t[y_, x_] = pi
    shade = np.ones((S, S, 3), "f4") * .5; dye = np.zeros((S, S, 3), "f4"); rough = np.full((S, S), .8, "f4"); metal = np.zeros((S, S), "f4")
    for pi, d in enumerate(sel):
        m = zone_t == pi
        if not m.any() or d["zone"] in ("hair", "gold", "dark", "glass", "pad", "lash", "mouth", "flap"): continue
        P = pos_t[m]; z = d["zone"]; A = ao_t[m]; ro = .85; me = 0.0; W3 = np.zeros((len(P), 3)); refs = [np.ones(3)] * 3
        if z == "skin":
            col = np.tile(SKIN, (len(P), 1)); col = col * (1 + .018 * soft[m] + .008 * weave[m])[:, None]; ro = np.full(len(P), .52); G_ = B_ = np.zeros(len(P)); refs = [SKIN, HAIR, HAIR]
            if d.get("mh") is not None:
                mh = ext[m]; ax = np.abs(P[:, 0])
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
                G_ = .90 * np.exp(-np.abs(dy) ** 3) * inside * (.80 + .20 * stroke) * (1 - sm(.90, 1.12, t)); ro = ro + .4 * G_
                # hair roots under the hairline
                ab = P[:, 1] - hairline(deg_of(P)) + fray(P); B_ = .92 * sm(-.007, .010, ab) * (P[:, 1] > EY - .10) * (~ear); ro = ro + .2 * B_
                col = mix(col, HAIR * .62, G_); col = mix(col, HAIR * .72, B_)
            else: col = mix(col, np.array([.80, .47, .38]), .06 + .05 * noise(3, 5)[m])
            col = col * (1 - (1 - np.clip(A, 0, 1))[:, None] * np.array([.62, .69, .72])); W3 = np.stack([1 - np.clip(G_ + B_, 0, 1), G_ * (1 - B_), B_], 1); W3 /= np.maximum(W3.sum(1, keepdims=True), 1e-6)
            if d.get("bare"): W3 = np.tile([0, 1.0, 0], (len(P), 1)); refs = [SKIN] * 3   # (a bare arm shares its place with the T-shirt's sleeve: second dye)
        elif z in ("jacket", "trousers", "lapel", "tee", "teeband"):
            base = TROUSER if z == "trousers" else JACKET; refs = [base] * 3; W3[:, 0] = 1; soft_ = z in ("tee", "teeband")
            col = np.tile(base * (1.10 if z == "lapel" else 1.0), (len(P), 1)) * (1 + (.025 if soft_ else .055) * weave[m] + .03 * soft[m])[:, None]; ax = np.abs(P[:, 0])
            def seam(dist, w_=.0011): return np.exp(-(dist / w_) ** 2)
            line = np.zeros(len(P))
            if z == "jacket" and d["chart"] == "torso":
                fr_ = P[:, 2] > 0
                line += seam(P[:, 0] - .017) * (P[:, 1] < V_BOT) * fr_ + .6 * seam(P[:, 0]) * ~fr_ * (P[:, 1] < 1.36)
                line += .5 * seam(ax - (.070 + .10 * np.abs(P[:, 1] - 1.05) ** 1.0)) * fr_ * (P[:, 1] < 1.17) * (P[:, 1] > HEM + .14)
                line += .8 * seam(P[:, 1] - HEM - .012, .0009)
            if z == "tee":
                if d["chart"] == "torso": line += .55 * seam(P[:, 1] - HEM - .016, .0009) + .35 * seam(P[:, 1] - HEM - .019, .0008)
                else: al = along_arm(P); line += .55 * seam((al - SLEEVE + .075) * .25, .0010)
                # soft folds from the arms and across the belly
                fold = np.sin((P[:, 1] * 46 + ax * 30) + 2.5 * soft[m]) * sm(.06, .15, ax) * .035; col = col * (1 + fold)[:, None]
            if z == "tee": A = np.maximum(A, np.where(P[:, 1] > NECK_Y - .10, .80, .45))
            if z == "teeband": col = col * (.94 + .06 * np.sin(np.arctan2(P[:, 0], P[:, 2]) * 170))[:, None]
            if z == "jacket" and d["chart"] != "torso":
                s_ = d["chart"][-1]; a0, a1 = J["foreArm" + s_], J["hand" + s_]; al = (P - a0) @ (a1 - a0) / np.linalg.norm(a1 - a0) ** 2; gk = np.zeros(len(P))
                for q_ in (.795, .840, .885, .930): gk = np.maximum(gk, 1 - sm(.0105, .0135, np.abs(al - q_)))
                col = mix(col, GOLD * (1 + .10 * weave[m])[:, None], gk); W3[:, 0] = 1 - gk; ro = .88 - .3 * gk
            if z == "trousers":
                cx = np.where(P[:, 0] > 0, 1, -1) * np.interp(P[:, 1], [J["footL"][1], J["shinL"][1], J["thighL"][1]], [J["footL"][0], J["shinL"][0], J["thighL"][0]])
                crease = np.exp(-((P[:, 0] - cx) / .0022) ** 2) * (P[:, 2] > 0) * (P[:, 1] < .82); col = col * (1 + .14 * crease)[:, None]
            col = col * (1 - .55 * np.clip(line, 0, 1))[:, None]; col = col * (.30 + .70 * np.clip(A, 0, 1) ** 1.1)[:, None]
        elif z == "shirt":
            col = np.tile(SHIRT, (len(P), 1)) * (1 + .010 * weave[m])[:, None] * (.45 + .55 * A)[:, None]; ro = .8
            if "hh" in d: col = col * (1 - .22 * np.exp(-((ext[m][:, 0] - .93) / .022) ** 2) - .16 * sm(.97, 1.0, ext[m][:, 0]))[:, None]
        elif z == "tie":
            col = np.tile(TIE * 1.35, (len(P), 1)) * (1 + .10 * np.sign(np.sin((P[:, 0] + P[:, 1]) * 700)))[:, None] * (.4 + .6 * A)[:, None]; ro = .45
        elif z == "shoe":
            refs = [SHOE] * 3; W3[:, 0] = np.where(P[:, 1] < .012, .25, 1); col = np.tile(SHOE, (len(P), 1)) * (.5 + .5 * A)[:, None]; col[P[:, 1] < .012] = [.05, .05, .055]; ro = np.where(P[:, 1] < .012, .8, .30)
            lace = (P[:, 1] > .055) & (np.abs(np.sin((P[:, 2]) * 330)) < .30) & (P[:, 2] > .045) & (P[:, 2] < .115) & (P[:, 1] > .062); col[lace] *= .55
        elif z == "eye":
            q_ = ext[m] - .5; r_ = np.hypot(q_[:, 0], q_[:, 1]) * 2 * 1.75; an = np.arctan2(q_[:, 1], q_[:, 0]); RI = .47
            white = np.array([.93, .92, .90]); wh = np.tile(white, (len(P), 1)); wh = mix(wh, np.array([.80, .52, .48]), .35 * sm(.65, 1.3, r_))
            fib = .5 + .5 * np.sin(an * 34 + 3 * np.sin(an * 7)) * sm(.15, .3, r_); iris = IRIS * (.62 + .55 * fib)[:, None] * (1.25 - .55 * (r_ / RI) ** 2)[:, None]
            iris = iris * (1 - .75 * sm(.38, .47, r_))[:, None]; col = mix(iris, wh, sm(RI - .02, RI + .035, r_)); pup = 1 - sm(.17, .20, r_); col = mix(col, np.array([.02, .02, .02]), pup)
            W3[:, 0] = (1 - sm(RI - .02, RI + .035, r_)) * (1 - pup); refs = [IRIS] * 3
            col = col * (1 - .42 * sm(-.05, .40, (-q_[:, 1]) * 1.75))[:, None]
            hl = (np.exp(-(((q_[:, 0] * 3.5 + .12) / .055) ** 2 + ((q_[:, 1] * 3.5 + .16) / .055) ** 2)) > .4) * .95; col = mix(col, np.ones(3), hl); W3[:, 0] *= 1 - hl; ro = .08
        elif z == "cap":
            refs = [JACKET] * 3; h__ = ext[m][:, 0]; bnd = (h__ > .02) & (h__ < .33); col = np.tile(JACKET * .92, (len(P), 1)) * (1 + .06 * weave[m])[:, None]; W3[:, 0] = 1
            col[bnd] = np.array([.05, .055, .07]) * (1 + .25 * np.sign(np.sin(P[bnd][:, 1] * 2600)))[:, None]; W3[bnd, 0] = 0; col = col * (.4 + .6 * A)[:, None]; ro = np.where(bnd, .6, .9)
        elif z in ("ball", "ballbrim"):
            refs = [JACKET] * 3; W3[:, 0] = 1; col = np.tile(JACKET, (len(P), 1)) * (1 + .07 * weave[m])[:, None]; h__, an = ext[m][:, 0], ext[m][:, 1]; line = np.zeros(len(P))
            if z == "ball":
                six = np.abs(((an * 6 + .5) % 1) - .5) / 6 * np.maximum(.05, 1 - h__) * .60; line = np.exp(-(six / .0016) ** 2) * (h__ > .05) + .6 * np.exp(-((six - .006) / .0010) ** 2) * (h__ > .05)
                hole = (np.hypot(((an * 6) % 1 - .5) * 1.35, (h__ - .72) * 7) < .16); col[hole] *= .35
            else: line = .55 * (np.abs(((h__ * 6.5) % 1) - .5) < .07) * (h__ > .05)
            col = col * (1 - .40 * np.clip(line, 0, 1))[:, None] * (.45 + .55 * A)[:, None]; ro = .9
        elif z == "beanie":
            refs = [JACKET] * 3; W3[:, 0] = 1; h__, an = ext[m][:, 0], ext[m][:, 1]; rib = np.abs(np.sin(an * np.pi * 46)); kn = .5 + .5 * np.sin(h__ * 230 + np.sign(np.sin(an * np.pi * 92)) * 1.2)
            col = np.tile(JACKET, (len(P), 1)) * (.62 + .42 * rib + .12 * kn)[:, None] * np.where((h__ > .33) & (h__ < .41), .60, 1)[:, None] * (.45 + .55 * A)[:, None]; ro = .95
        elif z == "pom": col = np.tile([.93, .93, .91], (len(P), 1)) * (.86 + .16 * weave[m])[:, None]; ro = .95
        elif z == "helmet":
            refs = [JACKET] * 3; h__, an = ext[m][:, 0], ext[m][:, 1]; ctr_ = np.abs(P[:, 0]); st = (ctr_ < .021) & (P[:, 1] > EY + .06); ed_ = ((ctr_ > .021) & (ctr_ < .0245)) & (P[:, 1] > EY + .06)
            col = np.tile([.90, .905, .91], (len(P), 1)) * (1 + .006 * soft[m])[:, None]; col[st] = JACKET; W3[st, 0] = 1; col[ed_] = GOLD; col[h__ < .02] = [.08, .08, .09]; col = col * (.5 + .5 * A)[:, None]; ro = np.where(h__ < .02, .9, .20)
        elif z == "visor": col = np.tile([.025, .026, .03], (len(P), 1)); ro = .34
        else: raise SystemExit("no paint for " + z)
        base = sum(W3[:, k:k + 1] * refs[k] for k in range(3)) + (1 - W3.sum(1, keepdims=True)) * 1.0
        shade[m] = np.clip(col / np.maximum(base, 1e-3), 0, SHADE_MAX); dye[m] = np.clip(W3, 0, 1); rough[m] = ro; metal[m] = np.where(W3[:, 0] < .5, .55, 0) if z == "jacket" else me
    # Hair: strands along it, the same for every style.
    x, y, a_, c_ = CH["hair"]; x0, y0, x1, y1 = [int(round(q * S)) for q in (x, y, x + a_, y + c_)]; X, Y = np.meshgrid(np.arange(x1 - x0), np.arange(y1 - y0)); hh_ = np.random.default_rng(6); tone = np.zeros(X.shape)
    for fr, k in ((13, .22), (31, .26), (77, .26), (170, .20)):
        T2 = hh_.random((6, fr + 2)); u_ = X / (x1 - x0) * fr; i_ = u_.astype(int); f = u_ - i_; f = f * f * (3 - 2 * f); w_ = Y / (y1 - y0) * 4.99; j = w_.astype(int); g2 = w_ - j; at = lambda jj: T2[jj, i_] * (1 - f) + T2[jj, i_ + 1] * f; tone += k * (at(j) * (1 - g2) + at(j + 1) * g2)
    tone = (tone / .94 - .5) * 1.25; shade[y0:y1, x0:x1] = (1.02 + tone * .95)[..., None] * np.array([1.0, .985, .965]); dye[y0:y1, x0:x1] = [1, 0, 0]; rough[y0:y1, x0:x1] = .74 - tone * .16; metal[y0:y1, x0:x1] = 0
    # Every bare spot takes the nearest paint, so nothing bleeds in between the patches.
    known = zone_t >= 0; known[y0:y1, x0:x1] = True; _, (iy, ix) = distance_transform_edt(~known, return_indices=True)
    shade, dye, rough, metal = shade[iy, ix], dye[iy, ix], rough[iy, ix], metal[iy, ix]
    for w, (c_, ro, me) in SWATCH.items():
        x_, y_ = (place("front", np.array([.991]), np.array([w]))[0] * S).astype(int); k = 3; q = (slice(y_ - k + 1, y_ + k), slice(x_ - k, x_ + k + 1)); shade[q] = 1.08 if c_ is None else c_; dye[q] = [1, 0, 0] if c_ is None else 0; rough[q] = ro; metal[q] = me
    return shade, dye, rough, metal

def px(ch):
    x, y, a_, c_ = CH[ch]; return [int(np.floor(x * S)) - 4, int(np.floor(y * S)) - 4, int(np.ceil(a_ * S)) + 8, int(np.ceil(c_ * S)) + 8]
even = lambda r: [r[0] // 2 * 2, r[1] // 2 * 2, (r[2] + 3) // 2 * 2, (r[3] + 3) // 2 * 2]
def enc(im, kind):
    f = io.BytesIO(); im.save(f, "JPEG", quality=kind, subsampling=0) if kind != "png" else im.save(f, "PNG", optimize=True); return f.getvalue()
g = Glb(); pics = []
def store(name, painted, rect):
    x, y, w, h = rect; cut = (slice(y, y + h), slice(x, x + w)); sh, dy, ro, me = [q[cut] for q in painted]
    A = Image.fromarray((np.clip(sh / SHADE_MAX, 0, 1) * 255 + .5).astype("uint8")); D = Image.fromarray((dy * 15 + .5).astype("uint8") * 17)
    O = Image.fromarray((np.stack([np.ones_like(ro), ro, me], -1).clip(0, 1) * 255).astype("uint8")).resize((w // 2, h // 2), Image.BOX)
    pics.append(dict(name=name, rect=rect, shade=g.view(enc(A, 90)), dye=g.view(enc(D, "png")), shine=g.view(enc(O, 86))))
    if DEBUG: A.save(f"{DEBUG}/{name}.png"); D.save(f"{DEBUG}/{name}-dye.png")
DEBUG = os.environ.get("DEBUG_PICS")
store("base", paint(("head", "eyes", "legs", "jacket", "hat.pilotCap")), [0, 0, S, S])
tp = paint(("tee",)); x, y, w, h = px("torso"); store("tee", tp, even([0, y, S, h])); store("teeband", tp, even(px("collar")))
for h_ in ("baseball", "beanie", "helmet"): store("hat." + h_, paint((f"hat.{h_}",)), even(px("cap")))

# ------------------------------------------------------------------ expressions: how far each point of the face moves
def moved(*ts):
    k = np.zeros_like(v)
    for n, a in ts:
        for line in open(f"{DATA}/targets/expression/units/caucasian/{n}.target"):
            p = line.split()
            if line[0] != "#" and len(p) == 4: k[int(p[0])] += a * np.array([float(x) for x in p[1:]])
    return k * .1 * HEADK
LR = lambda n, a: [(n.format(s), a) for s in ("left", "right")]
MOOD = dict(_HAPPY=moved(("mouth-corner-puller", .62), *LR("eye-{}-slit", .42), *LR("eyebrows-{}-up", .30)), _WIDE=moved(*LR("eye-{}-opened-up", .75), *LR("eyebrows-{}-up", .75), ("mouth-corner-puller", .15)), _ROUND=moved(("mouth-corner-puller", .22)))

# ------------------------------------------------------------------ the skeleton: the game's joint names, limbs hanging straight down at rest
def quat(a_, b_):
    a_, b_ = a_ / np.linalg.norm(a_), b_ / np.linalg.norm(b_); c_ = np.cross(a_, b_); w_ = 1 + a_ @ b_; q_ = np.r_[c_, w_]; return q_ / np.linalg.norm(q_)
def rm(q):
    x, y, z, w = q; return np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)], [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])
NAME = {"spine": "torso", **{k + s: n + s for s in "LR" for k, n in (("upperArm", "arm"), ("foreArm", "fore"), ("thigh", "leg"), ("shin", "shin"), ("foot", "foot"))}}
J["hips"] = np.array([0, J["thighL"][1] + .01, J["thighL"][2]]); BIND = {n: np.eye(3) for n in RN}; DOWN = np.array([0, -1.0, 0])
for s in "LR":
    a = J["foreArm" + s] - J["upperArm" + s]; f = J["hand" + s] - J["foreArm" + s]; BIND["upperArm" + s] = rm(quat(DOWN, a)); BIND["foreArm" + s] = BIND["hand" + s] = rm(quat(a, f)) @ BIND["upperArm" + s]
    a = J["shin" + s] - J["thigh" + s]; f = J["foot" + s] - J["shin" + s]; BIND["thigh" + s] = rm(quat(DOWN, a)); BIND["shin" + s] = rm(quat(a, f)) @ BIND["thigh" + s]
ids = {}; REST = {}
for n, par in RIG:
    tr_ = BIND[par].T @ (J[n] - J[par]) if par else np.array([0, J["footL"][1] + np.linalg.norm(J["shinL"] - J["thighL"]) + np.linalg.norm(J["footL"] - J["shinL"]) + .01, 0])
    REST[NAME.get(n, n)] = [round(float(x), 4) for x in tr_]; ids[n] = g.node(name=NAME.get(n, n), translation=[float(x) for x in tr_])
    if par: g.j["nodes"][ids[par]].setdefault("children", []).append(ids[n])
ibm = np.zeros((len(RN), 16), "f4")
for k, n in enumerate(RN):
    M = np.eye(4); M[:3, :3] = BIND[n]; M[:3, 3] = J[n]; ibm[k] = np.linalg.inv(M).T.reshape(-1)
g.j["skins"] = [dict(joints=[ids[n] for n in RN], inverseBindMatrices=g.acc(ibm, "MAT4", None), skeleton=ids["hips"])]
mat = g.material(name="pilot", doubleSided=True); g.j["scenes"][0]["nodes"] = [ids["hips"]]

# ------------------------------------------------------------------ the pieces
TRIS = {"hair.long": 4600, "hair.long.hat": 3800, "head": 2900, "eyes": 760, "jacket": 4300, "tee": 3300, "legs": 1900, "glasses": 700, "hat.pilotCap": 1300, "hat.baseball": 1000, "hat.beanie": 1000, "hat.helmet": 1500, "hat.headset": 1100, "hair.curly": 3000, "hair.curly.hat": 1800}
info = {}
for pc_ in dict.fromkeys(d["piece"] for d in parts):
    d_ = [d for d in parts if d["piece"] == pc_ and len(d["tri"])]; o = np.cumsum([0] + [len(d["v"]) for d in d_]); cat = lambda k: np.concatenate([d[k] for d in d_])
    ww = cat("w"); jj = np.argsort(-ww, 1)[:, :4]; w4 = np.take_along_axis(ww, jj, 1); w4 /= np.maximum(w4.sum(1, keepdims=True), 1e-9)
    vc = np.concatenate([d.get("vc", (.35 + .65 * d["ao"]) if d["piece"].startswith(("hat", "glasses")) else np.ones(len(d["v"]))) for d in d_]); tt = np.concatenate([d["tri"] + k for d, k in zip(d_, o)])
    pr = g.prim(cat("v"), cat("n"), tt, 0, uv=cat("uv"), joints=jj, weights=w4)
    pr["attributes"]["_SHADE"] = g.acc(vc.astype("float32"), "SCALAR")
    if pc_ in ("head", "eyes"):
        for k_, mv in MOOD.items(): pr["attributes"][k_] = g.acc(np.concatenate([mv[d["src"]] if "src" in d else np.zeros((len(d["v"]), 3)) for d in d_]).astype("float32"), "VEC3")
    n_t = sum(len(d["tri"]) for d in d_); pr["extras"] = dict(tris=min(n_t, TRIS.get(pc_, 2600))); g.j["meshes"].append(dict(name=pc_, primitives=[pr])); g.j["scenes"][0]["nodes"].append(g.node(name="piece:" + pc_, mesh=len(g.j["meshes"]) - 1, skin=0)); info[pc_] = (n_t, round(float(cat("v")[:, 1].max()), 3))
drop = REST["hips"][1] - J["hips"][1]; eye = (EYES[0][0] + EYES[1][0]) / 2 - J["head"]
g.j["extras"] = dict(tuck=[round(float(q), 4) for q in (hyB - .004, hyB + .022, hc[2])], size=S, shadeMax=SHADE_MAX, pics=pics, slots={k: px(k) for k in CH}, joints=REST, eye=[0, round(float(eye[1]), 4), round(float(eye[2] + EYES[0][1]), 4)], tops={k: round(t[1] + drop, 3) for k, t in info.items()})
size = g.save(OUT); print(f"{OUT}: {size // 1024} KB"); print(json.dumps(g.j["extras"]["joints"])); print(g.j["extras"]["eye"], g.j["extras"]["tops"]); print({k: t[0] for k, t in info.items()})
