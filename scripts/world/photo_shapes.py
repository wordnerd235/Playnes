"""Building shapes for the photo map (used by photo_buildings.py): roofs (flat, gabled, hipped,
pyramid, dome), walls with window textures (photo_textures.py), and the colour and wall style
each building gets from what OpenStreetMap / Overture know about it, or a sensible guess.

Everything here works in local metres around the building: x east, y north, z up (metres above
sea level). Each building comes back as pieces keyed by material: its roof ("roof": one colour,
or "photo/z/x/y": the aerial photo tile it lies in) and one per wall texture.
"""

import math
import zlib

import mapbox_earcut as earcut
import numpy as np
import shapely
from shapely.geometry import Polygon

from photo_textures import FACADES

SUN = np.array([-0.45, -0.55, 0.70])
SUN = SUN / np.linalg.norm(SUN)
SUN_FLAT = math.hypot(SUN[0], SUN[1])

ROOF_KIND = {
    "gabled": "gabled", "saltbox": "gabled", "gambrel": "gabled", "skillion": "flat", "flat": "flat",
    "hipped": "hipped", "half_hipped": "hipped", "half-hipped": "hipped", "mansard": "hipped",
    "pyramidal": "pyramidal", "dome": "dome", "onion": "dome", "round": "dome", "spherical": "dome",
}

# Wall colours (they tint the nearly-white textures), picked per building by a stable hash.
PALETTE = {
    "glass": [(150, 170, 190), (120, 145, 165), (170, 185, 195), (110, 125, 135), (140, 160, 150)],
    "office": [(232, 226, 212), (214, 206, 190), (200, 196, 190), (226, 214, 190), (180, 176, 170), (236, 232, 226)],
    "brick": [(156, 84, 62), (172, 104, 78), (132, 74, 58), (190, 150, 112), (204, 182, 150), (150, 108, 86), (120, 84, 70)],
    "house": [(240, 238, 230), (228, 220, 196), (206, 214, 220), (220, 208, 186), (196, 204, 186), (236, 226, 210), (180, 170, 156)],
    "industrial": [(206, 206, 202), (190, 192, 190), (214, 208, 196), (176, 186, 194), (196, 190, 180)],
}
NAMED = {
    "white": (240, 240, 236), "black": (70, 70, 70), "grey": (160, 160, 160), "gray": (160, 160, 160),
    "silver": (190, 192, 196), "red": (170, 80, 66), "brown": (140, 96, 70), "maroon": (128, 60, 50),
    "beige": (222, 210, 180), "tan": (210, 186, 150), "yellow": (226, 206, 130), "orange": (210, 140, 90),
    "blue": (120, 150, 190), "lightblue": (170, 196, 216), "green": (130, 160, 120), "cream": (238, 230, 206),
    "pink": (222, 176, 170), "ivory": (240, 236, 220), "darkgray": (110, 110, 110), "darkgrey": (110, 110, 110),
    "lightgray": (200, 200, 200), "lightgrey": (200, 200, 200), "sandybrown": (214, 164, 110),
}
MATERIAL_FACADE = {
    "glass": "glass", "mirror": "glass", "brick": "brick", "stone": "office", "concrete": "office",
    "plaster": "office", "cement_block": "office", "sandstone": "office", "marble": "office", "granite": "office",
    "metal": "industrial", "steel": "industrial", "metal_plates": "industrial", "wood": "house", "vinyl": "house",
    "timber_framing": "house", "plastic": "house",
}
INDUSTRIAL = {"industrial", "warehouse", "factory", "hangar", "manufacture", "storage_tank", "service", "garage",
              "garages", "parking", "transportation", "barn", "farm_auxiliary", "shed", "greenhouse", "agricultural"}
HOMES = {"house", "detached", "residential", "semidetached_house", "terrace", "bungalow", "cabin", "farm",
         "static_caravan", "semi", "duplex", "", None}


def stable(id_, salt=""):
    return zlib.crc32(f"{id_}{salt}".encode()) / 0xFFFFFFFF


def parse_colour(s):
    if not s:
        return None
    s = s.strip().lower().replace(" ", "").replace("_", "")
    if s.startswith("#") and len(s) in (4, 7):
        h = s[1:]
        if len(h) == 3:
            h = "".join(c * 2 for c in h)
        try:
            return tuple(int(h[i : i + 2], 16) for i in (0, 2, 4))
        except ValueError:
            return None
    return NAMED.get(s)


