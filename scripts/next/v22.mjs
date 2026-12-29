// Test3's V-22 Osprey: a tiltrotor. Bell and Boeing's guidebook gives a dimensioned drawing from six
// sides (its page 58); every station and height below was measured from it, each view scaled by its own
// printed dimensions: 17.48 m long, rotors 11.6 m across and 13.97 m apart, 5.61 m across the tail,
// 7.62 m between nose and main wheels, 6.73 m high with the nacelles up. The cockpit (four displays in
// a row, a stack in the middle), the 24 seats along the walls and the ramp follow its photographs.
// `S` is the distance back from the nose, as on the drawing. The playne's own frame is the usual one:
// +X left, +Y up, +Z ahead, the origin on the ground between the main wheels.
//
// Nodes the game animates (src/game/planeView.ts):
//   nacelleL/R        turn about X: 0 = airplane (as built here), 90 = straight up
//   proprotorL/R      in them: spin about Z, opposite ways; bladeL0..2, bladeR0..2: pitch about X
//   flapL/R ailL/R    the two flaperons on each wing; elevL/R, rudderL/R
//   gearL/R/N, wheels, gearDoors; ramp, rampDoor, ram, ramRod; attBall..attBall3; beacon
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { PAD, inPlace, layOn, repeat } from "./atlas.mjs";
import { SPOTS, IN_SPOTS, finish, spotAt, views, wheel } from "./mil.mjs";
import { writeFileSync } from "node:fs";
import { join } from "node:path";

const S0 = 8.95, Z = (s) => S0 - s, K = 116, NK = 144;
const OUT = {
  size: [2048, 2048],
  side: { x: 0, y: 0, w: 2048, h: 424, h0: 8.78, v0: 3.95, k: K }, top: { x: 0, y: 426, w: 2048, h: 267, h0: 8.78, v0: 0, k: K, down: true }, bot: { x: 0, y: 695, w: 2048, h: 267, h0: 8.78, v0: 0, k: K, down: true },
  front: { x: 0, y: 964, w: 268, h: 330, h0: 0, v0: 3.0, k: K, flip: true, from: 7.3 }, back: { x: 0, y: 964, w: 268, h: 330, h0: 0, v0: 3.0, k: K, flip: true, from: -99 },
  wingT: { x: 270, y: 964, w: 772, h: 398 }, wingB: { x: 1044, y: 964, w: 772, h: 398 },
  nacS: { x: 0, y: 1364, w: 662, h: 302 }, nacT: { x: 664, y: 1364, w: 662, h: 260 }, nacB: { x: 1328, y: 1364, w: 662, h: 260 },
  fin: { x: 0, y: 1672, w: 246, h: 372 }, tail: { x: 248, y: 1672, w: 250, h: 230 }, blade: { x: 500, y: 1672, w: 900, h: 72 }, spin: { x: 500, y: 1746, w: 300, h: 150 }, hot: { x: 802, y: 1746, w: 150, h: 150 }, door: { x: 954, y: 1746, w: 300, h: 110 },
  hub: { x: 1402, y: 1672, w: 128, h: 128 }, tread: { x: 1532, y: 1672, w: 128, h: 64 }, swatches: { x: 1662, y: 1672, step: 34, cols: 5 }, crew: { x: 1402, y: 1802, w: 120, h: 232 }, bay: { x: 1524, y: 1802, w: 160, h: 120 },
};
export const IN = {
  size: [2048, 1024],
  pfd: { x: 0, y: 0, w: 274, h: 312 }, map: { x: 276, y: 0, w: 274, h: 312 }, eng: { x: 552, y: 0, w: 274, h: 312 }, ball: { x: 828, y: 0, w: 200, h: 200 }, sfd: { x: 828, y: 202, w: 108, h: 108 }, cdu2: { x: 938, y: 202, w: 126, h: 110 }, overhead: { x: 1070, y: 0, w: 250, h: 295 }, console: { x: 1070, y: 297, w: 200, h: 278 }, fcp: { x: 1322, y: 0, w: 200, h: 42 }, bar: { x: 1322, y: 44, w: 200, h: 33 },
  panel: { x: 0, y: 314, w: 1024, h: 338 }, quilt: { x: 1524, y: 0, w: 256, h: 256 }, bulk: { x: 1524, y: 258, w: 300, h: 317 }, floor: { x: 0, y: 654, w: 512, h: 212 }, troopC: { x: 1784, y: 0, w: 200, h: 220 }, troopB: { x: 1826, y: 222, w: 200, h: 200 }, eng2: { x: 514, y: 654, w: 240, h: 240 }, keys: { x: 756, y: 654, w: 180, h: 240 },
  crewB: { x: 1026, y: 578, w: 200, h: 290 }, crewC: { x: 1228, y: 578, w: 200, h: 200 }, head: { x: 1430, y: 578, w: 200, h: 130 }, door: { x: 1632, y: 578, w: 200, h: 372 }, hood: { x: 1834, y: 578, w: 200, h: 200 }, box: { x: 1430, y: 710, w: 200, h: 200 },
  swatches: { x: 1026, y: 870, step: 34, cols: 6 },
};
/** Nacelles straight up or level, the hub's place, the blades' reach (metres from the pivot); used by the game too. */
export const TILT = { x: 6.985, y: 3.685, z: Z(6.915), hub: 2.615, up: 0.035, R: 5.8 };

