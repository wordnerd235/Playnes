"""Paints Test3's stunt biplane: navy, orange and cream, sunbursts on top of the wings and tail, checks underneath (so you can
always tell which way up it is), and both open cockpits.
    python3 scripts/next/paint_s2b.py <unpainted s2b.glb> <out.glb>     [LOOK=<folder>: saves the pictures too]"""
import json, os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from PIL import Image, ImageDraw
from mil_paint import *
from draw import font
from cabin_paint import Box, W_, Y_
src, dst = sys.argv[1:3]; I = json.load(open(src[:-4] + ".json")); OUT, IN = I["OUT"], I["IN"]; rng = np.random.default_rng(22)
NAVY, TRIM, CREAM = (rgb(I["livery"][k]) for k in ("body", "stripe", "accent")); JOIN = (12, 26, 54); PALE = (214, 206, 186); GLOSS = 52

def words(C, v, h, y, t, size, colour, flip, w="Black", slant=.0, back=None):
    """Writing on a side view, its middle at (h along, y up) metres; `flip` for the picture of the right side, which is laid on mirrored."""
    px = size * v.r["k"] * SS; f = font(px / SS / .727, w); m = ImageDraw.Draw(Image.new("L", (8, 8))).textbbox((0, 0), t, font=f); W, H = m[2] - m[0] + 40, m[3] - m[1] + 40
    im = Image.new("L", (W, H), 0); ImageDraw.Draw(im).text((20 - m[0], 20 - m[1]), t, fill=255, font=f)
    if slant: im = im.transform((W + int(H * slant), H), Image.AFFINE, (1, slant, -H * slant, 0, 1, 0), Image.BICUBIC)
    if flip: im = im.transpose(Image.FLIP_LEFT_RIGHT)
    x, q = v.p(h, y); at = (int(x * SS - im.width / 2), int(q * SS - im.height / 2)); C.col.paste(colour, at, im); C.pens()

def rays(v, origin, n, reach, edge=.012, turn=0.0):
    """A sunburst: bars of cream spreading from a point over the navy, each with a thin orange edge. Angles from straight back, 0..180."""
    h0, x0 = origin
    for i in range(n):
        a, b = (np.radians(turn + (180 - 2 * turn) * (i + k) / n) for k in (.0, .52)); far = lambda q, r: (h0 - np.cos(q) * r, x0 + np.sin(q) * r)
        e = edge; v.poly([(h0, x0), far(a - e, reach), far(b + e, reach)], TRIM, ro=GLOSS); v.poly([(h0, x0), far(a, reach), far(b, reach)], CREAM, ro=GLOSS)

def cloth(C, r, ribs, k, amount=.05):
    """Cloth over ribs: a soft light and dark band at each rib (pixels across)."""
    def f(H, W):
        y = np.arange(H)[:, None] / SS; g = np.ones((H, W)); u = np.zeros_like(y, float)
        for x in ribs: d = (y - x * k) / (.018 * k); u += np.exp(-d * d)
        return g * (1 - amount * .55 * np.minimum(u, 1)) * (1 + .012 * np.sin(y / (.09 * k)))
    C.shade(r["x"], r["y"], r["w"], r["h"], f)

class Only:
    """Whatever is drawn inside `with Only(C, r)` stays within r."""
    def __init__(s, C, r): s.C, s.b = C, tuple(int(v * SS) for v in (r["x"], r["y"], r["x"] + r["w"], r["y"] + r["h"]))
    def __enter__(s): s.old = [i.copy() for i in (s.C.col, s.C.ro, s.C.me)]
    def __exit__(s, *e):
        for o, n in zip(s.old, (s.C.col, s.C.ro, s.C.me)): o.paste(n.crop(s.b), s.b[:2])
        s.C.col, s.C.ro, s.C.me = s.old; s.C.pens()

