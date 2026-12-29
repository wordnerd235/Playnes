"""Paints Test3's Osprey: two greys, worn and stained, with its joints, hatches and rivets; its cabin and cockpit.
    python3 scripts/next/paint_v22.py <unpainted v22.glb> <out.glb>     [LOOK=<folder>: saves the pictures too]
Colours and markings follow the photographs in the maker's guidebook (darker grey on top and on the nacelles and
fins, paler below, a black front edge on the wing, black hubs and blades, bronze intake rings); no service's name or badge."""
import json, os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from mil_paint import *
from cabin_paint import Box, ball, terrain, tile, wrapnoise, W_, Y_, G_, C_, M_, R_, GR
src, dst = sys.argv[1:3]; I = json.load(open(src[:-4] + ".json")); OUT, IN = I["OUT"], I["IN"]; rng = np.random.default_rng(22)
UP, SIDE, LOW = np.array([102, 114, 121.]), np.array([133, 142, 146.]), np.array([163, 169, 170.]); NAVY = (24, 22, 44)
col = lambda a: tuple(int(v) for v in np.clip(a, 0, 255)); SEAM, SEAMU, SEAML = col(SIDE * .66), col(UP * .62), col(LOW * .7); S0 = I["S0"]; Z = lambda s: S0 - s
hull = np.array(I["hull"])[::-1]; H = lambda s: [np.interp(S0 - s, hull[:, 0], hull[:, k]) for k in range(1, 5)]
def streaks(shape, amount, along=0):
    h, w = shape; q = (34, 1.6) if along == 0 else (1.6, 34); n = zoom(gaussian_filter(rng.standard_normal((h // 2 + 2, w // 2 + 2)), q), 2, order=1)[:h, :w]; n /= n.std(); return 1 - amount * np.clip(n - .6, 0, 2)
def grid01(r): H_, W = r["h"] * SS, r["w"] * SS; return np.linspace(0, 1, W)[None].repeat(H_, 0), np.linspace(0, 1, H_)[:, None].repeat(W, 1)

def outside():
    C = Canvas(2048, 2048, col(SIDE), 150); side, top, bot, front = (View(C, OUT[k]) for k in ("side", "top", "bot", "front"))
    wavy = lambda z: .06 * np.sin(z * 1.7) + .035 * np.sin(z * 3.9 + 1)
    # --- the greys
    z, y = side.grid(); up = soft(y - 2.42 - wavy(z), .28); low = soft(.92 + wavy(z + 2) - y, .3); dust = np.clip((.95 - y) / .6, 0, 1) * .16
    side.put(lay(col(SIDE), (col(UP), up), (col(LOW), low * .8), ((128, 118, 98), dust)) * (worn(rng, z.shape, .035) * streaks(z.shape, .04))[..., None]); side.rough(np.full(z.shape, 146) + 18 * worn(rng, z.shape, .3) - 18)
    z, x = top.grid(); top.put(lay(col(UP), (col(SIDE), np.maximum(np.clip((x - 1.05) / .25, 0, 1), np.clip((z - Z(3.3)) / .5, 0, 1)))) * worn(rng, z.shape, .045)[..., None])
    z, x = bot.grid(); hw, _, mid, bb = H(S0 - z); e_ = np.clip(np.abs(x) / np.maximum(hw, .05), 0, 1); y = bb + (mid - bb) * (1 - np.sqrt(1 - e_ ** 2)) # (how high the skin is there: the same greys at the same height as on the sides, or a ragged edge shows along the chin)
    bot.put(lay(col(SIDE), (col(LOW), soft(.92 + wavy(z + 2) - y, .3) * (.8 + .2 * np.clip((1 - e_) * 3, 0, 1))), ((122, 114, 98), np.clip((.95 - y) / .6, 0, 1) * .15), (col(UP), np.clip((Z(14.8) - z) / .4, 0, 1))) * (worn(rng, z.shape, .05) * streaks(z.shape, .06, 1))[..., None])
    x, y = front.grid(); front.put(lay(col(SIDE), (col(UP), soft(y - 2.42, .28)), (col(LOW), soft(.92 - y, .3) * .8)) * worn(rng, y.shape, .035)[..., None])
    # --- skin: joints with fasteners, long joints
    for s in (2.72, 3.38, 4.45, 5.75, 6.9, 8.05, 9.4, 10.76, 11.9, 13.0, 14.1, 14.85, 15.9):
        _, t, m, b = H(s); sl = .55 if s < 3 else 0 # (the joint behind the cockpit leans back as it climbs)
        side.seam([(Z(s), b), (Z(s + sl), t + .02)], SEAM, rivets=5); top.seam([(Z(s + sl), 0), (Z(s + sl), 1.2)], SEAMU, rivets=5); bot.seam([(Z(s), 0), (Z(s), 1.2)], SEAML, rivets=5)
    for s in np.arange(4.9, 14.6, .51): _, t, m, b = H(s); side.C.dots([side.p(Z(s), max(b, 1.7)), side.p(Z(s), t)], 5, .4, col(SIDE * .82)); top.C.dots([top.p(Z(s), 0), top.p(Z(s), 1.1)], 5, .4, col(UP * .85))
    side.seam([(Z(3.4), 2.58), (Z(14.7), 2.58)], SEAM, .9, rivets=5); side.seam([(Z(.75), 1.18), (Z(2.72), 1.18), (Z(4.4), 1.18)], SEAM, .9, rivets=5); top.seam([(Z(3.4), .82), (Z(14.7), .82)], SEAMU, .9, rivets=5)
    for v in (.42, .92): bot.seam([(Z(2.8), v), (Z(10.7), v)], SEAML, .9, rivets=5)
    # nose: the radome's joint, avionics doors, the three-cornered vent below the small window
    side.seam([(Z(.72), .72), (Z(.78), 1.56)], SEAM, 1.1); top.seam([(Z(.75), 0), (Z(.75), .8)], SEAM, 1.1); bot.seam([(Z(.75), 0), (Z(.75), .8)], SEAML, 1.1)
    q = [(Z(1.5), 1.2), (Z(1.86), 1.36), (Z(1.54), 1.39), (Z(1.5), 1.2)]; side.poly(q, (22, 24, 26), ro=190); side.line(q, SEAM, 1.2); [side.line([(Z(1.55 + k * .055), 1.235 + k * .025), (Z(1.55 + k * .055), 1.38)], (52, 56, 60), 1) for k in range(5)]
    for s, v, w, t in ((1.15, 1.0, .5, .42), (2.05, .95, .6, .4), (2.35, 1.3, .3, .2), (3.05, 1.0, .4, .5), (4.47, 1.36, .22, .42), (6.6, 2.0, .5, .5), (7.5, 2.25, .4, .3), (10.2, 2.3, .5, .3), (11.2, 2.42, .4, .22), (13.4, 2.45, .35, .25), (15.4, 2.72, .45, .3)): side.hatch(Z(s), v, w, t, SEAM)
    # the windows' escape hatches, with a pale line round each and a pull handle
    for s in (5.1, 8.67):
        for g, c, w in ((0, SEAM, 1.4), (.035, col(LOW * 1.12), 1.6)): x_, y_ = side.p(Z(s - .37 - g), 2.12 + .38 + g); C.frame(x_, y_, (.74 + 2 * g) * 116, (.76 + 2 * g) * 116, c, w, 9)
        x_, y_ = side.p(Z(s), 1.83); C.rect(x_ - 8, y_ - 2, 16, 4, (196, 168, 60), r=1)
    # sponson: fuel panels, caps, joints
    for s in (5.4, 6.4, 7.35, 9.55, 10.6): side.seam([(Z(s), .55), (Z(s), 1.6)], SEAM, .9, rivets=5); top.seam([(Z(s), 1.2), (Z(s), 2.1)], SEAM, .9, rivets=5)
    side.seam([(Z(4.7), 1.28), (Z(10.6), 1.28)], SEAM, .8, rivets=5)
    for s, v, w, t in ((5.9, .95, .5, .4), (6.85, .95, .5, .4), (7.7, 1.42, .4, .2), (9.0, 1.42, .6, .22), (10.05, 1.1, .5, .5)): side.hatch(Z(s), v, w, t, SEAM)
    for s in (6.2, 9.9): x_, y_ = side.p(Z(s), 1.44); C.disc(x_, y_, 8, col(SIDE * .88)); C.ring(x_, y_, 8, col(SIDE * .5), 1.1); C.ring(x_, y_, 11, (158, 60, 50), 1); C.line([(x_ - 4, y_), (x_ + 4, y_)], col(SIDE * .45), 1.3)
    for s in (5.5, 7.0): top.C.dots([top.p(Z(s), 1.3), top.p(Z(s + 1.2), 1.3)], 5, .5, col(SIDE * .7))
    # the ramp's edge and its door's
    ramp = [(Z(10.8), .46), (Z(10.8), .92), (Z(12.9), 1.72), (Z(14.72), 2.56)]; side.line(ramp, col(SIDE * .42), 2); side.line([(Z(12.9), 1.42), (Z(12.9), 1.72)], col(SIDE * .42), 2)
    for s in (10.8, 12.9, 14.72): bot.line([(Z(s), 0), (Z(s), 1.2)], col(LOW * .42), 2.2)
    for s in (11.4, 12.0, 12.5, 13.4, 14.0): bot.seam([(Z(s), 0), (Z(s), 1.1)], SEAML, .9, rivets=5)
    for s, v in ((3.6, .3), (5.2, .3), (6.0, .7), (7.8, .3), (8.4, .75), (9.7, .3), (6.6, 1.5), (5.6, 1.4)): bot.hatch(Z(s), v + .2, .5, .3, SEAML)
    # little stencils (no words: both sides share this picture), a red arrow by the hatches and the walkway's edge on the roof
    for s, v in ((1.9, 1.1), (3.0, 1.5), (4.7, 2.3), (6.3, 1.1), (7.9, 1.0), (9.4, 1.9), (10.9, 1.9), (12.0, 2.4)): x_, y_ = side.p(Z(s), v); [C.rect(x_, y_ + 3 * k, 12 - 4 * (k % 2), 1.1, col(SIDE * .55)) for k in range(3)]
    for s in (5.62, 9.19): x_, y_ = side.p(Z(s), 2.0); C.poly([(x_ + 8, y_ - 3), (x_ + 8, y_ + 3), (x_, y_)], (164, 62, 52)); C.line([(x_ + 8, y_), (x_ + 17, y_)], (164, 62, 52), 2)
    for s0, s1 in ((3.5, 4.4), (8.9, 14.2)): x_, y_ = top.p(Z(s0), 0); w_, h_ = (s1 - s0) * 116, .5 * 116; C.put(int(x_), int(y_), np.array(UP * .62) * (1 + .12 * rng.standard_normal((int(h_) * SS, int(w_) * SS)))[..., None]); C.rect(x_, y_, w_, h_, None, 240); C.line([(x_, y_ + h_), (x_ + w_, y_ + h_)], col(UP * 1.35), 1.1)
    # stains: soot along the sponson and flank below the exhausts, oil down the sides of the wing's root
    z, y = side.grid(); s_ = S0 - z; soot = np.exp(-((y - 1.45) / .55) ** 2) * np.exp(-((s_ - 7.6) / 1.2) ** 2) * .22; oil = np.clip((y - 2.0) / .8, 0, 1) * (np.exp(-((s_ - 6.4) / .7) ** 2) + np.exp(-((s_ - 8.2) / .4) ** 2)) * .16
    r = OUT["side"]; C.shade(r["x"], r["y"], r["w"], r["h"], lambda a, b: (1 - soot - oil * streaks((a, b), .5))[..., None] * np.array([1, .99, .97]))
    front.seam([(0, .62), (0, 1.7)], SEAM, .9); front.C.ring(*front.p(0, 1.1), 40, SEAM, 1)
    # --- the crew door: two halves, its handle and hinges
    r = OUT["crew"]; b = Box(C, r); u, v = grid01(r); y = 2.42 - v * 1.64; C.put(r["x"], r["y"], lay(col(SIDE), (col(UP), soft(y - 2.42, .28)), (col(LOW), soft(.92 - y, .3) * .8)) * worn(rng, u.shape, .03)[..., None]); b.frame(.02, .012, .98, .988, col(SIDE * .36), 2.4, 8); b.line([(.02, .555), (.98, .555)], col(SIDE * .4), 2); b.line([(.02, .565), (.98, .565)], col(SIDE * 1.2), 1)
    b.rect(.68, .6, .88, .625, (40, 43, 46), 2); b.rect(.1, .5, .3, .52, (40, 43, 46), 2); [b.rect(.2 + .5 * k, .0, .3 + .5 * k, .02, (70, 76, 80), 1) for k in (0, 1)]; [C.dots([b.p(q, .04), b.p(q, .97)], 6, .5, SEAM) for q in (.06, .94)]
    # --- the wing: black boot along the front, spars' fasteners, tank panels, walkway lines
    for k, base, sm in (("wingT", UP, SEAMU), ("wingB", LOW, SEAML)):
        r = OUT[k]; b = Box(C, r); u, v = grid01(r); C.put(r["x"], r["y"], np.array(base) * (worn(rng, u.shape, .04) * streaks(u.shape, .03))[..., None]); b.poly([(0, 0), (1, 0), (1, .055), (0, .055)], (30, 32, 34)); C.rect(r["x"], r["y"], r["w"], r["h"] * .055, None, 175)
        le = lambda x: 0 # (the picture already follows the wing's sweep)
        for q in (.16, .42, .68): b.line([(.05, q), (1, q)], sm, .9); C.dots([b.p(.05, q - .012), b.p(1, q - .012)], 5, .45, col(base * .72)); C.dots([b.p(.05, q + .012), b.p(1, q + .012)], 5, .45, col(base * .72))
        for q in np.linspace(.1, .96, 9): b.line([(q, .06), (q, .7)], sm, .9); C.dots([b.p(q + .008, .06), b.p(q + .008, .7)], 6, .4, col(base * .75))
        for q in np.linspace(.15, .9, 6): b.frame(q, .24, q + .07, .36, sm, .9, 5); b.frame(q, .5, q + .07, .62, sm, .9, 5)
        b.line([(.02, .715), (1, .715)], col(base * .5), 1.4); [b.line([(q, .74), (q, .97)], sm, .8) for q in np.linspace(.12, .98, 14)]; C.dots([b.p(.06, .8), b.p(1, .8)], 6, .45, col(base * .75))
    # --- nacelles: cowling joints, latches, hot metal round the exhaust
    for k, x0, x1, base, sm in (("nacS", .75, -1.347, UP * 1.04, SEAMU), ("nacT", .9, -.905, UP, SEAMU), ("nacB", .9, -.905, SIDE * .97, SEAM)):
        r = OUT[k]; b = Box(C, r); u, v = grid01(r); zl = 2.3 - u * r["w"] / 144; other = x0 - v * r["h"] / 144; X = lambda z_: (2.3 - z_) * 144 / r["w"]; Y = lambda q: (x0 - q) * 144 / r["h"]
        hot = soft(-2.02 - zl, .1); soot = np.clip((-.9 - zl) / 1.0, 0, 1) * .4; a = lay(col(base), ((66, 62, 56), soot), ((112, 96, 78), hot * .8)); C.put(r["x"], r["y"], a * (worn(rng, u.shape, .04) * streaks(u.shape, .05, 1))[..., None])
        for z_ in (1.9, 1.05, .1, -.92, -1.37): b.line([(X(z_), 0), (X(z_), 1)], sm, 1.3); C.dots([b.p(X(z_) + .006, 0), b.p(X(z_) + .006, 1)], 5, .45, col(base * .75))
        if k == "nacS":
            b.line([(X(1.6), Y(-.28)), (X(-1.4), Y(-.28))], sm, 1.5); [b.rect(X(z_), Y(-.25), X(z_ - .07), Y(-.31), col(base * 1.25), 1) for z_ in (1.35, .75, .3, -.2, -.65)]
            for z_, q, w, t in ((1.45, .35, .4, .3), (.55, .3, .5, .3), (-.4, .3, .4, .3), (.6, -.75, .6, .5), (-.35, -.75, .5, .5), (-1.7, -.3, .35, .8)): b.frame(X(z_ + w / 2), Y(q + t / 2), X(z_ - w / 2), Y(q - t / 2), sm, 1, 5)
            q = [(X(1.42), Y(-.6)), (X(1.0), Y(-.8)), (X(1.42), Y(-1.0))]; b.line(q, (176, 178, 172), 2.4); [b.rect(X(1.32), Y(-.76 - k_ * .05), X(1.1), Y(-.785 - k_ * .05), (176, 178, 172)) for k_ in (0, 1)]
        else: b.line([(X(1.8), .5), (X(-1.9), .5)], sm, 1.2); [b.frame(X(z_ + .2), .16, X(z_ - .2), .36, sm, 1, 5) for z_ in (.7, -.3, -1.7)]; [b.frame(X(z_ + .2), .62, X(z_ - .2), .84, sm, 1, 5) for z_ in (1.4, .4, -.5)]
    # --- fins and tailplane
    r = OUT["fin"]; b = Box(C, r); u, v = grid01(r); C.put(r["x"], r["y"], lay(col(UP), (col(LOW), soft(v - .86, .06) * .75)) * (worn(rng, u.shape, .04) * streaks(u.shape, .05))[..., None])
    s_ = lambda s: (s - 14.9) / 2.42; h_ = lambda h: (5.46 - h) / 3.66
    for q in (4.75, 4.1, 3.4, 2.75, 2.2): b.line([(0, h_(q)), (1, h_(q))], SEAMU, .9); C.dots([b.p(0, h_(q) + .008), b.p(1, h_(q) + .008)], 5, .45, col(UP * .78))
    b.line([(s_(15.25), h_(2.6)), (s_(16.2), h_(5.3))], SEAMU, 1); C.dots([b.p(s_(15.8), h_(2.0)), b.p(s_(16.45), h_(5.3))], 5, .45, col(UP * .78)); b.poly([(s_(14.9), h_(2.75)), (s_(14.98), h_(2.75)), (s_(15.99), h_(5.4)), (s_(15.9), h_(5.4))], (40, 43, 46)); [b.frame(s_(x), h_(q + .16), s_(x + .3), h_(q - .16), SEAMU, .9, 4) for x, q in ((16.0, 3.75), (15.75, 3.05), (16.0, 2.45))]
    r = OUT["tail"]; b = Box(C, r); u, v = grid01(r); C.put(r["x"], r["y"], np.array(UP) * worn(rng, u.shape, .04)[..., None]); b.rect(0, 0, 1, .05, (34, 36, 38), ro=170); [b.line([(0, q), (1, q)], SEAMU, .9) for q in (.2, .42)]; [C.dots([b.p(0, q + .015), b.p(1, q + .015)], 5, .45, col(UP * .76)) for q in (.2, .42)]; [b.line([(q, .05), (q, .56)], SEAMU, .8) for q in (.38, .6, .82)]; b.line([(0, .6), (1, .6)], col(UP * .5), 1.4)
    # --- blades: black, a metal front edge, two pale rings at the tip
    r = OUT["blade"]; b = Box(C, r); weave(C, r, (30, 31, 33), rng, 3, .03); C.rect(r["x"], r["y"], r["w"], r["h"], None, 160, 0); b.rect(.06, 0, 1, .09, (92, 96, 99), ro=95, me=190); [b.line([(q, 0), (q, 1)], (24, 25, 27), 1.1) for q in np.arange(.15, .95, .1)]; b.line([(.1, .5), (1, .5)], (46, 48, 50), 1); b.rect(.965, 0, .99, 1, (186, 158, 60), ro=140, me=0); b.rect(.0, 0, .05, 1, (58, 61, 64), ro=110, me=140)
    r = OUT["hot"]; u, v = grid01(r); C.put(r["x"], r["y"], lay((92, 80, 66), ((38, 33, 29), np.clip(1 - u * 1.4, 0, 1))) * worn(rng, u.shape, .09)[..., None]); C.rect(r["x"], r["y"], r["w"], r["h"], None, 125, 190); b = Box(C, r); [b.line([(q, 0), (q, 1)], (50, 44, 38), 1.2) for q in (.3, .6, .9)]
    r = OUT["door"]; b = Box(C, r); C.put(r["x"], r["y"], np.array(LOW) * worn(rng, (r["h"] * SS, r["w"] * SS), .04)[..., None]); b.frame(.02, .05, .98, .95, SEAML, 1.4, 4); [C.dots([b.p(.03, q), b.p(.97, q)], 6, .6, SEAML) for q in (.12, .88)]; b.line([(.5, .05), (.5, .95)], SEAML, 1)
    rim(C, OUT["hub"], (206, 209, 208)); tyre(C, OUT["tread"]); spots(C, OUT["swatches"], I["SPOTS"]); return C

def keys(b, cols, rws, x0, y0, x1, y1, labels=None, h=6, c=(58, 62, 66)):
    dx, dy = (x1 - x0) / cols, (y1 - y0) / rws
    for j in range(rws):
        for i in range(cols):
            a, q = x0 + i * dx, y0 + j * dy; b.rect(a + dx * .1, q + dy * .14, a + dx * .9, q + dy * .86, c, 1.5, ro=90); t = labels[(j * cols + i) % len(labels)] if labels else ""; t and b.text(a + dx / 2, q + dy / 2, t, h, W_)
def dial(b, x_, y_, R=9, a=0): b.disc(x_, y_, R, (18, 19, 20), ro=110); b.disc(x_, y_, R * .66, (84, 88, 91), ro=90); X_, Y2 = b.p(x_, y_); b.C.line([(X_, Y2), (X_ + np.sin(a) * R * .62, Y2 - np.cos(a) * R * .62)], W_, 1.5)
def switch(b, x_, y_, up=1, c=(196, 200, 202)): b.disc(x_, y_, 5, (16, 17, 18)); X_, Y2 = b.p(x_, y_); b.C.line([(X_, Y2), (X_, Y2 - 7 * up)], c, 3); b.C.disc(X_, Y2 - 7 * up, 2.2, c)
def sub(b, x0, y0, x1, y1, t="", c=(40, 43, 45)): b.rect(x0, y0, x1, y1, c, 4, ro=155); b.frame(x0, y0, x1, y1, (82, 87, 90), 1, 4); [b.disc(x_, y_, 1.8, (124, 129, 131)) for x_ in (x0 + 3.5 / b.w, x1 - 3.5 / b.w) for y_ in (y0 + 3.5 / b.h, y1 - 3.5 / b.h)]; t and b.text((x0 + x1) / 2, y0 + 7 / b.h, t, 6.5, W_)

def inside():
    C = Canvas(2048, 1024, (74, 79, 82), 150)
    # --- each pilot's flight display (the ball turns in the round window near the top): on a deep violet ground, as on the real one
    b = Box(C, IN["pfd"]); b.rect(0, 0, 1, 1, NAVY); cx, cy = b.p(.5, .34); C.disc(cx, cy, 99, (52, 50, 80)); C.disc(cx, cy, 95, (4, 5, 9))
    for a in (-60, -45, -30, -20, -10, 0, 10, 20, 30, 45, 60): t = np.radians(a); q = 107 if a % 30 == 0 else 103; C.line([(cx + np.sin(t) * 97, cy - np.cos(t) * 97), (cx + np.sin(t) * q, cy - np.cos(t) * q)], W_, 1.8)
    for x0, x1 in ((.01, .12), (.88, .99)): [b.line([(x0 + .01, q), (x0 + .04, q)], GR, 1) for q in np.linspace(.1, .58, 11)]
    for x_, v in ((.08, "168"), (.92, "2140")): b.rect(x_ - .08, .31, x_ + .08, .37, (0, 0, 0), 2); b.frame(x_ - .08, .31, x_ + .08, .37, W_, 1.2, 2); b.text(x_, .34, v, 12, G_)
    for x_, t, c in ((.1, "KCAS", GR), (.9, "BARO", GR), (.3, "ATT", G_), (.7, "HDG", G_)): b.text(x_, .03, t, 8.5, c)
    x, y = b.p(.5, .985); C.disc(x, y, 92, (34, 32, 58))
    for a in range(-70, 71, 10): t = np.radians(a); q = 10 if a % 30 == 0 else 5; C.line([(x + np.sin(t) * 92, y - np.cos(t) * 92), (x + np.sin(t) * (92 - q), y - np.cos(t) * (92 - q))], W_, 1.3); a % 30 == 0 and C.text(x + np.sin(t) * 72, y - np.cos(t) * 72, {0: "N", 30: "3", 60: "6", -30: "33", -60: "30"}[a], 11, W_)
    C.line([(x, y - 62), (x, y - 6)], M_, 2.6); C.poly([(x, y - 66), (x - 6, y - 52), (x + 6, y - 52)], M_); C.poly([(x, y - 94), (x - 6, y - 104), (x + 6, y - 104)], Y_)
    for y_, t, v in ((.78, "GS", "171"), (.86, "WP", "4.2"), (.94, "NAC", "0°")): b.text(.03, y_, t, 7, GR, "lm"); b.text(.13, y_, v, 10, C_, "lm")
    for y_, t, v in ((.78, "RALT", "640"), (.86, "TQ", "62"), (.94, "VSI", "+0")): b.text(.97, y_, v, 10, G_, "rm"); b.text(.84, y_, t, 7, GR, "rm")
    # --- the moving map
    r = IN["map"]; C.put(r["x"], r["y"], terrain(rng, r["h"] * SS, r["w"] * SS, 64)); b = Box(C, r); b.rect(0, 0, 1, .075, (14, 13, 28)); b.rect(0, .925, 1, 1, (14, 13, 28)); x, y = b.p(.5, .74)
    for q in (60, 115, 170): C.arc(x, y, q, 215, 325, (236, 238, 244), 1.6)
    for a in (215, 325): t = np.radians(a); C.line([(x, y), (x + np.cos(t) * 170, y + np.sin(t) * 170)], (236, 238, 244), 1.2)
    b.line([(.5, .74), (.46, .5), (.62, .32), (.66, .12)], M_, 3); [b.ring(p, q, 6, C_, 2) for p, q in ((.46, .5), (.62, .32))]; b.text(.53, .5, "WP 4", 9, W_, "lm"); b.text(.69, .32, "WP 5", 9, W_, "lm")
    C.poly([(x - 2.5, y - 12), (x + 2.5, y - 12), (x + 3, y + 14), (x - 3, y + 14)], W_); C.rect(x - 14, y - 4, 28, 4, W_); C.rect(x - 6, y + 11, 12, 3, W_)
    for x_, t in ((.1, "MAP"), (.3, "FPLN"), (.5, "1:250K"), (.72, "TERR"), (.9, "TRK")): b.text(x_, .037, t, 8, C_)
    for x_, t in ((.14, "GS 171"), (.5, "DTG 4.2 NM"), (.86, "ETE 1:28")): b.text(x_, .962, t, 9, G_)
    # --- the playne from above with both nacelles, its engines and rotors
    b = Box(C, IN["eng"]); b.rect(0, 0, 1, 1, NAVY); b.text(.5, .035, "NACELLE / ENGINE", 9, C_); K = (230, 232, 238)
    b.rect(.46, .14, .54, .5, K, 5); b.rect(.18, .22, .82, .27, K, 2); b.rect(.36, .47, .64, .5, K, 2); [b.rect(q - .035, .17, q + .035, .36, "#e8953a", 2) for q in (.18, .82)]; [b.line([(q - .13, .165), (q + .13, .165)], K, 2.4) for q in (.18, .82)]
    [(b.rect(q - .075, .39, q + .075, .45, (0, 0, 0), 2), b.frame(q - .075, .39, q + .075, .45, W_, 1, 2), b.text(q, .42, "0°", 10, G_)) for q in (.18, .82)]; b.text(.5, .1, "NR 84%", 10, G_)
    for k, (t, a, c, w) in enumerate((("TQ %", "62", "62", .62), ("MGT", "705", "709", .7), ("NG %", "91", "91", .85), ("OIL", "54", "55", .5))): y_ = .58 + k * .095; b.text(.5, y_, t, 8, W_); [(b.rect(x0, y_ - .022, x0 + .26, y_ + .022, (52, 50, 76), 1), b.rect(x0, y_ - .022, x0 + .26 * w, y_ + .022, (56, 208, 108), 1), b.line([(x0 + .235, y_ - .03), (x0 + .235, y_ + .03)], R_, 2)) for x0 in (.13, .61)]; b.text(.06, y_, a, 9, G_); b.text(.94, y_, c, 9, G_)
    b.text(.06, .965, "FUEL 9 840 LB", 9, C_, "lm"); b.text(.94, .965, "XMSN OK", 9, G_, "rm")
    # --- the middle display: every system in rows of little boxes
    b = Box(C, IN["eng2"]); b.rect(0, 0, 1, 1, (18, 34, 78)); b.text(.5, .05, "SYSTEM STATUS", 9, W_); [b.text(.05, .14 + k * .07, t, 7.5, G_, "lm") for k, t in enumerate(("FUEL", "9840", "L 4910", "R 4930", "", "HYD 1", "HYD 2", "HYD 3", "", "ELEC", "APU"))]
    for j in range(5):
        for i, w in enumerate((.115, .085, .085, .115)): x0 = (.36, .5, .61, .72)[i]; b.rect(x0, .15 + j * .15, x0 + w, .24 + j * .15, (14, 24, 56), 1); b.frame(x0, .15 + j * .15, x0 + w, .24 + j * .15, "#f0a23a" if (i + j) % 3 else G_, 1.8, 1); b.text(x0 + w / 2, .195 + j * .15, str(48 + (i * 7 + j * 13) % 50), 7.5, W_)
    b.line([(.41, .24), (.41, .9), (.78, .9), (.78, .24)], (120, 160, 220), 1.2); [b.text(.92, .195 + j * .15, t, 7.5, C_) for j, t in enumerate(("ENG", "PRGB", "TAGB", "MWGB", "ICDS"))]
    # --- standby screens, the pilots' readouts, the long control unit on top, keyboards
    ball(C, IN["ball"]); b = Box(C, IN["sfd"]); b.rect(0, 0, 1, 1, (8, 20, 52), 3); x, y = b.p(.5, .435); C.disc(x, y, 34, (40, 52, 90))
    for x0, x1 in ((.02, .15), (.85, .98)): [b.line([(x0 + .02, q), (x0 + .06, q)], GR, 1) for q in np.linspace(.14, .74, 8)]
    b.rect(0, .385, .18, .485, (0, 0, 0), 1); b.text(.09, .435, "168", 8, G_); b.rect(.82, .385, 1, .485, (0, 0, 0), 1); b.text(.91, .435, "2140", 7.5, G_); b.text(.5, .92, "HDG 036", 9, W_)
    b = Box(C, IN["cdu2"]); b.rect(0, 0, 1, 1, (6, 22, 16)); b.frame(.36, .34, .64, .66, "#2fbf74", 1.6, 2); b.text(.5, .5, "WP 04", 8.5, G_); [b.text(.05, .12 + k * .13, t, 7.5, G_, "lm") for k, t in enumerate(("CNI 1/4", "V 118.70", "U 243.0", "", "TCN 41X", "IFF 1200"))]; [b.text(.95, .12 + k * .13, t, 7.5, C_, "rm") for k, t in enumerate(("GPS", "4.2 NM", "036°", "", "ETE 1:28", "STBY"))]; b.line([(.84, .7), (.86, .85), (.92, .9)], R_, 2)
    b = Box(C, IN["bar"]); b.rect(0, 0, 1, 1, (14, 26, 96)); b.text(.5, .5, "PLAYNE 123   118.700   NAV  4", 9.5, (214, 226, 255))
    b = Box(C, IN["fcp"]); b.rect(0, 0, 1, 1, (32, 35, 37), ro=150); b.rect(.3, .1, .7, .34, (6, 8, 26), 2); [b.text(x, .22, t, 5.6, (150, 190, 255)) for x, t in ((.345, "168"), (.425, "036"), (.51, "2140"), (.59, "0°"), (.655, "APR"))]
    [dial(b, q, .3, 6, k) for k, q in enumerate((.06, .14, .22, .78, .86, .94))]; [b.rect(.05 + k * .0925, .58, .12 + k * .0925, .86, (64, 69, 73), 1.5) for k in range(10)]; [b.text(.085 + k * .0925, .72, t, 4.6, W_) for k, t in enumerate(("HDG", "ALT", "SPD", "NAV", "APR", "HOV", "ATT", "BARO", "RAD", "OFF"))]
    b = Box(C, IN["keys"]); b.rect(0, 0, 1, 1, (30, 33, 35), 4, ro=150); keys(b, 6, 9, .05, .04, .95, .93, list("ABCDEFGHIJKLMNOPQRSTUVWXYZ1234567890") + ["DIR", "FPL", "COM", "NAV", "IFF", "TCN", "ILS", "SAT", "MSG", "MRK", "CLR", "ENT", "<", ">", "", "", "", ""], 7)
    # --- the panel, 2 m by 0.63 (the screens stand in front of it)
    r = IN["panel"]; b = Box(C, r); b.rect(0, 0, 1, 1, (36, 39, 41), ro=165); X = lambda x: .5 - x / 2; Y = lambda y: (1.8 - y) / .63
    for s in (1, -1):
        for x in (.735, .48): sub(b, X(s * x) - .064, Y(1.63), X(s * x) + .064, Y(1.32))
        x = X(s * .58); sub(b, x - .1, Y(1.315), x + .1, Y(1.185), ("LIGHTS  AUDIO  HEAT", "LIGHTS  WIPER  HEAT")[s < 0]); [dial(b, x - .08 + k * .032, Y(1.24), 8, k) for k in range(3)]; [switch(b, x + .025 + k * .028, Y(1.235), 1 if k % 2 else -1) for k in range(3)]
        x = X(s * .28); sub(b, x - .035, Y(1.7), x + .035, Y(1.5), "GEAR" if s > 0 else "FIRE")
        if s > 0: b.rect(x - .006, Y(1.64), x + .006, Y(1.56), (190, 194, 196), 2); b.disc(x, Y(1.55), 9, W_); [b.disc(x - .02 + k * .02, Y(1.52), 3.4, G_) for k in range(3)]
        else: [b.rect(x - .026 + k * .028, Y(1.63), x - .002 + k * .028, Y(1.56), (150, 34, 28), 2) for k in (0, 1)]; [b.text(x - .014 + k * .028, Y(1.6), str(k + 1), 8, W_) for k in (0, 1)]
        x = X(s * .28); sub(b, x - .035, Y(1.47), x + .035, Y(1.3), "NACELLE" if s > 0 else "RAMP"); [switch(b, x - .015 + k * .03, Y(1.36), 1 if k else -1) for k in (0, 1)]
        x = X(s * .58); [(b.rect(x - .06 + k * .065, Y(1.69), x - .01 + k * .065, Y(1.65), c, 2, ro=90), b.text(x - .035 + k * .065, Y(1.67), t, 6, q)) for k, (c, t, q) in enumerate((((66, 50, 22), "CAUTION", (214, 172, 92)), ((60, 24, 22), "WARNING", (224, 120, 110))))]
    # --- the ceiling panel and the console between the seats (top of the picture = toward the front)
    b = Box(C, IN["overhead"]); b.rect(0, 0, 1, 1, (38, 41, 43), ro=165)
    for i, t in enumerate(("ENG 1   APU   ENG 2", "FUEL", "HYD  ELEC", "ICE  RAIN", "LIGHTS")):
        y0 = .01 + (4 - i) * .197; sub(b, .03, y0, .97, y0 + .187, t)
        for k in range(8):
            x_ = .1 + k * .115; y_ = y0 + .11
            if (k + i) % 4 == 0: dial(b, x_, y_, 9, k)
            elif (k + i * 2) % 5 == 0: b.rect(x_ - .045, y_ - .03, x_ + .045, y_ + .03, (10, 12, 12), 2); b.text(x_, y_, ("ON", "GEN", "APU")[k % 3], 6, G_ if k % 2 else Y_)
            else: switch(b, x_, y_, 1 if (k * i) % 3 else -1)
    b = Box(C, IN["console"]); b.rect(0, 0, 1, 1, (38, 41, 43), ro=165)
    for i, (t, y0, h_) in enumerate((("ENGINE", .01, .3), ("COMM 1", .32, .13), ("COMM 2", .46, .13), ("NAV", .6, .13), ("RAMP   HOIST   LIGHTS", .74, .24))):
        sub(b, .03, y0, .97, y0 + h_, t)
        if i in (1, 2, 3): b.rect(.1, y0 + .045, .5, y0 + .105, (6, 9, 8), 2); b.text(.3, y0 + .075, ("", "243.000", "118.700", "110.30")[i], 10, "#62e08a"); dial(b, .64, y0 + .075, 9, 1); dial(b, .84, y0 + .075, 9, -1)
        elif i == 0: [b.rect(q - .035, y0 + .07, q + .035, y0 + .27, (10, 11, 12), 3) for q in (.36, .64)]; [b.text(.5, y0 + .09 + k * .055, q, 6, W_) for k, q in enumerate(("FLY", "IDLE", "OFF"))]
        else: [switch(b, .14 + k * .145, y0 + .1 + j * .08, 1 if (k + j) % 2 else -1, (200, 58, 44) if k == 2 and j else (196, 200, 202)) for k in range(6) for j in (0, 1)]
    # --- quilted lining (repeats every 0.8 m), grey; the bulkhead's
    n = 256; yy, xx = np.mgrid[0:n, 0:n] / n; p, q = (xx * 4 + yy * 4) % 1, (xx * 4 - yy * 4) % 1; dp, dq = np.minimum(p, 1 - p), np.minimum(q, 1 - q); d = np.minimum(dp, dq); puff = np.clip(d / .5, 0, 1) ** .5; light = (p - .5) * -.10 + (q - .5) * .10
    a = np.array([148, 154, 154.]) * (.74 + .34 * puff + light + .025 * wrapnoise(rng, n, n, 2, 2))[..., None]; a = np.where((d < .022)[..., None], a * .72, a); a = np.where((np.hypot(dp, dq) < .06)[..., None], np.array([198, 202, 200.]), a); tile(C, IN["quilt"], a); r = IN["quilt"]; C.rect(r["x"], r["y"], r["w"], r["h"], None, 165, 40)
    r = IN["bulk"]; H_, W = r["h"] * SS, r["w"] * SS; k = W / 2.6; reps = (int(H_ / k / .8) + 2, int(W / k / .8) + 2, 1); s = zoom(a, (.8 * k / n, .8 * k / n, 1), order=1); C.put(r["x"], r["y"], np.tile(s, reps)[:H_, :W]); C.rect(r["x"], r["y"], r["w"], r["h"], None, 165, 40)
    # --- the floor: greenish rough panels with rails for the seats and tie-down rings
    r = IN["floor"]; h, w = r["h"] * SS, r["w"] * SS; C.put(r["x"], r["y"], np.array([104, 118, 106.]) * (1 + .06 * wrapnoise(rng, h, w, 40, 1.2) + .05 * wrapnoise(rng, h, w, 1, 1))[..., None]); C.rect(r["x"], r["y"], r["w"], r["h"], None, 190, 20); b = Box(C, r); hw = I["floorHW"]; U = lambda x: .5 - x / (2 * hw)
    for x in (-.62, -.2, .2, .62): x_, y_ = b.p(U(x) - .016, 0); C.rect(x_, y_, .032 * r["w"], r["h"], (70, 76, 74), 120, 170); C.dots([(x_ + .016 * r["w"], y_), (x_ + .016 * r["w"], y_ + r["h"])], 7, 1.9, (28, 31, 30))
    for x in (-.41, .41):
        for y_ in (.25, .75): X_, Y2 = b.p(U(x), y_); C.disc(X_, Y2, 9, (52, 56, 54), 150, 60); C.ring(X_, Y2, 9, (150, 156, 152), 1.2); C.ring(X_, Y2 + .5, 5.2, (206, 209, 206), 2); C.disc(X_, Y2 - 5, 2.2, (150, 154, 150))
    b.line([(0, .004), (1, .004)], (66, 74, 68), 2); [C.dots([(r["x"], r["y"] + r["h"] * q), (r["x"] + r["w"], r["y"] + r["h"] * q)], 9, .9, (80, 90, 82)) for q in (.03, .97)]
    # --- troop seats: grey-green cloth and webbing; the pilots' padded seats
    CL = (74, 82, 70); r = IN["troopC"]; weave(C, r, CL, rng, 2, .12); b = Box(C, r); [b.rect(0, q, 1, q + .06, col(np.array(CL) * .8)) for q in (.0, .94)]; [b.line([(0, q), (1, q)], (122, 130, 112), 1) for q in (.07, .93)]; [b.line([(q, 0), (q, 1)], col(np.array(CL) * .72), 3) for q in (.03, .97)]; C.shade(r["x"], r["y"], r["w"], r["h"], lambda h, w: np.interp(np.linspace(0, 1, h), [0, .25, .6, 1], [.62, .95, 1.06, 1])[:, None] * np.ones((1, w)))
    r = IN["troopB"]; weave(C, r, (62, 69, 60), rng, 2, .1); b = Box(C, r); b.frame(.03, .03, .97, .97, (98, 106, 90), 1.4, 6)
    for q in (.3, .7): b.rect(q - .055, 0, q + .055, 1, (94, 100, 82)); [b.line([(q + k, 0), (q + k, 1)], (124, 130, 108), 1) for k in (-.045, .045)]
    b.rect(0, .62, 1, .74, (94, 100, 82)); [b.line([(0, q), (1, q)], (124, 130, 108), 1) for q in (.635, .725)]; b.rect(.43, .6, .57, .76, (176, 181, 180), 3, ro=90, me=200)
    r = IN["crewB"]; weave(C, r, "#3f4540", rng); b = Box(C, r); [(b.line([(.06, q), (.94, q)], (34, 38, 35), 3), b.line([(.06, q + .008), (.94, q + .008)], (84, 91, 84), 1)) for q in np.linspace(.14, .86, 5)]; b.frame(.04, .02, .96, .98, (34, 38, 35), 3, 12)
    for s in (-1, 1): b.poly([(.5 + s * .12, 0), (.5 + s * .23, 0), (.5 + s * .2, .8), (.5 + s * .1, .8)], (98, 102, 88)); [b.line([(.5 + s * k0, 0), (.5 + s * k1, .8)], (128, 132, 116), 1) for k0, k1 in ((.135, .112), (.215, .188))]; b.rect(.5 + s * .16 - .07, .76, .5 + s * .16 + .07, .82, (176, 181, 180), 3, ro=90, me=200)
    r = IN["crewC"]; weave(C, r, "#3f4540", rng); b = Box(C, r); [(b.line([(q, .05), (q, .95)], (34, 38, 35), 3), b.line([(q + .01, .05), (q + .01, .95)], (84, 91, 84), 1)) for q in (.25, .5, .75)]; b.frame(.04, .04, .96, .96, (34, 38, 35), 3, 12)
    r = IN["head"]; weave(C, r, "#2d312e", rng, 4, .06); b = Box(C, r); b.frame(.05, .07, .95, .93, (70, 76, 70), 2, 9)
    r = IN["hood"]; weave(C, r, "#26292a", rng, 2, .07); b = Box(C, r); [b.line(q, (18, 19, 20), 2) for q in ([(.02, .72), (.98, .72)], [(.33, .05), (.33, .7)], [(.67, .05), (.67, .7)])]; b.line([(.02, .735), (.98, .735)], (56, 60, 61), 1)
    r = IN["box"]; b = Box(C, r); b.rect(0, 0, 1, 1, (64, 69, 70), ro=150)
    for i, (y0, h_) in enumerate(((.02, .2), (.24, .14), (.4, .24), (.66, .14), (.82, .16))):
        b.rect(.05, y0, .95, y0 + h_, (38, 41, 42), 4, ro=130); b.frame(.05, y0, .95, y0 + h_, (104, 110, 112), 1.4, 4)
        if i % 2 == 0: [b.line([(.12, y0 + .03 + k * .022), (.55, y0 + .03 + k * .022)], (16, 17, 17), 2.4) for k in range(int((h_ - .04) / .022))]; b.disc(.72, y0 + h_ / 2, 7, (150, 155, 152)); b.disc(.86, y0 + h_ / 2, 3.4, "#38e070")
        else: [(b.disc(.18 + k * .2, y0 + h_ / 2, 8, (24, 26, 26)), b.disc(.18 + k * .2, y0 + h_ / 2, 5, (146, 151, 148))) for k in range(4)]
    spots(C, IN["swatches"], I["IN_SPOTS"]); return C

def materials(g):
    return gltf(g, outside(), inside(), src, {"cabinGlass": dict(doubleSided=True, alphaMode="BLEND", pbrMetallicRoughness=dict(baseColorFactor=[.3, .38, .42, .24], metallicFactor=.7, roughnessFactor=.04))})
if __name__ == "__main__": n, tris, draws = pack(src, dst, materials); print(f"v22: {n // 1024} KB, {tris} triangles, {draws} draws")
