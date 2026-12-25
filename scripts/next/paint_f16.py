"""Paints Test3's F-16: three greys with soft edges, joints, fasteners and wear; and its cockpit.
    python3 scripts/next/paint_f16.py <unpainted f16.glb> <out.glb>     [LOOK=<folder>: saves the pictures too]"""
import json, os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from mil_paint import *
from cabin_paint import Box, terrain, W_, Y_, G_, C_, M_, R_, GR
src, dst = sys.argv[1:3]; I = json.load(open(src[:-4] + ".json")); OUT, IN = I["OUT"], I["IN"]; rng = np.random.default_rng(16)
DARK, MID, LIGHT, NOSE = "#59636c", "#8d98a1", "#adb7bf", "#535b62"; SEAM_D, SEAM_M, SEAM_L = (66, 74, 81), (104, 113, 121), (134, 143, 151)
ACC = I["livery"]["accent"]
def table(rows): a = np.array(sorted(rows)); return lambda z: [np.interp(z, a[:, 0], a[:, k]) for k in range(1, a.shape[1])]
body, intake, canopy, shelf = (table(I[k]) for k in ("body", "intake", "canopy", "shelf")); W, F, T = I["wing"], I["fin"], I["tail"]
wavy = lambda z, k=0: .05 * np.sin(z * 2.1 + k) + .03 * np.sin(z * 4.7 + k * 2)