def outside():
    C = Canvas(2048, 2048, NAVY, GLOSS); mk = lambda n: View(C, OUT[n]); L, R, top, bot = (mk(k) for k in ("sideL", "sideR", "top", "bot"))
    TOP = lambda z: np.interp(z, [-3.9, -3.6, -3.2, -2.7, -2.2, -1.8, -.9, 0, .34, .6, .86, .98, 1.05, 1.1], [1.36, 1.376, 1.414, 1.484, 1.552, 1.582, 1.566, 1.592, 1.598, 1.59, 1.572, 1.548, 1.512, 1.4])
    # --- the body: a long flash that starts at the nose and opens toward the tail, orange over cream
    zs = np.linspace(1.14, -4.1, 120); mid = lambda z: np.interp(z, [-4, -3, -2, -1, 0, .5, .8, 1.14], [1.205, 1.16, 1.12, 1.11, 1.15, 1.2, 1.2, 1.2]); half = lambda z: np.interp(z, [-4, -3, -2, -1, 0, .34, .5, .7, .9, 1.02, 1.14], [.16, .15, .125, .095, .062, .05, .055, .12, .26, .5, .6])
    for v, flip in ((L, 0), (R, 1)):
        for c, k, d in ((TRIM, 1.0, 0), (NAVY, .74, .0), (CREAM, .58, .0)): v.poly([(z, mid(z) + half(z) * k) for z in zs] + [(z, mid(z) - half(z) * k) for z in zs[::-1]], c, ro=GLOSS)
        v.poly([(z, mid(z) - half(z) * 1.45) for z in zs[14:]] + [(z, mid(z) - half(z) * 1.2) for z in zs[:13:-1]], CREAM, ro=GLOSS)
        # the nose bowl: orange, with a cream edge
        v.poly([(1.14, .4), (1.14, 2), (.985, 2), (.985, .4)], TRIM, ro=GLOSS); v.line([(.985, .5), (.985, 1.62)], CREAM, 3.2)
        # joints: engine cover, its louvres and door; the metal side panels with their rows of screws; the cloth begins behind
        for z in (.62, .34): v.seam([(z, .62), (z, 1.62)], JOIN, 1.1, 8)
        v.seam([(.985, 1.2), (.34, 1.24)], JOIN, .9, 9); v.seam([(.34, 1.4), (-1.95, 1.4)], JOIN, .9, 11); v.seam([(.34, .84), (-1.95, .85)], JOIN, .9, 11); v.seam([(-.44, .62), (-.44, 1.4)], JOIN, .9, 9); v.seam([(-1.95, .68), (-1.95, 1.58)], JOIN, 1, 9); v.seam([(-1.2, .62), (-1.2, 1.4)], JOIN, .9, 9)
        for i in range(7): x, y = v.p(.56 - i * .03, .97); C.rect(x - 2.6, y - 19, 5.2, 38, (10, 16, 30), 150, r=2.4); C.rect(x - 2.6, y - 19, 1.6, 38, tuple(int(c * 1.5) for c in NAVY), GLOSS, r=1)
        x, y = v.p(.47, 1.45); C.frame(x - 20, y - 13, 40, 26, JOIN, 1.2, 4); C.disc(x, y + 7, 2.2, (170, 176, 184), 90, 200)
        for z, y_ in ((-2.35, .93), (-3.05, 1.02), (-3.5, 1.1)): x, y = v.p(z, y_); C.ring(x, y, 11, JOIN, 1.1)
        words(C, v, -2.62, 1.135, "PLAYNE123", .118, NAVY, flip); words(C, v, -1.36, 1.452, "PLAYNES", .052, CREAM, flip, "Black", .25)
        # fuel filler, warning by the step, and the little arrow that says where to lift
        x, y = v.p(.17, 1.545); C.disc(x, y, 9, (176, 181, 186), 80, 220); C.ring(x, y, 9, JOIN, 1)
    # --- its back and belly
    for v in (top, bot):
        for z in (.62, .34, -1.95): v.seam([(z, 0), (z, .42)], JOIN, 1, 8)
        v.poly([(1.14, 0), (1.14, .42), (.985, .42), (.985, 0)], TRIM, ro=GLOSS); v.line([(.985, 0), (.985, .42)], CREAM, 3.2)
    top.poly([(.985, 0), (.985, .2), (.34, .075), (-.03, .05), (-.03, 0)], CREAM, ro=GLOSS); top.line([(.985, .2), (.34, .075), (-.03, .05)], TRIM, 3); top.poly([(-1.74, 0), (-1.74, .09), (-3.1, .03), (-3.1, 0)], CREAM, ro=GLOSS); top.line([(-1.74, .09), (-3.1, .03)], TRIM, 3)
    for z in np.arange(.9, .4, -.1): x, y = bot.p(z, .22); C.rect(x - 5, y - 22, 10, 44, (12, 16, 24), 170, r=4)
    bot.poly([(.56, .12), (.56, .29), (-.5, .33), (-.5, .16)], None); g = OUT["bot"]
    C.shade(g["x"], g["y"], g["w"], g["h"], lambda H, W: 1 - .34 * np.exp(-((np.arange(H)[:, None] / SS / KB - .2) / .07) ** 2) * np.clip((np.arange(W)[None, :] / SS / KB - .6) / .25, 0, 1) * np.exp(-np.clip(np.arange(W)[None, :] / SS / KB - .7, 0, 9) / .9))   # (soot behind the pipes)
    # --- wings: a sunburst on top, checks underneath
    ribs = np.arange(.3, 3.05, .235)
    for n, o, w in (("uT", (-.34, 0), "U"), ("lT", (-.55, .05), "L")):
        v = mk(n); r = OUT[n]
        with Only(C, r):
            C.rect(r["x"], r["y"], r["w"], r["h"], NAVY, GLOSS); rays(v, o, 9, 4, turn=-4 if n == "uT" else -2); cloth(C, r, ribs, r["k"])
    for n in ("uB", "lB"):
        v = mk(n); r = OUT[n]
        with Only(C, r):
            C.rect(r["x"], r["y"], r["w"], r["h"], CREAM, GLOSS); s = .34
            for i in range(-1, 12):
                for j in range(-8, 2):
                    if (i + j) % 2 == 0: v.poly([(j * s, i * s + .1), (j * s + s, i * s + .1), (j * s + s, i * s + s + .1), (j * s, i * s + s + .1)], NAVY, ro=GLOSS)
            v.poly([(1, 2.66), (-2, 2.66), (-2, 3.2), (1, 3.2)], TRIM, ro=GLOSS); v.line([(1, 2.66), (-2, 2.66)], CREAM, 3); cloth(C, r, ribs, r["k"])
    # tapes round the ailerons, hinges, drain eyes
    for n, w in (("uT", "U"), ("uB", "U"), ("lT", "L"), ("lB", "L")):
        v = mk(n); q = I[w]; a0, a1 = I["ail"][w]; z = lambda x, c: np.interp(x, q["x"], q["le"]) + (np.interp(x, q["x"], q["te"]) - np.interp(x, q["x"], q["le"])) * c
        v.line([(z(x, .1), x) for x in np.linspace(.1, q["half"] - .25, 30)], tuple(int(c * .9) for c in (PALE if n[1] == "B" else (70, 84, 112))), .8); v.line([(z(x, .655), x) for x in np.linspace(a0, a1, 20)], JOIN, .8)
        for x in np.linspace(a0 + .12, a1 - .12, 3): p = v.p(z(x, .74), x); C.rect(p[0] - 7, p[1] - 3, 14, 6, (150, 156, 164), 90, 200, r=1)
        if n[1] == "B": [C.disc(*v.p(z(x, .96), x), 1.8, (120, 124, 130)) for x in ribs if x < q["half"] - .2]
    # --- the tail: the same sunburst, and rudder stripes
    v = mk("tail"); r = OUT["tail"]
    with Only(C, r): C.rect(r["x"], r["y"], r["w"], r["h"], NAVY, GLOSS); rays(v, (-3.2, 0), 7, 2.2, turn=-3); cloth(C, r, np.arange(.15, 1.3, .19), r["k"], .04)
    v = mk("fin"); r = OUT["fin"]
    with Only(C, r):
        C.rect(r["x"], r["y"], r["w"], r["h"], NAVY, GLOSS)
        v.poly([(-3.92, .9), (-3.92, 2.1), (-4.5, 2.1), (-4.5, .9)], CREAM, ro=GLOSS)
        for k in range(7):
            y = 1.0 + k * .155
            if k % 2: v.poly([(-3.92, y), (-3.92, y + .155), (-4.5, y + .155), (-4.5, y)], TRIM if k % 4 == 1 else NAVY, ro=GLOSS)
        v.line([(-3.915, .9), (-3.915, 2.1)], JOIN, 1.4); v.poly([(-3.0, 1.44), (-3.4, 1.56), (-3.89, 1.87), (-3.89, 1.79), (-3.42, 1.5), (-3.0, 1.41)], TRIM, ro=GLOSS); v.poly([(-3.1, 1.41), (-3.44, 1.475), (-3.89, 1.755), (-3.89, 1.7), (-3.5, 1.45)], CREAM, ro=GLOSS)
        for y in (1.12, 1.5, 1.86): x, q = v.p(-3.91, y); C.rect(x - 7, q - 3, 14, 6, (150, 156, 164), 90, 200, r=1)
    # --- wheel covers, legs, struts, spinner, nose, propeller
    v = mk("pant"); r = OUT["pant"]
    with Only(C, r):
        C.rect(r["x"], r["y"], r["w"], r["h"], NAVY, GLOSS); v.poly([(.33, 0), (.33, .4), (.19, .4), (.14, .22), (.19, 0)], TRIM, ro=GLOSS); v.line([(.19, .4), (.14, .22), (.19, 0)], CREAM, 3); v.poly([(.12, .245), (-.66, .205), (-.66, .225), (.1, .3)], CREAM, ro=GLOSS); v.poly([(.1, .2), (-.66, .19), (-.66, .198), (.12, .225)], TRIM, ro=GLOSS); v.seam([(0, .08), (0, .37)], JOIN, .9, 8)
        for a, b in ((.03, .19), (-.03, .19)): C.disc(*v.p(a, b), 2, (170, 176, 184), 90, 200)
    r = OUT["leg"]; b = Box(C, r); b.rect(0, 0, 1, 1, NAVY, ro=GLOSS); b.line([(0, .1), (1, .1)], TRIM, 3)
    r = OUT["strut"]; b = Box(C, r); b.rect(0, 0, 1, 1, NAVY, ro=GLOSS); [b.rect(0, y, 1, y + h, c, ro=GLOSS) for y, h, c in ((.38, .24, TRIM), (.41, .18, CREAM), (.47, .06, NAVY))]
    r = OUT["spin"]; b = Box(C, r); b.rect(0, 0, 1, 1, CREAM, ro=40)
    x, y = r["x"] + r["w"] / 2, r["y"] + r["h"] / 2
    for k in range(200): a = k / 200; q = a * 2 * np.pi * 1.5; [C.disc(x + np.cos(q + t) * a * 64, y + np.sin(q + t) * a * 64, 1.5 + a * 15, NAVY, GLOSS) for t in (0, np.pi)]   # (the spiral that shows it is turning)
    C.disc(x, y, 7, TRIM); C.ring(x, y, 61, TRIM, 5)
    r = OUT["face"]; C.rect(r["x"], r["y"], r["w"], r["h"], TRIM, GLOSS)
    r = OUT["blade"]; C.rect(r["x"], r["y"], r["w"], r["h"], (30, 32, 35), 120); [C.rect(r["x"], r["y"] + y_, r["w"], h_, c, 110) for y_, h_, c in ((0, 9, CREAM), (9, 9, TRIM), (18, 9, CREAM))]
    r = OUT["pad"]; C.rect(r["x"], r["y"], r["w"], r["h"], (26, 27, 29), 240); a = rng.normal(0, 1, (r["h"] * SS, r["w"] * SS)); C.shade(r["x"], r["y"], r["w"], r["h"], lambda H, W: 1 + .22 * gaussian_filter(a, .8)[:H, :W]); C.frame(r["x"], r["y"], r["w"], r["h"], (70, 72, 76), 2)
    tyre(C, OUT["tread"]); rim(C, OUT["hub"], CREAM); spots(C, OUT["swatches"], I["SPOTS"]); s = OUT["swatches"]; C.rect(s["x"], s["y"], s["step"] - 1, s["step"] - 1, NAVY, GLOSS); return C   # ("paint": the ends and gaps of the wings)
