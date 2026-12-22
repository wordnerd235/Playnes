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
def tick(cx, cy, r0, r1, deg, c=W_, w=.0016): t = np.radians(deg); P.line([(cx - np.sin(t) * r0, cy + np.cos(t) * r0), (cx - np.sin(t) * r1, cy + np.cos(t) * r1)], c, w)
def num(cx, cy, r, deg, t, h=.0072): t_ = np.radians(deg); P.text(cx - np.sin(t_) * r, cy + np.cos(t_) * r, t, h, W_, "SemiBold")
def arc(cx, cy, r, d0, d1, c, w=.0028):
    x, y = P.to(cx, cy); q = r * KP; dc.arc([(x - q) * SS, (y - q) * SS, (x + q) * SS, (y + q) * SS], d0 - 90, d1 - 90, fill=c, width=int(w * KP * SS))
def face(x, y, r=.04):
    P.disc(x, y, r * 1.38, (40, 42, 46), 150); P.disc(x, y, r * 1.02, (14, 15, 17), 60)
frame(.3, 1.245, .315, .255, (44, 47, 51), .012, 165)
AS, AT, AL = (.395, 1.3), (.3, 1.3), (.205, 1.3); TC, HD, VS = (.395, 1.19), (.3, 1.19), (.205, 1.19)
for c in (AS, AT, AL, TC, HD, VS): face(*c)
# airspeed: the game turns this needle 330 degrees for 200 knots
kt = lambda v: v / 200 * 330
arc(*AS, .0385, kt(48), kt(129), (46, 150, 70)); arc(*AS, .0385, kt(129), kt(163), (226, 178, 40)); arc(*AS, .035, kt(40), kt(85), W_); tick(*AS, .031, .0395, kt(163), (214, 40, 40), .0026)
for v in range(40, 201, 10): tick(*AS, .031 if v % 20 else .029, .036, kt(v), w=.001 if v % 20 else .0016)
for v in range(40, 201, 40): num(*AS, .0225, kt(v), str(v), .006)
P.text(AS[0], AS[1] - .012, "KNOTS", .0038, W_, "Medium")
for i in range(50): tick(*AL, .034 if i % 5 else .031, .0385, i * 7.2, w=.0008 if i % 5 else .0015)
for i in range(10): num(*AL, .0245, i * 36, str(i))
P.text(AL[0], AL[1] - .013, "ALT", .004, W_, "Medium"); frame(AL[0] - .0135, AL[1], .011, .007, (60, 62, 66), .001)
for d in (-60, -30, -20, -10, 0, 10, 20, 30, 60): tick(*AT, .0365, .0405, d, w=.0014)
for i in range(72): tick(*HD, .0335 if i % 2 else .031, .0375, i * 5, w=.0008)
for i, t in enumerate(["N", "3", "6", "E", "12", "15", "S", "21", "24", "W", "30", "33"]): num(*HD, .025, i * 30, t, .0062)
P.poly([(HD[0], HD[1] + .014), (HD[0] + .011, HD[1] - .004), (HD[0] + .0015, HD[1] - .002), (HD[0], HD[1] - .013), (HD[0] - .0015, HD[1] - .002), (HD[0] - .011, HD[1] - .004)], (240, 160, 40))
for d in (-110, -90, -70, 70, 90, 110): tick(*TC, .031, .038, d)
P.line([(TC[0] + .025, TC[1]), (TC[0] - .025, TC[1])], W_, .003); P.disc(*TC, .005, W_); P.text(TC[0], TC[1] - .013, "2 MIN", .0038, W_, "Medium")
frame(TC[0], TC[1] - .024, .03, .007, (205, 214, 190), .003); P.disc(TC[0], TC[1] - .024, .0032, (20, 20, 20))
for i in range(-4, 5): tick(*VS, .031, .038, -90 + i * 40, w=.0015); 
for i in range(0, 5, 1): num(*VS, .025, -90 + i * 40, str(i * 5), .005); num(*VS, .025, -90 - i * 40, str(i * 5), .005)
P.text(VS[0] - .008, VS[1] - .001, "CLIMB", .0036, W_, "Medium")
# radios
def digits(x, y, t, c=(255, 170, 70)): P.text(x, y, t, .0125, c, "SemiBold", gl=c)
rad = [("AUDIO", None, None), ("COM 1", "118.70", "121.90"), ("NAV 1", "110.30", "112.15"), ("XPDR", "1200", "ALT")]
for i, (nm, a, b2) in enumerate(rad):
    y = 1.36 - i * .055; frame(.04, y, .182, .049, (24, 25, 28), .004, 120); P.text(.124, y + .018, nm, .0042, G_, "Medium", "lm")
    if a: frame(.036, y, .098, .024, (10, 9, 8), .003, 40); digits(.062, y, a); digits(.012, y, b2)
    else:
        for k in range(6): frame(.078 - k * .017, y - .003, .013, .012, (58, 60, 64), .002); P.text(.078 - k * .017, y - .003, ["C1", "C2", "N1", "N2", "DME", "ADF"][k], .0036, W_, "SemiBold")
        P.disc(.075, y + .0165, .0028, (70, 160, 220)); P.disc(.066, y + .0165, .0028, (220, 160, 50)); P.disc(.057, y + .0165, .0028, (235, 235, 235))
