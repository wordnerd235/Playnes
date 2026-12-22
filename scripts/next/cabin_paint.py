"""The inside picture of a rebuilt playne (Test3): screens, panel, seats, wood, carpet, walls."""
import numpy as np
from scipy.ndimage import gaussian_filter, gaussian_filter1d, zoom
from draw import Canvas, SS, rgb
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

def pfd(C, r):
    b = Box(C, r); b.rect(0, 0, 1, .44, (36, 104, 190)); b.rect(0, .44, 1, 1, (108, 68, 34)); b.line([(0, .44), (1, .44)], W_, 1.6)
    b.rect(0, 0, 1, .1, (14, 17, 21)); b.rect(0, .74, 1, 1, (12, 15, 19))
    for t, x, c in (("AP", .1, G_), ("YD", .17, G_), ("LNAV", .33, G_), ("VPATH", .47, G_), ("ALTS", .6, W_), ("AT", .74, G_), ("250", .86, C_)): b.text(x, .05, t, 9, c)
    for x in (.24, .53, .68): b.line([(x, .015), (x, .085)], (70, 78, 88), 1)
    # speed and height tapes
    b.rect(.06, .14, .235, .72, (24, 32, 44)); b.rect(.765, .14, .925, .72, (24, 32, 44)); b.rect(.937, .2, .985, .66, (24, 32, 44))
    for k in range(-4, 5):
        y = .43 + k * .062
        b.line([(.205, y), (.235, y)], W_, 1.2); b.line([(.765, y), (.79, y)], W_, 1.2)
        if k % 2 == 0 and k: b.text(.185, y, str(250 - k * 5), 9.5, W_, "rm"); b.text(.8, y, f"{120 - k // 2:d}00", 9, W_, "lm")
        b.line([(.937, y * .8 + .086), (.95, y * .8 + .086)], W_, 1)
    b.rect(.228, .14, .235, .25, R_); b.rect(.228, .55, .235, .62, Y_); b.rect(.228, .62, .235, .72, R_)
    for x0, x1, t in ((.055, .225, "250"), (.775, .935, "12000")): b.rect(x0, .39, x1, .47, (5, 6, 8)); b.frame(x0, .39, x1, .47, W_, 1.3); b.text((x0 + x1) / 2, .43, t, 13, G_)
    b.poly([(.985, .43), (.945, .415), (.945, .445)], G_); b.text(.14, .755 - .055, "M .64", 8.5, W_); b.text(.845, .7, "29.92", 8.5, C_); b.text(.845, .12, "12000", 9, C_); b.text(.145, .12, "250", 9, C_)
    # compass
    cx, cy, R = .5, 1.06, 100
    b.disc(cx, cy, R, (22, 27, 34))
    for a in range(0, 360, 10):
        t = np.radians(a); x, y = b.p(cx, cy); q = 8 if a % 30 == 0 else 4; C.line([(x + np.sin(t) * R, y - np.cos(t) * R), (x + np.sin(t) * (R - q), y - np.cos(t) * (R - q))], W_, 1.1)
        if a % 30 == 0 and (a < 75 or a > 285): C.text(x + np.sin(t) * (R - 17), y - np.cos(t) * (R - 17), "N" if a == 0 else str(a // 10), 9, W_)
    b.line([(.5, .8), (.5, 1)], M_, 2.6); b.poly([(.5, .79), (.488, .825), (.512, .825)], M_); b.rect(.455, .715, .545, .77, (5, 6, 8)); b.frame(.455, .715, .545, .77, W_, 1); b.text(.5, .743, "360°", 9.5, W_)
    for y, t, v, c in ((.8, "NAV1", "110.30", G_), (.87, "COM1", "118.70", G_), (.94, "GS", "318", M_)): b.text(.07, y, t, 7.5, GR, "lm"); b.text(.2, y, v, 9, c, "lm")
    for y, t, v, c in ((.8, "WIND", "270/14", W_), (.87, "TAT", "-12°C", W_), (.94, "ETE", "0:42", M_)): b.text(.72, y, t, 7.5, GR, "lm"); b.text(.84, y, v, 9, c, "lm")

def bars(b, x0, x1, n, names=("N1", "ITT", "N2"), y0=.09):
    """Engine gauges: arcs with a green range, a red line and the number under them."""
    for i, nm in enumerate(names[:2]):
        y = y0 + .1 + i * .24
        for k in range(n):
            x = x0 + (k + .5) * (x1 - x0) / n; r = min(20, (x1 - x0) * b.w / n * .4)
            b.arc(x, y, r, 150, 360 + 20, (60, 68, 78), 3.4); b.arc(x, y, r, 150, 316, G_, 3.4); b.arc(x, y, r, 8, 20, R_, 3.4)
            a = np.radians(316); px, py = b.p(x, y); b.C.line([(px, py), (px + np.cos(a) * r, py + np.sin(a) * r)], W_, 1.6); b.text(x, y + .105, ("87.4", "87.2", "87.5")[k] if i == 0 else ("712", "708", "715")[k], 8.5, G_)
        b.text((x0 + x1) / 2, y - .03, nm, 7, GR)
def rows(b, x0, x1, y0, items):
    for i, (t, v, c) in enumerate(items): y = y0 + i * .062; b.text(x0, y, t, 7.5, GR, "lm"); b.text(x1, y, v, 8.5, c, "rm")

def mfd(C, r, rng, n):
    b = Box(C, r); m = terrain(rng, r["h"] * SS, int(r["w"] * .74) * SS); C.put(r["x"] + r["w"] * .26, r["y"], m); b.rect(0, 0, .26, 1, (14, 17, 21)); b.line([(.26, 0), (.26, 1)], (80, 88, 98), 1.2)
    b.rect(.26, 0, 1, .08, (14, 17, 21)); b.text(.31, .04, "MAP", 8.5, C_, "lm"); b.text(.63, .04, "GS 318   TAS 304   TRK 360°", 8.5, W_); b.text(.96, .04, "20 NM", 8.5, W_, "rm")
    for q in ([(.3, .2), (.44, .33), (.58, .36), (.72, .52), (.98, .58)], [(.4, .98), (.46, .74), (.62, .62), (.66, .36), (.7, .1)]): b.line(q, (196, 178, 120), 1.4)
    cx, cy = .63, .72
    for R in (66, 130): b.ring(cx, cy, R, (225, 230, 236), 1)
    b.line([(cx, cy), (.6, .4), (.74, .2), (.79, .09)], M_, 3); b.line([(cx, cy), (.61, .98)], W_, 1.6)
    for x, y, t in ((.6, .4, "BRIDG"), (.74, .2, "LAKES")): b.poly([(x, y - .022), (x + .014, y), (x, y + .022), (x - .014, y)], C_); b.text(x + .025, y, t, 8, C_, "lm")
    for x, y, t in ((.38, .52, "KBTV"), (.88, .4, "KALB"), (.44, .86, "KPWM"), (.9, .84, "KLGA")): b.ring(x, y, 5, M_, 1.8); b.line([(x - .008, y + .012), (x + .008, y - .012)], M_, 1.6); b.text(x, y + .045, t, 8, W_)
    for x, y, a in ((.52, .56, "+12"), (.8, .66, "-05")): b.poly([(x, y - .016), (x + .011, y), (x, y + .016), (x - .011, y)], W_); b.text(x + .02, y, a, 7.5, W_, "lm")
    x, y = b.p(cx, cy); C.poly([(x, y - 12), (x + 2.4, y - 4), (x + 11, y + 2), (x + 11, y + 4.5), (x + 2.2, y + 2.5), (x + 1.8, y + 8), (x + 5, y + 11), (x, y + 10), (x - 5, y + 11), (x - 1.8, y + 8), (x - 2.2, y + 2.5), (x - 11, y + 4.5), (x - 11, y + 2), (x - 2.4, y - 4)], W_)
    bars(b, .01, .25, n); rows(b, .02, .24, .6, [("FUEL", "4,280", G_), ("OIL", "64 PSI", G_), ("CABIN", "4,200", G_), ("FLAPS", "UP", W_), ("GEAR", "UP", W_), ("TRIM", "2.1", W_)])
    for k in range(7): b.rect(.265 + k * .105, .945, .36 + k * .105, .995, (30, 36, 43), 2); b.text(.3125 + k * .105, .97, ("MAP", "WPT", "WX", "TCAS", "CHART", "SYS", "MENU")[k], 7, W_)

def eng(C, r, n):
    b = Box(C, r); b.rect(0, 0, 1, 1, (12, 15, 19)); b.rect(0, 0, 1, .08, (24, 29, 36)); b.text(.03, .04, "SYSTEMS", 8.5, C_, "lm"); b.text(.97, .04, "FUEL  ·  ELEC  ·  HYD  ·  AIR", 8, GR, "rm"); bars(b, .02, .4, n, y0=.1)
    rows(b, .04, .38, .66, [("OIL °C", "82", G_), ("FF PPH", "840", G_), ("VIB", "0.2", G_), ("APU", "OFF", W_)])
    # fuel synoptic: the playne from above with its tanks
    q = [(.7, .16), (.725, .3), (.93, .56), (.93, .62), (.725, .56), (.72, .74), (.79, .84), (.79, .88), (.7, .85), (.61, .88), (.61, .84), (.68, .74), (.675, .56), (.47, .62), (.47, .56), (.675, .3)]
    b.line(q + q[:1], (150, 160, 172), 1.4)
    for s in (-1, 1): b.poly([(.7 + s * .035, .4), (.7 + s * .2, .57), (.7 + s * .2, .595), (.7 + s * .035, .52)], (22, 110, 62)); b.text(.7 + s * .1, .5, "2,140", 8.5, W_)
    for s in (-1, 1): b.disc(.7 + s * .05, .68, 6, (22, 110, 62)); b.line([(.7 + s * .05, .66), (.7 + s * .05, .53)], G_, 2)
    b.text(.7, .945, "TOTAL  4,280 LB", 9, G_)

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

def panel(C, r, P):
    b = Box(C, r); w, h = P["w"], P["h"]; X = lambda x: .5 - x / w; Y = lambda y: 1 - (y - P["y0"]) / h; base = (46, 49, 54)
    b.rect(0, 0, 1, 1, base, ro=165); sx, sy = r["w"] / w, r["h"] / h
    # sub-panels with a fine edge
    def sub(x0, x1, y0, y1, c=(38, 41, 45)): b.rect(X(x1), Y(y1), X(x0), Y(y0), c, 4, ro=150); b.frame(X(x1), Y(y1), X(x0), Y(y0), (70, 75, 81), 1, 4)
    def btn(x, y, a, c, t, col=W_, lit=None): b.rect(X(x + a / 2), Y(y + c / 2), X(x - a / 2), Y(y - c / 2), (22, 24, 27), 2, ro=90); b.frame(X(x + a / 2), Y(y + c / 2), X(x - a / 2), Y(y - c / 2), (92, 98, 105), .8, 2); t and b.text(X(x), Y(y), t, min(5.5, c * sy * .42, a * sx * .26), lit or col)
    def screw(x, y): b.disc(X(x), Y(y), 2.2, (120, 125, 131)); b.disc(X(x), Y(y), 1, (54, 57, 62))
    W, H, S = P["dsw"], P["dsh"], P["scy"]
    for q in P["screens"]:
        x = q["x"]; b.rect(X(x + W / 2 + .014), Y(S + H / 2 + .014), X(x - W / 2 - .014), Y(S - H / 2 - .02), (17, 18, 20), 7, ro=70); b.frame(X(x + W / 2 + .014), Y(S + H / 2 + .014), X(x - W / 2 - .014), Y(S - H / 2 - .02), (84, 90, 97), 1.2, 7)
        for k in range(9): kx = x + W * (.42 - k * .105); b.rect(X(kx + .008), Y(S - H / 2 - .007), X(kx - .008), Y(S - H / 2 - .014), (62, 67, 73), 1)
    low = S - H / 2 - .03; y0 = P["y0"]
    # below the screens: standby instrument and landing gear lever in the middle, a glove box and audio panel each side
    m = min(.16, abs(P["screens"][0]["x"]) * .42); sub(-m, m, y0 + .05, low - .006)
    y = (y0 + .05 + low) / 2; H2 = (low - y0 - .06); a = min(.04, H2 * .4)
    b.rect(X(m * .55 + a), Y(y + a), X(m * .55 - a), Y(y - a), (8, 9, 11), 5, ro=60); b.rect(X(m * .55 + a * .8), Y(y + a * .8), X(m * .55 - a * .8), Y(y), (44, 120, 208)); b.rect(X(m * .55 + a * .8), Y(y), X(m * .55 - a * .8), Y(y - a * .8), (122, 78, 38)); b.line([(X(m * .55 + a * .4), Y(y)), (X(m * .55 - a * .4), Y(y))], Y_, 1.6)
    for k in (-1, 0, 1): b.disc(X(-m * .35 + k * .02), Y(y + a * .55), 3.4, "#2fd467" if k else "#2fd467")
    b.text(X(-m * .35), Y(y + a * 1.02), "GEAR", 6, W_); b.rect(X(-m * .35 + .006), Y(y + a * .25), X(-m * .35 - .006), Y(y - a), (15, 16, 18), 2); b.disc(X(-m * .35), Y(y - a * .1), 7, (232, 232, 228), ro=80); b.disc(X(-m * .35), Y(y - a * .1), 3, (150, 152, 154))
    for s in (-1, 1):
        edge = w / 2 - .03; x0, x1 = m + .03, min(edge, abs(P["screens"][0]["x"]) + W / 2)
        if x1 - x0 < .1: continue
        sub(min(s * x0, s * x1), max(s * x0, s * x1), low - .05, low - .006); n = int((x1 - x0) / .046)
        for k in range(n): btn(s * (x0 + .026 + k * .046), low - .028, .04, .024, ("COM1", "COM2", "NAV", "PA", "SPKR", "HI", "LO", "DIM", "TEST", "INPH", "MKR", "ADF")[k % 12], lit=G_ if k in (0, 3) else None)
        for k in range(3): yy = y0 + .055; xx = s * (x0 + .03 + k * .055); b.disc(X(xx), Y(yy), 7, (20, 21, 23), ro=110); b.disc(X(xx), Y(yy), 4.6, (84, 90, 97), ro=80); b.line([(X(xx), Y(yy)), (X(xx) , Y(yy) - .018)], W_, 1.2)
        # an air outlet at the edge
        q = s * (x1 - .03); b.disc(X(q), Y(y0 + .06), 12, (16, 17, 19)); [b.line([(X(q) - .009, Y(y0 + .06) + d), (X(q) + .009, Y(y0 + .06) + d)], (70, 75, 81), 1.4) for d in (-.02, -.007, .007, .02)]
    for s in (-1, 1):
        for y in (y0 + .02, y0 + h - .012): screw(s * (w / 2 - .02), y); screw(s * w * .24, y)
    C.shade(r["x"], r["y"], r["w"], r["h"], lambda H, W: np.interp(np.arange(H), [0, H * .12, H], [.7, 1.5, 1.4])[:, None] * np.ones((1, W)))

def keys(b, cols, rws, x0, y0, x1, y1, labels=None, h=6):
    dx, dy = (x1 - x0) / cols, (y1 - y0) / rws
    for j in range(rws):
        for i in range(cols):
            a, c = x0 + i * dx, y0 + j * dy; b.rect(a + dx * .1, c + dy * .12, a + dx * .9, c + dy * .88, (66, 71, 78), 2, ro=90); t = labels[(j * cols + i) % len(labels)] if labels else ""; t and b.text(a + dx / 2, c + dy / 2, t, h, W_)
def cockpit(C, IN, I):
    b = Box(C, IN["cdu"]); b.rect(0, 0, 1, 1, (32, 35, 39), 6, ro=120); b.rect(.12, .05, .88, .42, (9, 20, 24), 3, ro=50)
    for y, t, c in ((.1, "ACT FPL", C_), (.18, "KLGA  KBOS", G_), (.26, "FL 430", M_), (.34, "ETA 14:05", W_)): b.text(.5, y, t, 8, c)
    keys(b, 5, 6, .06, .46, .94, .97, list("ABCDEFGHIJKLMNOPQRSTUVWXYZ+-./"), 6.5)
    b = Box(C, IN["mcp"]); b.rect(0, 0, 1, 1, (36, 39, 43), 0, ro=120)
    for x, t, v in ((.1, "SPD", "250"), (.28, "HDG", "360"), (.5, "ALT", "12000"), (.72, "VS", "+1800"), (.9, "CRS", "041")): b.text(x, .2, t, 6, W_); b.rect(x - .045, .32, x + .045, .62, (8, 9, 10), 2); b.text(x, .47, v, 8.5, "#ffb648")
    for x in (.19, .385, .61, .81): [b.rect(x - .028 + k * .03, .3, x - .004 + k * .03, .7, (70, 76, 83), 2) for k in (0, 1)]; b.rect(x - .024, .74, x - .008, .82, G_)
    b = Box(C, IN["overhead"]); b.rect(0, 0, 1, 1, (48, 52, 57), 4, ro=150)
    for j in range(6):
        b.text(.5, .035 + j * .163, ("FUEL", "ELECTRICAL", "ENGINE START", "AIR", "ICE", "LIGHTS")[j], 6, W_)
        for i in range(5): a, c = .1 + i * .165, .06 + j * .163; b.rect(a, c, a + .13, c + .085, (24, 26, 29), 2, ro=90); b.rect(a + .02, c + .012, a + .11, c + .04, ("#2f6fd8", "#1f2a22", "#2fae5a", "#1f2a22", "#c9ced4")[(i + j * 2) % 5], 1)
    b = Box(C, IN["pedestal"]); b.rect(0, 0, 1, 1, (42, 45, 50), 6, ro=150)   # (top of the picture = toward the panel)
    b.rect(.14, .03, .86, .24, (26, 28, 31), 4)
    for x in (.33, .5, .67): b.rect(x - .02, .05, x + .02, .22, (8, 8, 9), 2)
    for x, L in ((.14, ("UP", "15", "35")), (.86, ("IN", "½", "OUT"))): [b.text(x + (.1 if x < .5 else -.1), .2 + k * .035, t, 6, W_) for k, t in enumerate(L)]
    b.rect(.06, .26, .94, .52, (20, 21, 24), 4)
    for j in range(2): y = .56 + j * .105; b.rect(.08, y, .92, y + .09, (28, 31, 35), 3); b.rect(.12, y + .02, .48, y + .068, (6, 7, 8), 2); b.text(.3, y + .044, ("118.70", "121.90")[j], 10, "#ffb648"); keys(b, 4, 2, .52, y + .01, .9, y + .08)
    for x, t in ((.25, "RUD TRIM"), (.75, "AIL TRIM")): b.disc(x, .84, 15, (18, 19, 21), ro=110); b.disc(x, .84, 10, (84, 90, 97), ro=80); b.line([(x, .84), (x, .815)], W_, 2); b.text(x, .9, t, 6, W_)
    b.rect(.36, .93, .64, .975, (200, 60, 40), 3); b.text(.5, .953, "PARK BRK", 7, W_)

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
    IN = A["IN"]; C = Canvas(2048, 1024, (120, 122, 126), 150); P = I["panel"]
    pfd(C, IN["pfd"]); mfd(C, IN["mfd"], rng, P["eng"]); eng(C, IN["eng"], P["eng"]); monitor(C, IN["monitor"], rng); ball(C, IN["ball"]); panel(C, IN["panel"], P); cockpit(C, IN, I); soft_goods(C, IN, I, rng); spots(C, IN["swatches"], A["IN_SPOTS"]); return C
