"""Paints Test3's Chinook: worn green paint with joints, rivets, walkways and soot; its cabin and cockpit.
    python3 scripts/next/paint_ch47.py <unpainted ch47.glb> <out.glb>     [LOOK=<folder>: saves the pictures too]"""
import json, os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from mil_paint import *
from cabin_paint import Box, ball, terrain, tile, wrapnoise, W_, Y_, G_, C_, M_, R_, GR
src, dst = sys.argv[1:3]; I = json.load(open(src[:-4] + ".json")); OUT, IN = I["OUT"], I["IN"]; rng = np.random.default_rng(47)
GREEN = np.array(rgb(I["paint"]), float) * .84; DEEP, PALE = GREEN * .78, GREEN * 1.18 + 6; SEAM = tuple((GREEN * .56).astype(int)); STRIPE = rgb(I["livery"]["stripe"]); MARK = tuple((GREEN * .4).astype(int))
hull = np.array(I["hull"])[::-1]; H = lambda z: [np.interp(z, hull[:, 0], hull[:, k]) for k in range(1, 5)]
FRAMES = [5.0 - .51 * k for k in range(24)]; FWD = [7.55, 6.93, 6.15, 5.35]
wavy = lambda z, k=0: .05 * np.sin(z * 2.1 + k) + .03 * np.sin(z * 4.7 + k * 2)
col = lambda a: tuple(int(v) for v in np.clip(a, 0, 255))