def outside():
    C = Canvas(2048, 2048, MID, 118); side, top, bot = (View(C, OUT[k]) for k in ("side", "top", "bot"))
    # --- the greys: dark over the back, middle on the sides and tail, light underneath
    z, y = side.grid(); hw, t, b, _ = body(z); wing_y = W["WY"]
    dark = soft(y - (b + (t - b) * .60 + wavy(z)), .09) * soft(5.95 - z + wavy(y * 2), .3) * soft(z + 3.2 + wavy(y * 2), .5) * (y < 3.05)
    low = np.interp(z, [-6.5, -3, 0, 3, 4.6, 6, 8], [1.36, 1.36, 1.3, 1.34, 1.5, 1.68, 1.86]); light = soft(low + wavy(z, 2) * .6 - y, .1); light[y > 2.3] = 0
    a = lay(MID, (LIGHT, light), (DARK, dark), (NOSE, soft(z - 6.28, .012))); side.put(a * worn(rng, z.shape, .035)[..., None]); side.rough(np.full(z.shape, 120) + 12 * dark)
    z, x = top.grid(); edge = np.interp(z, [-3.4, -2.6, -1.2, .4, 1.8, 3.6, 5.6], [.5, 1.7, 2.62, 2.3, 1.5, 1.1, .8]); dark = soft(edge + wavy(z, 1) * 1.6 - x, .16) * soft(5.95 - z + wavy(x * 2), .3) * soft(z + 3.2 + wavy(x * 2), .5)
    a = lay(MID, (DARK, dark), (NOSE, soft(z - 6.28, .012))); top.put(a * worn(rng, z.shape, .035)[..., None]); top.rough(np.full(z.shape, 120) + 12 * dark)
    z, x = bot.grid(); a = lay(LIGHT, (NOSE, soft(z - 6.28, .012))); bot.put(a * worn(rng, z.shape, .05)[..., None])
    TOPC = lambda h, v: SEAM_D if v < np.interp(h, [-3.4, -2.6, -1.2, .4, 1.8, 3.6, 5.6], [.5, 1.7, 2.62, 2.3, 1.5, 1.1, .8]) and -3.2 < h < 5.9 else SEAM_M
    # --- joints round the hull
    for q in (6.28, 5.55, 4.9, 1.1, .1, -.95, -1.9, -2.8, -3.7, -4.6, -5.3):
        hw, t, b, _ = body(q); w = shelf(q)[0] if q < 5.3 else hw
        mid = b + (t - b) * .6; side.seam([(q, b - .5 if q < 4.55 else b), (q, mid)], SEAM_M if q > -5.2 else (90, 96, 102), rivets=6); side.seam([(q, mid), (q, t + .02)], SEAM_D if -3.2 < q < 5.9 else SEAM_M, rivets=6)
        top.seam([(q, 0), (q, w)], SEAM_D if -3.2 < q < 5.9 else SEAM_M, rivets=6); bot.seam([(q, 0), (q, w)], SEAM_L, .8, rivets=6)
    for h in (.32, .72):   # along the hull
        zs = np.linspace(6.28 if h < .5 else 2.4, -5.3, 60); side.seam([(q, body(q)[2] + (body(q)[1] - body(q)[2]) * h) for q in zs], SEAM_M if h < .5 else SEAM_D, .8)
    side.seam([(q, intake(q)[1] + .02) for q in np.linspace(4.5, 1, 20)], SEAM_M, .8); side.seam([(3.9, .86), (3.9, 1.4)], SEAM_L, rivets=6); side.seam([(2.7, .86), (2.7, 1.4)], SEAM_L, rivets=6)
    for v in (.17, .44):
        top.seam([(1.0, v), (-5.3, v)], SEAM_D, .8, rivets=9)
    top.seam([(3.9, .74), (1.6, 1.12), (.6, 1.24), (-5.1, 1.2)], SEAM_D, .8)
    for q, h, w, t_ in ((5.2, .45, .42, .16), (4.5, .5, .3, .2), (4.0, .5, .26, .2), (1.75, .62, .4, .2), (.6, .5, .5, .26), (-.4, .5, .4, .22), (-1.4, .5, .5, .24), (-2.35, .52, .45, .2), (-3.2, .5, .4, .2), (-4.2, .5, .4, .2), (6.75, .52, .3, .1)):
        t, b = body(q)[1:3]; side.hatch(q, b + (t - b) * h, w, t_, SEAM_M)
    for q, v, w, t_ in ((.5, .3, .42, .16), (-.5, .3, .36, .16), (-1.45, .3, .5, .15), (-2.35, .3, .4, .15), (5.2, .2, .36, .16), (1.5, .7, .4, .22), (-.4, .82, .5, .3), (-1.4, .82, .4, .3), (-3.2, .82, .4, .26), (-4.1, .82, .5, .26), (.6, .82, .42, .26)): top.hatch(q, v, w, t_, SEAM_D if q > -3 else SEAM_M)
    for q, v, w, t_ in ((3.5, .0, .95, .5), (.75, .5, 1.3, .55), (-1.2, .3, .6, .3), (-2.3, .3, .7, .34), (-3.6, .25, .6, .3), (5.2, .2, .5, .2), (-.6, .9, .5, .3)): bot.hatch(q, v, w, t_, SEAM_L)
    # --- wing and tailplane, above and below
    at = lambda t, c, R: (R["rootLEz"] + (R["tipLEz"] - R["rootLEz"]) * t - c * (R["rootChord"] + (R["tipChord"] - R["rootChord"]) * t), R["rootX"] + (R["tipX"] - R["rootX"]) * t)
    for V_, sc in ((top, None), (bot, SEAM_L)):
        for c0, t0, t1, w in ((.13, 0, 1, 1.5), (W["CUT"], W["F0"], W["F1"], 2.2)):
            q = [at(t, c0, W) for t in np.linspace(t0, t1, 24)]
            for i in range(23): V_.seam(q[i:i + 2], sc or (tuple(int(v * .8) for v in TOPC(*q[i]))), w)
        for t in (W["F0"], W["F1"]): V_.line([at(t, W["CUT"], W), at(t, 1.02, W)], (50, 56, 62), 1.6, ro=180)
        for c0 in (.34, .58):
            q = [at(t, c0, W) for t in np.linspace(0, .96, 24)]
            for i in range(23): V_.seam(q[i:i + 2], sc or TOPC(*q[i]), .7, rivets=6)
        for t in (.2, .42, .62, .8, .94):
            q = [at(t, c, W) for c in np.linspace(.13, .8 if t < .62 else 1, 12)]
            for i in range(11): V_.seam(q[i:i + 2], sc or TOPC(*q[i]), .7, rivets=6)
        for t, c in ((.3, .24), (.52, .24), (.3, .7), (.52, .7), (.1, .46)): h, v = at(t, c, W); V_.hatch(h, v, .3, .14, sc or TOPC(h, v))
        q = [at(t, 0, W) for t in (0, 1)]; V_.line(q, (112, 120, 127) if sc is None else (150, 158, 165), 2.4, ro=95)
        for c0 in (.3, .55): V_.seam([at(t, c0, T) for t in (0, 1)], sc or SEAM_M, .7, rivets=6)
        for t in (.35, .7): V_.seam([at(t, c, T) for c in (0, 1)], sc or SEAM_M, .7, rivets=6)
        V_.line([at(t, 0, T) for t in (0, 1)], (118, 126, 133), 2.4); V_.line([at(0, .2, T), at(0, 1, T)], (70, 77, 84), 1.4)
    # where you may walk, and the fuel filler on the back with its painted guide
    q = [at(.03, .2, W), at(.33, .2, W), at(.33, .75, W), at(.03, .75, W)]; q = [top.p(*a) for a in q]; C.line(q + q[:1], (52, 59, 66), 1.4)
    top.C.rect(*top.p(-.12, 0), .42 * 136, .11 * 136, (48, 54, 60), 150); top.line([(.9, .13), (-.1, .13), (-.1, .02)], (214, 219, 223), 1.4); top.line([(.9, .13), (.4, .05)], (214, 219, 223), 1)
    # --- the solid part behind the glass: dark glass panes in a frame
    zz = np.linspace(2.36, 1.5, 24); side.poly([(q, canopy(q)[1] - .02) for q in zz] + [(q, canopy(q)[2] + .06) for q in zz[::-1]], (74, 82, 89), ro=120); zz = np.linspace(2.24, 1.62, 24)
    side.poly([(q, canopy(q)[1] + .05) for q in zz] + [(q, canopy(q)[2] - .0) for q in zz[::-1]], (24, 26, 27), ro=22); zz = np.linspace(2.36, 1.5, 24)
    top.poly([(q, 0) for q in zz] + [(q, canopy(q)[0] + .02) for q in zz[::-1]], (74, 82, 89), ro=120); zz = np.linspace(2.24, 1.62, 24); top.poly([(q, 0) for q in zz] + [(q, canopy(q)[0] - .03) for q in zz[::-1]], (24, 26, 27), ro=22)
    q = [(z_, canopy(z_)[1] - .045) for z_ in np.linspace(5.45, 1.5, 50)]; side.line(q, (62, 69, 76), 5, ro=120); side.C.dots([side.p(*a) for a in q], 7, .7, (120, 128, 135))
    # --- markings: rescue triangle, warning band by the intake, glow strips, no words (both sides share this picture)
    x_, y_ = side.p(4.35, 2.02); C.poly([(x_ - 9, y_ - 7), (x_ + 9, y_ - 7), (x_, y_ + 9)], (196, 52, 48)); C.poly([(x_ - 5, y_ - 4.6), (x_ + 5, y_ - 4.6), (x_, y_ + 4.4)], (232, 234, 235))
    side.line([(4.44, .9), (4.44, 1.38)], (186, 60, 54), 3); side.line([(4.0, 1.08), (4.4, 1.08)], (186, 60, 54), 1.6)
    for h, v, w in ((6.02, 1.83, .46), (-2.3, 1.98, .5)): xx, yy = side.p(h, v); C.rect(xx, yy - 3.5, w * 136, 7, (196, 204, 150), 90, r=2); C.frame(xx, yy - 3.5, w * 136, 7, (92, 100, 104), 1, 2)
    for h, v in ((5.35, 1.65), (2.2, 1.55), (-.2, 1.5), (-3.0, 1.55), (3.2, 1.9)): xx, yy = side.p(h, v); [C.rect(xx, yy + 3.2 * k, 14 - 4 * (k % 2), 1.3, (62, 69, 75)) for k in range(3)]
    for h, v in ((2.2, .9), (.3, .9), (-2.0, .75), (-1.0, 2.1), (-3.9, .7)): xx, yy = top.p(h, v); [C.rect(xx, yy + 3.2 * k, 14 - 4 * (k % 2), 1.3, (46, 52, 58) if h > -3 else (74, 81, 87)) for k in range(3)]
    # --- fin: joints, rudder, a blue tip with thin edges and a slanted flash
    fa = lambda t, c: (F["root"][0] + (F["tip"][0] - F["root"][0]) * t - c * (F["rootChord"] + (F["tipChord"] - F["rootChord"]) * t), F["root"][1] + (F["tip"][1] - F["root"][1]) * t)
    for c in (.22, .48): side.seam([fa(t, c) for t in (.1, .86)], SEAM_M, .8, rivets=6)
    for t in (.3, .52, .74): side.seam([fa(t, .03), fa(t, .72)], SEAM_M, .8, rivets=6)
    band = lambda t0, t1, c, ro=80: side.poly([fa(t0, -.03), fa(t0, 1.04), fa(t1, 1.04), fa(t1, -.03)], c, ro=ro)
    band(.80, .815, (238, 240, 242)); band(.83, 1.03, ACC); band(.845, .853, (238, 240, 242))
    side.poly([fa(.2, .30), fa(.2, .42), fa(.47, .52), fa(.45, .42), fa(.72, .58), fa(.72, .50), fa(.43, .28), fa(.45, .40)], ACC, ro=80); side.poly([fa(.2, .44), fa(.2, .47), fa(.47, .57), fa(.47, .54)], (238, 240, 242))
    side.line([fa(F["R0"], F["RC"]), fa(F["R1"], F["RC"])], (52, 58, 64), 2.4, ro=180); side.line([fa(F["R0"], F["RC"]), fa(F["R0"], 1.05)], (52, 58, 64), 1.8); side.line([fa(F["R1"], F["RC"]), fa(F["R1"], 1.05)], (52, 58, 64), 1.8)
    side.line([fa(0, 0), fa(1, 0)], (120, 128, 135), 2.6)
    # --- soot and heat at the back
    for V_, w in ((side, None), (top, .72), (bot, .72)):
        r = V_.r; x0 = V_.p(-4.7, 0)[0]; x1 = V_.p(-5.6, 0)[0]; y0, y1 = (V_.p(0, 2.45)[1], V_.p(0, .95)[1]) if w is None else (r["y"], V_.p(0, w)[1]); C.shade(x0, y0, x1 - x0, y1 - y0, lambda H, W_2: np.repeat(np.linspace(1, .72, W_2)[None], H, 0)[..., None] * np.array([1.03, 1, .95]))
    # --- nozzle, wheels, doors, plain spots
    def heat(r, stops, me, ro):
        H, Wd = r["h"] * SS, r["w"] * SS; v = np.linspace(0, 1, H); k = np.stack([np.interp(v, np.linspace(0, 1, len(stops)), [rgb(s)[i] for s in stops]) for i in range(3)], -1)[:, None]; n = 1 + .13 * gaussian_filter(rng.standard_normal((H, Wd)), (40, 1.6)) * 11 + .1 * gaussian_filter(rng.standard_normal((H, Wd)), 14) * 26
        C.put(r["x"], r["y"], k * n[..., None]); C.rect(r["x"], r["y"], r["w"], r["h"], None, ro, me)
    r = OUT["petal"]; heat(r, ("#8a8c8e", "#77777a", "#6c6662", "#5b5350", "#4a4442", "#3c3837"), 215, 105); X, Y = r["x"], r["y"]
    for q in (.13, .3, .52, .75): C.line([(X, Y + r["h"] * q), (X + r["w"], Y + r["h"] * q)], (52, 48, 47), 1.6); C.dots([(X + 8, Y + r["h"] * q + 7), (X + r["w"] - 8, Y + r["h"] * q + 7)], 22, 1.6, (150, 146, 142))
    C.rect(X + r["w"] * .44, Y + r["h"] * .16, r["w"] * .12, r["h"] * .5, (108, 104, 101), 90, 220, 3); C.shade(X, Y, r["w"], r["h"], lambda H, Wd: np.repeat(np.interp(np.linspace(0, 1, Wd), [0, .08, .5, .92, 1], [.5, .95, 1.08, .95, .5])[None], H, 0))
    r = OUT["throat"]; heat(r, ("#8d8378", "#7a6c5f", "#6a5b50", "#51463f", "#3a3431"), 120, 150); C.shade(r["x"], r["y"], r["w"], r["h"], lambda H, Wd: np.repeat(np.interp(np.linspace(0, 1, Wd), [0, .05, .5, .95, 1], [.35, .9, 1.05, .9, .35])[None], H, 0))
    rim(C, OUT["hub"]); tyre(C, OUT["tread"]); r = OUT["door"]; C.rect(r["x"], r["y"], r["w"], r["h"], (222, 226, 229), 100); C.frame(r["x"] + 8, r["y"] + 8, r["w"] - 16, r["h"] - 16, (164, 171, 177), 2, 5); [C.line([(r["x"] + r["w"] * k, r["y"] + 10), (r["x"] + r["w"] * k, r["y"] + r["h"] - 10)], (176, 183, 189), 2) for k in (.25, .5, .75)]; C.line([(r["x"] + 1, r["y"] + 2), (r["x"] + r["w"], r["y"] + 2)], (190, 58, 52), 4)
    spots(C, OUT["swatches"], I["SPOTS"]); return C

