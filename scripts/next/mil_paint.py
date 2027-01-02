"""Shared by paint_f16.py and paint_ch47.py: painting a playne on its side, top and underside views."""
import json, os, sys
import numpy as np
from scipy.ndimage import gaussian_filter, zoom
from draw import Canvas, SS, cloud, jpg, rgb
from pack import pack, read

class View:
    """One view on the picture, drawn in metres: h across (nose to the left), v down."""
    def __init__(s, C, r): s.C, s.r = C, r; s.dn = -1 if r.get("down") else 1; s.fl = -1 if r.get("flip") else 1
    def p(s, h, v): r = s.r; return r["x"] + 1 + (r["h0"] - h) * s.fl * r["k"] * (r["w"] - 2) / r["w"], r["y"] + 1 + (r["v0"] - v) * s.dn * r["k"] * (r["h"] - 2) / r["h"]
    def grid(s):
        r = s.r; H, W = r["h"] * SS, r["w"] * SS; return (r["h0"] - s.fl * np.arange(W) / SS / r["k"])[None, :].repeat(H, 0), (r["v0"] - s.dn * np.arange(H) / SS / r["k"])[:, None].repeat(W, 1)
    def put(s, a): s.C.put(s.r["x"], s.r["y"], a)
    def rough(s, ro, me=None):
        for im, a in ((s.C.ro, ro), (s.C.me, me)):
            if a is not None: im.paste(__import__("PIL.Image", fromlist=["Image"]).fromarray(np.asarray(a).clip(0, 255).astype("uint8")), (s.r["x"] * SS, s.r["y"] * SS))
        s.C.pens()
    def line(s, pts, c, w=1, **k): s.C.line([s.p(*q) for q in pts], c, w, **k)
    def poly(s, pts, c=None, **k): s.C.poly([s.p(*q) for q in pts], c, **k)
    def seam(s, pts, c, w=.9, rivets=None):
        """A joint in the skin: dark line, lighter edge below it, and small fasteners alongside."""
        q = [s.p(*a) for a in pts]; s.C.line([(x + .8, y + .8) for x, y in q], tuple(min(255, int(v * 1.55)) for v in rgb(c)), .7); s.C.line(q, c, w, ro=165)
        if rivets:
            for side in (-1, 1): s.C.dots([(x + side * 3.2 * (abs(q[-1][1] - q[0][1]) > abs(q[-1][0] - q[0][0])), y + side * 3.2 * (abs(q[-1][1] - q[0][1]) <= abs(q[-1][0] - q[0][0]))) for x, y in q], rivets, .42, tuple(int(v * 1.18) for v in rgb(c)))
    def hatch(s, h, v, w, t, c, screws=True):
        """An access panel, w along and t across, with a screw in each corner."""
        a = [(h - w / 2, v - t / 2), (h + w / 2, v - t / 2), (h + w / 2, v + t / 2), (h - w / 2, v + t / 2)]; q = [s.p(*z) for z in a]; s.C.line(q + q[:1], c, .8, ro=165)
        if screws:
            for x, y in q: X, Y = s.p(h, v); s.C.disc(x + np.sign(X - x) * 2.6, y + np.sign(Y - y) * 2.6, .55, tuple(int(e * .8) for e in rgb(c)))

def lay(*steps):
    """Colours over one another: (colour, how much 0..1) with the first as the ground."""
    a = np.array(rgb(steps[0]), float)[None, None]
    for c, k in steps[1:]: a = a * (1 - k[..., None]) + np.array(rgb(c), float) * k[..., None]
    return a