def streaks(shape, amount, along=0):
    h, w = shape; q = (34, 1.6) if along == 0 else (1.6, 34); n = zoom(gaussian_filter(rng.standard_normal((h // 2 + 2, w // 2 + 2)), q), 2, order=1)[:h, :w]; n /= n.std(); return 1 - amount * np.clip(n - .6, 0, 2)
def outside():
    C = Canvas(2048, 2048, col(GREEN), 150); side, top, bot, front, back = (View(C, OUT[k]) for k in ("side", "top", "bot", "front", "back"))
    # --- the green: sun-faded on top, dustier low down, stained by rain and by the engines
    z, y = side.grid(); dust = np.clip((1.25 - y) / .8, 0, 1) * .3; faded = np.clip((y - 2.6) / 1.4, 0, 1) * .22; a = lay(col(GREEN), (col(PALE), faded), ((122, 112, 88), dust))
    side.put(a * (worn(rng, z.shape, .035) * streaks(z.shape, .035))[..., None]); side.rough(np.full(z.shape, 152) + 22 * worn(rng, z.shape, .3) - 22)
    z, x = top.grid(); top.put(lay(col(GREEN), (col(PALE), np.full(z.shape, .22))) * worn(rng, z.shape, .045)[..., None])
    z, x = bot.grid(); bot.put(lay(col(DEEP), ((112, 104, 84), np.full(z.shape, .16))) * (worn(rng, z.shape, .05) * streaks(z.shape, .06, 1))[..., None])
    for V_ in (front, back): x, y = V_.grid(); V_.put(lay(col(GREEN), (col(PALE), np.clip((y - 2.6) / 1.4, 0, 1) * .22), ((122, 112, 88), np.clip((1.25 - y) / .8, 0, 1) * .25)) * worn(rng, y.shape, .035)[..., None])
    # --- skin: a joint at every second frame, rows of rivets at the others, long joints along the body
    for i, q in enumerate(FRAMES):
        if q < -7.6: continue
        _, t, m, b = H(q); on = i % 2 == 0
        if on: side.seam([(q, b), (q, t + .02)], SEAM, rivets=5); top.seam([(q, .0), (q, 1.37)], SEAM, rivets=5); bot.seam([(q, 0), (q, 1.37)], col(DEEP * .62), rivets=5)
        else: side.C.dots([side.p(q, b), side.p(q, t)], 5, .42, col(GREEN * .72)); top.C.dots([top.p(q, 0), top.p(q, 1.37)], 5, .42, col(GREEN * .78)); bot.C.dots([bot.p(q, 0), bot.p(q, 1.37)], 5, .42, col(DEEP * .75))
    for q in FWD: _, t, m, b = H(q); side.seam([(q, b), (q, min(t, 4.2) if q > 6.5 else t)], SEAM, rivets=5); top.seam([(q, 0), (q, 1.4)], SEAM, rivets=5); bot.seam([(q, 0), (q, 1.4)], col(DEEP * .62), rivets=5)
    for v in (2.62, 1.5): side.seam([(5.3 if v > 2 else 6.9, v), (-7.15, v)], SEAM, .9, rivets=5)
    for v in (.92,): top.seam([(6.2, v), (-7.3, v)], SEAM, .9, rivets=5)
    for v in (.45, .95): bot.seam([(6.6, v), (-4.9, v)], col(DEEP * .62), .9, rivets=5)
    # the ramp and the door above it
    ramp = [(-4.9, .86), (-7.15, 1.3)]; side.line([(-4.9, .5)] + ramp + [(-7.15, 2.93), (-7.8, 2.93)], col(GREEN * .34), 2.2); side.line([(-7.15, 1.3), (-7.8, 1.45)], col(GREEN * .34), 2.2); bot.line([(-4.9, 0), (-4.9, 1.4)], col(DEEP * .4), 2.4)
    for q in (-5.4, -5.9, -6.4, -6.9): bot.seam([(q, 0), (q, 1.3)], col(DEEP * .62), .9, rivets=5)
    # rings of screws round the round windows, frames round the cockpit's
    for zc, yc, r in I["ports"]: x_, y_ = side.p(zc, yc); [C.disc(x_ + np.cos(q) * (r + .085) * 126, y_ + np.sin(q) * (r + .085) * 126, .8, col(GREEN * .62)) for q in np.linspace(0, 2 * np.pi, 25)[:-1]]
    # fuel pods: joints, caps, panels, the drain and the nav light's plate
    for q in (3.0, 2.0, 1.0, 0, -1.0, -2.0, -3.0, -4.3, -5.0): side.seam([(q, .58), (q, 1.76)], SEAM, .9, rivets=5); top.seam([(q, 1.4), (q, 1.9)], SEAM, .9, rivets=5)
    side.seam([(3.4, 1.16), (-5.5, 1.16)], SEAM, .8, rivets=5)
    for q in (2.5, .5, -2.5): x_, y_ = side.p(q, 1.52); C.disc(x_, y_, 9, col(GREEN * .8)); C.ring(x_, y_, 9, col(GREEN * .45), 1.2); C.ring(x_, y_, 12, (170, 60, 48), 1.1); C.line([(x_ - 5, y_), (x_ + 5, y_)], col(GREEN * .4), 1.4)
    for q, v, w, t_ in ((1.5, .88, .6, .3), (-.5, .88, .6, .3), (-1.5, .88, .5, .3), (-3.6, .9, .5, .3), (2.5, .88, .5, .3), (-3.6, 1.42, .5, .24), (5.65, 1.12, .4, .3), (4.6, 2.86, .4, .22), (-5.6, 2.86, .5, .22), (-6.6, 2.1, .45, .5), (-6.6, 2.75, .45, .22), (-5.5, 1.4, .5, .5)): side.hatch(q, v, w, t_, SEAM)
    for q, v in ((3.5, .0), (1.2, .0), (-1.2, .0), (4.5, .7), (-3.4, .7), (5.8, .3)): bot.hatch(q, v + .25, .5, .32, col(DEEP * .6))
    # pylons: doors that fold down to stand on, louvres, a grille at the back
    side.seam([(6.9, 3.42), (4.0, 3.42)], SEAM, 1, rivets=5); side.seam([(-2.5, 3.44), (-7.7, 3.44)], SEAM, 1, rivets=5)
    for a, c, v0, v1 in ((6.5, 5.75, 3.52, 4.0), (5.65, 4.8, 3.52, 4.0), (-3.0, -4.15, 3.55, 4.2), (-4.3, -5.45, 4.1, 4.86), (-5.6, -6.7, 4.1, 4.86)):
        q = [(a, v0), (c, v0), (c, v1), (a, v1), (a, v0)]; side.line(q, SEAM, 1.5); [side.C.disc(*side.p(e, v0 + .035), 2, col(PALE * 1.15)) for e in np.linspace(a - .1, c + .1, 5)]; side.line([(a - .06, v1 - .05), (c + .06, v1 - .05)], col(GREEN * .78), 1)
    for q in (-6.85, -7.2): side.seam([(q, 3.44), (q, 5.05)], SEAM, .9, rivets=5)
    for k in range(9): side.line([(6.72, 3.62 + k * .055), (6.58, 3.62 + k * .055)], col(GREEN * .3), 2.2)
    for q in (6.3, 5.3, 4.5): top.seam([(q, 0), (q, .74)], SEAM, .9, rivets=5)
    for q in (3.6, 2.6, 1.6, .6, -.4, -1.4): top.line([(q, .0), (q, .42)], SEAM, 1.2)
    for q in (-3.4, -4.4, -5.4, -6.4): top.seam([(q, 0), (q, .8)], SEAM, .9, rivets=5)
    for q in (3.1, 2.1, 1.1, .1, -.9, -1.9): side.seam([(q, 3.25), (q, 3.44)], SEAM, .9)
    # where people may walk on the roof: dark rough paint, edged with a thin line
    for q0, q1 in ((3.6, -2.2),):
        x_, y_ = top.p(q0, .47); w_, h_ = (q0 - q1) * 126, .36 * 126; C.put(int(x_), int(y_), np.array(col(GREEN * .5), float) * (1 + .12 * rng.standard_normal((int(h_) * SS, int(w_) * SS)))[..., None]); C.rect(x_, y_, w_, h_, None, 240); C.frame(x_, y_, w_, h_, col(PALE * 1.1), 1.2)
    # yellow warnings and little stencils (no words: both sides share this picture)
    for q0, q1, v in ((-4.95, -7.1, .0),): side.line([(q0, .9), (q1, 1.33)], col(np.array(STRIPE) * .8), 1.3)
    side.line([(-2.55, 4.5), (-7.4, 4.93)], STRIPE, 0) if False else None
    band = lambda v0, v1, c: side.poly([(-3.02, v0), (-7.36, v0), (-7.3, v1), (-3.14, v1)], c, ro=120)
    band(4.905, 4.955, STRIPE); band(4.975, 4.99, STRIPE); back.poly([(0, 4.905), (.8, 4.905), (.8, 4.955), (0, 4.955)], STRIPE)
    x_, y_ = side.p(5.15, 2.3); C.poly([(x_ - 8, y_ - 6), (x_ + 8, y_ - 6), (x_, y_ + 8)], (186, 58, 48)); C.poly([(x_ - 4.4, y_ - 4), (x_ + 4.4, y_ - 4), (x_, y_ + 4)], (222, 222, 214))
    for q, v in ((4.7, 1.72), (3.2, 2.5), (.75, 1.72), (-1.3, 2.5), (-3.3, 1.9), (-5.2, 1.95), (-6.3, 2.5), (2.0, .7), (-.2, .7), (-4.6, .75), (6.0, 3.7), (-3.5, 4.35)): x_, y_ = side.p(q, v); [C.rect(x_, y_ + 3 * k, 13 - 4 * (k % 2), 1.2, MARK) for k in range(3)]
    for q, v in ((.8, .7), (-2.7, .6), (5.5, .5)): x_, y_ = bot.p(q, v); [C.rect(x_, y_ + 3 * k, 13 - 4 * (k % 2), 1.2, col(DEEP * .5)) for k in range(3)]
    # --- soot behind the engines and on the tail, oil under the rotor heads, a dark run below each fuel cap
    z, y = side.grid(); soot = np.exp(-((y - 3.45) / .42) ** 2) * np.clip((-6.2 - z) / .8, 0, 1) * .55 * np.clip((y - 2.95) / .3, 0, 1) + np.exp(-((y - 4.0) / .7) ** 2) * np.clip((-6.9 - z) / .8, 0, 1) * .25; oil = np.clip((y - 3.6) / .7, 0, 1) * np.exp(-((z - 6.2) / .5) ** 2) * .16 + np.clip((y - 4.3) / .7, 0, 1) * np.exp(-((z + 5.6) / .6) ** 2) * .16
    r = OUT["side"]; C.shade(r["x"], r["y"], r["w"], r["h"], lambda a, b: (1 - soot - oil * streaks((a, b), .5))[..., None] * np.array([1, .985, .95]))
    z, x = top.grid(); shore = np.interp(z.ravel(), *np.array(I["shoulder"])[::-1].T).reshape(z.shape); soot = np.exp(-((x - .95) / .4) ** 2) * np.clip((-6.3 - z) / .7, 0, 1) * .5 * np.clip((shore - x) / .3, 0, 1); r = OUT["top"]; C.shade(r["x"], r["y"], r["w"], r["h"], lambda a, b: 1 - soot)
    x, y = back.grid(); r = OUT["back"]; C.shade(r["x"], r["y"], r["w"], r["h"], lambda a, b: 1 - .4 * np.exp(-((y - 3.4) / .7) ** 2) * np.clip(x / 1.2, .2, 1) * np.clip((y - 2.95) / .3, 0, 1))
    # nose and tail from the front and back
    front.seam([(0, .7), (0, 1.55)], SEAM, .9); front.line([(0, 1.62), (.4, 1.6), (.9, 1.5)], SEAM, 1.4); front.seam([(0, 1.05), (.95, 1.05)], SEAM, .9, rivets=5); front.line([(.12, 1.5), (.5, 1.46), (.52, 1.12), (.12, 1.1), (.12, 1.5)], SEAM, 1.3)
    for v in (3.6, 3.95): front.seam([(0, v), (.66, v)], SEAM, .9, rivets=5)
    for k in range(6): front.line([(.0, 3.66 + k * .045), (.3, 3.66 + k * .045)], col(GREEN * .3), 2.2)
    back.line([(0, 2.93), (1.0, 2.93)], col(GREEN * .34), 2); back.seam([(.5, 2.95), (.5, 4.9)], SEAM, .9, rivets=5); [back.line([(.05, 3.8 + k * .05), (.4, 3.8 + k * .05)], col(GREEN * .28), 2.4) for k in range(10)]
    # --- engines: cowling joints and latches, then bare metal browned by heat
    r = OUT["engine"]; b = Box(C, r); h, w = r["h"] * SS, r["w"] * SS; u = np.linspace(0, 1, w)[None].repeat(h, 0); v = np.linspace(0, 1, h)[:, None].repeat(w, 1); hot = soft(u - .865, .012); warm = np.clip((u - .6) / .27, 0, 1) * .4
    C.put(r["x"], r["y"], lay(col(GREEN), (col(PALE), np.clip(.5 - v, 0, 1) * .4), ((56, 50, 42), warm), ((126, 104, 78), hot)) * (worn(rng, u.shape, .05) * np.where(hot > .5, 1 + .12 * np.sin(u * 160), 1))[..., None]); C.rect(r["x"] + r["w"] * .865, r["y"], r["w"] * .135, r["h"], None, 110, 200); C.rect(r["x"], r["y"], r["w"] * .035, r["h"], (150, 152, 150), 90, 220)
    for q in (.05, .2, .42, .64, .84): b.line([(q, 0), (q, 1)], SEAM, 1.3); C.dots([(r["x"] + r["w"] * q + 4, r["y"]), (r["x"] + r["w"] * q + 4, r["y"] + r["h"])], 6, .5, SEAM)
    b.line([(.05, .5), (.84, .5)], SEAM, 1.6); b.line([(.05, .16), (.84, .16)], SEAM, 1.1); [b.rect(q, .47, q + .03, .53, col(PALE * 1.1), 1) for q in (.1, .3, .5, .72)]; b.rect(.46, .24, .6, .4, col(GREEN * .9), 2); b.frame(.46, .24, .6, .4, SEAM, 1.2, 2); [b.line([(.24, .22 + k * .035), (.38, .22 + k * .035)], col(GREEN * .32), 2) for k in range(6)]; b.line([(.68, 0), (.68, 1)], (176, 62, 48), 1.8)
    # --- rotor blade: black, a worn metal front edge, a yellow tip
    r = OUT["blade"]; b = Box(C, r); weave(C, r, (31, 33, 34), rng, 3, .03); C.rect(r["x"], r["y"], r["w"], r["h"], None, 165, 0); b.rect(.02, 0, 1, .12, (112, 116, 118), ro=95, me=200); [b.line([(q, 0), (q, 1)], (30, 32, 33), 1.4) for q in np.arange(.12, .95, .083)]; b.line([(.1, .5), (1, .5)], (54, 57, 58), 1); b.rect(.943, 0, 1, 1, STRIPE, ro=140, me=0); b.rect(.943, 0, 1, .12, tuple(int(v * .82) for v in STRIPE)); b.rect(.74, .86, .8, 1, (92, 96, 98)); b.rect(0, 0, .06, 1, (74, 78, 80), ro=110, me=170); C.shade(r["x"], r["y"], r["w"], r["h"], lambda a, b_: np.repeat(np.interp(np.linspace(0, 1, a), [0, .3, 1], [1.05, 1.05, .9])[:, None], b_, 1))
    # --- intake mesh, wheels, plain spots
    r = OUT["mesh"]; H_ = r["h"] * SS; yy, xx = np.mgrid[0:H_, 0:H_]; rr = np.hypot(xx - H_ / 2, yy - H_ / 2) / (H_ / 2); g = ((xx % 6 < 2) | (yy % 6 < 2)) * 1.; a = np.where(g[..., None] > 0, 116, 20) * np.interp(rr, [0, .8, 1], [1.1, .9, .6])[..., None]; a = np.where((np.abs(rr - .5) < .03)[..., None] | (rr > .92)[..., None] | (rr < .14)[..., None], 128, a); C.put(r["x"], r["y"], np.repeat(a, 3, 2) if a.shape[2] == 1 else a); C.rect(r["x"], r["y"], r["w"], r["h"], None, 120, 160)
    rim(C, OUT["hub"], (196, 200, 196)); tyre(C, OUT["tread"]); spots(C, OUT["swatches"], I["SPOTS"]); return C

def keys(b, cols, rws, x0, y0, x1, y1, labels=None, h=6):
    dx, dy = (x1 - x0) / cols, (y1 - y0) / rws
    for j in range(rws):
        for i in range(cols):
            a, c = x0 + i * dx, y0 + j * dy; b.rect(a + dx * .1, c + dy * .12, a + dx * .9, c + dy * .88, (66, 71, 78), 2, ro=90); t = labels[(j * cols + i) % len(labels)] if labels else ""; t and b.text(a + dx / 2, c + dy / 2, t, h, W_)

def inside():
    C = Canvas(2048, 1024, (74, 78, 74), 150)
    # --- each pilot's flight display: the ball turns in the round window near the top
    b = Box(C, IN["pfd"]); b.rect(0, 0, 1, 1, (6, 8, 11)); cx, cy = b.p(.5, .5 - .045 / .26)
    C.disc(cx, cy, 94, (30, 34, 40)); C.disc(cx, cy, 90, (4, 5, 7))
    for a in (-60, -45, -30, -20, -10, 0, 10, 20, 30, 45, 60): t = np.radians(a); q = 104 if a % 30 == 0 else 100; C.line([(cx + np.sin(t) * 92, cy - np.cos(t) * 92), (cx + np.sin(t) * q, cy - np.cos(t) * q)], W_, 1.8)
    for x0, x1, v, t in ((.01, .1, "118", "KTS"), (.9, .99, "840", "FT")): b.rect(x0, .1, x1, .56, (20, 26, 34), 2); [b.line([(x0 + .01, q), (x0 + .035, q)], GR, 1) for q in np.linspace(.13, .53, 11)]
    for x_, v in ((.085, "118"), (.915, "840")): b.rect(x_ - .085, .3, x_ + .085, .36, (0, 0, 0), 2); b.frame(x_ - .085, .3, x_ + .085, .36, W_, 1.2, 2); b.text(x_, .33, v, 13, G_)
    for x_, t, c in ((.1, "118 K", G_), (.32, "ALT", G_), (.52, "HDG", G_), (.72, "FD", C_), (.92, "500", M_)): b.text(x_, .03, t, 9, c)
    x, y = b.p(.5, .98); C.disc(x, y, 86, (18, 22, 28))
    for a in range(-70, 71, 10): t = np.radians(a); q = 10 if a % 30 == 0 else 5; C.line([(x + np.sin(t) * 86, y - np.cos(t) * 86), (x + np.sin(t) * (86 - q), y - np.cos(t) * (86 - q))], W_, 1.3); a % 30 == 0 and C.text(x + np.sin(t) * 66, y - np.cos(t) * 66, {0: "N", 30: "3", 60: "6", -30: "33", -60: "30"}[a], 11, W_)
    C.line([(x, y - 58), (x, y - 6)], M_, 2.6); C.poly([(x, y - 62), (x - 6, y - 48), (x + 6, y - 48)], M_); C.poly([(x, y - 88), (x - 6, y - 98), (x + 6, y - 98)], Y_)
    for y_, t, v in ((.84, "GS", "116"), (.93, "WP", "2.4")): b.text(.03, y_, t, 7, GR, "lm"); b.text(.12, y_, v, 10, C_, "lm")
    for y_, t, v in ((.84, "RALT", "210"), (.93, "TQ", "54")): b.text(.97, y_, v, 10, G_, "rm"); b.text(.84, y_, t, 7, GR, "rm")
    # --- the shared map
    r = IN["map"]; C.put(r["x"], r["y"], terrain(rng, r["h"] * SS, r["w"] * SS, 64)); b = Box(C, r); b.rect(0, 0, 1, .075, (8, 11, 14)); b.rect(0, .925, 1, 1, (8, 11, 14)); x, y = b.p(.5, .62)
    for q in (50, 100): C.ring(x, y, q, (234, 238, 242), 1.3)
    b.line([(.5, .62), (.44, .42), (.66, .28), (.72, .12)], M_, 3); [b.ring(p, q, 6, C_, 2) for p, q in ((.44, .42), (.66, .28))]; b.text(.52, .42, "LZ 2", 9, W_, "lm"); b.text(.73, .28, "WP 7", 9, W_, "lm")
    C.poly([(x - 3, y - 14), (x + 3, y - 14), (x + 4, y + 12), (x - 4, y + 12)], W_); [C.ring(x, y + d, 10, W_, 1.4) for d in (-13, 12)]
    for x_, t in ((.12, "MAP"), (.32, "FPLN"), (.52, "1:50K"), (.72, "TERR"), (.9, "NORTH")): b.text(x_, .037, t, 8, C_)
    for x_, t in ((.14, "GS 116"), (.5, "DTG 2.4 KM"), (.86, "ETE 1:18")): b.text(x_, .962, t, 9, G_)
    # --- engines and rotors
    b = Box(C, IN["eng"]); b.rect(0, 0, 1, 1, (7, 9, 12)); b.text(.5, .035, "ENGINE", 9, C_)
    for i, (t, hi, val) in enumerate((("TQ %", .62, "54"), ("PTIT", .7, "720"), ("N1 %", .84, "91"))):
        x0 = .08 + i * .31; b.text(x0 + .11, .09, t, 8, W_)
        for k in (0, 1): a = x0 + k * .13; b.rect(a, .13, a + .09, .5, (26, 31, 38), 1); b.rect(a, .5 - .37 * hi * (.985 if k else 1), a + .09, .5, (56, 208, 108), 1); b.line([(a - .01, .175), (a + .1, .175)], R_, 2.4); b.line([(a - .01, .21), (a + .1, .21)], Y_, 1.6); b.text(a + .045, .53, val, 8, G_)
    x, y = b.p(.5, .72); C.arc(x, y, 38, 150, 390, (60, 66, 74), 6); C.arc(x, y, 38, 300, 350, G_, 6); C.arc(x, y, 38, 372, 390, R_, 6); t = np.radians(330); C.line([(x, y), (x + np.cos(t) * 32, y + np.sin(t) * 32)], W_, 2.6); C.text(x, y + 20, "NR 100", 9, G_)
    for i, (t, v) in enumerate((("FUEL", "4820"), ("XMSN", "88°"), ("OIL 1", "52"), ("OIL 2", "51"))): x_ = .05 + (i % 2) * .5; y_ = .9 + (i // 2) * .055; b.text(x_, y_, t, 7, GR, "lm"); b.text(x_ + .24, y_, v, 9, G_, "lm")
    ball(C, IN["ball"])
    # --- a standby display (its horizon turns in the round window), and the lamp in a fire handle
    b = Box(C, IN["sfd"]); b.rect(0, 0, 1, 1, (6, 8, 11), 3); x, y = b.p(.5, .5 - .006 / .092); C.disc(x, y, 34, (40, 45, 52))
    for x0, x1 in ((.02, .17), (.83, .98)): b.rect(x0, .12, x1, .76, (24, 30, 38), 2); [b.line([(x0 + .02, q), (x0 + .06, q)], GR, 1) for q in np.linspace(.18, .7, 8)]
    b.rect(0, .39, .19, .5, (0, 0, 0), 1); b.text(.095, .445, "118", 8, G_); b.rect(.81, .39, 1, .5, (0, 0, 0), 1); b.text(.905, .445, "840", 8, G_); b.text(.5, .92, "HDG 036", 9, W_); b.text(.12, .92, "STD", 7, C_)
    b = Box(C, IN["fire"]); b.rect(0, 0, 1, 1, (92, 24, 20), 3, ro=60); b.text(.5, .5, "FIRE PULL", 21, (250, 226, 214))
    # --- keypad unit and the overhead panel
    b = Box(C, IN["cdu"]); b.rect(0, 0, 1, 1, (32, 35, 36), 6, ro=130); b.rect(.12, .04, .88, .4, (7, 18, 12), 3, ro=60); [b.text(.16, .09 + k * .075, t, 7.5, c, "lm") for k, (t, c) in enumerate((("FPLN  1/3", G_), ("WP06 TRI 2.4", G_), ("WP07 LZ2 5.1", C_), ("GS 116 ETE 1:18", G_)))]
    [b.rect(x_, .09 + k * .08, x_ + .06, .13 + k * .08, (92, 97, 100), 1) for x_ in (.03, .91) for k in range(4)]; keys(b, 5, 6, .06, .45, .94, .97, list("ABCDEFGHIJKLMNOPQRSTUVWXYZ0123"), 6.5)
    def dial(b, x_, y_, R=9, a=0): b.disc(x_, y_, R, (18, 20, 20), ro=110); b.disc(x_, y_, R * .66, (92, 97, 98), ro=90); X_, Y2 = b.p(x_, y_); C.line([(X_, Y2), (X_ + np.sin(a) * R * .62, Y2 - np.cos(a) * R * .62)], W_, 1.5)
    def switch(b, x_, y_, up=1, c=(196, 200, 202)): b.disc(x_, y_, 5, (22, 24, 24)); X_, Y2 = b.p(x_, y_); C.line([(X_, Y2), (X_, Y2 - 7 * up)], c, 3); C.disc(X_, Y2 - 7 * up, 2.2, c)
    def sub(b, x0, y0, x1, y1, t=""): b.rect(x0, y0, x1, y1, (50, 54, 53), 4, ro=155); b.frame(x0, y0, x1, y1, (98, 104, 102), 1, 4); [b.disc(x_, y_, 1.8, (134, 140, 138)) for x_ in (x0 + .022, x1 - .022) for y_ in (y0 + .009, y1 - .009)]; t and b.text((x0 + x1) / 2, y0 + .014, t, 6.5, W_)
    b = Box(C, IN["overhead"]); b.rect(0, 0, 1, 1, (62, 67, 65), ro=165)
    for i, t in enumerate(("FADEC", "ENG COND", "HYD", "ELECT", "FUEL CONTR", "ANTI-ICE", "LIGHTING")): # (the front end is the bottom of the picture)
        y0 = .01 + (6 - i) * .1405; sub(b, .03, y0, .97, y0 + .132, t)
        if i == 1: b.rect(.16, y0 + .04, .84, y0 + .115, (28, 30, 30), 3); continue
        for k in range(7):
            x_ = .11 + k * .13; y_ = y0 + .078
            if (k + i) % 4 == 0: dial(b, x_, y_, 10, k)
            elif (k + i * 2) % 5 == 0: b.rect(x_ - .05, y_ - .02, x_ + .05, y_ + .02, (14, 16, 16), 2); b.text(x_, y_, ("ON", "GEN", "APU")[k % 3], 6, G_ if k % 2 else Y_)
            else: switch(b, x_, y_, 1 if (k * i) % 3 else -1)
            b.rect(x_ - .035, y_ + .034, x_ + .035, y_ + .038, (190, 194, 192))
    # --- the console between the seats (top of the picture = toward the panel)
    b = Box(C, IN["console"]); b.rect(0, 0, 1, 1, (58, 62, 61), ro=165); sub(b, .03, .005, .97, .30); 
    for i, (t, y0, h_) in enumerate((("COMM 1", .31, .09), ("COMM 2", .405, .09), ("AFCS", .5, .09), ("CARGO HOOK", .595, .09), ("NAV", .69, .09), ("STEERING", .785, .09), ("RAMP  LIGHTS", .88, .11))):
        sub(b, .03, y0, .97, y0 + h_, t)
        if i in (0, 1, 4): b.rect(.1, y0 + .03, .5, y0 + .07, (6, 9, 8), 2); b.text(.3, y0 + .05, ("243.000", "118.700", "", "", "110.30")[i], 11, "#ffb648"); dial(b, .64, y0 + .052, 10, 1); dial(b, .84, y0 + .052, 10, -1)
        elif i == 2: [(b.rect(.09 + k * .22, y0 + .03, .25 + k * .22, y0 + .072, (22, 25, 25), 2), b.text(.17 + k * .22, y0 + .051, ("CYCL", "HDG", "ALT", "OFF")[k], 7, G_ if k < 3 else GR)) for k in range(4)]
        else: [switch(b, .14 + k * .145, y0 + .06, 1 if k % 2 else -1, (200, 58, 44) if i == 3 and k == 2 else (196, 200, 202)) for k in range(6)]
    # --- the instrument panel, 2 m by 0.76 (screens stand in front of it)
    r = IN["panel"]; b = Box(C, r); b.rect(0, 0, 1, 1, (58, 62, 61), ro=165); X = lambda x: .5 - x / 2; Y = lambda y: (1.83 - y) / .76
    for x in (.735, .49, 0, -.49, -.735): sub(b, X(x + .118), Y(1.655), X(x - .118), Y(1.345))
    # beside the middle display: a standby display each side (real parts), a small switch panel under it
    for s in (-1, 1): a, c = sorted((X(s * .128), X(s * .352))); sub(b, a, Y(1.655), c, Y(1.465)); sub(b, a, Y(1.45), c, Y(1.345), "STBY" if s > 0 else "CLOCK"); [switch(b, a + .022 + k * .023, Y(1.39), 1 if k % 2 else -1) for k in range(2)]; dial(b, a + .083, Y(1.39), 10, s)
    # above it: the two fire handles (real parts), the bottle switch and the test lamp between; a master caution lamp before each pilot
    sub(b, X(.26), Y(1.77), X(-.26), Y(1.675)); switch(b, .5, Y(1.722)); b.text(.5, Y(1.755), "AGENT", 6, W_); [b.text(X(x), Y(1.755), t, 6.5, W_) for x, t in ((.105, "ENG 1"), (-.105, "ENG 2"))]
    for s in (-1, 1): x_ = X(s * .6125); b.rect(x_ - .06, Y(1.76), x_ - .003, Y(1.685), (72, 58, 26), 3, ro=90); b.text(x_ - .0315, Y(1.735), "MASTER", 6.5, (214, 172, 92)); b.text(x_ - .0315, Y(1.71), "CAUTION", 6.5, (214, 172, 92)); b.rect(x_ + .003, Y(1.76), x_ + .06, Y(1.685), (60, 26, 24), 3, ro=90); b.text(x_ + .0315, Y(1.735), "MASTER", 6.5, (196, 128, 120)); b.text(x_ + .0315, Y(1.71), "WARNING", 6.5, (196, 128, 120))
    for k, t in enumerate(("DISPLAY", "AUDIO", "RAD ALT", "BRAKE", "STEER", "HEAT", "WIPER", "DISPLAY")): a = .03 + k * .118; sub(b, a, Y(1.315), a + .112, Y(1.1), t); [dial(b, a + .03 + q * .026, Y(1.23), 9, q + k) for q in range(3)]; [switch(b, a + .03 + q * .026, Y(1.15), 1 if (q + k) % 2 else -1) for q in range(3)]
    # --- quilted lining: padded diamonds, stitched, with a snap at each crossing (repeats every 0.8 m)
    n = 256; yy, xx = np.mgrid[0:n, 0:n] / n; p, q = (xx * 4 + yy * 4) % 1, (xx * 4 - yy * 4) % 1; dp, dq = np.minimum(p, 1 - p), np.minimum(q, 1 - q); d = np.minimum(dp, dq); puff = np.clip(d / .5, 0, 1) ** .5; light = (p - .5) * -.10 + (q - .5) * .10
    a = np.array([158, 164, 148.]) * (.74 + .34 * puff + light + .025 * wrapnoise(rng, n, n, 2, 2))[..., None]; a = np.where((d < .022)[..., None], a * .72, a); a = np.where((np.hypot(dp, dq) < .06)[..., None], np.array([198, 202, 200.]), a); tile(C, IN["quilt"], a); r = IN["quilt"]; C.rect(r["x"], r["y"], r["w"], r["h"], None, 165, 40)
    r = IN["bulk"]; H, W = r["h"] * SS, r["w"] * SS; k = W / 2.74; reps = (int(H / k / .8) + 2, int(W / k / .8) + 2, 1); s = zoom(a, (.8 * k / n, .8 * k / n, 1), order=1); C.put(r["x"], r["y"], np.tile(s, reps)[:H, :W]); C.rect(r["x"], r["y"], r["w"], r["h"], None, 165, 40)
    # --- the floor: bare metal, two rough treadways, tie-down rings, rows of rivets
    r = IN["floor"]; h, w = r["h"] * SS, r["w"] * SS; C.put(r["x"], r["y"], np.array([124, 129, 121.]) * (1 + .05 * wrapnoise(rng, h, w, 40, 1.2) + .03 * wrapnoise(rng, h, w, 1, 1))[..., None]); C.rect(r["x"], r["y"], r["w"], r["h"], None, 125, 120); b = Box(C, r); hw = I["floorHW"]; U = lambda x: .5 - x / (2 * hw)
    for x in (-.55, .55): x_, y_ = b.p(U(x) - .085, 0); w_ = int(.17 * r["w"]); C.put(int(x_), int(y_), np.array([58, 61, 57.]) * (1 + .16 * rng.standard_normal((h, w_ * SS)))[..., None]); C.rect(x_, y_, w_, r["h"], None, 240, 0)
    for x in (-.28, .28, -.84, .84):
        for y_ in (.25, .75): X_, Y2 = b.p(U(x), y_); C.disc(X_, Y2, 9, (52, 55, 52), 150, 60); C.ring(X_, Y2, 9, (156, 161, 153), 1.2); C.ring(X_, Y2 + .5, 5.2, (206, 209, 206), 2); C.disc(X_, Y2 - 5, 2.2, (150, 154, 150))
    b.line([(0, .004), (1, .004)], (70, 74, 68), 2.2); [C.dots([(r["x"], r["y"] + r["h"] * q), (r["x"] + r["w"], r["y"] + r["h"] * q)], 9, .9, (92, 96, 89)) for q in (.03, .5, .97)]; [C.dots([b.p(U(x), 0), b.p(U(x), 1)], 9, .9, (92, 96, 89)) for x in (0, .42, -.42, .7, -.7, 1.08, -1.08)]
    b = Box(C, IN["hatch"]); b.rect(0, 0, 1, 1, (112, 117, 109), ro=130, me=110); b.frame(.03, .03, .97, .97, (58, 61, 56), 3, 5); b.frame(.3, .3, .7, .7, (190, 152, 38), 3, 6); [C.dots([b.p(*p), b.p(*q)], 8, .9, (70, 74, 68)) for p, q in (((.07, .07), (.93, .07)), ((.07, .93), (.93, .93)), ((.07, .07), (.07, .93)), ((.93, .07), (.93, .93)))]; [b.rect(x_, .1, x_ + .1, .15, (188, 192, 188), 2) for x_ in (.2, .7)]
    # --- troop seats: red cloth, webbing laced across the back; the pilots' padded seats
    RED = (112, 30, 26); r = IN["troopC"]; weave(C, r, RED, rng, 2, .12); b = Box(C, r); [b.rect(0, q, 1, q + .06, (90, 24, 21)) for q in (.0, .94)]; [b.line([(0, q), (1, q)], (146, 66, 57), 1) for q in (.07, .93)]; [b.line([(q, 0), (q, 1)], (112, 28, 24), 3) for q in (.03, .97)]; C.shade(r["x"], r["y"], r["w"], r["h"], lambda h, w: np.interp(np.linspace(0, 1, h), [0, .25, .6, 1], [.62, .95, 1.06, 1])[:, None] * np.ones((1, w)))
    r = IN["troopB"]; C.rect(r["x"], r["y"], r["w"], r["h"], (74, 78, 70), 230, 0); b = Box(C, r)
    for q in (.05, .23, .41, .59, .77, .95): b.rect(q - .05, 0, q + .05, 1, RED); b.line([(q - .038, 0), (q - .038, 1)], (140, 58, 50), 1); b.line([(q + .038, 0), (q + .038, 1)], (140, 58, 50), 1)
    for q in (.12, .38, .64, .9): b.rect(0, q - .055, 1, q + .055, (122, 34, 29)); b.line([(0, q - .043), (1, q - .043)], (146, 66, 57), 1); b.line([(0, q + .043), (1, q + .043)], (120, 30, 26), 1); [b.line([(x_ - .03, q - .03), (x_ + .03, q + .03)], (216, 140, 128), .9) for x_ in (.05, .23, .41, .59, .77, .95)]
    r = IN["crewB"]; weave(C, r, "#3f453b", rng); b = Box(C, r); [(b.line([(.06, q), (.94, q)], (34, 38, 31), 3), b.line([(.06, q + .008), (.94, q + .008)], (84, 91, 78), 1)) for q in np.linspace(.14, .86, 5)]; b.frame(.04, .02, .96, .98, (34, 38, 31), 3, 12)
    C.shade(r["x"], r["y"], r["w"], r["h"], lambda h, w: np.repeat((.86 + .2 * np.abs(np.sin((np.linspace(0, 1, h) - .14) * np.pi / .18)))[:, None], w, 1))
    for s in (-1, 1): b.poly([(.5 + s * .12, 0), (.5 + s * .23, 0), (.5 + s * .2, .8), (.5 + s * .1, .8)], (92, 95, 82)); [b.line([(.5 + s * k0, 0), (.5 + s * k1, .8)], (124, 127, 112), 1) for k0, k1 in ((.135, .112), (.215, .188))]; b.rect(.5 + s * .16 - .07, .76, .5 + s * .16 + .07, .82, (176, 181, 180), 3, ro=90, me=200)
    r = IN["crewC"]; weave(C, r, "#3f453b", rng); b = Box(C, r); [(b.line([(q, .05), (q, .95)], (34, 38, 31), 3), b.line([(q + .01, .05), (q + .01, .95)], (84, 91, 78), 1)) for q in (.25, .5, .75)]; b.frame(.04, .04, .96, .96, (34, 38, 31), 3, 12)
    r = IN["head"]; weave(C, r, "#2d312a", rng, 4, .06); b = Box(C, r); b.frame(.05, .07, .95, .93, (70, 76, 64), 2, 9)
    r = IN["strap"]; weave(C, r, "#6d6f5e", rng, 2, .16); r = IN["hood"]; weave(C, r, "#2c2f30", rng, 2, .07); b = Box(C, r); [b.line(q, (20, 21, 22), 2) for q in ([(.02, .72), (.98, .72)], [(.33, .05), (.33, .7)], [(.67, .05), (.67, .7)])]; b.line([(.02, .735), (.98, .735)], (62, 66, 66), 1)
    # --- the crew door's inner side, and the racks of radio boxes
    r = IN["door"]; b = Box(C, r); b.rect(0, 0, 1, 1, (96, 103, 88), ro=140); b.frame(.02, .012, .98, .988, (54, 59, 48), 3, 6); b.line([(0, .62), (1, .62)], (44, 48, 40), 4); b.line([(0, .628), (1, .628)], (142, 149, 132), 1.2); [b.frame(.1 + .42 * i, .66, .48 + .42 * i, .95, (62, 68, 56), 2, 6) for i in (0, 1)]; [b.rect(.14, y_, .86, y_ + .012, (52, 56, 48)) for y_ in (.73, .81, .89)]; b.rect(.1, .5, .42, .56, (30, 33, 30), 3); b.rect(.13, .515, .39, .545, (206, 168, 44), 3); [C.dots([b.p(x_, .03), b.p(x_, .97)], 9, .9, (66, 72, 60)) for x_ in (.06, .94)]
    r = IN["box"]; b = Box(C, r); b.rect(0, 0, 1, 1, (70, 75, 70), ro=150)
    for i, (y0, h_) in enumerate(((.02, .2), (.24, .14), (.4, .24), (.66, .14), (.82, .16))):
        b.rect(.05, y0, .95, y0 + h_, (40, 43, 42), 4, ro=130); b.frame(.05, y0, .95, y0 + h_, (110, 116, 112), 1.4, 4)
        if i % 2 == 0: [b.line([(.12, y0 + .03 + k * .022), (.55, y0 + .03 + k * .022)], (16, 17, 17), 2.4) for k in range(int((h_ - .04) / .022))]; b.disc(.72, y0 + h_ / 2, 7, (150, 155, 152)); b.disc(.86, y0 + h_ / 2, 3.4, "#38e070")
        else: [(b.disc(.18 + k * .2, y0 + h_ / 2, 8, (24, 26, 26)), b.disc(.18 + k * .2, y0 + h_ / 2, 5, (146, 151, 148))) for k in range(4)]
    spots(C, IN["swatches"], I["IN_SPOTS"]); return C

def materials(g):
    return gltf(g, outside(), inside(), src, {"cabinGlass": dict(doubleSided=True, alphaMode="BLEND", pbrMetallicRoughness=dict(baseColorFactor=[.3, .38, .42, .24], metallicFactor=.7, roughnessFactor=.04))})
if __name__ == "__main__": n, tris, draws = pack(src, dst, materials); print(f"ch47: {n // 1024} KB, {tris} triangles, {draws} draws")
