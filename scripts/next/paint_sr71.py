"""Paints Test3's Blackbird: blue-black skin, its zigzag edge panels, red lines, engine doors; and both cockpits.
    python3 scripts/next/paint_sr71.py <unpainted sr71.glb> <out.glb>     [LOOK=<folder>: saves the pictures too]"""
import json, os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from mil_paint import *
from cabin_paint import Box, W_, Y_, G_, C_, R_
src, dst = sys.argv[1:3]; I = json.load(open(src[:-4] + ".json")); OUT, IN = I["OUT"], I["IN"]; rng = np.random.default_rng(71); S0, HY = I["S0"], I["HY"]
SKIN, WARM, COOL, EDGE = "#1e2632", "#222a36", "#1a222e", "#13171f"; JOIN, LITE = (13, 14, 16), (58, 62, 68); RED, WHITE = "#8e2b2b", (176, 180, 184)
TOP = lambda s: np.interp(s, [0, .5, 1, 2, 3, 3.45, 4, 5, 6, 7.2, 18, 22, 26, 28.8, 30.2, 31.2, 31.8], [2.372, 2.5, 2.62, 2.82, 2.97, 3.035, 3.12, 3.27, 3.385, 3.45, 3.45, 3.42, 3.38, 3.27, 3.08, 2.9, 2.79])
BOT = lambda s: np.interp(s, [0, .5, 1, 2, 3.5, 9, 15.5, 24, 27, 29, 30.5, 31.8], [2.362, 2.23, 2.15, 2.05, 1.97, 1.92, 1.87, 1.8, 1.84, 2.09, 2.42, 2.76])
CHINE = lambda s: np.interp(s, [0, .5, 1, 2, 3, 4, 5, 6, 7, 8, 14.6, 15.1, 15.6, 16.1, 17.6, 18.4], [.012, .35, .56, .9, 1.2, 1.43, 1.62, 1.76, 1.88, 1.95, 1.95, 1.97, 2.1, 2.375, 3.25, 3.72])
WLE = lambda s: np.interp(s, [17.5, 17.9, 18.4, 19.2, 20, 21, 22, 22.8, 23.1, 23.6, 25, 26.4, 27.1, 27.5, 27.8, 28.02], [5.02, 5.22, 5.44, 5.68, 5.86, 6, 6.05, 6.06, 6.13, 6.39, 7.13, 7.875, 8.24, 8.41, 8.465, 8.47])
WTE = lambda x: np.interp(x, [5, 5.15, 5.4, 5.7, 6.5, 7.5, 7.95, 8.25, 8.42, 8.47], [28.9, 29.15, 29.35, 29.27, 29.06, 28.8, 28.66, 28.45, 28.2, 28.02])
ITE = lambda x: np.interp(x, [0, 1, 2.85, 3.47], [30.45, 30.4, 29.95, 28.85])