export function buildV22(ac, kit) {
  const { THREE, V, C, T, RY, RZ, MAT, MATERIALS, part, curve, cylinderBetween, registration, REGISTRATION, lathe, faceted, asNode } = kit;
  const DEG = Math.PI / 180, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, t) => a + (b - a) * t;
  const X0 = MATERIALS.length;
  const XMAT = { glass: X0, fabric: X0 + 1, display: X0 + 2, skin: X0 + 3, matte: X0 + 3, quilt: X0 + 4, outside: X0 + 5, inside: X0 + 6 };
  const two = (name, metallicFactor, roughnessFactor) => ({ name, pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], metallicFactor, roughnessFactor }, doubleSided: true });
  const extraMaterials = [
    { name: "cabinGlass", pbrMetallicRoughness: { baseColorFactor: [0.3, 0.38, 0.46, 0.35], metallicFactor: 0.85, roughnessFactor: 0.04 }, alphaMode: "BLEND", doubleSided: true },
    two("fabric", 0, 0.85), { ...two("display", 0, 1), extensions: { KHR_materials_unlit: {} } }, two("skin", 0.05, 0.62), two("quilt", 0.3, 0.6), two("playne", 1, 1), two("cabin", 1, 1),
  ];
  const nodes = {}, white = C("#ffffff"), skin = views(OUT), quilted = repeat(IN, IN.quilt, 0.5, 0.5), INSIDE = { aoStrength: 0.4 };
  const add = (node, pt) => {
    if (pt.material === XMAT.skin && pt.aoStrength === undefined && !pt.tex && !pt.spot && !pt.laid) pt.tex = skin;
    if (pt.material === XMAT.quilt && !pt.tex) pt.tex = quilted;
    (nodes[node] ??= { parts: [] }).parts.push(pt);
  };
  const rig = { retractDeg: {}, wheelRadius: {} };
  const cPaint = C(ac.livery.body), cDark = C("#3b4045"), cMetal = C("#8b9196"), cRod = C("#e3e6e9"), cRubber = C("#22252a"), cBlack = C("#121314"), cFrame = C("#5d6468"), cTube = C("#aab0b4");
  const cCock = C("#4d5355"), cGrip = C("#1b1d1f"), cKnob = C("#c9cdd1"), cPipe = C("#8f9599");
  const inn = (n) => spotAt(IN, IN_SPOTS, n);
  const tilt = (x, y, z, rx = 0, ry = 0, rz = 0) => new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), V(1, 1, 1));
  const boxM = (w, h, d, m) => new THREE.BoxGeometry(w, h, d).applyMatrix4(m), padM = (w, h, d, m, r = 0.03) => new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2.2, h / 2.2, d / 2.2)).applyMatrix4(m);
  const box = (w, h, d, x, y, z, rx = 0, ry = 0) => boxM(w, h, d, tilt(x, y, z, rx, ry)), pad = (w, h, d, x, y, z, rx = 0, r = 0.03) => padM(w, h, d, tilt(x, y, z, rx), r);

  // ---- shapes from rows of points
  const indexed = (pos, idx) => { const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); return g; };
  const orient = (g, want) => {
    const pos = g.attributes.position, idx = g.index.array, a = V(0, 0, 0), b = V(0, 0, 0), c = V(0, 0, 0);
    for (let i = 0; i < idx.length; i += 3) {
      a.fromBufferAttribute(pos, idx[i]); b.fromBufferAttribute(pos, idx[i + 1]); c.fromBufferAttribute(pos, idx[i + 2]);
      if (b.clone().sub(a).cross(c.clone().sub(a)).dot(want(a.clone().add(b).add(c).multiplyScalar(1 / 3))) < 0) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]];
    }
    g.computeVertexNormals(); return g;
  };
  const strip = (rows, wrap = false) => {
    const n = rows[0].length, pos = rows.flat().flatMap((p) => [p.x, p.y, p.z]), idx = [];
    for (let i = 0; i < rows.length - 1; i++) for (let j = 0; j < (wrap ? n : n - 1); j++) { const j1 = (j + 1) % n, a = i * n + j, b = i * n + j1, c = a + n, d = b + n; idx.push(a, c, b, b, c, d); }
    return indexed(pos, idx);
  };
  /** A closed shape through rings of points: sides smooth, both ends flat with their own edge (`ends`: which ones). */
  const solid = (rows, ends = [true, true]) => {
    const g0 = strip(rows, true), pos = [...g0.attributes.position.array], idx = [...g0.index.array], n = rows[0].length;
    [rows[0], rows.at(-1)].forEach((r, k) => {
      if (!ends[k]) return;
      const c = r.reduce((s, p) => s.add(p), V(0, 0, 0)).multiplyScalar(1 / n), b = pos.length / 3; pos.push(c.x, c.y, c.z); for (const p of r) pos.push(p.x, p.y, p.z);
      for (let j = 0; j < n; j++) { const a = b + 1 + j, d = b + 1 + ((j + 1) % n); k ? idx.push(b, d, a) : idx.push(b, a, d); }
    });
    let vol = 0; const P = (i) => V(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]), o = rows[0][0];
    for (let i = 0; i < idx.length; i += 3) vol += P(idx[i]).sub(o).dot(P(idx[i + 1]).sub(o).cross(P(idx[i + 2]).sub(o)));
    // (Rings come in either direction: the ends follow the sides, then all of it faces outward.)
    if (vol < 0) for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]];
    const g = indexed(pos, idx); g.computeVertexNormals(); return g;
  };
  /** A rounded box as a ring of points: from x0 to x1, y0 to y1, squareness e. */
  const ringOf = (x0, x1, y0, y1, e, z, n = 40) => Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); return V((x0 + x1) / 2 + (Math.sign(c) * Math.abs(c) ** (2 / e) * (x1 - x0)) / 2, (y0 + y1) / 2 + (Math.sign(s) * Math.abs(s) ** (2 / e) * (y1 - y0)) / 2, z); });
  /** Half the thickness of a wing section (NACA four-digit) at u along the chord, for thickness t. */
  const thick = (u, t) => 5 * t * (0.2969 * Math.sqrt(u) - 0.126 * u - 0.3516 * u * u + 0.2843 * u ** 3 - 0.1015 * u ** 4);
  /** The front part of a wing section, from its nose to `u1`, and the rear part, a round nose about the hinge `uh`: [u, h] points. */
  const front = (t, u1) => { const us = [...[0, 0.004, 0.015, 0.04, 0.08, 0.14, 0.22, 0.32, 0.44, 0.56, 0.66].filter((u) => u < u1 - 0.02), u1]; return [...us.map((u) => [u, thick(u, t)]), [u1 - 0.03, 0], ...[...us].reverse().slice(0, -1).map((u) => [u, -thick(u, t)])]; };
  const rear = (t, uh, chordK = 1) => { const r = thick(uh, t) * chordK * 0.985, out = []; for (let k = 0; k <= 8; k++) { const a = Math.PI / 2 + (k / 8) * Math.PI; out.push([uh + Math.cos(a) * r, Math.sin(a) * r]); } const us = [0.25, 0.5, 0.75, 1].map((f) => uh + (1 - uh) * f), th = (u) => Math.max(0.004, thick(u, t) * chordK * 0.985); return [...out, ...us.map((u) => [u, -th(u)]), ...[...us].reverse().map((u) => [u, th(u)])]; };

  // ---------------------------------------------------------------- the body
  // [S, half width, top, widest at, bottom, squareness above, below].
  const FUS = curve([
    [0.32, 0.03, 1.13, 1.1, 1.07, 2, 2], [0.36, 0.25, 1.27, 1.1, 0.95, 2, 2], [0.5, 0.52, 1.42, 1.12, 0.84, 2.1, 2.1], [0.7, 0.74, 1.54, 1.15, 0.74, 2.2, 2.3], [1.0, 0.91, 1.69, 1.2, 0.63, 2.3, 2.6],
    [1.35, 1.01, 1.84, 1.28, 0.57, 2.4, 3], [1.6, 1.06, 2.1, 1.35, 0.53, 2.5, 3.2], [1.9, 1.12, 2.44, 1.42, 0.5, 2.6, 3.5], [2.15, 1.15, 2.68, 1.46, 0.475, 2.7, 3.8], [2.4, 1.17, 2.83, 1.5, 0.46, 2.8, 4], [2.62, 1.18, 2.87, 1.5, 0.46, 2.9, 4.2], [2.9, 1.185, 2.82, 1.5, 0.46, 3, 4.4], [3.3, 1.185, 2.8, 1.5, 0.46, 3, 4.5],
    [9.5, 1.175, 2.8, 1.5, 0.46, 3, 4.5], [10.55, 1.17, 2.8, 1.5, 0.46, 3, 4.5], [10.8, 1.165, 2.8, 1.51, 0.468, 3, 4.5], [11.1, 1.16, 2.79, 1.54, 0.54, 3, 4.5], [11.6, 1.155, 2.775, 1.62, 0.73, 3.1, 4.5], [12.25, 1.15, 2.76, 1.78, 1.07, 3.2, 4.5], [12.9, 1.13, 2.745, 1.98, 1.415, 3.3, 4.5], [13.35, 1.11, 2.74, 2.14, 1.655, 3.4, 4.5], [14.05, 1.07, 2.86, 2.4, 2.03, 3.6, 4.5], [14.72, 1.03, 2.985, 2.64, 2.385, 3.8, 4.5], [15.05, 1.01, 3.015, 2.71, 2.41, 4, 4.2],
    [15.4, 1.0, 3.025, 2.73, 2.42, 4, 4], [15.9, 1.0, 3.0, 2.745, 2.475, 4, 4], [16.46, 1.0, 2.935, 2.745, 2.555, 4, 4],
  ]);
  const Z_NOSE = Z(0.32), Z_TAIL = Z(16.46);
  const sec = (z) => { const [hw, top, mid, bot, eT, eB] = FUS(S0 - z); return { hw, top, mid, bot, eT, eB }; };
  const ringPt = (z, th, inset = 0) => {
    const f = sec(z), s = Math.sin(th), c = Math.cos(th), up = s >= 0, e = up ? f.eT : f.eB, hh = up ? f.top - f.mid : f.mid - f.bot;
    const x = Math.sign(c) * Math.abs(c) ** (2 / e) * f.hw, y = f.mid + Math.sign(s) * Math.abs(s) ** (2 / e) * hh;
    if (!inset) return V(x, y, z);
    const u = x / f.hw, w = (y - f.mid) / hh, n = V(Math.sign(u) * Math.abs(u) ** (e - 1) / f.hw, Math.sign(w) * Math.abs(w) ** (e - 1) / hh, 0);
    if (n.lengthSq() < 1e-12) n.set(0, Math.sign(s) || 1, 0);
    return V(x, y, z).sub(n.normalize().multiplyScalar(inset));
  };
  const thForY = (z, y, side = 1) => { const f = sec(z), th = y >= f.mid ? Math.asin(Math.min(1, (y - f.mid) / (f.top - f.mid)) ** (f.eT / 2)) : -Math.asin(Math.min(1, (f.mid - y) / (f.mid - f.bot)) ** (f.eB / 2)); return side > 0 ? th : Math.PI - th; };
  const thForX = (z, x, up = true) => { const f = sec(z), a = Math.acos(Math.min(1, x / f.hw) ** ((up ? f.eT : f.eB) / 2)); return up ? a : -a; };
  const halfW = (z, y) => { const f = sec(z); if (y > f.top || y < f.bot) return 0; const up = y >= f.mid, e = up ? f.eT : f.eB, t = up ? (y - f.mid) / (f.top - f.mid) : (f.mid - y) / (f.mid - f.bot); return f.hw * Math.max(0, 1 - t ** e) ** (1 / e); };
  const roofY = (z, x) => { const f = sec(z); return f.mid + (f.top - f.mid) * Math.max(0, 1 - Math.min(1, Math.abs(x) / f.hw) ** f.eT) ** (1 / f.eT); };

  // ---- openings: [z0, z1] x [t0, t1] (angle round the section)
  const CUTS = [], cut = (s0, s1, t0, t1, kind) => CUTS.push({ z0: Z(Math.max(s0, s1)), z1: Z(Math.min(s0, s1)), t0: Math.min(t0, t1), t1: Math.max(t0, t1), kind });
  for (const side of [1, -1]) {
    const m = (t) => (side > 0 ? t : Math.PI - t);
    cut(1.42, 2.08, m(44 * DEG), m(thForX(Z(1.75), 0.06)), "cockpit"); // the windscreen, a pane each side of the centre post
    cut(1.5, 2.06, m(thForY(Z(1.8), 1.62)), m(37 * DEG), "cockpit"); // the three-cornered one beside it
    cut(2.16, 3.03, m(thForY(Z(2.6), 1.54)), m(thForY(Z(2.6), 2.42)), "cockpit"); // the big side window
    cut(2.17, 2.94, m(thForX(Z(2.6), 0.95)), m(thForX(Z(2.6), 0.4)), "cockpit"); // overhead
  }
  const PORTS = [], port = (s, yc, r, side) => { const zc = Z(s), a = r + 0.06; const ts = [thForY(zc, yc - a, side), thForY(zc, yc + a, side)]; PORTS.push({ zc, yc, r, a, side, ts }); cut(s - a, s + a, ts[0], ts[1], "port"); };
  const WINY = 2.12, DOOR = { z0: Z(4.3), z1: Z(3.45), y0: 0.78, y1: 2.42 };
  for (const side of [1, -1]) for (const s of [5.1, 8.67]) port(s, WINY, 0.17, side);
  port(3.88, 2.08, 0.17, -1); // in the crew door, front right
  const normT = (t) => { let u = t; while (u < -Math.PI / 2) u += Math.PI * 2; while (u >= Math.PI * 1.5) u -= Math.PI * 2; return u; };
  const inCut = (z, th, kinds) => CUTS.some((w) => (!kinds || kinds.includes(w.kind)) && z > w.z0 && z < w.z1 && normT(th) > w.t0 && normT(th) < w.t1);

  // ---- the ramp (S 10.8 to 12.9) and the door behind it, which swings up into the tail
  const RZ0 = Z(10.8), RZ1 = Z(12.9), RZ2 = Z(14.72), FLOOR = 0.7, CEIL = 2.46;
  const TR = -56 * DEG; // the angle round the section where their edges run
  const DSKIN = 0.08, bellyAt = (z) => sec(z).bot;
  const floorEnd = bellyAt(RZ1) + DSKIN;
  const floorY = (z) => (z >= RZ0 ? FLOOR : z >= RZ1 ? lerp(FLOOR, floorEnd, (RZ0 - z) / (RZ0 - RZ1)) : bellyAt(z) + DSKIN);
  const wallIn = (z) => (z >= RZ0 ? 0.24 : lerp(0.24, 0.085, clamp((RZ0 - z) / 1.7, 0, 1)));
  const ceilY = (z) => (z >= RZ0 ? CEIL : Math.min(sec(z).top - 0.09, lerp(CEIL, 2.62, clamp((RZ0 - z) / 1.7, 0, 1)) + Math.max(0, RZ1 - z) * 0.14));
  const zoneOf = (z, th) => { if (z > RZ0 || z < RZ2) return 0; const t = th > Math.PI / 2 ? Math.PI - th : th; return t < TR ? (z > RZ1 ? 1 : 2) : 0; };
  const uniq = (a, d) => [...new Set(a.map((v) => +v.toFixed(d)))];
  const ZROWS = (() => {
    const s = [0.32, 0.325, 0.335, 0.35, 0.37, 0.4, 0.44, 0.5, 0.57, 0.65, 0.75, 0.86, 1.0, 1.12];
    for (let q = 1.22; q < 3.4; q += 0.07) s.push(q);
    for (let q = 3.6; q < 10.6; q += 0.3) s.push(q);
    for (let q = 10.7; q < 16.4; q += 0.16) s.push(q);
    s.push(16.46);
    const edges = CUTS.flatMap((w) => [S0 - w.z0, S0 - w.z1]).concat([10.8, 12.9, 14.72, 3.35, S0 - DOOR.z0, S0 - DOOR.z1]);
    return uniq([...s.filter((q) => q < 1.2 || !edges.some((e) => Math.abs(e - q) < 0.035)), ...edges], 4).map(Z).sort((a, b) => b - a);
  })();
  const COLS = (() => {
    const s = Array.from({ length: 80 }, (_, i) => -Math.PI / 2 + (i / 80) * Math.PI * 2), edges = CUTS.flatMap((w) => [w.t0, w.t1]).concat([TR, Math.PI - TR, thForY(DOOR.z0, DOOR.y0, -1), thForY(DOOR.z0, DOOR.y1, -1)]).map(normT);
    return uniq([...s.filter((t) => !edges.some((e) => Math.abs(e - t) < 0.022)), ...edges], 5).sort((a, b) => a - b);
  })();
  const outward = (m) => { const f = sec(clamp(m.z, Z_TAIL, Z_NOSE)); return V(m.x, m.y - f.mid, 0).normalize(); };
  const lattice = ({ inset = 0, z0 = Z_NOSE, z1 = Z_TAIL, kinds = null, at: place = null, zone = 0, step = 9 }) => {
    const rows = ZROWS.filter((z) => z <= z0 + 1e-6 && z >= z1 - 1e-6).flatMap((z, i, a) => { const n = i ? Math.ceil((a[i - 1] - z) / step) : 1; return Array.from({ length: n }, (_, k) => (n > 1 ? lerp(a[i - 1], z, (k + 1) / n) : z)); }), n = COLS.length, pos = [], idx = [], map = new Map();
    const P = (i, j) => { const k = i * n + j; if (!map.has(k)) { const p = place ? place(rows[i], COLS[j]) : ringPt(rows[i], COLS[j], inset); map.set(k, pos.length / 3); pos.push(p.x, p.y, p.z); } return map.get(k); };
    for (let i = 0; i < rows.length - 1; i++) {
      const zc = (rows[i] + rows[i + 1]) / 2;
      for (let j = 0; j < n; j++) {
        const j1 = (j + 1) % n, tc = j1 ? (COLS[j] + COLS[j1]) / 2 : (COLS[j] + COLS[0] + Math.PI * 2) / 2;
        if (inCut(zc, tc, kinds) || zoneOf(zc, tc) !== zone) continue;
        const a = P(i, j), b = P(i, j1), c = P(i + 1, j), d = P(i + 1, j1); idx.push(a, c, b, b, c, d);
      }
    }
    return orient(indexed(pos, idx), (m) => { const r = outward(m); if (m.z > Z(0.4)) r.z = 2; return inset || place ? r.negate() : r; });
  };
  // (The crew door, front right, has a picture of its own: the two sides share the big one.)
  add("body", part(lattice({}), XMAT.skin, white, { tex: (q, c, n) => (c.x < -0.6 && c.z > DOOR.z0 && c.z < DOOR.z1 && c.y > DOOR.y0 && c.y < DOOR.y1 ? q.map((p) => inPlace(OUT, OUT.crew, (DOOR.z1 - p.z) / (DOOR.z1 - DOOR.z0), (DOOR.y1 - p.y) / (DOOR.y1 - DOOR.y0))) : skin(q, c, n)) }));
  add("body", part(solid([COLS.map((t) => ringPt(Z_TAIL, t)), COLS.map((t) => ringPt(Z_TAIL, t).setZ(Z_TAIL + 0.02))], [true, false]), MAT.paint, C("#6b7276")));
  add("ramp", part(lattice({ zone: 1 }), XMAT.skin, white, { tex: views(OUT, "bot") }));
  add("rampDoor", part(lattice({ zone: 2 }), XMAT.skin, white, { tex: views(OUT, "bot") }));
  const BULK_Z = Z(3.35), CK_LIN = 0.035;
  const cabinAt = (z, th) => { const p = ringPt(z, th, wallIn(z)); const f = floorY(z); p.y = p.y < f + 0.015 ? f - 0.02 : Math.min(p.y, ceilY(z)); return p; };
  add("body", part(lattice({ inset: CK_LIN, z0: Z(0.86), z1: BULK_Z, kinds: ["cockpit"] }), XMAT.fabric, cCock, { ...INSIDE, spot: "gloss" }));
  // The quilting follows the wall round: along the cabin one way, the distance round from the middle of the ceiling the other
  // (laid on flat from the side or from above, it tore where the wall curves into the ceiling).
  const round = (() => {
    const n = 180, mid = 1.75, z = (BULK_Z + RZ1) / 2, tab = []; let len = 0, was = null;
    for (let i = 0; i <= n; i++) { const p = cabinAt(z, Math.PI / 2 - (i / n) * (Math.PI / 2 + 1.5)), a = Math.atan2(Math.abs(p.x), p.y - mid); if (was) len += Math.hypot(p.x - was.x, p.y - was.y); was = p; tab.push([a, len]); }
    return (p) => { const a = Math.atan2(Math.abs(p.x), p.y - mid); let i = 1; while (i < n && tab[i][0] < a) i++; const [a0, l0] = tab[i - 1], [a1, l1] = tab[i]; return Math.sign(p.x) * (l0 + (l1 - l0) * clamp((a - a0) / (a1 - a0 || 1), 0, 1)); };
  })();
  const wallQuilt = (q, c) => { const v = [...q, c].map((p) => round(p) / 0.5), ou = Math.floor(c.z / 0.5), ov = Math.floor(v[3]); return q.map((p, i) => inPlace(IN, IN.quilt, (p.z / 0.5 - ou + PAD) / (1 + 2 * PAD), 1 - (v[i] - ov + PAD) / (1 + 2 * PAD))); };
  add("body", part(lattice({ at: cabinAt, z0: BULK_Z, z1: RZ2, kinds: ["port"], step: 0.17 }), XMAT.quilt, white, { ...INSIDE, tex: wallQuilt }));

  // ---- the cockpit's glass, its frames, and the sills through the wall
  const bumpT = (z, th, w) => w / 2 / (ringPt(z, th).distanceTo(ringPt(z, th + 1e-3)) / 1e-3);
  for (const w of CUTS.filter((c) => c.kind === "cockpit")) {
    const zs = [w.z1, ...ZROWS.filter((z) => z < w.z1 - 1e-4 && z > w.z0 + 1e-4), w.z0], ts = [w.t0, ...COLS.filter((t) => t > w.t0 + 1e-4 && t < w.t1 - 1e-4), w.t1], fw = 0.045;
    add("canopy", part(strip(zs.map((z) => ts.map((t) => ringPt(z, t, 0.004)))), XMAT.glass, white, { noAO: true, noOcclude: true }));
    const frame = (rows) => add("body", part(orient(strip(rows), outward), MAT.dark, cRubber)), sill = (rows) => add("body", part(strip(rows), MAT.dark, cRubber, INSIDE));
    for (const t of [w.t0, w.t1]) { frame(zs.map((z) => { const d = bumpT(z, t, fw); return [ringPt(z, t - d, -0.005), ringPt(z, t + d, -0.005)]; })); sill(zs.map((z) => [ringPt(z, t, 0), ringPt(z, t, CK_LIN)])); }
    for (const z of [w.z0, w.z1]) { const tx = [w.t0 - bumpT(z, w.t0, fw), ...ts, w.t1 + bumpT(z, w.t1, fw)]; frame([tx.map((t) => ringPt(z + fw / 2, t, -0.0065)), tx.map((t) => ringPt(z - fw / 2, t, -0.0065))]); sill([ts.map((t) => ringPt(z, t, 0)), ts.map((t) => ringPt(z, t, CK_LIN))]); }
  }
  // ---- the round windows: plate, rubber ring, glass, a deep reveal, the plate and ring inside
  const wallX = (z, y) => { const a = thForY(z, y); let lo = Math.max(-1.5, a - 0.6), hi = Math.min(1.5, a + 0.6); for (let k = 0; k < 24; k++) { const m = (lo + hi) / 2; cabinAt(z, m).y < y ? (lo = m) : (hi = m); } return cabinAt(z, (lo + hi) / 2).x; };
  const faceX = (side, z, y, inside) => side * (inside ? wallX(z, y) : halfW(z, y));
  for (const pw of PORTS) {
    // (The lining's hole sits a little higher or lower than the skin's: both are cut along the same lines round the body.)
    const [yl, yh] = pw.ts.map((t) => cabinAt(pw.zc, t).y).sort((a, b) => a - b), yi = (yl + yh) / 2, ai = (yh - yl) / 2;
    const N = 28, circ = (r, inside, off) => Array.from({ length: N }, (_, k) => { const a = (k / N) * Math.PI * 2, z = pw.zc + r * Math.cos(a), y = (inside ? yi : pw.yc) + r * Math.sin(a); return V(faceX(pw.side, z, y, inside) + pw.side * off, y, z); });
    const sq = (inside, off) => Array.from({ length: N }, (_, k) => { const a = (k / N) * Math.PI * 2, s = pw.a / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a))), z = pw.zc + s * Math.cos(a), y = inside ? yi + (s * Math.sin(a) * ai) / pw.a : pw.yc + s * Math.sin(a); return V(faceX(pw.side, z, y, inside) + pw.side * off, y, z); });
    add("body", part(strip([circ(pw.r, false, 0.0005), sq(false, 0.0005)], true), XMAT.skin, white, { noAO: true }));
    add("body", part(strip([circ(pw.r - 0.008, false, 0.007), circ(pw.r + 0.035, false, 0.007)], true), MAT.dark, cRubber));
    add("body", part(strip([circ(pw.r, true, -0.0005), sq(true, -0.0005)], true), XMAT.quilt, white, { ...INSIDE, tex: wallQuilt }));
    add("body", part(strip([circ(pw.r - 0.008, true, -0.008), circ(pw.r + 0.04, true, -0.008)], true), MAT.dark, C("#4a4f50"), INSIDE));
    add("body", part(strip([circ(pw.r, false, 0), circ(pw.r, true, 0)], true), MAT.dark, C("#565c5b"), INSIDE));
    add("canopy", part(solid([circ(pw.r, false, 0.003), circ(pw.r * 0.7, false, 0.018), circ(pw.r * 0.3, false, 0.026)], [false, true]), XMAT.glass, white, { noAO: true, noOcclude: true }));
  }

  // ---- where the wing sits on the body: the fairing over the ring it turns on
  {
    const HUMP = curve([[4.15, 0.45, 2.77], [4.6, 0.72, 2.98], [5.2, 0.96, 3.21], [5.7, 1.08, 3.45], [6.2, 1.13, 3.68], [6.9, 1.15, 3.81], [7.5, 1.14, 3.85], [8.0, 1.1, 3.74], [8.35, 1.05, 3.52], [8.7, 0.98, 3.28], [9.6, 0.82, 3.04], [10.4, 0.6, 2.88], [10.95, 0.35, 2.74]]);
    const rows = []; for (let s = 4.15; s <= 10.951; s += 0.1) { const [hw, top] = HUMP(s), e = lerp(2.4, 3.6, clamp((s - 4.2) / 2, 0, 1) * clamp((10.6 - s) / 2.4, 0, 1)); rows.push(ringOf(-hw, hw, 2.35, top, e, Z(s), 44).map((p) => (p.y < 2.6 ? p.setY(2.6 - (2.6 - p.y) * 0.1) : p))); }
    add("body", part(solid(rows), XMAT.skin, white));
  }

  // ---- the sponsons along the lower sides: fuel, and the main wheels
  const SP = curve([[4.5, 1.2, 1.5, 0.62, 0.05], [4.75, 1.4, 1.58, 0.52, 0.09], [5.0, 1.62, 1.62, 0.475, 0.12], [5.3, 1.8, 1.63, 0.46, 0.14], [5.8, 1.99, 1.63, 0.46, 0.15], [7.0, 2.17, 1.63, 0.46, 0.15], [9.2, 2.19, 1.63, 0.46, 0.15], [9.8, 2.165, 1.63, 0.46, 0.2], [10.4, 2.12, 1.62, 0.47, 0.34], [10.9, 2.03, 1.6, 0.53, 0.44], [11.5, 1.8, 1.6, 0.78, 0.5], [12.1, 1.5, 1.66, 1.1, 0.4], [12.5, 1.32, 1.68, 1.34, 0.23], [12.8, 1.17, 1.67, 1.58, 0.05]]);
  const ringSP = (s) => { const [w, t, b, f] = SP(s), x0 = Math.max(0.4, sec(Z(s)).hw - (s > 10 ? 0.045 : 0.13)), x1 = Math.max(w, x0 + 0.02); return [...SPR.map(([u, v]) => [lerp(x0, x1, u), lerp(b, t, v)]), ...SPT.map(([u, v]) => [lerp(x0, x1, u), t + f * v])]; };
  const SPR = [[0, 0], [0.35, 0], [0.62, 0], [0.8, 0.035], [0.92, 0.13], [0.985, 0.3], [1, 0.48], [1, 0.62], [0.97, 0.78], [0.9, 0.9], [0.78, 0.97], [0.62, 1]], SPT = [[0.5, 0.07], [0.36, 0.2], [0.23, 0.42], [0.11, 0.72], [0, 1]];
  {
    const ss = []; for (let s = 4.5; s < 5.4; s += 0.1) ss.push(s); for (let s = 5.4; s < 10; s += 0.4) ss.push(s); for (let s = 10; s < 12.79; s += 0.14) ss.push(s); ss.push(12.8);
    const pick = (q, c, n) => views(OUT, Math.abs(n.y) > 0.72 ? (n.y > 0 ? "top" : "bot") : "side")(q, c, n);
    for (const side of [1, -1]) {
      const rows = ss.map((s) => ringSP(s).map(([x, y]) => V(side * x, y, Z(s))));
      add("body", part(solid(rows), XMAT.skin, white, { tex: pick }));
    }
  }

  // ---------------------------------------------------------------- the wing
  // Swept forward and a little up, 2.55 m deep and 23% thick, straight across the body.
  const CH = 2.55, TH = 0.23, UF = 0.735, UH = 0.79, WT = 6.36, LE = (x) => Z(5.7 - Math.max(0, x - 1.1) * 0.1), WY = (x) => 3.4 + Math.max(0, x - 1.2) * 0.0585;
  const wingTex = (q, c, n) => q.map((p) => inPlace(OUT, OUT[n.y > 0 ? "wingT" : "wingB"], (Math.abs(p.x) - 1) / 5.15, (LE(Math.abs(p.x)) - p.z) / 2.653));
  const onWing = (x, [u, h]) => V(x, WY(Math.abs(x)) + h * CH, LE(Math.abs(x)) - u * CH);
  {
    const xs = [-WT, -5, -3.85, -2.5, -1.3, -0.6, 0, 0.6, 1.3, 2.5, 3.85, 5, WT], f = front(TH, UF);
    add("body", part(solid(xs.map((x) => f.map((p) => onWing(x, p)))), XMAT.skin, white, { tex: wingTex }));
    const r = rear(TH, UH);
    for (const side of [1, -1]) {
      for (const [name, a, b] of [["flap", 1.42, 3.82], ["ail", 3.88, 6.34]]) {
        const P = (x) => onWing(side * x, [UH, 0]);
        const pt = part(solid([a, (a + b) / 2, b].map((x) => r.map((p) => onWing(side * x, p)))), XMAT.skin, white, { tex: wingTex });
        nodes[name + (side > 0 ? "L" : "R")] = asNode([pt], P(a), P(side > 0 ? b : a).sub(P(side > 0 ? a : b)), V(0, 1, 0), { moving: true });
        // Its hinge arms under the wing.
        for (const x of [a + 0.3, b - 0.3]) add("body", part(pad(0.05, 0.13, 0.34, side * x, WY(x) - thick(0.72, TH) * CH - 0.03, LE(x) - 0.7 * CH, -0.12, 0.02), MAT.paint, cPaint));
      }
      // Beside the body the wing goes on to its full depth without a flaperon.
      add("body", part(solid([0.9, 1.4].map((x) => [...r].map((p) => onWing(side * x, p)))), XMAT.skin, white, { tex: wingTex }));
      // The fence near the tip, and the pod that holds the hinge of the nacelle.
      const fx = 5.9, fence = [[0.05, 0.02], [0.2, 0.26], [0.42, 0.31], [0.62, 0.2], [0.72, 0.03]].map(([u, h]) => V(side * fx, WY(fx) + thick(u, TH) * CH + h * 1.1 - 0.03, LE(fx) - u * CH)), low = [0.72, 0.4, 0.05].map((u) => V(side * fx, WY(fx) + thick(u, TH) * CH - 0.05, LE(fx) - u * CH));
      add("body", part(faceted(solid([-0.012, 0.012].map((d) => [...fence, ...low].map((p) => p.clone().add(V(d, 0, 0)))))), MAT.paint, cPaint));
      const pod = curve([[5.12, 0.02, 0.04], [5.18, 0.08, 0.17], [5.4, 0.13, 0.34], [5.8, 0.15, 0.47], [6.3, 0.155, 0.53], [6.7, 0.155, 0.51], [6.95, 0.14, 0.42], [7.06, 0.1, 0.28]]), rows = [];
      for (let k = 0; k <= 22; k++) { const s = 5.12 + (k / 22) * 1.94, [w, h] = pod(s); rows.push(ringOf(side * 6.245 - w, side * 6.245 + w, 3.58 - h, 3.58 + h, 2.6, Z(s), 28)); }
      add("body", part(solid(rows), MAT.paint, cPaint));
      add("body", part(cylinderBetween(V(side * 6.2, TILT.y, TILT.z), V(side * 6.6, TILT.y, TILT.z), 0.14, 24), MAT.metal, C("#5b6165")));
    }
  }

  // ---------------------------------------------------------------- the nacelles and their rotors
  // In the nacelle's own frame: x outboard, y up, z ahead, from the pivot, level as in fast flight.
  const DP = (s) => s; void DP;
  for (const side of [1, -1]) {
    const nm = side > 0 ? "L" : "R", name = "nacelle" + nm, base = [side * TILT.x, TILT.y, TILT.z], parts = [];
    const M = new THREE.Matrix4().makeScale(side, 1, 1), flipX = (g) => { if (side > 0) return g; g.applyMatrix4(M); if (!g.index) g.setIndex([...Array(g.attributes.position.count).keys()]); const k = g.index.array; for (let i = 0; i < k.length; i += 3) [k[i + 1], k[i + 2]] = [k[i + 2], k[i + 1]]; g.computeVertexNormals(); return g; };
    // (The picture is laid with the nacelle in its place on the wing.)
    const nacTex = (q, c, n) => { const L = (p) => [side * (p.x - base[0]), p.y - base[1], p.z - base[2]]; return Math.abs(n.y) > 0.66 ? q.map((p) => { const [x, , z] = L(p); return inPlace(OUT, OUT[n.y > 0 ? "nacT" : "nacB"], ((2.3 - z) * NK) / 662, ((0.9 - x) * NK) / 260); }) : q.map((p) => { const [, y, z] = L(p); return inPlace(OUT, OUT.nacS, ((2.3 - z) * NK) / 662, ((0.75 - y) * NK) / 302); }); };
    const nac = (g, opts = {}) => parts.push(part(flipX(g), XMAT.skin, white, { tex: nacTex, ...opts }));
    const body = (keys, e0 = 3) => { const f = curve(keys), a = keys[0][0], b = keys.at(-1)[0], n = Math.max(2, Math.round(Math.abs(a - b) / 0.11)), rows = []; for (let i = 0; i <= n; i++) { const z = lerp(a, b, i / n), [x0, x1, y0, y1, e] = f(z); rows.push(ringOf(x0, x1, y0, y1, e ?? e0, z, 44)); } return rows; };
    // The gearbox cowling behind the spinner; the engine under it; the exhaust both end in.
    nac(solid(body([[2.16, -0.52, 0.52, -0.44, 0.6, 2.15], [1.9, -0.535, 0.535, -0.45, 0.63, 2.5], [1.4, -0.54, 0.54, -0.5, 0.65, 3], [0.6, -0.54, 0.54, -0.5, 0.65, 3.2], [-0.4, -0.545, 0.545, -0.5, 0.6, 3.4], [-1.0, -0.545, 0.545, -0.5, 0.56, 3.6]])));
    const LIP = [0.0, -0.785], RIN = 0.36;
    nac(solid(body([[1.66, -0.4, 0.4, -1.185, -0.385, 2.05], [1.62, -0.44, 0.44, -1.21, -0.32, 2.2], [1.5, -0.5, 0.5, -1.235, -0.2, 2.5], [1.2, -0.56, 0.56, -1.255, -0.12, 3], [0.6, -0.575, 0.575, -1.265, -0.1, 3.4], [-0.4, -0.575, 0.575, -1.21, -0.1, 3.6], [-1.0, -0.575, 0.57, -1.13, -0.1, 3.8]]), [false, true]));
    nac(solid(body([[-0.95, -0.56, 0.56, -1.125, 0.55, 4.2], [-1.38, -0.55, 0.52, -1.06, 0.49, 4.2]])));
    nac(solid(body([[-1.36, -0.58, 0.55, -1.12, 0.55, 4.6], [-1.8, -0.53, 0.4, -1.03, 0.45, 4.6], [-2.28, -0.46, 0.2, -0.92, 0.33, 4.8]]), [true, false]));
    // The intake: a bronze ring, a duct going dark, and the starter's cone.
    const lip = (rs, mat, col, opts = {}) => parts.push(part(flipX(lathe(rs, 36, T(LIP[0], LIP[1], 0))), mat, col, { smooth: true, ...opts }));
    lip([[0.4, 1.655], [0.395, 1.69], [0.375, 1.705], [0.352, 1.69], [0.338, 1.63]], MAT.metal, C("#a8713f"), { spot: "metal" });
    lip([[0.338, 1.632], [0.315, 1.45], [0.3, 1.2]], MAT.metal, C("#7d5836"), { spot: "metal" });
    parts.push(part(flipX(new THREE.CircleGeometry(0.301, 32).applyMatrix4(T(LIP[0], LIP[1], 1.21))), MAT.dark, cBlack, { spot: "black", noAO: true }));
    lip([[0.15, 1.2], [0.14, 1.34], [0.1, 1.46], [0.04, 1.52], [0.001, 1.53]], MAT.metal, C("#5a5f63"));
    for (const a of [0.5, 2.6, 4.7]) parts.push(part(flipX(new THREE.BoxGeometry(0.18, 0.02, 0.14).applyMatrix4(T(0.22, 0, 1.3)).applyMatrix4(RZ(a)).applyMatrix4(T(LIP[0], LIP[1], 0))), MAT.metal, C("#5a5f63")));
    // The exhaust: a dark box with a glowing-brown inside and a splitter.
    {
      const mouth = [ringOf(-0.46, 0.2, -0.92, 0.33, 4.8, -2.28, 44), ringOf(-0.43, 0.17, -0.89, 0.3, 4.8, -2.28, 44), ringOf(-0.46, 0.24, -0.93, 0.35, 4.8, -1.75, 44)];
      parts.push(part(flipX(strip(mouth, true)), MAT.metal, white, { tex: (q) => q.map((p) => inPlace(OUT, OUT.hot, clamp((-1.75 - (p.z - base[2])) / 0.53, 0, 1), clamp((0.4 - (p.y - base[1])) / 1.4, 0, 1))) }));
      parts.push(part(flipX(box(0.72, 1.32, 0.02, -0.11, -0.29, -1.76)), MAT.dark, cBlack, { spot: "black", noAO: true }));
      for (const y of [-0.6, -0.29, 0.02]) parts.push(part(flipX(box(0.62, 0.02, 0.36, -0.12, y, -2.0)), MAT.metal, C("#4b4037")));
    }
    // The cooler's blister on the outboard side with its scoop, and the vent under it.
    {
      const f = curve([[2.05, 0.02, 0.05], [1.9, 0.12, 0.24], [1.6, 0.25, 0.37], [1.2, 0.345, 0.42], [0.7, 0.365, 0.43], [0.2, 0.31, 0.41], [-0.3, 0.24, 0.35], [-0.7, 0.15, 0.24], [-0.95, 0.03, 0.08]]), rows = [];
      for (let z = 2.05; z >= -0.951; z -= 0.1) { const [w, h] = f(z); rows.push(ringOf(0.5 - w, 0.5 + w, 0.1 - h, 0.1 + h, 2.3, z, 30)); }
      nac(solid(rows));
      const sc = [[0.06, 0.8, 0.95, -0.1, 0.26], [-0.02, 0.8, 0.965, -0.14, 0.28], [-0.4, 0.72, 0.9, -0.12, 0.26], [-0.9, 0.52, 0.66, -0.05, 0.18]].map(([z, x0, x1, y0, y1]) => ringOf(x0 - 0.12, x1, y0, y1, 4, z, 24));
      nac(solid(sc)); parts.push(part(flipX(padM(0.13, 0.26, 0.02, tilt(0.865, 0.08, 0.056), 0.03)), MAT.dark, cBlack, { spot: "black", noAO: true }));
    }
    // The upper cowling's vent grille and the formation light strip.
    for (let k = 0; k < 6; k++) parts.push(part(flipX(box(0.3, 0.012, 0.03, 0.05, 0.655 - (k > 3 ? 0.004 * (k - 3) : 0), 0.95 - k * 0.07)), MAT.dark, cBlack, { spot: "black" }));
    parts.push(part(flipX(box(0.012, 0.05, 0.42, 0.573, -0.72, 0.4)), MAT.paint, C("#b9c58a")));
    parts.push(part(new THREE.SphereGeometry(0.045, 12, 8).applyMatrix4(T(side * 0.862, 0.16, 0.7)), side > 0 ? MAT.navRed : MAT.navGreen, white, { noAO: true }));
    for (const pt of parts) pt.geo.computeBoundingBox();
    nodes[name] = { parts, translation: base, rotation: [0, 0, 0, 1], moving: true };

    // The hub under its pointed spinner, and three blades: 0.91 m deep at the root, 0.56 m at the tip, twisted 47.5 degrees.
    const hub = [], spinTex = (q) => { const L = q.map((p) => p.clone().sub(V(base[0], base[1] + TILT.up, base[2] + TILT.hub))), a0 = Math.atan2(L[0].y, L[0].x); return L.map((p) => { let a = Math.atan2(p.y, p.x); if (a - a0 > Math.PI) a -= 2 * Math.PI; if (a - a0 < -Math.PI) a += 2 * Math.PI; return inPlace(OUT, OUT.spin, (((a / (2 * Math.PI)) * 3) % 1 + 1) % 1, clamp((0.45 - p.z) / 0.9, 0, 1)); }); };
    void spinTex;
    hub.push(part(lathe([[0.001, 0.44], [0.09, 0.425], [0.2, 0.375], [0.31, 0.29], [0.42, 0.15], [0.49, 0.0], [0.525, -0.17], [0.535, -0.32], [0.53, -0.425], [0.36, -0.43]], 48), MAT.dark, C("#2b2d30"), { smooth: true, spot: "satin" }));
    hub.push(part(lathe([[0.36, -0.39], [0.36, -0.5], [0.3, -0.52]], 28), MAT.metal, C("#5b6165")));
    nodes["proprotor" + nm] = { parts: hub, translation: [0, TILT.up, TILT.hub], rotation: [0, 0, 0, 1], parent: name, moving: true };
    for (let i = 0; i < 3; i++) {
      const le = side > 0 ? -1 : 1; // the way it turns: down past the outboard side, so the leading edges face it
      const blade = [], span = [0.42, 0.5, 0.62, 0.8, 1.05, 1.5, 2.1, 2.8, 3.5, 4.2, 4.8, 5.3, 5.62, 5.75, 5.8], R = TILT.R;
      const chord = (r) => (r < 1.05 ? lerp(0.34, 0.86, clamp((r - 0.5) / 0.5, 0, 1) ** 0.8) : lerp(0.86, 0.559, (r - 1.05) / (R - 1.05))), tk = (r) => (r < 1.05 ? lerp(0.62, 0.28, clamp((r - 0.5) / 0.55, 0, 1)) : lerp(0.28, 0.09, clamp((r - 1.05) / 3.4, 0, 1)));
      const us = [0, 0.02, 0.08, 0.2, 0.38, 0.6, 0.82, 1], prof = (t) => [...us.map((u) => [u, thick(u, t)]), ...[...us].reverse().slice(1, -1).map((u) => [u, -thick(u, t)])];
      const rows = span.map((r) => {
        const a = (10 + 47.5 * (0.75 - Math.max(r, 0.8) / R)) * DEG, c = chord(r) * (r > 5.7 ? 0.9 : 1);
        return prof(tk(r)).map(([u, h]) => { const e = (0.27 - u) * c, k = h * c; return V(r, le * (e * Math.cos(a) - k * Math.sin(a)), e * Math.sin(a) + k * Math.cos(a)); });
      });
      const angle = (i * 2 * Math.PI) / 3 + Math.PI / 2, m = new THREE.Matrix4().makeTranslation(base[0], base[1] + TILT.up, base[2] + TILT.hub).multiply(RZ(angle)), back = m.clone().invert();
      const bg = solid(rows);
      blade.push(part(bg, MAT.dark, white, { tex: (q) => q.map((p) => { const l = p.clone().applyMatrix4(back), r = Math.max(l.x, 0.42), a = (10 + 47.5 * (0.75 - Math.max(r, 0.8) / R)) * DEG, e = le * l.y * Math.cos(a) + l.z * Math.sin(a); return inPlace(OUT, OUT.blade, (r - 0.42) / (R - 0.42), clamp(0.27 - e / chord(r), 0, 1)); }) }));
      // The cuff where it goes into the spinner.
      blade.push(part(new THREE.CylinderGeometry(0.15, 0.17, 0.3, 24).applyMatrix4(RZ(-Math.PI / 2)).applyMatrix4(T(0.42, 0, 0)), MAT.dark, C("#2b2e31")));
      nodes[`blade${nm}${i}`] = { parts: blade, translation: [0, 0, 0], rotation: [0, 0, Math.sin(angle / 2), Math.cos(angle / 2)], parent: "proprotor" + nm, moving: true };
    }
  }

  // ---------------------------------------------------------------- the tail
  // A thick tailplane right across the end of the body, a fin on each tip, the elevator behind it all.
  {
    const TY = 2.75, TC = 2.15, TT = 0.17, tp = (x, [u, h]) => V(x, TY + h * TC, Z(15.25) - u * TC), UE = (16.62 - 15.25) / TC, UB = (16.46 - 15.25) / TC;
    const tailTex = (q, c, n) => q.map((p) => inPlace(OUT, OUT.tail, Math.abs(p.x) / 2.5, (Z(15.2) - p.z) / 2.3));
    const f = front(TT, UB), r = rear(TT, UE);
    for (const side of [1, -1]) {
      add("body", part(solid([0.9, 1.7, 2.52].map((x) => f.map((p) => tp(side * x, p)))), XMAT.skin, white, { tex: tailTex }));
      nodes["elev" + (side > 0 ? "L" : "R")] = asNode([part(solid([0.006, 1.2, 2.46].map((x) => r.map((p) => tp(side * x, p)))), XMAT.skin, white, { tex: tailTex })], tp(0, [UE, 0]), V(1, 0, 0), V(0, 1, 0), { moving: true });
      // The fin: S of the front edge, S of the back edge at each height.
      const FX = 2.61, front_ = (h) => (h > 2.75 ? lerp(14.95, 15.95, (h - 2.75) / 2.6) : lerp(15.5, 14.95, (h - 1.88) / 0.87)), back_ = (h) => (h < 2.05 ? lerp(16.72, 17.25, (h - 1.86) / 0.19) : lerp(17.25, 17.15, (h - 2.05) / 3.35)), RH = (h) => lerp(16.62, 16.8, (h - 3.4) / 1.8);
      const finTex = (q) => q.map((p) => inPlace(OUT, OUT.fin, (Z(14.9) - p.z) / 2.42, (5.46 - p.y) / 3.66));
      const lens = (h, s0, s1, w = 1, cut = 1) => { const c = s1 - s0, us = [0, 0.01, 0.05, 0.14, 0.3, 0.5, 0.7, 0.86, 1], t = (u) => Math.max(0.006, thick(u, 0.115) * 2.2) * w; return [...us.map((u) => [u * cut, 1]), ...[...us].reverse().slice(1, -1).map((u) => [u * cut, -1])].map(([u, k]) => V(side * FX + k * (u === 0 ? 0 : t(u)), h, Z(s0 + c * u))); };
      const fin = (hs, cutAt) => solid(hs.map(([h, w]) => { const a = front_(h), b = back_(h); return lens(h, a, b, w ?? 1, cutAt ? (cutAt(h) - a) / (b - a) : 1); }));
      const F = (g) => add("body", part(g, XMAT.skin, white, { tex: finTex }));
      F(fin([[1.86, 0.35], [1.88, 0.7], [1.93, 0.95], [2.05], [2.4], [2.75], [3.1], [3.385]]));
      F(fin([[3.385], [4.3], [5.215]], (h) => RH(h) - 0.1));
      F(fin([[5.215], [5.32, 0.95], [5.38, 0.7], [5.41, 0.35]]));
      const rud = [3.4, 4.3, 5.2].map((h) => { const a = front_(h), b = back_(h), sh = RH(h), c = b - a, R = thick((sh - a) / c, 0.115) * 2.2 * 0.97, out = []; for (let k = 0; k <= 8; k++) { const q = Math.PI / 2 + (k / 8) * Math.PI; out.push([sh + Math.cos(q) * R * 0.95, Math.sin(q) * R]); } return [...out, [lerp(sh, b, 0.5), -R * 0.62], [b, -0.006], [b, 0.006], [lerp(sh, b, 0.5), R * 0.62]].map(([s, x]) => V(side * FX + x, h, Z(s))); });
      const h0 = V(side * FX, 3.4, Z(RH(3.4))), h1 = V(side * FX, 5.2, Z(RH(5.2)));
      nodes["rudder" + (side > 0 ? "L" : "R")] = asNode([part(solid(rud), XMAT.skin, white, { tex: finTex })], h0, h1.clone().sub(h0), V(-1, 0, 0), { moving: true });
    }
  }

  // ---------------------------------------------------------------- landing gear
  const tyreGeo = (R, w) => { const p = [[0.001, -0.3], [0.5, -0.36], [0.56, -0.44], [0.72, -0.5], [0.88, -0.45], [0.97, -0.3], [1, -0.12], [1, 0.12], [0.97, 0.3], [0.88, 0.45], [0.72, 0.5], [0.56, 0.44], [0.5, 0.36], [0.001, 0.3]]; return new THREE.LatheGeometry(p.map(([r, x]) => new THREE.Vector2(r * R, x * w)), 32).applyMatrix4(RZ(Math.PI / 2)); };
  const pair = (R, w, gap) => [-1, 1].map((s) => { const pt = wheel(part(tyreGeo(R, w), MAT.rubber, white, { smooth: true }), OUT, R, R * 0.55); pt.geo.applyMatrix4(T((s * gap) / 2, 0, 0)); return pt; });
  const worldOf = (n) => new THREE.Matrix4().compose(V(...n.translation), new THREE.Quaternion(...n.rotation), V(1, 1, 1));
  const adopt = (parentName, child) => { const m = worldOf(nodes[parentName]).invert().multiply(worldOf(child)), t = V(0, 0, 0), q = new THREE.Quaternion(); m.decompose(t, q, V(1, 1, 1)); return { ...child, translation: [t.x, t.y, t.z], rotation: [q.x, q.y, q.z, q.w], parent: parentName, moving: true }; };
  const leg = (name, wn, P, W, to, R, w, gap, extra) => {
    const u = W.clone().sub(P).normalize(), d = to.clone().normalize(), axis = u.clone().cross(d).normalize();
    rig.retractDeg[name] = +((Math.acos(u.dot(d)) * 180) / Math.PI).toFixed(1);
    const M_ = (a) => P.clone().lerp(W, a);
    nodes[name] = asNode([
      part(cylinderBetween(P, M_(0.62), 0.062, 16), MAT.metal, C("#c9cdd2")), part(cylinderBetween(M_(0.56), M_(0.99), 0.044, 16), MAT.metal, cRod), part(cylinderBetween(M_(0.6), M_(0.64), 0.07, 16), MAT.metal, C("#a8adb3")),
      part(cylinderBetween(W.clone().add(V(-gap / 2, 0, 0)), W.clone().add(V(gap / 2, 0, 0)), 0.04, 12), MAT.metal, cMetal), ...extra(M_),
    ], P, axis, u.clone().negate(), { moving: true });
    nodes[wn] = adopt(name, { parts: pair(R, w, gap), translation: [W.x, W.y, W.z], rotation: [0, 0, 0, 1] });
    rig.wheelRadius[wn] = R;
  };
  const links = (M_, dz) => [[0.5, 0.74], [0.95, 0.74]].map(([a, b]) => part(cylinderBetween(M_(a).add(V(0, 0, dz * 0.4)), M_(b).add(V(0, 0, dz)), 0.017, 8), MAT.metal, cMetal));
  for (const side of [1, -1]) leg(side > 0 ? "gearL" : "gearR", side > 0 ? "wheelL" : "wheelR", V(side * 2.0, 1.2, -0.02), V(side * 2.035, 0.35, 0), V(side * -0.4, -0.12, -0.9), 0.35, 0.22, 0.38, (M_) => [part(cylinderBetween(V(side * 1.98, 1.12, -0.62), M_(0.5), 0.034, 10), MAT.metal, cMetal), ...links(M_, 0.12)]);
  leg("gearN", "wheelN", V(0, 0.86, Z(1.42)), V(0, 0.28, Z(1.42)), V(0, 0.08, -1), 0.28, 0.17, 0.34, (M_) => [part(cylinderBetween(V(0, 0.72, Z(1.98)), M_(0.45), 0.028, 10), MAT.metal, cMetal), ...links(M_, 0.1)]);
  {
    const parts = [], dp = spotAt(OUT, SPOTS, "paint"), plate = (w, h, d, m) => part(boxM(w, h, d, m), XMAT.matte, white, { tex: (q, c, n) => { const inv = m.clone().invert(), ax = V(1, 0, 0).transformDirection(m); return Math.abs(n.dot(ax)) > 0.6 ? q.map((p) => { const l = p.clone().applyMatrix4(inv); return inPlace(OUT, OUT.door, 0.5 - l.z / d, 0.5 - l.y / h); }) : [dp, dp, dp]; } });
    // The nose wheels' pair of long doors, hanging either side (the belly rises ahead of them), and the bay between.
    const under = (z, x) => { const f = sec(z); return f.mid - (f.mid - f.bot) * (1 - Math.min(1, x / f.hw) ** f.eB) ** (1 / f.eB); };
    for (const side of [1, -1]) { const za = Z(1.12), zb = Z(2.28), x = 0.34, rise = Math.atan2(under(za, x) - under(zb, x), za - zb); parts.push(plate(0.022, 0.36, za - zb, tilt(side * (x + 0.05), (under(za, x) + under(zb, x)) / 2 - 0.165, (za + zb) / 2, -rise, 0, side * 0.24))); }
    const bay = (zs, x0, x1, y) => parts.push(part(orient(strip(zs.map((z) => [0, 0.25, 0.5, 0.75, 1].map((k) => { const x = lerp(x0, x1, k); return V(x, y(z, x) - 0.012, z); }))), () => V(0, -1, 0)), MAT.dark, cBlack, { spot: "black", noAO: true }));
    bay([1.14, 1.3, 1.5, 1.7, 1.9, 2.1, 2.26].map(Z), -0.32, 0.32, (z, x) => under(z, Math.abs(x)));
    // (Each main bay runs up round the sponson's lower corner; its door hangs out from the top edge of it.)
    const sB = [8.14, 8.5, 8.9, 9.38], corner = (s) => { const r = ringSP(s), out = [[1.5, r[0][1]]]; for (const p of r) if (p[0] > 1.5 && p[1] < 0.99 && p[1] >= r[0][1]) out.push(p); return out; };
    for (const side of [1, -1]) {
      const n = Math.min(...sB.map((s) => corner(s).length));
      parts.push(part(strip(sB.map((s) => corner(s).slice(0, n).map(([x, y], k, a) => { const q = a[Math.min(k + 1, a.length - 1)], w = a[Math.max(k - 1, 0)], tx = q[0] - w[0], ty = q[1] - w[1], l = Math.hypot(tx, ty) || 1; return V(side * (x + (ty / l) * 0.012), y - (tx / l) * 0.012, Z(s)); }))), MAT.dark, cBlack, { spot: "black", noAO: true }));
      bay([9.36, 9.7, 10.1, 10.35].map(Z), side * 1.5, side * 1.85, () => 0.462);
      const arc = [[2.15, 0.93], [2.3, 0.9], [2.42, 0.81], [2.5, 0.66]], th = 0.02, sec_ = [...arc, ...[...arc].reverse().map(([x, y]) => [x - th * 0.6, y - th])];
      // (Its ends closed straight across the thickness: a fan from the middle of a bent section lies over itself and flashes.)
      const door = [8.1, 9.42].map((s) => sec_.map(([x, y]) => V(side * x, y, Z(s)))), N = sec_.length, add_ = (g) => parts.push(part(g, MAT.paint, C("#a3a9aa")));
      add_(faceted(solid(door, [false, false])));
      door.forEach((r, k) => add_(orient(strip([0, 1, 2, 3].map((q) => [r[q], r[N - 1 - q]])), () => V(0, 0, k ? -1 : 1))));
    }
    nodes.gearDoors = { parts, moving: true };
  }

  // ---------------------------------------------------------------- the small things outside
  {
    // The refuelling probe, drawn in: only its round tip shows, low on the right of the nose.
    { const p = V(-0.52, 0.98, 0), z = (() => { for (let q = Z_NOSE; q > 5; q -= 0.01) if (halfW(q, p.y) >= Math.abs(p.x)) return q; return Z_NOSE; })();
      add("body", part(lathe([[0.001, 0.13], [0.045, 0.12], [0.06, 0.09], [0.062, 0.03]], 24, T(p.x, p.y, z)), MAT.metal, C("#5a5f63"), { smooth: true })); add("body", part(lathe([[0.062, 0.035], [0.1, 0.03], [0.115, 0.0], [0.12, -0.12]], 24, T(p.x, p.y, z)), MAT.paint, cPaint, { smooth: true })); }
    // The infra-red camera's turret under the chin.
    add("body", part(new THREE.CylinderGeometry(0.21, 0.24, 0.16, 28).applyMatrix4(T(0, 0.79, Z(0.77))), MAT.paint, cPaint));
    add("body", part(new THREE.SphereGeometry(0.225, 28, 18).applyMatrix4(T(0, 0.67, Z(0.77))), MAT.dark, C("#3a3e42"), { spot: "satin" }));
    for (const [x, r] of [[-0.075, 0.062], [0.085, 0.045]]) add("body", part(new THREE.CylinderGeometry(r, r, 0.03, 20).applyMatrix4(tilt(x, 0.655, Z(0.77) + 0.203, Math.PI / 2)), MAT.dark, C("#101418"), { spot: "gloss" }));
    // Warning sensors at the corners of the nose and tail; formation strips; aerials; steps; the hoist's eye over the crew door.
    const on = (z, y, side, out = 0) => V(side * (halfW(z, y) + out), y, z);
    for (const side of [1, -1]) {
      const p = on(Z(0.88), 1.02, side, -0.01), R = tilt(p.x, p.y, p.z, 0, side * 0.75).multiply(tilt(0, 0, 0, Math.PI / 2));
      add("body", part(new THREE.CylinderGeometry(0.085, 0.1, 0.1, 20).applyMatrix4(R), MAT.paint, cPaint)); add("body", part(new THREE.SphereGeometry(0.066, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2).applyMatrix4(R.clone().multiply(T(0, 0.045, 0))), MAT.dark, C("#15181c"), { spot: "gloss" }));
      const t = on(Z(14.35), 2.72, side, -0.03); add("body", part(new THREE.SphereGeometry(0.085, 18, 12).applyMatrix4(T(t.x, t.y, t.z)), MAT.paint, cPaint)); add("body", part(new THREE.SphereGeometry(0.05, 14, 10).applyMatrix4(T(t.x + side * 0.05, t.y, t.z)), MAT.dark, C("#15181c"), { spot: "gloss" }));
      for (const [s, y, l] of [[3.2, 1.36, 0.3], [13.9, 2.5, 0.45]]) { const q = on(Z(s), y, side, 0.003); add("body", part(box(0.012, 0.05, l, q.x, q.y, q.z), MAT.paint, C("#b9c58a"))); }
      add("body", part(box(0.012, 0.42, 0.05, side * (2.61 + 0.118), 4.5, Z(16.25)), MAT.paint, C("#b9c58a")));
      // A handrail and the box of flares on the sponson.
      add("body", part(box(0.02, 0.2, 0.34, side * 2.172, 1.0, Z(7.6)), MAT.dark, C("#2c3034")));
      for (const s of [3.7, 4.15]) { const q = on(Z(s), 0.86, side, 0); if (side < 0) add("body", part(box(0.02, 0.06, 0.16, q.x, q.y, q.z), MAT.dark, cBlack, { spot: "black" })); }
      // Wipers, parked upright beside the middle post: the blade lies along the bent glass, the arm comes up from its foot.
      const w = (s, a, out) => ringPt(Z(s), side > 0 ? a * DEG : Math.PI - a * DEG, -out), lie = [1.42, 1.54, 1.66, 1.78, 1.9].map((q) => w(q, 78, 0.012)), holds = w(1.66, 78, 0.032);
      for (let k = 1; k < lie.length; k++) add("body", part(cylinderBetween(lie[k - 1], lie[k], 0.007, 6), MAT.dark, cBlack));
      for (const [a, b, r] of [[w(1.24, 72, 0.012), w(1.45, 76, 0.034), 0.01], [w(1.45, 76, 0.034), holds, 0.008]]) add("body", part(cylinderBetween(a, b, r, 8), MAT.dark, cBlack));
      add("body", part(cylinderBetween(holds, lie[2], 0.009, 6), MAT.dark, cBlack));
    }
    const blade = (x, y, z, h, l, up = 1) => { const g = new THREE.BoxGeometry(0.026, h, l, 1, 1, 1), p = g.attributes.position; for (let k = 0; k < p.count; k++) if (p.getY(k) * up > 0) p.setZ(k, p.getZ(k) * 0.6 - l * 0.3); g.computeVertexNormals(); add("body", part(g.applyMatrix4(T(x, y + (up * h) / 2 - up * 0.02, z)), MAT.paint, cPaint)); };
    for (const [s, h, l] of [[11.2, 0.17, 0.3], [12.6, 0.22, 0.22]]) blade(0, roofY(Z(s), 0), Z(s), h, l);
    // The strakes along the edge of the roof ahead of the wing.
    for (const side of [1, -1]) { const y = 2.66, x0 = halfW(Z(4.2), y) - 0.03, g = faceted(solid([-0.008, 0.008].map((d) => [[0, 3.72], [0.1, 3.95], [0.17, 4.3], [0.17, 4.62], [0, 4.62]].map(([x, s]) => V(side * (x0 + x), y + d, Z(s)))))); add("body", part(g, MAT.paint, cPaint)); }
    for (const s of [4.6, 9.9]) blade(0.35, 0.46, Z(s), 0.16, 0.2, -1);
    add("body", part(lathe([[0.15, 0.03], [0.15, 0.06], [0.11, 0.1], [0.001, 0.115]], 24, tilt(0, 2.8 - 0.05, Z(3.95), -Math.PI / 2)), MAT.paint, C("#aeb4b8"), { smooth: true })); // a satellite aerial
    // Cargo hooks.
    for (const s of [6.9, 9.0]) { add("body", part(box(0.14, 0.05, 0.24, 0, 0.445, Z(s)), MAT.metal, C("#5d6366"))); add("body", part(new THREE.TorusGeometry(0.055, 0.017, 10, 20, Math.PI * 1.55).applyMatrix4(RY(Math.PI / 2)).applyMatrix4(T(0, 0.37, Z(s))), MAT.metal, C("#9aa0a4"))); }
    for (const x of [0.13, -0.13]) add("body", part(new THREE.CylinderGeometry(0.075, 0.075, 0.05, 18).applyMatrix4(T(x, 0.468, Z(3.0))), MAT.white, C("#fff6e0"), { noAO: true }));
    add("body", part(new THREE.SphereGeometry(0.045, 10, 6).applyMatrix4(T(-2.61, 5.42, Z(16.6))), MAT.navRed, white, { noAO: true }));
    nodes.beacon = { parts: [part(new THREE.SphereGeometry(0.07, 12, 8), MAT.navRed, white, { noAO: true })], translation: [0, 3.86, Z(7.4)] };
    for (const side of [1, -1]) for (const b of registration(REGISTRATION, side, (z, y) => halfW(z, y), 2.32, Z(12.95), 0.2)) add("body", part(b, XMAT.skin, C("#3d4347"), { noAO: true }));
  }

  // ---------------------------------------------------------------- the cabin
  const at = (geo, mat, colour, opts = {}) => add("body", part(geo, mat, colour, { ...INSIDE, ...opts }));
  /** One face of something that lies `m` shows a place of the picture (its own x across, y up; or z up when it faces up or down). */
  const faceOf = (place, m, w, h, face, other = "ink") => { const inv = m.clone().invert(), axis = V(...face).transformDirection(m), o = inn(other); return (q, c, n) => (n.dot(axis) > 0.55 ? q.map((p) => { const l = p.clone().applyMatrix4(inv); return face[0] ? inPlace(IN, IN[place], 0.5 - l.z / w, 0.5 - l.y / h) : inPlace(IN, IN[place], 0.5 - l.x / w, 0.5 - (face[1] ? l.z : l.y) / h); }) : [o, o, o]); };
  const FHW = wallX(0, FLOOR + 0.02) - 0.01, hwF = 0.8;
  const floorTex = (z0, len) => { const o = inn("ink"); return (q, c, n) => (n.y > 0.6 ? q.map((p) => inPlace(IN, IN.floor, 0.5 - p.x / (2 * FHW), (z0 - p.z) / len)) : [o, o, o]); };
  { const n = 8, l = (BULK_Z - RZ0) / n; for (let i = 0; i < n; i++) at(box(2 * FHW, 0.05, l, 0, FLOOR - 0.025, BULK_Z - (i + 0.5) * l), MAT.metal, white, { tex: floorTex(BULK_Z - i * l, l) }); }
  // The ramp and the door behind it: closed boxes, with the frame they shut against.
  const RHINGE = [0, FLOOR - 0.02, RZ0], DHINGE = [0, floorY(RZ2) - 0.02, RZ2];
  const turnX = (p, deg, h) => { const a = deg * DEG, y = p[1] - h[1], z = p[2] - h[2]; return [p[0], h[1] + y * Math.cos(a) - z * Math.sin(a), h[2] + y * Math.sin(a) + z * Math.cos(a)]; };
  let RAMP_OPEN = -60; const RAMS = [];
  {
    const cEdge = cPaint.clone().multiplyScalar(0.7), rim = (node, rows) => { const g = strip(rows), k = [...g.index.array], n = g.attributes.position.count, pos = [...g.attributes.position.array]; const both = indexed([...pos, ...pos], [...k, ...k.flatMap((_, i) => (i % 3 ? [] : [k[i] + n, k[i + 2] + n, k[i + 1] + n]))]); both.computeVertexNormals(); add(node, part(both, MAT.paint, cEdge, INSIDE)); };
    const zr = ZROWS.filter((z) => z <= RZ0 + 1e-6 && z >= RZ1 - 1e-6), zd = ZROWS.filter((z) => z <= RZ1 + 1e-6 && z >= RZ2 - 1e-6), under = COLS.filter((t) => t <= TR + 1e-4 || t >= Math.PI - TR - 1e-4).map((t) => (t > Math.PI / 2 ? t - Math.PI * 2 : t)).sort((a, b) => a - b);
    const top = (z, x) => V(clamp(x, -hwF, hwF), floorY(z) - 0.004, z), skinPt = (z, t) => ringPt(z, t < -Math.PI / 2 ? t + Math.PI * 2 : t);
    for (const [node, zs] of [["ramp", zr], ["rampDoor", zd]]) {
      for (const t of [TR, -Math.PI - TR]) rim(node, zs.map((z) => { const p = skinPt(z, t); return [p, top(z, p.x)]; }));
      for (const z of [zs[0], zs.at(-1)]) rim(node, [under.map((t) => skinPt(z, t)), under.map((t) => top(z, skinPt(z, t).x))]);
    }
    for (const t of [TR, Math.PI - TR]) rim("body", [...zr, ...zd.slice(1)].map((z) => [ringPt(z, t), cabinAt(z, t)]));
    rim("body", [under.map((t) => skinPt(RZ0, t)), under.map((t) => { const p = skinPt(RZ0, t); return V(clamp(p.x, -FHW, FHW), FLOOR - 0.04, RZ0); })]);
    rim("body", [under.map((t) => skinPt(RZ2, t)), under.map((t) => { const p = skinPt(RZ2, t); return V(p.x, 2.62, RZ2 - 0.01); })]);
    // The end of the hold, over the door's hinge.
    at(faceted(solid([RZ2 - 0.012, RZ2 - 0.03].map((z) => COLS.map((t) => { const p = cabinAt(RZ2, t); return V(p.x, Math.max(p.y, floorY(RZ2) - 0.02), z); })))), XMAT.quilt, white);
    // What you walk on: the ramp's floor with its treads, the toe plates at its tip, and the lined door.
    const rise = floorEnd - FLOOR, run = RZ0 - RZ1, len = Math.hypot(run, rise), ang = Math.atan2(rise, run);
    for (const k of [0, 1]) add("ramp", part(boxM(2 * hwF, 0.03, len / 2, tilt(0, FLOOR - 0.015 + rise * (0.25 + k / 2), RZ0 - run * (0.25 + k / 2), ang)), MAT.metal, white, { ...INSIDE, tex: floorTex(RZ0 - (k * run) / 2, run / 2) }));
    for (let k = 1; k < 9; k++) for (const x of [-0.5, 0.5]) add("ramp", part(boxM(0.42, 0.012, 0.03, tilt(x, FLOOR + rise * (k / 9) + 0.004, RZ0 - run * (k / 9), ang)), MAT.dark, cBlack, { ...INSIDE, spot: "dark" }));
    add("rampDoor", part(strip(zd.map((z) => [-hwF, -0.4, 0, 0.4, hwF].map((x) => V(x, floorY(z), z)))), XMAT.quilt, white, INSIDE));
    for (const z of [-0.35, -0.95, -1.5]) add("rampDoor", part(box(2 * hwF - 0.04, 0.03, 0.05, 0, floorY(RZ1 + z) + 0.012, RZ1 + z), MAT.dark, cFrame, INSIDE));
    // How far the ramp goes down: until its tip rests on the ground.
    const pts = []; for (const pt of nodes.ramp.parts) { const a = pt.geo.attributes.position; for (let k = 0; k < a.count; k += 2) pts.push([a.getX(k), a.getY(k), a.getZ(k)]); }
    for (let d = 0; d >= -70; d -= 0.25) if (Math.min(...pts.map((p) => turnX(p, d, RHINGE)[1])) <= 0.03) { RAMP_OPEN = d; break; }
    // The two rams: each turns on a bracket on the wall while its rod slides out, its end always on the ramp's edge.
    const zq = RZ0 - 1.15, A = [1.72, RZ0 - 0.55], P0 = [floorY(zq) + 0.045, zq], [, y1, z1] = turnX([0, ...P0], RAMP_OPEN, RHINGE), d0 = [P0[0] - A[0], P0[1] - A[1]], d1 = [y1 - A[0], z1 - A[1]], L0 = Math.hypot(...d0), L1 = Math.hypot(...d1), turn = (Math.atan2(d1[1], d1[0]) - Math.atan2(d0[1], d0[0])) / DEG;
    const Xx = V(0, d0[0] / L0, d0[1] / L0), Zz = V(1, 0, 0), qq = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(Xx, Zz.clone().cross(Xx), Zz)), cRam = C("#565c60"), tube = L0 - 0.09, ram = [], rod = [];
    for (const side of [1, -1]) {
      const x = side * 0.77, onX = (a, b, r, c, n = 14) => part(cylinderBetween(V(a, 0, x), V(b, 0, x), r, n), MAT.metal, c);
      ram.push(onX(-0.03, tube, 0.028, cRam), onX(tube - 0.05, tube + 0.012, 0.035, cRam), onX(-0.03, 0.05, 0.037, cRam)); rod.push(onX(tube - (L1 - L0) + 0.02, L0 - 0.02, 0.014, cRod, 10), part(cylinderBetween(V(L0, 0, x - 0.025), V(L0, 0, x + 0.025), 0.022, 12), MAT.metal, cRam));
      const wx = wallX(A[1], A[0]); at(cylinderBetween(V(x - side * 0.045, A[0], A[1]), V(side * (wx + 0.02), A[0], A[1]), 0.017, 10), MAT.metal, cRod); at(box(0.06, 0.16, 0.12, side * (wx - 0.01), A[0], A[1]), MAT.metal, cRam);
      for (const s of [-1, 1]) add("ramp", part(box(0.01, 0.085, 0.08, x + s * 0.034, P0[0] - 0.012, P0[1]), MAT.metal, cRam)); add("ramp", part(cylinderBetween(V(x - 0.044, P0[0], P0[1]), V(x + 0.044, P0[0], P0[1]), 0.011, 10), MAT.metal, cRod));
    }
    nodes.ram = { parts: ram, translation: [0, ...A], rotation: [qq.x, qq.y, qq.z, qq.w], moving: true }; nodes.ramRod = { parts: rod, translation: [0, 0, 0], parent: "ram", moving: true };
    RAMS.push({ node: "ram", axis: "z", deg: +turn.toFixed(2) }, { node: "ramRod", axis: "z", deg: 0, slide: +(L1 - L0).toFixed(3) });
    for (const [n, h] of [["ramp", RHINGE], ["rampDoor", DHINGE]]) { for (const pt of nodes[n].parts) pt.geo.applyMatrix4(T(-h[0], -h[1], -h[2])); nodes[n].translation = h; nodes[n].moving = true; }
  }
  // Frames round the walls and ceiling, the pipes and trays along it, dome lights.
  for (let z = BULK_Z - 0.35; z > RZ1; z -= 0.51) {
    if (PORTS.some((p) => Math.abs(p.zc - z) < 0.3)) continue;
    const lo = floorY(z) + 0.012, ts = COLS.filter((t) => (t > (z < RZ0 ? TR : -1.2) && t < (z < RZ0 ? Math.PI - TR : Math.PI + 1.2))), P = (t, i, dz) => { const p = cabinAt(z, t), f = sec(z), c = V(0, (floorY(z) + ceilY(z)) / 2, z); void f; const d = c.clone().sub(p).normalize(); p.addScaledVector(d, i); p.y = Math.max(p.y, lo); p.z = z + dz; return p; };
    at(faceted(strip([ts.map((t) => P(t, -0.004, 0.025)), ts.map((t) => P(t, 0.03, 0.025)), ts.map((t) => P(t, 0.03, -0.025)), ts.map((t) => P(t, -0.004, -0.025))])), XMAT.fabric, C("#6f7678"), { spot: "metal" });
  }
  at(box(0.24, 0.045, BULK_Z - RZ0 + 0.6, 0, CEIL - 0.03, (BULK_Z + RZ0) / 2 - 0.3), XMAT.fabric, C("#666d6f"), { spot: "metal" });
  for (const side of [1, -1]) for (const [x, r, c, m] of [[0.34, 0.02, cPipe, "metal"], [0.4, 0.013, cPipe, "metal"], [0.445, 0.013, C("#b08d4a"), "metal"]]) at(cylinderBetween(V(side * x, CEIL - 0.045, BULK_Z - 0.05), V(side * x, CEIL - 0.045, RZ0), r, 8), MAT.metal, c, { spot: m });
  for (const s of [4.2, 6.2, 8.2, 10.2]) for (const x of [-0.2, 0.2]) { add("body", part(box(0.13, 0.014, 0.22, x * 1.25, CEIL - 0.02, Z(s)), MAT.white, C("#f4f1e4"), { noAO: true })); at(box(0.17, 0.016, 0.26, x * 1.25, CEIL - 0.01, Z(s)), MAT.metal, C("#9da3a0")); }
  // The bulkhead behind the pilots.
  const bulkTex = () => (q) => q.map((p) => inPlace(IN, IN.bulk, 0.5 - p.x / 2.6, (3.1 - p.y) / 2.75));
  {
    const s = new THREE.Shape(COLS.map((t) => { const p = ringPt(BULK_Z, t, 0.02); return new THREE.Vector2(p.x, p.y); })), hole = new THREE.Path([[-0.34, 0.92], [0.34, 0.92], [0.34, 2.3], [0.24, 2.4], [-0.24, 2.4], [-0.34, 2.3]].map((p) => new THREE.Vector2(...p)));
    s.holes.push(hole); at(faceted(new THREE.ExtrudeGeometry(s, { depth: 0.03, bevelEnabled: false }).applyMatrix4(T(0, 0, BULK_Z - 0.015))), XMAT.quilt, C("#dfe2da"), { tex: bulkTex() });
    for (const x of [-0.36, 0.36]) at(box(0.045, 1.42, 0.07, x, 1.62, BULK_Z), MAT.dark, cFrame, { spot: "metal" }); at(box(0.52, 0.045, 0.07, 0, 2.42, BULK_Z), MAT.dark, cFrame, { spot: "metal" });
    at(box(0.72, 0.2, 0.06, 0, 0.8, BULK_Z), MAT.dark, cFrame, { spot: "metal" }); at(box(0.6, 0.025, 0.24, 0, 0.8, BULK_Z - 0.14), MAT.dark, C("#33373a"), { spot: "metal" }); // the step up
  }
  // Behind it on the left the radio racks; on the right the crew door, seen from inside.
  { const x = 0.62, m = tilt(x, 1.8, BULK_Z - 0.18); at(boxM(0.42, 0.9, 0.3, m), MAT.dark, white, { tex: faceOf("box", m, 0.42, 0.9, [0, 0, -1]) }); at(box(0.42, 0.6, 0.3, x, 1.03, BULK_Z - 0.18), MAT.dark, C("#474d50"), { spot: "metal" }); }
  at(new THREE.CylinderGeometry(0.055, 0.055, 0.32, 18).applyMatrix4(T(-0.52, 1.25, BULK_Z - 0.08)), MAT.dark, C("#c22a22"), { spot: "gloss" }); at(new THREE.SphereGeometry(0.055, 16, 6, 0, Math.PI * 2, 0, Math.PI / 2).applyMatrix4(T(-0.52, 1.41, BULK_Z - 0.08)), MAT.dark, C("#c22a22"), { spot: "gloss" }); at(box(0.03, 0.05, 0.08, -0.52, 1.48, BULK_Z - 0.08), MAT.dark, cGrip);
  {
    const zs = [DOOR.z1 - 0.03, (DOOR.z0 + DOOR.z1) / 2 + 0.2, (DOOR.z0 + DOOR.z1) / 2 - 0.2, DOOR.z0 + 0.03], x = (y, z) => -(wallX(z, y) - 0.012), o = inn("ink"); void o;
    const edge = (y) => at(faceted(cylinderBetween(V(x(y, zs[0]), y, zs[0]), V(x(y, zs[3]), y, zs[3]), 0.016, 8)), MAT.dark, cFrame, { spot: "metal" });
    for (const y of [0.84, 1.5, 1.56, 2.36]) edge(y);
    for (const z of [zs[0], zs[3]]) for (const [a, b] of [[0.84, 1.17], [1.17, 1.5], [1.56, 1.9], [1.9, 2.15], [2.15, 2.36]]) at(cylinderBetween(V(x(a, z), a, z), V(x(b, z), b, z), 0.016, 8), MAT.dark, cFrame, { spot: "metal" });
    at(box(0.035, 0.035, 0.2, x(1.4, 4.95) + 0.035, 1.4, 4.95), MAT.metal, C("#d8b02a")); for (const z of [4.87, 5.03]) at(box(0.05, 0.022, 0.022, x(1.4, z) + 0.012, 1.4, z), MAT.metal, C("#d8b02a"));
  }
  // Twelve folding seats along each wall, facing across.
  const SEAT_Y = 1.13, WX = Math.min(wallX(0, 1.2), wallX(0, 1.6)), Z_A = Z(4.62), Z_B = Z(10.5), troop = [], N_S = 12;
  for (const side of [1, -1]) {
    const w = (Z_A - Z_B) / N_S, fx = side * (WX - 0.45), bx = side * (WX - 0.04);
    for (let i = 0; i < N_S; i++) {
      const zc = Z_A - (i + 0.5) * w, L = w - 0.03;
      const top = [], bottom = [], us = [0, 0.12, 0.3, 0.5, 0.7, 0.88, 1], vs = [0, 0.25, 0.5, 0.75, 1];
      for (const u of us) { const y = (v) => SEAT_Y + 0.02 - 0.02 * Math.sin(Math.PI * u) * Math.sin(Math.PI * v), P = (v, d) => V(side * (WX - 0.06 - 0.4 * u), y(v) - d, zc + L / 2 - L * v); top.push(vs.map((v) => P(v, 0))); bottom.push(vs.map((v) => P(v, 0.035))); }
      const tex = (q) => q.map((p) => inPlace(IN, IN.troopC, (zc + L / 2 - p.z) / L, (WX - 0.06 - side * p.x) / 0.4)); at(strip(top), XMAT.fabric, white, { tex }); at(strip(bottom), XMAT.fabric, white, { tex });
      // (A cushion's edge all round: seen from the side it is a pad, not a bare sheet.)
      const ringA = [...top[0], ...top.slice(1, -1).map((r) => r.at(-1)), ...[...top.at(-1)].reverse(), ...top.slice(1, -1).reverse().map((r) => r[0])], ringB = [...bottom[0], ...bottom.slice(1, -1).map((r) => r.at(-1)), ...[...bottom.at(-1)].reverse(), ...bottom.slice(1, -1).reverse().map((r) => r[0])]; at(strip([ringA, ringB], true), XMAT.fabric, C("#3a3f35"), { spot: "fabric" });
      at(box(0.03, 0.5, L, bx, SEAT_Y + 0.3, zc), XMAT.fabric, white, { tex: (q, c, n) => (n.x * side < -0.6 ? q.map((p) => inPlace(IN, IN.troopB, (zc + L / 2 - p.z) / L, (SEAT_Y + 0.55 - p.y) / 0.5)) : q.map(() => inPlace(IN, IN.troopB, 0.5, 0.5))) });
      at(pad(0.05, 0.15, L * 0.62, bx - side * 0.012, SEAT_Y + 0.64, zc, 0, 0.02), XMAT.fabric, C("#454a3e"), { spot: "fabric" });
      for (const s of [-1, 1]) at(box(0.2, 0.005, 0.045, side * (WX - 0.2), SEAT_Y + 0.026, zc + s * L * 0.4, 0, s * side * 0.12), XMAT.fabric, C("#55584a"), { spot: "fabric" }); at(box(0.05, 0.012, 0.055, side * (WX - 0.31), SEAT_Y + 0.03, zc + L * 0.4 - 0.012, 0, side * 0.12), MAT.metal, cKnob);
      const zp = zc - w / 2 + 0.03; at(cylinderBetween(V(fx, SEAT_Y - 0.02, zp), V(side * (WX - 0.4), FLOOR + 0.01, zp + 0.04), 0.013, 8), MAT.metal, cTube); at(cylinderBetween(V(fx, SEAT_Y - 0.03, zp), V(bx, 0.82, zp), 0.01, 6), MAT.metal, cTube); at(cylinderBetween(V(bx, 0.72, zp - 0.03), V(bx, SEAT_Y + 0.74, zp - 0.03), 0.013, 8), MAT.metal, cTube);
      troop.push({ side, zc });
    }
    at(cylinderBetween(V(fx, SEAT_Y - 0.012, Z_A), V(fx, SEAT_Y - 0.012, Z_B), 0.017, 10), MAT.metal, cTube); at(cylinderBetween(V(bx, SEAT_Y + 0.74, Z_A), V(bx, SEAT_Y + 0.74, Z_B), 0.014, 10), MAT.metal, cTube);
  }

  // ---------------------------------------------------------------- the cockpit
  const FY = 0.92, PZ = Z(1.6), SZ = PZ - 1.17, CX = 0.56;
  at(faceted(solid([PZ + 0.12, PZ - 0.5, PZ - 1.0, BULK_Z].map((z) => { const w = Math.min(halfW(z, FY), halfW(z, FY - 0.05)) - 0.05; return [V(-w, FY - 0.045, z), V(w, FY - 0.045, z), V(w, FY, z), V(-w, FY, z)]; }))), XMAT.fabric, C("#3a3e40"), { spot: "dark" });
  // The panel: one flat board (its edge follows the nose), with a column standing out from it in the middle.
  const PY0 = 1.17, PY1 = 1.8, panelW = (y) => Math.min(0.96, halfW(PZ + 0.06, y) - 0.06), dark3 = [0, 0, 0].map(() => inn("ink"));
  const onPanel = (p) => inPlace(IN, IN.panel, 0.5 - p.x / 2, (PY1 - p.y) / (PY1 - PY0));
  { const ys = [PY0, 1.3, 1.46, 1.62, 1.72, PY1], ring = (z) => [...ys.map((y) => V(panelW(y), y, z)), ...[...ys].reverse().map((y) => V(-panelW(y), y, z))]; at(faceted(solid([ring(PZ), ring(PZ + 0.06)])), MAT.dark, white, { tex: (q, c, n) => (n.z < -0.6 ? q.map(onPanel) : dark3) }); }
  const face = (x, y, z, w, h, place, rx = 0) => { const m = tilt(x, y, z, rx); at(boxM(w, h, 0.003, m), MAT.dark, white, { tex: faceOf(place, m, w, h, [0, 0, -1]), lit: true, noAO: true, noOcclude: true }); };
  const DW = 0.2, DH = 0.215, MY = 1.475;
  const screen = (x, y, z, w, h, place) => {
    at(padM(w + 0.05, h + 0.055, 0.032, tilt(x, y, z - 0.008), 0.01), MAT.dark, cBlack, { noAO: true }); face(x, y, z - 0.0255, w, h, place);
    for (let k = 0; k < 6; k++) { for (const s of [1, -1]) { at(box(0.018, 0.009, 0.007, x + (k - 2.5) * 0.03, y + s * (h / 2 + 0.013), z - 0.0265), MAT.dark, C("#70767b"), { noAO: true }); at(box(0.009, 0.018, 0.007, x + s * (w / 2 + 0.012), y + (k - 2.5) * 0.032, z - 0.0265), MAT.dark, C("#70767b"), { noAO: true }); } }
  };
  // Two big displays before each pilot: flying outboard, the map or the nacelles and engines inboard.
  for (const [x, p] of [[0.735, "pfd"], [0.48, "map"], [-0.48, "eng"], [-0.735, "pfd"]]) screen(x, MY, PZ, DW, DH, p);
  const colZ = PZ - 0.075;
  at(faceted(solid([colZ, PZ + 0.02].map((z) => [[0.2, 1.8], [0.2, 1.02], [-0.2, 1.02], [-0.2, 1.8]].map(([x, y]) => V(x, y, z))))), MAT.dark, C("#33373a"), { spot: "metal" });
  screen(0.095, 1.66, colZ, 0.115, 0.1, "cdu2"); screen(0, 1.385, colZ, 0.2, 0.2, "eng2");
  { const x = -0.1, m = tilt(x, 1.66, colZ - 0.0255); at(padM(0.135, 0.13, 0.034, tilt(x, 1.66, colZ - 0.008), 0.01), MAT.dark, cBlack, { noAO: true }); at(boxM(0.1, 0.1, 0.003, m), MAT.dark, white, { tex: faceOf("sfd", m, 0.1, 0.1, [0, 0, -1]), lit: true, noAO: true, noOcclude: true }); }
  for (const [x, node, y, R, z] of [[0.735, "attBall", MY + 0.0344, 0.07, PZ - 0.0285], [-0.735, "attBall2", MY + 0.0344, 0.07, PZ - 0.0285], [-0.1, "attBall3", 1.6665, 0.0295, colZ - 0.0285]]) {
    const m = tilt(x, y, z), pt = layOn(part(new THREE.CircleGeometry(R, 40).applyMatrix4(RY(Math.PI)), MAT.dark, white, { ...INSIDE, noAO: true, noOcclude: true }), (q) => q.map((p) => inPlace(IN, IN.ball, 0.5 - p.x / (2 * R), 0.5 - p.y / (2 * R)))); void m;
    pt.laid = pt.lit = true; nodes[node] = { parts: [pt], translation: [x, y, z] };
    for (const s of [-1, 1]) at(box(R * 0.35, R * 0.06, 0.002, x + s * R * 0.35, y, z - 0.002), MAT.dark, C("#ffcf33"), { spot: "gloss", noAO: true }); at(box(R * 0.07, R * 0.07, 0.002, x, y, z - 0.002), MAT.dark, C("#ffcf33"), { spot: "gloss", noAO: true });
  }
  // The hood over it with a lit strip under its edge, a readout before each pilot, and the control unit on top in the middle.
  {
    const rows = [], N = 28;
    for (const [z, y, w] of [[PZ - 0.13, 1.79, 0.9], [PZ - 0.145, 1.805, 0.9], [PZ - 0.13, 1.823, 0.9], [PZ - 0.03, 1.836, 0.9], [PZ + 0.1, 1.838, 0.84], [PZ + 0.24, 1.82, 0.7]]) rows.push(Array.from({ length: N + 1 }, (_, k) => { const u = (k / N) * 2 - 1; return V(u * Math.min(w, halfW(z, y) - 0.05), y - 0.03 * Math.abs(u) ** 4, z); }));
    at(orient(strip(rows), (m) => V(0, m.y > 1.81 ? 1 : 0.2, m.y > 1.81 ? 0 : -1)), MAT.dark, white, { smooth: true, tex: (q) => q.map((p) => inPlace(IN, IN.hood, 0.5 - p.x / 2, clamp((PZ + 0.25 - p.z) / 0.4, 0, 1))) }); at(box(1.7, 0.02, 0.15, 0, 1.788, PZ - 0.055), MAT.dark, cBlack, { spot: "fabric" });
    for (const x of [0.58, 0, -0.58]) at(box(0.24, 0.01, 0.014, x, 1.774, PZ - 0.118), MAT.dark, C("#dff3ee"), { spot: "gloss", noAO: true, lit: true });
    for (const s of [1, -1]) { at(padM(0.26, 0.05, 0.05, tilt(s * 0.58, 1.725, PZ - 0.02), 0.008), MAT.dark, cBlack, { noAO: true }); face(s * 0.58, 1.725, PZ - 0.0465, 0.17, 0.028, "bar"); }
    const m = tilt(0, 1.87, PZ - 0.06, 0.12); at(padM(0.42, 0.1, 0.13, m, 0.012), MAT.dark, C("#26292c"), { spot: "dark" }); const f = tilt(0, 1.8705, PZ - 0.126, 0.12); at(boxM(0.38, 0.08, 0.004, f), MAT.dark, white, { tex: faceOf("fcp", f, 0.38, 0.08, [0, 0, -1]) });
  }
  // Under the middle column: two keyboards on a sloping board, then the console between the seats.
  {
    const kb = tilt(0, 1.13, colZ - 0.115, 0.62); at(padM(0.4, 0.27, 0.05, kb, 0.01), MAT.dark, C("#2b2e31"), { spot: "metal" });
    for (const x of [0.097, -0.097]) { const m = kb.clone().multiply(T(x, 0, -0.028)); at(boxM(0.18, 0.24, 0.006, m), MAT.dark, white, { tex: faceOf("keys", m, 0.18, 0.24, [0, 0, -1]) }); }
    const z0 = colZ - 0.17, z1 = SZ + 0.24, m = tilt(0, FY + 0.075, (z0 + z1) / 2); at(boxM(0.36, 0.15, z0 - z1, m), MAT.dark, white, { tex: faceOf("console", m, 0.36, z0 - z1, [0, 1, 0]) });
    // The engine control levers on it, and the parking brake.
    for (const x of [0.05, -0.05]) { at(cylinderBetween(V(x, FY + 0.14, z0 - 0.17), V(x, FY + 0.25, z0 - 0.13), 0.009, 10), MAT.metal, cKnob); at(padM(0.05, 0.03, 0.04, tilt(x, FY + 0.262, z0 - 0.126), 0.01), MAT.dark, cGrip, { spot: "gloss" }); }
    at(cylinderBetween(V(0.13, FY + 0.14, z0 - 0.2), V(0.13, FY + 0.19, z0 - 0.2), 0.008, 10), MAT.metal, cKnob); at(padM(0.07, 0.018, 0.024, tilt(0.13, FY + 0.195, z0 - 0.2), 0.008), MAT.dark, C("#d8b02a"), { spot: "gloss" });
    // Overhead: switches, reading the right way up from the seats, between the two roof windows.
    const oz = Z(2.7), oy = Math.min(roofY(Z(2.4), 0.3), roofY(Z(3), 0.3)) - CK_LIN - 0.045, o = tilt(0, oy, oz); at(boxM(0.56, 0.07, 0.6, o), MAT.dark, white, { tex: faceOf("overhead", o, 0.56, -0.6, [0, -1, 0]) });
    at(cylinderBetween(V(0, ringPt(Z(2.1), Math.PI / 2, CK_LIN).y, Z(2.1)), V(0, 2.44, Z(2.08)), 0.008, 8), MAT.metal, cMetal); at(pad(0.08, 0.07, 0.075, 0, 2.41, Z(2.08), 0, 0.02), MAT.dark, cGrip); at(new THREE.CircleGeometry(0.025, 24).applyMatrix4(RY(Math.PI)).applyMatrix4(T(0, 2.41, Z(2.08) - 0.0385)), MAT.dark, C("#e9e7dc"), { spot: "gloss" });
  }
  // The pilots' armoured seats; the stick on its arm between the knees; the thrust lever at the left hand; pedals.
  const TCL = [];
  for (const side of [1, -1]) {
    const x = side * CX, cShell = C("#4d5355");
    for (const s of [-1, 1]) at(box(0.045, 0.05, 0.74, x + s * 0.17, FY + 0.025, SZ), MAT.metal, C("#83898c"));
    at(padM(0.4, 0.31, 0.4, tilt(x, FY + 0.195, SZ), 0.03), MAT.dark, C("#2f3335")); at(pad(0.5, 0.08, 0.5, x, FY + 0.36, SZ, 0, 0.035), XMAT.fabric, cShell, { spot: "leather" });
    const cu = tilt(x, FY + 0.44, SZ + 0.01, -0.05), bk = tilt(x, FY + 0.82, SZ - 0.25, -0.2), hd = tilt(x, FY + 1.3, SZ - 0.36, -0.12);
    at(padM(0.44, 0.08, 0.46, cu, 0.035), XMAT.fabric, white, { tex: faceOf("crewC", cu, 0.44, 0.46, [0, 1, 0]) }); at(pad(0.5, 0.86, 0.09, x, FY + 0.84, SZ - 0.32, -0.2, 0.04), XMAT.fabric, cShell, { spot: "leather" }); at(padM(0.42, 0.66, 0.07, bk, 0.03), XMAT.fabric, white, { tex: faceOf("crewB", bk, 0.42, 0.66, [0, 0, 1]) }); at(padM(0.28, 0.2, 0.09, hd, 0.04), XMAT.fabric, white, { tex: faceOf("head", hd, 0.28, 0.2, [0, 0, 1]) });
    for (const s of [-1, 1]) { const sh = new THREE.Shape(); sh.moveTo(-0.13, -0.34); sh.lineTo(0.1, -0.34); sh.quadraticCurveTo(0.17, -0.3, 0.15, -0.16); sh.quadraticCurveTo(0.03, 0.1, 0.0, 0.4); sh.lineTo(-0.13, 0.4); sh.closePath(); at(faceted(new THREE.ExtrudeGeometry(sh, { depth: 0.024, bevelEnabled: true, bevelSize: 0.006, bevelThickness: 0.004, bevelSegments: 2, curveSegments: 10 }).applyMatrix4(T(0, 0, -0.012)).applyMatrix4(RY(-Math.PI / 2)).applyMatrix4(tilt(x + s * 0.272, FY + 0.74, SZ - 0.2, -0.2))), XMAT.fabric, cShell, { spot: "leather" }); }
    const cy = V(x, FY + 0.62, SZ + 0.4);
    at(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(x, FY + 0.01, SZ + 0.6), V(x, FY + 0.2, SZ + 0.63), V(x, FY + 0.42, SZ + 0.58), V(x, FY + 0.54, SZ + 0.46), cy]), 22, 0.016, 12), MAT.dark, C("#33373a"), { spot: "metal" }); at(new THREE.CylinderGeometry(0.03, 0.055, 0.07, 18).applyMatrix4(T(x, FY + 0.035, SZ + 0.6)), MAT.dark, C("#232523"));
    at(new THREE.CylinderGeometry(0.023, 0.021, 0.13, 14).applyMatrix4(T(cy.x, cy.y + 0.06, cy.z)), MAT.dark, cGrip, { spot: "leather" }); at(padM(0.07, 0.05, 0.055, tilt(cy.x, cy.y + 0.145, cy.z - 0.004, 0.2), 0.018), MAT.dark, cGrip, { spot: "leather" });
    for (const [dx, dy, c] of [[0.02, 0.16, "#c9302c"], [0, 0.168, "#c9cdd2"], [-0.02, 0.16, "#8a9097"], [0, 0.135, "#8a9097"]]) at(new THREE.SphereGeometry(0.0065, 8, 6).applyMatrix4(T(cy.x + dx, cy.y + dy, cy.z - 0.031)), MAT.dark, C(c), { spot: "gloss" });
    // The thrust lever: an arm on a quadrant by the seat, a fat grip to push ahead for more power, the nacelles' thumbwheel on its side.
    const cx = x + 0.32, gy = FY + 0.56, gz = SZ + 0.33; TCL.push([cx, gy, gz]);
    at(padM(0.05, 0.26, 0.3, tilt(cx, FY + 0.13, SZ + 0.12), 0.02), MAT.dark, C("#2a2d2f"), { spot: "metal" }); at(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(cx, FY + 0.24, SZ + 0.1), V(cx, FY + 0.42, SZ + 0.14), V(cx, FY + 0.52, SZ + 0.24), V(cx, gy - 0.012, gz)]), 18, 0.016, 12), MAT.dark, C("#33373a"), { spot: "metal" });
    at(padM(0.065, 0.06, 0.12, tilt(cx, gy, gz, -0.2), 0.024), MAT.dark, cGrip, { spot: "leather" }); at(new THREE.CylinderGeometry(0.014, 0.014, 0.012, 16).applyMatrix4(tilt(cx, gy + 0.03, gz + 0.03, 0, 0, Math.PI / 2)), MAT.dark, C("#8a9097"), { spot: "gloss" }); for (const [dx, c] of [[-0.016, "#c9302c"], [0.016, "#c9cdd2"]]) at(new THREE.SphereGeometry(0.0065, 8, 6).applyMatrix4(T(cx + dx, gy + 0.036, gz - 0.012)), MAT.dark, C(c), { spot: "gloss" });
    for (const s of [-1, 1]) { at(padM(0.085, 0.15, 0.018, tilt(x + s * 0.13, FY + 0.1, SZ + 1.005, -0.5), 0.006), MAT.metal, C("#5c6066")); at(cylinderBetween(V(x + s * 0.13, FY + 0.03, SZ + 1.04), V(x + s * 0.13, FY + 0.21, SZ + 1.12), 0.012, 8), MAT.metal, C("#83898c")); at(cylinderBetween(V(x + s * 0.13, FY + 0.2, SZ + 1.115), V(x + s * 0.13, FY + 0.24, PZ + 0.03), 0.012, 8), MAT.metal, C("#83898c")); }
  }
  nodes.pilot = { parts: [part(new THREE.SphereGeometry(0.01, 4, 3).applyMatrix4(T(-CX, FY + 0.7, SZ)), MAT.dark, cBlack, { noAO: true, noOcclude: true })] };

  // ---------------------------------------------------------------- where the avatar goes
  const r3 = (v) => (Array.isArray(v) ? v.map((q) => +q.toFixed(3)) : +v.toFixed(3));
  rig.seat = { hip: r3([-CX, FY + 0.52, SZ - 0.03]), rec: 0.2, hands: [r3([-CX + 0.32, FY + 0.59, SZ + 0.31]), r3([-CX, FY + 0.68, SZ + 0.4])], feet: [r3([-CX + 0.13, FY + 0.13, SZ + 0.92]), r3([-CX - 0.13, FY + 0.13, SZ + 0.92])] };
  const foot = turnX([0, floorEnd + 0.01, RZ1], RAMP_OPEN, RHINGE);
  rig.cabin = {
    floors: [[-0.3, 0.3, r3(RZ0), r3(BULK_Z - 0.3), FLOOR, CEIL], [-0.12, 0.12, r3(BULK_Z - 0.32), r3(BULK_Z - 0.05), FLOOR, 2.38, 1], [-0.12, 0.12, r3(BULK_Z - 0.05), r3(SZ - 0.36), FY, 2.38, 1]],
    ramp: { x: [-0.5, 0.5], top: [r3(RZ0), FLOOR], foot: [r3(foot[2]), r3(foot[1])] },
    door: { kind: "ramp", parts: [{ node: "ramp", axis: "x", deg: RAMP_OPEN }, { node: "rampDoor", axis: "x", deg: -25 }, ...RAMS], outside: [0, r3(foot[2] - 0.9)], inside: [0, r3(RZ0 + 0.5)] },
    seats: [{ kind: "pilot", hip: rig.seat.hip, facing: 0, rec: 0.2, stand: [-0.08, r3(SZ - 0.43)] }, { kind: "copilot", hip: [CX, rig.seat.hip[1], rig.seat.hip[2]], facing: 0, rec: 0.2, stand: [0.08, r3(SZ - 0.43)] }, ...troop.map(({ side, zc }) => ({ kind: "pax", hip: r3([side * (WX - 0.25), SEAT_Y + 0.09, zc]), facing: side > 0 ? 90 : -90, rec: 0.05, stand: r3([side * 0.12, zc]) }))],
  };
  rig.eye = r3([-CX, FY + 1.27, SZ - 0.02]); rig.windowEye = r3([-(WX - 0.27), SEAT_Y + 0.74, Z(8.1)]); rig.fov = 80; rig.eyePitch = 8;

  // Nothing inside may poke out through the skin.
  {
    const bad = [];
    nodes.body.parts.forEach((pt, i) => { if (pt.aoStrength === undefined) return; const pos = pt.geo.attributes.position; let worst = 0, where = null; for (let k = 0; k < pos.count; k++) { const x = pos.getX(k), y = pos.getY(k), z = pos.getZ(k); if (z > Z_NOSE || z < Z_TAIL) continue; const f = sec(z), over = y > f.top || y < f.bot ? 0.05 : Math.abs(x) - halfW(z, y); if (over > worst) { worst = over; where = [x, y, z]; } } if (worst > 0.002) bad.push(`body#${i} sticks out ${(worst * 100).toFixed(1)} cm at (${where.map((v) => v.toFixed(2)).join(", ")}) S ${(S0 - where[2]).toFixed(2)}`); });
    if (bad.length) console.warn(`${ac.id}: interior parts outside the skin:\n  ` + bad.slice(0, 16).join("\n  "));
  }
  finish(kit, nodes, { OUT, IN, X: XMAT, keep: [XMAT.glass, MAT.navRed, MAT.navGreen, MAT.white], insideOf: (pt) => pt.aoStrength !== undefined });
  if (process.env.OUT_DIR) writeFileSync(join(process.env.OUT_DIR, "v22.json"), JSON.stringify({ id: "v22", OUT, IN, SPOTS, IN_SPOTS, livery: ac.livery, paint: "#" + cPaint.getHexString(), floorHW: FHW, S0, hull: ZROWS.map((z) => { const f = sec(z); return [z, f.hw, f.top, f.mid, f.bot]; }), ports: PORTS.map((p) => [p.zc, p.yc, p.r, p.side]), door: DOOR, cuts: [], shoulder: [[-6, 1], [-5, 1]] }));
  return { nodes, extraMaterials, rig };
}