def style(row, height, area, city):
    """(wall texture, wall colour) for a building or part."""
    rid = row.get("id") or row.get("building_id") or ""
    mat = (row.get("facade_material") or "").lower()
    cls = (row.get("class") or "").lower() or None
    sub = (row.get("subtype") or "").lower()
    r = stable(rid)
    face = MATERIAL_FACADE.get(mat)
    if face is None and cls in ("bridge_structure", "bridge", "tower", "monument", "memorial"):
        face = "office"  # stone and steel structures: plain walls rather than glass
    if face is None:
        if (cls in INDUSTRIAL or sub in ("industrial", "agricultural", "transportation")) and height < 25:
            face = "industrial"
        elif height >= 60:
            face = "glass" if r < 0.6 else "office"
        elif height >= 20:
            face = ("brick" if r < 0.55 else "office") if city else ("office" if r < 0.7 else "brick")
        elif area > 2500 and height < 16:
            face = "industrial" if sub not in ("commercial", "civic", "education", "religious", "medical") else "office"
        elif not city and area > 500 and height < 16 and cls is None and not sub and not row.get("num_floors"):
            # Nothing known about it but its size: outside a big city that's a shed or, by a runway, a hangar. (They were
            # drawn as three-storey offices: Tri-Cities' hangars, owner, 26 Dec 2026.)
            face = "industrial"
        elif cls in HOMES and area < 400:
            face = ("brick" if area < 220 and r < 0.75 else "house") if city else ("brick" if r < 0.2 else "house")
        elif sub in ("commercial", "civic", "education", "medical", "religious") or cls in ("retail", "commercial", "office", "school", "church"):
            face = "brick" if r < 0.35 else "office"
        else:
            face = ("brick" if r < 0.6 else "office") if city else ("house" if area < 500 else "office")
    tint = parse_colour(row.get("facade_color"))
    if tint is not None and sum(tint) < 300:
        # Mapped as black or very dark (usually dark glass): keep it dark but let the windows show.
        tint = tuple(0.45 * c + 0.55 * d for c, d in zip(tint, (112, 120, 130)))
    if tint is None:
        pal = PALETTE[face]
        tint = pal[int(stable(rid, "c") * len(pal)) % len(pal)]
    return face, np.array(tint, np.float64)


def roof_plan(row, height, area, city, simple, attached=False):
    """(roof kind, roof height in metres) for a building, from the data or a guess for detached houses."""
    kind = ROOF_KIND.get((row.get("roof_shape") or "").lower())
    rh = row.get("roof_height")
    if kind is None and simple:
        cls = (row.get("class") or "").lower() or None
        small = area < (180 if city else 350) and height <= (11 if city else 13)
        # Rowhouses (sharing walls with their neighbours) keep flat roofs.
        if small and not attached and cls in HOMES and row.get("roof_shape") is None:
            kind = "gabled" if stable(row.get("id"), "r") < 0.7 else "hipped"
    return kind or "flat", (float(rh) if rh and rh > 0 else None)


class Pieces:
    """Collects triangles per material in local metres."""

    def __init__(self):
        self.v = {}  # material -> list of arrays

    def add(self, mat, verts, cols, faces, uv=None):
        lst = self.v.setdefault(mat, [[], [], [], [], 0])
        lst[0].append(verts)
        lst[1].append(cols)
        lst[2].append(faces + lst[4])
        if uv is not None:
            lst[3].append(uv)
        lst[4] += len(verts)

    def done(self):
        out = {}
        for mat, (v, c, f, uv, _) in self.v.items():
            out[mat] = (np.concatenate(v), np.concatenate(c), np.concatenate(f), np.concatenate(uv) if uv else None)
        return out


def shade_of(normal, lo=0.55, hi=1.0):
    n = normal / max(1e-9, np.linalg.norm(normal))
    horiz = math.hypot(n[0], n[1])
    if horiz < 1e-6:
        return hi
    return float(np.clip(lo + (hi - lo) * max(0.0, (n[0] * SUN[0] + n[1] * SUN[1]) / (horiz * SUN_FLAT)) * horiz + (hi - lo) * 0.25 * n[2], lo, hi))


def ccw(r):
    a2 = np.sum(r[:, 0] * np.roll(r[:, 1], -1) - np.roll(r[:, 0], -1) * r[:, 1])
    return r if a2 > 0 else r[::-1]


