// Test3's SR-71 Blackbird. Measured from NASA's drawing of the playne from the side and from above
// (TM-104330's figure with fuselage stations), at its own scale: 32.7 m with the nose probe, 16.9 m
// across, 5.6 m high. `s` is the distance back from the nose and `h` the height on the drawing; P()
// turns them into the playne's own frame (+X left, +Y up, +Z ahead, the origin on the ground between
// the main wheels). The order of the parts follows the handbook's breakdown: nose, two canopies, inner
// wing, engine inlets with spikes that move, outer wings, four elevons, two all-moving rudders on stubs,
// three wheels on each main leg. The cockpit's gauges stand where NASA's cockpit photograph has them.
//
// Nodes the game animates (src/game/planeView.ts):
//   spikeL/R          slide aft with speed (rig.spike)
//   elevL/R ailL/R    inboard and outboard elevons; rudderL/R
//   gearL/R/N, wheels, gearDoors; burnerL/R; chute; beacon; canopy, ladder; attBall
import { toCreasedNormals } from "three/addons/utils/BufferGeometryUtils.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { inPlace, layOn } from "./atlas.mjs";
import { SPOTS, IN_SPOTS, finish, spotAt, wheel } from "./mil.mjs";
import { shapes } from "./shapes.mjs";
import { writeFileSync } from "node:fs";
import { join } from "node:path";

const S0 = 20.9, HY = 0.36, Z = (s) => S0 - s, Y = (h) => h - HY, MID = 15.95; // (MID: where the picture of the front half ends)
const K = 118;
const view = (x, y, w, h, s0, v0, k, down) => ({ x, y, w, h, h0: Z(s0), v0, k, down });
const OUT = {
  size: [2048, 2048],
  sideF: view(0, 0, 1920, 262, -0.2, Y(3.8), K), sideR: view(0, 264, 1920, 262, MID - 0.1, Y(3.8), K),
  topF: view(0, 528, 1920, 250, -0.2, 0, K, true), topR: view(0, 780, 1920, 420, MID - 0.1, 0, K, true), bot: view(0, 1202, 2048, 228, -0.2, 0, 63, true),
  nac: { x: 0, y: 1432, w: 820, h: 400 }, wingT: { x: 822, y: 1432, w: 840, h: 256, s0: 17.4, x0: 4.9, k: 69 }, wingB: { x: 0, y: 1834, w: 480, h: 146, s0: 17.4, x0: 4.9, k: 39.5 },
  fin: { x: 822, y: 1690, w: 560, h: 270, s0: 24.0, h0: 6.05, k: 104 }, spike: { x: 482, y: 1834, w: 200, h: 200 }, petal: { x: 684, y: 1834, w: 130, h: 206 }, hot: { x: 1384, y: 1690, w: 200, h: 200 }, bay: { x: 1586, y: 1690, w: 200, h: 200 }, door: { x: 1788, y: 1690, w: 256, h: 128 },
  hub: { x: 1664, y: 1432, w: 128, h: 128 }, tread: { x: 1664, y: 1562, w: 128, h: 64 }, swatches: { x: 1800, y: 1432, step: 34, cols: 5 },
};
const IN = {
  size: [2048, 1024],
  panel: { x: 0, y: 0, w: 1024, h: 588 }, ped: { x: 1026, y: 0, w: 220, h: 440 }, consL: { x: 1248, y: 0, w: 140, h: 780 }, consR: { x: 1390, y: 0, w: 140, h: 780 }, rso: { x: 0, y: 590, w: 700, h: 430 },
  seatB: { x: 1532, y: 0, w: 180, h: 380 }, seatC: { x: 1714, y: 0, w: 180, h: 190 }, head: { x: 1714, y: 192, w: 180, h: 110 }, strap: { x: 1896, y: 0, w: 60, h: 260 }, ball: { x: 1532, y: 382, w: 200, h: 200 },
  wall: { x: 1026, y: 442, w: 220, h: 220 }, floor: { x: 702, y: 590, w: 320, h: 240 }, box: { x: 1026, y: 664, w: 220, h: 220 }, swatches: { x: 1734, y: 382, step: 34, cols: 6 },
};
// The pilot's gauges, from the photograph of the cockpit: [across, down (its pixels), how wide, what].
const GAUGES = [
  [470, 362, 50, "STBY"], [416, 372, 34, "CLOCK"], [372, 470, 62, "MACH"], [308, 494, 44, "TRIM"], [567, 405, 46, "G"], [578, 465, 66, "ALT"], [580, 550, 74, "VSI"], [640, 470, 42, "RPM L"], [688, 470, 42, "RPM R"], [640, 550, 42, "EGT L"], [688, 550, 42, "EGT R"],
  [640, 592, 42, "NOZ L"], [688, 592, 42, "NOZ R"], [592, 640, 42, "SPIKE"], [640, 637, 42, "FF L"], [688, 637, 42, "FF R"], [592, 682, 42, "DOOR"], [640, 682, 42, "OIL L"], [688, 675, 42, "OIL R"], [762, 555, 80, "FUEL"], [752, 612, 44, "HYD A"], [748, 655, 44, "HYD B"], [826, 582, 34, "LOX"],
  [250, 557, 44, "CIT"], [322, 577, 44, "CIP"], [305, 618, 44, "CG"], [352, 618, 44, "N2"], [400, 618, 44, "TEMP"], [345, 702, 34, "PSI"], [378, 700, 34, "CAB"],
];