def skin(rng, shape, k):
    """Blue-black paint gone grey here and there with heat; streaks run back with the wind."""
    h, w = shape; f = zoom(gaussian_filter(rng.standard_normal((h // 8 + 2, w // 8 + 2)), (k * .012, k * .05)), 8, order=1)[:h, :w]; f /= f.std(); g = zoom(gaussian_filter(rng.standard_normal((h // 6 + 2, w // 6 + 2)), k * .05), 6, order=1)[:h, :w]; g /= g.std()
    a = lay(SKIN, (WARM, np.clip(.5 + .35 * g, 0, 1) * .8), (COOL, np.clip(.4 - .4 * g, 0, 1) * .7)); return a * (1 + .022 * f + .012 * g)[..., None], np.clip(206 + 3 * f + 2 * g, 190, 222)
class Skin(View):
    """The same, with the distance back from the nose `s` in place of z."""
    def q(v, s, a): return v.p(S0 - s, a)
    def ground(v): sh = (v.r["h"] * SS, v.r["w"] * SS); a, ro = skin(rng, sh, v.r["k"] * SS); v.put(a); v.rough(ro)
    def join(v, pts, riv=0, w=.8):
        p = [v.q(*a) for a in pts]; v.C.line([(x + .7, y + .7) for x, y in p], (47, 51, 56), .6); v.C.line(p, JOIN, w, ro=175)
        if riv:
            for d in (-2.6, 2.6): up = abs(p[-1][1] - p[0][1]) > abs(p[-1][0] - p[0][0]); v.C.dots([(x + d * up, y + d * (not up)) for x, y in p], riv, .38, (50, 54, 59))
    def tone(v, pts, c, ro=None): v.C.poly([v.q(*a) for a in pts], c, ro=ro)
    def mark(v, pts, c, w=1.2): v.C.line([v.q(*a) for a in pts], c, w, ro=95)
    def panel(v, s, a, w, t): v.join([(s - w / 2, a - t / 2), (s + w / 2, a - t / 2), (s + w / 2, a + t / 2), (s - w / 2, a + t / 2), (s - w / 2, a - t / 2)], 0, .7); [v.C.disc(*v.q(s + i * (w / 2 - .025), a + j * (t / 2 - .022)), .5, LITE) for i in (-1, 1) for j in (-1, 1)]
    def teeth(v, edge, depth, n):
        """The edge's own dark strip with its saw teeth pointing in: edge(t) and inner(t) for t 0..1."""
        pts = [edge(0)] + [edge(t) for t in np.linspace(0, 1, 60)]
        for i in range(n, -1, -1):
            t = i / n; e = edge(t); d = depth(t); pts.append((e[0] + d[0] * .35, e[1] + d[1] * .35))
            if i: t2 = (i - .5) / n; e = edge(t2); d = depth(t2); pts.append((e[0] + d[0], e[1] + d[1]))
        v.tone(pts, EDGE, 165); p = [v.q(*a) for a in pts[61:]]; v.C.line(p, (44, 47, 52), .8)

def outside():
    C = Canvas(2048, 2048, SKIN, 112); mk = lambda n: Skin(C, OUT[n]); sF, sR, tF, tR, bot = (mk(k) for k in ("sideF", "sideR", "topF", "topR", "bot"))
    pl = lambda n: Skin(C, dict(OUT[n], h0=S0 - OUT[n]["s0"], v0=OUT[n]["x0"], down=True)); wT, wB = pl("wingT"), pl("wingB"); fin = Skin(C, dict(OUT["fin"], h0=S0 - OUT["fin"]["s0"], v0=OUT["fin"]["h0"] - HY))
    for v in (sF, sR, tF, tR, bot, wT, wB, fin): v.ground()
    y = lambda h: h - HY; sides, tops = (sF, sR), (tF, tR)
    # --- the chine and the inner wing's front edge: another black, with saw teeth behind the bend
    for v in (tF, tR, bot):
        ss = np.linspace(.9, 15.3, 90); v.tone([(s, CHINE(s) + .1) for s in ss] + [(s, CHINE(s) - .34 * min(1, CHINE(s) / 1.2)) for s in ss[::-1]], EDGE, 160); v.join([(s, CHINE(s) - .34 * min(1, CHINE(s) / 1.2)) for s in ss], 7)
        for s in np.arange(1.6, 15.2, .8): v.join([(s, CHINE(s) - .34 * min(1, CHINE(s) / 1.2)), (s, CHINE(s) + .05)])
        v.teeth(lambda t: (15.3 + 2.9 * t, CHINE(15.3 + 2.9 * t) + .05), lambda t: (.36, -.42), 8)
        v.teeth(lambda t: (ITE(.95 + 2.3 * t) + .03, .95 + 2.3 * t), lambda t: (-.62, 0), 7)
    # --- hoop joints round the body, with their fasteners
    for s in (1.55, 2.6, 3.35, 7.25, 8.05, 9.7, 11.0, 12.4, 13.8, 15.25, 16.9, 18.4, 19.9, 21.4, 22.9, 24.4, 25.9, 27.4, 28.9, 29.7, 30.45):
        for v in sides: v.join([(s, y(BOT(s))), (s, y(TOP(s)))], 5)
        w = 3.5 if 17.6 < s < 29 else 1.0 if s > 29 else CHINE(s) - .34 if s < 15.3 else CHINE(s) - .45
        for v in (tF, tR, bot): v.join([(s, 0), (s, w)], 5 if v is not bot else 4)
    for v in sides:
        for a, s0, s1 in ((.36, 7.3, 30), (.8, 7.3, 30)): v.join([(s, y(2.37 + (TOP(s) - 2.37) * a)) for s in np.linspace(s0, s1, 80)], 7)
        v.join([(s, y(2.37 - (2.37 - BOT(s)) * .6)) for s in np.linspace(1.6, 29, 80)], 7)
    # the wing's skin over the hot tanks is ribbed from front to back
    for v in (tR, bot):
        for x in np.arange(1.12, 3.4, .085): s0 = max(17.0, np.interp(x, [1.1, 1.95, 2.375, 3.25, 3.72], [16.4, 15.9, 16.6, 18.2, 18.8])); v.C.line([v.q(s0, x), v.q(28.8, x)], (30, 33, 38), .8); v.C.line([v.q(s0, x + .03), v.q(28.8, x + .03)], (45, 48, 54), .5)
        for x in (1.06, 2.2): v.join([(16.6, x), (28.9, x)], 6)
    # --- the red lines: where you may walk, along the body and across ahead of the wing
    for v in tops: v.mark([(16.45, .55), (16.45, 1.28), (17.0, 1.5), (28.3, 1.5), (28.3, 1.04)], RED, 2.2); v.mark([(16.45, 0), (16.45, .55)], RED, 2.2)
    # the refuelling socket behind the cockpits, with its white guide; the star-tracker's window; the chute's long doors
    v = tF; v.tone([(8.62, 0), (8.62, .13), (9.3, .13), (9.3, 0)], "#101113", 190); v.join([(8.62, 0), (8.62, .13), (9.3, .13), (9.3, 0)]); v.tone([(8.98, 0), (8.98, .07), (9.24, .07), (9.24, 0)], "#6a6e73", 90); v.mark([(8.0, .17), (9.38, .17)], WHITE, 1.6); v.mark([(8.0, 0), (8.0, .17)], WHITE, 1.6); v.mark([(8.3, .1), (8.55, .03)], WHITE, 1.2)
    v.C.disc(*v.q(7.62, .0), 17, "#3b3f44", 120); v.C.disc(*v.q(7.62, .0), 13.5, "#0a0d14", 25)
    v = tR; v.join([(25.9, 0), (25.9, .25), (27.3, .25), (27.3, 0)], 5, 1.2); v.join([(25.9, .008), (27.3, .008)], 0, 1.6); [v.join([(s, .25), (s, .2)], 0, 1.4) for s in (26.1, 26.5, 26.9, 27.2)]
    for s, a, w, t in ((10.4, .4, .5, .26), (11.7, .42, .6, .3), (13.1, .4, .46, .26), (14.5, .42, .5, .3), (2.1, .3, .4, .2), (10.4, 1.15, .5, .4), (12.0, 1.15, .6, .4), (13.6, 1.15, .6, .4)): tF.panel(s, a, w, t)
    for s, a, w, t in ((17.7, .45, .5, .3), (19.2, .45, .5, .3), (22.2, .45, .6, .3), (24.9, .5, .5, .3), (18.8, 2.5, .5, .34), (21.0, 2.8, .5, .34), (25.0, 2.7, .6, .34), (27.8, 2.3, .5, .3), (28.2, 1.4, .3, .24)): tR.panel(s, a, w, t)
    for s, a, w, t in ((8.4, .42, .46, .2), (9.4, .3, .5, .22), (11.6, .45, .5, .24), (13.0, .4, .5, .2), (14.6, .45, .5, .24), (2.3, .5, .4, .16)): sF.panel(s, y(2.37 + (TOP(s) - 2.37) * a), w, t)
    for s, a, w, t in ((17.6, .5, .5, .24), (20.6, .5, .5, .24), (23.6, .5, .5, .24), (26.7, .45, .5, .22), (29.3, .45, .4, .16)): sR.panel(s, y(2.37 + (TOP(s) - 2.37) * a), w, t)
    # by the cockpit: the way in from outside, small white frames (no words: both sides share this picture)
    x_, y_ = sF.q(6.2, y(2.86)); C.frame(x_ - 8, y_ - 5, 16, 10, (188, 170, 60), 1.2, 2); C.rect(x_ - 4, y_ - 2, 8, 4, (188, 170, 60), r=1)
    # --- underneath: sensor windows and bays in the chines, the shut wheel doors, drains
    for s0, s1, a0, a1 in ((2.2, 3.4, .1, .45), (4.4, 5.9, .75, 1.2), (6.3, 7.8, .8, 1.45), (10.2, 11.8, .75, 1.5), (12.1, 13.9, .75, 1.5), (4.4, 7.0, .05, .5), (22.6, 24.6, .3, .9)): bot.join([(s0, a0), (s0, a1), (s1, a1), (s1, a0), (s0, a0)], 5, .9)
    for s, a, w, t in ((5.0, .97, .3, .2), (7.0, 1.12, .34, .26), (11.0, 1.12, .3, .3), (2.8, .27, .3, .16)): bot.tone([(s - w / 2, a - t / 2), (s - w / 2, a + t / 2), (s + w / 2, a + t / 2), (s + w / 2, a - t / 2)], "#0b0e15", 28); bot.join([(s - w / 2, a - t / 2), (s - w / 2, a + t / 2), (s + w / 2, a + t / 2), (s + w / 2, a - t / 2), (s - w / 2, a - t / 2)], 0, 1)
    bot.join([(8.05, 0), (8.05, .26), (9.6, .26), (9.6, 0)], 4, 1); bot.join([(8.05, .008), (9.6, .008)], 0, 1); bot.join([(20.44, .46), (20.44, 2.74), (21.36, 2.74), (21.36, .46), (20.44, .46)], 4, 1); bot.join([(20.44, 1.5), (21.36, 1.5)], 0, .8)
    # --- outer wings and elevons
    for v in (wT, wB):
        v.teeth(lambda t: (np.interp(t, [0, 1], [22.2, 27.6]), WLE(np.interp(t, [0, 1], [22.2, 27.6])) + .03), lambda t: (.34, -.36), 11); v.tone([(s, WLE(s) + .05) for s in np.linspace(17.5, 22.2, 30)] + [(s, WLE(s) - .16) for s in np.linspace(22.2, 17.5, 30)], EDGE, 165)
        v.teeth(lambda t: (WTE(5.3 + 2.9 * t) + .02, 5.3 + 2.9 * t), lambda t: (-.42, 0), 10)
        for x in np.arange(5.5, 7.6, .1): s0 = np.interp(x, [5.5, 6.05, 6.4, 7.6], [21.0, 23.4, 24.2, 26.5]); v.C.line([v.q(s0, x), v.q(27.9, x)], (30, 33, 38), .8)
        for s in (23.2, 24.6, 26.0, 27.2): v.join([(s, 5.0), (s, WLE(s) - .3)], 5)
        v.join([(27.97, 5.0), (27.97, 8.4)], 0, 1.4); v.join([(27.9, 5.0), (27.9, 8.4)], 6)
        for x in (5.7, 6.4, 7.1, 7.8): v.C.rect(*v.q(27.62, x), 12, 3, (17, 18, 20))   # the elevon's hidden rams: a row of little fairings
    wT.mark([(22.3, 5.35), (27.8, 5.35)], RED, 1.6)
    for v in (tR, bot): v.join([(28.92, 1.0), (28.92, 3.4)], 6)
    # --- fins: the stub, the turning part's joint, its own darker edges
    lead = lambda h: 24.1 + (h - 3.7) * .978; trail = lambda h: 29.3 - (h - 4) * .225
    fin.tone([(lead(h) - .05, y(h)) for h in (4.03, 6.0)] + [(lead(h) + .22, y(h)) for h in (6.0, 4.03)], EDGE, 165); fin.tone([(trail(h) + .05, y(h)) for h in (4.03, 6.0)] + [(trail(h) - .2, y(h)) for h in (6.0, 4.03)], EDGE, 165)
    fin.join([(24.3, y(4.02)), (29.3, y(4.02))], 0, 1.4); fin.join([(24.6, y(3.92)), (29, y(3.92))], 5)
    for k in (.3, .52, .74): fin.join([(lead(h) + (trail(h) - lead(h)) * k, y(h)) for h in (4.06, 5.95)], 5)
    for h in (4.7, 5.35): fin.join([(lead(h) + .22, y(h)), (trail(h) - .2, y(h))], 5)
    xm, ym = fin.q(27.6, y(5.0)); C.poly([(xm - 26, ym + 9), (xm + 24, ym + 9), (xm + 34, ym - 9), (xm - 16, ym - 9)], RED, ro=100); C.poly([(xm - 26, ym + 12), (xm + 24, ym + 12), (xm + 25.5, ym + 14.5), (xm - 24.5, ym + 14.5)], WHITE, ro=100)
    # --- the engines: s 17.0..28.07 along, right round (the top in the middle)
    r = OUT["nac"]; H, W = r["h"] * SS, r["w"] * SS; a, ro = skin(rng, (H, W), 74 * SS); th = np.linspace(-.5, .5, H)[:, None]; s = np.linspace(17.0, 28.07, W)[None]
    a = a * np.interp(s, [17, 17.5, 24, 26.5, 28.1], [.8, 1, 1, 1.08, 1.16])[..., None]; C.put(r["x"], r["y"], a); C.rect(r["x"], r["y"], r["w"], r["h"], None, 146, 0)
    nx = lambda s: r["x"] + (s - 17.0) / 11.07 * r["w"]; ny = lambda t: r["y"] + (t + .5) * r["h"]
    def ring(s, riv=5, w=.9): C.line([(nx(s) + .8, r["y"]), (nx(s) + .8, r["y"] + r["h"])], (48, 52, 57), .6); C.line([(nx(s), r["y"]), (nx(s), r["y"] + r["h"])], JOIN, w, ro=175); [C.dots([(nx(s) + d, r["y"]), (nx(s) + d, r["y"] + r["h"])], riv, .38, (52, 56, 61)) for d in (-2.6, 2.6)] if riv else None
    for q in (17.5, 18.05, 18.75, 19.7, 20.9, 22.2, 23.6, 25.0, 26.35, 27.05, 27.7): ring(q)
    C.rect(nx(17.0), r["y"], nx(17.34) - nx(17.0), r["h"], EDGE, 165)
    for t in (-.42, -.25, -.08, .08, .25, .42): C.line([(nx(18.75), ny(t)), (nx(27.05), ny(t))], JOIN, .8); C.dots([(nx(18.75), ny(t) + 2.6), (nx(27.05), ny(t) + 2.6)], 6, .38, (50, 54, 59))
    def louvres(s0, s1, n, t0, t1, bars):
        for k in range(n):
            a0 = t0 + (t1 - t0) * (k + .08) / n; a1 = t0 + (t1 - t0) * (k + .92) / n; C.rect(nx(s0), ny(a0), nx(s1) - nx(s0), ny(a1) - ny(a0), (12, 13, 14), 200, r=1); C.frame(nx(s0), ny(a0), nx(s1) - nx(s0), ny(a1) - ny(a0), (54, 58, 63), .7, 1)
            for j in range(bars): x = nx(s0) + (j + .5) / bars * (nx(s1) - nx(s0)); C.line([(x, ny(a0) + 1.5), (x, ny(a1) - 1.5)], (50, 53, 58), 1)
    louvres(18.12, 18.62, 26, -.5, .5, 5)          # forward bypass doors: a slotted band right round behind the lip
    for t in (-.31, -.02, .27): louvres(19.95, 20.6, 4, t, t + .1, 7)   # where the spike's own air is let out
    louvres(22.35, 22.9, 9, -.16, .16, 6)          # aft bypass
    for k in range(18): t = -.5 + (k + .5) / 18; C.rect(nx(26.45), ny(t) - 8.6, nx(26.97) - nx(26.45), 17.2, (20, 22, 24), 150, r=2); C.frame(nx(26.45), ny(t) - 8.6, nx(26.97) - nx(26.45), 17.2, (60, 64, 69), .8, 2)   # the doors that let air in round the nozzle
    for s_, t in ((21.5, .16), (24.3, -.16), (24.3, .33), (21.5, -.33), (25.7, .16)): C.frame(nx(s_) - 18, ny(t) - 11, 36, 22, (15, 16, 18), .9, 3)
    # --- spike: the ring of slots at its shoulder, a paler worn tip; nozzle flaps; the hot throat
    r = OUT["spike"]; a, _ = skin(rng, (r["h"] * SS, r["w"] * SS), 60); v = np.linspace(0, 1, r["h"] * SS)[:, None, None]; C.put(r["x"], r["y"], a * np.interp(v, [0, .02, .1, .5, 1], [2.2, 1.7, .95, .82, .7])); C.rect(r["x"], r["y"], r["w"], r["h"], None, 135, 0); y_ = lambda z: r["y"] + z / 3.45 * r["h"]
    for z in (.32, 1.2, 2.05, 2.5): C.line([(r["x"], y_(z)), (r["x"] + r["w"], y_(z))], JOIN, .9)
    for k in range(40): C.rect(r["x"] + (k + .2) * r["w"] / 40, y_(2.12), 3, y_(2.44) - y_(2.12), (8, 8, 9), 220)
    def heat(r, stops, me, ro, k=.13):
        H, Wd = r["h"] * SS, r["w"] * SS; v = np.linspace(0, 1, H); c = np.stack([np.interp(v, np.linspace(0, 1, len(stops)), [rgb(s)[i] for s in stops]) for i in range(3)], -1)[:, None]; n = 1 + k * gaussian_filter(rng.standard_normal((H, Wd)), (40, 1.6)) * 11 + .1 * gaussian_filter(rng.standard_normal((H, Wd)), 14) * 26
        C.put(r["x"], r["y"], c * n[..., None]); C.rect(r["x"], r["y"], r["w"], r["h"], None, ro, me)
    r = OUT["petal"]; heat(r, ("#36383b", "#45444a", "#5a5552", "#6e655c", "#7a6e62", "#5c534b"), 150, 120); X, Y = r["x"], r["y"]
    for q in (.06, .5): C.line([(X, Y + r["h"] * q), (X + r["w"], Y + r["h"] * q)], (24, 24, 25), 1.6); C.dots([(X + 8, Y + r["h"] * q + 7), (X + r["w"] - 8, Y + r["h"] * q + 7)], 14, 1.4, (120, 114, 108))
    C.shade(X, Y, r["w"], r["h"], lambda H, Wd: np.repeat(np.interp(np.linspace(0, 1, Wd), [0, .07, .5, .93, 1], [.45, .95, 1.06, .95, .45])[None], H, 0))
    r = OUT["hot"]; heat(r, ("#7d7166", "#8a7b6c", "#75675a", "#5a4e45", "#41383200"[:7], "#2c2826"), 110, 150); [C.line([(r["x"] + r["w"] * k / 8, r["y"]), (r["x"] + r["w"] * k / 8, r["y"] + r["h"])], (40, 35, 31), 1.6) for k in range(9)]; [C.line([(r["x"], r["y"] + r["h"] * k), (r["x"] + r["w"], r["y"] + r["h"] * k)], (46, 40, 36), 1.6) for k in (.2, .42, .66)]
    # --- wheels: silvery tyres (they stand in a hot bay), doors white inside, open bays
    rim(C, OUT["hub"], (196, 200, 204)); r = OUT["tread"]; C.rect(r["x"], r["y"], r["w"], r["h"], (98, 101, 104), 205, 0); [C.rect(r["x"], r["y"] + r["h"] * k - 1.1, r["w"], 2.2, (62, 64, 66), 230, 0) for k in (.2, .4, .6, .8)]
    r = OUT["door"]; C.rect(r["x"], r["y"], r["w"], r["h"], SKIN, 118); C.frame(r["x"] + 6, r["y"] + 6, r["w"] - 12, r["h"] - 12, (50, 54, 59), 1.4, 4); [C.line([(r["x"] + r["w"] * k, r["y"] + 8), (r["x"] + r["w"] * k, r["y"] + r["h"] - 8)], (46, 50, 55), 1.2) for k in (.25, .5, .75)]
    r = OUT["bay"]; C.rect(r["x"], r["y"], r["w"], r["h"], (120, 124, 122), 190); [C.rect(r["x"] + r["w"] * k - 3, r["y"], 6, r["h"], (88, 92, 90)) for k in np.linspace(.1, .9, 6)]; [C.line([(r["x"], r["y"] + r["h"] * k), (r["x"] + r["w"], r["y"] + r["h"] * k)], c, w) for k, c, w in ((.2, (150, 60, 50), 2), (.27, (60, 90, 130), 2), (.7, (176, 178, 172), 3), (.78, (60, 62, 60), 4))]
    C.shade(r["x"], r["y"], r["w"], r["h"], lambda H, Wd: .3 + .3 * (np.minimum.outer(np.sin(np.linspace(0, np.pi, H)), np.sin(np.linspace(0, np.pi, Wd)))))
    spots(C, OUT["swatches"], I["SPOTS"]); return C

def inside():
    C = Canvas(*IN["size"], (62, 66, 69), 150); PN, SUB, LIN = (50, 54, 57), (40, 43, 46), (92, 98, 102)
    def dial(x, y, R, text, hand, n=10, lo=135, hi=405, nums=None, colour=W_, face=(9, 10, 11)):
        C.disc(x, y, R * 1.12, (20, 22, 24), 100); C.disc(x, y, R, face, 45)
        for k in range(n * 2 + 1): q = np.radians(lo + (hi - lo) * k / (2 * n)); m = .74 if k % 2 == 0 else .83; C.line([(x + np.cos(q) * R * .93, y + np.sin(q) * R * .93), (x + np.cos(q) * R * m, y + np.sin(q) * R * m)], W_, 1.5 if k % 2 == 0 else .9)
        if nums: [C.text(x + np.cos(q) * R * .56, y + np.sin(q) * R * .56, t, R * .17, W_, "SemiBold") for t, q in zip(nums, np.radians(np.linspace(lo, hi, len(nums))))]
        q = np.radians(lo + (hi - lo) * hand); C.text(x, y + R * (.4 if not nums else .27 if text == "FUEL" else .64), text, R * (.2 if len(text) < 6 else .16), W_, "SemiBold"); C.line([(x - np.cos(q) * R * .2, y - np.sin(q) * R * .2), (x + np.cos(q) * R * .74, y + np.sin(q) * R * .74)], colour, max(1.6, R * .06)); C.disc(x, y, R * .11, (150, 154, 160))
    # --- the pilot's panel (placed by the photograph's own pixels)
    r, F = IN["panel"], I["panel"]; b = Box(C, r); PX = r["w"] / F["w"]; at = lambda px, py: b.p(.5 - (475 - px) / F["k"] / F["w"], (F["top"] - (560 - py) / F["k"]) / F["h"]); K = PX / F["k"]
    a = np.full((r["h"] * SS, r["w"] * SS, 3), PN, float); a *= (1 + .03 * gaussian_filter(rng.standard_normal(a.shape[:2]), 3) * 8)[..., None]; C.put(r["x"], r["y"], a); C.rect(r["x"], r["y"], r["w"], r["h"], None, 165, 0)
    def sub(x0, y0, x1, y1, c=SUB):
        p, q = at(x0, y0), at(x1, y1); C.rect(*p, q[0] - p[0], q[1] - p[1], c, 150, r=4); C.frame(*p, q[0] - p[0], q[1] - p[1], LIN, 1.1, 4); [C.disc(x, y, 2.3, (132, 138, 142)) for x in (p[0] + 7, q[0] - 7) for y in (p[1] + 7, q[1] - 7)]
    for q in ((418, 390, 533, 510), (436, 338, 505, 386), (338, 436, 408, 504), (542, 382, 602, 428), (542, 430, 614, 502), (540, 512, 622, 588), (616, 448, 712, 494), (616, 526, 712, 720), (570, 616, 614, 720), (430, 524, 536, 604), (358, 526, 428, 598), (222, 532, 280, 584), (282, 596, 424, 642), (252, 646, 436, 690), (716, 516, 806, 690), (196, 536, 220, 640), (286, 552, 348, 594)): sub(*q)
    D = {"STBY": None, "CLOCK": (.8, 12, -90, 270, None), "MACH": (.55, 8, 135, 405, ("0", "1", "2", "3", "4")), "TRIM": (.5, 6, 180, 360, None), "G": (.4, 8, 135, 405, ("-2", "0", "2", "4")), "ALT": (.8, 10, -90, 270, None), "VSI": (.5, 12, 0, 360, None), "FUEL": (.62, 8, 135, 405, ("0", "20", "40", "60", "80")), "CG": (.55, 6, 160, 380, None)}
    for px, py, d, t in I["GAUGES"]:
        x, y = at(px, py); R = d / 2 * K; g = D.get(t, (.35 + .4 * rng.random(), 6, 135, 405, None))
        if t == "STBY": C.disc(x, y, R * 1.12, (20, 22, 24)); C.disc(x, y, R, (24, 25, 27)); C.dc.pieslice([(x - R * .85) * SS, (y - R * .85) * SS, (x + R * .85) * SS, (y + R * .85) * SS], 180, 360, fill=(120, 160, 196)); C.dc.pieslice([(x - R * .85) * SS, (y - R * .85) * SS, (x + R * .85) * SS, (y + R * .85) * SS], 0, 180, fill=(70, 48, 32)); C.line([(x - R * .5, y), (x - R * .15, y)], Y_, 2.4); C.line([(x + R * .15, y), (x + R * .5, y)], Y_, 2.4); continue
        dial(x, y, R, t, g[0], *g[1:4], nums=g[4] and list(g[4]))
        if t == "ALT": C.rect(x - R * .5, y - R * .42, R, R * .3, (4, 5, 6), 60); C.text(x, y - R * .27, "80 0 0 0", R * .2, W_)
        if t == "FUEL": C.rect(x - R * .42, y + R * .58, R * .84, R * .24, (4, 5, 6)); C.text(x, y + R * .7, "48 600", R * .17, W_)
    # the triple display: airspeed, height and Mach number in one window; the compass
    x, y = at(393, 563); w, h = .082 * PX, .1 * PX; C.rect(x - w / 2, y - h / 2, w, h, (8, 9, 10), 40)
    for k, (t, v) in enumerate((("KEAS", "400"), ("ALT", "80 000"), ("MACH", "3.20"))): yy = y - h * .3 + k * h * .32; C.rect(x - w * .44, yy - h * .1, w * .88, h * .2, (22, 24, 26)); C.text(x, yy, v, h * .125, "#ffb648"); C.text(x, yy + h * .155, t, h * .055, W_, "SemiBold")
    x, y = at(482, 560); R = .056 * PX; C.disc(x, y, R, (9, 10, 11), 45)
    for q in range(0, 360, 10): t = np.radians(q); m = .84 if q % 30 else .78; C.line([(x + np.sin(t) * R * .95, y - np.cos(t) * R * .95), (x + np.sin(t) * R * m, y - np.cos(t) * R * m)], W_, 1.3); q % 30 == 0 and C.text(x + np.sin(t) * R * .64, y - np.cos(t) * R * .64, {0: "N", 90: "E", 180: "S", 270: "W"}.get(q, str(q // 10)), R * .15, W_)
    C.line([(x, y - R * .5), (x, y + R * .5)], Y_, 2.6); C.poly([(x, y - R * .58), (x - 5, y - R * .42), (x + 5, y - R * .42)], Y_); C.line([(x - R * .3, y + R * .06), (x + R * .3, y + R * .06)], W_, 2)
    # labels, switch plates, warning lights
    for px, py, t in ((475, 508, "ATTITUDE"), (482, 611, "HSI"), (664, 494, "RPM"), (664, 520, "EGT"), (347, 648, "INLET SPIKES  DOORS"), (762, 604, "")): C.text(*at(px, py), t, 5.4, W_, "SemiBold")
    for px, t in ((275, "SPIKE L"), (320, "SPIKE R"), (365, "DOOR L"), (410, "DOOR R")): C.disc(*at(px, 668), 15, (24, 26, 28)); [C.disc(at(px, 668)[0] + np.cos(q) * 20, at(px, 668)[1] + np.sin(q) * 20, 1.2, W_) for q in np.radians([200, 230, 270, 310, 340])]; C.text(*at(px, 686), t, 5.2, W_, "SemiBold")
    for k, (px, py, t, c) in enumerate(((556, 388, "", None), (636, 512, "L UNSTART", "#5b3a12"), (686, 512, "R UNSTART", "#5b3a12"), (310, 536, "AUTOPILOT", None), (232, 648, "DRAG CHUTE", None), (268, 716, "PITOT HT", None), (744, 704, "OXYGEN", None), (798, 630, "PUMPS", None))):
        x, y = at(px, py); w = 40 if c else 0
        if c: C.rect(x - 24, y - 7, 48, 14, c, 80, r=2)
        C.text(x, y, t, 5.4, W_ if not c else "#ffcf70", "SemiBold")
    for j in range(3):
        for i in range(6): px, py = 716 + i * 24, 716 + j * 15; x, y = at(px, py); C.rect(x - 13, y - 7, 26, 14, (20, 22, 24), 90, r=2); C.line([(x - 8, y), (x + 8, y)], ("#7a5a20", "#6b2620", "#4f5357")[(i * 2 + j) % 3], 3)
    for py in (548, 566, 584, 602, 620): x, y = at(208, py); C.disc(x, y, 5, (22, 24, 26)); C.line([(x, y), (x, y - 7)], (206, 210, 214), 2.4)
    # --- the pedestal between the knees, the consoles
    b = Box(C, IN["ped"]); b.rect(0, 0, 1, 1, PN, ro=165)
    for k, (y0, y1) in enumerate(((.02, .2), (.215, .4), (.415, .6), (.615, .97))):
        b.rect(.05, y0, .95, y1, SUB, 4, ro=150); b.frame(.05, y0, .95, y1, LIN, 1.2, 4); b.text(.5, y0 + .022, ("NAV", "SAS  PITCH ROLL YAW", "RADIO", "MIRROR")[k], 6.4, W_)
        for i in range(4 if k < 3 else 0): x_ = .2 + i * .2; (b.disc(x_, y0 + .1, 11, (22, 24, 26)), b.disc(x_, y0 + .1, 7.5, (92, 98, 103))) if (i + k) % 2 else (b.rect(x_ - .06, y0 + .075, x_ + .06, y0 + .125, (8, 9, 10), 2), b.text(x_, y0 + .1, ("31", "A", "7", "243", "2", "9")[(i + k * 2) % 6], 8, "#ffb648"))
    for nm, names in (("consL", ("THROTTLE", "", "EGT TRIM", "UHF RADIO", "INTERCOM", "SUIT HEAT", "LIGHTS")), ("consR", ("FUEL PUMPS", "CROSSFEED", "GENERATORS", "AIR COND", "OXYGEN", "CABIN PRESS", "HF RADIO"))):
        b = Box(C, IN[nm]); b.rect(0, 0, 1, 1, PN, ro=165); n = len(names)
        for i, t in enumerate(names):
            y0, y1 = i / n + .005, (i + 1) / n - .005; b.rect(.05, y0, .95, y1, SUB, 4, ro=150); b.frame(.05, y0, .95, y1, LIN, 1.1, 4); [b.disc(x_, y_, 2, (132, 138, 142)) for x_ in (.1, .9) for y_ in (y0 + .009, y1 - .009)]
            if not t: continue
            b.text(.5, y0 + .017, t, 7.4, W_)
            for k in range(3):
                x_ = .22 + k * .28; y_ = y0 + .072
                if (i + k) % 3 == 0: b.disc(x_, y_, 11, (22, 24, 26), ro=100); b.disc(x_, y_, 7.4, (96, 102, 108)); b.line([(x_, y_), (x_, y_ - .012)], W_, 1.6)
                elif (i + k) % 3 == 1: b.rect(x_ - .08, y_ - .02, x_ + .08, y_ + .02, (20, 22, 24), 2); b.rect(x_ - .05, y_ - .014, x_ + .05, y_ + .002, (160, 58, 50) if i == 3 else (150, 156, 162), 2)
                else: b.rect(x_ - .1, y_ - .014, x_ + .1, y_ + .014, (8, 9, 10), 2); b.text(x_, y_, ("264", "78", "3.2")[k], 8, "#ffb648")
                b.rect(x_ - .06, y_ + .034, x_ + .06, y_ + .038, (170, 176, 180))
    # --- the back seat's panel (0.86 m across; u to the left, v up from its middle)
    r = IN["rso"]; b = Box(C, r); b.rect(0, 0, 1, 1, PN, ro=165); U = lambda u: .5 - u / .86; V_ = lambda v: (.24 - v) / .53; P2 = r["w"] / .86; q = lambda u, v: b.p(U(u), V_(v))
    for u0, u1, v0, v1 in ((-.115, .115, .015, .225), (.125, .235, .06, .16), (-.235, -.125, .06, .16), (.24, .33, .035, .13), (-.33, -.24, .035, .13), (.12, .36, -.06, .045), (-.36, -.12, -.06, .045), (.13, .42, -.27, -.075), (-.42, -.13, -.27, -.075), (-.12, .12, -.275, -.185)): b.rect(U(u1), V_(v1), U(u0), V_(v0), SUB, 4, ro=150); b.frame(U(u1), V_(v1), U(u0), V_(v0), LIN, 1.1, 4)
    x, y = q(0, .12); R = .075 * P2; C.disc(x, y, R, (58, 74, 66), 40); [C.line([(x - R * np.sqrt(1 - k * k), y + R * k), (x + R * np.sqrt(1 - k * k), y + R * k)], (92, 116, 100), 1) for k in (-.6, -.3, 0, .3, .6)]; C.line([(x - R, y + 6), (x - 20, y - 10), (x + 14, y + 12), (x + R, y - 8)], (150, 170, 146), 2.2); C.ring(x, y, R * .3, (214, 222, 214), 1.4); C.line([(x, y - R), (x, y + R)], (214, 222, 214), 1)
    x, y = q(0, -.09); w, h = .19 * P2, .15 * P2; C.rect(x - w / 2, y - h / 2, w, h, (214, 202, 170), 60); C.line([(x - w / 2, y + 20), (x - 20, y + 4), (x + 16, y + 16), (x + w / 2, y - 14)], (120, 150, 170), 5); C.line([(x - w * .3, y + h / 2), (x - w * .1, y), (x + w * .1, y - h / 2)], (180, 60, 50), 2.4); C.ring(x, y, 8, (30, 32, 34), 1.6)
    for (u, v, k), t in zip([(.18, .11, .032), (-.18, .11, .032), (.28, .08, .028), (-.28, .08, .028), (.2, 0, .03), (-.2, 0, .03), (.3, -.02, .03), (-.3, -.02, .03)], ("MACH", "ALT", "FUEL", "CLOCK", "ATT", "HDG", "KEAS", "TIME")): dial(*q(u, v), k * P2, t, .3 + .5 * rng.random(), 6)
    for s_ in (1, -1):
        for i in range(5):
            for j in range(3): u, v = s_ * (.165 + i * .055), -.11 - j * .055; x, y = q(u, v); (C.disc(x, y, 9, (22, 24, 26)), C.disc(x, y, 6, (96, 102, 108))) if (i + j) % 3 == 0 else (C.rect(x - 13, y - 8, 26, 16, (20, 22, 24), r=2), C.rect(x - 9, y - 5, 18, 7, ("#7a5a20", "#4f5357")[(i + j) % 2], r=1)); C.rect(x - 11, y + 13, 22, 1.8, (170, 176, 180))
    # --- cloth and metal
    r = IN["seatB"]; weave(C, r, "#4b5046", rng); b = Box(C, r); [b.line([(.04, k), (.96, k)], (44, 48, 42), 3) for k in np.linspace(.12, .88, 6)]; b.frame(.03, .012, .97, .988, (42, 46, 40), 3, 10); C.shade(r["x"], r["y"], r["w"], r["h"], lambda H, Wd: np.repeat((.84 + .22 * np.abs(np.sin((np.linspace(0, 1, H) - .12) * np.pi / .152)))[:, None], Wd, 1))
    r = IN["seatC"]; weave(C, r, "#4b5046", rng); b = Box(C, r); [b.line([(k, .04), (k, .96)], (44, 48, 42), 3) for k in (.27, .5, .73)]; b.frame(.03, .03, .97, .97, (42, 46, 40), 3, 10)
    r = IN["strap"]; weave(C, r, "#74786a", rng, 2, .16); b = Box(C, r); [b.line([(k, 0), (k, 1)], (96, 99, 84), 2) for k in (.12, .88)]
    r = IN["head"]; weave(C, r, "#3a3e38", rng, 4, .06); b = Box(C, r); b.frame(.05, .07, .95, .93, (70, 75, 68), 2, 9); [b.line([(k, .07), (k, .93)], (26, 28, 25), 2) for k in (.33, .67)]
    r = IN["wall"]; b = Box(C, r); a = np.full((r["h"] * SS, r["w"] * SS, 3), (64, 69, 72), float) * (1 + .05 * gaussian_filter(rng.standard_normal((r["h"] * SS, r["w"] * SS)), 4) * 9)[..., None]; C.put(r["x"], r["y"], a); C.rect(r["x"], r["y"], r["w"], r["h"], None, 200)
    for k in (.18, .5, .82): b.line([(k, 0), (k, 1)], (40, 43, 46), 3); b.line([(k + .016, 0), (k + .016, 1)], (84, 90, 94), 1); C.dots([b.p(k - .03, 0), b.p(k - .03, 1)], 9, .9, (92, 98, 102))
    for k, c in ((.36, (24, 26, 28)), (.4, (120, 60, 50)), (.44, (60, 78, 100)), (.7, (30, 32, 34))): b.line([(0, k), (1, k)], c, 3.4)
    b.rect(.56, .52, .76, .64, (38, 41, 44), 3); b.rect(.24, .1, .44, .26, (38, 41, 44), 3)
    r = IN["floor"]; C.rect(r["x"], r["y"], r["w"], r["h"], (72, 76, 78), 170, 60); b = Box(C, r); [b.rect(0, k - .05, 1, k + .05, (96, 100, 102)) for k in (.33, .67)]; [C.dots([b.p(0, k), b.p(1, k)], 12, 1.2, (40, 42, 44)) for k in (.04, .27, .39, .61, .73, .96)]; [b.line([(k, 0), (k, 1)], (48, 51, 53), 2) for k in (.25, .5, .75)]
    r = IN["ball"]; b = Box(C, r); b.rect(0, 0, 1, .5, (196, 202, 206), ro=70); b.rect(0, .5, 1, 1, (24, 25, 27), ro=70); b.line([(0, .5), (1, .5)], W_, 3)   # (grey sky over black ground, as in the photograph)
    for k in (1, 2, 3, 4): [b.line([(.5 - w_, .5 + s * k * .09), (.5 + w_, .5 + s * k * .09)], (24, 25, 27) if s < 0 else W_, 2) for s in (-1, 1) for w_ in ((.07,) if k % 2 else (.14,))]
    for k in range(-3, 4): b.line([(.5 + k * .14, .5), (.5 + k * .24, 1)], (150, 154, 158), 1.2)
    spots(C, IN["swatches"], I["IN_SPOTS"]); return C

def materials(g):
    return gltf(g, outside(), inside(), src, {"cabinGlass": dict(doubleSided=True, alphaMode="BLEND", pbrMetallicRoughness=dict(baseColorFactor=[.3, .36, .42, .24], metallicFactor=.7, roughnessFactor=.04)),
        "burner": dict(doubleSided=True, alphaMode="BLEND", pbrMetallicRoughness=dict(baseColorFactor=[.3, .16, .5, .15], metallicFactor=0, roughnessFactor=1), emissiveFactor=[.5, .32, .85]),
        "burnerCore": dict(doubleSided=True, alphaMode="BLEND", pbrMetallicRoughness=dict(baseColorFactor=[.6, .3, .1, .34], metallicFactor=0, roughnessFactor=1), emissiveFactor=[1, .5, .16])})
if __name__ == "__main__": n, tris, draws = pack(src, dst, materials); print(f"sr71: {n // 1024} KB, {tris} triangles, {draws} draws")
