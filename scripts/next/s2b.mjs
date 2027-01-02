// Test3's stunt biplane: a two-seat aerobatic biplane of the Pitts S-2B's shape and size (17 ft 9 in to 18 ft 9 in long, 20 ft
// across, 2 m high, 260 hp), with both cockpits open and flown from the back seat as the real one is. Proportions from
// photographs and the published figures listed in docs/HANDOFF.md ("Stunt biplane").
//
// It is drawn here LEVEL, as it flies, in the playne's own frame (+X left, +Y up, +Z ahead; the origin where the main wheels
// touch the ground), and turned at the very end to sit on its tail wheel, SIT degrees nose up, as it stands on the ground.
//
// Nodes the game animates (src/game/planeView.ts):
//   ailL/R (lower wings), ailLU/RU (upper), slaveL/R (the rods between them), elevL/R, rudder
//   wheelL/R/N, prop, propDisc, beacon; stick, throttle, pedalL/R in the back cockpit
import { toCreasedNormals } from "three/addons/utils/BufferGeometryUtils.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { inPlace, layOn } from "./atlas.mjs";
import { SPOTS, IN_SPOTS, finish, spotAt, wheel } from "./mil.mjs";
import { shapes } from "./shapes.mjs";
import { SIT } from "../../src/sim/biplane.ts";
import { writeFileSync } from "node:fs";
import { join } from "node:path";

const view = (x, y, w, h, h0, v0, k, down) => ({ x, y, w, h, h0, v0, k, down });
const KB = 345, KW = 330, Z0 = 1.14;
const OUT = {
  size: [2048, 2048],
  sideL: view(0, 0, 1840, 336, Z0, 1.62, KB), sideR: view(0, 338, 1840, 336, Z0, 1.62, KB),
  top: view(0, 676, 1840, 142, Z0, 0, KB, true), bot: view(0, 820, 1840, 142, Z0, 0, KB, true),
  uT: view(0, 964, 464, 1016, 0.44, 0, KW, true), uB: view(466, 964, 464, 1016, 0.44, 0, KW, true),
  lT: view(932, 964, 344, 970, -0.27, 0, KW, true), lB: view(1278, 964, 344, 970, -0.27, 0, KW, true),
  tail: view(1624, 964, 270, 266, -3.1, 0, 205, true), strut: { x: 1896, y: 964, w: 150, h: 266 }, fin: view(1624, 1232, 378, 266, -2.94, 2.0, 262),
  pant: view(1624, 1500, 400, 150, 0.33, 0.36, 400), leg: { x: 1624, y: 1652, w: 190, h: 112 }, hub: { x: 1816, y: 1652, w: 100, h: 100 }, tread: { x: 1918, y: 1652, w: 100, h: 60 },
  spin: { x: 1624, y: 1766, w: 128, h: 128 }, pad: { x: 1754, y: 1766, w: 128, h: 128 }, face: { x: 1624, y: 1896, w: 148, h: 148 }, blade: { x: 1884, y: 1766, w: 60, h: 260 },
  swatches: { x: 1844, y: 0, step: 34, cols: 5 },
};
// (w x h of the panel's picture in metres: 0.68 x 0.36.)
const PK = 1000, PW = 0.68, PH = 0.36, PTOP = 0.215;
const IN = {
  size: [1024, 1024],
  panel: { x: 0, y: 0, w: 680, h: 360 }, seatB: { x: 684, y: 0, w: 170, h: 260 }, seatC: { x: 858, y: 0, w: 164, h: 170 }, strap: { x: 858, y: 174, w: 50, h: 240 }, card: { x: 684, y: 264, w: 170, h: 110 }, map: { x: 912, y: 174, w: 110, h: 150 },
  tray: { x: 0, y: 364, w: 180, h: 260 }, wood: { x: 184, y: 364, w: 180, h: 260 }, wall: { x: 368, y: 378, w: 420, h: 246 }, bulk: { x: 792, y: 418, w: 230, h: 206 }, quad: { x: 912, y: 328, w: 110, h: 86 },
  swatches: { x: 0, y: 630, step: 34, cols: 8 },
};
// The back seat's dials: [across (left +), up, how wide, what].
const GAUGES = [
  [0.172, 0.118, 0.08, "ASI"], [0, 0.132, 0.062, "COMPASS"], [-0.172, 0.118, 0.08, "ALT"], [0.087, 0.062, 0.052, "FUEL"], [-0.087, 0.062, 0.052, "OIL"],
  [0.243, 0.02, 0.07, "G"], [0.158, 0.012, 0.07, "VSI"], [0.0, 0.03, 0.062, "MAP"], [-0.158, 0.012, 0.07, "RPM"], [-0.243, 0.02, 0.07, "CLOCK"],
];

