"""Hand-built landmarks for the photo map (used by photo_buildings.py), for famous things the
map data only half has. So far: the Statue of Liberty's copper figure, which stands on the
pedestal OpenStreetMap does have.

Each landmark is a list of simple solids (lathed rings, boxes, cones) in local metres, shaded
like the buildings and added to the building tiles.
"""

import math

import numpy as np

import photo_shapes as shapes

COPPER = np.array([104, 168, 146], np.float64)
GOLD = np.array([226, 182, 80], np.float64)


def _orient(tris, centre):
    """Flip triangles that face toward `centre`, so every face looks outward."""
    t = np.asarray(tris, np.float64).reshape(-1, 3, 3)
    n = np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0])
    out = t.mean(axis=1) - centre
    flip = np.einsum("ij,ij->i", n, out) < 0
    t[flip] = t[flip][:, ::-1]
    return t


def lathe(rings, seg=14, centre_xy=(0.0, 0.0), lean=(0.0, 0.0)):
    """Rings of (z, radius), joined into a closed solid of revolution (leaning by `lean` per m up)."""
    cx, cy = centre_xy
    pts = []
    for z, r in rings:
        a = np.linspace(0, 2 * math.pi, seg, endpoint=False)
        pts.append(np.stack([cx + lean[0] * z + r * np.cos(a), cy + lean[1] * z + r * np.sin(a), np.full(seg, z)], -1))
    tris = []
    for k in range(len(pts) - 1):
        p, q = pts[k], pts[k + 1]
        for i in range(seg):
            j = (i + 1) % seg
            tris += [[p[i], p[j], q[j]], [p[i], q[j], q[i]]]
    for ring, z in ((pts[0], rings[0][0]), (pts[-1], rings[-1][0])):
        c = ring.mean(axis=0)
        for i in range(seg):
            tris.append([ring[i], ring[(i + 1) % seg], c])
    allp = np.concatenate(pts)
    out = []
    # Orient against the axis at each face's own height (works for these mostly convex shapes).
    t = np.asarray(tris).reshape(-1, 3, 3)
    for tri in t:
        z = tri[:, 2].mean()
        axis = np.array([cx + lean[0] * z, cy + lean[1] * z, z])
        if abs(tri[0, 2] - tri[1, 2]) < 1e-6 and abs(tri[1, 2] - tri[2, 2]) < 1e-6:
            axis = allp.mean(axis=0)  # end caps: away from the middle of the solid
        out.append(_orient([tri], axis)[0])
    return np.array(out)


def box(cx, cy, z0, sx, sy, sz, yaw=0.0):
    c, s = math.cos(yaw), math.sin(yaw)
    corners = []
    for dz in (0, sz):
        for dx, dy in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
            x, y = dx * sx / 2, dy * sy / 2
            corners.append([cx + x * c - y * s, cy + x * s + y * c, z0 + dz])
    v = np.array(corners)
    quads = [(0, 1, 2, 3), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    tris = [[v[a], v[b], v[c2]] for a, b, c2, d in quads] + [[v[a], v[c2], v[d]] for a, b, c2, d in quads]
    return _orient(tris, v.mean(axis=0))


def spike(base, tip, r):
    """A thin four-sided pyramid from `base` (a point) to `tip`."""
    base, tip = np.asarray(base, float), np.asarray(tip, float)
    d = tip - base
    d /= np.linalg.norm(d)
    u = np.cross(d, [0, 0, 1.0])
    if np.linalg.norm(u) < 1e-6:
        u = np.array([1.0, 0, 0])
    u /= np.linalg.norm(u)
    v = np.cross(d, u)
    ring = [base + r * (math.cos(a) * u + math.sin(a) * v) for a in np.linspace(0, 2 * math.pi, 4, endpoint=False)]
    tris = [[ring[i], ring[(i + 1) % 4], tip] for i in range(4)] + [[ring[0], ring[1], ring[2]], [ring[0], ring[2], ring[3]]]
    return _orient(tris, (base + tip) / 2 * 0.999 + base * 0.001)


def statue_of_liberty(heading_deg=145.0):
    """The copper figure (46 m from her feet to the torch), facing `heading_deg` (from north)."""
    parts = []
    # Robe from the feet to the shoulders, then the neck.
    parts.append((COPPER, lathe([(0, 5.2), (8, 4.6), (18, 3.9), (25, 4.2), (27.5, 3.6), (28.5, 1.5), (30, 1.3)], 16)))
    # Head.
    parts.append((COPPER, lathe([(29.5, 0.6), (30.2, 1.9), (31.6, 2.3), (33.0, 1.9), (33.8, 0.8)], 12)))
    # Crown: seven rays fanning out from the head, toward the front and sides.
    for k in range(7):
        a = math.radians(-75 + k * 25)
        base = np.array([1.8 * math.cos(a), 1.8 * math.sin(a), 32.6])
        tip = base + np.array([3.6 * math.cos(a), 3.6 * math.sin(a), 1.6])
        parts.append((COPPER, spike(base, tip, 0.35)))
    # Raised right arm (her right is our left as we face her: +y here), torch and flame.
    parts.append((COPPER, lathe([(26, 1.2), (39.5, 0.9)], 10, centre_xy=(0.2 - 26 * 0.05, 2.9 - 26 * 0.04), lean=(0.05, 0.04))))
    tx, ty = 0.2 + (39.5 - 26) * 0.05, 2.9 + (39.5 - 26) * 0.04
    parts.append((COPPER, lathe([(39.5, 0.7), (41.5, 1.3), (42.2, 1.4)], 10, centre_xy=(tx, ty))))
    parts.append((GOLD, lathe([(42.2, 1.2), (43.8, 1.0), (46.0, 0.05)], 10, centre_xy=(tx, ty))))
    # Tablet held against the left side.
    parts.append((COPPER, box(0.6, -4.4, 15.5, 2.6, 0.9, 7.0, yaw=0.15)))
    # Turn the whole figure so its front (+x) faces the heading.
    yaw = math.radians(90 - heading_deg)
    c, s = math.cos(yaw), math.sin(yaw)
    out = []
    for col, t in parts:
        t = t.copy()
        x, y = t[..., 0].copy(), t[..., 1].copy()
        t[..., 0], t[..., 1] = x * c - y * s, x * s + y * c
        out.append((col, t))
    return out


# (lon, lat, height of what it stands on above the ground, builder): the figure stands on the
# pedestal's top (OpenStreetMap: 46.9 m).
LANDMARKS = [
    ("Statue of Liberty", -74.04450, 40.68925, 46.9, statue_of_liberty),
]


def add_to(P, build, z0):
    """Add a landmark's solids to a shapes.Pieces, standing at height z0 (local metres)."""
    for col, t in build():
        t = t.copy()
        t[..., 2] += z0
        shapes.tris(P, "roof", t.reshape(-1, 3), col)