KB = OUT["bot"]["k"]

def inside():
    C = Canvas(*IN["size"], (62, 66, 69), 150); BK, SUB = (27, 28, 30), (20, 21, 23)
    def dial(x, y, R, text, hand, n=10, lo=135, hi=405):
        C.disc(x, y, R * 1.1, SUB, 100); C.disc(x, y, R, (9, 10, 11), 45)
        for k in range(n * 2 + 1): q = np.radians(lo + (hi - lo) * k / (2 * n)); m = .74 if k % 2 == 0 else .84; C.line([(x + np.cos(q) * R * .94, y + np.sin(q) * R * .94), (x + np.cos(q) * R * m, y + np.sin(q) * R * m)], W_, 1.4 if k % 2 == 0 else .8)
        q = np.radians(lo + (hi - lo) * hand); C.text(x, y + R * .42, text, R * .17, W_, "SemiBold"); C.line([(x - np.cos(q) * R * .2, y - np.sin(q) * R * .2), (x + np.cos(q) * R * .76, y + np.sin(q) * R * .76)], W_, max(1.6, R * .06)); C.disc(x, y, R * .1, (150, 154, 160))
    # --- the panel: black crackle paint, white letters, little engraved plates
    r, F = IN["panel"], I["panel"]; k = r["w"] / F["w"]; at = lambda u, v: (r["x"] + (.5 - u / F["w"]) * r["w"], r["y"] + (F["top"] - v) / F["h"] * r["h"])
    a = np.full((r["h"] * SS, r["w"] * SS, 3), BK, float) * (1 + .16 * gaussian_filter(rng.standard_normal((r["h"] * SS, r["w"] * SS)), 1.0))[..., None]; C.put(r["x"], r["y"], a); C.rect(r["x"], r["y"], r["w"], r["h"], None, 190, 0)
    for u, v, d, t in I["GAUGES"]:
        x, y = at(u, v); R = (d / 2 - .0045) * k
        if t == "COMPASS": C.rect(x - 27, y - 20, 54, 40, (8, 9, 10), 40); C.text(x, y - 3, "N", 13, W_); C.line([(x, y - 18), (x, y + 18)], "#ffb02a", 1.4); continue
        dial(x, y, R, {"ASI": "KNOTS", "VSI": "CLIMB", "MAP": "MP FF", "RPM": "RPM"}.get(t, t), {"ASI": 0, "ALT": .1, "G": .4, "VSI": .5}.get(t, .4), *({"VSI": (12, 0, 360), "ALT": (10, -90, 270), "CLOCK": (12, -90, 270)}.get(t, (10, 135, 405))))
        for q in range(4): w = np.radians(45 + 90 * q); C.disc(x + np.cos(w) * (R + 8.5), y + np.sin(w) * (R + 8.5), 2, (126, 130, 134), 90, 200)
    for u, v, t, c in ((0, .09, "", W_), (.262, -.032, "PROP / MIX", W_), (0, -.024, "STUNTS:  +6 G   -3 G", "#ffcf70")): C.text(*at(u, v), t, 5.2, c, "SemiBold")
    for u, v, w, t in ((.235, .068, .066, "STALL 53 KT"), (-.235, .068, .066, "NEVER OVER 184")): x, y = at(u, v); C.rect(x - w * k / 2, y - 6, w * k, 12, (228, 226, 216), 120, r=1.5); C.text(x, y, t, 5, (20, 20, 22), "SemiBold")
    # --- the card that says what to fly next: figures drawn the way aerobatic pilots write them (a dot, lines, arrows)
    r = IN["card"]; b = Box(C, r); b.rect(0, 0, 1, 1, (150, 155, 158), ro=110); b.rect(.03, .05, .97, .95, (246, 244, 236), 2, ro=170); ink = (24, 30, 60)
    def fig(x, pts, arrow=None, dash=()):
        q = [(x + px * .16, .62 - py * .42) for px, py in pts]; b.line(q, ink, 1.7); b.disc(*q[0], 2.6, ink); e = q[-1]; b.line([(e[0], e[1] - .035), (e[0], e[1] + .035)], ink, 1.7)
    ring = lambda cx, cy, rr, a, z: [(cx + rr * np.cos(np.radians(t)), cy + rr * np.sin(np.radians(t))) for t in np.linspace(a, z, 26)]
    fig(.1, [(-.4, 0), *ring(0, .5, .5, -90, 270), (.5, 0)]); fig(.3, [(-.4, .3), (.5, .3)]); x = .305; b.poly([(x - .03, .43), (x + .03, .5), (x + .012, .53)], ink); b.line([(x + .03, .43), (x - .03, .56)], ink, 1.4)
    fig(.5, [(-.4, 0), *ring(-.1, .12, .12, -90, 0), (.02, 1), (.1, 1), (.1, .1), (.5, 0)]); fig(.71, [(-.5, 0), *ring(-.1, .5, .5, -90, 130), (.5, 0)]); fig(.9, [(-.4, .9), (-.1, .9), (-.06, .5), (.06, .38), (-.06, .3), (.06, .2), (0, 0), (.4, -.05)])
    b.text(.5, .87, "TODAY'S SHOW", 6, ink); b.text(.5, .12, "LOOP   ROLL   HAMMERHEAD   CUBAN   SPIN", 4.6, (90, 94, 104), w="SemiBold") if 0 else [b.text(x, .2, str(i + 1), 6, (90, 94, 104)) for i, x in enumerate((.1, .3, .5, .71, .9))]
    r = IN["map"]; monitor_map(C, r)
    # --- seats, belts, metal trays, wooden floor, cloth walls
    for n in ("seatB", "seatC"):
        r = IN[n]; weave(C, r, (52, 76, 122), rng, 3, .1); b = Box(C, r)
        for x in ((.5,) if n == "seatC" else (.33, .67)): b.line([(x, .03), (x, .97)], (34, 52, 88), 2.2)
        for y in ((.5,) if n == "seatC" else (.28, .56, .84)): b.line([(.04, y), (.96, y)], (34, 52, 88), 2.2)
        b.frame(.03, .025, .97, .975, (96, 124, 176), 1.2, 8)
    r = IN["strap"]; weave(C, r, (30, 52, 108), rng, 2, .14); b = Box(C, r); [b.line([(x, 0), (x, 1)], (62, 88, 150), 1) for x in (.1, .9)]; b.rect(.12, .7, .88, .8, (222, 224, 226), 2)
    r = IN["tray"]; C.rect(r["x"], r["y"], r["w"], r["h"], (178, 183, 186), 105, 190); b = Box(C, r); [b.line([(x, .3), (x, .95)], (150, 155, 158), 2) for x in (.25, .5, .75)]; [b.disc(x, y, 2.4, (110, 114, 118)) for x in (.08, .92) for y in (.05, .35, .65, .95)]; a = gaussian_filter(rng.standard_normal((r["h"] * SS, r["w"] * SS)), (9, 1.2)); C.shade(r["x"], r["y"], r["w"], r["h"], lambda H, W: 1 + .5 * a[:H, :W])
    r = IN["wood"]; H, W = r["h"] * SS, r["w"] * SS; g = gaussian_filter(rng.standard_normal((H, W)), (30, 1.4)); g /= g.std(); C.put(r["x"], r["y"], np.array((168, 96, 44), float) * (1 + .09 * g)[..., None]); C.rect(r["x"], r["y"], r["w"], r["h"], None, 120, 0); b = Box(C, r); [b.line([(x, 0), (x, 1)], (96, 52, 24), 1.6) for x in (.25, .5, .75)]; [b.disc(x, y, 2, (196, 190, 176), ro=90) for x in (.06, .44, .56, .94) for y in np.arange(.04, 1, .115)]
    r = IN["wall"]; weave(C, r, (122, 134, 128), rng, 4, .05); b = Box(C, r); [b.line([(0, y), (1, y)], (98, 109, 104), 3) for y in (.36, .62)]; [b.line([(x, .2), (x, 1)], (104, 115, 110), 2) for x in np.arange(.06, 1, .12)]
    r = IN["bulk"]; C.rect(r["x"], r["y"], r["w"], r["h"], (150, 158, 154), 130, 120); b = Box(C, r); b.frame(.16, .25, .84, .86, (112, 120, 117), 2, 8); [b.disc(x, y, 2.2, (104, 110, 108)) for x in (.2, .5, .8) for y in (.3, .81)]
    r = IN["quad"]; b = Box(C, r); b.rect(0, 0, 1, 1, (38, 40, 43), ro=140); b.rect(.12, .2, .88, .3, (12, 13, 14), 3); b.text(.14, .48, "OPEN", 8, W_, an="lm"); b.text(.86, .48, "SHUT", 8, W_, an="rm"); b.text(.5, .75, "THROTTLE", 9, W_)
    spots(C, IN["swatches"], I["IN_SPOTS"]); return C