# engine instruments: the four small dials
def small(x, y, t, unit, green, needle):
    face(x, y, .028); arc(x, y, .026, *green, (46, 150, 70), .003)
    for d in range(-120, 121, 30): tick(x, y, .021, .0268, d, w=.0012)
    P.text(x, y - .011, t, .0042, W_, "SemiBold"); P.text(x, y - .017, unit, .0032, G_, "Medium"); tick(x, y, -.004, .021, needle, W_, .0018); P.disc(x, y, .003, (60, 62, 66))
small(-.14, 1.32, "RPM", "x100", (20, 95), 40); small(-.22, 1.32, "FUEL", "GAL", (-90, 120), 60); small(-.14, 1.23, "OIL", "PSI", (-20, 70), 25); small(-.22, 1.23, "OIL", "TEMP", (-40, 80), 10)
# right-hand side: a placard, glovebox with a latch, registration plate
frame(-.375, 1.30, .185, .095, (60, 63, 68), .006); frame(-.375, 1.30, .18, .09, (47, 50, 54), .005)
P.text(-.375, 1.325, "PLAYNE123", .014, W_); P.text(-.375, 1.30, "NORMAL CATEGORY", .006, G_, "Medium"); P.text(-.375, 1.287, "MAX WEIGHT 2550 LB   SEATS 4", .0055, G_, "Medium"); P.text(-.375, 1.274, "CHECK FUEL   CHECK FLAPS   SEAT BELTS ON", .0045, G_, "Medium")
frame(-.34, 1.12, .30, .125, (30, 32, 35), .01); frame(-.34, 1.12, .292, .117, (57, 60, 65), .008); P.disc(-.34, 1.163, .008, (150, 154, 158), 80, 220); P.text(-.34, 1.105, "Skyhawk", .02, (176, 180, 185), "SemiBold")
# switches along the bottom left
P.disc(.485, 1.09, .017, (150, 154, 158), 80, 220); P.disc(.485, 1.09, .012, (26, 27, 29)); P.line([(.485, 1.099), (.485, 1.081)], (200, 203, 206), .004); P.text(.485, 1.113, "MAGS", .0045, W_, "Medium")
for k, t in enumerate(["BAT", "PUMP", "BCN", "LAND", "TAXI", "NAV", "STRB", "PITOT"]):
    x = .447 - k * .0235; frame(x, 1.088, .0165, .026, (14, 15, 16), .003); frame(x, 1.088 + .004, .0125, .013, (170, 34, 34) if k == 0 else (232, 232, 228), .002); P.text(x, 1.068, t, .0044, W_, "Medium")
for k in range(12): P.disc(.44 - k * .0135, 1.047, .0046, (18, 19, 20)); P.text(.44 - k * .0135, 1.047, ["5", "10", "15"][k % 3], .0036, (210, 212, 214), "Medium")
P.text(.05, 1.092, "THROTTLE", .0048, W_, "Medium"); P.text(-.02, 1.085, "MIXTURE", .0044, (235, 120, 120), "Medium")
frame(-.10, 1.085, .028, .075, (20, 21, 23), .004); frame(-.10, 1.1, .02, .014, (225, 226, 222), .003); P.text(-.10, 1.13, "FLAPS", .0046, W_, "Medium")
for k, t in enumerate(["0", "10", "20", "30"]): P.text(-.121, 1.112 - k * .018, t, .0045, W_, "Medium")
for x in (.51, .2, -.05, -.2, -.51):
    for y in (1.398, 1.0): P.disc(x, y, .0042, (120, 123, 127), 110, 200); P.line([(x + .003, y), (x - .003, y)], (50, 52, 55), .0012)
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