def walls(P, ring, z0, z1, ground, face, tint, outer=True):
    """Walls along a closed ring (no repeated last point) from z0 to z1, textured."""
    r = ccw(ring) if outer else ccw(ring)[::-1]
    mw, mh = FACADES[face]
    p0, p1 = r, np.roll(r, -1, axis=0)
    d = p1 - p0
    ln = np.hypot(d[:, 0], d[:, 1])
    keep = ln > 0.05
    p0, p1, d, ln = p0[keep], p1[keep], d[keep], ln[keep]
    m = len(p0)
    if m == 0:
        return
    cum = np.concatenate([[0], np.cumsum(ln)[:-1]]) / mw
    u0 = cum - np.floor(cum)
    u1 = u0 + ln / mw
    q = np.empty((m * 4, 3))
    q[0::4, :2], q[1::4, :2], q[2::4, :2], q[3::4, :2] = p0, p1, p1, p0
    q[0::4, 2] = q[1::4, 2] = z0
    q[2::4, 2] = q[3::4, 2] = z1
    uv = np.empty((m * 4, 2))
    uv[0::4, 0], uv[1::4, 0], uv[2::4, 0], uv[3::4, 0] = u0, u1, u1, u0
    uv[:, 1] = -(q[:, 2] - ground) / mh
    nrm = np.stack([d[:, 1], -d[:, 0]], -1) / ln[:, None]
    shade = np.clip(0.62 + 0.38 * np.clip(nrm @ SUN[:2] / SUN_FLAT, -0.3, 1), 0.55, 1.0)
    cols = np.repeat(np.clip(tint[None, :] * shade[:, None], 0, 255), 4, axis=0)
    idx = np.arange(m)[:, None] * 4
    f = np.concatenate([idx + np.array([0, 1, 2]), idx + np.array([0, 2, 3])])
    P.add(face, q, cols, f, uv)


def flat_roof(P, rings, z, rgb, rmat="roof"):
    flat = np.concatenate(rings)
    ends = np.cumsum([len(r) for r in rings]).astype(np.uint32)
    tri = earcut.triangulate_float64(flat, ends).reshape(-1, 3)
    if len(tri) == 0:
        return False
    a, b, c = flat[tri[:, 0]], flat[tri[:, 1]], flat[tri[:, 2]]
    cross = (b[:, 0] - a[:, 0]) * (c[:, 1] - a[:, 1]) - (b[:, 1] - a[:, 1]) * (c[:, 0] - a[:, 0])
    tri[cross < 0] = tri[cross < 0][:, [0, 2, 1]]
    P.add(rmat, np.column_stack([flat, np.full(len(flat), z)]), np.tile(rgb, (len(flat), 1)), tri.astype(np.int64))
    return True


def tris(P, mat, pts, rgb_or_tint, ground=None, face=None):
    """Loose triangles (each 3 points, already facing outward), shaded by their own slope."""
    pts = np.asarray(pts, np.float64).reshape(-1, 3, 3)
    n = np.cross(pts[:, 1] - pts[:, 0], pts[:, 2] - pts[:, 0])
    cols = np.concatenate([np.tile(np.clip(rgb_or_tint * shade_of(nn, 0.7, 1.05), 0, 255), (3, 1)) for nn in n])
    v = pts.reshape(-1, 3)
    f = np.arange(len(v)).reshape(-1, 3)
    uv = None
    if face:
        mw, mh = FACADES[face]
        # Vertical triangles: u along their base edge, v up the wall.
        uv = np.zeros((len(v), 2))
        for t in range(len(pts)):
            a = pts[t, 0]
            e = pts[t, 1] - a
            e = e[:2] / max(1e-9, np.hypot(e[0], e[1]))
            for k in range(3):
                uv[t * 3 + k] = ((pts[t, k, 0] - a[0]) * e[0] + (pts[t, k, 1] - a[1]) * e[1]) / mw, -(pts[t, k, 2] - ground) / mh
    P.add(mat, v, cols, f, uv)


