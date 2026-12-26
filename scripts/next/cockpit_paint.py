"""Paints a business jet's cockpit (Test3) from its description (cockpits.mjs, by way of cockpit.mjs):
the screens, the panel with its switches and labels, the centre stack, the side console, the ceiling panel."""
import numpy as np
from PIL import Image
from draw import Canvas, SS, rgb
W_, Y_, G_, C_, M_, R_, GR = "#ffffff", "#ffd21f", "#38e070", "#4fd0f0", "#ea4fe0", "#ff4a3d", "#8b939c"

def sub(r, a, b, c, d): return dict(x=r["x"] + a * r["w"], y=r["y"] + b * r["h"], w=(c - a) * r["w"], h=(d - b) * r["h"])

# ---------------------------------------------------------------- the screens
def pfd(Box, C, r, tall=False):
    """Attitude in the middle (a real moving horizon shows through there), speed left, height right, compass below."""
    b = Box(C, r); n = r["w"] < 400; hz = .27 if tall else .44; top = .055 if tall else .1; low = .5 if tall else .74; w = r["w"]
    b.rect(0, 0, 1, hz, (36, 104, 190)); b.rect(0, hz, 1, 1, (108, 68, 34)); b.line([(0, hz), (1, hz)], W_, 1.6)
    b.rect(0, 0, 1, top, (14, 17, 21)); b.rect(0, low, 1, 1, (12, 15, 19))
    for t, x, c in ((("AP", .12, G_), ("LNAV", .34, G_), ("ALTS", .62, W_), ("AT", .86, G_)) if n else (("AP", .1, G_), ("YD", .17, G_), ("LNAV", .33, G_), ("VPATH", .47, G_), ("ALTS", .6, W_), ("AT", .74, G_), ("250", .86, C_))): b.text(x, top / 2, t, 9, c)
    a0, a1 = top + .075, low - .065; m = hz - .01 if not tall else hz
    b.rect(.03, a0, .22, a1, (24, 32, 44)); b.rect(.765, a0, .955, a1, (24, 32, 44))
    for k in range(-4, 5):
        y = m + k * (a1 - a0) / 9.4; b.line([(.19, y), (.22, y)], W_, 1.2); b.line([(.765, y), (.79, y)], W_, 1.2)
        if k % 2 == 0 and k: b.text(.175, y, str(250 - k * 5), 9, W_, "rm"); b.text(.8, y, f"{120 - k // 2:d}00", 8.5 if n else 9, W_, "lm")
    b.rect(.213, a0, .22, a0 + .09, R_); b.rect(.213, a1 - .1, .22, a1 - .05, Y_); b.rect(.213, a1 - .05, .22, a1, R_)
    q = 9 / r["h"]
    for x0, x1, t in ((.02, .2, "250"), (.775, .975, "12000")): b.rect(x0, m - q, x1, m + q, (5, 6, 8)); b.frame(x0, m - q, x1, m + q, W_, 1.3); b.text((x0 + x1) / 2, m, t, 11 if n else 13, G_)
    b.text(.125, a0 - .033, "250", 8.5, C_); b.text(.86, a0 - .033, "12000", 8.5, C_); b.text(.86, a1 + .032, "29.92", 8, C_)
    if tall: cx, cy, R = .5, .765, min(.36 * w, .21 * r["h"])
    else: cx, cy, R = .5, 1.06, 78 if n else 100
    b.disc(cx, cy, R, (22, 27, 34)); x, y = b.p(cx, cy)
    for a in range(0, 360, 10):
        t = np.radians(a); u = 8 if a % 30 == 0 else 4
        if not tall and y - np.cos(t) * R > r["y"] + r["h"] - 1: continue
        C.line([(x + np.sin(t) * R, y - np.cos(t) * R), (x + np.sin(t) * (R - u), y - np.cos(t) * (R - u))], W_, 1.1)
        if a % 30 == 0 and (tall or a < 60 or a > 300): C.text(x + np.sin(t) * (R - 16), y - np.cos(t) * (R - 16), {0: "N", 90: "E", 180: "S", 270: "W"}.get(a, str(a // 10)), 9, W_)
    y0 = cy - R / r["h"]
    if tall:
        b.line([(cx, cy + R / r["h"] * .7), (cx, y0 + .06)], M_, 2.6); b.poly([(cx, y0 + .045), (cx - .025, y0 + .075), (cx + .025, y0 + .075)], M_)
        C.poly([(x, y - 11), (x + 2, y - 3), (x + 10, y + 2), (x + 10, y + 4), (x + 2, y + 2), (x + 4, y + 9), (x - 4, y + 9), (x - 2, y + 2), (x - 10, y + 4), (x - 10, y + 2), (x - 2, y - 3)], W_)
    else: b.line([(.5, y0 + .06), (.5, 1)], M_, 2.6); b.poly([(.5, y0 + .05), (.488, y0 + .085), (.512, y0 + .085)], M_)
    b.rect(cx - 24 / w, y0 - .045, cx + 24 / w, y0 + .008, (5, 6, 8)); b.frame(cx - 24 / w, y0 - .045, cx + 24 / w, y0 + .008, W_, 1); b.text(cx, y0 - .018, "360°", 9, W_)
    ys = (.55, .59, .94) if tall else (.8, .87, .94)
    if n and not tall:
        for y_, v, c in ((.81, "110.30", G_), (.88, "118.70", G_), (.95, "GS 318", M_)): b.text(.02, y_, v, 7.5, c, "lm")
        for y_, v, c in ((.81, "270/14", W_), (.88, "-12°C", W_), (.95, "0:42", M_)): b.text(.98, y_, v, 7.5, c, "rm")
    else:
        for y_, t, v, c in ((ys[0], "NAV1", "110.30", G_), (ys[1], "COM1", "118.70", G_), (ys[2], "GS", "318", M_)): b.text(.03, y_, t, 7.5, GR, "lm"); b.text(.2 if not tall else .2, y_, v, 8.5, c, "lm")
        for y_, t, v, c in ((ys[0], "WIND", "270/14", W_), (ys[1], "TAT", "-12°C", W_), (ys[2], "ETE", "0:42", M_)): b.text(.97, y_, v, 8.5, c, "rm")

def route(b, cx, cy, tag=True):
    C = b.C
    for R in (.19, .38): b.ring(cx, cy, R * b.h, (225, 230, 236), 1)
    b.line([(cx, cy), (cx - .04, cy - .32), (cx + .15, cy - .5), (cx + .2, cy - .62)], M_, 3); b.line([(cx, cy), (cx - .02, cy + .24)], W_, 1.6)
    for x, y, t in ((cx - .04, cy - .32, "BRIDG"), (cx + .15, cy - .5, "LAKES")):
        b.poly([(x, y - .022), (x + 7 / b.w, y), (x, y + .022), (x - 7 / b.w, y)], C_)
        if tag: b.text(x + 12 / b.w, y, t, 7.5, C_, "lm")
    x, y = b.p(cx, cy); C.poly([(x, y - 12), (x + 2.4, y - 4), (x + 11, y + 2), (x + 11, y + 4.5), (x + 2.2, y + 2.5), (x + 1.8, y + 8), (x + 5, y + 11), (x, y + 10), (x - 5, y + 11), (x - 1.8, y + 8), (x - 2.2, y + 2.5), (x - 11, y + 4.5), (x - 11, y + 2), (x - 2.4, y - 4)], W_)

def moving_map(T, Box, C, r, rng, title="MAP", cx=.5, cy=.68):
    H, W = int(round(r["h"] * SS)), int(round(r["w"] * SS)); C.put(r["x"], r["y"], T(rng, H, W)); b = Box(C, r)
    for q in ([(.02, .2), (.22, .33), (.4, .36), (.6, .52), (.98, .58)], [(.2, .98), (.3, .74), (.46, .62), (.52, .36), (.58, .1)]): b.line(q, (196, 178, 120), 1.3)
    route(b, cx, cy)
    for x, y, t in ((.14, .5, "KBTV"), (.84, .42, "KALB"), (.2, .86, "KPWM"), (.86, .84, "KLGA")): b.ring(x, y, 4.5, M_, 1.7); b.text(x, y + 13 / b.h, t, 7.5, W_)
    q = 24 / b.h; b.rect(0, 0, 1, q, (14, 17, 21)); b.text(.03, q / 2, title, 8, C_, "lm"); b.text(.97, q / 2, "20 NM", 8, W_, "rm")
    if b.w > 230: b.text(.55, q / 2, "GS 318  TAS 304", 7.5, W_)

def gauges(b, n, y0=.05, names=("N1", "ITT"), h=.3, x0=.03, x1=.97):
    for i, nm in enumerate(names):
        y = y0 + h * (.5 + i)
        b.text((x0 + x1) / 2, y - h * .45, nm, 7, GR)
        for k in range(n):
            x = x0 + (k + .5) * (x1 - x0) / n; R = min(22, (x1 - x0) * b.w / n * .4, h * b.h * .36)
            b.arc(x, y, R, 150, 380, (60, 68, 78), 3.2); b.arc(x, y, R, 150, 316, G_, 3.2); b.arc(x, y, R, 8, 20, R_, 3.2); a = np.radians(316); px, py = b.p(x, y)
            b.C.line([(px, py), (px + np.cos(a) * R, py + np.sin(a) * R)], W_, 1.6); b.text(x, y + (R * .62) / b.h, (("87.4", "87.2", "87.5") if i == 0 else ("712", "708", "715"))[k], 8, G_)
def rows(b, x0, x1, y0, dy, items):
    for i, (t, v, c) in enumerate(items): b.text(x0, y0 + i * dy, t, 7, GR, "lm"); b.text(x1, y0 + i * dy, v, 8, c, "rm")
DATA = [("FUEL", "4,280", G_), ("OIL", "64 PSI", G_), ("CABIN", "4,200", G_), ("FLAPS", "UP", W_), ("GEAR", "UP", W_), ("TRIM", "2.1", W_)]

def engines(Box, C, r, n):   # a tall strip of engine gauges beside a map or a pilot's screen
    b = Box(C, r); b.rect(0, 0, 1, 1, (14, 17, 21)); b.line([(0, 0), (0, 1)], (80, 88, 98), 1.2); b.line([(1, 0), (1, 1)], (80, 88, 98), 1.2)
    gauges(b, n, .02, h=.27); rows(b, .06, .94, .62, .062, DATA)

def aeroplane(b, cx, cy, s, c=(150, 160, 172)):
    q = [(0, -.42), (.035, -.25), (.33, .06), (.33, .12), (.035, .05), (.03, .24), (.13, .34), (.13, .38), (0, .35)]; q += [(-x, y) for x, y in q[::-1]]
    b.line([(cx + x * s * b.h / b.w, cy + y * s) for x, y in q + q[:1]], c, 1.4)
def systems(Box, C, r, n):
    b = Box(C, r); b.rect(0, 0, 1, 1, (12, 15, 19)); q = 24 / b.h; b.rect(0, 0, 1, q, (24, 29, 36)); b.text(.03, q / 2, "SYSTEMS", 8, C_, "lm")
    if b.w < b.h:   # upright: gauges on top, the fuel picture under them
        gauges(b, n, .09, h=.2); rows(b, .08, .46, .55, .05, DATA); rows(b, .56, .94, .55, .05, [("N2", "91.0", G_), ("FF", "840", G_), ("VIB", "0.2", G_), ("APU", "OFF", W_), ("HYD", "3000", G_), ("DC V", "28.4", G_)])
        b.line([(.04, .52), (.96, .52)], (70, 78, 88), 1); b.line([(.04, .84), (.96, .84)], (70, 78, 88), 1); b.text(.5, .89, "NO MESSAGES", 8, G_); return
    b.text(.97, q / 2, "FUEL  ·  ELEC  ·  HYD  ·  AIR", 7.5, GR, "rm"); gauges(b, n, .09, h=.25, x0=.02, x1=.4); rows(b, .04, .38, .68, .07, [("OIL °C", "82", G_), ("FF PPH", "840", G_), ("VIB", "0.2", G_), ("APU", "OFF", W_)])
    aeroplane(b, .7, .54, .95)
    for s in (-1, 1): b.poly([(.7 + s * .035, .42), (.7 + s * .18, .58), (.7 + s * .18, .61), (.7 + s * .035, .54)], (22, 110, 62)); b.text(.7 + s * .1, .5, "2,140", 8, W_)
    b.text(.7, .95, "TOTAL  4,280 LB", 8.5, G_)
def chart(T, Box, C, r, rng):   # a map beside an approach chart
    moving_map(T, Box, C, sub(r, 0, 0, .5, 1), rng, "NAV"); b = Box(C, sub(r, .5, 0, 1, 1)); b.rect(0, 0, 1, 1, (236, 234, 224)); I = (46, 54, 66)
    b.text(.5, .05, "KLGA   ILS RWY 22", 8, I); b.line([(.05, .09), (.95, .09)], I, 1); b.ring(.52, .4, 70, (150, 158, 168), 1); b.line([(.2, .72), (.52, .4), (.78, .18)], I, 2.2); b.poly([(.52, .4), (.75, .16), (.81, .2)], (170, 186, 206))
    for x, y, t in ((.52, .4, "GARDE"), (.33, .59, "ROKME")): b.disc(x, y, 3.4, I); b.text(x + .06, y + .01, t, 7, I, "lm")
    b.line([(.05, .76), (.95, .76)], I, 1); b.line([(.1, .82), (.45, .82), (.85, .93)], I, 1.8); b.text(.3, .87, "2000", 7, I); b.text(.82, .85, "DA 211", 7, I); b.line([(0, 0), (0, 1)], (60, 66, 74), 1.5)

def small_screens(Box, C, IN, T, rng):
    r = IN["stby"]; b = Box(C, r); b.rect(0, 0, 1, .5, (40, 112, 200)); b.rect(0, .5, 1, 1, (120, 76, 38)); b.line([(0, .5), (1, .5)], W_, 1.4)
    for k in (-2, -1, 1, 2): b.line([(.42, .5 + k * .1), (.58, .5 + k * .1)], W_, 1.2)
    b.line([(.3, .5), (.42, .5), (.46, .54)], Y_, 3); b.line([(.7, .5), (.58, .5), (.54, .54)], Y_, 3); b.rect(0, .12, .22, .88, (20, 26, 34)); b.rect(.76, .12, 1, .88, (20, 26, 34)); b.rect(0, 0, 1, .11, (12, 14, 17)); b.rect(0, .89, 1, 1, (12, 14, 17))
    for k in range(-2, 3): b.text(.11, .5 + k * .15, str(250 - k * 10), 8, W_); b.text(.88, .5 + k * .15, str(120 - k), 8, W_)
    b.rect(.0, .44, .22, .56, (4, 5, 6)); b.text(.11, .5, "250", 10, G_); b.rect(.76, .44, 1, .56, (4, 5, 6)); b.text(.88, .5, "120", 10, G_); b.text(.5, .055, "STBY   29.92", 7, C_); b.text(.5, .945, "HDG 360", 7.5, W_)
    # a Garmin touch controller: radios on top, then its page of picture buttons
    r = IN["gtc"]; b = Box(C, r); b.rect(0, 0, 1, 1, (9, 13, 17))
    for i, (t, v, s) in enumerate((("COM1", "118.70", "121.90"), ("COM2", "123.27", "118.20"))): x = .27 + i * .46; b.rect(x - .21, .015, x + .21, .15, (22, 34, 44), 3); b.frame(x - .21, .015, x + .21, .15, (70, 120, 140), 1, 3); b.text(x, .04, t, 6.5, GR); b.text(x, .08, v, 9.5, G_); b.text(x, .125, s, 7.5, W_)
    for j, row in enumerate((("Map", "Traffic", "Weather"), ("Direct To", "Flight Plan", "PROC"), ("Charts", "Aircraft", "Lights"), ("Utilities", "Perf", "Setup"))):
        for i, t in enumerate(row): x, y = .18 + i * .32, .245 + j * .175; b.rect(x - .145, y - .075, x + .145, y + .075, (26, 46, 58), 4); b.frame(x - .145, y - .075, x + .145, y + .075, (92, 150, 172), 1, 4); icon(b, x, y - .018, i + j * 3); b.text(x, y + .05, t, 6.5, W_)
    b.rect(0, .87, 1, 1, (16, 24, 30))
    for x, t in ((.16, "Back"), (.5, "Home"), (.84, "MSG")): b.text(x, .935, t, 8, C_)
    # a Honeywell / Gulfstream touch panel
    r = IN["tsc"]; b = Box(C, r); b.rect(0, 0, 1, 1, (12, 13, 15)); b.rect(.01, .02, .2, .98, (22, 24, 27), 3)
    for i, t in enumerate(("Home", "COM", "NAV", "XPDR", "DU", "CCD")): b.text(.105, .1 + i * .155, t, 7.5, G_ if i == 0 else W_)
    for j, row in enumerate((("Direct-To", "Inhibits", "Display"), ("Show Info", "Timers", "Settings"), ("Weather", "Datalink", "Checklist"))):
        for i, t in enumerate(row): x, y = .345 + i * .26, .2 + j * .27; b.rect(x - .115, y - .115, x + .115, y + .115, (50, 47, 42), 3); b.frame(x - .115, y - .115, x + .115, y + .115, (170, 152, 104), 1.2, 3); icon(b, x, y - .02, i + j * 3 + 1); b.text(x, y + .085, t, 6.8, W_)
    for x, t in ((.28, "Scroll"), (.6, "Event"), (.9, "Swap")): b.text(x, .935, t, 7.5, C_)
    # a tablet: the flight bag's page
    r = IN["tab"]; b = Box(C, r); b.rect(0, 0, 1, 1, (14, 30, 54)); b.rect(0, 0, 1, .07, (8, 18, 34)); b.text(.05, .035, "FLIGHT BAG", 7.5, W_, "lm"); b.text(.95, .035, "14:05", 7.5, W_, "rm")
    for j in range(5):
        for i in range(3): x, y = .19 + i * .31, .17 + j * .165; b.rect(x - .1, y - .055, x + .1, y + .055, ((38, 96, 160), (32, 120, 128), (54, 78, 140))[(i + j) % 3], 5); icon(b, x, y, i + j * 3); b.text(x, y + .083, ("Charts", "Weather", "Weight", "Manuals", "Airports", "Notams", "Fuel", "Logbook", "Checklist", "Runways", "Crew", "Notes", "Maps", "Times", "Setup")[j * 3 + i], 6.2, W_)
    # the flight computer's keypad
    r = IN["cdu"]; b = Box(C, r); b.rect(0, 0, 1, 1, (32, 35, 39), 6, ro=120); b.rect(.13, .04, .87, .43, (9, 20, 24), 3, ro=50)
    for y, t, c in ((.09, "ACT FPL  1/2", C_), (.17, "KLGA   KBOS", G_), (.25, "FL430  .85", M_), (.33, "ETA   14:05", W_), (.4, "4,280 LB", W_)): b.text(.5, y, t, 7.5, c)
    for i in range(5): [b.rect(x, .08 + i * .07, x + .06, .115 + i * .07, (80, 86, 93), 1) for x in (.04, .9)]
    grid(b, .05, .46, .95, .56, 5, 1, ("INIT", "RTE", "DEP", "PERF", "EXEC"), 6); grid(b, .05, .575, .95, .97, 6, 6, list("ABC123DEF456GHI789JKL.0-MNOPQRSTUVWXYZ"), 6.5)
def icon(b, x, y, k):
    X, Y = b.p(x, y); C = b.C; k %= 8; c = "#cfe6ee"
    if k == 0: C.ring(X, Y, 6, c, 1.4); C.line([(X - 5, Y + 3), (X, Y - 5), (X + 4, Y + 4)], M_, 1.4)
    elif k == 1: C.poly([(X, Y - 6), (X + 5, Y), (X, Y + 6), (X - 5, Y)], c)
    elif k == 2: [C.disc(X + d, Y + e, 4, c) for d, e in ((-4, 1), (0, -3), (4, 1))]
    elif k == 3: C.line([(X - 6, Y), (X + 4, Y)], M_, 1.8); C.poly([(X + 7, Y), (X + 2, Y - 4), (X + 2, Y + 4)], M_)
    elif k == 4: [C.line([(X - 6, Y + d), (X + 6, Y + d)], c, 1.4) for d in (-4, 0, 4)]
    elif k == 5: C.line([(X - 6, Y + 5), (X + 6, Y - 4)], G_, 1.6); C.line([(X - 6, Y + 5), (X + 6, Y + 5)], c, 1.4)
    elif k == 6: C.frame(X - 5, Y - 6, 10, 12, c, 1.4); C.line([(X - 2, Y - 2), (X + 3, Y - 2)], c, 1)
    else: C.ring(X, Y, 5, c, 1.6); C.line([(X, Y), (X, Y - 4)], c, 1.4)
def grid(b, x0, y0, x1, y1, n, m, l, h):
    for j in range(m):
        for i in range(n):
            dx, dy = (x1 - x0) / n, (y1 - y0) / m; a, c = x0 + i * dx, y0 + j * dy; b.rect(a + dx * .08, c + dy * .1, a + dx * .92, c + dy * .9, (68, 73, 80), 2, ro=90); t = l[(j * n + i) % len(l)] if l else ""; t and b.text(a + dx / 2, c + dy / 2, t, h, W_)

# ---------------------------------------------------------------- panels, in metres
class Plate:
    """A flat panel: x + to the captain's side, y up (or, on the centre stack, s down from the panel)."""
    def __init__(s, C, x, y, k, w, top, down=False): s.C, s.X0, s.Y0, s.k, s.w, s.top, s.down = C, x, y, k, w, top, down
    def p(s, x, y): return s.X0 + (s.w / 2 - x) * s.k, s.Y0 + ((y if s.down else s.top - y)) * s.k
    def rect(s, x, y, w, h, c, r=0, **k): a, b = s.p(x, y); s.C.rect(a - w / 2 * s.k, b - h / 2 * s.k, w * s.k, h * s.k, c, r=r, **k)
    def frame(s, x, y, w, h, c, t=1, r=0): a, b = s.p(x, y); s.C.frame(a - w / 2 * s.k, b - h / 2 * s.k, w * s.k, h * s.k, c, t, r)
    def text(s, x, y, t, h, c=W_, a="mm"): u, v = s.p(x, y); t and s.C.text(u, v, t, max(3.6, h * s.k), c, "SemiBold", a)
    def disc(s, x, y, r, c, **k): a, b = s.p(x, y); s.C.disc(a, b, r * s.k, c, **k)
def shade(c, f): return tuple(int(np.clip(v * f, 0, 255)) for v in rgb(c))
def item(P, q, base):
    t = q["t"]; x, y = q.get("x", 0), q.get("y", 0); up = -1 if P.down else 1; dark = sum(rgb(base)) < 300; ink = W_ if dark else "#202226"
    if t == "sub": P.rect(x, y, q["w"], q["h"], shade(base, .72 if dark else .5), 3, ro=150); P.frame(x, y, q["w"], q["h"], shade(base, 1.6 if dark else .7), .9, 3); [P.disc(x + a * (q["w"] / 2 - .004), y + b * (q["h"] / 2 - .004), .0014, (130, 135, 141)) for a in (-1, 1) for b in (-1, 1) if q["w"] > .05 and q["h"] > .035]
    elif t == "txt": P.text(x, y, q["s"], q["h"])
    elif t == "lcd": P.rect(x, y, q["w"], q["h"], (6, 7, 8), 1, ro=60); P.text(x, y, q["s"], q["h"] * .78, "#ffb648")
    elif t == "knob":
        r = q["r"]; P.disc(x, y, r * 1.35, (14, 15, 17), ro=160)
        for a in np.radians(np.arange(-130, 131, 26)): u, v = P.p(x, y); P.C.line([(u + np.sin(a) * r * 1.6 * P.k, v - np.cos(a) * r * 1.6 * P.k), (u + np.sin(a) * r * 1.95 * P.k, v - np.cos(a) * r * 1.95 * P.k)], (170, 175, 181), .7)
        P.disc(x, y, r, (30, 32, 35), ro=100); P.disc(x, y, r * .7, (70, 75, 81), ro=80); u, v = P.p(x, y); P.C.line([(u, v), (u, v - r * P.k * .9)], W_, 1.1); P.text(x, y - up * r * 2.5, q.get("s", ""), .0048)
    elif t == "btns":
        dx, dy = q["w"] / q["n"], q["h"] / q["m"]; l, lit, col = q.get("l") or [], q.get("lit") or [], q.get("col") or []
        for j in range(q["m"]):
            for i in range(q["n"]):
                n = j * q["n"] + i; a, b = x + q["w"] / 2 - (i + .5) * dx, y + up * (q["h"] / 2 - (j + .5) * dy); c = col[n % len(col)] if col and n < len(col) else "#26282c"
                if q.get("round"): P.disc(a, b, min(dx, dy) * .42, (24, 26, 29), ro=100); P.disc(a, b, min(dx, dy) * .28, (88, 93, 100), ro=80); continue
                P.rect(a, b, dx * .86, dy * .84, c, 1.6, ro=90); P.frame(a, b, dx * .86, dy * .84, (104, 110, 117), .7, 1.6)
                s = l[n] if n < len(l) else ""; h = min(.0055, dy * .42, dx * .68 / max(1.5, len(s)))
                P.text(a, b, s, h, "#111214" if sum(rgb(c)) > 480 else W_)
                if n in lit: P.rect(a, b - up * dy * .3, dx * .5, dy * .1, G_)
    elif t == "sws":
        for i in range(q["n"]):
            a = x + q["w"] / 2 - (i + .5) * q["w"] / q["n"]; r = .0042; P.disc(a, y, r * 1.5, (20, 21, 23)); P.disc(a, y, r, (150, 155, 161), ro=70, me=200); u, v = P.p(a, y); P.C.line([(u, v), (u, v - .0095 * P.k)], R_ if i == q.get("red") else (226, 229, 232), 2.4); P.disc(a, y + up * .0095, .0022, R_ if i == q.get("red") else (240, 242, 244)); l = q.get("l") or []; P.text(a, y - up * .0115, l[i] if i < len(l) else "", .0042)
    elif t == "guard": P.rect(x, y, q["w"], q["h"], (150, 34, 26), 2, ro=80); P.frame(x, y, q["w"] * .99, q["h"] * .99, (222, 90, 70), 1.2, 2); P.rect(x, y, q["w"] * .45, q["h"] * .5, (90, 18, 14), 1); P.text(x, y - up * (q["h"] / 2 + .005), q["s"], .0045)
    elif t == "vent":
        r = q["r"]; P.disc(x, y, r, shade(base, .5), ro=120); P.disc(x, y, r * .86, (12, 13, 14)); u, v = P.p(x, y); K = P.k * r
        for d in (-.5, -.17, .17, .5): L = .8 * np.sqrt(1 - d * d) * K; P.C.line([(u - L, v + d * K), (u + L, v + d * K)], (74, 79, 85), 1.8)
    elif t == "kb":
        n, m = 7, 6; l = list("ABCDEFGHIJKLMNOPQRSTUVWXYZ") + ["SP", "/"] + list("123456789.0-") + ["CLR", "ENT"]; dx, dy = q["w"] / n, q["h"] / m
        for j in range(m):
            for i in range(n): a, b = x + q["w"] / 2 - (i + .5) * dx, y + up * (q["h"] / 2 - (j + .5) * dy); P.rect(a, b, dx * .82, dy * .8, (74, 79, 86), 1.4, ro=90); P.text(a, b, l[(j * n + i) % len(l)], .0055 if len(l[(j * n + i) % len(l)]) < 2 else .0038)
    elif t == "slot":
        P.rect(x, y, q["w"] + .012, q["h"] + .012, (20, 21, 24), 3, ro=150); P.rect(x, y, q["w"] * .55, q["h"], (4, 4, 5), 2, ro=220); m = q["marks"]; n = len(m)
        for i, s in enumerate(m): b = y - up * (-1) ** 0 * 0 + (-q["h"] / 2 + (i + .5) * q["h"] / n) * (1 if P.down else -1); P.text(x - .0125, b, s, .0052, ink, "lm")
    elif t == "park": item(P, dict(t="sub", x=x, y=y, w=q["w"], h=q["h"]), base); P.disc(x, y - .005, .0075, (14, 15, 17), ro=170); P.text(x, y + .0125, "PARK BRAKE", .0052)
    elif t == "handle": P.disc(x, y, .012, (20, 21, 23))

def bezel(P, x, y, w, h, keys):
    P.rect(x, y, w + .024, h + .024, (15, 16, 18), 5, ro=80); P.frame(x, y, w + .024, h + .024, (78, 84, 91), 1.1, 5)
    up = -1 if P.down else 1
    if keys == "bottom": P.rect(x, y - up * (h / 2 + .014), w + .024, .02, (15, 16, 18), 3, ro=80); [P.rect(x + w * (.44 - i * .08), y - up * (h / 2 + .013), w * .055, .008, (66, 71, 78), 1) for i in range(12)]
    if keys == "sides":
        for s in (-1, 1): P.rect(x + s * (w / 2 + .012), y, .02, h + .02, (15, 16, 18), 3, ro=80); [P.rect(x + s * (w / 2 + .0125), y + h * (.4 - i * .135), .009, .011, (66, 71, 78), 1) for i in range(7)]

def panel(C, r, I):
    k = r["w"] / I["w"]; P = Plate(C, r["x"], r["y"], k, I["w"], I["y0"] + I["h"]); base = rgb(I["base"]); C.rect(r["x"], r["y"], r["w"], r["h"], base, ro=165)
    for q in I["items"]:
        if q["t"] == "band": P.rect(0, q["y"], I["w"], q["h"], q["colour"], ro=110); P.rect(0, q["y"] + q["h"] / 2, I["w"], .002, shade(q["colour"], .55)); P.rect(0, q["y"] - q["h"] / 2, I["w"], .002, shade(q["colour"], .55))
    for q in I["screens"]:
        if q[0] in ("pfd", "mfd", "eng"): bezel(P, *q[1:], I["keys"])
        elif q[0] == "tab": P.rect(q[1], q[2], q[3] + .012, q[4] + .012, (12, 13, 15), 7, ro=70)
        elif q[0] == "gtc": P.rect(q[1], q[2] - .006, q[3] + .016, q[4] + .034, (18, 19, 21), 5, ro=90); [P.disc(q[1] + d * q[3], q[2] - q[4] / 2 - .011, .006, (70, 75, 81)) for d in (-.3, 0, .3)]
        else: P.rect(q[1], q[2], q[3] + .012, q[4] + .012, (18, 19, 21), 4, ro=90); P.frame(q[1], q[2], q[3] + .012, q[4] + .012, (84, 90, 97), .9, 4)
    # the landing gear: three green lights over the lever's slot
    x, y = I["gear"]; P.rect(x, y + .004, .036, .085, (16, 17, 19), 3, ro=110); P.frame(x, y + .004, .036, .085, (96, 102, 109), .9, 3); P.rect(x, y - .005, .006, .045, (3, 3, 4)); P.text(x, y + .027, "GEAR", .0052)
    for d, e in ((0, .041), (-.009, .034), (.009, .034)): P.disc(x + d, y + e, .003, "#2fd467")
    for q in I["items"]:
        if q["t"] != "band": item(P, q, base)
    for s in (-1, 1):   # a line of fasteners
        for a in np.linspace(.08, I["wt"] - .04, 5): P.disc(s * a, I["y0"] + .012, .0022, shade(base, 1.7)); P.disc(s * a, I["y0"] + .012, .001, shade(base, .5))
    C.shade(r["x"], r["y"], r["w"], r["h"], lambda H, W: np.interp(np.arange(H), [0, H * .1, H * .3, H], [.72, 1.05, 1.32, 1.3])[:, None] * np.ones((1, W)))

def stack(C, r, I):
    """Drawn upright, then laid on its side in the picture."""
    S = I["stack"]; W, L = r["h"], r["w"]; D = Canvas(W, L, I["base"], 165); kx, ky = W / S["w"], L / S["len"]; k = min(kx, ky)
    # (Drawn at one scale both ways, then stretched to fill its place.)
    U = Canvas(int(S["w"] * k + .5), int(S["len"] * k + .5), I["base"], 165); P = Plate(U, 0, 0, k, S["w"], 0, True); base = rgb(I["base"])
    for q in S["screens"]: P.rect(q[1], q[2], q[3] + .02, q[4] + .02, (14, 15, 17), 4, ro=80)
    for q in S["items"]: q["t"] != "slot" and item(P, q, base)
    for q in S["items"]: q["t"] == "slot" and item(P, q, base)
    w = S["wa"] * 2
    for a in S["aft"]:
        y, t = a["y"], a["t"]
        if t == "eng2":
            item(P, dict(t="sub", x=0, y=y, w=w * .92, h=.095), base); P.text(0, y - .038, "ENGINE START / STOP", .0055)
            for x, s in ((.062, "1"), (-.062, "2")): item(P, dict(t="knob", x=x, y=y - .004, r=.014, s=f"ENG {s}"), base)
            item(P, dict(t="sws", x=0, y=y + .002, w=.05, n=2, l=["IGN 1", "IGN 2"]), base)
        elif t == "engs3":
            item(P, dict(t="sub", x=0, y=y, w=.07, h=.05), base); P.text(0, y - .019, "ENGINES", .005); item(P, dict(t="knob", x=0, y=y + .001, r=.009), base)
        elif t == "trim":
            item(P, dict(t="sub", x=0, y=y, w=a.get("w", w * .9), h=.062), base); P.text(0, y - .024, "TRIM", .0055)
            for d, s in ((.06, "RUD"), (-.06, "AIL")): item(P, dict(t="knob", x=d, y=y - .003, r=.009, s=s), base)
            item(P, dict(t="guard", x=0, y=y, w=.02, h=.026, s="STAB"), base)
        elif t == "dim":
            for i, s in enumerate(("PFD 1", "UPPER", "TSC", "LOWER", "PFD 2")): item(P, dict(t="knob", x=.076 - i * .038, y=y, r=.0065, s=s), base)
        elif t == "radio": item(P, dict(t="sub", x=0, y=y, w=a["w"] * .9, h=.05), base); item(P, dict(t="lcd", x=a["w"] * .22, y=y - .01, w=a["w"] * .36, h=.014, s="118.70"), base); item(P, dict(t="lcd", x=-a["w"] * .22, y=y - .01, w=a["w"] * .36, h=.014, s="121.90"), base); item(P, dict(t="btns", x=0, y=y + .012, w=a["w"] * .8, h=.016, n=6, m=1, l=["COM1", "COM2", "NAV1", "NAV2", "ADF", "HF"], lit=[0]), base)
        elif t == "ccd2":
            item(P, dict(t="sub", x=0, y=y, w=w * .9, h=.07), base); item(P, dict(t="knob", x=.05, y=y, r=.01, s="RUDDER"), base); item(P, dict(t="knob", x=-.05, y=y, r=.01, s="AILERON"), base); item(P, dict(t="guard", x=0, y=y, w=.026, h=.026, s="PARK BRK"), base)
    C.pens()
    for a, b in ((U.col, C.col), (U.ro, C.ro), (U.me, C.me)):
        q = a.resize((W * SS, L * SS), Image.LANCZOS).transpose(Image.TRANSPOSE); b.paste(q, (int(r["x"] * SS), int(r["y"] * SS)))
    C.pens()
    C.shade(r["x"], r["y"], r["w"], r["h"], lambda H, W2: np.full((H, W2), 1.32))

def console(C, r, I):
    q = I["console"]; k = r["w"] / .3; P = Plate(C, r["x"], r["y"], k, .3, 0, True); base = rgb(q["colour"]); C.rect(r["x"], r["y"], r["w"], r["h"], base, ro=140); L = r["h"] / k
    at = lambda x, s: (.15 - x, s)   # x from the pilot's edge outward
    dark = shade("#33363b", 1)
    def cup(x, s): u, v = at(x, s); P.disc(u, v, .036, shade(base, .7), ro=120); P.disc(u, v, .031, (16, 17, 19)); P.disc(u, v, .02, (30, 32, 35))
    if q["items"] == "breakers":   # the PC-12's rows of circuit breakers beside each pilot
        P.rect(0, .19, .3, .3, (30, 32, 35), ro=150)
        for j in range(8):
            y = .06 + j * .036; P.rect(0, y + .013, .28, .003, ("#2f9fb8", "#2f9fb8", "#3aa35a")[j % 3])
            for i in range(14): P.disc(.13 - i * .02, y, .0055, (16, 17, 18), ro=110); P.disc(.13 - i * .02, y, .0026, (210, 214, 218))
    elif q["items"] == "stick":
        cup(.05, .13); u, v = at(.06, .27); P.rect(u, v, .09, .1, dark, 4, ro=130); item(P, dict(t="knob", x=u + .02, y=v - .02, r=.008, s="LIGHT"), dark); item(P, dict(t="knob", x=u - .02, y=v - .02, r=.008, s="FLOOD"), dark); item(P, dict(t="btns", x=u, y=v + .028, w=.07, h=.018, n=4, m=1, l=["MASK", "BOOM", "PTT", "TEST"]), dark)
    elif q["items"] == "ccd":
        u, v = at(.05, .16); P.rect(u, v, .08, .12, dark, 4, ro=130); item(P, dict(t="btns", x=u, y=v, w=.07, h=.09, n=2, m=4, l=["1/6", "2/3", "MAP", "PFD", "SEL", "ENT", "L", "R"]), dark)
    else:   # oxygen mask box, lights, audio jacks
        u, v = at(.05, .15); P.rect(u, v, .085, .16, dark, 4, ro=130); item(P, dict(t="btns", x=u, y=v - .055, w=.07, h=.03, n=3, m=2, l=["MASK", "BOOM", "HAND", "SPKR", "ICS", "PA"], lit=[1]), dark); item(P, dict(t="knob", x=u + .018, y=v + .005, r=.008, s="PANEL"), dark); item(P, dict(t="knob", x=u - .02, y=v + .005, r=.008, s="FLOOD"), dark); item(P, dict(t="guard", x=u, y=v + .052, w=.045, h=.026, s="OXYGEN"), dark)
    u, v = at(.05, .33) if q["items"] != "breakers" else at(.05, .0)
    if q["items"] in ("ox",): cup(.05, .3)
    C.shade(r["x"], r["y"], r["w"], r["h"], lambda H, W: np.full((H, W), 1.25))

def overhead(C, r, O):
    if not O: return
    base = rgb(O["base"]); C.rect(r["x"], r["y"], r["w"], r["h"], base, ro=150); w, h = O["w"], O["h"]
    k = min(r["w"] / w, r["h"] / h); U = Canvas(int(w * k + .5), int(h * k + .5), O["base"], 150); P = Plate(U, 0, 0, k, w, h / 2); ink = "#1d1f22" if sum(base) > 380 else W_; line = lambda a, b, t=1.2: U.line([P.p(-a[0], a[1]), P.p(-b[0], b[1])], ink, t)
    # (Here x runs to the right as you look up at it, facing forward.)
    def tx(x, y, t, s=.0062, c=ink): P.text(-x, y, t, s, c)
    def sw(x, y, l="", red=False): P.disc(-x, y, .007, (40, 42, 46)); P.disc(-x, y, .0045, (160, 165, 170), ro=70, me=200); tx(x, y + .0135, l, .0058)
    P.frame(0, 0, w * .97, h * .96, ink, 1.2, 6)
    if O.get("kind") == "pc12":
        tx(-.115, .1, "SYSTEM TEST"); tx(.0, .1, "ELECTRICAL POWER MANAGEMENT"); [P.rect(.135 - i * .035, .07, .02, .02, (22, 23, 25), 2) for i in (0, 1)]; tx(-.135, .086, "FIRE", .005); tx(-.1, .086, "LAMP", .005)
        line((-.08, .11), (-.08, -.055)); line((-.16, .035), (-.08, .035)); line((-.16, -.055), (.16, -.055)); line((.085, -.055), (.085, -.11)); line((-.08, -.055), (-.08, -.11))
        for a, b in (((-.02, .06), (-.02, .02)), ((.035, .06), (.065, .06)), ((.065, .06), (.065, -.015)), ((-.05, .02), (.065, .02)), ((-.05, .02), (-.05, -.015)), ((-.05, -.015), (.065, -.015))): line(a, b, 1.6)
        for x, y, l in ((-.02, .06, "STBY BUS"), (.035, .06, "CABIN BUS"), (-.05, .02, "GEN 1"), (-.02, .02, "BUS TIE"), (.065, .02, "GEN 2"), (-.05, -.015, "BAT 1"), (-.02, -.015, "EXT PWR"), (.065, -.015, "BAT 2")): sw(x, y, l)
        P.rect(-.125, .06, .05, .055, (190, 44, 34), 3, ro=100); tx(.125, .1, "MASTER POWER"); tx(.125, .038, "EMERGENCY OFF", .0045, W_); sw(.125, .06)
        tx(-.12, .022, "FUEL PUMPS"); sw(-.135, 0, "LH"); sw(-.105, 0, "RH"); tx(-.12, -.065, "ENGINE"); P.rect(.14, -.088, .02, .03, (226, 228, 230), 2); P.rect(.105, -.085, .026, .02, (22, 23, 25), 2); tx(-.14, -.108, "RUN", .005); tx(-.105, -.102, "STARTER", .005)
        tx(0, -.065, "EXTERNAL LIGHTS"); [sw(x, -.085, l) for x, l in ((-.06, "WING"), (-.044, "NAV"), (-.028, "BCN"), (-.012, "STRB"), (.03, "TAXI"), (.046, "LDG"), (.062, "PULSE"))]; tx(.122, -.065, "PASSENGERS"); sw(.105, -.085, "NO SMOKE"); sw(.133, -.085, "BELTS")
    elif O.get("kind") == "pc24":
        tx(-.1, .118, "ELECTRICAL"); tx(.1, .118, "SYSTEMS"); tx(0, .112, "BUS TIE", .0055); P.rect(0, .097, .022, .016, (236, 238, 240), 2)
        for i, l in enumerate(("GEN 1", "BAT 1", "BAT 2", "GEN 2")): tx(-.045 + i * .03, .085, l, .005)
        for s, l in ((-1, "LEFT"), (1, "RIGHT")): P.rect(-s * .105, .055, .026, .022, (24, 26, 28), 2); tx(s * .105, .055, "START", .005, W_); tx(s * .105, .074, l); P.disc(-s * .1, -.01, .033, (34, 36, 39)); [tx(s * .1 + dx, -.01 + dy, t, .0052) for dx, dy, t in ((-.03, .034, "STOP"), (.03, .034, "RUN"))]
        P.rect(0, .0, .03, .02, (26, 28, 31), 2); P.rect(0, .004, .024, .007, "#f0a020"); P.rect(0, -.005, .024, .006, G_); line((-.12, .035), (-.045, .035)); line((.12, .035), (.045, .035)); tx(0, -.03, "ENGINES"); tx(0, -.062, "EXTERNAL LIGHTS")
        for i, l in enumerate(("NAV", "STROBE", "TAIL", "LANDING", "TAXI", "BELTS")): tx(-.115 + i * .046, -.118, l, .0052)
    else:
        G = O["groups"]; cw, ch = w * .95 / 3, h * .93 / 3; q = O.get("touch")
        for n, g in enumerate(G):
            cx, cy = -w * .475 + (n % 3 + .5) * cw, h * .465 - (n // 3 + .5) * ch
            if q and n // 3 == 1:   # the G700's three touch screens across the middle
                P.rect(-cx, cy, cw * .92, ch * .9, (8, 9, 11), 4, ro=50); tx(cx, cy + ch * .36, g, .007, C_)
                for j in range(2):
                    for i in range(3): P.rect(-(cx + (i - 1) * cw * .28), cy + (.08 - j * .3) * ch, cw * .24, ch * .25, (24, 52, 66), 3); P.frame(-(cx + (i - 1) * cw * .28), cy + (.08 - j * .3) * ch, cw * .24, ch * .25, (90, 150, 172), 1, 3); tx(cx + (i - 1) * cw * .28, cy + (.08 - j * .3) * ch, ("L", "AUTO", "R", "OPEN", "ON", "SHUT")[j * 3 + i], .0062, W_)
                continue
            P.rect(-cx, cy, cw * .95, ch * .93, shade(base, .78), 3, ro=150); P.frame(-cx, cy, cw * .95, ch * .93, (190, 194, 199) if O.get("amber") else (112, 118, 125), .9, 3); tx(cx, cy + ch * .37, g, .0068)
            if g == "FIRE": [(P.rect(-(cx + d * cw * .27), cy - ch * .06, cw * .2, ch * .45, (170, 34, 26), 3, ro=80), tx(cx + d * cw * .27, cy - ch * .06, t, .0062, W_)) for d, t in ((-1, "ENG 1"), (0, "APU"), (1, "ENG 2"))]; continue
            for j in range(2):
                for i in range(4):
                    x, y = cx + (i - 1.5) * cw * .225, cy + (.08 - j * .34) * ch; P.rect(-x, y, cw * .185, ch * .25, (22, 24, 27), 2, ro=90); P.frame(-x, y, cw * .185, ch * .25, (120, 126, 133), .7, 2); m = (n * 5 + i * 3 + j) % 7
                    P.rect(-x, y + ch * .055, cw * .14, ch * .07, ("#e8a21c" if O.get("amber") else "#d8dce0") if m == 0 else G_ if m in (2, 5) else (60, 65, 71)); tx(x, y - ch * .055, ("PUMP", "XFEED", "AUTO", "ISOL", "MAIN", "STBY", "TEST", "OFF")[(i + j * 4 + n) % 8], .0048, W_)
    for a, b in ((U.col, C.col), (U.ro, C.ro), (U.me, C.me)): b.paste(a.resize((r["w"] * SS, r["h"] * SS), Image.LANCZOS), (int(r["x"] * SS), int(r["y"] * SS)))
    C.pens(); C.shade(r["x"], r["y"], r["w"], r["h"], lambda H, W: np.full((H, W), 1.25))

def paint_cockpit(Box, terrain, C, IN, I, rng):
    n = I["eng"]; tall = I["tall"]; cut = lambda q: {**q, "w": tall} if tall else q
    T = lambda rng, h, w: terrain(rng, h, w, 60); r = cut(IN["pfd"]); s = I["inset"]
    if s == "left": moving_map(T, Box, C, sub(r, 0, 0, .36, .6), rng, "NAV"); q = sub(r, 0, .6, .36, 1); b = Box(C, q); b.rect(0, 0, 1, 1, (12, 15, 19)); rows(b, .06, .94, .16, .17, [("FPL", "KLGA-KBOS", W_), ("DIS", "146 NM", M_), ("ETE", "0:42", M_), ("XPDR", "1200", G_), ("UTC", "14:05", W_)]); pfd(Box, C, sub(r, .36, 0, 1, 1)); Box(C, sub(r, .36, 0, 1, 1)).line([(0, 0), (0, 1)], (80, 88, 98), 1.4)
    elif s == "right": pfd(Box, C, sub(r, 0, 0, .6, 1)); moving_map(T, Box, C, sub(r, .6, 0, 1, 1), rng, "NAV")
    elif s == "engines": pfd(Box, C, sub(r, 0, 0, .72, 1)); engines(Box, C, sub(r, .72, 0, 1, 1), n)
    else: pfd(Box, C, r, bool(tall))
    r = cut(IN["mfd"])
    if tall: moving_map(T, Box, C, r, rng)
    elif s == "engines": moving_map(T, Box, C, sub(r, .36, 0, 1, 1), rng); b = Box(C, sub(r, 0, 0, .36, 1)); b.rect(0, 0, 1, 1, (16, 19, 23)); b.text(.5, .05, "FLIGHT PLAN", 8, C_); rows(b, .06, .94, .15, .085, [("KLGA", "14:05", G_), ("BRIDG", "FL180", M_), ("LAKES", "FL430", W_), ("PROVI", "FL430", W_), ("BOSOX", "11,000", W_), ("ROKME", "3,000", W_), ("KBOS", "14:47", G_)]); b.rect(.06, .8, .46, .92, (54, 60, 67), 2); b.text(.26, .86, "INSERT", 7, W_); b.rect(.54, .8, .94, .92, (40, 96, 60), 2); b.text(.74, .86, "ACTIVATE", 7, W_)
    else: engines(Box, C, sub(r, 0, 0, .26, 1), n); moving_map(T, Box, C, sub(r, .26, 0, 1, 1), rng)
    r = cut(IN["eng"]); chart(T, Box, C, r, rng) if I["low"] == "chart" else systems(Box, C, r, n)
    small_screens(Box, C, IN, T, rng); panel(C, IN["panel"], I); stack(C, IN["stack"], I); console(C, IN["console"], I); overhead(C, IN["overhead"], I["overhead"])
