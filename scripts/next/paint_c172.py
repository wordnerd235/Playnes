"""Paints the sample Cessna 172 (NOT in the game): one picture for the whole playne, outside and in.

    NEXT=1 OUT_DIR=/tmp/c node scripts/build-models.mjs c172      (the shapes, shadows baked in)
    python3 scripts/next/paint_c172.py /tmp/c/c172.glb out.glb [size, default 2048] [noglass]

Every node keeps its name, place and hinge. All the solid parts of a node share one material, so
the playne draws in about as many pieces as it has moving parts."""
import io, json, struct, sys, os
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter
sys.path.insert(0, os.path.dirname(__file__))
from glb import Glb

src, out = sys.argv[1], sys.argv[2]
SIZE = int(sys.argv[3]) if len(sys.argv) > 3 and sys.argv[3].isdigit() else 2048
b = open(src, "rb").read(); n_ = struct.unpack("<I", b[12:16])[0]; J = json.loads(b[20:20 + n_]); BIN = b[28 + n_:]
def acc(i):
    a = J["accessors"][i]; v = J["bufferViews"][a["bufferView"]]
    dt = {5126: "<f4", 5121: "u1", 5123: "<u2", 5125: "<u4"}[a["componentType"]]; k = {"SCALAR": 1, "VEC3": 3, "VEC4": 4, "VEC2": 2}[a["type"]]
    x = np.frombuffer(BIN, dt, a["count"] * k, v.get("byteOffset", 0) + a.get("byteOffset", 0)).reshape(-1, k).astype(float)
    return x / 255 if a.get("normalized") else x

# ------------------------------------------------------------------ the picture, in 2048ths
SS = 2; N = 2048
col = Image.new("RGB", (N * SS, N * SS), (244, 245, 246)); rough = Image.new("L", col.size, 70); metal = Image.new("L", col.size, 0); glow = Image.new("RGB", col.size, 0)
dc, dr, dm, dg = (ImageDraw.Draw(i) for i in (col, rough, metal, glow))
FD = "/usr/share/fonts/opentype/inter/"
def font(px, w="Bold"): return ImageFont.truetype(f"{FD}Inter-{w}.otf", max(4, int(round(px * SS))))

class Sheet:
    """A flat drawing in metres placed on the picture: to(a, b) gives pixels."""
    def __init__(s, x, y, k, a0, b0, flip=False, w=0, h=0): s.x, s.y, s.k, s.a0, s.b0, s.f, s.w, s.h = x, y, k, a0, b0, flip, w, h
    def to(s, a, b_): return ((s.x + (a - s.a0) * s.k * (-1 if s.f else 1)), s.y + (s.b0 - b_) * s.k)
    def P(s, pts): return [tuple(c * SS for c in s.to(*p)) for p in pts]
    def poly(s, pts, c, ro=None, me=None):
        dc.polygon(s.P(pts), fill=c)
        if ro is not None: dr.polygon(s.P(pts), fill=ro)
        if me is not None: dm.polygon(s.P(pts), fill=me)
    def line(s, pts, c, w): dc.line(s.P(pts), fill=c, width=max(1, int(round(w * s.k * SS))), joint="curve")
    def seam(s, pts, w=.0045, c=(168, 173, 178)):
        s.line([(a, b_ - .0035) for a, b_ in pts], (253, 253, 254), w * .8); s.line(pts, c, w)
        dr.line(s.P(pts), fill=140, width=max(1, int(w * s.k * SS)))
    def rivets(s, pts, step=.03, off=(0, 0), r=.0022, c=(205, 209, 213)):
        for (a, b_), (a2, b2) in zip(pts, pts[1:]):
            L = np.hypot(a2 - a, b2 - b_)
            for t in np.arange(step / 2, L, step) / L:
                x, y = s.to(a + (a2 - a) * t + off[0], b_ + (b2 - b_) * t + off[1]); q = r * s.k
                dc.ellipse([(x - q) * SS, (y - q) * SS, (x + q) * SS, (y + q) * SS], fill=c); dc.ellipse([(x - q) * SS, (y - q * 1.2) * SS, (x + q * .4) * SS, (y + q * .1) * SS], fill=(250, 251, 252))
    def ring(s, a, b_, r, c, w=.004): x, y = s.to(a, b_); q = r * s.k; dc.ellipse([(x - q) * SS, (y - q) * SS, (x + q) * SS, (y + q) * SS], outline=c, width=max(1, int(w * s.k * SS)))
    def disc(s, a, b_, r, c, ro=None, me=None):
        x, y = s.to(a, b_); q = r * s.k; bx = [(x - q) * SS, (y - q) * SS, (x + q) * SS, (y + q) * SS]; dc.ellipse(bx, fill=c)
        if ro is not None: dr.ellipse(bx, fill=ro)
        if me is not None: dm.ellipse(bx, fill=me)
    def text(s, a, b_, t, h, c, w="Bold", anchor="mm", gl=None):
        x, y = s.to(a, b_); f = font(h * s.k / .727, w); dc.text((x * SS, y * SS), t, fill=c, font=f, anchor=anchor)
        if gl: dg.text((x * SS, y * SS), t, fill=gl, font=f, anchor=anchor)

RED, BLUE, INK = (190, 20, 34), (22, 50, 130), (34, 38, 43)
# --- the two sides, as you see them standing beside the playne: 240 px to a metre
KS = 240
SIDE = {1: Sheet(20, 5, KS, 2.52, 2.64, True), -1: Sheet(20, 517, KS, -5.75, 2.64, False)}
def bez(p, n=60):
    p = np.array(p, float); t = np.linspace(0, 1, n)[:, None]
    return (1 - t) ** 3 * p[0] + 3 * (1 - t) ** 2 * t * p[1] + 3 * (1 - t) * t ** 2 * p[2] + t ** 3 * p[3]