def pitched(P, poly, kind, z0, ground, top, rh, face, tint, rgb, rmat="roof"):
    """Gabled or hipped roof on the footprint's best-fit rectangle (walls on the rectangle too)."""
    rect = np.asarray(shapely.minimum_rotated_rectangle(poly).exterior.coords)[:4]
    rect = ccw(rect)
    A, B, C, D = rect
    if np.linalg.norm(B - A) < np.linalg.norm(C - B):
        A, B, C, D = B, C, D, A
    W = float(np.linalg.norm(C - B))
    L = float(np.linalg.norm(B - A))
    if rh is None:
        rh = float(np.clip(W * (0.32 if kind == "gabled" else 0.28), 1.2, 4.0))
    rh = min(rh, max(0.5, top - z0 - 2.2))
    eave = top - rh
    walls(P, rect, z0, eave, ground, face, tint)
    u = (B - A) / max(L, 1e-9)
    M1, M2 = (A + D) / 2, (B + C) / 2
    if kind == "hipped":
        if L - W < 0.5:
            return pyramid(P, rect, eave, top, rgb, rmat)
        R1, R2 = M1 + u * W / 2, M2 - u * W / 2
    else:
        R1, R2 = M1, M2
    e = lambda p: [p[0], p[1], eave]  # noqa: E731
    t = lambda p: [p[0], p[1], top]  # noqa: E731
    roof = [e(A), e(B), t(R2), e(A), t(R2), t(R1), e(C), e(D), t(R1), e(C), t(R1), t(R2)]
    if kind == "hipped":
        roof += [e(B), e(C), t(R2), e(D), e(A), t(R1)]
        tris(P, rmat, roof, rgb)
    else:
        tris(P, rmat, roof, rgb)
        tris(P, face, [e(B), e(C), t(R2), e(D), e(A), t(R1)], tint, ground, face)
    return True


def pyramid(P, ring, eave, top, rgb, rmat="roof"):
    r = ccw(ring)
    c = r.mean(axis=0)
    pts = []
    for i in range(len(r)):
        a, b = r[i], r[(i + 1) % len(r)]
        pts += [[a[0], a[1], eave], [b[0], b[1], eave], [c[0], c[1], top]]
    tris(P, rmat, pts, rgb)
    return True


def dome(P, ring, eave, rh, rgb, steps=5, rmat="roof"):
    r = ccw(ring)
    c = np.asarray(Polygon(r).centroid.coords[0])
    pts = []
    prev = r
    zp = eave
    for s in range(1, steps + 1):
        th = s / steps * math.pi / 2
        z = eave + rh * math.sin(th)
        cur = c + (r - c) * math.cos(th)
        for i in range(len(r)):
            j = (i + 1) % len(r)
            a, b, cc, d = prev[i], prev[j], cur[j], cur[i]
            if s < steps:
                pts += [[a[0], a[1], zp], [b[0], b[1], zp], [cc[0], cc[1], z], [a[0], a[1], zp], [cc[0], cc[1], z], [d[0], d[1], z]]
            else:
                pts += [[a[0], a[1], zp], [b[0], b[1], zp], [c[0], c[1], z]]
        prev, zp = cur, z
    tris(P, rmat, pts, rgb)
    return True


def solid(P, poly, z0, ground, top, roof, rh, face, tint, rgb, rmat="roof"):
    """One footprint (local metres) from z0 to top with its roof (material `rmat`: "roof" for a
    plain colour, or a photo tile, see photo_buildings.py). Returns False if unusable."""
    rings = [np.asarray(poly.exterior.coords)[:-1]] + [np.asarray(r.coords)[:-1] for r in poly.interiors]
    rings = [r for r in rings if len(r) >= 3]
    if not rings:
        return False
    h = top - z0
    if roof in ("gabled", "hipped") and not poly.interiors and h > 3:
        rect = shapely.minimum_rotated_rectangle(poly)
        if rect.area > 0 and poly.area / rect.area >= 0.8:
            return pitched(P, poly, roof, z0, ground, top, rh, face, tint, rgb, rmat)
        roof = "pyramidal" if poly.area / max(1e-9, poly.convex_hull.area) > 0.9 and len(rings[0]) <= 12 else "flat"
    if roof in ("pyramidal", "dome") and not poly.interiors and poly.area / max(1e-9, poly.convex_hull.area) > 0.85:
        size = math.sqrt(poly.area)
        if rh is None:
            rh = size * (0.45 if roof == "dome" else 0.35)
        rh = min(rh, max(0.5, h * 0.8))
        eave = top - rh
        walls(P, rings[0], z0, eave, ground, face, tint)
        return pyramid(P, rings[0], eave, top, rgb, rmat) if roof == "pyramidal" else dome(P, rings[0], eave, rh, rgb, rmat=rmat)
    if not flat_roof(P, rings, top, rgb, rmat):
        return False
    for i, r in enumerate(rings):
        walls(P, r, z0, top, ground, face, tint, outer=(i == 0))
    return True