export function buildS2B(ac, kit) {
  const { THREE, V, C, T, RX, RZ, MAT, MATERIALS, part, curve, cylinderBetween, lathe, faceted, asNode } = kit;
  const { indexed, strip, orient, skin, mirror, solid } = shapes(kit);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, t) => a + (b - a) * t, ease = (a, b, v) => { const q = clamp((v - a) / (b - a), 0, 1); return q * q * (3 - 2 * q); }, rad = Math.PI / 180;
  const UP = () => V(0, 1, 0), white = C("#ffffff");
  const X0 = MATERIALS.length;
  const XMAT = { glass: X0, fabric: X0 + 1, display: X0 + 2, skin: X0 + 3, matte: X0 + 3, outside: X0 + 4, inside: X0 + 5, blur: X0 + 6 };
  const two = (name, metallicFactor, roughnessFactor) => ({ name, pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], metallicFactor, roughnessFactor }, doubleSided: true });
  const extraMaterials = [
    { name: "cabinGlass", pbrMetallicRoughness: { baseColorFactor: [0.62, 0.72, 0.74, 0.2], metallicFactor: 0.6, roughnessFactor: 0.05 }, alphaMode: "BLEND", doubleSided: true },
    two("fabric", 0, 0.85), { ...two("display", 0, 1), extensions: { KHR_materials_unlit: {} } }, two("skin", 0.1, 0.35), two("playne", 1, 1), two("cabin", 1, 1),
    { name: "propBlur", pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 0.2], metallicFactor: 0, roughnessFactor: 1 }, alphaMode: "BLEND", doubleSided: true },
  ];
  const nodes = {}, rig = { retractDeg: {}, wheelRadius: {} };
  const cMain = C(ac.livery.body), cTrim = C(ac.livery.stripe), cSteel = C("#9aa1a6"), cWire = C("#b9bec2"), cBlack = C("#17181a"), cFrame = C("#6f8273");
  const out = (n) => spotAt(OUT, SPOTS, n), O_DARK = [out("ink"), out("ink"), out("ink")], O_PAINT = [out("paint"), out("paint"), out("paint")];
  const add = (node, pt) => { (nodes[node] ??= { parts: [] }).parts.push(pt); return pt; };
  const at = (r, h, v) => inPlace(OUT, r, ((r.h0 - h) * r.k) / r.w, ((r.v0 - v) * (r.down ? -1 : 1) * r.k) / r.h, 1);
  const hull = (geo, tex, node = "body") => { const pt = part(geo, XMAT.skin, white); pt.tex = tex; return add(node, pt); };
  const plain = (geo, colour, node = "body", spot = "gloss", opts = {}) => add(node, part(geo, spot === "metal" || spot === "chrome" ? MAT.metal : XMAT.skin, colour, { spot, ...opts }));
  const tube = (a, b, r, colour = cMain, node = "body", spot = "gloss", seg = 10) => plain(cylinderBetween(a, b, r, seg), colour, node, spot);

  // ================================================================ the body
  // [z, half-width, top, bottom, how high it is widest, roundness above and below]
  const body = curve([
    [1.10, 0.2, 1.4, 1.0, 1.2, 2, 2], [1.085, 0.262, 1.462, 0.932, 1.2, 2, 2], [1.05, 0.318, 1.512, 0.86, 1.2, 2, 2.05], [0.98, 0.362, 1.548, 0.795, 1.21, 2, 2.15], [0.86, 0.388, 1.572, 0.742, 1.22, 2.05, 2.3], [0.6, 0.402, 1.59, 0.69, 1.25, 2.1, 2.7], [0.34, 0.4, 1.598, 0.665, 1.28, 2.15, 3.4],
    [0, 0.392, 1.592, 0.655, 1.31, 2.2, 4.4], [-0.4, 0.384, 1.578, 0.652, 1.33, 2.2, 5.5], [-0.9, 0.378, 1.566, 0.658, 1.34, 2.2, 6], [-1.4, 0.366, 1.568, 0.675, 1.34, 2.15, 6], [-1.8, 0.344, 1.582, 0.7, 1.33, 2.1, 6], [-2.2, 0.302, 1.552, 0.738, 1.31, 2, 6],
    [-2.7, 0.232, 1.484, 0.805, 1.28, 2, 5.5], [-3.2, 0.152, 1.414, 0.89, 1.255, 2, 5], [-3.6, 0.084, 1.376, 0.975, 1.245, 2, 4.5], [-3.9, 0.03, 1.36, 1.045, 1.24, 2, 4],
  ]);
  const REAR = { z1: -1.0, z0: -1.72, w: 0.272 }, FRONT = { z1: -0.03, z0: -0.77, w: 0.262 };
  /** Half the width of the cockpit opening at z (0: closed deck). */
  const open = (z) => { for (const o of [REAR, FRONT]) if (z < o.z1 && z > o.z0) { const t = (2 * z - o.z0 - o.z1) / (o.z1 - o.z0); return o.w * (1 - Math.abs(t) ** 3.2) ** (1 / 2.6); } return 0; };
  const bodyY = (x, z, d = 0) => { const [hw, top, , yw, eU] = body(z); return yw + (top - d - yw) * Math.max(0, 1 - (Math.min(1, Math.abs(x) / (hw - d))) ** eU) ** (1 / eU); };
  const underY = (x, z) => { const [hw, , bot, yw, , eL] = body(z); return yw - (yw - bot) * Math.max(0, 1 - Math.min(1, Math.abs(x) / hw) ** eL) ** (1 / eL); };
  const bodyX = (y, z) => { const [hw, top, bot, yw, eU, eL] = body(z); return y > yw ? hw * Math.max(0, 1 - ((y - yw) / (top - yw)) ** eU) ** (1 / eU) : hw * Math.max(0, 1 - ((yw - y) / (yw - bot)) ** eL) ** (1 / eL); };
  const NU = 13, NL = 15;
  /** Round the body at z from one edge of the opening, underneath, to the other. `d`: inside the skin. */
  const ring = (z, d = 0) => {
    const [hw0, top, bot, yw, eU, eL] = body(z), hw = hw0 - d, o = open(z), a0 = Math.acos(clamp(o / hw, 0, 1) ** (eU / 2)), half = [];
    for (let i = 0; i <= NU; i++) { const a = a0 * (1 - i / NU); half.push([hw * Math.cos(a) ** (2 / eU), yw + (top - d - yw) * Math.sin(a) ** (2 / eU)]); }
    if (!o) half[0][0] = 0;
    for (let i = 1; i <= NL; i++) { const a = (i / NL) * (Math.PI / 2); half.push([i === NL ? 0 : hw * Math.cos(a) ** (2 / eL), yw - (yw - bot - d) * Math.sin(a) ** (2 / eL)]); }
    return [...half.map(([x, y]) => V(x, y, z)), ...half.slice(0, -1).reverse().map(([x, y]) => V(-x, y, z))];
  };
  const stations = (a, b) => {
    const zs = new Set(); for (let z = a; z > b; z -= 0.1) zs.add(+z.toFixed(4)); zs.add(b);
    for (const o of [REAR, FRONT]) for (const e of [0, 0.002, 0.008, 0.02, 0.04, 0.07, 0.11, 0.16]) for (const z of [o.z1 - e, o.z0 + e]) zs.add(+z.toFixed(4));
    return [...zs].filter((z) => z <= a && z >= b).sort((p, q) => q - p);
  };
  const bodyTex = (q, c, n) => {
    if (Math.abs(n.z) > 0.93 && c.z > 1) return q.map((p) => inPlace(OUT, OUT.face, 0.5 - p.x / 0.84, 0.5 - (p.y - 1.19) / 0.84));
    return Math.abs(n.y) > 0.8 ? q.map((p) => at(n.y > 0 ? OUT.top : OUT.bot, p.z, Math.abs(p.x))) : q.map((p) => at(c.x > 0 ? OUT.sideL : OUT.sideR, p.z, p.y));
  };
  const outward = (c) => V(c.x, c.y - body(c.z)[3], 0);
  const zsNose = [1.10, 1.085, 1.068, 1.05, 1.02, 0.98, 0.93, 0.86, ...stations(0.8, -3.9)];
  hull(skin((z) => ring(z), zsNose, (c) => (c.z > 1.06 ? V(c.x, c.y - 1.2, 0.4) : outward(c)), { pad: [0, 0] }), bodyTex);
  // The sternpost's back.
  hull(faceted(orient(strip([ring(-3.9).slice(0, NU + NL + 1), ring(-3.9).slice(NU + NL).reverse()]), () => V(0, 0, -1))), () => O_PAINT);
  // The plate behind the spinner.
  plain(new THREE.CircleGeometry(0.205, 40).applyMatrix4(T(0, 1.2, 1.1)), cBlack, "body", "dark");

  // ---------------------------------------------------------------- nose: inlets, scoop, exhausts
  for (const sd of [1, -1]) {
    // The air inlets either side of the spinner: a dark mouth inside a rounded lip.
    const loop = Array.from({ length: 24 }, (_, i) => { const a = (i / 24) * Math.PI * 2, k = (v) => Math.sign(v) * Math.abs(v) ** 0.62; return [0.262 + 0.052 * k(Math.cos(a)), 1.205 + 0.088 * k(Math.sin(a))]; });
    const zf = (x, y) => { let lo = 0.9, hi = 1.1; for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2, [hw, top, bot, yw, eU, eL] = body(m), dy = y - yw, h = dy > 0 ? top - yw : yw - bot, e = dy > 0 ? eU : eL; (Math.abs(x) / hw) ** e + (Math.abs(dy) / h) ** e < 1 ? (lo = m) : (hi = m); } return lo; };
    const P = loop.map(([x, y]) => V(sd * x, y, zf(x, y)));
    plain(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(P, true), 48, 0.0095, 8, true), cTrim);
    const c = P.reduce((s, p) => s.add(p), V(0, 0, 0)).multiplyScalar(1 / P.length), mid = P.map((p) => p.clone().lerp(c, 0.5)); for (const p of mid) p.z = zf(Math.abs(p.x), p.y); c.z = zf(Math.abs(c.x), c.y);
    const up = (p) => p.clone().add(V(0, 0, 0.004)); hull(orient(strip([P, mid, P.map(() => c)].map((r) => r.map(up)), true), () => V(0, 0, 1)), () => O_DARK);
  }
  // The scoop under the nose, and the engine's pipes: two pairs, straight out of the bottom.
  plain(faceted(solid([[0.93, 0.085, 0.045], [0.9, 0.1, 0.06], [0.72, 0.1, 0.05], [0.5, 0.085, 0.012]].map(([z, w, h]) => { const y = underY(0, z); return [[-1, 0.03], [-1, -0.7], [-0.72, -1], [0.72, -1], [1, -0.7], [1, 0.03]].map(([a, b]) => V(a * w, b < 0 ? y + b * h : y + b, z)); }))), cMain);
  hull(faceted(orient(strip([[V(-0.082, 0.765, 0.934), V(0.082, 0.765, 0.934)], [V(-0.082, 0.726, 0.934), V(0.082, 0.726, 0.934)]]), () => V(0, 0, 1))), () => O_DARK);
  const PIPES = []; for (const sd of [1, -1]) for (const z of [0.47, 0.57]) { const a = V(sd * 0.2, underY(0.2, z) + 0.05, z + 0.05), b = V(sd * 0.215, underY(0.2, z) - 0.085, z - 0.06); tube(a, b, 0.024, C("#8d8377"), "body", "metal", 14); const d = b.clone().sub(a).normalize(); hull(orient(new THREE.CircleGeometry(0.0195, 14).applyMatrix4(new THREE.Matrix4().compose(b.clone().addScaledVector(d, 0.0012), new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), d), V(1, 1, 1))), () => d), () => O_DARK); PIPES.push(b); }
  // The engine covers' side: a small hinged oil door's latch is painted; the breather pipe under it is real.
  tube(V(-0.08, underY(0.08, 0.42) + 0.02, 0.44), V(-0.085, underY(0.08, 0.42) - 0.06, 0.4), 0.011, cSteel, "body", "metal", 8);

  // ---------------------------------------------------------------- spinner and propeller
  const PY = 1.2, PZ = 1.17, R = 0.965;
  {
    const prof = Array.from({ length: 15 }, (_, i) => { const t = i / 14; return [0.198 * Math.sqrt(Math.max(0, 1 - t ** 1.75)) * (1 - 0.06 * t), -0.055 + t * 0.345]; });
    const sp = part(new THREE.LatheGeometry([[0.12, -0.056], ...prof].map(([r, y]) => new THREE.Vector2(Math.max(r, 0.0005), y)), 40).applyMatrix4(RX(Math.PI / 2)), XMAT.skin, white); sp.tex = (q, c, n) => (n.z < -0.9 ? O_DARK : q.map((p) => inPlace(OUT, OUT.spin, 0.5 - p.x / 0.41, 0.5 - p.y / 0.41))); sp.own = true; add("prop", sp);
    // Two blades, each a twisted, tapering aerofoil.
    for (let b = 0; b < 2; b++) {
      const rows = [0.1, 0.16, 0.2, 0.26, 0.34, 0.44, 0.56, 0.68, 0.8, 0.88, 0.93, 0.955, R].map((r) => {
        const ch = r < 0.2 ? lerp(0.055, 0.1, (r - 0.1) / 0.1) : r < 0.5 ? lerp(0.1, 0.158, (r - 0.2) / 0.3) : lerp(0.158, 0.125, (r - 0.5) / 0.42), tip = r > 0.86 ? Math.sqrt(Math.max(0.03, 1 - ((r - 0.86) / (R - 0.86 + 0.002)) ** 2)) : 1, th = r < 0.2 ? lerp(0.05, 0.03, (r - 0.1) / 0.1) : lerp(0.03, 0.009, (r - 0.2) / 0.77), tw = Math.atan2(1.05, 2 * Math.PI * r) + 0.02, c = ch * tip;
        return Array.from({ length: 16 }, (_, i) => { const a = (i / 16) * Math.PI * 2, x = (Math.cos(a) * c) / 2 - c * 0.05, z = (Math.sin(a) * th) / 2 * (Math.sin(a) > 0 ? 1.15 : 0.55); return V(x * Math.cos(tw) - z * Math.sin(tw), r, x * Math.sin(tw) + z * Math.cos(tw)).applyMatrix4(RZ(b * Math.PI)); });
      });
      const pt = part(toCreasedNormals(solid(rows), 0.9), XMAT.skin, white); pt.tex = (q, c) => q.map((p) => inPlace(OUT, OUT.blade, 0.5 + p.x / 0.3, 1 - Math.hypot(p.x, p.y) / R)); pt.own = true; add("prop", pt);
    }
    Object.assign(nodes.prop, { translation: [0, PY, PZ], rotation: [0, 0, 0, 1], moving: true });
    nodes.propDisc = { parts: [part(new THREE.RingGeometry(0.2, R, 48, 4), XMAT.blur, (p) => { const r = Math.hypot(p.x, p.y); return r > 0.9 ? C("#f2e3b5") : C("#2a2c30"); }, { noAO: true, noOcclude: true })], translation: [0, PY, PZ + 0.005], rotation: [0, 0, 0, 1], moving: true };
  }

  // ================================================================ wings
  /** An aerofoil: how thick at c (0 front .. 1 back), for a chord of 1. */
  const thick = (c, t) => 5 * t * (0.2969 * Math.sqrt(c) - 0.126 * c - 0.3516 * c * c + 0.2843 * c ** 3 - 0.1036 * c ** 4);
  const CC = [0, 0.004, 0.015, 0.035, 0.07, 0.12, 0.19, 0.28, 0.39, 0.5, 0.6, 0.68];
  const TIP = 0.68, CH = 1.02;
  const wing = (w) => {
    const X = w.half, chordAt = (x) => { const u = clamp((x - (X - TIP)) / TIP, 0, 1); return Math.max(0, 1 - u ** 2.15) ** (1 / 2.15); };
    w.le = (x) => w.z0 - Math.tan(w.sweep * rad) * Math.max(0, x - 0.3) - CH * (1 - chordAt(x)) * 0.42; w.te = (x) => w.z0 - Math.tan(w.sweep * rad) * Math.max(0, x - 0.3) - CH + CH * (1 - chordAt(x)) * 0.58 + (w.cut ?? 0) * (1 - ease(0.2, 0.44, x));
    w.y = (x) => w.y0 + Math.tan(w.dihedral * rad) * Math.max(0, x - 0.36);
    w.at = (x, z, top) => { const a = w.le(x), ch = Math.max(a - w.te(x), 1e-5), full = CH * Math.max(0, chordAt(x)), c = clamp((a - z) / ch, 0, 1), cam = w.camber * 4 * c * (1 - c) * full; return w.y(x) + cam + (top ? 1 : -1) * Math.min(full, ch * 1.15) * thick(c, w.t); };
    return w;
  };
  // The top wing is swept back and flat across; the bottom one is straight and rises a little to its tips, and sits further back.
  const UPPER = wing({ half: 3.05, z0: 0.43, y0: 1.925, sweep: 6.7, dihedral: 0, camber: 0.016, t: 0.12, cut: 0.2, T: "uT", B: "uB", ail: [1.28, 2.5] });
  const LOWER = wing({ half: 2.9, z0: -0.285, y0: 0.752, sweep: 0, dihedral: 2.6, camber: 0.004, t: 0.12, T: "lT", B: "lB", ail: [1.28, 2.42] });
  const HC = 0.755; // where the ailerons hinge, along the chord
  const GAPX = 0.008, TMAX = 20;
  for (const w of [UPPER, LOWER]) {
    const tex = (q, c, n) => (Math.abs(n.x) > 0.9 || (n.z < -0.9 && Math.abs(n.y) < 0.3) ? O_PAINT : q.map((p) => at(n.y > 0 ? OUT[w.T] : OUT[w.B], p.z, Math.abs(p.x))));
    /** One slice across the wing: back along the top, round the front, along the bottom; to `back` of its chord. */
    const section = (x, back) => {
      const le = w.le(x), ch = le - w.te(x), cs = [...CC, ...(back < 1 ? [back] : [0.75, 0.82, 0.89, 0.95, 1])].filter((c) => c <= back + 1e-9), P = (c, top) => { const z = le - ch * c; if (w === LOWER && x < 0.301) { const y = c === 1 ? w.y(x) : w.at(0.36, z, top); return V(bodyX(y, z) - 0.008, y, z); } return V(x, c === 1 ? (w.at(x, z, true) + w.at(x, z, false)) / 2 : w.at(x, z, top), z); };
      return [...[...cs].reverse().map((c) => P(c, true)), ...cs.slice(1).map((c) => P(c, false))];
    };
    const xs0 = w === UPPER ? 0 : 0.3, [a0, a1] = w.ail, tipXs = Array.from({ length: 13 }, (_, i) => w.half - TIP + TIP * Math.sin((i / 12) * Math.PI / 2)).map((x, i) => (i === 12 ? w.half - 0.0006 : x));
    const range = (a, b) => { const n = Math.max(1, Math.round((b - a) / 0.16)); return Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n); };
    const inner = [...new Set([...(w === UPPER ? [0, 0.1, 0.2, 0.225, 0.25, 0.275, 0.3, 0.325, 0.35, 0.375, 0.4, 0.42, 0.44] : [0.3, 0.44]), ...range(0.5, a0 - GAPX)])], outerXs = [a1 + GAPX, ...tipXs.filter((x) => x > a1 + 0.03)];
    if (outerXs[0] < w.half - TIP) outerXs.splice(1, 0); // (the aileron ends where the tip begins to curve)
    const inX = w === LOWER ? 0.36 : 0, face = (c) => V(0, c.y - (w.at(Math.max(inX, Math.abs(c.x)), c.z, true) + w.at(Math.max(inX, Math.abs(c.x)), c.z, false)) / 2, c.z > w.le(Math.abs(c.x)) - 0.03 ? 0.4 : 0), faceAt = (x, back, back2, dir) => { const s = section(x, back), cap = back2 ? s.filter((p) => w.le(x) - p.z >= (w.le(x) - w.te(x)) * back2 - 1e-6) : s; return [cap, dir]; };
    const both = (g, t = tex) => { const m = mirror(g); hull(g, t); hull(m, t); };
    const wall = (ps, dir) => { const c = ps.reduce((s, p) => s.add(p), V(0, 0, 0)).multiplyScalar(1 / ps.length); both(faceted(orient(strip([ps, ps.map(() => c)], true), () => dir)), () => O_PAINT); };
    both(skin((x) => section(x, 1), inner, face, { pad: [0, 0.02] }));
    both(skin((x) => section(x, HC), range(a0 - GAPX, a1 + GAPX), face, { pad: [0.02, 0.02] }));
    both(skin((x) => section(x, 1), outerXs, face, { pad: [0.02, 0] }));
    // The ends of the cut for the aileron, and the spar's face behind it.
    for (const [x, d] of [[a0 - GAPX, V(1, 0, 0)], [a1 + GAPX, V(-1, 0, 0)]]) { const s = section(x, 1), z = w.le(x) - (w.le(x) - w.te(x)) * (HC - 0.0); wall([...s.filter((p) => p.z < z - 1e-6), V(x, w.at(x, z, false), z), V(x, w.at(x, z, true), z)].sort((p, q) => Math.atan2(p.y - w.y(x), p.z - z + 0.1) - Math.atan2(q.y - w.y(x), q.z - z + 0.1)), d); }
    both(faceted(orient(strip(range(a0 - GAPX, a1 + GAPX).map((x) => { const z = w.le(x) - (w.le(x) - w.te(x)) * HC; return [V(x, w.at(x, z, true), z), V(x, w.at(x, z, false), z)]; })), () => V(0, 0, -1))), () => O_PAINT);
    // The aileron: its front is a half round that turns inside the gap.
    const A = (x) => {
      const le = w.le(x), ch = le - w.te(x), zh = le - ch * (HC + 0.022), hT = w.at(x, zh, true), hB = w.at(x, zh, false), r = (hT - hB) / 2 - 0.0015, yc = (hT + hB) / 2, pts = [];
      for (const c of [1, 0.95, 0.9, 0.85, 0.81]) pts.push(V(x, c === 1 ? (w.at(x, le - ch, true) + w.at(x, le - ch, false)) / 2 : w.at(x, le - ch * c, true), le - ch * c));
      for (let i = 0; i <= 6; i++) { const a = Math.PI / 2 - (i / 6) * Math.PI; pts.push(V(x, yc + Math.sin(a) * r, zh - r * 0.72 + Math.cos(a) * r * 0.72)); }
      for (const c of [0.81, 0.85, 0.9, 0.95]) pts.push(V(x, w.at(x, le - ch * c, false), le - ch * c));
      return pts;
    };
    const hingeAt = (x) => { const le = w.le(x), ch = le - w.te(x), zh = le - ch * (HC + 0.022), t = w.at(x, zh, true), b = w.at(x, zh, false); return V(x, (t + b) / 2, zh - ((t - b) / 2) * 0.72); };
    const g = toCreasedNormals(solid(range(a0 + GAPX, a1 - GAPX).map(A)), 0.7), hi = hingeAt(a0), ho = hingeAt(a1), ax = ho.clone().sub(hi).normalize();
    for (const sd of [1, -1]) {
      const gg = sd > 0 ? g.clone() : mirror(g.index ? g : kit.mergeVertices(g, 1e-6)), ps = [(() => { const pt = part(gg, XMAT.skin, white); pt.tex = (q, c, n) => (Math.abs(n.x) > 0.9 ? O_PAINT : q.map((p) => at(n.y > 0 ? OUT[w.T] : OUT[w.B], p.z, Math.abs(p.x)))); return pt; })()];
      if (w === LOWER) {
        // The spade: a small plate on an arm ahead of the hinge, under the wing, that helps the pilot roll it.
        const x = 1.62, h = hingeAt(x), b = V(x, w.at(x, h.z - 0.07, false) + 0.006, h.z - 0.07), e = V(x, h.y - 0.2, h.z + 0.11), pl = (geo, colour, spot) => ps.push(part(geo, XMAT.skin, colour, { spot })), m = (v) => V(v.x * sd, v.y, v.z);
        pl(cylinderBetween(m(b), m(e), 0.009, 8), cBlack, "gloss"); pl(new RoundedBoxGeometry(0.25, 0.007, 0.15, 2, 0.003).applyMatrix4(T(x * sd, e.y - 0.004, e.z + 0.05)), cTrim, "gloss");
      }
      const piv = hi.clone(), X = ax.clone(); if (sd < 0) { piv.x *= -1; X.y *= -1; X.z *= -1; }
      nodes[`ail${sd > 0 ? "L" : "R"}${w === UPPER ? "U" : ""}`] = asNode(ps, piv, X, V(0, 1, 0), { moving: true });
    }
    w.hingeAt = hingeAt;
  }

  // ---------------------------------------------------------------- the struts between the wings
  const SX = 2.02, spar = (w, x, c) => w.le(x) - (w.le(x) - w.te(x)) * c, pt3 = (w, x, c, top) => { const z = spar(w, x, c); return V(x, w.at(x, z, top), z); };
  {
    // One each side: wide where it meets the wings, narrow in the middle.
    const yl = LOWER.y(SX) + 0.03, yu = UPPER.y(SX) - 0.03, zl = [spar(LOWER, SX, 0.13), spar(LOWER, SX, 0.72)], zu = [spar(UPPER, SX, 0.13), spar(UPPER, SX, 0.72)];
    const row = (v) => { const y = lerp(yl, yu, v), k = Math.abs(2 * v - 1), w = lerp(0.088, 0.5 * (zl[0] - zl[1]), k ** 3.1), zc = lerp((zl[0] + zl[1]) / 2, (zu[0] + zu[1]) / 2, v), th = 0.02; return Array.from({ length: 20 }, (_, i) => { const a = (i / 20) * Math.PI * 2; return V(SX + Math.sin(a) * th * (0.55 + 0.45 * Math.abs(Math.sin(a))), y, zc + Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** 0.8 * w); }); };
    const g = toCreasedNormals(solid(Array.from({ length: 29 }, (_, i) => row(i / 28))), 0.8), tex = (q) => q.map((p) => inPlace(OUT, OUT.strut, (zu[0] + 0.02 - p.z) / 1.22, (yu - p.y) / (yu - yl)));
    hull(g.clone(), tex); hull(mirror(kit.mergeVertices(g, 1e-6)), tex);
  }
  // The rods that make the top and bottom ailerons move together (planeView.ts lifts them with the ailerons).
  const SLX = 2.16, ARM = 0.1; rig.slave = { arm: ARM };
  for (const sd of [1, -1]) {
    const lo = LOWER.hingeAt(SLX).add(V(0, 0, -ARM)), hi = UPPER.hingeAt(SLX).add(V(0, 0, -ARM)); lo.y = LOWER.at(SLX, lo.z, true) - 0.006; hi.y = UPPER.at(SLX, hi.z, false) + 0.006; lo.x *= sd; hi.x *= sd;
    const d = hi.clone().sub(lo).normalize(), ps = [part(cylinderBetween(lo.clone().addScaledVector(d, 0.03), hi.clone().addScaledVector(d, -0.03), 0.0125, 12), XMAT.skin, cBlack, { spot: "gloss" })];
    for (const [p, k] of [[lo, 1], [hi, -1]]) { ps.push(part(cylinderBetween(p, p.clone().addScaledVector(d, 0.05 * k), 0.007, 8), MAT.metal, cSteel, { spot: "metal" })); }
    nodes[sd > 0 ? "slaveL" : "slaveR"] = asNode(ps, lo, V(1, 0, 0), V(0, 1, 0), { moving: true });
  }
  // Flying wires (from the body's bottom edge up to the top of the strut) and landing wires (from the cabane down to its foot), in pairs.
  const wire = (a, b, r = 0.0042) => { const e = b.clone().sub(a).normalize().multiplyScalar(0.006); tube(a.clone().add(e), b.clone().sub(e), r, cWire, "body", "chrome", 6); for (const [p, q] of [[a, b], [b, a]]) { const d = q.clone().sub(p).normalize(); tube(p.clone().addScaledVector(d, 0.0), p.clone().addScaledVector(d, 0.075), r * 1.9, cSteel, "body", "metal", 8); } };
  const CAB = [{ c: spar(UPPER, 0.3, 0.16), feet: [0.28, -0.16] }, { c: spar(UPPER, 0.3, 0.66), feet: [-0.36, -0.2] }];
  const CX = 0.3;
  for (const sd of [1, -1]) {
    const s = (v) => V(v.x * sd, v.y, v.z), low = (z) => V(0.372, 0.735, z);
    const fly = [[low(-0.02), pt3(UPPER, SX - 0.035, 0.17, false)], [low(-0.09), pt3(UPPER, SX - 0.035, 0.22, false)]], land = [[pt3(UPPER, CX + 0.02, 0.34, false), pt3(LOWER, SX - 0.035, 0.18, true)], [pt3(UPPER, CX + 0.02, 0.4, false), pt3(LOWER, SX - 0.035, 0.23, true)]];
    for (const [a, b] of [...fly, ...land]) wire(s(a), s(b));
    // Where they cross, a wooden javelin holds them still.
    const x = 1.2, on = ([a, b]) => a.clone().lerp(b, (x - a.x) / (b.x - a.x)), all = [...fly, ...land].map(on), zc = all.reduce((t, p) => t + p.z, 0) / 4; let yc = 0; { let lo = 0.6, hi = 1.9; const gapY = (xx) => { const P = ([a, b]) => a.clone().lerp(b, (xx - a.x) / (b.x - a.x)).y; return P(fly[0]) - P(land[0]); }; for (let i = 0; i < 30; i++) { const m = (lo + hi) / 2; gapY(m) < 0 ? (lo = m) : (hi = m); } const P = ([a, b]) => a.clone().lerp(b, (lo - a.x) / (b.x - a.x)); const c = [...fly, ...land].map(P).reduce((t, p) => t.add(p), V(0, 0, 0)).multiplyScalar(0.25); yc = c; }
    plain(new THREE.LatheGeometry([[0.001, -0.36], [0.006, -0.35], [0.012, -0.25], [0.0135, 0], [0.012, 0.18], [0.007, 0.25], [0.001, 0.26]].map(([r, y]) => new THREE.Vector2(r, y)), 12).applyMatrix4(RX(Math.PI / 2)).applyMatrix4(T(yc.x * sd, yc.y, yc.z)), C("#f4f1e8"));
    void zc;
  }
  // The cabane: two Vs of steel tube each side that hold the top wing over the body.
  for (const sd of [1, -1]) for (const q of CAB) {
    const top = V(sd * CX, UPPER.at(CX, q.c, false) + 0.012, q.c); for (const z of q.feet) { const x = 0.315, f = V(sd * x, bodyY(x, z) - 0.012, z); tube(f, top, 0.0165, cMain, "body", "gloss", 12); plain(new THREE.SphereGeometry(0.024, 12, 8).applyMatrix4(new THREE.Matrix4().makeTranslation(f.x, f.y + 0.006, f.z)), cMain); }
    plain(new RoundedBoxGeometry(0.05, 0.03, 0.09, 2, 0.01).applyMatrix4(T(top.x, top.y - 0.012, top.z)), cSteel, "body", "metal");
  }
  tube(V(-CX, UPPER.at(CX, CAB[1].c, false) - 0.012, CAB[1].c), V(CX, UPPER.at(CX, CAB[1].c, false) - 0.012, CAB[1].c), 0.009, cSteel, "body", "metal");

  // ================================================================ the tail
  /** A flat surface through rows [[x0, x1], z, half its thickness]; `P` places (across, thickness, z). */
  const plate = (rows, P, rounded) => {
    const vs = [0, 0.006, 0.02, 0.05, 0.12, 0.25, 0.4, 0.55, 0.7, 0.82, 0.9, 0.955, 0.985, 0.996, 1];
    const sheetOf = (k) => rows.map(([x0, x1, z, h]) => vs.map((v) => { const x = lerp(x0, x1, v), e = Math.min(1, Math.sqrt(Math.max(0, x1 - x) / Math.min(0.05, (x1 - x0) * 0.5)), rounded ? Math.sqrt(Math.max(0, x - x0) / Math.min(0.02, (x1 - x0) * 0.5)) : 1); return P(x, k * h * e, z); }));
    return [1, -1].map((k) => [sheetOf(k), k]);
  };
  const HZ = -3.86, TH = 0.021, SY = 1.245;
  const tailTex = (q) => q.map((p) => at(OUT.tail, p.z, Math.abs(p.x))), SPAN = 1.25;
  const sheetsTo = (node, sheets, want, tex, place = null) => { for (const [rows, k] of sheets) { const g = orient(strip(rows), () => want(k)), pt = part(g, XMAT.skin, white); pt.tex = tex; place ? place.push(pt) : add(node, pt); } };
  for (const sd of [1, -1]) {
    const P = (x, h, z) => V(sd * x, SY + h, z);
    // The fixed part: its front edge sweeps back to a round tip.
    const lx = (t) => SPAN * 0.992 * t ** 0.47, rows = [0.0008, 0.006, 0.02, 0.05, 0.1, 0.18, 0.3, 0.44, 0.6, 0.76, 0.9, 1].map((t) => [0.02, Math.max(0.03, lx(t)), lerp(-3.14, HZ + 0.006, t), TH * Math.min(1, (t / 0.03) ** 0.5)]);
    sheetsTo("body", plate(rows, P, false), (k) => V(0, k, 0), tailTex);
    hull(faceted(orient(strip([[P(0.02, TH, HZ + 0.006), P(SPAN * 0.95, TH, HZ + 0.006)], [P(0.02, -TH, HZ + 0.006), P(SPAN * 0.95, -TH, HZ + 0.006)]]), () => V(0, 0, -1))), () => O_PAINT);
    // The elevator: round at the back, cut away in the middle for the rudder.
    const xo = (c) => SPAN * (1 - (c / 0.97) ** 2.1) ** (1 / 2.5), D = 0.5, parts = [], er = [-0.012, 0, 0.05, 0.14, 0.26, 0.4, 0.54, 0.68, 0.8, 0.88, 0.925].map((c) => [0.062 + Math.max(0, c) * 0.3, Math.max(0.07 + Math.max(0, c) * 0.3, xo(Math.max(0, c))), HZ - 0.02 - c * D, c < 0 ? 0.0005 : lerp(TH * 0.92, 0.007, c)]);
    er.push([er.at(-1)[0] + 0.01, Math.max(er.at(-1)[0] + 0.012, xo(0.945)), HZ - 0.02 - 0.932 * D, 0.0005]);
    sheetsTo(null, plate(er, P, true), (k) => V(0, k, 0), tailTex, parts);
    nodes[sd > 0 ? "elevL" : "elevR"] = asNode(parts, V(sd * 0.06, SY, HZ - 0.02), V(1, 0, 0), V(0, 1, 0), { moving: true });
  }
  const FZ = -3.9, finTex = (q) => q.map((p) => at(OUT.fin, p.z, p.y));
  {
    const P = (y, h, z) => V(h, y, z), topF = curve([[-3.9, 1.948], [-3.8, 1.925], [-3.7, 1.872], [-3.55, 1.746], [-3.4, 1.612], [-3.2, 1.492], [-3.0, 1.45]]);
    const zs = [-3.0, -3.06, -3.15, -3.25, -3.35, -3.45, -3.55, -3.65, -3.75, -3.84, -3.895], rows = zs.map((z, i) => [body(z)[1] - 0.03, Math.max(body(z)[1] - 0.02, topF(z)[0]), z, TH * Math.min(1, 0.25 + i * 0.25)]);
    sheetsTo("body", plate(rows, P, false), (k) => V(k, 0, 0), finTex);
    hull(faceted(orient(strip([[V(TH, 1.33, -3.895), V(TH, 1.925, -3.895)], [V(-TH, 1.33, -3.895), V(-TH, 1.925, -3.895)]]), () => V(0, 0, -1))), () => O_PAINT);
    const YM = 1.5, D = 0.385, parts = [], rr = [-0.014, 0, 0.06, 0.16, 0.3, 0.45, 0.6, 0.73, 0.84, 0.91, 0.955, 0.985].map((c) => { const k = (1 - Math.max(0, c) ** 2.7) ** (1 / 2.7), last = c > 0.98; return [YM - 0.452 * k, YM + 0.45 * k, FZ - 0.018 - c * D, c < 0 || last ? 0.0005 : lerp(TH * 0.92, 0.007, c)]; });
    sheetsTo(null, plate(rr, P, true), (k) => V(k, 0, 0), finTex, parts);
    nodes.rudder = asNode(parts, V(0, 1.05, FZ - 0.018), V(0, 1, 0), V(-1, 0, 0), { moving: true });
  }
  for (const sd of [1, -1]) for (const z of [-3.62, -3.8]) { wire(V(sd * 0.8, SY + 0.015, z), V(sd * 0.012, 1.76 - (z + 3.8) * -0.35, z), 0.003); wire(V(sd * 0.8, SY - 0.015, z), V(sd * bodyX(1.05 - (z + 3.8) * 0.2, z) * 0.8, 1.055 - (z + 3.8) * 0.3, z), 0.003); }

  // ================================================================ the wheels
  const MR = 0.18, MX = 0.77;
  const level = new THREE.Matrix4().makeTranslation(0, MR, 0).multiply(RX(-SIT * rad)).multiply(new THREE.Matrix4().makeTranslation(0, -MR, 0)); // level -> standing on its tail wheel
  const toLevel = level.clone().invert();
  for (const sd of [1, -1]) {
    const ax = V(sd * MX, MR, 0), n = sd > 0 ? "wheelL" : "wheelR";
    const tyre = part(lathe([[0.066, -0.055], [0.1, -0.062], [0.14, -0.064], [0.168, -0.05], [MR - 0.002, -0.022], [MR, 0], [MR - 0.002, 0.022], [0.168, 0.05], [0.14, 0.064], [0.1, 0.062], [0.066, 0.055]], 36).applyMatrix4(new THREE.Matrix4().makeRotationY(Math.PI / 2)), MAT.rubber, white); wheel(tyre, OUT, MR, 0.085);
    const hub = part(lathe([[0.001, -0.046], [0.04, -0.05], [0.075, -0.044], [0.082, -0.03], [0.082, 0.03], [0.075, 0.044], [0.04, 0.05], [0.001, 0.046]], 24).applyMatrix4(new THREE.Matrix4().makeRotationY(Math.PI / 2)), MAT.metal, white); wheel(hub, OUT, 0.3, 0.085);
    nodes[n] = { parts: [tyre, hub], translation: ax.toArray(), rotation: [0, 0, 0, 1], moving: true }; rig.wheelRadius[n] = MR;
    // The teardrop over it, open underneath where the wheel comes out.
    const pant = curve([[0.3, 0.004, 0.235, 0.215], [0.285, 0.045, 0.282, 0.165], [0.25, 0.078, 0.318, 0.128], [0.19, 0.1, 0.345, 0.1], [0.1, 0.114, 0.36, 0.088], [0, 0.117, 0.362, 0.084], [-0.14, 0.108, 0.349, 0.09], [-0.3, 0.083, 0.318, 0.108], [-0.46, 0.05, 0.276, 0.134], [-0.58, 0.022, 0.24, 0.158], [-0.65, 0.003, 0.212, 0.184]]);
    const SLOT = 0.145, slot = (z) => (Math.abs(z) < SLOT ? 0.078 * (1 - Math.abs(z / SLOT) ** 4) ** 0.25 : 0), N = 26;
    const row = (z) => { const [w, t, b] = pant(z), yc = (t + b) / 2, h = (t - b) / 2, o = slot(z), a0 = Math.asin(clamp(o / w, 0, 0.95)); return Array.from({ length: N + 1 }, (_, i) => { const a = lerp(a0, Math.PI * 2 - a0, i / N); return V(sd * MX + Math.sin(a) * w, yc - Math.cos(a) * h, z); }); };
    const zs = [0.3, 0.295, 0.285, 0.27, 0.25, 0.22, 0.19, 0.16, 0.1451, 0.1449, 0.142, 0.135, 0.12, 0.09, 0.05, 0, -0.05, -0.09, -0.12, -0.135, -0.142, -0.1449, -0.1451, -0.2, -0.28, -0.37, -0.46, -0.53, -0.58, -0.62, -0.65];
    hull(skin(row, zs, (c) => V(c.x - sd * MX, c.y - 0.22, 0), { pad: [0, 0] }), (q) => q.map((p) => at(OUT.pant, p.z, p.y)));
    // The leg: two steel tubes in a V with cloth between them, from the body's bottom edge out to the axle.
    const F = V(sd * 0.335, 0.7, 0.2), B = V(sd * 0.335, 0.7, -0.36), E = V(sd * 0.668, 0.262, 0.03), E2 = V(sd * 0.668, 0.262, -0.05);
    const nrm = B.clone().sub(F).cross(E.clone().sub(F)).normalize().multiplyScalar(0.011), fl = (k) => [[F, B], [F.clone().lerp(E, 0.5), B.clone().lerp(E2, 0.5)], [E, E2]].map((r) => Array.from({ length: 5 }, (_, i) => r[0].clone().lerp(r[1], i / 4).addScaledVector(nrm, k)));
    for (const k of [1, -1]) hull(orient(strip(fl(k)), () => nrm.clone().multiplyScalar(k)), (q) => q.map((p) => inPlace(OUT, OUT.leg, (0.22 - p.z) / 0.6, (0.7 - p.y) / 0.45)));
    tube(F.clone().add(V(0, 0.03, 0)), E, 0.0175, cMain, "body", "gloss", 12); tube(B.clone().add(V(0, 0.03, 0)), E2, 0.0155, cMain, "body", "gloss", 12); plain(new THREE.SphereGeometry(0.034, 14, 10).applyMatrix4(new THREE.Matrix4().makeScale(1, 1, 1.9)).applyMatrix4(T(E.x, E.y, -0.01)), cMain);
    tube(V(sd * 0.64, 0.2, 0), V(sd * (MX - 0.01), MR, 0), 0.017, cSteel, "body", "metal"); tube(E.clone().setZ(0), V(sd * 0.655, 0.195, 0), 0.02, cSteel, "body", "metal");
    // The springs: a bar from each axle to the middle, wrapped in rubber cord.
    tube(V(sd * 0.655, 0.205, 0), V(sd * 0.05, 0.43, 0), 0.0135, cMain, "body", "gloss", 12); tube(V(sd * 0.05, 0.43, 0), V(sd * 0.2, underY(0.2, 0.0) + 0.02, 0.13), 0.011, cMain, "body", "gloss", 10); tube(V(sd * 0.05, 0.43, 0), V(sd * 0.2, underY(0.2, -0.2) + 0.02, -0.16), 0.011, cMain, "body", "gloss", 10);
  }
  plain(new RoundedBoxGeometry(0.15, 0.05, 0.05, 2, 0.02).applyMatrix4(T(0, 0.43, 0)), cMain);
  for (const sd of [1, -1]) { const a = V(sd * 0.085, 0.445, 0), b = V(sd * 0.235, 0.39, 0); for (let i = 0; i < 9; i++) { const c = a.clone().lerp(b, i / 8), d = b.clone().sub(a).normalize(); plain(new THREE.TorusGeometry(0.021, 0.0075, 7, 14).applyMatrix4(new THREE.Matrix4().compose(c, new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), d), V(1, 1, 1))), C("#2b2b2d"), "body", "rubber"); } }
  // The tail wheel on its flat spring, steered by the rudder through two small coil springs.
  {
    const TR = 0.075, c = V(0, TR, -4.1).applyMatrix4(toLevel), fork = V(0, c.y + 0.05, c.z + 0.085), leaf = [V(0, underY(0, -3.5) - 0.012, -3.48), V(0, underY(0, -3.72) - 0.014, -3.72), V(0, lerp(fork.y, 1.0, 0.45), -3.9), fork.clone().add(V(0, 0.02, 0.01))];
    const cv = new THREE.CatmullRomCurve3(leaf), rows = Array.from({ length: 13 }, (_, i) => { const p = cv.getPoint(i / 12), t = cv.getTangent(i / 12), n = V(0, t.z, -t.y).normalize(), w = lerp(0.026, 0.017, i / 12); return [[-w, 0.004], [w, 0.004], [w, -0.004], [-w, -0.004]].map(([x, h]) => p.clone().add(V(x, 0, 0)).addScaledVector(n, h)); });
    plain(faceted(solid(rows)), C("#3b3f43"), "body", "satin"); plain(new RoundedBoxGeometry(0.07, 0.03, 0.05, 2, 0.008).applyMatrix4(T(0, underY(0, -3.52) - 0.012, -3.52)), cSteel, "body", "metal");
    tube(fork.clone().add(V(0, 0.03, 0)), fork.clone().add(V(0, -0.02, 0)), 0.017, cSteel, "body", "metal", 12);
    for (const sx of [1, -1]) { tube(fork.clone().add(V(sx * 0.03, -0.005, 0)), V(sx * 0.03, c.y, c.z), 0.0075, cSteel, "body", "metal", 8); tube(fork.clone().add(V(sx * 0.055, 0.01, 0.0)), V(sx * 0.052, 1.06, FZ - 0.05), 0.0055, cSteel, "body", "metal", 7); }
    tube(V(-0.034, c.y, c.z), V(0.034, c.y, c.z), 0.008, cSteel, "body", "metal", 8); tube(fork.clone().add(V(-0.06, 0.01, 0)), fork.clone().add(V(0.06, 0.01, 0)), 0.006, cSteel, "body", "metal", 7);
    const pt = part(lathe([[0.03, -0.019], [0.055, -0.021], [0.07, -0.014], [TR, 0], [0.07, 0.014], [0.055, 0.021], [0.03, 0.019]], 28).applyMatrix4(new THREE.Matrix4().makeRotationY(Math.PI / 2)), MAT.rubber, C("#26272a"), { spot: "rubber" }), h = part(new THREE.CylinderGeometry(0.032, 0.032, 0.036, 18).applyMatrix4(RZ(Math.PI / 2)), MAT.metal, C("#c9cdd0"), { spot: "metal" });
    nodes.wheelN = { parts: [pt, h], translation: c.toArray(), rotation: [0, 0, 0, 1], moving: true }; rig.wheelRadius.wheelN = TR;
  }

  // ---------------------------------------------------------------- small things outside
  // The walkway on each lower wing by the body, to climb in by; the lights at the top wing's tips; the cloth's drain eyes are painted.
  for (const sd of [1, -1]) {
    const xs = [0.385, 0.46, 0.54, 0.62], zs = [-0.86, -0.95, -1.05, -1.15, -1.25]; const rows = zs.map((z) => xs.map((x) => V(sd * x, LOWER.at(x, z, true) + 0.0035, z)));
    hull(orient(strip(rows), UP), (q) => q.map((p) => inPlace(OUT, OUT.pad, (Math.abs(p.x) - 0.385) / 0.235, (-0.86 - p.z) / 0.39)));
    const x = UPPER.half - 0.02, z = UPPER.le(x) - 0.02; add("body", part(new THREE.SphereGeometry(1, 12, 8).applyMatrix4(new THREE.Matrix4().makeScale(0.03, 0.018, 0.05)).applyMatrix4(T(sd * x, UPPER.y(x) + 0.004, z)), sd > 0 ? MAT.navRed : MAT.navGreen, white, { noAO: true }));
  }
  add("body", part(new THREE.SphereGeometry(0.016, 10, 8).applyMatrix4(T(0, 1.72, FZ - 0.018 - 0.392)), MAT.white, white, { noAO: true }));
  nodes.body.parts.pop();
  // Two grab handles on the top wing's middle, where the pilot holds on while getting in.
  for (const sd of [1, -1]) { const x = sd * 0.17, z = UPPER.te(0.1) + 0.03; plain(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(x - 0.05, UPPER.at(0.1, z, false) + 0.006, z), V(x - 0.045, UPPER.y0 - 0.055, z - 0.012), V(x + 0.045, UPPER.y0 - 0.055, z - 0.012), V(x + 0.05, UPPER.at(0.1, z, false) + 0.006, z)]), 16, 0.008, 8), cBlack); }

  // ================================================================ the cockpits
  const inn = (n) => spotAt(IN, IN_SPOTS, n), dark3 = [inn("ink"), inn("ink"), inn("ink")];
  const cp = (geo, mat, colour, opts = {}, node = "body") => { const pt = part(geo, mat, colour, { aoStrength: 0.4, ...opts }); pt.cockpit = true; add(node, pt); return pt; };
  const tilt = (x, y, z, rx = 0, ry = 0, rz = 0) => new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), V(1, 1, 1));
  const box = (w, h, d, m) => new THREE.BoxGeometry(w, h, d).applyMatrix4(m), pad = (w, h, d, m, r = 0.02) => new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2.2, h / 2.2, d / 2.2)).applyMatrix4(m);
  const faceOf = (place, m, w, h, face, other = "ink") => { const inv = m.clone().invert(), axis = V(...face).transformDirection(m), o = inn(other); return (q, c, n) => (n.dot(axis) > 0.55 ? q.map((p) => { const l = p.clone().applyMatrix4(inv); return inPlace(IN, IN[place], 0.5 - l.x / w, 0.5 - (face[1] ? l.z : l.y) / h); }) : [o, o, o]); };
  const pipe = (pts, r, colour, spot = "gloss", node = "body", n = 16) => cp(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), n, r, 8), spot === "metal" ? MAT.metal : MAT.dark, colour, { spot }, node), rod = (a, b, r, colour, spot = "gloss", node = "body") => cp(cylinderBetween(a, b, r, 9), spot === "metal" ? MAT.metal : MAT.dark, colour, { spot }, node);
  const BACK = -1.78, AHEAD = 0.33, LIN = 0.016;
  {
    // The inside of the skin: cloth on the sides, closed in front by the firewall and behind by the back wall.
    const pt = cp(skin((z) => ring(z, LIN), stations(AHEAD, BACK), (c) => outward(c).negate(), { pad: [0, 0] }), MAT.dark, white, { noOcclude: true });
    pt.tex = (q, c, n) => (Math.abs(n.x) > 0.5 && c.y > 0.72 ? q.map((p) => inPlace(IN, IN.wall, (AHEAD - p.z) / (AHEAD - BACK), (1.6 - p.y) / 0.9)) : dark3);
    for (const [z, d] of [[AHEAD, -1], [BACK, 1]]) { const r = ring(z, LIN), c = V(0, 1.15, z); cp(faceted(orient(strip([r, r.map(() => c)]), () => V(0, 0, d))), MAT.dark, white, { noOcclude: true }).tex = (q) => q.map((p) => inPlace(IN, IN.bulk, 0.5 - p.x / 0.8, (1.6 - p.y) / 0.95)); }
    // The padded edge round each opening, with its studs.
    for (const o of [REAR, FRONT]) {
      const e = 26, P = []; for (let i = 0; i < 2 * e; i++) { const a = (i / (2 * e)) * Math.PI * 2, t = Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** 0.72 * 0.9995, z = ((o.z0 + o.z1) + t * (o.z1 - o.z0)) / 2, x = Math.sign(Math.sin(a)) * open(z); P.push(V(Math.abs(x) < 0.004 ? 0 : x, bodyY(x, z) - 0.004, z)); }
      const cv = new THREE.CatmullRomCurve3(P, true, "centripetal"); cp(new THREE.TubeGeometry(cv, 96, 0.0155, 9, true), MAT.dark, C("#22262a"), { spot: "leather", noOcclude: true });
      const n = 34; for (let i = 0; i < n; i++) { const p = cv.getPointAt(i / n), q = cv.getPointAt(((i / n) + 0.002) % 1).sub(p).normalize(), s = V(q.z, 0, -q.x).normalize(); if (s.dot(V(p.x, 0, p.z - (o.z0 + o.z1) / 2)) < 0) s.negate(); p.addScaledVector(s, 0.026); p.y = bodyY(p.x, p.z) + 0.001; plain(new THREE.SphereGeometry(0.0045, 6, 4).applyMatrix4(new THREE.Matrix4().makeTranslation(p.x, p.y, p.z)), C("#e8e6df"), "body", "chrome", { noAO: true }); }
    }
  }
  // The steel tube frame seen on both sides, painted green; the orange fuel line; the wooden floor boards down the middle.
  const IX = (y, z, d = 0.032) => bodyX(y, z) - d;
  for (const sd of [1, -1]) {
    const q = (y, z) => V(sd * IX(y, z), y, z), run = (pts, r = 0.0105) => { for (let i = 0; i < pts.length - 1; i++) rod(pts[i], pts[i + 1], r, cFrame); };
    run([q(1.37, 0.3), q(1.37, -0.38), q(1.37, -1.0), q(1.38, -1.74)], 0.0115); run([q(0.73, 0.3), q(0.73, -0.38), q(0.73, -1.0), q(0.76, -1.74)], 0.0115);
    run([q(0.73, 0.02), q(1.37, 0.02)]); run([q(0.73, -0.86), q(1.37, -0.9)]); run([q(1.37, 0.02), q(0.73, -0.86)]); run([q(1.37, -0.9), q(0.75, -1.7)]); run([q(0.76, -1.72), q(1.38, -1.72)]);
  }
  pipe([V(-IX(1.3, -0.1, 0.05), 1.3, 0.1), V(-IX(1.2, -0.7, 0.05), 1.22, -0.75), V(-IX(1.1, -1.1, 0.05), 1.1, -1.15), V(-IX(0.86, -1.4, 0.05), 0.86, -1.45)], 0.013, C("#c9762b"));
  const FLY = 0.722;
  cp(box(0.5, 0.012, 2.0, tilt(0, FLY - 0.006, -0.72)), MAT.dark, white).tex = (q, c, n) => (n.y > 0.5 ? q.map((p) => inPlace(IN, IN.wood, 0.5 - p.x / 0.5, (0.28 - p.z) / 2)) : dark3);

  /** One seat (its hip point at z): a shell leaning back, blue cushions, a five-point belt. */
  const RECL = 15 * rad, HIPY = 1.0;
  const seat = (z, hy) => {
    const B = tilt(0, hy, z, -RECL), on = (x, y, d, rx = 0, rz = 0) => B.clone().multiply(new THREE.Matrix4().compose(V(x, y, d), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, 0, rz)), V(1, 1, 1)));
    cp(pad(0.4, 0.62, 0.014, on(0, 0.2, -0.158), 0.006), XMAT.fabric, C("#b9bdc0"), { spot: "metal" });
    const bk = on(0, 0.19, -0.128), cu = tilt(0, hy - 0.122, z + 0.085, -0.2);
    cp(pad(0.36, 0.56, 0.05, bk, 0.022), XMAT.fabric, white).tex = faceOf("seatB", bk, 0.36, 0.56, [0, 0, 1]);
    cp(pad(0.38, 0.06, 0.4, cu, 0.025), XMAT.fabric, white).tex = faceOf("seatC", cu, 0.38, 0.4, [0, 1, 0]);
    cp(pad(0.41, 0.014, 0.43, tilt(0, hy - 0.157, z + 0.08, -0.2), 0.006), XMAT.fabric, C("#b9bdc0"), { spot: "metal" });
    for (const sx of [-1, 1]) {
      for (const dz of [0.24, -0.1]) rod(V(sx * 0.17, hy - 0.16 + (dz > 0 ? 0.03 : -0.03), z + dz), V(sx * 0.17, FLY, z + dz), 0.009, cFrame);
      cp(pad(0.012, 0.13, 0.34, tilt(sx * 0.2, hy - 0.09, z + 0.03, -0.2), 0.005), XMAT.fabric, C("#b9bdc0"), { spot: "metal" });
      const m = on(sx * 0.08, 0.2, -0.0985); cp(pad(0.046, 0.5, 0.006, m, 0.002), XMAT.fabric, white).tex = faceOf("strap", m, 0.046, 0.5, [0, 0, 1]); cp(pad(0.056, 0.036, 0.012, on(sx * 0.08, 0.04, -0.093), 0.004), MAT.metal, C("#d3d7da"), { spot: "metal" });
      cp(pad(0.15, 0.006, 0.045, tilt(sx * 0.12, hy - 0.087, z + 0.02, -0.2, sx * 0.45), 0.002), XMAT.fabric, C("#2b4b86"), { spot: "fabric" });
    }
    cp(pad(0.06, 0.012, 0.05, tilt(0, hy - 0.081, z + 0.035, -0.2), 0.005), MAT.metal, C("#d3d7da"), { spot: "metal" });
  };
  const HZR = -1.4, HZF = -0.545; seat(HZR, HIPY); seat(HZF, HIPY + 0.015);
  // The pilot's headrest, on the deck behind the seat.
  cp(pad(0.2, 0.1, 0.045, tilt(0, bodyY(0, -1.755) + 0.045, -1.752, -0.3), 0.02), XMAT.fabric, C("#24282c"), { spot: "leather" });

  // ---------------------------------------------------------------- panels
  const frameOf = (C0, lean) => ({ m: (u, v, w = 0) => new THREE.Matrix4().compose(V(u, C0.y + v * Math.cos(lean) + w * Math.sin(lean), C0.z + v * Math.sin(lean) - w * Math.cos(lean)), new THREE.Quaternion().setFromEuler(new THREE.Euler(lean, 0, 0)), V(1, 1, 1)), n: V(0, Math.sin(lean), -Math.cos(lean)), uv: (p) => [p.x, (p.y - C0.y) * Math.cos(lean) + (p.z - C0.z) * Math.sin(lean)] });
  const LIT = { lit: true, noAO: true, noOcclude: true };
  const panel = (C0, lean, only, low) => {
    const F = frameOf(C0, lean), tex = (q, c, n) => (n.dot(F.n) > 0.6 ? q.map((p) => { const [u, v] = F.uv(p); return inPlace(IN, IN.panel, 0.5 - u / PW, (PTOP - v) / PH); }) : dark3);
    const line = []; for (let i = 0; i <= 18; i++) { const u = 0.335 * (1 - i / 9); let v = 0; for (let k = 0; k < 6; k++) { const p = V(0, 0, 0).applyMatrix4(F.m(u, v)); v += bodyY(u, p.z, LIN) - 0.004 - p.y; } line.push([u, v]); }
    const edge = (sd) => { const pts = []; for (const v of [0.06, 0, low]) { const p = V(0, 0, 0).applyMatrix4(F.m(0, v)); pts.push([sd * (bodyX(p.y, p.z) - LIN - 0.003), v]); } return pts; };
    const poly = [...edge(1).reverse(), ...line.filter(([u, v]) => v > 0.07), ...edge(-1)].filter((p, i, a) => i === 0 || Math.hypot(p[0] - a[i - 1][0], p[1] - a[i - 1][1]) > 1e-4);
    const pt = cp(faceted(new THREE.ExtrudeGeometry(new THREE.Shape(poly.map(([u, v]) => new THREE.Vector2(u, v))), { depth: 0.012, bevelEnabled: false }).applyMatrix4(F.m(0, 0, -0.012)).applyMatrix4(new THREE.Matrix4())), MAT.dark, white, {}); pt.tex = tex;
    for (const [u, v, d, name] of GAUGES) {
      if (only && !only.includes(name)) continue;
      const r = d / 2 - 0.0045;
      if (name === "COMPASS") { const g = cp(box(0.05, 0.036, 0.003, F.m(u, v, 0.004)), MAT.dark, white, LIT); g.tex = tex; for (const [w, h, du, dv] of [[0.062, 0.008, 0, 0.022], [0.062, 0.012, 0, -0.024], [0.007, 0.046, 0.0285, 0], [0.007, 0.046, -0.0285, 0]]) cp(box(w, h, 0.014, F.m(u + du, v + dv, 0.006)), MAT.dark, cBlack, { spot: "gloss" }); continue; }
      const dsc = cp(new THREE.CircleGeometry(r, 28).applyMatrix4(new THREE.Matrix4().makeRotationY(Math.PI)).applyMatrix4(F.m(u, v, 0.003)), MAT.dark, white, LIT); dsc.tex = tex;
      cp(new THREE.LatheGeometry([[r, 0], [r + 0.001, 0.005], [r + 0.0028, 0.007], [r + 0.0045, 0.003], [r + 0.0045, -0.006]].map(([a, b]) => new THREE.Vector2(a, b)), 28).applyMatrix4(new THREE.Matrix4().makeRotationX(-Math.PI / 2)).applyMatrix4(F.m(u, v, 0.003)), MAT.dark, cBlack, { spot: "gloss" });
    }
    return { F, tex };
  };
  const PC = V(0, 1.358, -0.945), LEAN = 0.12, { F } = panel(PC, LEAN, null, -0.055);
  panel(V(0, 1.372, 0.06), 0.1, ["ASI", "ALT", "G", "RPM"], -0.06);
  // Under the panel: the card that says what to fly next, clipped to a grey plate; the throttle's friction knob, primer and switches.
  { const m = F.m(0, -0.085, 0.006); cp(pad(0.2, 0.1, 0.006, m, 0.002), MAT.dark, white).tex = faceOf("card", m, 0.2, 0.1, [0, 0, -1]); cp(pad(0.05, 0.014, 0.016, F.m(0, -0.037, 0.012), 0.004), MAT.metal, cSteel, { spot: "metal" }); }
  for (const [u, v, c, r] of [[0.302, -0.02, "#c9302c", 0.011], [0.302, -0.045, "#1f5fb5", 0.011]]) { rod(V(0, 0, 0).applyMatrix4(F.m(u, v, 0)), V(0, 0, 0).applyMatrix4(F.m(u, v, 0.035)), 0.004, cSteel, "metal"); cp(new THREE.CylinderGeometry(r, r * 0.9, 0.014, 16).applyMatrix4(RX(Math.PI / 2)).applyMatrix4(F.m(u, v, 0.04)), MAT.dark, C(c), { spot: "gloss" }); }
  for (const u of [-0.2, -0.225, -0.25]) { const a = V(0, 0, 0).applyMatrix4(F.m(u, -0.034, 0)), b = V(0, 0, 0).applyMatrix4(F.m(u, -0.026, 0.02)); rod(a, b, 0.0028, C("#d9dde0"), "metal"); }

  // ---------------------------------------------------------------- what the pilot holds: these move with the player's controls
  const own = (name, piv, xAxis, build) => { const before = nodes.body.parts.length; build(); const ps = nodes.body.parts.splice(before); nodes[name] = asNode(ps, piv, xAxis, V(0, 1, 0), { moving: true }); };
  const SB = V(0, FLY + 0.03, -1.06), GRIP = V(0, 1.16, -1.085);
  own("stick", SB, V(1, 0, 0), () => {
    pipe([SB.clone().add(V(0, 0.0, 0)), V(0, 0.9, -1.055), V(0, 1.04, -1.07), V(0, 1.09, -1.078)], 0.011, C("#1b1d1f")); cp(new THREE.LatheGeometry([[0.001, -0.06], [0.014, -0.06], [0.0175, -0.045], [0.0155, -0.02], [0.018, 0.01], [0.0175, 0.045], [0.02, 0.06], [0.014, 0.072], [0.001, 0.075]].map(([a, b]) => new THREE.Vector2(a, b)), 16).applyMatrix4(tilt(0, 1.15, -1.085, -0.08)), MAT.dark, cBlack, { spot: "leather" });
    cp(new THREE.CylinderGeometry(0.008, 0.008, 0.008, 12).applyMatrix4(tilt(0, 1.2285, -1.09, -0.08)), MAT.dark, C("#d32a22"), { spot: "gloss" }); // (the smoke button)
  });
  cp(new THREE.LatheGeometry([[0.055, 0], [0.05, 0.02], [0.034, 0.045], [0.016, 0.07]].map(([a, b]) => new THREE.Vector2(a, b)), 18).applyMatrix4(T(0, FLY, -1.06)), MAT.dark, C("#232629"), { spot: "leather" });
  // (The front seat's stick, joined to it under the floor, holds still: nobody is there to see it.)
  { const s = -0.2; pipe([V(0, FLY, s), V(0, 0.92, s), V(0, 1.08, s - 0.02)], 0.011, C("#1b1d1f")); cp(pad(0.034, 0.12, 0.036, tilt(0, 1.13, s - 0.026, -0.08), 0.015), MAT.dark, cBlack, { spot: "leather" }); }
  const TX = IX(1.24, -1.02, 0.05), TP = V(TX, 1.06, -1.0), KNOB = V(TX - 0.018, 1.245, -1.045);
  { const m = tilt(TX + 0.022, 1.1, -1.0); cp(box(0.012, 0.11, 0.2, m), MAT.dark, white).tex = (q, c, n) => (n.x < -0.5 ? q.map((p) => inPlace(IN, IN.quad, 0.5 + (p.z + 1.0) / 0.2, 0.5 - (p.y - 1.1) / 0.11)) : dark3); }
  own("throttle", TP, V(1, 0, 0), () => { rod(TP, KNOB.clone().add(V(0, -0.03, 0.006)), 0.006, cSteel, "metal"); cp(new THREE.LatheGeometry([[0.001, -0.045], [0.012, -0.042], [0.016, -0.01], [0.019, 0.02], [0.014, 0.036], [0.001, 0.04]].map(([a, b]) => new THREE.Vector2(a, b)), 14).applyMatrix4(tilt(KNOB.x, KNOB.y, KNOB.z, -0.2)), MAT.dark, C("#c9302c"), { spot: "gloss" }); });
  rod(TP.clone().add(V(-0.008, 0, 0)), TP.clone().add(V(0.03, 0, 0)), 0.01, cSteel, "metal");
  // The trim wheel's lever lower down, and the map pocket on the other wall.
  rod(V(TX + 0.01, 0.96, -1.2), V(TX - 0.006, 1.05, -1.19), 0.005, cSteel, "metal"); cp(new THREE.SphereGeometry(0.014, 12, 8).applyMatrix4(T(TX - 0.007, 1.058, -1.189)), MAT.dark, C("#2f8f4a"), { spot: "gloss" });
  { const x = -IX(1.14, -1.22, 0.034), m = tilt(x, 1.14, -1.22); cp(pad(0.016, 0.17, 0.13, m, 0.005), XMAT.fabric, white).tex = (q, c, n) => (n.x > 0.5 ? q.map((p) => inPlace(IN, IN.map, 0.5 + (p.z + 1.22) / 0.13, 0.5 - (p.y - 1.14) / 0.17)) : dark3); }
  // Pedals: aluminium heel trays either side of the front seat with a bar above each.
  const PX = 0.262, PEDY = 0.865, PEDZ = -0.5;
  for (const [pz, name] of [[PEDZ, true], [0.255, false]]) for (const sd of [1, -1]) {
    const px = name ? PX : 0.17, m = tilt(sd * px, FLY + 0.01, pz - 0.14); cp(box(0.115, 0.008, 0.38, m), MAT.metal, white).tex = faceOf("tray", m, 0.115, 0.38, [0, 1, 0]);
    const build = () => { const b = V(sd * px, FLY + 0.02, pz + 0.01), t = V(sd * px, PEDY + 0.02, pz); for (const dx of [-0.038, 0.038]) rod(b.clone().add(V(dx, 0, 0)), t.clone().add(V(dx, 0, 0)), 0.006, cBlack); for (const dy of [0, -0.05]) rod(t.clone().add(V(-0.045, dy, 0)), t.clone().add(V(0.045, dy, 0)), 0.0085, cSteel, "metal"); };
    if (name) own(sd > 0 ? "pedalL" : "pedalR", V(sd * px, FLY + 0.02, pz + 0.01), V(1, 0, 0), build); else build();
  }

  // ---------------------------------------------------------------- the two windshields
  const shield = (zf, reach, w, H, lean) => {
    const A = Array.from({ length: 25 }, (_, i) => Math.sin((i / 12 - 1) * Math.PI / 2)), base = (a) => { const x = w * Math.sin(a * 1.35) / Math.sin(1.35), z = zf - reach * (1 - Math.cos(a * 1.35)) / (1 - Math.cos(1.35)); return V(x, bodyY(x, z) + 0.002, z); }, pt = (a, v) => { const b = base(a), h = H * Math.max(0, 1 - Math.abs(a) ** 2.8) ** 0.62; return V(b.x * (1 - 0.2 * v), b.y + h * Math.sin(v * 1.25) / Math.sin(1.25), b.z - lean * v * (0.55 + 0.45 * v) * (1 - 0.45 * Math.abs(a) ** 2)); };
    const rows = [0, 0.25, 0.5, 0.75, 1].map((v) => A.map((a) => pt(a, v))), g = strip(rows); g.computeVertexNormals(); add("body", part(g, XMAT.glass, white, { noAO: true, noOcclude: true }));
    const edge = (ps, r, c = cMain) => plain(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(ps), ps.length * 2, r, 7), c, "body", "gloss", { noOcclude: true });
    edge(rows[0].map((p) => p.clone().add(V(0, 0.002, 0))), 0.0075); edge(rows[4], 0.0055, C("#2a2e32"));
    for (const a of [-0.9, -0.6, -0.3, 0, 0.3, 0.6, 0.9]) { const p = base(a); plain(new THREE.SphereGeometry(0.005, 6, 4).applyMatrix4(T(p.x, p.y + 0.008, p.z + 0.006)), C("#e8e6df"), "body", "chrome", { noAO: true }); }
  };
  shield(0.02, 0.24, 0.27, 0.17, 0.12); shield(-0.84, 0.3, 0.285, 0.25, 0.17);

  // ---------------------------------------------------------------- where the avatar goes (still level: turned below)
  const HIP = V(0, HIPY, HZR);
  nodes.pilot = { parts: [Object.assign(part(new THREE.SphereGeometry(0.008, 4, 3).applyMatrix4(T(0, 1.0, -1.62)), MAT.dark, cBlack, { noAO: true, noOcclude: true }), { cockpit: true })] };
  const marks = { hip: HIP, handL: KNOB.clone().add(V(-0.012, 0.0, -0.01)), handR: GRIP.clone().add(V(0, 0.005, -0.012)), footL: V(PX, PEDY, PEDZ - 0.05), footR: V(-PX, PEDY, PEDZ - 0.05), eye: V(0, 1.765, -1.56), stick: SB, throttle: TP };

  for (const pt of nodes.prop.parts) { layOn(pt, pt.tex); pt.laid = true; } // (in its own space)
  finish(kit, nodes, { OUT, IN, X: XMAT, keep: [XMAT.glass, XMAT.blur, MAT.navRed, MAT.navGreen, MAT.white], insideOf: (pt) => !!pt.cockpit });

  // ================================================================ on its tail wheel
  for (const node of Object.values(nodes)) {
    if (!node.translation && !node.rotation) { for (const pt of node.parts) pt.geo.applyMatrix4(level); continue; }
    const m = level.clone().multiply(new THREE.Matrix4().compose(V(...(node.translation ?? [0, 0, 0])), new THREE.Quaternion(...(node.rotation ?? [0, 0, 0, 1])), V(1, 1, 1))), t = V(0, 0, 0), q = new THREE.Quaternion(); m.decompose(t, q, V(1, 1, 1)); node.translation = t.toArray(); node.rotation = [q.x, q.y, q.z, q.w];
  }
  const g3 = (v) => v.clone().applyMatrix4(level).toArray().map((x) => +x.toFixed(3));
  rig.seat = { hip: g3(marks.hip), rec: +(RECL + SIT * rad).toFixed(3), hands: [g3(marks.handL), g3(marks.handR)], feet: [g3(marks.footL), g3(marks.footR)] };
  rig.eye = g3(marks.eye); rig.fov = 78; rig.eyePitch = 3; /* a little down from its nose: over the panel */ rig.smoke = PIPES.map((p) => g3(p)); rig.sit = SIT;
  const pad0 = V(0.5, LOWER.at(0.5, -1.05, true), -1.05).applyMatrix4(level), te = V(0.56, LOWER.at(0.56, LOWER.te(0.56), true), LOWER.te(0.56)).applyMatrix4(level), sill = V(REAR.w + 0.02, bodyY(REAR.w, -1.35), -1.35).applyMatrix4(level), hold = V(0.17, UPPER.y0 - 0.055, UPPER.te(0.1) + 0.018).applyMatrix4(level), r3 = (v) => v.map((x) => +x.toFixed(3));
  rig.cabin = { door: { kind: "car", parts: [], outside: r3([0.95, te.z - 0.5]), wing: { pad: r3(pad0.toArray()), edge: r3(te.toArray()), sill: r3(sill.toArray()), hold: r3(hold.toArray()), seat: g3(V(0, HIPY - 0.09, HZR + 0.1)) }, path: [r3([0.95, 0, te.z - 0.5, 0]), r3([0.5, pad0.y, pad0.z, 0]), r3([0.3, pad0.y + 0.2, pad0.z - 0.1, 0.2]), r3([0.05, marks.hip.clone().applyMatrix4(level).y - 0.5, marks.hip.clone().applyMatrix4(level).z, 0.6])] }, seats: [{ kind: "pilot", hip: rig.seat.hip, facing: 0, rec: rig.seat.rec }] };
  if (process.env.OUT_DIR) writeFileSync(join(process.env.OUT_DIR, "s2b.json"), JSON.stringify({ id: "s2b", OUT, IN, SPOTS, IN_SPOTS, livery: ac.livery, GAUGES, panel: { k: PK, top: PTOP, h: PH, w: PW }, HC, ail: { U: UPPER.ail, L: LOWER.ail }, U: wingLines(UPPER), L: wingLines(LOWER) }));
  return { nodes, extraMaterials, rig };
  function wingLines(w) { const xs = Array.from({ length: 62 }, (_, i) => (w.half * i) / 61); return { half: w.half, x: xs, le: xs.map((x) => w.le(x)), te: xs.map((x) => w.te(x)) }; }
}