def band(lo, hi): return [tuple(p) for p in lo] + [tuple(p) for p in hi[::-1]]
for sd, S in SIDE.items():
    # skin joints and rivets
    rows = [([(1.4, .5), (1.4, 1.5)], 1), ([(2.48, 1.165), (1.4, 1.165)], 0), ([(-.83, .5), (-.83, 1.95)], 1), ([(-1.55, .5), (-1.55, 1.8)], 1), ([(-2.3, .6), (-2.3, 1.7)], 1), ([(-3.1, .7), (-3.1, 1.6)], 1), ([(-3.85, .8), (-3.85, 1.55)], 1), ([(-4.6, .8), (-4.6, 1.5)], 1)]
    for pts, v in rows:
        S.seam(pts)
        for o in (-.014, .014): S.rivets(pts, off=(o, 0) if v else (0, o))
    for y0, y1, z0, z1 in [(1.02, 1.12, -.83, -4.6), (.72, .93, -.83, -4.6)]:
        S.seam([(z0, y0), (z1, y1)], .003); S.rivets([(z0, y0), (z1, y1)], off=(0, .012))
    S.rivets([(1.38, .80), (-.82, .80)], off=(0, -.06)); S.rivets([(1.38, .72), (-.82, .72)], off=(0, -.05))
    # the doors: rounded outline; baggage door behind on the left
    door = [(1.272, 1.5), (1.272, .82), (1.25, .772), (1.21, .757), (.13, .757), (.085, .772), (.066, .82), (.066, 1.89)]
    S.seam(door, .008, (120, 125, 131)); S.rivets([(1.24, 1.25), (1.24, .84)], .04); S.rivets([(.1, 1.25), (.1, .84)], .04); S.rivets([(1.2, .79), (.14, .79)], .04)
    if sd > 0:
        bag = [(-.88, 1.24), (-1.36, 1.22), (-1.38, 1.2), (-1.38, .87), (-1.35, .84), (-.9, .84), (-.88, .86), (-.88, 1.24)]
        S.seam(bag, .006, (130, 135, 140)); S.disc(-1.34, 1.05, .016, (120, 124, 128), 90, 220)
    # cowling: latches, louvres low down, exhaust stain
    for z in (2.2, 1.9, 1.6): S.disc(z, 1.142, .011, (150, 154, 158), 80, 230)
    for i in range(4): S.line([(1.62 - i * .035, .80), (1.60 - i * .035, .70)], (120, 124, 128), .01)
    # the painted stripes: they start fine at the nose, sweep down past the door and up to the tail
    top = bez([(2.42, 1.225), (1.3, 1.16), (.2, .97), (-2.6, 1.13)]); top = np.r_[top, bez([(-2.6, 1.13), (-3.6, 1.187), (-4.4, 1.25), (-5.3, 1.335)])[1:]]
    w_ = np.interp(top[:, 0], [-5.3, -4.0, -1, .9, 2.42], [.0, .045, .1, .115, .012]); low = np.c_[top[:, 0], top[:, 1] - w_]
    S.poly(band(low, top), RED, 58)
    gap = np.interp(top[:, 0], [-5.3, -4, 0, 2.42], [.006, .014, .022, .012]); w2 = np.interp(top[:, 0], [-5.3, -4.2, -1, 1.2, 2.42], [0, .016, .04, .034, .004])
    a = np.c_[top[:, 0], low[:, 1] - gap]; S.poly(band(np.c_[top[:, 0], a[:, 1] - w2], a), BLUE, 58)
    # over the paint, the door gap still shows
    S.line([(1.272, 1.3), (1.272, .82)], (92, 60, 66), .006); S.line([(.066, 1.3), (.066, .82)], (92, 60, 66), .006); S.line([(1.4, 1.3), (1.4, .8)], (120, 70, 78), .0035)
    # fin and rudder: joints, then two swept bands
    fz = lambda y, f: (-3.85 - (y - 1.4) / 1.18 * 1.15) - f * np.interp(y, [1.4, 2.58], [1.4, .8])
    for y in (1.62, 1.86, 2.08, 2.42): S.seam([(fz(y, .02), y), (fz(y, .97), y)], .003); S.rivets([(fz(y, .02), y), (fz(y, .97), y)], off=(0, .012))
    for f in (.12, .3, .52): S.seam([(fz(1.45, f), 1.45), (fz(2.56, f), 2.56)], .003); S.rivets([(fz(1.45, f), 1.45), (fz(2.56, f), 2.56)], off=(.012, 0))
    q = lambda y0, y1, c, sl=.13: S.poly([(fz(y0, -.05), y0), (fz(y0 + sl, 1.06), y0 + sl), (fz(y1 + sl, 1.06), y1 + sl), (fz(y1, -.05), y1)], c, 58)
    q(2.13, 2.27, RED); q(2.075, 2.105, BLUE)
    S.line([(fz(1.4, .6), 1.4), (fz(2.6, .6), 2.6)], (96, 100, 106), .006)
    # callsign, where the game has it, and small print
    S.text(-2.95, 1.41 if 0 else 1.40, "PLAYNE123", .2, INK)
    S.text(.67, .72 if 0 else .795, "STEP HERE", .016, (120, 40, 40)); S.text(-1.13, 1.27, "BAGGAGE 120 LB MAX" if sd > 0 else "", .016, (90, 94, 98))
    S.text(-3.9, 1.0, "SKYHAWK" if 0 else "", .05, BLUE)
    # static port, cowl drain
    if sd > 0: S.disc(1.56, 1.0, .02, (176, 180, 184), 70, 220); S.disc(1.56, 1.0, .004, (40, 42, 44))
