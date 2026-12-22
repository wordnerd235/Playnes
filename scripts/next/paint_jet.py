"""Paints a rebuilt business jet (Test3): one picture for the outside, one for the inside.

    NEXT=1 OUT_DIR=/tmp/j node scripts/build-models.mjs latitude     (the shapes, shadows baked in)
    python3 scripts/next/paint_jet.py /tmp/j/latitude.glb out.glb    [LOOK=<folder>: saves the pictures too]

atlas.mjs says where things go, liveries.mjs how each playne is painted."""
import json, os, subprocess, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from draw import Canvas, SS, cloud, jpg, rgb, spline
from pack import pack
HERE = os.path.dirname(os.path.abspath(__file__)); src, dst = sys.argv[1:3]
I = json.load(open(src[:-4] + ".json")); L = I["livery"]; COL = L["colours"]
A = json.loads(subprocess.run(["node", "-e", f"import('{HERE}/atlas.mjs').then(m=>console.log(JSON.stringify(m)))"], capture_output=True, text=True, check=True).stdout)
OUT, IN = A["OUT"], A["IN"]; rng = np.random.default_rng(sum(map(ord, I["id"])))
def colour(c): return rgb(COL.get(c, c))
def mix(a, b, t): return tuple(int(x + (y - x) * t) for x, y in zip(rgb(a), rgb(b)))
BODY = rgb(COL["body"]); WING = (222, 225, 228); STEEL = (206, 210, 215)