def inside():
    C = Canvas(1024, 1024, (70, 73, 77), 150); g = "#4dff88"
    # left screen: radar sweep. Right screen: a map in colour.
    b = Box(C, IN["mfdL"]); b.rect(0, 0, 1, 1, (6, 13, 10)); cx, cy = .5, .93
    for R in (60, 118, 176, 222): b.arc(cx, cy, R, 212, 328, (34, 122, 70), 1.4)
    for a in (-55, -28, 0, 28, 55): t = np.radians(a); x, y = b.p(cx, cy); C.line([(x, y), (x + np.sin(t) * 224, y - np.cos(t) * 224)], (24, 88, 52), 1.2)
    x, y = b.p(cx, cy)
    for k in range(16): t = np.radians(16 - k * 1.5); C.line([(x, y), (x + np.sin(t) * 222, y - np.cos(t) * 222)], tuple(int(v * (1 - k / 16)) for v in (70, 235, 130)), 5) if k else None
    for a, d in ((.36, .42), (.62, .3), (.7, .58)): b.rect(a - .018, d - .014, a + .018, d + .014, g); b.line([(a, d - .014), (a + .02, d - .07)], g, 1.6)
    b.line([(.5, .45), (.5, .55)], W_, 1.4); b.line([(.45, .5), (.55, .5)], W_, 1.4)
    for x_, t in ((.14, "CRM"), (.32, "RWS"), (.5, "NORM"), (.7, "OVRD"), (.88, "CNTL")): b.text(x_, .045, t, 11, g)
    for x_, t in ((.13, "SWAP"), (.33, "FCR"), (.67, "SMS"), (.88, "DCLT")): b.text(x_, .955, t, 11, g if t != "FCR" else (6, 13, 10)) if t != "FCR" else (b.rect(.26, .925, .4, .985, g), b.text(.33, .955, t, 11, (6, 13, 10)))
    b.text(.05, .3, "40", 13, g, "lm"); b.text(.05, .46, "A6", 11, g, "lm"); b.text(.05, .6, "4B", 11, g, "lm")
    r = IN["mfdR"]; C.put(r["x"], r["y"], terrain(rng, r["h"] * SS, r["w"] * SS, 60)); b = Box(C, r); b.rect(0, 0, 1, .085, (8, 11, 14)); b.rect(0, .915, 1, 1, (8, 11, 14))
    for R in (58, 112): b.ring(.5, .6, R, (232, 236, 240), 1.3)
    b.line([(.5, .6), (.42, .38), (.66, .2), (.8, .1)], M_, 3); [b.ring(p, q, 6, C_, 2) for p, q in ((.42, .38), (.66, .2))]; x, y = b.p(.5, .6); C.poly([(x, y - 13), (x + 3, y - 3), (x + 12, y + 6), (x + 3, y + 5), (x + 5, y + 11), (x - 5, y + 11), (x - 3, y + 5), (x - 12, y + 6), (x - 3, y - 3)], W_)
    b.line([(.02, .72), (.3, .8), (.55, .77), (.98, .9)], "#d8c070", 1.6)
    for x_, t in ((.13, "HSD"), (.33, "DEP"), (.55, "CPL"), (.84, "FZ  20")): b.text(x_, .042, t, 11, C_)
    for x_, t in ((.13, "SWAP"), (.33, "HSD"), (.67, "TGP"), (.88, "DCLT")): b.text(x_, .958, t, 11, C_)
    # compass screen
    b = Box(C, IN["ehsi"]); b.rect(0, 0, 1, 1, (7, 10, 13)); x, y = b.p(.5, .53)
    for a in range(0, 360, 10): t = np.radians(a); q = 11 if a % 30 == 0 else 6; C.line([(x + np.sin(t) * 74, y - np.cos(t) * 74), (x + np.sin(t) * (74 - q), y - np.cos(t) * (74 - q))], W_, 1.5); a % 30 == 0 and C.text(x + np.sin(t) * 52, y - np.cos(t) * 52, {0: "N", 90: "E", 180: "S", 270: "W"}.get(a, str(a // 10)), 12, W_)
    C.line([(x, y - 40), (x, y + 40)], M_, 3.4); C.poly([(x, y - 48), (x - 7, y - 34), (x + 7, y - 34)], M_); C.poly([(x, y - 9), (x + 2, y), (x + 9, y + 4), (x + 2, y + 4), (x, y + 10), (x - 2, y + 4), (x - 9, y + 4), (x - 2, y)], Y_); C.poly([(x, y - 74), (x - 6, y - 86), (x + 6, y - 86)], W_)
    b.text(.1, .06, "12.4", 12, G_); b.text(.9, .06, "360", 12, G_); b.text(.12, .95, "NAV", 11, C_); b.text(.88, .95, "TCN", 11, C_)
    b = Box(C, IN["ded"]); b.rect(0, 0, 1, 1, (8, 16, 11)); [b.text(.05, .2 + .3 * i, t, 14, g, "lm") for i, t in enumerate(("UHF 243.00  STPT   3", "VHF 121.50    14:05", "M1 34   ALOW  500  T 22"))]
    b = Box(C, IN["rwr"]); b.rect(0, 0, 1, 1, (6, 14, 9)); [b.ring(.5, .5, q, (40, 140, 78), 1.4) for q in (14, 30, 48)]; [b.line(q, (40, 140, 78), 1.2) for q in ([(.5, .06), (.5, .94)], [(.06, .5), (.94, .5)])]; b.text(.68, .3, "A", 11, g); b.text(.3, .6, "S", 11, g)
    # the ring of buttons round each big screen
    b = Box(C, IN["bezel"]); b.rect(0, 0, 1, 1, (28, 30, 33), ro=130); b.frame(.125, .125, .875, .875, (8, 9, 10), 4, 4)
    for i in range(5):
        o = .26 + i * .12
        for x_, y_ in ((o, .062), (o, .938), (.062, o), (.938, o)): b.rect(x_ - .036, y_ - .03, x_ + .036, y_ + .03, (12, 13, 14), 3); b.rect(x_ - .03, y_ - .025, x_ + .03, y_ + .021, (104, 110, 117), 3, ro=100); b.rect(x_ - .02, y_ - .017, x_ + .02, y_ - .008, (134, 140, 147), 1)
    for x_ in (.075, .925):
        for y_ in (.075, .925): b.rect(x_ - .05, y_ - .05, x_ + .05, y_ + .05, (52, 56, 60), 5, ro=110); b.text(x_, y_ - .018, "▲" if False else "+", 10, W_); b.text(x_, y_ + .024, "–", 10, W_)
    # keypad under the glass
    b = Box(C, IN["icp"]); b.rect(0, 0, 1, 1, (30, 32, 35), 5, ro=130)
    K = ["COM1", "COM2", "IFF", "LIST", "A-A", "A-G", "1 ILS", "2 ALOW", "3", "RCL", "4 STPT", "5 CRUS", "6 TIME", "ENTR", "7 MARK", "8 FIX", "9 A-CAL", "0 M-SEL"]
    for i in range(6): b.rect(.03 + i * .158, .05, .165 + i * .158, .22, (16, 17, 19), 3); b.rect(.036 + i * .158, .06, .159 + i * .158, .2, (88, 94, 100), 3, ro=100); b.text(.0975 + i * .158, .13, K[i], 7.5, W_)
    for i in range(12): x_, y_ = .2 + (i % 4) * .153, .27 + (i // 4) * .235; b.rect(x_, y_, x_ + .14, y_ + .205, (16, 17, 19), 4); b.rect(x_ + .006, y_ + .01, x_ + .134, y_ + .19, (92, 98, 104), 4, ro=100); t = K[6 + i].split(" ") if i < 12 else [""]; b.text(x_ + .07, y_ + (.075 if len(t) > 1 else .1), t[0], 13 if len(t[0]) == 1 else 8, W_); len(t) > 1 and b.text(x_ + .07, y_ + .155, t[1], 6, W_)
    for x_ in (.1, .91): [b.rect(x_ - .045, .3 + k * .21, x_ + .045, .47 + k * .21, (20, 22, 24), 6) for k in range(3)]; [b.disc(x_, .385 + k * .21, 7, (120, 126, 132)) for k in range(3)]
    # the panel behind it all (0.74 m across; u to the left, v up)
    r = IN["panel"]; b = Box(C, r); U = lambda u: .5 - u / .74; V = lambda v: (.2 - v) / .67; b.rect(0, 0, 1, 1, (62, 66, 71), ro=165); PX = r["w"] / .74
    def sub(u0, u1, v0, v1): b.rect(U(u1), V(v1), U(u0), V(v0), (52, 56, 61), 5, ro=150); b.frame(U(u1), V(v1), U(u0), V(v0), (92, 98, 104), 1.2, 5); [b.disc(U(u), V(v), 2.6, (128, 134, 140)) for u in (u0 + .009, u1 - .009) for v in (v0 + .009, v1 - .009)]
    def gauge(u, v, rad, text, hand, colour=W_):
        x, y = b.p(U(u), V(v)); R = rad * PX; C.disc(x, y, R * 1.16, (22, 24, 26), 100); C.disc(x, y, R, (9, 10, 11), 40); [C.line([(x + np.cos(q) * R * .92, y + np.sin(q) * R * .92), (x + np.cos(q) * R * (.7 if k % 5 == 0 else .8), y + np.sin(q) * R * (.7 if k % 5 == 0 else .8))], W_, 1.5 if k % 5 == 0 else .9) for k, q in enumerate(np.linspace(-np.pi / 2, 1.2 * np.pi, 31))]
        q = np.radians(hand); C.line([(x - np.cos(q) * R * .2, y - np.sin(q) * R * .2), (x + np.cos(q) * R * .72, y + np.sin(q) * R * .72)], colour, 2.6); C.disc(x, y, R * .12, (150, 154, 160)); C.text(x, y + R * .42, text, R * .24, W_)
    sub(.117, .31, -.112, .088); sub(-.31, -.117, -.112, .088); sub(-.108, .108, -.195, .19); sub(.13, .3, .092, .188); sub(-.3, -.13, .092, .188)
    gauge(.0585, .034, .031, "KTS", -160); gauge(-.0585, .034, .031, "ALT", -70); sub(.12, .36, -.19, -.118); sub(-.36, -.12, -.19, -.118)
    # the two upright tapes: angle of attack left of the horizon, climb right of it
    for u, t, c, L in ((.0815, "AOA", ("#ff4a3d", "#ffd21f", "#2fd467"), ("20", "15", "11", "5", "0")), (-.0815, "VVI", ("#d8dbde",) * 3, ("6", "3", "0", "3", "6"))):
        b.rect(U(u + .0145), V(-.014), U(u - .0145), V(-.11), (18, 20, 22), 4); b.rect(U(u + .009), V(-.024), U(u - .009), V(-.1), (9, 10, 11), 2, ro=50); b.text(U(u), V(-.019), t, 6, W_)
        for k in range(17): y = -.028 - k * .0042; b.line([(U(u - .008), V(y)), (U(u - (.003 if k % 4 else -.001)), V(y))], W_, 1)
        for k, t_ in enumerate(L): b.text(U(u + .0045), V(-.03 - k * .0165), t_, 5.4, W_)
        if t == "AOA": [b.rect(U(u - .0068), V(-.045 - k * .012), U(u - .0088), V(-.056 - k * .012), c[k]) for k in range(3)]
        b.rect(U(u + .009), V(-.0625), U(u - .009), V(-.0635), "#ffb02a")
    # right edge: the four engine dials, one under the other; left edge: arming and autopilot switches
    for k, (t, h) in enumerate((("OIL", -20), ("NOZ", 30), ("RPM", 170), ("FTIT", 140))): gauge(-.336, .062 - k * .0535, .0215, t, h)
    sub(.314, .362, -.112, .088)
    for k, (t, a) in enumerate((("RF", "NORM"), ("LASER", "OFF"), ("ALT", "REL"), ("MASTER", "SAFE"), ("PITCH", "HOLD"), ("ROLL", "HDG"))):
        v = .068 - k * .032; b.text(U(.338), V(v + .009), t, 5.4, W_); C.disc(*b.p(U(.338), V(v - .003)), 6, (24, 26, 28), 110) if k != 2 else b.rect(U(.347), V(v + .003), U(.329), V(v - .008), (190, 52, 44), 2)
        if k != 2: C.line([b.p(U(.338), V(v - .003)), b.p(U(.338), V(v + .004))], (214, 218, 222), 3)
        b.text(U(.338), V(v - .0135), a, 4.6, G_ if k == 3 else W_)
    for i in range(5):
        for s in (-1, 1): u = s * (.15 + i * .045); b.rect(U(u + .018), V(-.13), U(u - .018), V(-.176), (18, 20, 22), 3); lit = (i * 3 + (s > 0)) % 7 == 0; b.text(U(u), V(-.153), (("ENG", "FIRE"), ("OXY", "LOW"), ("HYD", "OIL"), ("FLCS", "DBU"), ("TO/LDG", "CONFIG"))[i][s > 0], 5.6, Y_ if lit else (120, 126, 132))
    sub(-.06, .06, -.465, -.335); [(b.rect(U(-.036 + i * .036 + .012), V(-.355 - j * .042), U(-.036 + i * .036 - .012), V(-.383 - j * .042), (20, 22, 24), 3), b.rect(U(-.036 + i * .036 + .006), V(-.358 - j * .042), U(-.036 + i * .036 - .006), V(-.371 - j * .042), (190, 195, 200), 2)) for i in range(3) for j in range(2)]
    sub(.243, .367, -.396, -.205); sub(-.367, -.243, -.396, -.205); [C.disc(*b.p(U(.305 + a), V(-.3 + c)), 5.5, "#2fd467", 60) for a, c in ((0, .072), (-.024, .046), (.024, .046))]; b.text(U(.305), V(-.385), "GEAR", 8, W_); b.rect(U(.309), V(-.27), U(.301), V(-.35), (10, 11, 12), 2)
    gauge(-.305, -.245, .031, "FUEL", 200); gauge(-.278, -.312, .021, "HYD A", 250); gauge(-.332, -.312, .021, "HYD B", 250); gauge(-.305, -.364, .0195, "EPU", 230)
    # side consoles: sub-panels with labels, dials and switches
    for nm, names in (("consL", ("MPO", "", "AUDIO", "ENG START", "UHF", "ELEC", "EPU", "EXT LIGHTS")), ("consR", ("SNSR PWR", "", "INT LIGHTS", "", "AIR COND", "ZEROIZE", "AVIONICS", "OXYGEN"))):
        b = Box(C, IN[nm]); b.rect(0, 0, 1, 1, (58, 62, 67), ro=160); n = len(names)
        for i, t in enumerate(names):
            y0, y1 = i / n + .004, (i + 1) / n - .004; b.rect(.03, y0, .97, y1, (50, 54, 59), 4, ro=150); b.frame(.03, y0, .97, y1, (94, 100, 106), 1, 4); [b.disc(x_, y_, 1.8, (128, 134, 140)) for x_ in (.08, .92) for y_ in (y0 + .008, y1 - .008)]
            if not t: continue
            b.text(.5, y0 + .012, t, 6, W_)
            for k in range(3):
                x_ = .22 + k * .28; y_ = y0 + .05
                if (i + k) % 3 == 0: b.disc(x_, y_, 8, (24, 26, 28), ro=100); b.disc(x_, y_, 5.4, (96, 102, 108)); b.line([(x_, y_), (x_, y_ - .012)], W_, 1.4)
                elif (i + k) % 3 == 1: b.rect(x_ - .08, y_ - .016, x_ + .08, y_ + .016, (22, 24, 26), 2); b.rect(x_ - .06, y_ - .012, x_ + .06, y_ + .002, (170, 60, 52) if i == 4 else (150, 156, 162), 2)
                else: b.rect(x_ - .09, y_ - .012, x_ + .09, y_ + .012, (10, 12, 12), 2); b.text(x_, y_, ("264", "78", "3.2")[k], 7, G_)
                b.rect(x_ - .05, y_ + .026, x_ + .05, y_ + .029, (176, 182, 188))
    # soft goods
    r = IN["seatB"]; weave(C, r, "#4a5144", rng); b = Box(C, r); [b.line([(.04, k), (.96, k)], (46, 50, 42), 3) for k in np.linspace(.12, .88, 6)]; [b.line([(.04, k + .006), (.96, k + .006)], (88, 95, 80), 1) for k in np.linspace(.12, .88, 6)]; b.frame(.03, .012, .97, .988, (44, 48, 40), 3, 10)
    C.shade(r["x"], r["y"], r["w"], r["h"], lambda H, Wd: np.repeat((.86 + .2 * np.abs(np.sin((np.linspace(0, 1, H) - .12) * np.pi / .152)))[:, None], Wd, 1))
    r = IN["seatC"]; weave(C, r, "#4a5144", rng); b = Box(C, r); [b.line([(k, .04), (k, .96)], (46, 50, 42), 3) for k in (.27, .5, .73)]; b.frame(.03, .03, .97, .97, (44, 48, 40), 3, 10)
    r = IN["strap"]; weave(C, r, "#6d6f5e", rng, 2, .16); b = Box(C, r); [b.line([(k, 0), (k, 1)], (92, 94, 78), 2) for k in (.12, .88)]
    r = IN["head"]; weave(C, r, "#2b2d30", rng, 4, .06); b = Box(C, r); b.frame(.05, .07, .95, .93, (64, 68, 72), 2, 9); b.line([(.5, .07), (.5, .93)], (20, 21, 22), 2)
    r = IN["hood"]; weave(C, r, "#313437", rng, 2, .07); b = Box(C, r); [b.line(q, (22, 23, 25), 2) for q in ([(.02, .9), (.98, .9)], [(.3, .1), (.3, .9)], [(.7, .1), (.7, .9)])]
    # the attitude ball: sky over ground, with its ladder
    r = IN["ball"]; b = Box(C, r); b.rect(0, 0, 1, .5, (74, 146, 214), ro=70); b.rect(0, .5, 1, 1, (92, 62, 38), ro=70); b.line([(0, .5), (1, .5)], W_, 3)
    for k in (1, 2, 3): [b.line([(.5 - w_, .5 + s * k * .105), (.5 + w_, .5 + s * k * .105)], W_, 2) for s in (-1, 1) for w_ in ((.09,) if k % 2 else (.16,))]; b.text(.72, .5 - k * .105, str(k * 10), 9, W_)
    spots(C, IN["swatches"], I["IN_SPOTS"]); return C

def materials(g):
    see = lambda c, a, me, ro, **k: dict(doubleSided=True, alphaMode="BLEND", pbrMetallicRoughness=dict(baseColorFactor=[*c, a], metallicFactor=me, roughnessFactor=ro), **k)
    return gltf(g, outside(), inside(), src, {"canopy": see((.62, .5, .27), .24, .75, .04), "hud": see((.45, .95, .6), .1, .2, .08), "burner": see((1, .62, .25), .38, 0, 1, emissiveFactor=[1, .55, .2])})
if __name__ == "__main__": n, tris, draws = pack(src, dst, materials); print(f"f16: {n // 1024} KB, {tris} triangles, {draws} draws")
