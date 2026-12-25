"""The inside picture of a rebuilt playne (Test3): screens, panel, seats, wood, carpet, walls."""
import numpy as np
from scipy.ndimage import gaussian_filter, gaussian_filter1d, zoom
from draw import Canvas, SS, rgb
from cockpit_paint import paint_cockpit
W_, Y_, G_, C_, M_, R_, GR = "#ffffff", "#ffd21f", "#38e070", "#4fd0f0", "#ea4fe0", "#ff4a3d", "#8b939c"

def tile(C, r, arr):
    """A repeating pattern (one period, colour array) shown from a quarter before to a quarter after."""
    H, W = r["h"] * SS, r["w"] * SS; ph, pw = int(round(H / 1.5)), int(round(W / 1.5)); a = zoom(arr, (ph / arr.shape[0], pw / arr.shape[1], 1), order=1)
    yy = (np.arange(H) - H // 6) % ph; xx = (np.arange(W) - W // 6) % pw; C.put(r["x"], r["y"], a[yy][:, xx])
def wrapnoise(rng, h, w, sy, sx): n = gaussian_filter(rng.standard_normal((h, w)), (sy, sx), mode="wrap"); return n / n.std()
class Box:
    """Draws in 0..1 of one place."""
    def __init__(s, C, r): s.C, s.x, s.y, s.w, s.h = C, r["x"], r["y"], r["w"], r["h"]
    def p(s, a, b): return s.x + a * s.w, s.y + b * s.h
    def rect(s, a, b, c, d, col, r=0, **k): x, y = s.p(a, b); s.C.rect(x, y, (c - a) * s.w, (d - b) * s.h, col, r=r, **k)
    def line(s, pts, col, w=1): s.C.line([s.p(*q) for q in pts], col, w)
    def poly(s, pts, col): s.C.poly([s.p(*q) for q in pts], col)
    def text(s, a, b, t, h, col=W_, an="mm", w="SemiBold"): x, y = s.p(a, b); s.C.text(x, y, t, h, col, w, an)
    def disc(s, a, b, r, col, **k): x, y = s.p(a, b); s.C.disc(x, y, r, col, **k)
    def ring(s, a, b, r, col, t=1): x, y = s.p(a, b); s.C.ring(x, y, r, col, t)
    def arc(s, a, b, r, q, z, col, t=1): x, y = s.p(a, b); s.C.arc(x, y, r, q, z, col, t)
    def frame(s, a, b, c, d, col, t=1, r=0): x, y = s.p(a, b); s.C.frame(x, y, (c - a) * s.w, (d - b) * s.h, col, t, r)

def terrain(rng, h, w, s=70):
    """A map from above: height shading in map greens and browns, with water."""
    n = sum(gaussian_filter(rng.standard_normal((h, w)), s / 2 ** k) * s / 2 ** k * .8 ** k for k in range(4)); n = (n - n.min()) / np.ptp(n)
    c = np.stack([np.interp(n, [0, .33, .34, .5, .68, .85, 1], v) for v in ([18, 26, 38, 62, 112, 140, 170], [44, 66, 82, 106, 118, 112, 150], [92, 128, 46, 50, 58, 70, 130])], -1)
    gy, gx = np.gradient(n); return c * np.clip(1 + (gx + gy) * 34, .6, 1.3)[..., None] * .8

def monitor(C, r, rng):
    H, W = r["h"] * SS, r["w"] * SS; n = sum(gaussian_filter(rng.standard_normal((H, W)), 60 / 2 ** k) * 60 / 2 ** k * .75 ** k for k in range(5)); n = (n - n.mean()) / n.std() + np.linspace(-1.1, 1.1, W)[None]
    land = np.clip(n * 6, 0, 1)[..., None]; C.put(r["x"], r["y"], (1 - land) * np.array([20, 62, 110]) * (1 + .1 * np.clip(n + 1, -1, 1))[..., None] + land * (np.array([74, 108, 66]) + 20 * gaussian_filter(rng.standard_normal((H, W)), 3)[..., None] * 3))
    b = Box(C, r); t = np.linspace(0, 1, 40); q = [(.16 + .66 * u, .72 - .34 * u - .2 * np.sin(np.pi * u)) for u in t]; b.line(q, (255, 255, 255), 2.4); b.line(q[:17], "#ffb43a", 4)
    for (x, y), nm in ((q[0], "New York"), (q[-1], "London")): b.disc(x, y, 5, W_); b.text(x, y + .07, nm, 13, W_)
    b.disc(*q[16], 8, "#ffb43a"); b.rect(0, .84, 1, 1, (10, 24, 44)); b.text(.04, .92, "PLAYNES", 15, W_, "lm", "Bold")
    for x, a, v in ((.42, "Time to go", "4:12"), (.62, "Height", "43,000 ft"), (.86, "Speed", "561 mph")): b.text(x, .885, a, 8, "#9fb4cc"); b.text(x, .945, v, 12, W_)

def ball(C, r):
    H = r["h"] * SS; yv, xv = np.mgrid[0:H, 0:H] / H - .5; a = np.zeros((H, H, 3)); up = yv < 0
    sky = np.stack([np.interp(-yv, [0, .1, .5], v) for v in ([150, 70, 22], [200, 140, 82], [236, 214, 160])], -1); gnd = np.stack([np.interp(yv, [0, .12, .5], v) for v in ([150, 124, 74], [116, 88, 46], [70, 52, 26])], -1); a = np.where(up[..., None], sky, gnd)
    hill = .012 + .012 * np.sin(xv * 31) + .008 * np.sin(xv * 67 + 1); a = np.where((up & (-yv < hill))[..., None], np.array([96, 110, 70]), a); C.put(r["x"], r["y"], a)
    b = Box(C, r); b.line([(0, .5), (1, .5)], W_, 2)
    for k in range(1, 5):
        for s in (-1, 1): y = .5 + s * k * .068; w = .05 if k % 2 else .1; b.line([(.5 - w, y), (.5 + w, y)], W_, 1.5); (k % 2 == 0) and (b.text(.5 - w - .035, y, str(k * 5), 7.5, W_), b.text(.5 + w + .035, y, str(k * 5), 7.5, W_))

def soft_goods(C, IN, I, rng):
    def leather(r, base=236):
        n = wrapnoise(rng, r["h"] * SS, r["w"] * SS, 1.4, 1.4); C.put(r["x"], r["y"], (base + n * 3)[..., None] * np.array([1, 1, 1.0])); C.rect(r["x"], r["y"], r["w"], r["h"], None, 150, 0)
    def stitch(b, pts, c=(196, 192, 186), light=(250, 250, 248)):
        b.line(pts, c, 2.6); q = [b.p(*p) for p in pts]
        for (x, y), (x2, y2) in zip(q, q[1:]):
            L = np.hypot(x2 - x, y2 - y)
            for t in np.arange(2, L - 2, 5.5) / L: b.C.line([(x + (x2 - x) * t, y + (y2 - y) * t), (x + (x2 - x) * (t + 3 / L), y + (y2 - y) * (t + 3 / L))], light, 1.1)
    def puffed(r, ys, xs, k=.10):   # each panel between seams swells a little: darker by the seams
        def f(h, w):
            y, x = np.linspace(0, 1, h)[:, None], np.linspace(0, 1, w)[None]; d = np.minimum(np.min([np.abs(y - q) for q in ys], 0) * h * np.ones((1, w)), np.min([np.abs(x - q) for q in xs], 0) * w * np.ones((h, 1))); return 1 - k * np.exp(-d / (7 * SS))
        C.shade(r["x"], r["y"], r["w"], r["h"], f)
    for k in ("seatB", "seatC", "pseatB", "pseatC", "leather"): leather(IN[k], 238 if k[0] != "p" else 232)
    # cabin seat: side panels, three cross seams up the back
    r = IN["seatB"]; b = Box(C, r); ys = (.24, .47, .7); puffed(r, (0, 1) + ys, (0, .17, .83, 1))
    for x in (.17, .83): stitch(b, [(x, 0), (x, 1)])
    for y in ys: stitch(b, [(.17, y), (.83, y)])
    r = IN["seatC"]; b = Box(C, r); puffed(r, (0, .33, .66, 1), (0, .15, .85, 1))
    for x in (.15, .85): stitch(b, [(x, 0), (x, 1)])
    for y in (.33, .66): stitch(b, [(.15, y), (.85, y)])
    # pilots' seats: ribbed middle, and the shoulder straps
    for k, y1 in (("pseatB", 1), ("pseatC", 1)):
        r = IN[k]; b = Box(C, r); xs = np.linspace(.24, .76, 6); puffed(r, (0, 1), (0, *xs, 1), .2)
        for x in (.2, .8): stitch(b, [(x, 0), (x, 1)], (150, 150, 150), (215, 80, 60))
    b = Box(C, IN["pseatB"])
    for s in (-1, 1): b.poly([(.5 + s * .13, 0), (.5 + s * .2, 0), (.5 + s * .17, 1), (.5 + s * .10, 1)], (96, 98, 102)); b.line([(.5 + s * .145, 0), (.5 + s * .115, 1)], (130, 132, 136), 1)
    # carpet: a fine weave with a quiet diamond in it
    h = w = 256; y, x = np.mgrid[0:h, 0:w] / h; g = wrapnoise(rng, h, w, .8, .8) * 7 + wrapnoise(rng, h, w, 14, 14) * 3; d = np.abs(((x * 4 + y * 4) % 1) - .5) + np.abs(((x * 4 - y * 4) % 1) - .5); a = 205 + g + 16 * (d < .3) - 10 * (np.abs(d - .5) < .06); tile(C, IN["carpet"], np.repeat(a[..., None], 3, 2)); C.rect(IN["carpet"]["x"], IN["carpet"]["y"], 200, 200, None, 240, 0)
    # wood: long wavy grain
    h, w = 256, 512; y = np.arange(h)[:, None] / h; wob = wrapnoise(rng, h, w, 40, 60) * .035 + wrapnoise(rng, h, w, 8, 120) * .008; v = y + wob; gr = .5 + .5 * np.sin(v * 2 * np.pi * 9) ; fine = wrapnoise(rng, h, w, .7, 26); a = 212 + 22 * (gr ** 1.6 - .4) + 6 * fine; tile(C, IN["wood"], np.stack([a * 1.02, a * .985, a * .94], -1)); C.rect(IN["wood"]["x"], IN["wood"]["y"], IN["wood"]["w"], IN["wood"]["h"], None, 52, 0)
    def wood_in(r, vert=False, k=1.0):
        H, W = r["h"] * SS, r["w"] * SS; n = wrapnoise(rng, H, W, 60, 24) * .03 + wrapnoise(rng, H, W, 120, 5) * .012 if vert else wrapnoise(rng, H, W, 24, 60) * .03; t = (np.arange(W)[None] / W if vert else np.arange(H)[:, None] / H) + n; g = .5 + .5 * np.sin(t * 2 * np.pi * 7); f = wrapnoise(rng, H, W, 26, .7) if vert else wrapnoise(rng, H, W, .7, 26); a = (212 + 22 * (g ** 1.6 - .4) + 6 * f) * k; C.put(r["x"], r["y"], np.stack([a * 1.02, a * .985, a * .94], -1)); C.rect(r["x"], r["y"], r["w"], r["h"], None, 52, 0)
    r = IN["lavDoor"]; wood_in(r, True); b = Box(C, r); D = (74, 60, 50)
    for a, y0, y1 in ((0, .04, .60), (0, .635, .965)): b.frame(.13, y0, .87, y1, D, 1.6, 3); b.frame(.15, y0 + .012, .85, y1 - .012, (255, 236, 206), 1.1, 3)
    b.rect(.06, .60 - .02, .1, .60 + .05, (222, 190, 130), 3, ro=60, me=230); b.text(.5, .1, "LAVATORY", 9, (90, 66, 40), w="Bold")
    r = IN["galley"]; wood_in(r); b = Box(C, r); brass = dict(ro=60, me=230)
    for i in range(2): b.frame(.03 + i * .48, .02, .49 + i * .48, .40, D, 1.8, 2); b.rect(.43 + i * .1, .17, .445 + i * .1, .28, (222, 190, 130), 1, **brass)
    for (a, y0, c, y1) in ((.03, .44, .49, .6), (.03, .615, .49, .79), (.03, .805, .49, .985), (.51, .44, .97, .7), (.51, .715, .97, .985)): b.frame(a, y0, c, y1, D, 1.8, 2); b.rect((a + c) / 2 - .06, y0 + .025, (a + c) / 2 + .06, y0 + .042, (222, 190, 130), 1, **brass)
    b.rect(.56, .5, .92, .68, (30, 32, 35), 4, ro=60); b.rect(.59, .53, .8, .66, (54, 58, 64), 3); b.text(.86, .56, "12:04", 6, "#7fe0ff")
    r = IN["marble"]; H, W = r["h"] * SS, r["w"] * SS; n = wrapnoise(rng, H, W, 18, 18) * .5 + wrapnoise(rng, H, W, 6, 6) * .25; v = np.exp(-np.abs(np.sin(n * 2.2 + np.arange(W)[None] / W * 5)) * 14); C.put(r["x"], r["y"], np.stack([236 - 62 * v, 232 - 62 * v, 226 - 56 * v], -1)); C.rect(r["x"], r["y"], r["w"], r["h"], None, 40, 0)
    # rubber cockpit floor: ribs
    a = np.full((128, 128), 190.) + wrapnoise(rng, 128, 128, 1, 1) * 5; a[:, ::8] *= .7; a[:, 1::8] *= .8; tile(C, IN["rubber"], np.repeat(a[..., None], 3, 2)); C.rect(IN["rubber"]["x"], IN["rubber"]["y"], IN["rubber"]["w"], IN["rubber"]["h"], None, 215, 0)
    # the cabin wall from the floor (left) to the crown (right): lower panel, a trim line, the side
    # wall, a soft glow from the lights along the ceiling's edge
    P, L = I["cabin"], I["lining"]; r = IN["wall"]; W = r["w"] * SS; y = L["y0"] + np.linspace(0, 1, W) * (L["y1"] - L["y0"]); wall, dado = np.array(rgb(P["wall"]), float), np.array(rgb(P["dado"]), float); split = L["ledge"] + .6; low = y < split
    c = np.where(low[:, None], dado, wall); top = L["head"]; glow = np.exp(-((y - (top - .02)) / .16) ** 2) * (y < top + .1); c = c * (1 - .1 * np.exp(-np.abs(y - split) / .04))[:, None] * np.interp(y, [L["ledge"], L["ledge"] + .25], [.7, 1])[:, None] + glow[:, None] * np.array([26, 20, 8])
    for q in (split, L["ledge"] + .3): c[np.abs(y - q) < .006] *= .55
    c[(y > top - .33) & (y < top - .324)] *= .8; C.put(r["x"], r["y"], np.repeat(c[None], r["h"] * SS, 0)); C.rect(r["x"], r["y"], r["w"], r["h"], None, 205, 0)

def paint_inside(I, A, rng, spots):
    IN = A["IN"]; C = Canvas(*IN["size"], (120, 122, 126), 150)
    paint_cockpit(Box, terrain, C, IN, I["panel"], rng); monitor(C, IN["monitor"], rng); ball(C, IN["ball"]); soft_goods(C, IN, I, rng); spots(C, IN["swatches"], A["IN_SPOTS"]); return C