def outside():
    C = Canvas(2048, 2048, BODY, 58); S = I["side"]; K = S["k"]; zN, zT = I["zNose"], I["zTail"]; LEN = zN - zT
    AZ = np.array([a[0] for a in I["arcs"]]); AY = np.array([[q[0] for q in a[1]] for a in I["arcs"]]); AS = np.array([[q[1] for q in a[1]] for a in I["arcs"]])
    top, bot = I["ref"]["top"], I["ref"]["bot"]
    def arc(z, y):   # how far round the hull that height is, there; past the crown or keel it carries on
        t = float(np.clip((AZ[0] - z) / .04, 0, len(AZ) - 1.001)); i = int(t); t -= i; Y, R = AY[i] * (1 - t) + AY[i + 1] * t, AS[i] * (1 - t) + AS[i + 1] * t
        return R[-1] + (y - Y[-1]) if y > Y[-1] else R[0] - (Y[0] - y) if y < Y[0] else np.interp(y, Y, R)
    def px(z, a, k): return (4 + (S["strips"][k]["z0"] - z) * K, (S["S"] + .02 - a) * K)
    H = (2 * S["S"] + .04) * K; tiles = [k for k in (0, 1) if S["strips"][k]["z0"] > -900]
    whole = C; part = {k: Canvas(2048, int(np.ceil(H)), BODY, 58) for k in tiles}
    def both(f):   # draws on both halves of the side, each on its own strip
        nonlocal C
        for k in tiles: C = part[k]; f(k)
        C = whole
    def path(pts, k, arcs=False): return [px(z, a if arcs else arc(z, a), k) for z, a in pts]
    zs = np.linspace(zN + .1, zT - .1, 420); T = lambda z: (zN - z) / LEN; Hh = lambda h: bot + h * (top - bot)
    from scipy.ndimage import gaussian_filter1d
    def smooth(q): return [(z, a) for (z, _), a in zip(q, gaussian_filter1d([arc(z, y) for z, y in q], 5, mode="nearest"))]
    up_ = lambda t: L.get("up", .09 if "belly" in L else 0) * (1 - np.clip((t - .55) / .3, 0, 1))
    def line(keys): f = spline(keys); return smooth([(z, Hh(float(f(T(z)) + up_(T(z))))) for z in zs])
    # --- colours: the painted belly (or hood), then the ribbons
    for key in ("belly", "hood"):
        if key in L:
            q = line(L[key]["line"]); far = -9 if key == "belly" else 9
            both(lambda k: C.poly(path(q, k, True) + [px(zs[-1], far, k), px(zs[0], far, k)], colour(L[key]["colour"]), 46))
    for rb in L.get("ribbons", []):
        f = spline(rb["line"]); w = rb["w"]; w = spline([(rb["line"][0][0], w[0]), (.45, w[1]), (1, w[2])]) if isinstance(w, list) else (lambda t, v=w: v)
        zz = [z for z in zs if T(z) >= rb["line"][0][0]]
        up = [(z, Hh(float(f(T(z)) + up_(T(z)) + w(T(z)) / 2))) for z in zz]; lo = [(z, Hh(float(f(T(z)) + up_(T(z)) - w(T(z)) / 2))) for z in zz]
        up, lo = smooth(up), smooth(lo); both(lambda k: C.poly(path(up, k, True) + path(lo, k, True)[::-1], colour(rb["colour"]), 40))
    # --- skin joints: rings round the hull, long joints along it, rows of rivets
    img = lambda x, y: np.asarray(C.col.getpixel((int(np.clip(x * SS, 0, C.w * SS - 1)), int(np.clip(y * SS, 0, C.h * SS - 1)))))
    def joint(pts, k, w=.9, dots=True):   # darker than whatever paint it crosses
        q = path(pts, k, True)
        for a, b in zip(q, q[1:]):
            c = img((a[0] + b[0]) / 2, (a[1] + b[1]) / 2); C.line([a, b], tuple((c * (.80 if c.sum() > 380 else 1.35) + (0 if c.sum() > 380 else 10)).astype(int).clip(0, 255)), w, ro=130)
    amax = S["S"]; rings = [zN - .55] + list(np.arange(zN - .55 - 1.35, zT + .5, -1.95)); wins = I["windows"]
    clear = lambda z: not any(w["z0"] - .05 < z < w["z1"] + .05 for w in wins)
    for z in rings:
        while not clear(z): z -= .06
        both(lambda k: joint([(z, a) for a in np.linspace(-amax, amax, 40)], k, .9))
    for h in (.93, .30, .06):
        q = [(z, arc(z, Hh(h))) for z in np.linspace(rings[1], zT + 1.2, 90)]; both(lambda k: joint(q, k, .7))
    # --- hatches and small things: baggage door, service panels, static ports, drains
    def hatch(z0, z1, y0, y1, r=.05):
        pts = []; a0, a1 = arc((z0 + z1) / 2, y0), arc((z0 + z1) / 2, y1)
        for cz, ca, s in ((z1 - r, a1 - r, 0), (z0 + r, a1 - r, 1), (z0 + r, a0 + r, 2), (z1 - r, a0 + r, 3)): pts += [(cz + r * np.cos((s + t) * np.pi / 2), ca + r * np.sin((s + t) * np.pi / 2)) for t in np.linspace(0, 1, 6)]
        both(lambda k: joint(pts + pts[:1], k, 1.0))
        both(lambda k: C.rect(*(np.array(px(z1 - .06, a0 + .5 * (a1 - a0), k)) - (0, 1.5)), 5, 3, (150, 155, 160), 90, 200))
    d = L.get("bay", True); zc = zT + LEN * .2
    hatch(zc - .35, zc + .4, Hh(.62), Hh(.92)); hatch(zN - 1.5, zN - .95, Hh(.12), Hh(.30), .04); hatch(rings[2] - 1.0, rings[2] - .7, Hh(.10), Hh(.2), .03)
    for z, h in ((zN - 1.15, .33), (zN - 1.27, .33), (zN - 1.21, .28)): both(lambda k: (C.disc(*px(z, arc(z, Hh(h)), k), .035 * K, (196, 200, 204), 70, 200), C.disc(*px(z, arc(z, Hh(h)), k), .008 * K, (30, 32, 34))))
    # --- windows: a polished rim and a dark seal; the cockpit's glass has a wide dark frame
    def rrect(w, g):
        z0, z1, a0, a1, r = w["z0"] - g, w["z1"] + g, w["a0"] - g, w["a1"] + g, w["r"] + g; p = []
        r = min(r, (z1 - z0) / 2 - 1e-3, (a1 - a0) / 2 - 1e-3)
        for cz, ca, s in ((z1 - r, a1 - r, 0), (z0 + r, a1 - r, 1), (z0 + r, a0 + r, 2), (z1 - r, a0 + r, 3)): p += [(cz + r * np.cos((s + t) * np.pi / 2), ca + r * np.sin((s + t) * np.pi / 2)) for t in np.linspace(0, 1, 10)]
        return p
    for w in wins:
        for g, c, ro, me in {"cabin": [(.034, (188, 192, 197), 70, 150), (.02, (222, 225, 228), 50, 210), (.008, (36, 38, 41), 200, 0)], "cockpit": [(.07, (150, 155, 160), 90, 120), (.062, (40, 42, 46), 170, 0)], "door": []}[w["kind"]]:
            if c: both(lambda k: C.poly(path(rrect(w, g), k, True), c, ro, me))
        if w["kind"] == "door":
            q = rrect(w, 0); both(lambda k: C.line(path(q + q[:1], k, True), (92, 96, 102), 2, 200))
    def grow(p, g):
        q = np.array(p); m = q.mean(0); v = q - m; return (m + v * (1 + g / np.linalg.norm(v, axis=1, keepdims=True))).tolist()
    for p in I["panes"]:
        both(lambda k: C.poly(path(grow(p, .085), k, True), (150, 155, 160), 90, 120)); 
    for p in I["panes"]:
        both(lambda k: C.poly(path(grow(p, .076), k, True), (38, 40, 44), 170, 0))
        for g in (.045,): both(lambda k: C.dots(path(grow(p, g) + grow(p, g)[:1], k, True), 5, .5, (66, 69, 74)))
    # --- a little dirt low down behind the wing and gear
    def dirt(h, w):
        y = np.linspace(S["S"], -S["S"], h)[:, None]; d = np.clip((-y - .55 * S["S"]) / (.45 * S["S"]), 0, 1) * (.4 + .6 * cloud(rng, h, w, 60)); return 1 - .10 * d[..., None] * np.array([.8, .95, 1.1])
    for k in tiles:
        P = part[k]; P.shade(0, 0, 2048, P.h, dirt)
        for a, b in ((C.col, P.col), (C.ro, P.ro), (C.me, P.me)): a.paste(b, (0, S["strips"][k]["y"] * SS))
    C.pens()

    # --- wings: grey paint, a polished front edge, skin joints, the flap and aileron gaps
    W = I["wing"]; XE = W["XE"]; f_ = lambda x: x / XE
    for r_, topside in ((OUT["wingT"], 1), (OUT["wingB"], 0)):
        X = lambda x: 1.5 + x / XE * (r_["w"] - 3); Y = lambda c: r_["y"] + 1.5 + c * (r_["h"] - 3)
        C.rect(r_["x"], r_["y"], r_["w"], r_["h"], WING, 78); le = .045 if topside else .055
        for c in (.13, .3, .5): C.seam([(0, Y(c)), (2048, Y(c))], .8, (182, 186, 191))
        for x in np.arange(W["hull"] + .5, XE - .3, 1.15): C.seam([(X(x), Y(le)), (X(x), Y(W["fcut"] - .01))], .8, (184, 188, 193)); C.dots([(X(x) + 3, Y(le + .02)), (X(x) + 3, Y(W["fcut"] - .03))], 5, .4, (196, 200, 204))
        for c in (.115, .315): C.dots([(0, Y(c)), (2048, Y(c))], 6, .4, (200, 203, 207))
        C.rect(0, Y(0) - 2, 2048, r_["h"] * le + 2, STEEL, 40, 255); C.line([(0, Y(le)), (2048, Y(le))], (150, 154, 159), .8)
        for x in np.arange(1.2, XE, 2.1): C.line([(X(x), Y(0)), (X(x), Y(le))], (165, 169, 174), .8)
        for rng_, cut in ((W["flap"], W["fcut"]), (W["aileron"], W["acut"])):
            x0, x1 = rng_
            C.line([(X(x0), Y(cut)), (X(x1), Y(cut))], (84, 88, 94), 2.2, 200)
            for x in (x0, x1): C.line([(X(x), Y(cut)), (X(x), Y(1))], (84, 88, 94), 2.4 if r_["w"] / XE > 100 else 2, 200)
            C.line([(X(x0), Y(cut + .045)), (X(x1), Y(cut + .045))], (196, 200, 204), .8)
        if topside:   # fuel cap, wing walk by the hull, no-step line, vortex generators' shadow row
            C.disc(X(XE * .62), Y(.27), 4.5, (150, 154, 159), 70, 230); C.ring(X(XE * .62), Y(.27), 6.5, (176, 60, 60), .8); C.text(X(XE * .62) + 9, Y(.27), "JET A", 4, (120, 124, 130), "SemiBold", "lm")
            x0, x1 = X(W["hull"] * .9), X(W["flap"][0] + .55); C.rect(x0, Y(.16), x1 - x0, Y(.66) - Y(.16), (176, 180, 184), 235)
            C.line([(X(W["flap"][0]), Y(W["fcut"] - .02)), (X(W["aileron"][1]), Y(W["fcut"] - .02))], (196, 84, 84), .7)
        else:
            for x in np.arange(W["hull"] + .9, XE * .85, 1.3): C.disc(X(x), Y(.4), 5, (206, 210, 214)); C.ring(X(x), Y(.4), 5, (170, 174, 179), .7)
        # the wing tip in the playne's colour
        tip = L.get("winglet", {}).get("colour", "body")
        if W["XE"] > W["XT"] or not L.get("winglet"): C.rect(X(XE * .955), Y(le), 2048 - X(XE * .955), Y(1) - Y(le) + 2, colour(tip), 50)
        C.shade(0, r_["y"], 2048, r_["h"], lambda h, w: 1 - .05 * cloud(rng, h, w, 90))
    # --- fin and rudder: slanted bands, ribs
    r_ = OUT["fin"]; X = lambda c: r_["x"] + 1.5 + c * (r_["w"] - 3); Y = lambda t: r_["y"] + 1.5 + (1 - t) * (r_["h"] - 3); F = I["fin"]
    C.rect(r_["x"], r_["y"], r_["w"], r_["h"], colour(L["fin"]["colour"]), 48); sl = .16
    keep = [(im, im.crop((0, 0, r_["w"] * SS + 40, r_["y"] * SS))) for im in (C.col, C.ro, C.me)]   # (a slanted band runs off the fin's place, onto the wing's)
    for c, a, b in L["fin"].get("bands", []): C.poly([(X(-.02), Y(a - sl / 2)), (X(1.02), Y(a + sl / 2)), (X(1.02), Y(b + sl / 2)), (X(-.02), Y(b - sl / 2))], colour(c), 44)
    for im, was in keep: im.paste(was, (0, 0))
    C.dc.rectangle([r_["x"] * SS, (r_["y"] + r_["h"]) * SS, (r_["x"] + r_["w"]) * SS, (r_["y"] + r_["h"] + 4) * SS], fill=BODY)
    def soft(pts, w=.8):
        for a, b in zip(pts, pts[1:]):
            n = 24
            for i in range(n):
                p, q = [(a[j] + (b[j] - a[j]) * i / n) for j in (0, 1)], [(a[j] + (b[j] - a[j]) * (i + 1) / n) for j in (0, 1)]; c = img((p[0] + q[0]) / 2, (p[1] + q[1]) / 2); C.line([p, q], tuple((c * (.82 if c.sum() > 380 else 1.3) + (0 if c.sum() > 380 else 10)).astype(int).clip(0, 255)), w, ro=130)
    for t in (.2, .4, .6, .8): soft([(X(.04), Y(t)), (X(.99), Y(t))])
    for c in (.28, .5): soft([(X(c), Y(0)), (X(c), Y(1))])
    C.rect(r_["x"], r_["y"], r_["w"] * .02, r_["h"], STEEL, 60, 235); C.line([(X(1 - F["rudder"]), Y(0)), (X(1 - F["rudder"]), Y(1))], (70, 74, 80), 2, 200)
    # --- tailplane
    r_ = OUT["tailplane"]; X = lambda t: r_["x"] + 1.5 + t * (r_["w"] - 3); Y = lambda c: r_["y"] + 1.5 + c * (r_["h"] - 3); e = I["tailplane"]["elevator"]
    C.rect(r_["x"], r_["y"], r_["w"], r_["h"], mix(BODY, WING, .4), 62)
    for t in (.25, .5, .75): soft([(X(t), Y(.05)), (X(t), Y(1 - e))])
    soft([(X(0), Y(.3)), (X(1), Y(.3))]); C.rect(r_["x"], r_["y"], r_["w"], r_["h"] * .055, STEEL, 40, 255); C.line([(X(0), Y(1 - e)), (X(1), Y(1 - e))], (84, 88, 94), 1.8, 200)
    # --- engine covers: polished lip, joints, latches, a stencilled ring by the intake
    r_ = OUT["nacelle"]; X = lambda a: r_["x"] + 1.5 + a * (r_["w"] - 3); Y = lambda b: r_["y"] + 1.5 + b * (r_["h"] - 3); n = L.get("nacelle", {"colour": "body"})
    C.rect(r_["x"], r_["y"], r_["w"], r_["h"], colour(n["colour"]), 48)
    for c, a, b in n.get("bands", []): C.rect(X(0), Y(a), r_["w"] - 3, Y(b) - Y(a), colour(c), 44)
    for a in (.17, .42, .74, .9): soft([(X(a), Y(0)), (X(a), Y(1))], 1)
    for b in (.12, .88): soft([(X(.17), Y(b)), (X(.9), Y(b))], .9)
    for a in np.linspace(.2, .7, 6): C.rect(X(a) - 3, Y(.86), 7, 4, (160, 164, 169), 80, 220); C.rect(X(a) - 3, Y(.13), 7, 4, (160, 164, 169), 80, 220)
    C.rect(X(0) - 2, r_["y"], r_["w"] * .062, r_["h"], (222, 225, 229), 24, 255); C.line([(X(.06), Y(0)), (X(.06), Y(1))], (140, 144, 150), 1); C.line([(X(.16), Y(0)), (X(.16), Y(1))], (178, 40, 44), 1.2)
    C.rect(X(.955), r_["y"], r_["w"] - (X(.955) - r_["x"]), r_["h"], (168, 166, 163), 95, 220)
    # --- winglet, exhaust, fan, wheel, tyre, propeller blade
    r_ = OUT["winglet"]; c = L.get("winglet", {}).get("colour", "body"); C.rect(r_["x"], r_["y"], r_["w"], r_["h"], colour(c), 48); a2 = "accent" if c != "accent" else "stripe"
    if c != "body": C.poly([(r_["x"], r_["y"] + r_["h"] * .70), (r_["x"] + r_["w"], r_["y"] + r_["h"] * .52), (r_["x"] + r_["w"], r_["y"] + r_["h"] * .60), (r_["x"], r_["y"] + r_["h"] * .78)], colour(a2), 44)
    C.rect(r_["x"], r_["y"], r_["w"] * .06, r_["h"], STEEL, 40, 255)
    r_ = OUT["hot"]; yy = np.linspace(0, 1, r_["h"] * SS)[:, None]; g = cloud(rng, r_["h"] * SS, r_["w"] * SS, 24)[..., None]
    base = np.stack([np.interp(yy[:, 0], [0, .3, .6, .8, 1], v) for v in ([150, 146, 128, 104, 84], [146, 136, 112, 92, 78], [140, 122, 100, 90, 78])], 1)[:, None, :]; C.put(r_["x"], r_["y"], base * (.92 + .16 * g)); C.rect(r_["x"], r_["y"], r_["w"], r_["h"], None, 100, 235)
    r_ = OUT["fan"]; h = r_["w"] * SS; yv, xv = np.mgrid[0:h, 0:h] / h * 2 - 1; rr = np.hypot(xv, yv); th = np.arctan2(yv, xv); wv = .5 + .5 * np.sin((th + rr * 1.1) * 44)
    C.put(r_["x"], r_["y"], ((16 + 26 * wv * np.clip(rr * 1.4, 0, 1))[..., None] * np.array([1, 1.02, 1.06]))); C.rect(r_["x"], r_["y"], r_["w"], r_["h"], None, 170, 0)
    r_ = OUT["hub"]; cx, cy = r_["x"] + 64, r_["y"] + 64; C.rect(r_["x"], r_["y"], 128, 128, (200, 204, 209), 70, 235); C.disc(cx, cy, 63, (196, 200, 205))
    for k in range(260):   # a white swirl, as painted on real engines' hubs
        t = k / 260; a = t * 5.2; C.disc(cx + np.cos(a) * t * 52, cy + np.sin(a) * t * 52, 2 + 4.5 * t, (250, 250, 250), 110, 0)
    r_ = OUT["tread"]; C.rect(r_["x"], r_["y"], 128, 64, (30, 31, 33), 225)
    for y in (14, 25, 37, 48): C.rect(r_["x"], r_["y"] + y, 128, 2.4, (12, 12, 13), 245)
    r_ = OUT["blade"]; C.rect(r_["x"], r_["y"], 80, 256, (38, 40, 43), 110); C.rect(r_["x"], r_["y"], 80, 20, (236, 236, 232), 100); C.rect(r_["x"], r_["y"] + 34, 80, 7, (200, 40, 40), 100); C.rect(r_["x"], r_["y"], 9, 200, (176, 180, 184), 70, 230)
    spots(C, OUT["swatches"], A["OUT_SPOTS"]); return C