export function buildSR71(ac, kit) {
  const { THREE, V, C, T, RZ, MAT, MATERIALS, part, curve, cylinderBetween, registration, REGISTRATION, lathe, faceted, asNode } = kit;
  const { indexed, strip, orient, skin, mirror, solid, bend } = shapes(kit);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, t) => a + (b - a) * t, ease = (t) => { const q = clamp(t, 0, 1); return q * q * (3 - 2 * q); };
  const P = (x, h, s) => V(x, h - HY, S0 - s), UP = () => V(0, 1, 0), DOWN = () => V(0, -1, 0);
  const X0 = MATERIALS.length;
  const XMAT = { glass: X0, fabric: X0 + 1, display: X0 + 2, skin: X0 + 3, matte: X0 + 3, outside: X0 + 4, inside: X0 + 5, burner: X0 + 6, core: X0 + 7 };
  const two = (name, metallicFactor, roughnessFactor) => ({ name, pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], metallicFactor, roughnessFactor }, doubleSided: true });
  const extraMaterials = [
    { name: "cabinGlass", pbrMetallicRoughness: { baseColorFactor: [0.3, 0.36, 0.42, 0.3], metallicFactor: 0.8, roughnessFactor: 0.05 }, alphaMode: "BLEND", doubleSided: true },
    two("fabric", 0, 0.85), { ...two("display", 0, 1), extensions: { KHR_materials_unlit: {} } }, two("skin", 0.2, 0.5), two("playne", 1, 1), two("cabin", 1, 1),
    { name: "burner", pbrMetallicRoughness: { baseColorFactor: [0.75, 0.6, 1, 0.38], metallicFactor: 0, roughnessFactor: 1 }, emissiveFactor: [0.75, 0.55, 1], alphaMode: "BLEND", doubleSided: true },
    { name: "burnerCore", pbrMetallicRoughness: { baseColorFactor: [0.6, 0.3, 0.1, 0.34], metallicFactor: 0, roughnessFactor: 1 }, emissiveFactor: [1, 0.5, 0.16], alphaMode: "BLEND", doubleSided: true },
  ];
  const nodes = {}, white = C("#ffffff"), rig = { retractDeg: {}, wheelRadius: {} };
  const cPaint = C(ac.livery.body), cMetal = C("#8b9196"), cRod = C("#e3e6e9");
  const out = (n) => spotAt(OUT, SPOTS, n), O_DARK = [out("ink"), out("ink"), out("ink")];
  const add = (node, pt) => { (nodes[node] ??= { parts: [] }).parts.push(pt); };

  // ---------------------------------------------------------------- where things are on the pictures
  const at = (r, p) => inPlace(OUT, r, ((r.h0 - p.z) * r.k) / r.w, (r.down ? Math.abs(p.x) * r.k : (r.v0 - p.y) * r.k) / r.h, 1);
  const bodyTex = (q, c, n) => { const r = n.y < -0.5 ? OUT.bot : n.y > 0.5 ? (c.z > Z(MID) ? OUT.topF : OUT.topR) : c.z > Z(MID) ? OUT.sideF : OUT.sideR; return q.map((p) => at(r, p)); };
  const plan = (r, p) => inPlace(OUT, r, ((Z(r.s0) - p.z) * r.k) / r.w, ((Math.abs(p.x) - r.x0) * r.k) / r.h, 1);
  const wingTex = (q, c, n) => q.map((p) => plan(n.y < 0 ? OUT.wingB : OUT.wingT, p));
  const finTex = (q) => q.map((p) => inPlace(OUT, OUT.fin, ((Z(OUT.fin.s0) - p.z) * OUT.fin.k) / OUT.fin.w, ((Y(OUT.fin.h0) - p.y) * OUT.fin.k) / OUT.fin.h, 1));
  const hull = (geo, tex = bodyTex) => { const pt = part(geo, XMAT.skin, white); pt.tex = tex; return pt; };
  const pair = (node, geo, tex) => { const other = mirror(geo); add(node, hull(geo, tex)); add(node, hull(other, tex)); };

  // ---------------------------------------------------------------- the lines of the playne
  const TOP = curve([[0, 2.375], [0.5, 2.5], [1, 2.62], [2, 2.82], [3, 2.97], [3.45, 3.035], [4, 3.12], [5, 3.27], [6, 3.385], [7.2, 3.45], [10, 3.45], [18, 3.45], [22, 3.42], [26, 3.38], [28.8, 3.27], [30.2, 3.08], [31.2, 2.9], [31.8, 2.79]]);
  const BOT = curve([[0, 2.36], [0.5, 2.23], [1, 2.15], [2, 2.05], [3.5, 1.97], [9, 1.92], [15.5, 1.87], [24, 1.8], [27, 1.84], [29, 2.09], [30.5, 2.42], [31.8, 2.765]]);
  const EDGE_H = curve([[0, 2.367], [22, 2.37], [26, 2.4], [29, 2.47], [30.5, 2.6], [31.8, 2.777]]);
  const CHINE = curve([[0, 0.012], [0.25, 0.2], [0.5, 0.35], [1, 0.56], [2, 0.9], [3, 1.2], [4, 1.43], [5, 1.62], [6, 1.76], [7, 1.88], [8, 1.94], [9, 1.95], [14.6, 1.95], [15.1, 1.97], [15.6, 2.1], [16.1, 2.375], [17.6, 3.25], [18.6, 3.84], [30, 10.6]]);
  const TE_IN = (x) => (x <= 1 ? 30.45 : x < 2.85 ? lerp(30.4, 29.95, (x - 1) / 1.85) : lerp(29.95, 28.85, (x - 2.85) / 0.62));
  // The engine: its middle and its size [s, x, h, half width, half height].
  const NAC = curve([[17.2, 4.235, 2.485, 0.765, 0.765], [18.5, 4.255, 2.545, 0.79, 0.82], [20, 4.29, 2.605, 0.825, 0.87], [22, 4.335, 2.7, 0.855, 0.91], [24, 4.345, 2.775, 0.86, 0.925], [26, 4.34, 2.82, 0.86, 0.9], [27.2, 4.325, 2.85, 0.84, 0.865], [28.02, 4.3, 2.88, 0.81, 0.835], [28.9, 4.275, 2.915, 0.745, 0.77]]);
  const body = (s) => { const t = TOP(s)[0], b = BOT(s)[0]; return { c: (t + b) / 2, r: (t - b) / 2, e: EDGE_H(s)[0] }; };
  const thickIn = (x, s) => Math.max(0.0025, 0.22 * (1 - Math.exp((-Math.max(0, CHINE(s)[0] - x) * 0.19) / 0.22)) * clamp((TE_IN(x) - s) / 5.5, 0, 1));
  const ANG = Math.PI / 180, HINGE_IN = 28.95, HINGE_OUT = 28.0, WX_IN = 0.99;
  /** How far out the skin of the inner part goes, and how wide its curve up onto the engine is. */
  const reach = (s, up) => {
    const w = CHINE(s)[0]; if (s < 17.3 || s > 28.96) return { w: s > 28.96 ? tailW(s) : w, b: 0 };
    const [xc, hc, rx, ry] = NAC(s), lvl = EDGE_H(s)[0] + (up ? 1 : -1) * thickIn(3.4, s), f0 = Math.asin(clamp((lvl - hc) / ry, -0.9, 0.9)), xn = xc - rx * Math.cos(f0) + (s > 28 ? -0.02 : 0.01);
    return { w: Math.min(w, xn), b: clamp((w - xn) * 0.9, 0, 0.45) * (1 - ease((s - 26.9) / 0.9)), f0, xc, hc, rx, ry };
  };
  const cone = curve([[30.4, 0.46], [31.2, 0.33], [31.8, 0.1]]), tail = (s) => [s <= 30.4 ? lerp(WX_IN, 0.97, clamp((s - 28.9) / 1.5, 0, 1)) : cone(s)[0]];
  const tailW = (s) => tail(s)[0];
  /** One half of the skin at station s: the round body, the hollow curve out to the thin edge, the wing, the curve up the engine. */
  const half = (s, up, from = 0, only = false) => {
    const { c, r, e } = body(s), sg = up ? 1 : -1, th1 = (up ? 35 : lerp(42, 60, clamp(s / 9, 0, 1))) * ANG, R = only ? { w: lerp(3.28, tailW(s), ease((s - HINGE_IN) / 1.3)), b: 0 } : reach(s, up), W = Math.max(R.w, r * 1.12), th0 = from > 0 ? Math.acos(clamp(from / r, 0, 0.99)) : Math.PI / 2;
    const pts = [];
    for (let i = 0; i <= 9; i++) { const a = lerp(th0, th1, i / 9); pts.push([i === 0 && !from ? 0 : r * Math.cos(a), c + sg * r * Math.sin(a)]); }
    const xe = W - R.b, H = (x) => e + sg * thickIn(x, s), p1 = pts[9], xf = Math.min(xe - 0.1 * (xe - p1[0]), r + Math.min(0.62, 0.45 * (W - r))), m = (H(xf + 0.01) - H(xf)) / 0.01, k = -sg * (Math.cos(th1) / Math.sin(th1));
    let xm = (H(xf) - m * xf - p1[1] + k * p1[0]) / (k - m); if (!(xm > p1[0] && xm < xf)) xm = lerp(p1[0], xf, 0.4);
    pts.push(...bend(p1, [xm, H(xf) + m * (xm - xf)], [xf, H(xf)], 7));
    for (let i = 1; i <= 7; i++) { const x = lerp(xf, xe, i / 7); pts.push([x, H(x)]); }
    if (R.b > 0) { const f = R.f0 + sg * 0.5 * (R.b / 0.45), a = [xe, H(xe)], z = [R.xc - (R.rx - 0.012) * Math.cos(f), R.hc + (R.ry - 0.012) * Math.sin(f)]; pts.push(...bend(a, [W, H(W)], z, 7)); }
    else for (let i = 1; i <= 7; i++) pts.push([xe, H(xe)]);
    if (only) { const w = tailW(s), cut = (x) => { for (let i = 1; i < pts.length; i++) if (pts[i][0] >= x) return lerp(pts[i - 1][1], pts[i][1], clamp((x - pts[i - 1][0]) / Math.max(1e-6, pts[i][0] - pts[i - 1][0]), 0, 1)); return pts.at(-1)[1]; }; return Array.from({ length: 25 }, (_, i) => { const x = w * Math.sin((i / 24) * (Math.PI / 2)); return P(x, cut(x), s); }); }
    return pts.map(([x, h]) => P(x, h, s));
  };
  const range = (a, b, step) => { const n = Math.max(1, Math.round((b - a) / step)); return Array.from({ length: n + 1 }, (_, i) => lerp(a, b, i / n)); };

  // ---------------------------------------------------------------- the canopies' opening
  const HOLE0 = 4.1, HOLE1 = 7.12;
  const CAN_W = curve([[3.45, 0.0], [4.0, 0.25], [4.55, 0.5], [5.2, 0.52], [6.5, 0.52], [6.9, 0.46], [7.2, 0.36]]); // half width of the glass and canopies
  const open = (s) => CAN_W(s)[0] - 0.02;
  {
    const fwd = [0, 0.04, 0.1, 0.2, 0.35, 0.55, 0.8, 1.1, 1.5, 2, 2.5, 3, 3.45, 3.8, HOLE0], cock = [HOLE0, 4.25, 4.4, 4.55, 4.75, 5.0, 5.3, 5.6, 5.9, 6.2, 6.5, 6.7, 6.9, HOLE1], aft = [HOLE1, 7.4, ...range(7.8, 14.6, 0.75), 15.1, 15.4, 15.7, MID, 16.3, 16.7, 17.1, 17.45, 17.7, 17.9, 18.1, 18.4, ...range(18.8, 26.8, 0.6), 27.2, 27.6, 28.0, 28.4, 28.7, HINGE_IN];
    for (const up of [true, false]) {
      const want = up ? UP : DOWN;
      if (up) { pair("body", skin((s) => half(s, up), fwd, want, { pad: [0, 0.05] })); pair("body", skin((s) => half(s, up, open(s)), cock, want)); pair("body", skin((s) => half(s, up), aft, want)); }
      else pair("body", skin((s) => half(s, up), [...fwd, ...cock.slice(1), ...aft.slice(1)], want, { pad: [0, 0.05] }));
      pair("body", skin((s) => half(s, up, 0, true), [HINGE_IN, 29.4, 29.9, 30.2, 30.4], want, { pad: [0.05, 0] })), pair("body", skin((s) => half(s, up, 0, true), [30.41, 30.6, 30.8, 31.2, 31.5, 31.8], want));
    }
    { const a = half(30.4, true, 0, true), b = half(30.4, false, 0, true); pair("body", orient(strip([a, b]), () => V(0, 0, -1)), () => O_DARK); }
    // The cone's end, the wing's back edge ahead of the elevon, and its side by the engine's nozzle.
    { const a = half(31.8, true, 0, true), b = half(31.8, false, 0, true).reverse(), g = orient(strip([a, a.map((p, i) => V(p.x, b[b.length - 1 - i].y, p.z))]), () => V(0, 0, -1)); pair("body", g, () => O_DARK); }
    const u = half(HINGE_IN, true), d = half(HINGE_IN, false), xs = range(WX_IN, u.at(-1).x, 0.24), y = (row, x) => { for (let i = 1; i < row.length; i++) if (row[i].x >= x) return lerp(row[i - 1].y, row[i].y, (x - row[i - 1].x) / (row[i].x - row[i - 1].x)); return row.at(-1).y; };
    pair("body", orient(strip(xs.map((x) => [V(x, y(u, x), Z(HINGE_IN)), V(x, y(d, x), Z(HINGE_IN))])), () => V(0, 0, -1)), () => O_DARK);
    pair("body", orient(strip([27.4, 27.8, 28.2, 28.6, HINGE_IN].map((s) => [half(s, true).at(-1), half(s, false).at(-1)])), () => V(1, 0, 0)), () => O_DARK);
    pair("body", orient(strip([HINGE_IN, 29.4, 29.9, 30.2, 30.4].map((s) => [half(s, true, 0, true).at(-1), half(s, false, 0, true).at(-1)])), () => V(1, 0, 0)), () => O_DARK);
  }
  const bodyY = (x, s, up = true) => { const r = half(s, up); for (let i = 1; i < r.length; i++) if (r[i].x >= x && r[i].x > r[i - 1].x) return lerp(r[i - 1].y, r[i].y, (x - r[i - 1].x) / (r[i].x - r[i - 1].x)); return r.at(-1).y; };

  // The probe on the nose, with its little fork of sensors.
  add("body", part(cylinderBetween(P(0, 2.367, 0.12), P(0, 2.35, -0.5), 0.02, 12), MAT.metal, C("#5c6166"))); add("body", part(cylinderBetween(P(0, 2.35, -0.48), P(0, 2.34, -0.93), 0.011, 10), MAT.metal, cMetal));
  add("body", part(cylinderBetween(P(0, 2.36, -0.18), P(0, 2.275, -0.24), 0.007, 6), MAT.metal, cMetal)); add("body", part(cylinderBetween(P(0, 2.278, -0.22), P(0, 2.27, -0.42), 0.008, 6), MAT.metal, cMetal));

  // ---------------------------------------------------------------- the engines
  const ringN = (s, k = 0, n = 56) => { const [xc, hc, rx, ry] = NAC(s), sh = 0.13 * (1 - ease((s - 17.2) / 2.4)); return Array.from({ length: n + 1 }, (_, i) => { const a = -Math.PI + (i / n) * 2 * Math.PI; return P(xc + Math.sin(a) * (rx + k), hc + Math.cos(a) * (ry + k), s - Math.cos(a) * sh); }); }; // (from underneath, up the inner side, over the top)
  const NS = 17.2, NE = 28.02, nacTex = (q, c) => { const a0 = (() => { const [xc, hc] = NAC(S0 - c.z); return Math.atan2(c.x - xc * Math.sign(c.x), c.y - Y(hc)) * Math.sign(c.x); })(); return q.map((p) => { const [xc, hc] = NAC(S0 - p.z); let a = Math.atan2(p.x - xc * Math.sign(c.x), p.y - Y(hc)) * Math.sign(c.x); if (a - a0 > Math.PI) a -= 2 * Math.PI; if (a - a0 < -Math.PI) a += 2 * Math.PI; return inPlace(OUT, OUT.nac, (S0 - p.z - 17.0) / (NE - 17.0 + 0.05), a / (2 * Math.PI) + 0.5); }); };
  const mid = (s) => { const [xc, hc] = NAC(clamp(s, 17.2, 28.9)); return P(xc, hc, s); }, outward = (sg = 1) => (p) => { const m = mid(S0 - p.z); return V((p.x - m.x) * sg, (p.y - m.y) * sg, 0); };
  pair("body", skin((s) => ringN(s), [NS, 17.32, 17.5, 17.8, 18.2, ...range(18.6, 27.4, 0.55), 27.7, NE], outward(), { pad: [0, 0.05] }), nacTex);
  pair("body", orient(strip([ringN(NS), ringN(NS, -0.008).map((p) => p.add(V(0, 0, 0.012))), ringN(NS, -0.02).map((p) => p.add(V(0, 0, 0.008))), ringN(NS, -0.03).map((p) => p.add(V(0, 0, -0.03)))]), () => V(0, 0, 1)), () => O_DARK);
  const duct = [[17.23, -0.03], [17.6, -0.055], [18.2, -0.1], [18.8, -0.16], [19.6, -0.27]];
  pair("body", orient(strip(duct.map(([s, k]) => ringN(s, k))), outward(-1)), () => O_DARK);
  pair("body", orient(strip([ringN(19.6, -0.27), ringN(19.6, -0.27).map(() => mid(19.6))]), () => V(0, 0, 1)), () => O_DARK);
  // The spike: a sharp cone, its shoulder, and the body it slides on. It lies along the inlet's own axis, a little nose-down.
  {
    const tip = P(4.225, 2.355, 15.52), base = P(4.262, 2.56, 19.2), axis = tip.clone().sub(base).normalize();
    const prof = [[0.002, 0], [0.03, 0.12], [0.075, 0.32], [0.17, 0.7], [0.3, 1.18], [0.41, 1.56], [0.475, 1.85], [0.51, 2.1], [0.52, 2.35], [0.505, 2.65], [0.46, 3.0], [0.4, 3.45]];
    for (const [name, sd] of [["spikeL", 1], ["spikeR", -1]]) {
      const ax = V(axis.x * sd, axis.y, axis.z), g = lathe(prof.map(([r, z]) => [r, -z]), 40), m = new THREE.Matrix4().compose(V(0, 0, 0), new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), ax), V(1, 1, 1));
      const tex = (q) => { const L = q.map((p) => p.clone().applyMatrix4(m.clone().invert())), a0 = Math.atan2(L[0].y + L[1].y + L[2].y, L[0].x + L[1].x + L[2].x); return L.map((p) => { let a = Math.atan2(p.y, p.x); if (a - a0 > Math.PI) a -= 2 * Math.PI; if (a - a0 < -Math.PI) a += 2 * Math.PI; return inPlace(OUT, OUT.spike, ((a / (2 * Math.PI)) + 1) % 1, clamp(-p.z / 3.45, 0, 1)); }); };
      const pt = part(g.applyMatrix4(m), MAT.dark, white, { smooth: true }); pt.tex = null;
      pt.spikeTex = tex; nodes[name] = { parts: [pt], translation: [tip.x * sd, tip.y, tip.z], rotation: [0, 0, 0, 1], moving: true };
    }
    rig.spike = { axis: [+(-axis.x).toFixed(4), +(-axis.y).toFixed(4), +(-axis.z).toFixed(4)], travel: 0.66 }; 
  }

  // ---------------------------------------------------------------- the outer wings, blended off the engines
  const EDGE = curve([[17.5, 5.02], [17.9, 5.22], [18.4, 5.44], [19.2, 5.68], [20, 5.86], [21, 6.0], [22, 6.05], [22.8, 6.06], [23.1, 6.13], [23.6, 6.39], [25, 7.13], [26.4, 7.875], [27.1, 8.24], [27.5, 8.41], [27.8, 8.465], [28.0, 8.47]]);
  const EH = curve([[17.5, 2.42], [19, 2.46], [22, 2.55], [25, 2.6], [28, 2.57], [29.3, 2.54]]);
  const TE_OUT = curve([[5.0, 28.9], [5.15, 29.15], [5.4, 29.35], [5.7, 29.27], [6.5, 29.06], [7.5, 28.8], [7.95, 28.66], [8.25, 28.45], [8.42, 28.2], [8.47, 28.02]]);
  const thickOut = (x, s) => Math.max(0.0025, 0.15 * (1 - Math.exp((-Math.max(0, EDGE(s)[0] - x) * 0.17) / 0.15)) * clamp((TE_OUT(x)[0] - s) / 4.6, 0, 1));
  const wingRow = (s, up) => {
    const [xc, hc, rx, ry] = NAC(s), e = EH(s)[0], sg = up ? 1 : -1, H = (x) => e + sg * thickOut(x, s), W = EDGE(s)[0], f0 = Math.asin(clamp((H(xc + rx + 0.1) - hc) / ry, -0.9, 0.9)), xn = xc + rx * Math.cos(f0) - 0.01, b = clamp((W - xn) * 0.75, 0.004, 0.55), f = f0 + sg * 0.55 * (b / 0.55), xs = xn + b;
    const z = [xc + (rx - 0.012) * Math.cos(f), hc + (ry - 0.012) * Math.sin(f)], pts = [z, ...bend(z, [xn, H(xn)], [xs, H(xs)], 8)];
    for (let i = 1; i <= 9; i++) { const x = lerp(xs, W, i / 9); pts.push([x, H(x)]); }
    return pts.map(([x, h]) => P(x, h, s));
  };
  {
    const ss = [17.62, 17.8, 18.05, 18.4, 18.8, 19.3, 20, 20.7, 21.4, 22.1, 22.7, 23.1, 23.6, 24.2, 24.8, 25.4, 26, 26.5, 27, 27.4, 27.7, 27.9, HINGE_OUT];
    for (const up of [true, false]) pair("body", skin((s) => wingRow(s, up), ss, up ? UP : DOWN, { pad: [0, 0] }), wingTex);
    const u = wingRow(HINGE_OUT, true), d = wingRow(HINGE_OUT, false);
    // (Bent round the engine: straight across, it cut a dark slit into the nozzle.)
    const [xc, hc, rx, ry] = NAC(HINGE_OUT), m = u.map((p, i) => { const y = (p.y + d[i].y) / 2; return V(Math.max((p.x + d[i].x) / 2, xc + (rx - 0.012) * Math.sqrt(Math.max(0, 1 - ((y - Y(hc)) / ry) ** 2))), y, p.z); });
    pair("body", orient(strip([u, m, d]), () => V(0, 0, -1)), () => O_DARK);
  }

  // ---------------------------------------------------------------- the elevons
  /** A flap with a round nose about its hinge: x from a to b, thickness `t(x)` at the hinge, its back edge at `te(x)`. */
  const sharp = (g) => toCreasedNormals(g, 0.6), elevon = (name, xs, sH, hH, t, te, tex) => {
    const rm = Math.max(...xs.map(t)), sC = sH + rm + 0.012, rows = xs.map((x) => { const r = Math.max(0.006, t(x) * 0.96), e = Math.max(sC + 0.01, te(x)), pts = []; for (let k = 0; k <= 8; k++) { const a = Math.PI / 2 + (k / 8) * Math.PI; pts.push([sC + Math.cos(a) * r, Math.sin(a) * r]); } for (const f of [0.3, 0.65, 1]) pts.push([lerp(sC, e, f), -Math.max(0.003, r * (1 - f))]); for (const f of [1, 0.65, 0.3]) pts.push([lerp(sC, e, f), Math.max(0.003, r * (1 - f))]); return pts.map(([s, y]) => P(x, hH(x) + y, s)); });
    // (Top and bottom each keep their own shading up to the sharp back edge; shared, it showed as pale saw teeth.)
    const g = sharp(solid(rows, [true, true])), a = P(xs[0], hH(xs[0]), sC), b = P(xs.at(-1), hH(xs.at(-1)), sC);
    for (const sd of [1, -1]) { const q = sd > 0 ? g.clone() : mirror(g), f = (p) => V(p.x * sd, p.y, p.z); nodes[name + (sd > 0 ? "L" : "R")] = asNode([hull(q, tex)], f(a), f(sd > 0 ? b : a).sub(f(sd > 0 ? a : b)), V(0, 1, 0), { moving: true }); }
  };
  elevon("elev", [1.012, 1.3, 1.6, 1.9, 2.2, 2.5, 2.8, 2.9, 3.1, 3.28], HINGE_IN, () => EDGE_H(HINGE_IN)[0], (x) => thickIn(x, HINGE_IN), (x) => TE_IN(x) - 0.02, (q, c, n) => q.map((p) => at(n.y < 0 ? OUT.bot : OUT.topR, p)));
  elevon("ail", [5.16, 5.3, 5.42, 5.7, 6.1, 6.5, 7, 7.5, 7.9, 8.15, 8.3, 8.38], HINGE_OUT, () => EH(HINGE_OUT)[0], (x) => thickOut(x, HINGE_OUT), (x) => TE_OUT(x)[0], wingTex);

  // ---------------------------------------------------------------- the fins: a stub on each engine, all of the rest turns
  const FC = 0.283, finX = (h) => 4.1 - (h - 3.7) * FC, SPLIT_H = 4.02; // (they lean in 15 degrees)
  const LE_F = (h) => 24.1 + (h - 3.7) * 0.978, TE_F = (h) => (h > 4 ? 29.3 - (h - 4) * 0.225 : 28.9 + ((h - 3.7) / 0.3) * 0.4);
  const finRow = (h, le = LE_F(h), te = TE_F(h)) => { const n = V(Math.cos(Math.atan(FC)), Math.sin(Math.atan(FC)), 0), c = te - le, us = [0, 0.03, 0.09, 0.18, 0.3, 0.45, 0.6, 0.75, 0.9, 1], th = (u) => 0.021 * c * Math.sqrt(Math.max(0, 4 * u * (1 - u))) * (0.45 + 0.55 * Math.sqrt(4 * u * (1 - u))) + 0.002; return [...us.map((u) => [u, 1]), ...[...us].reverse().map((u) => [u, -1])].map(([u, sd]) => P(finX(h), h, le + u * c).add(n.clone().multiplyScalar(sd * th(u)))); };
  // (The stub stands on the engine's skin and stops there. Owner, 29 Dec 2026: "From the rear, I can see parts poking through the exhaust": it went on down into the nozzle.)
  const onNac = (p) => { const [xc, hc, rx, ry] = NAC(S0 - p.z); return p.clone().setY(Y(hc + ry * Math.sqrt(Math.max(0, 1 - ((p.x - xc) / rx) ** 2)) - 0.006)); };
  pair("body", solid([finRow(3.7).map(onNac), ...[3.85, SPLIT_H - 0.006].map((h) => finRow(h))], [false, true]), finTex);
  for (const sd of [1, -1]) {
    const g = solid([SPLIT_H + 0.006, 4.4, 5, 5.5, 5.93, 5.985, 6.0].map((h, i) => finRow(h, LE_F(h) + (i > 4 ? (h - 5.93) * 0.6 : 0), TE_F(h))), [true, true]), q = sd > 0 ? g : mirror(g), piv = P(finX(SPLIT_H), SPLIT_H, 27.35);
    nodes["rudder" + (sd > 0 ? "L" : "R")] = asNode([hull(q, finTex)], V(piv.x * sd, piv.y, piv.z), V(-FC * sd, 1, 0).normalize(), V(0, 0, 1), { moving: true });
    add("body", part(cylinderBetween(V(piv.x * sd, piv.y - 0.03, piv.z), V((piv.x - 0.03 * FC) * sd, piv.y + 0.03, piv.z), 0.045, 14), MAT.metal, cMetal));
  }

  // ---------------------------------------------------------------- the nozzles: loose flaps round a hot throat
  {
    const NP = 20, pitch = (2 * Math.PI) / NP, [xc, hc] = NAC(NE), cen = (s) => { const k = NAC(s); return P(k[0], k[1], s); }, ring = (s, k, a) => { const [x, h, rx, ry] = NAC(s); return P(x + Math.sin(a) * (rx + k), h + Math.cos(a) * (ry + k), s); };
    const petTex = (i) => (q) => q.map((p) => { const m = cen(S0 - p.z); let a = Math.atan2(p.x - m.x, p.y - m.y) / pitch - i; while (a > NP / 2) a -= NP; while (a < -NP / 2) a += NP; return inPlace(OUT, OUT.petal, clamp(a, 0, 1), clamp((S0 - p.z - NE) / 0.9, 0, 1)); });
    const parts = [];
    for (let i = 0; i < NP; i++) {
      const rows = [NE - 0.03, 28.25, 28.5, 28.7, 28.88].map((s, j) => { const us = [0.03, 0.27, 0.5, 0.73, 0.97], k = j ? 0 : -0.012; return [...us.map((u) => ring(s, k, (i + u) * pitch)), ...[...us].reverse().map((u) => ring(s, k - 0.022, (i + u) * pitch))]; });
      parts.push([faceted(solid(rows)), petTex(i)]);
    }
    const hotTex = (len) => (q, c) => { const a0 = Math.atan2(c.x - xc, c.y - Y(hc)); return q.map((p) => { let a = Math.atan2(p.x - xc, p.y - Y(hc)); if (a - a0 > Math.PI) a -= 2 * Math.PI; if (a - a0 < -Math.PI) a += 2 * Math.PI; return inPlace(OUT, OUT.hot, ((((a / Math.PI) * 2) % 1) + 1) % 1, clamp((28.9 - (S0 - p.z)) / len, 0, 1)); }); };
    const tube = (rows) => orient(strip(rows.map(([s, k]) => Array.from({ length: 41 }, (_, i) => { const [x, h] = NAC(clamp(s, 27, 28.9)); const a = (i / 40) * 2 * Math.PI; return P(x + Math.sin(a) * k, h + Math.cos(a) * k, s); }))), (p) => { const m = cen(clamp(S0 - p.z, 27, 28.9)); return V(m.x - p.x, m.y - p.y, 0); });
    parts.push([tube([[28.83, 0.7], [28.4, 0.735], [28.0, 0.72], [27.7, 0.655]]), hotTex(1.6)]); // the ejector
    parts.push([tube([[27.7, 0.655], [27.72, 0.56], [27.5, 0.54], [27.2, 0.56], [26.6, 0.6]]), hotTex(2.6)]); // the engine's own nozzle
    parts.push([orient(strip([0.6, 0.42, 0.22, 0.001].map((k) => Array.from({ length: 33 }, (_, i) => { const [x, h] = NAC(27); const a = (i / 32) * 2 * Math.PI; return P(x + Math.sin(a) * k, h + Math.cos(a) * k, 26.6); }))), () => V(0, 0, -1)), () => O_DARK]);
    for (const [g, tex] of parts) for (const sd of [1, -1]) { const pt = part(sd > 0 ? g : mirror(g), MAT.metal, white); const f = (p) => V(p.x * sd, p.y, p.z); pt.tex = (q, c, n) => tex(q.map(f), f(c), f(n)); add("body", pt); }
    const [xe, he] = NAC(27);
    for (const sd of [1, -1]) {
      for (const r of [0.17, 0.32, 0.46]) add("body", part(new THREE.TorusGeometry(r, 0.014, 6, 36).applyMatrix4(T(xe * sd, Y(he), Z(26.85))), MAT.metal, C("#6a5a4c")));
      for (let i = 0; i < 8; i++) { const a = (i / 8) * 2 * Math.PI, q = (r) => V(xe * sd + Math.sin(a) * r, Y(he) + Math.cos(a) * r, Z(26.85)); add("body", part(cylinderBetween(q(0.1), q(0.52), 0.011, 6), MAT.metal, C("#6a5a4c"))); }
      // The afterburner's flame: a long blue-violet jet with its row of bright shock diamonds.
      const f = [part(lathe([[0.5, 0.2], [0.53, -0.5], [0.46, -2], [0.3, -4.4], [0.02, -7]], 20), XMAT.burner, C("#8f6cff"), { noAO: true, noOcclude: true }), part(lathe([[0.36, 0.2], [0.34, -0.8], [0.2, -2.6], [0.02, -4.6]], 16), XMAT.burner, C("#c9b6ff"), { noAO: true, noOcclude: true })];
      for (let k = 0; k < 6; k++) { const z = -0.7 - k * 0.86, r = 0.26 * 0.86 ** k; f.push(part(lathe([[0.002, z + 0.36 * 0.92 ** k], [r, z], [0.002, z - 0.3 * 0.92 ** k]], 14), XMAT.core, C("#fff0d8"), { noAO: true, noOcclude: true })); }
      const m = cen(28.6); nodes["burner" + (sd > 0 ? "L" : "R")] = { parts: f, translation: [m.x * sd, m.y, m.z], rotation: [0, 0, 0, 1], moving: true };
    }
  }

  // ---------------------------------------------------------------- the landing gear
  const tyreGeo = (R, w) => { const p = [[0.001, -0.3], [0.5, -0.36], [0.56, -0.44], [0.72, -0.5], [0.88, -0.45], [0.97, -0.3], [1, -0.12], [1, 0.12], [0.97, 0.3], [0.88, 0.45], [0.72, 0.5], [0.56, 0.44], [0.5, 0.36], [0.001, 0.3]]; return new THREE.LatheGeometry(p.map(([r, x]) => new THREE.Vector2(r * R, x * w)), 32).applyMatrix4(RZ(Math.PI / 2)); };
  const wheels = (R, w, xs) => xs.map((x) => { const pt = wheel(part(tyreGeo(R, w), MAT.rubber, white, { smooth: true }), OUT, R, R * 0.55); pt.geo.applyMatrix4(T(x, 0, 0)); return pt; });
  const worldOf = (n) => new THREE.Matrix4().compose(V(...n.translation), new THREE.Quaternion(...n.rotation), V(1, 1, 1));
  const adopt = (parentName, child) => { const m = worldOf(nodes[parentName]).invert().multiply(worldOf(child)), t = V(0, 0, 0), q = new THREE.Quaternion(); m.decompose(t, q, V(1, 1, 1)); return { ...child, translation: [t.x, t.y, t.z], rotation: [q.x, q.y, q.z, q.w], parent: parentName, moving: true }; };
  const leg = (name, wn, A, W, to, R, w, xs, extra) => {
    const u = W.clone().sub(A).normalize(), d = to.clone().normalize(), axis = u.clone().cross(d).normalize(), M = (a) => A.clone().lerp(W, a), rr = R * 0.24;
    rig.retractDeg[name] = +((Math.acos(u.dot(d)) * 180) / Math.PI).toFixed(1);
    nodes[name] = asNode([
      part(cylinderBetween(A, M(0.6), rr, 18), MAT.metal, C("#a9afb4")), part(cylinderBetween(M(0.32), M(0.36), rr * 1.16, 18), MAT.metal, cMetal), part(cylinderBetween(M(0.56), M(0.62), rr * 1.16, 18), MAT.metal, C("#c0c5ca")), part(cylinderBetween(M(0.55), xs.length > 2 ? V(W.x, R * 2 + 0.075, W.z) : M(1).add(V(0, R * 0.1, 0)), rr * 0.74, 18), MAT.metal, cRod),
      // (Three wheels: a yoke across the top, and a plate down each gap to the axle.)
      ...(xs.length > 2 ? [part(new RoundedBoxGeometry(0.34, 0.075, 0.13, 2, 0.02).applyMatrix4(T(W.x, R * 2 + 0.055, W.z)), MAT.metal, cMetal), ...[-1, 1].map((k) => part(new THREE.BoxGeometry(0.026, R + 0.08, 0.1).applyMatrix4(T(W.x + (k * xs[2]) / 2, R * 1.5 + 0.02, W.z)), MAT.metal, C("#a9afb4")))] : []),
      part(cylinderBetween(W.clone().add(V(Math.min(...xs) - w * 0.32, 0, 0)), W.clone().add(V(Math.max(...xs) + w * 0.32, 0, 0)), R * 0.15, 14), MAT.metal, cMetal), ...extra(M),
    ], A, axis, u.clone().negate(), { moving: true });
    nodes[wn] = adopt(name, { parts: wheels(R, w, xs), translation: [W.x, W.y, W.z], rotation: [0, 0, 0, 1] });
    rig.wheelRadius[wn] = R;
  };
  const links = (M, dz, a = 0.6, b = 0.95) => [[a, (a + b) / 2], [b, (a + b) / 2]].map(([p, q]) => part(cylinderBetween(M(p).add(V(0, 0, dz * 0.35)), M(q).add(V(0, 0, dz)), 0.02, 8), MAT.metal, cMetal));
  const MR = 0.35, TX = 2.54;
  for (const sd of [1, -1]) leg(sd > 0 ? "gearL" : "gearR", sd > 0 ? "wheelL" : "wheelR", V(sd * TX, Y(2.33), 0), V(sd * TX, MR, 0), V(-sd, 0.1, 0), MR, 0.18, [-0.268, 0, 0.268], (M) => [
    // The scissor link, and the door that hangs down the outside of the leg and curves out at the bottom.
    ...links(M, -0.16, 0.58, 0.72),
    ...(() => { const g = faceted(solid([0.42, -0.42].map((z) => { const line = [[0.2, 1.815], [0.23, 1.6], [0.28, 1.35], [0.34, 1.1], [0.4, 0.92], [0.46, 0.81]]; return [...line, ...[...line].reverse().map(([x, y]) => [x - 0.03, y + 0.006])].map(([x, y]) => V(sd * (TX + x), y, z)); }), [false, false])); const ends = [0.42, -0.42].map((z) => { const line = [[0.2, 1.815], [0.23, 1.6], [0.28, 1.35], [0.34, 1.1], [0.4, 0.92], [0.46, 0.81]]; return orient(strip(line.map(([x, y]) => [V(sd * (TX + x), y, z), V(sd * (TX + x - 0.03), y + 0.006, z)])), () => V(0, 0, z)); }); return [g, ...ends].map((e) => part(e, XMAT.skin, cPaint, { spot: "paint" })); })(),
    part(cylinderBetween(M(0.3), V(sd * (TX + 0.235), 1.5, 0), 0.016, 8), MAT.metal, cMetal), part(cylinderBetween(M(0.52), V(sd * (TX + 0.325), 1.1, 0), 0.016, 8), MAT.metal, cMetal),
  ]);
  const NS_ = 9.4, NB = bodyY(0, NS_, false);
  leg("gearN", "wheelN", P(0, 2.12, NS_ + 0.05), V(0, 0.29, Z(NS_)), V(0, 0.12, 1), 0.29, 0.155, [-0.138, 0.138], (M) => [...links(M, 0.14),
    // Its own small door, on the back of the leg, and the landing lights in front.
    part(faceted(solid([[-0.17, 0.17], [-0.17, 0.17]].map((x, k) => [V(x[0], NB - 0.03, Z(NS_ + 0.2 + k * 0.018)), V(x[1], NB - 0.03, Z(NS_ + 0.2 + k * 0.018)), V(x[1] * 0.8, 0.78, Z(NS_ + 0.2 + k * 0.018)), V(x[0] * 0.8, 0.78, Z(NS_ + 0.2 + k * 0.018))]))), XMAT.skin, cPaint, { spot: "paint" }), part(cylinderBetween(M(0.4), V(0, M(0.4).y, Z(NS_ + 0.21)), 0.014, 8), MAT.metal, cMetal),
    ...[-1, 1].flatMap((k) => [part(new THREE.CylinderGeometry(0.07, 0.05, 0.07, 20).applyMatrix4(new THREE.Matrix4().makeRotationX(Math.PI / 2)).applyMatrix4(T(k * 0.13, 0.98, Z(NS_) + 0.075)), MAT.metal, cMetal), part(new THREE.CylinderGeometry(0.06, 0.06, 0.01, 20).applyMatrix4(new THREE.Matrix4().makeRotationX(Math.PI / 2)).applyMatrix4(T(k * 0.13, 0.98, Z(NS_) + 0.113)), MAT.white, C("#fff6e0"), { noAO: true, lamp: true })]), part(cylinderBetween(V(-0.13, 0.98, Z(NS_) + 0.05), V(0.13, 0.98, Z(NS_) + 0.05), 0.016, 8), MAT.metal, cMetal)]);
  // The braces: a cylinder on the playne and a rod on the leg, sliding into each other as the leg folds (planeView.ts turns them).
  // Fixed to the leg, the main ones came out through the top of the wing on the way up, and the nose one went through its own door.
  rig.braces = [];
  const brace = (k, top, foot, r) => {
    const L = top.distanceTo(foot), len = L * 0.56, d = foot.clone().sub(top).normalize(), x = Math.abs(d.x) > 0.9 ? V(0, 0, 1) : V(1, 0, 0), legNode = "gear" + k, f = foot.clone().applyMatrix4(worldOf(nodes[legNode]).invert());
    nodes["brace" + k] = asNode([part(cylinderBetween(top, top.clone().addScaledVector(d, len), r, 14), MAT.metal, C("#a9afb4")), part(cylinderBetween(top.clone().addScaledVector(d, len - 0.05), top.clone().addScaledVector(d, len + 0.012), r * 1.18, 14), MAT.metal, cMetal)], top, x, d, { moving: true });
    nodes["braceRod" + k] = asNode([part(cylinderBetween(foot, foot.clone().addScaledVector(d, -L * 0.5), r * 0.62, 12), MAT.metal, cRod), part(new THREE.SphereGeometry(r * 0.95, 12, 8).applyMatrix4(T(foot.x, foot.y, foot.z)), MAT.metal, cMetal)], foot, x, d, { moving: true });
    rig.braces.push({ leg: legNode, node: "brace" + k, rod: "braceRod" + k, foot: f.toArray().map((v) => +v.toFixed(4)) });
  };
  for (const sd of [1, -1]) brace(sd > 0 ? "L" : "R", V(sd * 1.66, bodyY(1.66, 20.9, false) + 0.1, 0), V(sd * TX, Y(2.33) - 0.42 * (Y(2.33) - MR), 0), 0.046);
  rig.retractShift = { gearL: [-0.42, 0, 0], gearR: [0.42, 0, 0] };
  brace("N", V(0, NB + 0.08, Z(NS_ - 0.74)), V(0, 1.12, Z(NS_ + 0.02)), 0.032);
  {
    // The open bays (dark, a hair below the skin) and the doors that hang from the middle.
    const parts = [], bay = (ss, xs, sd) => { const g = orient(strip(ss.map((s) => xs.map((x) => V(sd * x, bodyY(x, s, false) - 0.008, Z(s))))), DOWN), b = new THREE.Box3().setFromBufferAttribute(g.attributes.position), z = b.getSize(V(0, 0, 0)); const pt = part(g, MAT.dark, white, { noAO: true }); pt.tex = (q) => q.map((p) => inPlace(OUT, OUT.bay, (b.max.z - p.z) / z.z, Math.abs(p.x - b.min.x) / z.x)); parts.push(pt); };
    const plate = (pts, n) => { const g = faceted(solid([0, 0.02].map((d) => pts.map((p) => p.clone().addScaledVector(n, d))))); const b = new THREE.Box3().setFromBufferAttribute(g.attributes.position), z = b.getSize(V(0, 0, 0)), pt = part(g, XMAT.skin, white); pt.tex = (q, c, m) => (Math.abs(m.dot(n)) > 0.7 ? q.map((p) => inPlace(OUT, OUT.door, (b.max.z - p.z) / z.z, (b.max.y - p.y) / z.y)) : O_DARK); parts.push(pt); };
    for (const sd of [1, -1]) {
      bay(range(20.46, 21.34, 0.22), [0.19, 0.3, 0.5, 0.7, 0.9, 1.1, 1.3, 1.6, 1.9, 2.2, 2.5, 2.72], sd);
      // (Hinged near the middle: the wheels swing in outside them.)
      const y0 = (s) => bodyY(0.17, s, false) + 0.004; plate([V(sd * 0.17, y0(20.46), Z(20.46)), V(sd * 0.17, y0(21.34), Z(21.34)), V(sd * 0.13, 1.02, Z(21.34)), V(sd * 0.13, 1.02, Z(20.46))], V(sd, 0, 0));
      const y1 = (s) => bodyY(0.265, s, false) + 0.004; plate([V(sd * 0.265, y1(8.05), Z(8.05)), V(sd * 0.265, y1(9.2), Z(9.2)), V(sd * 0.31, 1.13, Z(9.2)), V(sd * 0.31, 1.13, Z(8.05))], V(sd, 0, 0));
    }
    bay(range(8.05, 9.62, 0.22), [0.0001, 0.13, 0.255], 1); bay(range(8.05, 9.62, 0.22), [0.0001, 0.13, 0.255], -1);
    nodes.gearDoors = { parts, moving: true };
  }

  // ---------------------------------------------------------------- lights and small things on the skin
  nodes.beacon = { parts: [part(new THREE.SphereGeometry(0.075, 14, 8), MAT.navRed, white, { noAO: true })], translation: [0, Y(TOP(9.8)[0]) + 0.02, Z(9.8)] };
  for (const sd of [1, -1]) add("body", part(new THREE.SphereGeometry(1, 14, 10).applyMatrix4(new THREE.Matrix4().makeScale(0.03, 0.022, 0.09)).applyMatrix4(T(sd * 8.445, Y(EH(27.7)[0]), Z(27.7))), sd > 0 ? MAT.navRed : MAT.navGreen, white, { noAO: true }));
  add("body", part(new THREE.SphereGeometry(0.032, 12, 8).applyMatrix4(P(0, 2.777, 31.8).toArray().reduce((m, v, i) => (m.elements[12 + i] = v, m), new THREE.Matrix4())), MAT.white, white, { noAO: true }));

  // ================================================================ the cockpits
  const inn = (n) => spotAt(IN, IN_SPOTS, n), dark3 = [inn("ink"), inn("ink"), inn("ink")];
  const cp = (geo, mat, colour, opts = {}, node = "body") => { const pt = part(geo, mat, colour, { aoStrength: 0.4, ...opts }); pt.cockpit = true; add(node, pt); return pt; };
  const tilt = (x, h, s, rx = 0, ry = 0, rz = 0) => new THREE.Matrix4().compose(P(x, h, s), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), V(1, 1, 1));
  const box = (w, h, d, m) => new THREE.BoxGeometry(w, h, d).applyMatrix4(m), pad = (w, h, d, m, r = 0.02) => new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2.2, h / 2.2, d / 2.2)).applyMatrix4(m);
  /** One face of something that lies `m` (its own x across, y up, z out) shows a place of the picture. */
  const faceOf = (place, m, w, h, face, other = "ink") => { const inv = m.clone().invert(), axis = V(...face).transformDirection(m), o = inn(other); return (q, c, n) => (n.dot(axis) > 0.55 ? q.map((p) => { const l = p.clone().applyMatrix4(inv); return inPlace(IN, IN[place], 0.5 - l.x / w, 0.5 - (face[1] ? l.z : l.y) / h); }) : [o, o, o]); };
  const cWall = C("#3d4245"), cBezel = C("#1b1d20"), cKnob = C("#c3c8cc"), cGrip = C("#17181a"), cShell = C("#33373b"), cSteel = C("#6b7177");
  const FL = 2.08, WX = 0.46;
  // The tubs: walls with a ledge under the edge of the opening, floors, and the walls between.
  const tub = (ss) => {
    const wall = (sd) => (s) => { const o = open(s), a = Math.min(WX - 0.01, o + 0.07), y = (x, d) => bodyY(x, s) - d; return [V(o - 0.004, y(o, 0.006), Z(s)), V(o + 0.02, y(o + 0.02, 0.03), Z(s)), V(a, y(a, 0.05), Z(s)), V(WX - 0.004, y(WX, 0.07), Z(s)), P(WX, 2.6, s), P(WX, 2.3, s), P(WX, FL, s)].map((p) => V(p.x * sd, p.y, p.z)); };
    for (const sd of [1, -1]) { const pt = cp(orient(strip(ss.map(wall(sd))), () => V(-sd, 0.2, 0)), MAT.dark, white, { noOcclude: true }); pt.tex = (q, c, n) => (Math.abs(n.x) > 0.7 ? q.map((p) => inPlace(IN, IN.wall, (((ss[0] - (S0 - c.z)) * -1) % 0.8 + (c.z - p.z)) / 0.85 + 0.02, (Y(3.1) - p.y) / 1.05)) : dark3); }
    const pt = cp(orient(strip(range(ss[0], ss.at(-1), 0.3).map((s) => [-WX, -0.2, 0, 0.2, WX].map((x) => P(x, FL, s)))), UP), MAT.dark, white, { noOcclude: true }), [f0, f1] = [ss[0], ss.at(-1)]; pt.tex = (q) => q.map((p) => inPlace(IN, IN.floor, (S0 - p.z - f0) / (f1 - f0), 0.5 + p.x / (2 * WX)));
  };
  tub([HOLE0, 4.25, 4.4, 4.55, 4.75, 5.0, 5.3, 5.6, 5.69]); tub([5.79, 5.9, 6.2, 6.5, 6.7, 6.9, 7.08]);
  const canTop = curve([[4.15, 3.5], [4.5, 3.555], [5.0, 3.562], [5.5, 3.552], [5.76, 3.535], [6.5, 3.478], [7.14, 3.452], [7.4, 3.452]]);
  /** Across the inside of a canopy at s, `d` in from its outside. */
  const arch = (s, d, n = 20) => Array.from({ length: n + 1 }, (_, i) => { const a = -1 + (2 * i) / n, hw = CAN_W(s)[0] - d, sill = bodyY(CAN_W(s)[0], s) + HY - 0.003; return P(a * hw, sill + (canTop(s)[0] - d - sill) * (1 - Math.abs(a) ** 2.3) ** 0.72, s); });
  const low = (s, sd) => [[WX, FL], [WX, 2.6], [WX - 0.004, bodyY(WX, s) + HY - 0.05]].map(([x, h]) => P(x * sd, h, s));
  const wallAcross = (s0, s1, over) => cp(faceted(solid([s0, s1].map((s) => [...low(s, -1), ...over(s), ...low(s, 1).reverse()]))), MAT.dark, cWall, { spot: "dark" });
  for (const [a, b] of [[5.69, 5.79], [7.075, 7.11]]) wallAcross(a, b, (s) => arch(s, 0.045));
  wallAcross(4.07, HOLE0, (s) => Array.from({ length: 13 }, (_, i) => { const x = (i / 6 - 1) * (WX - 0.02); return V(x, bodyY(Math.abs(x), s) - 0.005, Z(s)); }));

  // The front panel: things on it are placed by u (left), v (up it) and w (out toward the pilot).
  const PT = 0.2, PC = P(0, 2.7, 4.37), PK = 745, PTOP = 0.315, PH = 0.54, PW = 0.94, gu = (px) => (475 - px) / PK, gv = (py) => (560 - py) / PK;
  const frameOf = (C0, lean) => ({ m: (u, v, w = 0) => new THREE.Matrix4().compose(V(u, C0.y + v * Math.cos(lean) + w * Math.sin(lean), C0.z + v * Math.sin(lean) - w * Math.cos(lean)), new THREE.Quaternion().setFromEuler(new THREE.Euler(lean, 0, 0)), V(1, 1, 1)), n: V(0, Math.sin(lean), -Math.cos(lean)), uv: (p) => [p.x, (p.y - C0.y) * Math.cos(lean) + (p.z - C0.z) * Math.sin(lean)] });
  const F1 = frameOf(PC, PT), panelTex = (q, c, n) => (n.dot(F1.n) > 0.6 ? q.map((p) => { const [u, v] = F1.uv(p); return inPlace(IN, IN.panel, 0.5 - u / PW, (PTOP - v) / PH); }) : dark3);
  const HOODLINE = [[0.452, 0.0], [0.44, 0.055], [0.34, 0.135], [0.21, 0.225], [0.1, 0.288], [0.06, 0.305]];
  const plateOf = (line, F, tex, d = 0.03) => { const sh = new THREE.Shape(line.map(([u, v]) => new THREE.Vector2(u, v))), pt = cp(faceted(new THREE.ExtrudeGeometry(sh, { depth: d, bevelEnabled: false }).applyMatrix4(F.m(0, 0, 0))), MAT.dark, white, {}); pt.tex = tex; return pt; };
  plateOf([...HOODLINE, ...[...HOODLINE].reverse().map(([u, v]) => [-u, v]), [-0.452, -0.22], [0.452, -0.22]], F1, panelTex);
  const rimAt = (F) => (r0, r1, u, v, w, colour = cBezel, spot = "gloss") => cp(new THREE.LatheGeometry([[r0, 0], [r0 + 0.001, 0.004], [(r0 + r1) / 2, 0.006], [r1, 0.002], [r1, -0.012]].map(([a, b]) => new THREE.Vector2(a, b)), 26).applyMatrix4(new THREE.Matrix4().makeRotationX(-Math.PI / 2)).applyMatrix4(F.m(u, v, w)), MAT.dark, colour, { spot });
  const rim = rimAt(F1), LIT = { lit: true, noAO: true, noOcclude: true };
  const discAt = (F, tex) => (r, u, v, w) => { const pt = cp(new THREE.CircleGeometry(r, 26).applyMatrix4(new THREE.Matrix4().makeRotationY(Math.PI)).applyMatrix4(F.m(u, v, w)), MAT.dark, white, LIT); pt.tex = tex; };
  const disc = discAt(F1, panelTex);
  for (const [px, py, d] of GAUGES) { const r = d / PK / 2; disc(r, gu(px), gv(py), 0.002); rim(r, r + 0.0035, gu(px), gv(py), 0.004); }
  // The attitude ball turns with the playne behind its round window; the compass below it, and the triple display left of that.
  {
    const u = gu(475), v = gv(442), m = F1.m(u, v, 0.012), pt = part(new THREE.CircleGeometry(0.06, 36).applyMatrix4(new THREE.Matrix4().makeRotationY(Math.PI)), MAT.dark, white, { aoStrength: 0.4, noAO: true }); pt.ballTex = (q) => q.map((p) => inPlace(IN, IN.ball, 0.5 - p.x / 0.12, 0.5 - p.y / 0.12)); pt.cockpit = true;
    const t = V(0, 0, 0), q = new THREE.Quaternion(); m.decompose(t, q, V(1, 1, 1)); nodes.attBall = { parts: [pt], translation: [t.x, t.y, t.z], rotation: [q.x, q.y, q.z, q.w], moving: true };
    cp(new THREE.LatheGeometry([[0.05, 0.004], [0.052, 0.009], [0.064, 0.009], [0.066, 0.002], [0.066, -0.016], [0.05, -0.0]].map(([a, b]) => new THREE.Vector2(a, b)), 36).applyMatrix4(new THREE.Matrix4().makeRotationX(-Math.PI / 2)).applyMatrix4(F1.m(u, v, 0.012)), MAT.dark, C("#4c5257"), { spot: "gloss" });
    cp(box(0.034, 0.003, 0.002, F1.m(u, v, 0.018)), MAT.dark, C("#ffb02a"), { spot: "gloss", noAO: true });
    disc(0.056, gu(482), gv(560), 0.002); rim(0.056, 0.061, gu(482), gv(560), 0.005, C("#3a3f43"));
    const g = box(0.082, 0.1, 0.003, F1.m(gu(393), gv(563), 0.003)); cp(g, MAT.dark, white, LIT).tex = panelTex; for (const [w, h, du, dv] of [[0.092, 0.006, 0, 0.053], [0.092, 0.006, 0, -0.053], [0.006, 0.1, 0.043, 0], [0.006, 0.1, -0.043, 0]]) cp(box(w, h, 0.012, F1.m(gu(393) + du, gv(563) + dv, 0.005)), MAT.dark, cBezel, { spot: "gloss" });
  }
  // Real switches and knobs: the row under the left gauges, the big knob in the middle, the gear handle low on the left.
  for (const [px, py] of [[275, 668], [320, 668], [365, 668], [410, 665]]) { cp(new THREE.CylinderGeometry(0.012, 0.014, 0.018, 16).applyMatrix4(new THREE.Matrix4().makeRotationX(Math.PI / 2)).applyMatrix4(F1.m(gu(px), gv(py), 0.01)), MAT.dark, cGrip, { spot: "leather" }); cp(box(0.0025, 0.012, 0.002, F1.m(gu(px), gv(py) + 0.004, 0.0195)), MAT.dark, white, { spot: "gloss", noAO: true }); }
  cp(new THREE.CylinderGeometry(0.014, 0.016, 0.022, 16).applyMatrix4(new THREE.Matrix4().makeRotationX(Math.PI / 2)).applyMatrix4(F1.m(gu(562), gv(612), 0.012)), MAT.dark, cGrip, { spot: "leather" });
  for (const [px, py] of [[270, 704], [288, 704], [306, 704], [716, 500], [736, 500], [790, 640], [806, 640], [790, 664], [806, 664], [214, 560], [214, 585], [214, 610]]) cp(cylinderBetween(V(0, 0, 0).applyMatrix4(F1.m(gu(px), gv(py), 0)), V(0, 0, 0).applyMatrix4(F1.m(gu(px), gv(py) + 0.008, 0.022)), 0.003, 7), MAT.metal, cKnob, { noAO: true });
  cp(cylinderBetween(V(0, 0, 0).applyMatrix4(F1.m(0.385, -0.17, 0)), V(0, 0, 0).applyMatrix4(F1.m(0.385, -0.185, 0.07)), 0.006, 10), MAT.metal, cKnob); cp(new THREE.CylinderGeometry(0.021, 0.021, 0.016, 20).applyMatrix4(RZ(Math.PI / 2)).applyMatrix4(F1.m(0.385, -0.187, 0.082)), MAT.dark, C("#f1f2f2"), { spot: "gloss" });
  // The hood that shades it, tent-shaped like the glass above.
  {
    const line = [...HOODLINE, ...[...HOODLINE].reverse().map(([u, v]) => [-u, v])], at_ = (u, v, w, up) => V(0, 0, 0).applyMatrix4(F1.m(u * (1 + up * 0.25), v + up, w)), rows = [[0.105, 0.012], [0.1, 0.02], [0.03, 0.018], [-0.03, 0.012]].map(([w, up]) => line.map(([u, v]) => at_(u, v, w, up))), last = rows.at(-1).map((p) => { const x = p.x * 0.6, z = Z(HOLE0 + 0.004); return V(x, Math.min(p.y + 0.02, bodyY(Math.min(Math.abs(x) + 0.02, open(HOLE0)), HOLE0) - 0.012), z); });
    const top = [...rows, last], under = [...rows].reverse().map((r, k) => r.map((p) => p.clone().add(V(-Math.sign(p.x) * 0.006, -0.012, k === 3 ? 0.002 : 0))));
    cp(strip([...under, ...top]), MAT.dark, C("#26292c"), { spot: "fabric", smooth: true });
  }
  // The matte black cloth over the nose under the glass, so nothing shines in the pilot's eyes.
  cp(orient(strip([3.5, 3.62, 3.76, 3.9, 4.02, HOLE0 + 0.012].map((s) => { const w = CAN_W(s)[0] - 0.03; return Array.from({ length: 11 }, (_, i) => { const x = (i / 5 - 1) * w; return V(x, bodyY(Math.abs(x), s) + 0.006, Z(s)); }); })), UP), MAT.dark, C("#17191b"), { spot: "fabric", noOcclude: true });
  // Below it: the pedestal between the feet, the stick in front of it, the pedals either side.
  { const m = tilt(0, 2.285, 4.375, 0.05); cp(box(0.16, 0.4, 0.09, m), MAT.dark, white).tex = faceOf("ped", m, 0.16, 0.4, [0, 0, -1]); }
  {
    cp(lathe([[0.075, 0], [0.07, 0.03], [0.05, 0.08], [0.03, 0.13], [0.024, 0.15]], 20).applyMatrix4(new THREE.Matrix4().makeRotationX(-Math.PI / 2)).applyMatrix4(tilt(0, FL, 4.72)), MAT.dark, C("#1d1f21"), { spot: "leather" });
    cp(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([P(0, FL + 0.13, 4.72), P(0, 2.36, 4.72), P(0, 2.5, 4.735), P(0, 2.56, 4.745)]), 12, 0.015, 12), MAT.metal, C("#4d5257"));
    cp(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([P(0, 2.55, 4.744), P(0, 2.62, 4.748), P(0, 2.69, 4.74)]), 10, 0.021, 14), MAT.dark, cGrip, { spot: "leather" }); cp(pad(0.058, 0.046, 0.05, tilt(0, 2.705, 4.738, 0.25), 0.018), MAT.dark, cGrip, { spot: "leather" });
    for (const [dx, dh, c] of [[0.014, 0.022, "#c9302c"], [-0.014, 0.024, "#c9cdd2"], [0, 0.008, "#8a9097"]]) cp(new THREE.SphereGeometry(0.0068, 8, 6).applyMatrix4(tilt(dx, 2.705 + dh, 4.76)), MAT.dark, C(c), { spot: "gloss" });
    for (const sd of [-1, 1]) { cp(pad(0.1, 0.15, 0.018, tilt(sd * 0.205, 2.235, 4.24, 0.35), 0.006), MAT.metal, C("#7c8287"), { spot: "metal" }); cp(cylinderBetween(P(sd * 0.205, 2.26, 4.225), P(sd * 0.205, 2.42, 4.085), 0.013, 8), MAT.metal, cMetal); }
  }
  // Side consoles, the two throttles on the left one.
  for (const [s0, s1] of [[4.52, 5.6], [6.05, 7.04]]) for (const sd of [1, -1]) {
    const w = 0.185, len = s1 - s0, m = tilt(sd * (WX - w / 2 - 0.002), 2.335, (s0 + s1) / 2); cp(box(w, 0.5, len, m), MAT.dark, white).tex = faceOf(sd > 0 ? "consL" : "consR", m, w, len, [0, 1, 0]);
    for (const [ds, dx, r, h] of [[0.62, -0.035, 0.013, 0.02], [0.62, 0.03, 0.013, 0.02], [0.8, 0.0, 0.016, 0.02], [0.93, -0.03, 0.011, 0.02]]) cp(new THREE.CylinderGeometry(r * 0.85, r, h, 14).applyMatrix4(tilt(sd * (WX - w / 2) + dx, 2.585 + h / 2, s0 + ds)), MAT.dark, cGrip);
    for (let i = 0; i < 6; i++) cp(cylinderBetween(P(sd * (WX - w / 2) + ((i % 3) - 1) * 0.045, 2.583, s0 + 0.44 + Math.floor(i / 3) * 0.07), P(sd * (WX - w / 2) + ((i % 3) - 1) * 0.045, 2.606, s0 + 0.434 + Math.floor(i / 3) * 0.07), 0.0035, 6), MAT.metal, cKnob, { noAO: true });
  }
  { const x = WX - 0.095, s = 4.8; cp(pad(0.12, 0.035, 0.24, tilt(x, 2.595, s), 0.012), MAT.dark, cBezel); for (const dx of [-0.024, 0.024]) { cp(cylinderBetween(P(x + dx, 2.6, s + 0.01), P(x + dx, 2.69, s - 0.005), 0.008, 10), MAT.metal, cMetal); cp(pad(0.042, 0.05, 0.075, tilt(x + dx, 2.71, s - 0.01, 0.2), 0.016), MAT.dark, cGrip, { spot: "leather" }); } }

  // The two ejection seats: a high shell on rails, the parachute pack as the headrest, the yellow-and-black ring between the knees.
  const RECLINE = 0.2;
  const seat = (s) => {
    const H = 2.53, B = tilt(0, H + 0.2, s + 0.24, -RECLINE), on = (x, y, z, rx = 0) => B.clone().multiply(new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, 0, 0)), V(1, 1, 1)));
    cp(box(0.4, 0.92, 0.035, on(0, 0.13, -0.035)), XMAT.fabric, cShell);
    for (const sx of [-1, 1]) {
      cp(box(0.032, 1.0, 0.08, on(sx * 0.206, 0.12, -0.02)), XMAT.fabric, cSteel, { spot: "metal" });
      const m = on(sx * 0.085, 0.12, 0.031); cp(box(0.045, 0.52, 0.006, m), XMAT.fabric, white).tex = faceOf("strap", m, 0.045, 0.52, [0, 0, 1]);
      cp(pad(0.052, 0.036, 0.014, on(sx * 0.085, 0.0, 0.036), 0.005), MAT.metal, cKnob);
      cp(box(0.15, 0.005, 0.045, tilt(sx * 0.13, H - 0.077, s - 0.02, 0, sx * 0.5)), XMAT.fabric, C("#74786a"), { spot: "fabric" });
      cp(pad(0.024, 0.18, 0.48, tilt(sx * 0.212, H - 0.1, s - 0.05, 0.06), 0.01), XMAT.fabric, cShell);
      // (An arm rail each side with the grey ejection handle's guard.)
      cp(pad(0.03, 0.026, 0.3, tilt(sx * 0.214, H + 0.012, s - 0.02, 0.06), 0.01), XMAT.fabric, C("#8d2f2a"), { spot: "gloss" });
    }
    const back = on(0, 0.03, 0.006), cush = tilt(0, H - 0.118, s - 0.05, 0.06), head = on(0, 0.52, 0.02);
    cp(pad(0.35, 0.6, 0.045, back, 0.02), XMAT.fabric, white).tex = faceOf("seatB", back, 0.35, 0.6, [0, 0, 1]);
    cp(pad(0.375, 0.07, 0.43, cush, 0.025), XMAT.fabric, white).tex = faceOf("seatC", cush, 0.375, 0.43, [0, 1, 0]);
    cp(box(0.4, 0.06, 0.46, tilt(0, H - 0.17, s - 0.05, 0.06)), XMAT.fabric, cShell); cp(box(0.32, 0.27, 0.36, tilt(0, (FL + H - 0.17) / 2, s + 0.02)), XMAT.fabric, cShell);
    cp(pad(0.3, 0.2, 0.08, head, 0.03), XMAT.fabric, white).tex = faceOf("head", head, 0.3, 0.2, [0, 0, 1]); cp(pad(0.36, 0.24, 0.1, on(0, 0.52, -0.055), 0.03), XMAT.fabric, C("#5b6166"), { spot: "metal" });
    const hoop = new THREE.TorusGeometry(0.036, 0.0088, 8, 32).applyMatrix4(new THREE.Matrix4().makeScale(1.25, 1, 1)).applyMatrix4(tilt(0, H - 0.028, s - 0.28, -0.45)), hy = Y(H - 0.028);
    cp(hoop, XMAT.fabric, (p) => (Math.floor((Math.atan2(p.y - hy, p.x) / Math.PI) * 7 + 20) % 2 ? C("#f2c230") : C("#17181a")), { spot: "gloss" }); cp(cylinderBetween(P(0, H - 0.1, s - 0.255), P(0, H - 0.058, s - 0.272), 0.012, 8), MAT.metal, cKnob);
  };
  const SP = 5.1, SR = 6.6; seat(SP); seat(SR);
  // The back seat's panel: the round viewing scope in the middle, the map screen under it, navigation either side.
  {
    const F2 = frameOf(P(0, 2.78, 5.93), 0.12), RW = 0.86, RT = 0.24, RH = 0.53, tex = (q, c, n) => (n.dot(F2.n) > 0.6 ? q.map((p) => { const [u, v] = F2.uv(p); return inPlace(IN, IN.rso, 0.5 - u / RW, (RT - v) / RH); }) : dark3), top = [[0.458, 0.0], [0.41, 0.12], [0.3, 0.2], [0.16, 0.235]];
    plateOf([...top, ...[...top].reverse().map(([u, v]) => [-u, v]), [-0.458, -0.28], [0.458, -0.28]], F2, tex);
    const d = discAt(F2, tex), r = rimAt(F2); d(0.075, 0, 0.12, 0.002); r(0.075, 0.09, 0, 0.12, 0.008, C("#3a3f43")); for (const [u, v, k] of [[0.18, 0.11, 0.032], [-0.18, 0.11, 0.032], [0.28, 0.08, 0.028], [-0.28, 0.08, 0.028], [0.2, -0.0, 0.03], [-0.2, 0.0, 0.03], [0.3, -0.02, 0.03], [-0.3, -0.02, 0.03]]) { d(k, u, v, 0.002); r(k, k + 0.004, u, v, 0.004); }
    cp(box(0.19, 0.15, 0.003, F2.m(0, -0.09, 0.003)), MAT.dark, white, LIT).tex = tex; for (const [w, h, u, v] of [[0.21, 0.01, 0, -0.01], [0.21, 0.01, 0, -0.17], [0.01, 0.15, 0.1, -0.09], [0.01, 0.15, -0.1, -0.09]]) cp(box(w, h, 0.016, F2.m(u, v, 0.006)), MAT.dark, cBezel, { spot: "gloss" });
  }

  // ---------------------------------------------------------------- the glass and the two canopies
  const mSkin = (g, node = "body") => { const pt = part(g, XMAT.skin, cPaint, { spot: "paint" }); add(node, pt); return pt; };
  const glass = (g, node = "body") => add(node, part(g, XMAT.glass, white, { noAO: true, noOcclude: true }));
  const barBox = (a, b, w, t, up) => { const d = b.clone().sub(a), len = d.length(), z = d.normalize(), x = up.clone().cross(z).normalize(), y = z.clone().cross(x), m = new THREE.Matrix4().makeBasis(x, y, z).setPosition(a.clone().add(b).multiplyScalar(0.5)); return new THREE.BoxGeometry(w, t, len).applyMatrix4(m); };
  {
    const F = P(0, 3.03, 3.45), TT = P(0, 3.497, 4.15), Bh = bodyY(0.5, 4.55) + HY - 0.006;
    for (const sd of [1, -1]) {
      const B = P(sd * 0.5, Bh, 4.55), n = TT.clone().sub(F).cross(B.clone().sub(F)).multiplyScalar(sd).normalize(), G = [F, TT, B].map((p) => p.clone().addScaledVector(n, -0.012));
      const g = indexed(G.flatMap((p) => [p.x, p.y, p.z]), [0, 1, 2]); g.computeVertexNormals(); glass(orient(g, () => n));
      // The frame along the back of the pane (it meets the canopy), studded with bolts inside, and the rail along the skin.
      mSkin(barBox(TT.clone().addScaledVector(n, -0.014), B.clone().lerp(TT, 0.035).addScaledVector(n, -0.014), 0.05, 0.034, n)); const inside = n.clone().multiplyScalar(-0.033);
      for (let k = 1; k < 12; k++) cp(new THREE.SphereGeometry(0.0055, 6, 4).applyMatrix4(new THREE.Matrix4().setPosition(TT.clone().lerp(B, k / 12.3).add(inside))), MAT.metal, cKnob, { noAO: true });
      const rail = [0.02, 0.25, 0.5, 0.75, 0.98].map((k) => { const p = F.clone().lerp(B, k); return V(p.x, Math.max(p.y, bodyY(Math.abs(p.x), S0 - p.z)) + 0.004, p.z); }); mSkin(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rail), 14, 0.013, 8));
    }
    mSkin(barBox(F.clone().add(V(0, 0.0, 0)), TT.clone().add(V(0, -0.012, 0)), 0.034, 0.034, V(0, 1, 0))); cp(pad(0.05, 0.11, 0.05, tilt(0, 3.37, 4.05, 0.5), 0.012), MAT.dark, cBezel); // (the post, and the magnetic compass on it)
  }
  /** A canopy: metal, curved over, with a window in each side. `front(a)` = where its front edge is, a = -1..1 across. */
  const canopyShell = (node, front, s1, win, flatFront) => {
    const A = [-1, -0.96, -win.a1, -(win.a0 + win.a1) / 2, -win.a0, -0.42, -0.21, 0, 0.21, 0.42, win.a0, (win.a0 + win.a1) / 2, win.a1, 0.96, 1], Vv = [0, 0.08, win.v0, (win.v0 + win.v1) / 2, win.v1, (1 + win.v1) / 2, 1], nA = A.length;
    const pt = (a, v, d) => { const s = lerp(front(a), s1, v), hw = CAN_W(s)[0] - d * 0.95, sill = bodyY(CAN_W(s)[0], s) + HY - 0.003, w = flatFront ? ease(v / 0.55) : 1, prof = lerp(1 - Math.abs(a), (1 - Math.abs(a) ** 2.3) ** 0.72, w), top = canTop(s)[0] - d; return P(a * hw, sill + (top - sill) * prof, s); };
    const isWin = (i, j) => i >= 2 && i < 4 && ((j >= 2 && j < 4) || (j >= 10 && j < 12)), parts = [];
    for (const d of [0, 0.03]) {
      const g = orient(strip(Vv.map((v) => A.map((a) => pt(a, v, d)))), (c) => { const sg = d ? -1 : 1; return V(c.x * sg, (c.y - Y(2.9)) * sg, 0); }), keep = [], idx = g.index.array; for (let i = 0; i < Vv.length - 1; i++) for (let j = 0; j < nA - 1; j++) { const k = (i * (nA - 1) + j) * 6; if (!isWin(i, j)) keep.push(...idx.slice(k, k + 6)); } g.setIndex(keep); parts.push([g, d ? "in" : "out"]);
    }
    const seam = (f, n0, n1) => { const r = [0, 0.03].map((d) => Array.from({ length: n1 - n0 + 1 }, (_, k) => f(n0 + k, d))); return faceted(strip(r)); };
    parts.push([seam((j, d) => pt(A[j], 0, d), 0, nA - 1), "edge"], [seam((j, d) => pt(A[j], 1, d), 0, nA - 1), "edge"], [seam((i, d) => pt(-1, Vv[i], d), 0, 6), "edge"], [seam((i, d) => pt(1, Vv[i], d), 0, 6), "edge"]);
    for (const [j0, j1] of [[2, 4], [10, 12]]) {
      parts.push([seam((j, d) => pt(A[j], Vv[2], d), j0, j1), "edge"], [seam((j, d) => pt(A[j], Vv[4], d), j0, j1), "edge"], [seam((i, d) => pt(A[j0], Vv[i], d), 2, 4), "edge"], [seam((i, d) => pt(A[j1], Vv[i], d), 2, 4), "edge"]);
      const g = orient(strip([2, 3, 4].map((i) => [j0, j0 + 1, j1].map((j) => pt(A[j], Vv[i], 0.013)))), (c) => V(c.x, 0.3, 0)); parts.push([g, "glass"]);
    }
    return parts.map(([g, k]) => { if (k === "glass") return part(g, XMAT.glass, white, { noAO: true, noOcclude: true }); if (k === "in") { const q = part(g, MAT.dark, C("#34383b"), { spot: "dark", aoStrength: 0.4 }); q.cockpit = true; return q; } return part(g, XMAT.skin, cPaint, { spot: "paint" }); });
  };
  {
    const hinge = P(0, 3.5, 5.735);
    nodes.canopy = asNode(canopyShell("canopy", (a) => 4.165 + 0.4 * Math.abs(a), 5.735, { a0: 0.6, a1: 0.9, v0: 0.24, v1: 0.8 }, true), hinge, V(1, 0, 0), V(0, 1, 0), { moving: true });
    for (const p of canopyShell("body", () => 5.785, 7.135, { a0: 0.6, a1: 0.88, v0: 0.2, v1: 0.52 }, false)) add("body", p);
    // The fixed hoop between the two, a hair inside them.
    mSkin(orient(strip([arch(5.7, 0.044), arch(5.7, 0.033), arch(5.83, 0.033), arch(5.83, 0.044)]), (c) => V(c.x, c.y - Y(2.9), 0)));
  }

  // ---------------------------------------------------------------- where the avatar goes
  const r3 = (v) => (Array.isArray(v) ? v.map((q) => +q.toFixed(3)) : +v.toFixed(3)), HIP = [0, Y(2.53), Z(SP)];
  nodes.pilot = { parts: [Object.assign(part(new THREE.SphereGeometry(0.01, 4, 3).applyMatrix4(P(0, 2.7, SP).toArray().reduce((m, v, i) => (m.elements[12 + i] = v, m), new THREE.Matrix4())), MAT.dark, cBezel, { noAO: true, noOcclude: true }), { cockpit: true })] };
  rig.seat = { hip: r3(HIP), rec: RECLINE, hands: [r3([WX - 0.095, Y(2.735), Z(4.79)]), r3([0, Y(2.69), Z(4.76)])], feet: [r3([0.205, Y(2.17), Z(4.33)]), r3([-0.205, Y(2.17), Z(4.33)])] };
  // The boarding ladder: up past the edge of the chine, over it on three treads, hooked on the canopy rail.
  {
    const LZ = Z(4.82), rail = V(0.52, bodyY(0.51, 4.82), LZ), tread = [[0.88, rail.y - 0.23], [1.2, rail.y - 0.37], [1.5, rail.y - 0.48]], bendP = V(1.8, rail.y - 0.56, LZ), foot = V(2.32, 0, LZ), cL = C("#d9dcde"), lp = [], tube = (a, b, r = 0.02) => lp.push(part(cylinderBetween(a, b, r, 10), MAT.metal, cL));
    for (const dz of [-0.22, 0.22]) {
      const o = V(0, 0, dz); tube(rail.clone().add(o), V(tread[0][0], tread[0][1] - 0.02, LZ).add(o)); tube(V(tread[0][0], tread[0][1] - 0.02, LZ).add(o), bendP.clone().add(V(0, -0.02, 0)).add(o)); tube(bendP.clone().add(V(0, -0.02, 0)).add(o), foot.clone().add(o), 0.023);
      tube(V(1.42, tread[2][1] + 0.02, LZ).add(o), V(1.42, bodyY(1.42, 4.82) + 0.012, LZ).add(o), 0.014); tube(V(0.98, tread[0][1] - 0.05, LZ).add(o), V(0.98, bodyY(0.98, 4.82) + 0.012, LZ).add(o), 0.014);
      for (const x of [1.42, 0.98]) lp.push(part(new THREE.CylinderGeometry(0.035, 0.04, 0.02, 14).applyMatrix4(T(x, bodyY(x, 4.82) + 0.012, LZ + dz)), MAT.rubber, C("#22252a"))); lp.push(part(new THREE.BoxGeometry(0.1, 0.03, 0.06).applyMatrix4(T(foot.x, 0.015, foot.z + dz)), MAT.rubber, C("#22252a")));
      lp.push(part(new THREE.TorusGeometry(0.03, 0.012, 8, 14, Math.PI).applyMatrix4(T(rail.x - 0.03, rail.y, LZ + dz)), MAT.metal, C("#d9a92a")));
    }
    for (const [x, y] of tread) lp.push(part(new THREE.BoxGeometry(0.2, 0.024, 0.44).applyMatrix4(T(x, y - 0.012, LZ)), MAT.dark, C("#2a2d30")));
    const N = 8, rungs = []; for (let k = 1; k <= N; k++) { const p = foot.clone().lerp(bendP, k / N); if (k < N) lp.push(part(cylinderBetween(V(p.x, p.y, LZ - 0.22), V(p.x, p.y, LZ + 0.22), 0.016, 8), MAT.metal, cL)); rungs.push([r3(p.x), r3(p.y + 0.016)]); }
    // A handrail either side of the treads.
    const B0 = [1.84, bendP.y + 0.84], B1 = [0.84, tread[0][1] + 0.8]; for (const dz of [-0.25, 0.25]) { const o = (x, y) => V(x, y, LZ + dz); lp.push(part(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([o(1.88, bendP.y - 0.5), o(1.86, bendP.y + 0.6), o(B0[0], B0[1]), o(lerp(B0[0], B1[0], 0.5), lerp(B0[1], B1[1], 0.5)), o(B1[0], B1[1]), o(B1[0] - 0.03, tread[0][1] + 0.3), o(0.86, tread[0][1])], false, "catmullrom", 0.15), 40, 0.017, 10), MAT.metal, C("#d9a92a"))); }
    lp.push(part(new THREE.BoxGeometry(0.14, 0.024, 0.44).applyMatrix4(T(bendP.x, bendP.y, LZ)), MAT.dark, C("#2a2d30"))); rungs.push(...[...tread].reverse().map(([x, y]) => [r3(x), r3(y)]));
    for (const pt of lp) pt.geo.applyMatrix4(T(-rail.x, -rail.y, -rail.z));
    nodes.ladder = { parts: lp, translation: [rail.x, rail.y, rail.z], moving: true };
    rig.cabin = {
      door: { kind: "car", parts: [{ node: "canopy", axis: "x", deg: -80 }, { node: "ladder", axis: "y", deg: 0, grow: true }], outside: [r3(foot.x + 0.4), r3(LZ)], ladder: { z: r3(LZ), rail: [r3(rail.x), r3(rail.y)], rungs, bar: { bend: N - 1, from: B0.map(r3), to: B1.map(r3), dz: 0.25 } }, path: [[2.5, 0, r3(LZ), 0], [2.05, 1.1, r3(LZ), 0], [1.5, 2.1, r3(LZ), 0], [0.88, r3(rail.y - 0.23), r3(LZ), 0.05], [0.56, r3(rail.y + 0.03), r3(LZ - 0.08), 0.1], [0.22, r3(HIP[1] + 0.17), r3(HIP[2] + 0.07), 0.5]] },
      seats: [{ kind: "pilot", hip: rig.seat.hip, facing: 0, rec: RECLINE }],
    };
  }
  rig.eye = r3([0, HIP[1] + 0.79, HIP[2] + 0.02]); rig.fov = 80; rig.eyePitch = 9;

  // ---------------------------------------------------------------- the drag chute (hidden until it's let out after landing)
  {
    const R = 4.6, D = 24, cone = [], canv = [], N = 24, ring = (a) => Array.from({ length: N + 1 }, (_, i) => { const t = (i / N) * 2 * Math.PI, w = 1 + 0.03 * Math.cos(t * 12); return V(Math.cos(t) * Math.sin(a) * R * w, Math.sin(t) * Math.sin(a) * R * w, -D - Math.cos(a) * R * 0.75); });
    for (const [a0, a1] of [[0.16, 0.42], [0.45, 0.7], [0.73, 0.98], [1.01, 1.26], [1.29, 1.54]]) canv.push(orient(strip([ring(a0), ring((a0 + a1) / 2), ring(a1)]), (c) => V(c.x, c.y, -2)));
    for (const g of canv) cone.push(part(g, XMAT.skin, (p) => (Math.floor((Math.atan2(p.y, p.x) / Math.PI) * 6 + 12) % 2 ? C("#f4f1e8") : C("#e4ded0")), { spot: "paint", noAO: true, noOcclude: true }));
    for (let i = 0; i < 12; i++) { const t = (i / 12) * 2 * Math.PI; cone.push(part(cylinderBetween(V(Math.cos(t) * R, Math.sin(t) * R, -D - 0.1), V(0, 0, -9), 0.012, 4), MAT.paint, C("#d9d4c6"), { noAO: true, noOcclude: true })); }
    cone.push(part(cylinderBetween(V(0, 0, 0), V(0, 0, -9), 0.03, 6), MAT.paint, C("#d9d4c6"), { noAO: true, noOcclude: true })); const p = P(0, TOP(26.6)[0] - 0.02, 26.6); nodes.chute = { parts: cone, translation: [p.x, p.y, p.z], rotation: [0, 0, 0, 1], moving: true };
  }
  for (const sd of [1, -1]) for (const b of registration(REGISTRATION, sd, (z, y) => { const { c, r } = body(S0 - z), q = clamp((y + HY - c) / r, -1, 1); return r * Math.sqrt(1 - q * q); }, Y(3.2), Z(10.6), 0.22)) add("body", part(b, XMAT.skin, C("#b9bec2"), { noAO: true, noOcclude: true }));

  // (The spikes and the attitude ball are laid on their pictures in their own space.)
  for (const n of ["spikeL", "spikeR"]) for (const pt of nodes[n].parts) { layOn(pt, pt.spikeTex); pt.laid = true; }
  for (const pt of nodes.attBall.parts) { layOn(pt, pt.ballTex); pt.laid = true; }
  finish(kit, nodes, { OUT, IN, X: XMAT, keep: [XMAT.glass, XMAT.burner, XMAT.core, MAT.navRed, MAT.navGreen, MAT.white], insideOf: (pt) => !!pt.cockpit });
  if (process.env.OUT_DIR) writeFileSync(join(process.env.OUT_DIR, "sr71.json"), JSON.stringify({ id: "sr71", OUT, IN, SPOTS, IN_SPOTS, livery: ac.livery, S0, HY, MID, GAUGES, panel: { k: PK, top: PTOP, h: PH, w: PW } }));
  return { nodes, extraMaterials, rig };
}