# belly and lower cowling: a little road dirt, darkest behind the exhaust
arr = np.asarray(col).astype(np.float32)
rng = np.random.default_rng(4)
def cloud(h, w, s):
    from scipy.ndimage import zoom
    g = rng.random((h // s + 3, w // s + 3)); return zoom(g, s, order=1)[:h, :w]
yy = (np.arange(512 * SS) / SS)
for sd, S in SIDE.items():
    y0 = 0 if sd > 0 else 512; H = 2.64 + (5 if sd > 0 else 5) / KS - yy / KS
    d = np.clip((.82 - H) / .25, 0, 1)[:, None] * (.35 + .65 * cloud(512 * SS, N * SS, 48))
    arr[y0 * SS:(y0 + 512) * SS] *= (1 - .16 * d[..., None] * np.array([.8, .95, 1.1]))
col.paste(Image.fromarray(arr.clip(0, 255).astype("uint8"))); dc = ImageDraw.Draw(col)

# --- wings (181 px to a metre): top, bottom; left and right share the picture
KW = 181
WT, WB = Sheet(0, 1026, KW, 0, .92), Sheet(0, 1352, KW, 0, .92)
TP = Sheet(0, 1680, KW, 0, -4.3)
le = lambda x: .86 - (0 if x < 2.6 else (x - 2.6) / 2.9 * .51)
for S, topside in ((WT, 1), (WB, 0)):
    te = -.77
    for f in (.1, .34, .7):
        pts = [(x, le(x) - f * (le(x) - te)) for x in (0, 2.6, 5.5)]; S.seam(pts, .004); S.rivets(pts, .035, (0, .014)); S.rivets(pts, .035, (0, -.014))
    for x in np.arange(.45, 5.5, .42): S.rivets([(x, le(x)), (x, te)], .035, r=.002); 
    for x in (.6, 1.4, 2.6, 4.0): S.seam([(x, le(x)), (x, te)], .004)
    # flaps and ailerons: stiffening ridges, and the gap in front of them
    for x in np.arange(.66, 5.0, .062):
        if 2.58 < x < 2.72: continue
        S.line([(x, -.36), (x, te + .03)], (224, 227, 230), .012); S.line([(x + .012, -.36), (x + .012, te + .03)], (252, 252, 253), .008)
    S.line([(2.65, -.25), (2.65, te)], (110, 114, 119), .02)
    if topside:
        S.disc(1.6, .25, .05, (120, 124, 128), 80, 230); S.text(1.6, .15, "FUEL 100LL", .03, (170, 30, 36))
        S.poly([(5.05, .5), (5.5, .42), (5.5, -.8), (5.05, -.8)], RED, 58); S.poly([(4.95, .52), (5.0, .51), (5.0, -.8), (4.95, -.8)], BLUE, 58)
    else:
        for x in np.arange(.7, 5.2, .84): S.ring(x, .05, .055, (150, 155, 160), .006); S.ring(x, .05, .045, (215, 218, 221), .003)
        S.poly([(5.05, .5), (5.5, .42), (5.5, -.8), (5.05, -.8)], RED, 58)
for f in (.08, .3, .57): S = TP; pts = [(.05, -4.35 - f * 1.25), (1.73, -4.72 - f * .85)]; S.seam(pts, .004); S.rivets(pts, .035, (0, .014))
for x in np.arange(.3, 1.75, .3): TP.rivets([(x, -4.36 - x * .22), (x, -5.62)], .035)
for x in np.arange(.14, 1.7, .062): TP.line([(x, -5.13), (x, -5.6)], (224, 227, 230), .012)

# --- instrument panel (984 px to a metre), as the pilot sees it
KP = 984
P = Sheet(1024, 1026, KP, .52, 1.412, True)
P.poly([(.53, 1.42), (-.53, 1.42), (-.53, .98), (.53, .98)], (52, 55, 60), 175, 0)
nz = rng.normal(0, 4, (418 * SS, 1024 * SS, 1)); pa = np.asarray(col.crop((1024 * SS, 1024 * SS, 2048 * SS, 1442 * SS))).astype(float) + nz
col.paste(Image.fromarray(pa.clip(0, 255).astype("uint8")), (1024 * SS, 1024 * SS)); dc = ImageDraw.Draw(col)
def frame(x, y, w, h, c, r=.006, ro=None):
    (x0, y0), (x1, y1) = P.to(x + w / 2, y + h / 2), P.to(x - w / 2, y - h / 2); bx = [x0 * SS, y0 * SS, x1 * SS, y1 * SS]
    dc.rounded_rectangle(bx, r * KP * SS, fill=c)
    if ro is not None: dr.rounded_rectangle(bx, r * KP * SS, fill=ro)
W_ = (236, 238, 235); G_ = (150, 154, 158)
def plate(x, y, w, h, c=(38, 40, 44), r=.004): frame(x, y, w + .003, h + .003, (22, 23, 26), r + .001); frame(x, y, w, h, c, r, 150)
def label(x, y, t, h=.0046, c=W_, anchor="mm"): P.text(x, y, t, h, c, "SemiBold", anchor)
# As in the maker's photo of today's Skyhawk panel; the numbers are those of c172.mjs (PFD, MFD, STBY).
PFD, MFD, STBY = (.262, 1.302, .213, .157), (-.082, 1.302, .213, .157), (0, 1.146, .034)
P.line([(.515, 1.195), (-.515, 1.195)], (24, 25, 28), .0014); P.line([(.515, 1.0755), (-.515, 1.0755)], (24, 25, 28), .0014)
for x in (.118, -.238): P.line([(x, 1.195), (x, 1.0)], (24, 25, 28), .0014)
for (x, y, w, h) in (PFD, MFD):
    frame(x, y, .294, .2, (26, 27, 30), .004, 130); frame(x, y, w + .006, h + .006, (8, 9, 10), .002, 60); label(x, y + .0895, "GARMIN" if 0 else "PLAYNE 1000", .0052, (190, 194, 198))
    for sd in (1, -1):   # keys down the sides, their names over the knobs
        for k, t in enumerate(("VOL", "NAV" if sd > 0 else "COM", "HDG" if sd > 0 else "CRS", "", "ALT" if sd > 0 else "FMS")): t and label(x + sd * .127, y + (.09, .0585, .0235, 0, -.0625)[k], t, .0036)
        for r in range(3 if sd > 0 else 2):
            for q in (-1, 1): frame(x + sd * .127 + q * .0068, y - (.02 if sd > 0 else .041) - r * .0125 + .001, .0118, .0088, (52, 55, 60), .0015); label(x + sd * .127 + q * .0068, y - (.02 if sd > 0 else .041) - r * .0125 + .001, ((("AP", "FD"), ("HDG", "ALT"), ("NAV", "VNV")) if sd > 0 else (("DIR", "MENU"), ("FPL", "PROC")))[r][(q + 1) // 2 if 0 else (1 - q) // 2], .003)
    for k in range(12): frame(x + .0975 - k * .01773, y - .0905, .0135, .007, (50, 53, 58), .0012); P.line([(x + .0975 - k * .01773, y - .0885), (x + .0975 - k * .01773, y - .0925)], (150, 154, 158), .0008)
# the audio panel between them
frame(.09, 1.302, .037, .2, (26, 27, 30), .004, 130); label(.09, 1.394, "AUDIO", .0036)
for r, (a, b2) in enumerate((("COM1", "MIC1"), ("COM2", "MIC2"), ("COM3", "MIC3"), ("PA", "TEL"), ("MUS", "SPKR"), ("MKR", "HI"), ("DME", "NAV1"), ("ADF", "NAV2"), ("AUX", "MAN"), ("PLAY", "ISOL"))):
    for q, t in ((1, a), (-1, b2)):
        on = t in ("COM1", "MIC1", "NAV1"); y = 1.383 - r * .0125; frame(.09 + q * .0078, y, .0138, .0092, (52, 55, 60), .0015); label(.09 + q * .0078, y - .001, t, .0029); P.line([(.09 + q * .0078 + .003, y + .0033), (.09 + q * .0078 - .003, y + .0033)], (90, 230, 120) if on else (90, 94, 99), .0011)
P.disc(.09, 1.24, .0105, (60, 63, 68)); P.disc(.09, 1.24, .008, (20, 21, 23)); P.disc(.09, 1.216, .0062, (196, 34, 30), 80); label(.09, 1.2055, "DISPLAY BACKUP", .0026)
# the standby instrument
frame(0, 1.146, .086, .086, (30, 32, 35), .012, 140)
for sx in (1, -1):
    for sy in (1, -1): P.disc(sx * .037, 1.146 + sy * .037, .0026, (112, 116, 120), 110, 200)
# left: master, avionics, dimmers, lights, breakers and the key
label(.468, 1.262, "PLAYNE123", .0072); plate(.468, 1.262 - .0245, .066, .019); label(.478, 1.2425, "STBY BATT", .0036); P.disc(.49, 1.2335, .003, (196, 34, 30)); P.disc(.452, 1.2335, .003, (60, 200, 90))
plate(.488, 1.182, .034, .054); plate(.449, 1.182, .034, .054); label(.488, 1.2045, "MASTER", .004); label(.449, 1.2045, "AVIONICS", .0036); label(.488, 1.1585, "ALT  BAT", .0034); label(.449, 1.1585, "BUS 1  2", .0034)
plate(.4705, 1.102, .073, .062); label(.4705, 1.1295, "DIMMING", .0036)
for x, y, t in ((.488, 1.118, "PANEL"), (.453, 1.118, "STBY"), (.488, 1.085, "FLOOD"), (.453, 1.085, "PEDSTL")): P.ring(x, y, .0115, (120, 124, 128), .0008); label(x, y - .0145, t, .0031)
plate(.3825, 1.12, .086, .082); label(.3825, 1.1555, "LIGHTS", .0036)
for y, L in ((1.14, ("BCN", "LAND", "TAXI", "NAV")), (1.104, ("STRB", "PITOT", "PUMP", "CABIN"))):
    for i, t in enumerate(L): P.disc(.414 - i * .021, y, .0058, (112, 116, 120), 90, 200); label(.414 - i * .021, y - .0125, t, .0034)
for sx in (1, -1): plate(sx * .1815 if sx > 0 else -.105, 1.135, .1 if sx > 0 else .09, .098, (44, 46, 50))
label(.1815, 1.165, "NORMAL CATEGORY", .0048); label(.1815, 1.153, "MAX WEIGHT 2550 LB", .0044, G_); label(.1815, 1.142, "SEATS 4", .0044, G_); label(.1815, 1.126, "CHECK FUEL SELECTOR", .0042, G_); label(.1815, 1.115, "CHECK FLAPS  ·  SEAT BELTS", .0042, G_)
P.disc(.473, 1.042, .019, (28, 29, 32)); P.ring(.473, 1.042, .0185, (120, 124, 128), .0008); label(.473, 1.0665, "MAGNETOS", .0036)
for a, t in ((-60, "OFF"), (-25, "R"), (10, "L"), (42, "BOTH"), (72, "START")): P.text(.473 - np.sin(np.radians(a)) * .0165, 1.042 + np.cos(np.radians(a)) * .0165, t, .0024, W_, "SemiBold")
plate(.297, 1.036, .29, .066, (34, 36, 39))
for y, L in ((1.05, "FUEL,BCN,LAND,CABIN,FLAPS,AVN,ADC,NAV 1,ENG,PFD,ADF,TAS,MFD,FAN".split(",")), (1.022, "PITOT,NAV,TAXI,STRB,PANEL,AVN,MFD,XPDR,NAV 2,COM 2,AUDIO,WARN,DME,A/P".split(","))):
    for i, t in enumerate(L): P.ring(.43 - i * .0205, y, .0072, (96, 100, 104), .0007); label(.43 - i * .0205, y + .0117, t, .0032)
# middle and right: throttle, mixture, flaps, heat; the emergency beacon, a clock, the glovebox door
label(.024, 1.083 - .0035, "THROTTLE", .0042); label(-.046, 1.083 - .0035, "MIXTURE", .0042, (240, 120, 116)); label(.104, 1.0705, "ALT STATIC", .0034); label(.063, 1.024, "PUSH OPEN", .003, G_); label(-.046, 1.021, "PULL LEAN", .003, G_); frame(.09, 1.013, .046, .007, (12, 13, 14), .002)
plate(-.168, 1.05, .05, .072); label(-.168, 1.0805, "FLAPS", .0044); frame(-.168, 1.0455, .007, .05, (8, 9, 10), .002)
for k, (t, c) in enumerate((("UP", (70, 73, 78)), ("10°", (60, 130, 210)), ("20°", (235, 236, 236)), ("FULL", (235, 236, 236)))): label(-.1845, 1.0665 - k * .0145, t, .0036, W_ if k == 0 else c)
for y, t in ((1.082, "CABIN HT"), (1.04, "CABIN AIR")): P.ring(-.262, y, .0165, (120, 124, 128), .0008); label(-.262, y - .0205, t, .0034)
plate(-.334, 1.352, .036, .056); label(-.334, 1.375, "ELT", .0044); P.disc(-.344, 1.352, .0026, (230, 60, 40)); label(-.334, 1.331, "ARM", .0034)
plate(-.386, 1.352, .034, .034); frame(-.386, 1.354, .02, .012, (150, 32, 28), .002); label(-.386, 1.354, "TEST", .0036)
plate(-.436, 1.352, .046, .024, (16, 17, 19)); frame(-.436, 1.351, .032, .01, (226, 226, 220), .001); label(-.436, 1.351, "1 2 7 4 . 3", .0052, (20, 21, 23))
plate(-.385, 1.262, .2, .085, (46, 48, 52)); label(-.385, 1.31, "NO SMOKING", .0052)
frame(-.4, 1.107, .19, .155, (18, 19, 21), .008); frame(-.4, 1.107, .184, .149, (48, 50, 55), .007, 150); P.disc(-.4, 1.168, .0075, (150, 154, 158), 80, 220); label(-.4, 1.09, "Skyhawk", .015, (168, 172, 177))
for x, y in [(x_, y_) for x_ in (.44, .3, .1, -.1, -.28, -.42) for y_ in (1.4005,)] + [(.505, 1.003), (.12, 1.003), (-.13, 1.003), (-.3, 1.003), (-.505, 1.003), (.235, 1.189), (.13, 1.083), (-.226, 1.189)]: P.disc(x, y, .0032, (112, 116, 120), 110, 200); P.line([(x + .0022, y), (x - .0022, y)], (50, 52, 55), .001)

# --- the screens: a small picture of their own, that shines by itself (1024 by 512)
from draw import Canvas, jpg
from cabin_paint import Box, ball, terrain
from cockpit_paint import route, G_ as GN, W_ as WT_, C_ as CY, M_ as MG, R_ as RD, Y_ as YL, GR
SC_ = Canvas(1024, 512, (10, 12, 15)); SR = dict(pfd=dict(x=0, y=0, w=440, h=324), mfd=dict(x=444, y=0, w=440, h=324), stby=dict(x=0, y=330, w=180, h=180), ball=dict(x=190, y=330, w=180, h=180))
def g1000(b, title):   # the bar along the top with the radios, and the soft keys at the bottom
    b.rect(0, 0, 1, .105, (12, 14, 18)); b.rect(0, .945, 1, 1, (12, 14, 18)); b.line([(0, .105), (1, .105)], (90, 96, 104), 1)
    for x, a, c, d in ((.012, "NAV1", "110.30", "112.15"), (.735, "COM1", "118.70", "121.90")):
        for y, u, v, nm in ((.028, c, d, a), (.076, d[:-1] + "5", c, a[:-1] + "2")): b.text(x, y, nm, 6, GR, "lm"); b.text(x + .075, y, u, 7.5, GN, "lm"); b.text(x + .17, y, v, 7.5, WT_, "lm")
    b.text(.5, .03, title, 7.5, WT_); b.text(.5, .077, "GS 108 kt   DTK 042°   TRK 042°   ETE 12:40", 6.2, MG)
    for k in range(1, 12): b.line([(k / 12, .952), (k / 12, .995)], (80, 86, 94), .8)
def keys(b, L):
    for k, t in L: b.text((k + .5) / 12, .974, t, 5.8, WT_)
b = Box(SC_, SR["pfd"]); hz = .5 - .02 / .157
b.rect(0, 0, 1, hz, (36, 104, 190)); b.rect(0, hz, 1, 1, (108, 78, 40)); b.line([(0, hz), (1, hz)], WT_, 1.6); g1000(b, "GPS   KTRI  >  KAVL"); keys(b, ((1, "INSET"), (3, "PFD"), (5, "CDI"), (7, "XPDR"), (8, "IDENT"), (9, "TMR"), (10, "NRST"), (11, "ALERTS")))
b.rect(.32, .118, .68, .158, (12, 14, 18)); b.text(.42, .138, "HDG", 6.5, GN); b.text(.5, .138, "AP", 6.5, GN); b.text(.6, .138, "ALT  5500", 6.5, GN)
b.rect(.115, .16, .215, .6, (30, 40, 52)); b.rect(.785, .16, .9, .6, (30, 40, 52)); b.rect(.905, .2, .945, .56, (30, 40, 52))
b.rect(.207, .16, .215, .42, GN); b.rect(.207, .46, .215, .56, WT_); b.rect(.207, .56, .215, .6, RD)
for k in range(-4, 5):
    y = hz + k * .046; b.line([(.19, y), (.207, y)], WT_, 1.1); b.line([(.785, y), (.8, y)], WT_, 1.1)
    if k % 2 == 0 and k: b.text(.185, y, str(110 - k * 5), 8, WT_, "rm"); b.text(.805, y, f"{55 - k // 2:d}00", 8, WT_, "lm")
for x0, x1, t in ((.105, .2, "110"), (.79, .905, "5500")): b.rect(x0, hz - .032, x1, hz + .032, (5, 6, 8)); b.frame(x0, hz - .032, x1, hz + .032, WT_, 1.2); b.text((x0 + x1) / 2, hz, t, 11, WT_)
b.rect(.785, .118, .9, .158, (12, 14, 18)); b.text(.842, .138, "5500", 7.5, CY); b.rect(.785, .602, .9, .642, (12, 14, 18)); b.text(.842, .622, "29.92IN", 6.5, CY); b.rect(.115, .602, .215, .642, (12, 14, 18)); b.text(.165, .622, "TAS 118", 6.5, WT_)
cx, cy, R = .5, .775, 54; SC_.disc(*b.p(cx, cy), R, (28, 34, 42)); X, Y = b.p(cx, cy)
for a in range(0, 360, 10):
    t = np.radians(a); u = 7 if a % 30 == 0 else 4; SC_.line([(X + np.sin(t) * R, Y - np.cos(t) * R), (X + np.sin(t) * (R - u), Y - np.cos(t) * (R - u))], WT_, 1)
    if a % 30 == 0: SC_.text(X + np.sin(t) * (R - 14), Y - np.cos(t) * (R - 14), {0: "N", 90: "E", 180: "S", 270: "W"}.get(a, str(a // 10)), 7.5, WT_)
b.line([(cx, cy - .1), (cx, cy + .1)], MG, 2.4); b.poly([(cx, cy - .125), (cx - .014, cy - .095), (cx + .014, cy - .095)], MG); SC_.poly([(X, Y - 8), (X + 1.6, Y - 2), (X + 8, Y + 1.5), (X + 8, Y + 3), (X + 1.6, Y + 2), (X + 3, Y + 7), (X - 3, Y + 7), (X - 1.6, Y + 2), (X - 8, Y + 3), (X - 8, Y + 1.5), (X - 1.6, Y - 2)], WT_)
b.rect(.455, .575, .545, .62, (5, 6, 8)); b.frame(.455, .575, .545, .62, WT_, 1); b.text(.5, .598, "360°", 7.5, WT_)
b.rect(.01, .665, .21, .93, (14, 24, 30)); b.frame(.01, .665, .21, .93, (120, 126, 134), 1); q = b.p(.11, .8); SC_.ring(*q, 26, (120, 126, 134), 1); b.line([(.11, .8), (.09, .74), (.15, .69)], MG, 1.6); SC_.poly([(q[0], q[1] - 5), (q[0] + 4, q[1] + 5), (q[0] - 4, q[1] + 5)], WT_)
for y, t, c in ((.7, "OAT  12°C", WT_), (.9, "XPDR 1200 ALT", GN)): b.text(.98, y, t, 6.5, c, "rm")
r = SR["mfd"]; m = dict(x=r["x"] + .19 * r["w"], y=r["y"] + .105 * r["h"], w=.81 * r["w"], h=.84 * r["h"]); H_, W_2 = int(round(m["h"] * SS)), int(round(m["w"] * SS)); SC_.put(m["x"], m["y"], terrain(np.random.default_rng(7), H_, W_2)[:H_, :W_2]); q = Box(SC_, m)
for L in ([(.02, .2), (.22, .33), (.4, .36), (.6, .52), (.98, .58)], [(.2, .98), (.3, .74), (.46, .62), (.52, .36), (.58, .1)]): q.line(L, (196, 178, 120), 1.2)
route(q, .5, .66)
for x, y, t in ((.14, .5, "KTRI"), (.84, .42, "KHKY"), (.2, .86, "KAVL"), (.86, .84, "KCLT")): q.ring(x, y, 4, MG, 1.6); q.text(x, y + .045, t, 7, WT_)
q.text(.96, .06, "NORTH UP", 6.5, WT_, "rm"); q.text(.96, .95, "15 NM", 6.5, WT_, "rm")
b = Box(SC_, r); g1000(b, "MAP - NAVIGATION MAP"); b.rect(0, .107, .19, .943, (12, 15, 19)); keys(b, ((0, "ENGINE"), (2, "MAP"), (9, "DCLTR"), (10, "CHART"), (11, "CHKLIST")))
b.arc(.095, .225, 25, 160, 380, (70, 78, 88), 3); b.arc(.095, .225, 25, 250, 350, GN, 3); b.arc(.095, .225, 25, 370, 382, RD, 3); a = np.radians(318); X, Y = b.p(.095, .225); SC_.line([(X, Y), (X + np.cos(a) * 21, Y + np.sin(a) * 21)], WT_, 2); b.text(.095, .262, "2350", 8.5, WT_); b.text(.095, .295, "RPM", 6, GR)
for k, (t, f, v) in enumerate((("FFLOW GPH", .45, "8.6"), ("OIL PRES", .6, ""), ("OIL TEMP", .55, ""), ("EGT", .7, ""), ("VAC", .5, ""))):
    y = .35 + k * .075; b.text(.095, y, t + ("  " + v if v else ""), 5.8, WT_); b.line([(.025, y + .03), (.165, y + .03)], (70, 78, 88), 2); b.line([(.045, y + .03), (.14, y + .03)], GN, 2); b.poly([(.025 + .14 * f, y + .028), (.017 + .14 * f, y + .012), (.033 + .14 * f, y + .012)], WT_)
b.text(.095, .735, "FUEL QTY GAL", 5.8, WT_); b.line([(.025, .765), (.165, .765)], (70, 78, 88), 2); b.line([(.05, .765), (.165, .765)], GN, 2)
for x, t in ((.12, "L"), (.135, "R")): b.poly([(x, .76), (x - .008, .742), (x + .008, .742)], WT_)
for y, t, v in ((.81, "ENG", "1274.3 HRS"), (.85, "VOLTS", "28.0  28.0"), (.89, "AMPS", "+2.0")): b.text(.02, y, t, 5.8, GR, "lm"); b.text(.18, y, v, 5.8, GN, "rm")
r = SR["stby"]; b = Box(SC_, r); b.rect(0, 0, 1, .5, (40, 112, 200)); b.rect(0, .5, 1, 1, (120, 76, 38)); b.rect(0, .1, .245, .9, (24, 30, 38)); b.rect(.755, .1, 1, .9, (24, 30, 38)); b.rect(0, .8, 1, 1, (14, 17, 21)); b.rect(0, 0, 1, .15, (14, 17, 21))
for k in (-2, -1, 1, 2): b.text(.22, .46 + k * .13, str(110 - k * 10), 8, WT_, "rm"); b.text(.775, .46 + k * .13, f"{55 - k}00", 7, WT_, "lm")
for x0, x1, t in ((.03, .24, "110"), (.76, .985, "5500")): b.rect(x0, .41, x1, .51, (5, 6, 8)); b.frame(x0, .41, x1, .51, WT_, 1); b.text((x0 + x1) / 2, .46, t, 9, WT_)
b.text(.5, .1, "29.92 IN", 8, CY); b.text(.5, .87, "360°", 9, WT_); ball(SC_, SR["ball"])
def on(n, u, v): r = SR[n]; return np.c_[r["x"] + 1 + np.clip(u, 0, 1) * (r["w"] - 2), r["y"] + 1 + np.clip(v, 0, 1) * (r["h"] - 2)] / (1024, 512)
def screen_uv(node, p, o):
    """uv on that picture; p in the playne's own frame, o the node's place (for the two horizons)."""
    if node.startswith("attBall"): R = .078 if node == "attBall" else .031; return on("ball", .5 - (p[:, 0] - o[0]) / (2 * R), .5 - (p[:, 1] - o[1]) / (2 * R))
    x, y = p[:, 0], p[:, 1]
    if p[:, 1].mean() < 1.2: return on("stby", .5 - (x - STBY[0]) / (2 * STBY[2]), .5 - (y - STBY[1]) / (2 * STBY[2]))
    n, S = ("pfd", PFD) if x.mean() > .1 else ("mfd", MFD); return on(n, .5 - (x - S[0]) / S[2], .5 - (y - S[1]) / S[3])
# --- cloth and leather
def tile(x, y, w, h): return tuple(int(v * SS) for v in (x, y, x + w, y + h))
def fill(box, base, grain, ro, pat=None):
    x0, y0, x1, y1 = box; h, w = y1 - y0, x1 - x0
    g = cloud(h, w, 5) * .5 + cloud(h, w, 11) * .5 - .5 + rng.normal(0, .25, (h, w)); g = g * grain
    if pat is not None: g = g + pat(h, w)
    col.paste(Image.fromarray((np.array(base) * (1 + g[..., None])).clip(0, 255).astype("uint8")), (x0, y0)); dr.rectangle(box, fill=ro)
LEATHER, STITCH = (126, 104, 82), (214, 200, 178)
SB, SC, CA, WA, HL = tile(1032, 1460, 250, 330), tile(1032, 1800, 250, 240), tile(1300, 1460, 240, 320), tile(1300, 1800, 500, 130), tile(1560, 1460, 240, 320)
fill(SB, LEATHER, .07, 160); fill(SC, LEATHER, .07, 160)
fill(CA, (70, 72, 78), .5, 245); fill(WA, (176, 168, 154), .06, 170); fill(HL, (214, 209, 198), .035, 235)
dc = ImageDraw.Draw(col)
def stitched(p, q, soft=5):
    a, b_ = np.array(p, float) * SS, np.array(q, float) * SS; L = np.hypot(*(b_ - a)); u = (b_ - a) / L; nrm = np.array([-u[1], u[0]])
    dc.line([tuple(a), tuple(b_)], fill=(82, 66, 51), width=int(1.6 * SS))
    for s_ in (-1, 1):
        for t in np.arange(0, L - 4 * SS, 6 * SS): dc.line([tuple(a + u * t + nrm * s_ * 3.2 * SS), tuple(a + u * (t + 3.6 * SS) + nrm * s_ * 3.2 * SS)], fill=STITCH, width=max(1, int(.9 * SS)))
for bx, n in ((SB, 6), (SC, 4)):
    x0, y0, x1, y1 = (v / SS for v in bx)
    for fx in (.2, .8): stitched((x0 + (x1 - x0) * fx, y0), (x0 + (x1 - x0) * fx, y1))
    for k in range(1, n): stitched((x0 + (x1 - x0) * .2, y0 + (y1 - y0) * k / n), (x0 + (x1 - x0) * .8, y0 + (y1 - y0) * k / n))
x0, y0, x1, y1 = (v / SS for v in WA)
dc.rectangle([x0 * SS, (y0 + 88) * SS, x1 * SS, y1 * SS], fill=(92, 90, 88)); stitched((x0, y0 + 86), (x1, y0 + 86)); stitched((x0, y0 + 12), (x1, y0 + 12))
for k in range(1, 5): dc.line([((x0 + k * 100) * SS, (y0 + 12) * SS), ((x0 + k * 100) * SS, (y0 + 86) * SS)], fill=(150, 142, 128), width=2)
# --- plain colours: a spot each for paint, metal, rubber and so on; the colour comes with the shape
SW = {}
def swatch(name, ro, me, c=(255, 255, 255), gl=None):
    x, y = 1830 + (len(SW) % 6) * 34, 1470 + (len(SW) // 6) * 34; bx = tile(x, y, 30, 30)
    dc.rectangle(bx, fill=c); dr.rectangle(bx, fill=ro); dm.rectangle(bx, fill=me)
    if gl: dg.rectangle(bx, fill=gl)
    SW[name] = ((x + 15) / N, (y + 15) / N)
swatch("paint", 64, 0); swatch("metal", 88, 235); swatch("rubber", 215, 0); swatch("dark", 120, 0); swatch("fabric", 225, 0); swatch("chrome", 26, 255, (228, 230, 233)); swatch("spinner", 38, 255, (222, 224, 227))
swatch("white", 90, 0, (255, 255, 255), (70, 70, 70)); swatch("navRed", 60, 0, (225, 30, 30), (255, 20, 20)); swatch("navGreen", 60, 0, (30, 200, 90), (10, 255, 80)); swatch("glass", 20, 0, (40, 50, 60)); swatch("skinwhite", 64, 0, (244, 245, 246))

# ------------------------------------------------------------------ laying the picture on the shapes
def tq(sheet, a, b_): x, y = sheet.x + (a - sheet.a0) * sheet.k * np.where(sheet.f, -1, 1), sheet.y + (sheet.b0 - b_) * sheet.k; return np.c_[x, y] / N
def inbox(bx, u, v): x0, y0, x1, y1 = (q / SS for q in bx); m = 2; return np.c_[x0 + m + np.clip(u, 0, 1) * (x1 - x0 - 2 * m), y0 + m + np.clip(v, 0, 1) * (y1 - y0 - 2 * m)] / N
def lay(mat, p, n, ctr, cn):
    """uv for one triangle's corners p (model space); ctr, cn: its middle and direction."""
    x, y, z = p.T
    if mat == "skin":
        s = 1 if ctr[0] >= 0 else -1; return tq(SIDE[s], z, np.clip(y, .52, 2.62))
    if mat == "wing": return tq(WT if cn[1] > 0 else WB, np.abs(x), np.clip(z, -.86, .9))
    if mat == "tailplane": return tq(TP, np.abs(x), np.clip(z, -5.95, -4.31))
    if mat == "panel": return tq(P, np.clip(x, -.52, .52), np.clip(y, .99, 1.41)) if cn[2] < -.5 else np.tile(SW["dark"], (3, 1))
    if mat == "seat":
        w = .245 if ctr[2] < -.15 else .27; u = (np.abs(x) - w) / .5 + .5
        cushion = ctr[1] < (.872 if ctr[2] < -.15 else .935) and ctr[2] > (-.64 if ctr[2] < -.15 else .27)
        if cushion: z0 = -.67 if ctr[2] < -.15 else .25; return inbox(SC, u, 1 - (z - z0 + (.86 - y) * .5 * (z > z0 + .35)) / .55)
        return inbox(SB, u, 1 - (y - .81) / .9)
    if mat == "carpet": return inbox(CA, x + .5, (z + .9) / 2.2)
    if mat == "headliner": return inbox(HL, (x + .55) / 1.1, (z + .9) / 1.9)
    if mat == "wall": return inbox(WA, (1.3 - z) / 2.2, (1.3 - y) / .6)
    return np.tile(SW.get(mat, SW["paint"]), (3, 1))
def tr(nd):
    x, y, z, w = nd.get("rotation", [0, 0, 0, 1]); R = np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)], [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])
    M = np.eye(4); M[:3, :3] = R; M[:3, 3] = nd.get("translation", [0, 0, 0]); return M
par = {c: i for i, nd in enumerate(J["nodes"]) for c in nd.get("children", [])}
def world(i): M = tr(J["nodes"][i]); return world(par[i]) @ M if i in par else M

g = Glb()
def enc(im, size, q): f = io.BytesIO(); im.resize((size, size), Image.LANCZOS).save(f, "JPEG", quality=q, subsampling=0); return f.getvalue()
orm = Image.merge("RGB", (Image.new("L", col.size, 255), rough, metal))
T0, T1, T2 = g.image(enc(col, SIZE, 90), "image/jpeg"), g.image(enc(orm, SIZE // 2, 90), "image/jpeg"), g.image(enc(glow, SIZE // 4, 88), "image/jpeg")
SOLID = g.material(name="playne", doubleSided=True, pbrMetallicRoughness=dict(baseColorTexture=dict(index=T0), metallicRoughnessTexture=dict(index=T1), metallicFactor=1, roughnessFactor=1), emissiveTexture=dict(index=T2), emissiveFactor=[1, 1, 1])
GLASS = g.material(name="cabinGlass", doubleSided=True, alphaMode="BLEND", pbrMetallicRoughness=dict(baseColorFactor=[.55, .66, .72, .17], metallicFactor=.0, roughnessFactor=.03))
BLUR = g.material(name="propBlur", doubleSided=True, alphaMode="BLEND", pbrMetallicRoughness=dict(baseColorFactor=[1, 1, 1, .13], metallicFactor=0, roughnessFactor=.6))
SCREEN = g.material(name="display", doubleSided=True, extensions={"KHR_materials_unlit": {}}, pbrMetallicRoughness=dict(baseColorTexture=dict(index=g.image(jpg(SC_.col.resize((1024, 512), Image.LANCZOS), 90), "image/jpeg")), metallicFactor=0, roughnessFactor=1)); g.j["extensionsUsed"] = sorted({*g.j.get("extensionsUsed", []), "KHR_materials_unlit"})
# (The night lights keep their own materials: the game looks for them by name, src/engine/three/playneLights.ts.)
LAMP = {k: g.material(name=k, pbrMetallicRoughness=dict(baseColorFactor=[*c, 1], metallicFactor=0, roughnessFactor=.4), emissiveFactor=list(c)) for k, c in (("navRed", (1, .06, .06)), ("navGreen", (.1, 1, .3)), ("white", (1, 1, 1)))}
PICT = {"skin", "wing", "tailplane", "panel", "seat", "carpet", "headliner", "wall"}
tris = draws = 0
for i, nd in enumerate(J["nodes"]):
    if nd["name"] == "pilot": g.node(name="pilot"); continue
    M = world(i); solid = []; prims = []
    for pr in J["meshes"][nd["mesh"]]["primitives"]:
        a = pr["attributes"]; name = J["materials"][pr["material"]]["name"]; p, n, c = acc(a["POSITION"]), acc(a["NORMAL"]), acc(a["COLOR_0"]); t = acc(pr["indices"]).astype(int).reshape(-1, 3); tris += len(t)
        if name in ("cabinGlass", "propBlur"): prims.append(g.prim(p, n, t, GLASS if name == "cabinGlass" else BLUR, col=c)); continue
        if name in LAMP and ((nd["name"] == "body" and name != "white") or nd["name"] in ("beacon", "strobe")): prims.append(g.prim(p, n, t, LAMP[name], col=c)); continue
        if name == "screen":
            wp = p @ M[:3, :3].T + M[:3, 3]; f = t.reshape(-1); uv = np.concatenate([screen_uv(nd["name"], wp[k], M[:3, 3]) for k in t]); prims.append(g.prim(p[f], n[f], np.arange(len(f)).reshape(-1, 3), SCREEN, uv=uv)); continue
        if name in PICT:
            wp = p @ M[:3, :3].T + M[:3, 3]; q = wp[t]; cn = np.cross(q[:, 1] - q[:, 0], q[:, 2] - q[:, 0]); cn /= np.linalg.norm(cn, axis=1, keepdims=True) + 1e-12
            wn = (n @ M[:3, :3].T)[t].mean(1); cn = np.where((cn * wn).sum(1, keepdims=True) < 0, -cn, cn)
            uv = np.concatenate([lay(name, q[k], None, q[k].mean(0), cn[k]) for k in range(len(t))]); f = t.reshape(-1)
            c = np.c_[c[f, :3] / max(c[:, :3].max(), .5), np.ones(len(f))] if name in ("skin", "wing", "tailplane") else c[f]
            full = np.round(np.c_[p[f], n[f], uv, c[:, :3]], 5); _, k, inv = np.unique(full, axis=0, return_index=True, return_inverse=True)
            solid.append((p[f][k], n[f][k], uv[k], c[k], inv.reshape(-1, 3)))
        else: solid.append((p, n, np.tile(SW.get(name, SW["paint"]), (len(p), 1)), c, t))
    if solid:
        o = np.cumsum([0] + [len(s[0]) for s in solid[:-1]])
        prims.insert(0, g.prim(*(np.concatenate([s[k] for s in solid]) for k in (0, 1)), np.concatenate([s[4] + k for s, k in zip(solid, o)]), SOLID, uv=np.concatenate([s[2] for s in solid]), col=np.concatenate([s[3] for s in solid])))
    draws += len(prims); g.j["meshes"].append({"primitives": prims})
    g.node(name=nd["name"], mesh=len(g.j["meshes"]) - 1, **{k: nd[k] for k in ("translation", "rotation", "children") if nd.get(k)})
g.j["scenes"] = J["scenes"]
if os.environ.get("ATLAS"): col.resize((N, N), Image.LANCZOS).save(os.environ["ATLAS"])
print(f"{out}: {g.save(out) // 1024} KB, {tris} triangles, {draws} draws, picture {SIZE} px")