def spots(C, S, names):
    for i, (nm, ro, me) in enumerate(names): C.rect(S["x"] + i % S["cols"] * S["step"], S["y"] + i // S["cols"] * S["step"], S["step"] - 2, S["step"] - 2, (38, 41, 45) if nm == "ink" else (255, 255, 255), ro, me)

def materials(g):
    c, o = outside().out(); ci, oi = inside().out()
    if os.environ.get("LOOK"): c.save(f"{os.environ['LOOK']}/{I['id']}-out.png"); ci.save(f"{os.environ['LOOK']}/{I['id']}-in.png")
    t = [g.image(jpg(im, q), "image/jpeg") for im, q in ((c, 88), (o, 80), (ci, 88), (oi, 78))]
    solid = lambda a, b: dict(doubleSided=True, pbrMetallicRoughness=dict(baseColorTexture=dict(index=a), metallicRoughnessTexture=dict(index=b), metallicFactor=1, roughnessFactor=1))
    plain = lambda c, ro, em=None: dict(pbrMetallicRoughness=dict(baseColorFactor=[*c, 1], metallicFactor=0, roughnessFactor=ro), **({"emissiveFactor": em} if em else {}))
    return {"playne": solid(t[0], t[1]), "cabin": solid(t[2], t[3]), "display": dict(doubleSided=True, extensions={"KHR_materials_unlit": {}}, pbrMetallicRoughness=dict(baseColorTexture=dict(index=t[2]), baseColorFactor=[.4, .4, .4, 1], metallicFactor=0, roughnessFactor=1)),
            "cabinGlass": dict(doubleSided=True, alphaMode="BLEND", pbrMetallicRoughness=dict(baseColorFactor=[.10, .14, .18, .62], metallicFactor=.55, roughnessFactor=.04)),
            "propBlur": dict(doubleSided=True, alphaMode="BLEND", pbrMetallicRoughness=dict(baseColorFactor=[1, 1, 1, .15], metallicFactor=0, roughnessFactor=.6)),
            "navRed": plain([1, .1, .1], .4, [1, .05, .05]), "navGreen": plain([.1, 1, .3], .4, [.1, 1, .3]), "white": plain([1, 1, 1], .4, [1, 1, 1]), "callsign": callsign(g)}
def callsign(g):
    from pack import read
    J, B = read(src); v = J["bufferViews"][J["images"][0]["bufferView"]]; i = g.image(B[v.get("byteOffset", 0):v.get("byteOffset", 0) + v["byteLength"]], "image/png")
    return dict(alphaMode="BLEND", doubleSided=False, pbrMetallicRoughness=dict(baseColorTexture=dict(index=i), metallicFactor=.1, roughnessFactor=.4))
from cabin_paint import paint_inside
def inside(): return paint_inside(I, A, rng, spots)
if __name__ == "__main__":
    n, tris, draws = pack(src, dst, materials); print(f"{I['id']}: {n // 1024} KB, {tris} triangles, {draws} draws")