def monitor_map(C, r):
    b = Box(C, r); b.rect(0, 0, 1, 1, (34, 52, 96), ro=200); b.rect(.06, .04, .94, .76, (222, 226, 200), ro=170)
    for c, k in (((170, 200, 150), 5), ((150, 186, 214), 2)): [b.disc(.1 + .8 * rng.random(), .08 + .6 * rng.random(), 7 + 9 * rng.random(), c) for _ in range(k)]
    b.line([(.1, .2), (.5, .4), (.92, .3)], (206, 90, 60), 1.6); b.line([(.3, .05), (.42, .7)], (120, 120, 130), 1.3); b.rect(0, .62, 1, 1, (40, 60, 108), ro=200); b.frame(.05, .66, .95, .95, (84, 110, 168), 1.2)

def materials(g):
    return gltf(g, outside(), inside(), src, {"cabinGlass": dict(doubleSided=True, alphaMode="BLEND", pbrMetallicRoughness=dict(baseColorFactor=[.62, .74, .76, .16], metallicFactor=.5, roughnessFactor=.04)),
        "propBlur": dict(doubleSided=True, alphaMode="BLEND", pbrMetallicRoughness=dict(baseColorFactor=[1, 1, 1, .17], metallicFactor=0, roughnessFactor=1))})
if __name__ == "__main__": n, tris, draws = pack(src, dst, materials); print(f"s2b: {n // 1024} KB, {tris} triangles, {draws} draws")
