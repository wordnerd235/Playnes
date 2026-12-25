"""What a jet's cabin is made of (Test3): its own leather, quilting, carpet, veneer, stone, panels and
cushions, after the makers' photos. What each jet has is said in cabins.mjs (pal: colours, look: patterns)."""
import numpy as np
from scipy.ndimage import gaussian_filter, zoom
from draw import SS, rgb
from cabin_paint import Box, tile, wrapnoise
arr = lambda c: np.array(rgb(c), float)
mix = lambda a, b, t: arr(a) * (1 - t) + arr(b) * t if not isinstance(t, np.ndarray) else arr(a) * (1 - t[..., None]) + arr(b) * t[..., None]
def grid(r): h, w = r["h"] * SS, r["w"] * SS; y, x = np.mgrid[0:h, 0:w]; return h, w, x / w, y / h
def cells(u, v):
    """Diamonds: how far from the seams (0 at a seam, 1 in the middle), u and v in cells."""
    a, b = np.abs(((u + v) % 1) - .5) * 2, np.abs(((u - v) % 1) - .5) * 2; return 1 - np.maximum(a, b), a, b

def paint_look(C, IN, I, A, rng):
    # The game's own light is strong and lifts colours: pale leather a shade down, woods deeper and less red.
    P, L = dict(I["cabin"]), I["cabin"]["look"]; tone = lambda c, k, d=0: "#%02x%02x%02x" % tuple(int(np.clip(v, 0, 255)) for v in (arr(c) * (1 - d) + arr(c).mean() * d) * k)
    for q, k, d in (("leather", .8, .04), ("trim", .82, .06), ("wood", .74, .3), ("carpet", .88, .12), ("dado", .9, .05), ("pillow", .62, .12)): P[q] = tone(P[q], k, d)
    L = {**L, **{q: tone(L[q], k, d) for q, k, d in (("c2", .88, .1), ("side2", .85, .15), ("cloth", .88, .05), ("throw", .8, .1), ("insert", .9, 0), ("accent", .88, .12)) if q in L}}
    hide, trim, wood, stitch = P["leather"], P["trim"], P["wood"], L["stitch"]; ins = L.get("insert", hide); pipe = L.get("piping"); accent = L["accent"]
    seatk = L["seat"]
    def put(k, a, ro=None, me=0): r = IN[k]; C.put(r["x"], r["y"], np.asarray(a)); ro is not None and C.rect(r["x"], r["y"], r["w"], r["h"], None, ro, me)
    def shiny(k, ro, me=0): r = IN[k]; C.rect(r["x"], r["y"], r["w"], r["h"], None, ro, me)
    grain = lambda h, w: 1 + .012 * wrapnoise(rng, h, w, 1.3, 1.3) + .012 * wrapnoise(rng, h, w, 40, 40)
    def sew(b, pts, c=None, w=1.2, gap=6.5, on=4.0, seam=True):
        """A seam with stitches: a soft dark line, then the thread."""
        if seam: b.line(pts, tuple(arr(hide) * .72), 2.2)
        q = [b.p(*p) for p in pts]
        for (x, y), (x2, y2) in zip(q, q[1:]):
            n = np.hypot(x2 - x, y2 - y)
            for t in np.arange(1, max(n - 2, 1.1), gap) / max(n, 1e-6): f = min(1, t + on / max(n, 1e-6)); b.C.line([(x + (x2 - x) * t, y + (y2 - y) * t), (x + (x2 - x) * f, y + (y2 - y) * f)], c or stitch, w)
    def swell(r, box, ys, xs, k=.2, s=8):
        """Panels between seams stand up a little: darker near the seams."""
        x0, y0, x1, y1 = box
        def f(h, w):
            y, x = np.linspace(y0, y1, h)[:, None], np.linspace(x0, x1, w)[None]; d = np.full((h, w), 1e3)
            for q in ys: d = np.minimum(d, np.abs(y - q) * r["h"] * np.ones((1, w)))
            for q in xs: d = np.minimum(d, np.abs(x - q) * r["w"] * np.ones((h, 1)))
            return 1 + .04 - k * np.exp(-d / s)
        C.shade(r["x"] + x0 * r["w"], r["y"] + y0 * r["h"], (x1 - x0) * r["w"], (y1 - y0) * r["h"], f)
    def quilted(kind, w, h, cell):
        """A quilted field in pixels: (brightness, stitch line 0..1)."""
        y, x = np.mgrid[0:h, 0:w] / SS; x = x - w / SS / 2
        if kind in ("diamond", "wave"): d, a, b = cells(x / cell, y / (cell * 1.35)); e = np.minimum(1 - a, 1 - b); return .84 + .24 * np.clip(e * 1.6, 0, 1) ** .6, np.exp(-(e / .055) ** 2)
        if kind == "leaf":
            u = x / cell; k = np.floor(u + .5); fx = (u - k); v = y / (cell * 1.15) + (k % 2) * .5; q = v % 1; edge = np.abs(np.abs(fx) - .5 * np.sin(np.pi * q) ** .8); mid = np.abs(fx); e = np.minimum(edge, .5 - 0 * mid); return .82 + .26 * np.clip(e * 3.2, 0, 1) ** .6, np.exp(-(e / .05) ** 2)
        if kind == "chevron": u = np.abs(x) / cell; v = y / (cell * .8) - u * .75; q = v % 1; e = np.minimum(q, 1 - q); c = np.abs(x) / cell; e = np.minimum(e, c * 1.2 + .0); return .82 + .26 * np.clip(e * 2.6, 0, 1) ** .6, np.exp(-(e / .06) ** 2)
        u = x / cell; q = np.abs((u % 1) - .5); e = .5 - q; return .74 + .34 * np.clip(e * 2.4, 0, 1) ** .55, np.exp(-(e / .05) ** 2) * .5   # ribs
    def field(r, box, kind, cell, colour, thread=.55):
        x0, y0, x1, y1 = box; w, h = int((x1 - x0) * r["w"] * SS), int((y1 - y0) * r["h"] * SS); b, l = quilted(kind, w, h, cell); a = arr(colour) * (b * grain(h, w))[..., None]; a = a * (1 - (l * thread)[..., None]) + arr(stitch) * (l * thread)[..., None]; C.put(r["x"] + x0 * r["w"], r["y"] + y0 * r["h"], a)

    # ---- seats
    for k in ("seatB", "seatC", "rest"): h, w, x, y = grid(IN[k]); put(k, arr(hide) * grain(h, w)[..., None], 128)
    rB, rC, rR = IN["seatB"], IN["seatC"], IN["rest"]; B, S_, R = Box(C, rB), Box(C, rC), Box(C, rR)
    QK = {"diamond": ("diamond", 27), "wave": ("diamond", 25), "leaf": ("leaf", 25), "chevron": ("chevron", 26), "ribs": ("ribs", 27)}
    if seatk in QK:
        kind, cell = QK[seatk]; colour = P["trim"] if seatk == "ribs" else ins
        top = {"ribs": .2, "chevron": .22, "leaf": .16}.get(seatk, .17); m = .2 if seatk == "ribs" else .17
        field(rB, (m, top, 1 - m, .97), kind, cell, colour); field(rC, (m, .05, 1 - m, .9), kind, cell, colour)
        swell(rB, (0, 0, 1, 1), (top,), (m, 1 - m)); swell(rC, (0, 0, 1, 1), (.9,), (m, 1 - m))
        for b, y0, y1 in ((B, top, .97), (S_, .05, .9)):
            if pipe:
                for q in ([(m, y0), (m, y1)], [(1 - m, y0), (1 - m, y1)], [(m, y0), (1 - m, y0)]): b.line(q, pipe, 3.4)
            else:
                for q in ([(m, y0), (m, y1)], [(1 - m, y0), (1 - m, y1)], [(m, y0), (1 - m, y0)]): sew(b, q)
        if seatk == "wave":   # Praetor: the shoulders come down in a Y, a wave across the cushion
            pts = lambda s: [(.5 + s * .5, .02), (.5 + s * .36, .12), (.5 + s * .24, .2), (.5 + s * .2, .34)]
            for s in (-1, 1): B.poly([(.5 + s * .5, 0), (.5 + s * .06, 0), (.5 + s * .08, .12), (.5 + s * .2, .19), (.5 + s * .5, .26)], tuple(arr(hide) * 1.03)); sew(B, [(.5 + s * .06, 0), (.5 + s * .08, .12), (.5 + s * .2, .19), (.5 + s * .5, .26)])
            t = np.linspace(0, 1, 26); sew(S_, [(u, .62 + .07 * np.sin(u * 2 * np.pi)) for u in t])
        if seatk == "ribs":   # HondaJet: a pale yoke over the ribs, a fine dark pipe round them
            for q in ([(.2, .97), (.2, .26), (.3, .2), (.7, .2), (.8, .26), (.8, .97)],): B.line(q, "#4a4e51", 2.2)
            S_.line([(.2, .05), (.2, .84), (.28, .9), (.72, .9), (.8, .84), (.8, .05)], "#4a4e51", 2.2)
    elif seatk == "bars":    # Latitude: level seams across the back and cushion
        ys = (.2, .33, .46, .59, .72, .85); swell(rB, (.14, 0, .86, 1), ys, (.14, .86), .2, 9); swell(rC, (.14, 0, .86, 1), (.2, .4, .6, .8), (.14, .86), .2, 9)
        for x in (.14, .86): sew(B, [(x, 0), (x, 1)]); sew(S_, [(x, 0), (x, 1)])
        for y in ys: sew(B, [(.14, y), (.86, y)])
        for y in (.2, .4, .6, .8): sew(S_, [(.14, y), (.86, y)])
    elif seatk == "vee":     # PC-12: seams that sweep in to a V, deep shading
        for k in range(5):
            t = .16 + k * .165; q = [(.12, t - .05), (.32, t + .02), (.5, t + .06), (.68, t + .02), (.88, t - .05)]; [B.line([(a, b + j * .0035) for a, b in q], tuple(arr(hide) * (.8 + .035 * j)), 3) for j in range(5)]; sew(B, q)
        for x in (.12, .88): sew(B, [(x, 0), (x, 1)]); sew(S_, [(x, 0), (x, 1)])
        for t in (.3, .62): q = [(.12, t), (.5, t + .07), (.88, t)]; [S_.line([(a, b + j * .0045) for a, b in q], tuple(arr(hide) * (.82 + .035 * j)), 3) for j in range(5)]; sew(S_, q)
    elif seatk == "yoke":    # Falcon: smooth panels, a curved yoke at the shoulders, the middle let in
        q = [(0, .3), (.16, .25), (.26, .17), (.74, .17), (.84, .25), (1, .3)]; swell(rB, (0, 0, 1, 1), (), (.2, .8), .16, 10)
        for a in (q, [(.2, .24), (.22, .98)], [(.8, .24), (.78, .98)], [(.21, .62), (.79, .62)]): sew(B, a, w=1.4)
        swell(rC, (0, 0, 1, 1), (.55,), (.16, .84), .14, 10); [sew(S_, a) for a in ([(.16, 0), (.16, 1)], [(.84, 0), (.84, 1)], [(.16, .55), (.84, .55)])]
    elif seatk == "nuage":   # Bombardier: long smooth pads, two gentle breaks where it folds at the back and knees
        swell(rB, (.13, 0, .87, 1), (.36, .7), (.13, .87), .2, 13); swell(rC, (.13, 0, .87, 1), (.42,), (.13, .87), .2, 13)
        for x in (.13, .87): sew(B, [(x, 0), (x, 1)]); sew(S_, [(x, 0), (x, 1)])
        for y in (.36, .7): sew(B, [(.13, y), (.87, y)])
        for a in (.3, .5, .7): B.line([(a, .4), (a, .67)], tuple(arr(hide) * .88), 1.6)
        sew(S_, [(.13, .42), (.87, .42)])
    else:                    # Phenom 100: plain pads, one seam each side and two across
        swell(rB, (.15, 0, .85, 1), (.3, .66), (.15, .85), .13, 9); swell(rC, (.15, 0, .85, 1), (.5,), (.15, .85), .13, 9)
        for x in (.15, .85): sew(B, [(x, 0), (x, 1)]); sew(S_, [(x, 0), (x, 1)])
        for y in (.3, .66): sew(B, [(.15, y), (.85, y)])
        sew(S_, [(.15, .5), (.85, .5)])
    swell(rR, (0, 0, 1, 1), (0, 1), (.08, .92), .14, 8)
    [sew(R, q) for q in ([(.08, .02), (.08, .98)], [(.92, .02), (.92, .98)])]
    if pipe: R.line([(.08, .9), (.92, .9)], pipe, 3)
    # the back shell: a frame, a let-in panel, a pocket
    r = IN["shellB"]; h, w, x, y = grid(r); put("shellB", arr(trim) * grain(h, w)[..., None], 120); b = Box(C, r)
    if seatk in ("chevron", "leaf"): field(r, (.3, .1, .7, .56), "chevron", 17, wood, .3); b.frame(.3, .1, .7, .56, accent, 1.6, 10)
    elif seatk in ("diamond", "wave"): field(r, (.16, .1, .84, .5), "diamond", 24, trim, .45); b.frame(.16, .1, .84, .5, tuple(arr(trim) * .7), 1.4, 6)
    b.rect(.14, .6, .86, .9, tuple(arr(trim) * .9), 8); b.line([(.16, .605), (.84, .605)], tuple(arr(trim) * .55), 4); b.frame(.14, .6, .86, .9, tuple(arr(trim) * .66), 1.4, 8); [sew(b, q, seam=False) for q in ([(.06, .03), (.06, .97)], [(.94, .03), (.94, .97)], [(.17, .64), (.83, .64)])]

    # ---- carpet
    ck, base, c2 = L["carpet"], P["carpet"], L.get("c2", P["carpet"]); n = 512; y, x = np.mgrid[0:n, 0:n] / n; tau = 2 * np.pi
    pile = 1 + .055 * wrapnoise(rng, n, n, .8, .8) + .03 * wrapnoise(rng, n, n, 3, 3)
    warp = lambda s, k: k * wrapnoise(rng, n, n, s, s)
    if ck == "marble":       # dark veins in drifts, as if ink had run
        f = np.sin(tau * (2 * y + 0 * x) + warp(42, 1.5) + warp(16, .5)); v = np.exp(-np.abs(f) * 7) * np.clip(.55 + warp(36, .55), 0, 1); a = mix(base, c2, np.clip(v * 1.25 + .5 * np.clip(warp(30, 1) - 1.1, 0, 1), 0, .95))
    elif ck == "swirl": f = np.sin(tau * (1 * x + 2 * y) + warp(60, 1.5)); f2 = np.sin(tau * (2 * x - 1 * y) + warp(70, 1.4)); v = np.exp(-(f / .10) ** 2) + .7 * np.exp(-(f2 / .07) ** 2); a = mix(base, c2, np.clip(v, 0, .85))
    elif ck == "ripple": f = np.sin(tau * (7 * y + .55 * np.sin(tau * x + 1) + .25 * np.sin(tau * 2 * x)) + warp(40, .5)); a = mix(base, c2, np.clip(.5 + .5 * f, 0, 1) ** 1.5 * .8)
    elif ck == "shard":      # black ribs, with orange and white splinters
        a = np.repeat((arr(base) * 1.0)[None], n * n, 0).reshape(n, n, 3) * (1 + .22 * np.sin(tau * 64 * x))[..., None]
        for k in range(15):
            cx, cy, ln, th, an = rng.random(), rng.random(), .10 + .22 * rng.random(), .006 + .014 * rng.random(), rng.normal(1.45, .16)
            for ox in (-1, 0, 1):
                for oy in (-1, 0, 1): dx, dy = x - cx - ox, y - cy - oy; u, v = dx * np.cos(an) + dy * np.sin(an), -dx * np.sin(an) + dy * np.cos(an); m = (np.abs(u) < ln) & (np.abs(v) < th * (1 - (u / ln)) / 2 + .001); a[m] = arr(c2 if k % 5 < 3 else L["c3"])
    elif ck == "bamboo":     # upright canes: broken stripes along the cabin
        a = np.repeat(arr(base)[None], n * n, 0).reshape(n, n, 3)
        for k in range(9):
            cx = (k + .5 + rng.uniform(-.25, .25)) / 9; w = rng.uniform(.006, .02); kn = np.sort(rng.random(3)); d = np.abs((x - cx + .5) % 1 - .5); m = d < w; gap = np.min([np.abs((y - q + .5) % 1 - .5) for q in kn], 0) < .008; a[m & ~gap] = mix(base, c2, rng.uniform(.45, .95))
        a = a.transpose(1, 0, 2)
    elif ck == "chevron": f = ((x * 6) % 1); u = np.abs(f - .5) * 2; q = ((y * 12 + u * .9) % 1); a = mix(base, c2, np.where(q < .5, .85, 0.)) * (1 - .12 * (np.abs(f) < .03))[..., None]
    elif ck == "triangles": u, v = x * 6, y * 6; fx, fy = u % 1, v % 1; s = np.where((np.floor(u) + np.floor(v)) % 2 == 0, fx + fy < 1, fx > fy); e = np.minimum(np.minimum(np.abs(fx + fy - 1), np.abs(fx - fy)) / 1.4, np.minimum(np.minimum(fx, 1 - fx), np.minimum(fy, 1 - fy))); a = mix(base, c2, .55 * s.astype(float)) * (1 - .25 * np.exp(-(e / .03) ** 2))[..., None]
    else: a = mix(base, c2, np.clip(.35 + .4 * wrapnoise(rng, n, n, 1.6, 1.6), 0, 1))
    pil = np.clip(pile, .75, 1.25); tile(C, IN["carpet"], np.clip(a * pil[..., None], 0, 255)); shiny("carpet", 242)

    # ---- wood: its own grain, under a coat of lacquer
    def veneer(h, w, m_per_px, along_x=True, k=1.0):
        kind = L["wood"]; g = lambda sy, sx: wrapnoise(rng, h, w, *(((sy, sx)) if along_x else ((sx, sy))))
        yy = np.arange(h)[:, None] / h if along_x else np.arange(w)[None] / w; size = (h if along_x else w) * m_per_px; q = 1 / m_per_px / 100   # (q: pixels in a centimetre)
        if kind == "burl": f = sum(gaussian_filter(rng.standard_normal((h, w)), max(.8, q * s_), mode="wrap") * q * s_ for s_ in (1.9, .95, .5)); f = f / f.std(); eye = np.sin(f * 3.4); t = .46 + .2 * eye + .16 * f; a = np.clip(t, -.2, 1.25)
        else:
            per = {"macassar": 2.6, "ebony": 1.2, "mahogany": 4.0, "walnut": 3.2, "wenge": .9, "oak": 2.4, "ash": 2.8}.get(kind, 2.5); wob = {"macassar": .1, "mahogany": .5, "walnut": .55, "oak": .35}.get(kind, .2)
            t = yy * max(1, round(size * 100 / per)) + g(q * 5, q * 40) * wob + g(q * 1.2, q * 30) * .06; s_ = .5 + .5 * np.sin(tau * t); a = s_ ** (3 if kind == "macassar" else 1.4) + .22 * g(max(.6, q * .06), q * 3)
        deep = {"macassar": .5, "ebony": .4, "burl": .5, "mahogany": .45, "walnut": .5, "wenge": .45, "oak": .3, "ash": .3}.get(kind, .4); lo, hi = arr(wood) * (1 - deep * .75), arr(wood) * (1 + deep * .7) + np.array([14, 8, 3]); return (lo + (hi - lo) * np.clip(a, 0, 1.2)[..., None]) * k
    tile(C, IN["wood"], np.clip(veneer(256, 512, .5 / 256), 0, 255)); shiny("wood", 72)
    def panelled(k, w_m, vert=True, ro=76): h, w, x, y = grid(IN[k]); put(k, veneer(h, w, w_m / w, not vert), ro); return Box(C, IN[k])
    dark, acc = tuple(arr(wood) * .4), dict(ro=62, me=235)
    b = panelled("panel", .75)
    if L["wood"] in ("ebony", "macassar", "wenge"): [b.rect(0, q, 1, q + .006, accent, **acc) for q in (.44, .455)]
    elif L["wood"] in ("burl", "mahogany", "walnut"): b.frame(.05, .03, .95, .58, dark, 2, 6); b.frame(.05, .62, .95, .97, dark, 2, 6); b.frame(.065, .038, .935, .572, tuple(arr(wood) * 1.5), 1, 6)
    else: [b.rect(q, 0, q + .008, 1, dark) for q in (.33, .67)]
    b = panelled("lavDoor", .6); b.frame(.1, .03, .9, .97, dark, 1.8, 4); b.rect(.1, .47, .9, .478, accent, **acc); b.rect(.06, .56, .1, .66, accent, 3, **acc); b.text(.5, .09, "LAVATORY", 8, tuple(arr(accent)), w="Bold")
    b = panelled("table", .42, False, 66); b.frame(.03, .04, .97, .96, accent, 2, 9); b.frame(.055, .075, .945, .925, dark, 1.4, 7); b.line([(.5, .04), (.5, .96)], dark, 1.4)
    # the galley: drawers, an oven, cupboards (glass fronts with flutes in some)
    b = panelled("galley", .6, True); ov = dict(ro=26)
    if L.get("glass"):
        b.rect(.03, .02, .97, .40, (38, 34, 30), 3, **ov); b.rect(.05, .035, .95, .385, (208, 188, 150), 2, ro=60)
        for x_ in np.linspace(.1, .9, 11): b.line([(x_, .36), (x_, .25)], (250, 250, 246), 1.3); b.rect(x_ - .02, .07, x_ + .02, .25, (244, 242, 232), 4); b.frame(x_ - .02, .07, x_ + .02, .25, (150, 136, 110), .9, 4); b.line([(x_ - .022, .36), (x_ + .022, .36)], (250, 250, 246), 1.6)
        b.rect(.05, .365, .95, .372, (120, 104, 80)); b.rect(.495, .02, .505, .4, (30, 27, 24)); b.frame(.03, .02, .97, .4, accent, 1.6, 3)
    else:
        for i in range(2): b.frame(.03 + i * .48, .02, .49 + i * .48, .40, dark, 2, 2); b.rect(.42 + i * .1, .34, .48 + i * .1, .352, accent, 1, **acc)
    b.rect(.03, .44, .49, .72, (16, 17, 19), 4, **ov); b.rect(.06, .5, .46, .7, (34, 37, 42), 3, **ov); b.text(.26, .468, "12:04", 6.5, "#8fe6ff"); b.rect(.06, .485, .46, .491, accent, **acc)
    b.rect(.51, .44, .97, .72, (16, 17, 19), 4, **ov); [b.ring(q, .53, 9, accent, 1.6) for q in (.62, .74, .86)]; [b.disc(q, .53, 6, (70, 40, 26)) for q in (.62, .74, .86)]; b.rect(.56, .6, .92, .7, (30, 32, 36), 3, **ov)
    for y0, y1 in ((.735, .85), (.865, .985)):
        for x0, x1 in ((.03, .49), (.51, .97)): b.frame(x0, y0, x1, y1, dark, 2, 2); b.rect((x0 + x1) / 2 - .07, y0 + .02, (x0 + x1) / 2 + .07, y0 + .034, accent, 1, **acc)

    # ---- stone
    h, w, x, y = grid(IN["stone"]); sb, sv, k = {"white": ("#f1efeb", "#a9a6a1", 1.), "cream": ("#e9dfcf", "#b19a7c", 1.), "nero": ("#15171b", "#c9ccd0", .75), "black": ("#1b1b1d", "#8e8f92", .5), "grey": ("#a5a3a0", "#e9e7e3", .8), "brown": ("#3a2a21", "#b3946e", .8)}[L["stone"]]
    f = lambda s, kx, ky: np.abs(np.sin(tau * (kx * x + ky * y) + sum(wrapnoise(rng, h, w, s_, s_) * a_ for s_, a_ in ((s, 1.5), (s / 3, .5), (s / 9, .16))))); v = np.exp(-f(60, 1.2, .8) * 26) + .55 * np.exp(-f(44, -1, 1.6) * 34) + .12 * np.clip(wrapnoise(rng, h, w, 50, 50), 0, 2)
    put("stone", mix(sb, sv, np.clip(v * k, 0, 1)), 74)
    # ---- the floor by the door: stone tiles, planks, or carpet
    n = 256; y, x = np.mgrid[0:n, 0:n] / n
    if L["entry"] == "stone": f = np.abs(np.sin(tau * (x + y) + wrapnoise(rng, n, n, 26, 26) * 1.4 + wrapnoise(rng, n, n, 8, 8) * .4)); a = mix(sb, sv, np.clip(np.exp(-f * 18) * k, 0, 1)); g = np.minimum(np.minimum(x, 1 - x), np.minimum(y, 1 - y)); a = a * np.where(g < .008, .6, 1)[..., None]; ro = 48
    elif L["entry"] == "wood": q = np.floor(x * 5); t = (y + q * .37) % 1; u = (x * 5) % 1; tone = np.array([.86, 1.05, .94, 1.1, .98])[q.astype(int)]; gr = 1 + .05 * wrapnoise(rng, n, n, 18, .7); a = arr("#8b7a69" if L["wood"] == "ash" else wood) * 1.12 * (tone * gr)[..., None]; a = a * np.where((np.minimum(u, 1 - u) < .03) | (t < .008), .55, 1)[..., None]; ro = 95
    else: a = np.repeat(arr(base)[None], n * n, 0).reshape(n, n, 3) * (1 + .06 * wrapnoise(rng, n, n, .8, .8))[..., None]; ro = 240
    tile(C, IN["entry"], np.clip(a, 0, 255)); shiny("entry", ro)

    # ---- the wall panel between two facing seats
    r = IN["side"]; h, w, x, y = grid(r); low, s2 = P["dado"], L["side2"]; put("side", arr(low) * grain(h, w)[..., None], 140); b = Box(C, r); t = np.linspace(0, 1, 40); sd = L["side"]; edge = tuple(arr(low) * .6)
    if sd == "arcs":         # HondaJet: black marble that sweeps up from the floor under the ledge
        z = IN["stone"]; crop = np.asarray(C.col.crop(tuple(int(v * SS) for v in (z["x"], z["y"], z["x"] + z["w"], z["y"] + z["h"])))).astype(float); H, W = h, w; tex = np.tile(crop, (2, 3, 1))[:H, :W]
        u = np.abs(x - .5) * 2; top = .06 + .0 * u; arc = np.where(u < .62, .2, .2 + .8 * ((u - .62) / .30).clip(0, 1) ** 1.7); arc2 = np.where(u < .74, .06, .06 + .94 * ((u - .74) / .28).clip(0, 1) ** 1.9); m = (y < arc) & (y > arc2) & (y > top - .06); a = np.where(m[..., None], tex, arr(low) * grain(h, w)[..., None]); C.put(r["x"], r["y"], a); ln = np.linspace(-1, 1, 90)
        q = [(.5 + v / 2, .2 + (.8 * max(0, (abs(v) - .62) / .30) ** 1.7 if abs(v) > .62 else 0)) for v in ln]; b.line([p for p in q if p[1] <= 1], accent, 2.2)
    elif sd == "sculpt":     # Latitude: charcoal, sculpted in long curves, a lit pocket
        for k in range(5): b.line([(u, .16 + k * .12 + .22 * np.sin(np.pi * u) * (1 - k * .16)) for u in t], tuple(arr(low) * (1.35 - k * .04)), 2.4); b.line([(u, .175 + k * .12 + .22 * np.sin(np.pi * u) * (1 - k * .16)) for u in t], edge, 3)
        b.poly([(u, .02 + .16 * np.sin(np.pi * u)) for u in t] + [(1, 0), (0, 0)], s2); b.line([(u, .02 + .16 * np.sin(np.pi * u)) for u in t], accent, 2)
    elif sd == "sweep":      # Praetor: pale leather with one long wave of wood
        q1 = [(u, .3 + .22 * np.sin(2 * np.pi * u - .6)) for u in t]; q2 = [(u, .58 + .26 * np.sin(2 * np.pi * u - .9)) for u in t]; b.poly(q1 + q2[::-1], s2); b.line(q1, accent, 1.8); b.line(q2, edge, 1.6)
    elif sd == "bin":        # Phenom 100: pale, black mesh pockets with rounded corners
        for x0, x1 in ((.04, .3), (.7, .96)): b.rect(x0, .24, x1, .82, (28, 30, 34), 26, ro=215); b.frame(x0, .24, x1, .82, edge, 2, 26)
        b.rect(.34, 0, .66, 1, tuple(arr(low) * .93)); [sew(b, [(q, 0), (q, 1)], "#8d9196") for q in (.34, .66)]
    else:                    # a fold-out table's door in the middle, a pocket each side
        b.rect(.33, .08, .67, .9, s2, 6, ro=50); b.frame(.33, .08, .67, .9, accent, 1.8, 6); b.rect(.47, .14, .53, .17, accent, 2, **acc)
        for x0, x1 in ((.05, .29), (.71, .95)): b.frame(x0, .16, x1, .88, edge, 2, 8); b.line([(x0 + .02, .3), (x1 - .02, .3)], edge, 5); sew(b, [(x0 + .02, .36), (x1 - .02, .36)], tuple(arr(low) * 1.35), seam=False)
    b.rect(0, .965, 1, 1, accent, **acc)

    # ---- cup holders with their control, on a gloss base
    r = IN["cup"]; b = Box(C, r); lid = {"pale": "#17181b", "cream": "#6f7046"}.get(L["ledge"], "#141518"); b.rect(0, 0, 1, 1, tuple(arr(accent)), 14, **acc); b.rect(.02, .05, .98, .95, lid, 12, ro=28)
    for x_ in (.22, .5): x0, y0 = b.p(x_, .5); C.disc(x0, y0, 25, accent, 62, 235); C.disc(x0, y0, 21, (8, 9, 10), 90, 0); C.disc(x0, y0, 14, (24, 25, 27), 90, 0)
    b.rect(.68, .2, .94, .8, (34, 37, 42), 5, ro=26); [b.disc(q, .38, 4, "#dfe8f2") for q in (.74, .81, .88)]; b.line([(.72, .64), (.9, .64)], L.get("glow", "#ffe0a8"), 2.4)
    # ---- the black panel overhead: loudspeakers, vents, touch signs
    r = IN["tech"]; b = Box(C, r); b.rect(0, 0, 1, 1, (13, 14, 17), ro=24); gl = L.get("glow", "#9fd8ff")
    for y_ in (.12, .88):
        for x_ in (.28, .72): b.ring(x_, y_, 17, accent, 2.4); b.disc(x_, y_, 14, (30, 32, 36)); [b.ring(x_, y_, q, (64, 68, 74), 1) for q in (4, 8, 12)]
    for k, x_ in enumerate((.2, .4, .6, .8)): b.ring(x_, .5, 9, gl, 1.4); b.line([(x_ - .02, .5), (x_ + .02, .5)], gl, 1.6)
    [b.line([(.12, q), (.88, q)], gl, 1.2) for q in (.3, .7)]; [b.disc(x_, y_, 6, "#fff4dc") for x_ in (.3, .7) for y_ in (.38, .62)]

    # ---- sofa cloth, throw, linen, cushions
    cloth = L.get("cloth", hide); r = IN["sofa"]; h, w, x, y = grid(r)
    if "cloth" in L:
        wv = 1 + .06 * np.sin(tau * x * w / 6) * np.sin(tau * y * h / 6) + .04 * wrapnoise(rng, h, w, 1, 5) + .03 * wrapnoise(rng, h, w, 5, 1); a = arr(cloth) * wv[..., None]
        if L.get("weave"): u, v = x * w / 34, y * h / 34; k = (np.floor(u) + np.floor(v)) % 2; e = np.abs((np.where(k > 0, u + v, u - v) * 3) % 1 - .5); a = a * (1 + .34 * (e < .2))[..., None]
        put("sofa", a, 222); b = Box(C, r); [b.line(q, tuple(arr(cloth) * .72), 2) for q in ([(.04, .06), (.96, .06)], [(.04, .94), (.96, .94)], [(.04, .06), (.04, .94)], [(.96, .06), (.96, .94)])]
    else:
        put("sofa", arr(hide) * grain(h, w)[..., None], 128); kind = QK.get(seatk, ("diamond", 27))
        if seatk in ("bars", "nuage", "vee", "yoke", "plain"): b = Box(C, r); swell(r, (0, 0, 1, 1), (.35, .65), (.08, .92), .18, 9); [sew(b, q) for q in ([(.08, .35), (.92, .35)], [(.08, .65), (.92, .65)], [(.08, 0), (.08, 1)], [(.92, 0), (.92, 1)])]
        else: field(r, (.06, .07, .94, .93), kind[0], 26, ins); b = Box(C, r); [b.line(q, pipe, 3) if pipe else sew(b, q) for q in ([(.06, .07), (.94, .07)], [(.06, .93), (.94, .93)], [(.06, .07), (.06, .93)], [(.94, .07), (.94, .93)])]
    h, w, x, y = grid(IN["throw"]); th = L.get("throw", P["pillow"]); put("throw", arr(th) * (1 + .09 * np.sin(tau * x * w / 7) * np.sin(tau * y * h / 7) + .05 * wrapnoise(rng, h, w, 1.5, 1.5))[..., None], 238)
    h, w, x, y = grid(IN["linen"]); f = wrapnoise(rng, h, w, 26, 10); put("linen", np.array([243, 241, 236.]) * (1 + .018 * f + .008 * wrapnoise(rng, h, w, .8, .8))[..., None], 225); b = Box(C, IN["linen"]); b.frame(.05, .05, .95, .95, (214, 208, 198), 1.6, 5)
    r = IN["pillow"]; h, w, x, y = grid(r); pc = P["pillow"]
    if seatk == "leaf":      # G650ER: flowers on black, as on its bed
        a = np.repeat(np.array([[34, 28, 36.]]), h * w, 0).reshape(h, w, 3)
        for _ in range(9):
            cx, cy, R0 = rng.random(), rng.random(), rng.uniform(.13, .24); an = np.arctan2(y - cy, x - cx); d = np.hypot(x - cx, y - cy); pt = R0 * (.62 + .38 * np.abs(np.cos(an * 2.5 + cx * 9))); m = d < pt; col = [(176, 52, 118), (214, 116, 168), (120, 44, 110), (226, 170, 190)][rng.integers(4)]; a[m] = (np.array(col) * (.55 + .6 * (d / R0))[..., None])[m]; a[d < R0 * .16] = (232, 186, 70)
        put("pillow", np.clip(a * .7, 0, 255), 225)
    else:
        kinds = {"yoke": "loop", "chevron": "velvet", "nuage": "stripe", "bars": "stripe"}; k = kinds.get(seatk, "weave"); a = arr(pc) * (1 + .05 * wrapnoise(rng, h, w, 1.2, 1.2))[..., None]
        if k == "loop": d = np.abs(np.hypot((x - .5) * 1.0, (y - .5) * .5) - .2); e = np.abs(np.hypot((x - .5) * .5, (y - .5)) - .2); a = np.where((np.minimum(d, e) < .028)[..., None], np.array([238, 235, 228.]), a)
        elif k == "stripe": a = np.where(((np.abs(x - .5) > .3) & (np.abs(x - .5) < .36))[..., None], np.array([236, 230, 218.]), a)
        elif k == "weave": a = a * (1 + .12 * np.sign(np.sin(tau * x * 13) * np.sin(tau * y * 13)))[..., None]
        put("pillow", np.clip(a, 0, 255), 225)
    # ---- the big screen: an evening above the clouds
    r = IN["film"]; h, w, x, y = grid(r); s = np.stack([np.interp(y, [0, .35, .56, .62], v) for v in ([22, 92, 240, 255], [34, 78, 138, 196], [84, 128, 96, 128])], -1); s += np.array([255, 210, 130.]) * (np.exp(-((x - .68) ** 2 * 3.2 + (y - .57) ** 2 * 1.0) / .004) * .9)[..., None]
    for k in range(6):
        base_y = .6 + k * .07; nz = wrapnoise(rng, h, w, 14 + 5 * k, 46 + 22 * k); m = 1 / (1 + np.exp(-(y - base_y - .028 * nz) * (90 - 8 * k))); shade = np.stack([np.full_like(y, v) for v in ((238 - 26 * k), (168 - 20 * k), (150 - 8 * k))], -1) * (1 + .10 * wrapnoise(rng, h, w, 8, 26))[..., None]; s = s * (1 - m[..., None]) + shade * m[..., None]
    s = s * .72 + s.mean(-1, keepdims=True) * .22; put("film", np.clip(s, 0, 255), 60)

    # ---- the plain spots in this cabin's colours
    names = [q[0] for q in A["IN_SPOTS"]]; S = IN["swatches"]; led = {"wood": wood, "cream": "#e8e1d4", "black": "#17181a", "grey": "#565a5d", "pale": "#e3e3e0"}[L["ledge"]]
    for nm, c in dict(hide=hide, hide2=ins, shell=trim, veneer=wood, piano="#111215", accent=accent, lower=P["dado"], rail=P["wall"], cloth=L["side2"] if sd == "bin" else cloth, ledge=led, petal="#b85a8c", leaf="#3f6b34", linenS="#f1efea").items():
        if nm in names: i = names.index(nm); C.rect(S["x"] + i % S["cols"] * S["step"], S["y"] + i // S["cols"] * S["step"], S["step"] - 2, S["step"] - 2, c)