def soft(d, w): return np.clip(d / w + .5, 0, 1)   # 0 on one side of an edge, 1 on the other, over w metres
def worn(rng, shape, amount=.05):
    h, w = shape; n = zoom(gaussian_filter(rng.standard_normal((h // 8 + 2, w // 8 + 2)), (3, 7)), 8, order=1)[:h, :w]; m = zoom(gaussian_filter(rng.standard_normal((h // 2 + 2, w // 2 + 2)), (1, 3)), 2, order=1)[:h, :w]
    return 1 + amount * (n / n.std() * .6 + m / m.std() * .35)
def spots(C, S, names):
    for i, (nm, ro, me) in enumerate(names): C.rect(S["x"] + i % S["cols"] * S["step"], S["y"] + i // S["cols"] * S["step"], S["step"] - 2, S["step"] - 2, (38, 41, 45) if nm == "ink" else (255, 255, 255), ro, me)
def tyre(C, r):
    C.rect(r["x"], r["y"], r["w"], r["h"], (34, 35, 37), 225)
    for k in (.2, .4, .6, .8): C.rect(r["x"], r["y"] + r["h"] * k - 1.2, r["w"], 2.4, (12, 12, 13), 245)
def rim(C, r, paint=(226, 229, 232)):
    x, y, w = r["x"], r["y"], r["w"]; c = w / 2; C.rect(x, y, w, w, (30, 31, 33), 200); C.disc(x + c, y + c, c * .97, paint, 80, 40); C.ring(x + c, y + c, c * .9, (120, 124, 130), 2.5); C.disc(x + c, y + c, c * .74, tuple(int(v * .86) for v in paint), 90, 60)
    for k in range(9): a = k / 9 * 2 * np.pi; C.disc(x + c + np.cos(a) * c * .56, y + c + np.sin(a) * c * .56, c * .115, (28, 29, 31), 180, 0)
    C.disc(x + c, y + c, c * .33, (150, 154, 160), 70, 220); C.disc(x + c, y + c, c * .2, (74, 78, 84), 100, 180)
    for k in range(6): a = k / 6 * 2 * np.pi; C.disc(x + c + np.cos(a) * c * .27, y + c + np.sin(a) * c * .27, c * .03, (30, 32, 35))
def weave(C, r, c, rng, step=3, amount=.1):
    H, W = r["h"] * SS, r["w"] * SS; y, x = np.mgrid[0:H, 0:W]; n = 1 + amount * (np.sin(x * np.pi / step) * np.sin(y * np.pi / step)) + .04 * gaussian_filter(rng.standard_normal((H, W)), 2) * 4
    C.put(r["x"], r["y"], np.array(rgb(c), float) * n[..., None]); C.rect(r["x"], r["y"], r["w"], r["h"], None, 232, 0)

def gltf(g, out, inn, src, extra, screen=.55):
    """The materials every rebuilt playne shares, plus its own (`extra`)."""
    (c, o), (ci, oi) = out.out(), inn.out()
    if os.environ.get("LOOK"): n = os.path.basename(src)[:-4]; c.save(f"{os.environ['LOOK']}/{n}-out.png"); ci.save(f"{os.environ['LOOK']}/{n}-in.png")
    t = [g.image(jpg(im, q), "image/jpeg") for im, q in ((c, 88), (o, 80), (ci, 90), (oi, 78))]
    solid = lambda a, b: dict(doubleSided=True, pbrMetallicRoughness=dict(baseColorTexture=dict(index=a), metallicRoughnessTexture=dict(index=b), metallicFactor=1, roughnessFactor=1))
    lamp = lambda c: dict(pbrMetallicRoughness=dict(baseColorFactor=[*c, 1], metallicFactor=0, roughnessFactor=.4), emissiveFactor=list(c))
    J, B = read(src)
    if not J.get("images"): J = dict(J, images=[dict(bufferView=0)]); B = b""   # (no stuck-on callsign: painted on instead)
    v = J["bufferViews"][J["images"][0]["bufferView"]]; i = g.image(B[v.get("byteOffset", 0):v.get("byteOffset", 0) + v["byteLength"]], "image/png") if B else 0
    return {"playne": solid(t[0], t[1]), "cabin": solid(t[2], t[3]), "display": dict(doubleSided=True, extensions={"KHR_materials_unlit": {}}, pbrMetallicRoughness=dict(baseColorTexture=dict(index=t[2]), baseColorFactor=[screen, screen, screen, 1], metallicFactor=0, roughnessFactor=1)),
            "navRed": lamp((1, .05, .05)), "navGreen": lamp((.1, 1, .3)), "white": lamp((1, 1, 1)), "callsign": dict(alphaMode="BLEND", doubleSided=False, pbrMetallicRoughness=dict(baseColorTexture=dict(index=i), metallicFactor=.1, roughnessFactor=.5)), **extra}
