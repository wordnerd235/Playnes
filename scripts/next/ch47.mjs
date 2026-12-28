// Test3's Chinook: a better-looking copy of scripts/model-ch47.mjs (same shape, ramp and seats),
// painted by paint_ch47.py.
// The Boeing CH-47 Chinook (CH-47F), built from its published dimensions (metres) and checked
// against side-on photographs: fuselage 15.9 m long, two 18.3 m three-blade rotors 11.9 m apart,
// 5.8 m tall at the rear rotor head; a boxy cabin 9.3 m long, 2.3 m wide at the floor and 2.0 m
// tall, with a loading ramp under the tail; long fuel pods along the lower sides; four-post
// landing gear (twin wheels in front, single castoring wheels behind); two turboshaft engines
// on the sides of the tall rear pylon. Round bubble windows are real openings in the skin, so
// the troop seats are seen from outside and the world from inside.
//
// glTF conventions (same as build-models.mjs): +Y up, nose toward +Z, left side toward +X,
// origin on the ground between the four wheels.
//
// Nodes the game animates (src/game/planeView.ts):
//   rotorF rotorR    the rotors: spin about their local Y (front one way, rear the other)
//   attBall attBall2 the two pilots' attitude displays
//   beacon           blinks
//   pilot canopy     hidden when the camera is inside (rig.eye, rig.windowEye)

import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { inPlace, layOn, repeat } from "./atlas.mjs";
import { SPOTS, IN_SPOTS, finish, spotAt, views, wheel } from "./mil.mjs";
import { writeFileSync } from "node:fs";
import { join } from "node:path";

// Where everything goes on the two pictures (pixels; the views in metres, see mil.mjs).
const OUT = {
  size: [2048, 2048],
  side: { x: 0, y: 0, w: 2048, h: 600, h0: 8.25, v0: 5.2, k: 126 }, top: { x: 0, y: 602, w: 2048, h: 242, h0: 8.25, v0: 0, k: 126, down: true }, bot: { x: 0, y: 846, w: 2048, h: 242, h0: 8.25, v0: 0, k: 126, down: true },
  front: { x: 0, y: 1090, w: 240, h: 480, h0: 0, v0: 4.4, k: 126, flip: true, from: 6.4 }, back: { x: 242, y: 1090, w: 240, h: 600, h0: 0, v0: 5.2, k: 126, flip: true, from: -6.9 },
  engine: { x: 484, y: 1090, w: 400, h: 190 }, hub: { x: 886, y: 1090, w: 128, h: 128 }, tread: { x: 886, y: 1222, w: 128, h: 64 }, blade: { x: 0, y: 1694, w: 1400, h: 72 }, mesh: { x: 1200, y: 1090, w: 128, h: 128 },
  swatches: { x: 1018, y: 1090, step: 34, cols: 5 },
};
const IN = {
  size: [2048, 1024],
  pfd: { x: 0, y: 0, w: 240, h: 312 }, map: { x: 242, y: 0, w: 240, h: 312 }, eng: { x: 484, y: 0, w: 240, h: 312 }, ball: { x: 726, y: 0, w: 200, h: 200 }, cdu: { x: 928, y: 0, w: 140, h: 200 }, sfd: { x: 728, y: 202, w: 108, h: 108 }, fire: { x: 840, y: 202, w: 160, h: 60 }, overhead: { x: 1070, y: 0, w: 250, h: 560 }, console: { x: 1322, y: 0, w: 200, h: 575 },
  panel: { x: 0, y: 314, w: 1024, h: 389 }, quilt: { x: 1524, y: 0, w: 256, h: 256 }, bulk: { x: 1524, y: 258, w: 300, h: 306 }, floor: { x: 0, y: 705, w: 512, h: 212 }, troopC: { x: 1784, y: 0, w: 200, h: 220 }, troopB: { x: 1826, y: 222, w: 200, h: 200 },
  crewB: { x: 1026, y: 578, w: 200, h: 290 }, crewC: { x: 1228, y: 578, w: 200, h: 200 }, head: { x: 1430, y: 578, w: 200, h: 130 }, door: { x: 1632, y: 578, w: 200, h: 372 }, strap: { x: 1826, y: 424, w: 60, h: 150 }, hood: { x: 1834, y: 578, w: 200, h: 200 }, hatch: { x: 1834, y: 780, w: 160, h: 160 }, box: { x: 1430, y: 710, w: 200, h: 200 },
  swatches: { x: 1026, y: 870, step: 34, cols: 6 },
};

export function buildCh47(ac, kit) {
  const { THREE, V, C, T, RY, RZ, MAT, MATERIALS, part, curve, cylinderBetween, registration, REGISTRATION, lathe } = kit;
  const DEG = Math.PI / 180;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  const X0 = MATERIALS.length;
  const XMAT = { glass: X0, fabric: X0 + 1, display: X0 + 2, skin: X0 + 3, matte: X0 + 3, quilt: X0 + 4, outside: X0 + 5, inside: X0 + 6 };
  const extraMaterials = [
    { name: "cabinGlass", pbrMetallicRoughness: { baseColorFactor: [0.3, 0.38, 0.46, 0.35], metallicFactor: 0.85, roughnessFactor: 0.04 }, alphaMode: "BLEND", doubleSided: true },
    { name: "fabric", pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], metallicFactor: 0, roughnessFactor: 0.85 }, doubleSided: true },
    { name: "display", pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], metallicFactor: 0, roughnessFactor: 1 }, extensions: { KHR_materials_unlit: {} }, doubleSided: true },
    // Matt military paint, two-sided (from inside you see the back of the skin around the glass).
    { name: "skin", pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], metallicFactor: 0.05, roughnessFactor: 0.62 }, doubleSided: true },
    // The silvery quilted insulation that lines the cabin.
    { name: "quilt", pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], metallicFactor: 0.3, roughnessFactor: 0.6 }, doubleSided: true },
    { name: "playne", pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1] }, doubleSided: true },
    { name: "cabin", pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1] }, doubleSided: true },
  ];

  const nodes = {};
  const white = C("#ffffff"), skin = views(OUT), quilted = repeat(IN, IN.quilt, 0.8, 0.8);
  // The painted skin and the quilted lining get their pictures here; everything after the skin,
  // inside, sets its own.
  const add = (node, pt) => {
    if (pt.material === XMAT.skin && pt.aoStrength === undefined && !pt.tex && !pt.spot && !pt.laid) pt.tex = skin;
    if (pt.material === XMAT.quilt && !pt.tex) pt.tex = quilted;
    (nodes[node] ??= { parts: [] }).parts.push(pt);
  };
  const rig = { retractDeg: {}, wheelRadius: {} };
  const INSIDE = { aoStrength: 0.4 };

  // ---- colours
  const cPaint = C(ac.livery.body).lerp(C("#4a4e43"), 0.25), cBody = white, cDark = C(ac.livery.accent), cTip = C(ac.livery.stripe);
  const cBlade = C("#2a2d2e"), cHub = C("#3a3e3f"), cMetal = C("#8b9196"), cTyre = C("#1c1d1f"), cRubber = C("#252822");
  const cQuilt = white, cFrame = C("#666d5e"), cFloor = C("#727670"), cTread = C("#41443f"), cSeatRed = C("#a8322a"), cSeatRedDk = C("#7d2620"), cTube = C("#aab0b4");
  const cCock = C("#5a605b"), cPanel = C("#26292a"), cBlack = C("#121314"), cCrewSeat = C("#4f5547"), cCushion = C("#2e3230"), cExhaust = C("#b39d68");

  // ---------------------------------------------------------------- fuselage
  // Cross-sections [z, half width, top, waist, bottom, top squareness, bottom squareness]: a rounded
  // box (squarer at the bottom), the waist being where the sides are widest. The nose narrows and
  // drops to the radome under a steep windshield; aft, the belly sweeps up into the loading ramp
  // and the tail closes in a rounded bulge.
  const FUS = curve([
    [8.0, 0.05, 1.4, 1.35, 1.3, 2.2, 2.2],
    [7.96, 0.38, 1.55, 1.38, 1.12, 2.3, 2.3],
    [7.85, 0.66, 1.67, 1.42, 0.96, 2.5, 2.6],
    [7.62, 0.92, 1.8, 1.48, 0.82, 2.7, 3.0],
    [7.3, 1.1, 2.22, 1.56, 0.72, 3.0, 3.8],
    [7.0, 1.21, 2.66, 1.64, 0.66, 3.2, 4.6],
    [6.8, 1.27, 2.93, 1.7, 0.62, 3.4, 5.2],
    [6.5, 1.32, 3.06, 1.78, 0.58, 3.6, 6.0],
    [6.0, 1.355, 3.16, 1.86, 0.53, 3.8, 7.0],
    [5.4, 1.37, 3.27, 1.9, 0.5, 4.0, 8.0],
    [5.0, 1.37, 3.3, 1.9, 0.5, 4.0, 8.0],
    [-4.9, 1.37, 3.3, 1.9, 0.5, 4.0, 8.0],
    [-5.5, 1.37, 3.3, 1.9, 0.69, 4.0, 7.0],
    [-6.5, 1.37, 3.3, 1.9, 1.02, 4.0, 6.0],
    [-7.0, 1.37, 3.3, 1.92, 1.18, 4.0, 5.0],
    [-7.28, 1.35, 3.28, 1.96, 1.27, 4.0, 4.5],
    [-7.5, 1.3, 3.22, 2.06, 1.62, 3.8, 3.5],
    [-7.7, 1.18, 3.08, 2.25, 1.98, 3.4, 3.0],
    [-7.83, 0.92, 2.88, 2.42, 2.22, 3.0, 2.6],
    [-7.88, 0.3, 2.66, 2.48, 2.36, 2.5, 2.5],
  ]);
  const Z_NOSE = 8.0, Z_TAIL = -7.88;
  const sec = (z) => { const [hw, top, mid, bot, eT, eB] = FUS(z); return { hw, top, mid, bot, eT, eB }; };
  /** A point on the skin (or `inset` metres inside it, along the surface normal). */
  const ringPt = (z, th, inset = 0) => {
    const f = sec(z), s = Math.sin(th), c = Math.cos(th);
    const up = s >= 0, e = up ? f.eT : f.eB, hh = up ? f.top - f.mid : f.mid - f.bot;
    const x = Math.sign(c) * Math.abs(c) ** (2 / e) * f.hw;
    const y = f.mid + Math.sign(s) * Math.abs(s) ** (2 / e) * hh;
    if (!inset) return V(x, y, z);
    const u = x / f.hw, w = (y - f.mid) / hh;
    const n = V(Math.sign(u) * Math.abs(u) ** (e - 1) / f.hw, Math.sign(w) * Math.abs(w) ** (e - 1) / hh, 0);
    if (n.lengthSq() < 1e-12) n.set(0, Math.sign(s) || 1, 0);
    return V(x, y, z).sub(n.normalize().multiplyScalar(inset));
  };
  const thForY = (z, y, side = 1) => {
    const f = sec(z);
    const th = y >= f.mid ? Math.asin(Math.min(1, (y - f.mid) / (f.top - f.mid)) ** (f.eT / 2)) : -Math.asin(Math.min(1, (f.mid - y) / (f.mid - f.bot)) ** (f.eB / 2));
    return side > 0 ? th : Math.PI - th;
  };
  const halfW = (z, y) => {
    const f = sec(z);
    if (y > f.top || y < f.bot) return 0;
    const up = y >= f.mid, e = up ? f.eT : f.eB;
    const t = up ? (y - f.mid) / (f.top - f.mid) : (f.mid - y) / (f.mid - f.bot);
    return f.hw * Math.max(0, 1 - t ** e) ** (1 / e);
  };
  /** Height of the roof skin at sideways offset x. */
  const roofY = (z, x) => {
    const f = sec(z);
    return f.mid + (f.top - f.mid) * Math.max(0, 1 - Math.min(1, Math.abs(x) / f.hw) ** f.eT) ** (1 / f.eT);
  };

  // ---- openings: [z0, z1] x [t0, t1] in (z, angle round the section)
  const CUTS = [];
  const cut = (z0, z1, t0, t1, kind, extra = {}) => CUTS.push({ z0: Math.min(z0, z1), z1: Math.max(z0, z1), t0: Math.min(t0, t1), t1: Math.max(t0, t1), kind, ...extra });
  const mirror = (t) => Math.PI - t;
  const WS = { z0: 6.97, z1: 7.56 };
  for (const side of [1, -1]) {
    const tt = (a) => (side > 0 ? a * DEG : mirror(a * DEG));
    // Windshield: a big pane each side of the centre post.
    cut(WS.z0, WS.z1, tt(43), tt(86.5), "cockpit");
    // Front quarter window, the big sliding side window above a lower one, and the chin window
    // at the pilot's feet.
    cut(6.2, 6.9, thForY(6.55, 1.95, side), tt(36), "cockpit");
    cut(5.3, 6.1, thForY(5.7, 2.2, side), thForY(5.7, 2.86, side), "cockpit");
    cut(5.45, 6.02, thForY(5.73, 1.5, side), thForY(5.73, 2.12, side), "cockpit");
    cut(6.9, 7.45, tt(-84), tt(-32), "cockpit");
  }
  // Cabin: round bubble windows; a square escape hatch (with its own window) at the front left;
  // the crew door at the front right has a smaller one.
  const PORTS = [];
  const port = (zc, yc, r, side, extra = {}) => {
    const a = r + 0.06;
    PORTS.push({ zc, yc, r, a, side, ...extra });
    cut(zc - a, zc + a, thForY(zc, yc - a, side), thForY(zc, yc + a, side), "port");
  };
  const WINY = 2.05;
  for (const side of [1, -1]) for (const z of [1.7, -0.29, -2.32, -4.3]) port(z, WINY, 0.25, side);
  port(3.89, WINY, 0.22, 1, { hatch: true });
  const DOOR = { z0: 3.62, z1: 4.48, y0: 0.95, y1: 2.55 };
  port(4.05, 2.12, 0.18, -1);

  const normT = (t) => { let u = t; while (u < -Math.PI / 2) u += Math.PI * 2; while (u >= Math.PI * 1.5) u -= Math.PI * 2; return u; };
  const inCut = (z, th, kinds) => CUTS.some((w) => (!kinds || kinds.includes(w.kind)) && z > w.z0 && z < w.z1 && normT(th) > w.t0 && normT(th) < w.t1);

  // The edges of the loading ramp and of the door above it follow the lattice: behind the cabin
  // the columns bend so that one runs exactly along each edge (TR and TD are where they start).
  const CEIL = 2.78, rampLine = (z) => 0.86 + Math.max(0, -4.9 - z) * (0.47 / 2.4);
  const TR = thForY(-4.9, 0.86), TD = thForY(-4.9, CEIL + 0.15);
  const bend = (z, th) => {
    if (z >= -4.9) return th;
    const right = th > Math.PI / 2, t = right ? Math.PI - th : th, H = Math.PI / 2;
    const f = sec(z), a = Math.max(-H + 0.02, thForY(z, Math.max(f.bot, rampLine(z)))), b = Math.min(H - 0.02, thForY(z, Math.min(f.top, CEIL + 0.15)));
    const u = t < TR ? -H + ((t + H) / (TR + H)) * (a + H) : t < TD ? a + ((t - TR) / (TD - TR)) * (b - a) : b + ((t - TD) / (H - TD)) * (H - b);
    return right ? Math.PI - u : u;
  };

  // ---- the lattice of rows (along the body) and columns (round it), lined up with every opening
  const ZROWS = (() => {
    const s = [8.0, 7.995, 7.985, 7.97, 7.95, 7.92, 7.885, 7.85];
    for (let z = 7.8; z > 6.3; z -= 0.05) s.push(z);
    for (let z = 6.3; z > 5.0; z -= 0.1) s.push(z);
    for (let z = 5.0; z > -4.6; z -= 0.3) s.push(z);
    for (let z = -4.6; z > -7.6; z -= 0.12) s.push(z);
    for (let z = -7.6; z > Z_TAIL; z -= 0.04) s.push(z);
    s.push(Z_TAIL);
    const edges = CUTS.flatMap((w) => [w.z0, w.z1]).concat([5.0, -4.9, -7.15, -7.3]);
    const keep = s.filter((z) => z > 7.84 || z <= Z_TAIL || !edges.some((e) => Math.abs(e - z) < 0.035));
    return [...new Set([...keep, ...edges].map((z) => +z.toFixed(4)))].sort((a, b) => b - a);
  })();
  const COLS = (() => {
    const s = [];
    const n = 84;
    for (let i = 0; i < n; i++) s.push(-Math.PI / 2 + (i / n) * Math.PI * 2);
    const edges = CUTS.flatMap((w) => [w.t0, w.t1]).concat([TR, Math.PI - TR, TD, Math.PI - TD]).map(normT);
    const keep = s.filter((t) => !edges.some((e) => Math.abs(e - t) < 0.02));
    return [...new Set([...keep, ...edges].map((t) => +t.toFixed(5)))].sort((a, b) => a - b);
  })();

  const orient = (g, want) => {
    const pos = g.attributes.position, idx = g.index.array;
    const a = V(0, 0, 0), b = V(0, 0, 0), c = V(0, 0, 0);
    for (let i = 0; i < idx.length; i += 3) {
      a.fromBufferAttribute(pos, idx[i]); b.fromBufferAttribute(pos, idx[i + 1]); c.fromBufferAttribute(pos, idx[i + 2]);
      const n = b.clone().sub(a).cross(c.clone().sub(a));
      const m = a.clone().add(b).add(c).multiplyScalar(1 / 3);
      if (n.dot(want(m)) < 0) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t; }
    }
    g.index.needsUpdate = true;
    g.computeVertexNormals();
    return g;
  };
  const indexed = (pos, idx) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    return g;
  };
  const outward = (m) => {
    const f = sec(clamp(m.z, Z_TAIL, Z_NOSE));
    return V(m.x, m.y - f.mid, 0).normalize();
  };
  /** Rows of points joined into a strip (open ends), optionally wrapped round in each row. */
  const strip = (rows, wrap = false) => {
    const n = rows[0].length, pos = [], idx = [];
    for (const r of rows) for (const p of r) pos.push(p.x, p.y, p.z);
    for (let i = 0; i < rows.length - 1; i++) for (let j = 0; j < (wrap ? n : n - 1); j++) {
      const j1 = (j + 1) % n;
      const a = i * n + j, b = i * n + j1, c = (i + 1) * n + j, d = (i + 1) * n + j1;
      idx.push(a, c, b, b, c, d);
    }
    return indexed(pos, idx);
  };

  const floorY = (z) => (z >= -4.9 ? 0.8 : 0.8 + (-4.9 - z) * (0.73 / 2.25));
  /** The skin (inset 0) or a lining (inset > 0), with the openings left open. */
  // The loading ramp (the belly under the tail, below the painted ramp line) and the upper door
  // above its tip are their own nodes, so they can open: zone 1 = ramp, 2 = upper door, 0 = body.
  const zoneOf = (z, th) => {
    if (z > -4.9) return 0;
    const t = th > Math.PI / 2 ? Math.PI - th : th;
    if (t < TR && z > -7.3) return 1;
    if (z < -7.15 && t < TD) return 2;
    return 0;
  };
  const lattice = ({ inset = 0, z0 = Z_NOSE, z1 = Z_TAIL, kinds = null, clampY = null, capStart = false, capEnd = false, zone = 0 }) => {
    const rows = ZROWS.filter((z) => z <= z0 + 1e-6 && z >= z1 - 1e-6);
    const n = COLS.length, pos = [], idx = [];
    for (const z of rows) for (const th of COLS) {
      const p = ringPt(z, bend(z, th), inset);
      if (clampY) p.y = clamp(p.y, clampY[0](z), clampY[1](z));
      pos.push(p.x, p.y, p.z);
    }
    for (let i = 0; i < rows.length - 1; i++) {
      const zc = (rows[i] + rows[i + 1]) / 2;
      for (let j = 0; j < n; j++) {
        const j1 = (j + 1) % n;
        const tc = j1 ? (COLS[j] + COLS[j1]) / 2 : (COLS[j] + COLS[0] + Math.PI * 2) / 2;
        if (inCut(zc, tc, kinds)) continue;
        if (zoneOf(zc, tc) !== zone) continue;
        const a = i * n + j, b = i * n + j1, c = (i + 1) * n + j, d = (i + 1) * n + j1;
        idx.push(a, c, b, b, c, d);
      }
    }
    for (const [ri, on] of [[0, capStart], [rows.length - 1, capEnd]]) {
      if (!on) continue;
      const tip = pos.length / 3;
      let cx = 0, cy = 0;
      for (let j = 0; j < n; j++) { cx += pos[(ri * n + j) * 3]; cy += pos[(ri * n + j) * 3 + 1]; }
      pos.push(cx / n, cy / n, rows[ri]);
      for (let j = 0; j < n; j++) idx.push(tip, ri * n + j, ri * n + ((j + 1) % n));
    }
    if (zone) {
      // (Only the ramp's or door's own cells: keep just the points they use.)
      const map = new Map(), p2 = [];
      const used = idx.map((k) => {
        if (!map.has(k)) { map.set(k, p2.length / 3); p2.push(pos[k * 3], pos[k * 3 + 1], pos[k * 3 + 2]); }
        return map.get(k);
      });
      pos.length = 0;
      pos.push(...p2);
      idx.length = 0;
      idx.push(...used);
    }
    const g = indexed(pos, idx);
    return orient(g, (m) => {
      if (m.z > Z_NOSE - 0.003) return V(0, 0, 1);
      if (m.z < Z_TAIL + 0.003) return V(0, 0, -1);
      const r = outward(m);
      return inset ? r.negate() : r;
    });
  };

  // The skin.
  add("body", part(lattice({ capStart: false, capEnd: false }), XMAT.skin, cBody));
  // Behind the cabin the pictures of the sides, roof, belly and tail meet along one column or row
  // each: picked triangle by triangle (as elsewhere), they met in a jagged edge round the ramp.
  const colBot = COLS.reduce((best, t) => {
    if (t > 0 || t < -1.5) return best;
    const a = ringPt(-4.5, t - 0.01), b = ringPt(-4.5, t + 0.01), n = V(b.y - a.y, a.x - b.x, 0).normalize();
    return Math.abs(n.y + 0.62) < best[0] ? [Math.abs(n.y + 0.62), t] : best;
  }, [9, -1])[1];
  const TAIL_ROW = ZROWS.filter((z) => z < -7.3 && sec(z).hw > sec(-7.3).hw - 0.1).at(-1) ?? -7.4;
  const tailSkin = (q, c, n) => {
    if (c.z > -4.9) return skin(q, c, n);
    const pick = c.z < TAIL_ROW ? "back" : c.y > CEIL + 0.15 ? "top" : c.y < ringPt(c.z, bend(c.z, colBot)).y ? "bot" : "side";
    return views(OUT, pick)(q, c, n);
  };
  nodes.body.parts.at(-1).tex = tailSkin;
  add("ramp", part(lattice({ zone: 1 }), XMAT.skin, cBody, { tex: tailSkin }));
  add("rampDoor", part(lattice({ zone: 2, capEnd: true }), XMAT.skin, cBody, { tex: tailSkin }));
  // Linings: the cockpit's dark grey, the cabin's quilted insulation (flat ceiling, down to the floor).
  const CK_LIN = 0.035, CB_LIN = 0.1, BULK_Z = 5.0, RAMP_END = -7.15;
  add("body", part(lattice({ inset: CK_LIN, z0: 7.8, z1: BULK_Z, kinds: ["cockpit"], capStart: true }), XMAT.skin, cCock, INSIDE));
  add("body", part(lattice({ inset: CB_LIN, z0: BULK_Z, z1: RAMP_END, kinds: ["port"], clampY: [(z) => floorY(z) - 0.02, () => CEIL] }), XMAT.quilt, cQuilt, INSIDE));

  // ---- glass, frames and reveals of the cockpit windows
  const bumpT = (z, th, w) => {
    const p0 = ringPt(z, th), p1 = ringPt(z, th + 1e-3);
    return (w / 2) / (p0.distanceTo(p1) / 1e-3);
  };
  const thSteps = (t0, t1) => [t0, ...COLS.filter((t) => t > t0 + 1e-4 && t < t1 - 1e-4), t1];
  const zSteps = (z0, z1) => [z1, ...ZROWS.filter((z) => z < z1 - 1e-4 && z > z0 + 1e-4), z0];
  for (const w of CUTS.filter((c) => c.kind === "cockpit")) {
    const zs = zSteps(w.z0, w.z1), ts = thSteps(w.t0, w.t1);
    add("canopy", part(strip(zs.map((z) => ts.map((t) => ringPt(z, t, 0.004)))), XMAT.glass, C("#ffffff"), { noAO: true, noOcclude: true }));
    // Frames: dark rubber-edged strips over each edge, and the sill between skin and lining.
    const fw = 0.05;
    const frame = (rows) => add("body", part(orient(strip(rows), outward), MAT.dark, cRubber));
    for (const t of [w.t0, w.t1]) {
      frame(zs.map((z) => { const d = bumpT(z, t, fw); return [ringPt(z, t - d, -0.005), ringPt(z, t + d, -0.005)]; }));
      add("body", part(strip(zs.map((z) => [ringPt(z, t, 0), ringPt(z, t, CK_LIN)])), MAT.dark, cRubber, INSIDE));
    }
    for (const z of [w.z0, w.z1]) {
      const tsx = [w.t0 - bumpT(z, w.t0, fw), ...ts, w.t1 + bumpT(z, w.t1, fw)];
      frame([tsx.map((t) => ringPt(z + fw / 2, t, -0.005)), tsx.map((t) => ringPt(z - fw / 2, t, -0.005))]);
      add("body", part(strip([ts.map((t) => ringPt(z, t, 0)), ts.map((t) => ringPt(z, t, CK_LIN))]), MAT.dark, cRubber, INSIDE));
    }
  }

  // ---- the round windows: a skin plate round each hole, a rubber ring, a bubble of glass, the
  // reveal through the wall, and the same plate and ring on the lining inside.
  const sideX = (side, z, y, inset) => side * (halfW(z, y) - inset);
  const ringPlate = (pw, inset, off, colour, mat, opts) => {
    const N = 24, pts0 = [], pts1 = [];
    for (let k = 0; k < N; k++) {
      const a = (k / N) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
      const s = pw.a / Math.max(Math.abs(ca), Math.abs(sa));
      pts0.push([pw.zc + pw.r * ca, pw.yc + pw.r * sa]);
      pts1.push([pw.zc + s * ca, pw.yc + s * sa]);
    }
    const P = ([z, y]) => V(sideX(pw.side, z, y, inset) + pw.side * off, y, z);
    add("body", part(strip([pts0.map(P), pts1.map(P)], true), mat, colour, opts));
  };
  const annulus = (pw, r0, r1, inset, off, colour, opts) => {
    const N = 32, rows = [[], []];
    for (let k = 0; k < N; k++) {
      const a = (k / N) * Math.PI * 2;
      for (const [i, r] of [[0, r0], [1, r1]]) {
        const z = pw.zc + r * Math.cos(a), y = pw.yc + r * Math.sin(a);
        rows[i].push(V(sideX(pw.side, z, y, inset) + pw.side * off, y, z));
      }
    }
    add("body", part(strip(rows, true), MAT.dark, colour, opts));
  };
  for (const pw of PORTS) {
    ringPlate(pw, 0, 0.0005, cBody, XMAT.skin, { noAO: true });
    annulus(pw, pw.r - 0.01, pw.r + 0.045, 0, 0.007, cRubber);
    ringPlate(pw, CB_LIN, -0.0005, cQuilt, XMAT.quilt, INSIDE);
    annulus(pw, pw.r - 0.01, pw.r + 0.05, CB_LIN, -0.008, C("#4a4f46"), INSIDE);
    // The reveal through the wall.
    const N = 24, outer = [], inner = [];
    for (let k = 0; k < N; k++) {
      const a = (k / N) * Math.PI * 2, z = pw.zc + pw.r * Math.cos(a), y = pw.yc + pw.r * Math.sin(a);
      outer.push(V(sideX(pw.side, z, y, 0), y, z));
      inner.push(V(sideX(pw.side, z, y, CB_LIN), y, z));
    }
    add("body", part(strip([outer, inner], true), MAT.dark, C("#3d413a"), INSIDE));
    // A bubble window, bulging out a little.
    const dome = new THREE.SphereGeometry(1, 20, 6, 0, Math.PI * 2, 0, 0.5);
    const k = pw.r / Math.sin(0.5), bulge = 0.05 / (k * (1 - Math.cos(0.5)));
    dome.applyMatrix4(new THREE.Matrix4().makeScale(k, k * bulge, k));
    dome.applyMatrix4(T(0, -k * bulge * Math.cos(0.5), 0));
    dome.applyMatrix4(RZ(-pw.side * Math.PI / 2));
    dome.applyMatrix4(T(sideX(pw.side, pw.zc, pw.yc, 0) + pw.side * 0.004, pw.yc, pw.zc));
    add("canopy", part(dome, XMAT.glass, C("#ffffff"), { noAO: true, noOcclude: true }));
  }

  // ---- lines painted on the skin: door and hatch outlines, the ramp's edges
  const skinLine = (pts, side, w = 0.025, colour = C("#2f3526")) => {
    const dense = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const [za, ya] = pts[i], [zb, yb] = pts[i + 1];
      const n = Math.max(1, Math.ceil(Math.hypot(zb - za, yb - ya) / 0.12));
      for (let k = 0; k < n; k++) dense.push([za + ((zb - za) * k) / n, ya + ((yb - ya) * k) / n]);
    }
    dense.push(pts[pts.length - 1]);
    const rows = dense.map(([z, y], i) => {
      const [za, ya] = dense[Math.max(0, i - 1)], [zb, yb] = dense[Math.min(dense.length - 1, i + 1)];
      const L = Math.hypot(zb - za, yb - ya) || 1, nz = -(yb - ya) / L, ny = (zb - za) / L;
      return [-1, 1].map((s) => {
        const z2 = z + (s * nz * w) / 2, y2 = y + (s * ny * w) / 2;
        return ringPt(z2, thForY(z2, y2, side), -0.003);
      });
    });
    add("body", part(orient(strip(rows), outward), XMAT.skin, colour, { spot: "paint" }));
  };
  const rect = (z0, z1, y0, y1) => [[z0, y0], [z1, y0], [z1, y1], [z0, y1], [z0, y0]];
  skinLine(rect(DOOR.z0, DOOR.z1, DOOR.y0, DOOR.y1), -1);
  skinLine([[DOOR.z0, 1.55], [DOOR.z1, 1.55]], -1, 0.02); // the door opens in two: steps below, window above
  skinLine(rect(3.89 - 0.36, 3.89 + 0.36, WINY - 0.36, WINY + 0.36), 1);
  skinLine([[DOOR.z0 + 0.1, 1.68], [DOOR.z0 + 0.24, 1.68]], -1, 0.035, cBlack); // its handle

  // ---------------------------------------------------------------- fuel pods
  // Long blisters along the lower sides: flat-bottomed, rounded at the top and the outer edge,
  // their inner edge buried in the wall (between the skin and the cabin lining).
  {
    const prof = [[1.25, 0.6], [1.45, 0.585], [1.65, 0.58], [1.78, 0.6], [1.86, 0.66], [1.89, 0.78], [1.895, 1.0], [1.89, 1.2], [1.87, 1.36], [1.82, 1.47], [1.74, 1.545], [1.62, 1.58], [1.5, 1.57], [1.4, 1.535], [1.33, 1.49], [1.3, 1.4], [1.3, 1.0], [1.29, 0.68]].map(([x, y]) => [x, 0.58 + (y - 0.58) * 1.18]); // top 1.76 m
    const smoothProf = (() => {
      const out = [], n = prof.length;
      for (let i = 0; i < n; i++) {
        const p0 = prof[(i - 1 + n) % n], p1 = prof[i], p2 = prof[(i + 1) % n], p3 = prof[(i + 2) % n];
        for (let k = 0; k < 2; k++) {
          const t = k / 2, t2 = t * t, t3 = t2 * t;
          out.push([0, 1].map((c) => 0.5 * (2 * p1[c] + (-p0[c] + p2[c]) * t + (2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c]) * t2 + (-p0[c] + 3 * p1[c] - 3 * p2[c] + p3[c]) * t3)));
        }
      }
      return out;
    })();
    const PZ0 = 3.55, PZF = 2.75, PR0 = -4.35, PZ1 = -5.65;
    const scale = (z) => (z > PZF ? Math.sqrt(Math.max(0, 1 - ((z - PZF) / (PZ0 - PZF)) ** 2)) : z < PR0 ? Math.sqrt(Math.max(0, 1 - ((PR0 - z) / (PR0 - PZ1)) ** 2)) : 1);
    // (Its bottom, side and top pictures meet along one line each; and its tail end takes the plain
    // part of the side's picture, not the loading ramp's painted edge.)
    const yBot = (smoothProf[8][1] - 1.17), yTop = (smoothProf[20][1] - 1.17);
    const podSkin = (q, c) => { const y = (c.y - 1.17) / Math.max(0.03, scale(c.z)); return views(OUT, y < yBot ? "bot" : y > yTop ? "top" : "side")(q.map((p) => (p.z < -4 ? V(p.x, p.y, -4 + (p.z + 4) * 0.5) : p)), c, null); };
    const zs = [];
    for (let z = PZ0; z > PZF; z -= 0.06) zs.push(z);
    for (let z = PZF; z > PR0; z -= 0.45) zs.push(z);
    for (let z = PR0; z > PZ1; z -= 0.1) zs.push(z);
    zs.push(PZ1);
    for (const side of [1, -1]) {
      const rows = zs.map((z) => {
        const f = Math.max(0.03, scale(z));
        return smoothProf.map(([x, y]) => V(side * (1.3 + (x - 1.3) * f), 1.17 + (y - 1.17) * f, z));
      });
      const g = strip(rows, true);
      add("body", part(orient(g, (m) => V(m.x - side * 1.45, m.y - 1.17, 0).normalize()), XMAT.skin, cBody, { tex: podSkin }));
    }
  }

  // ---------------------------------------------------------------- rotor pylons and the roof
  /** A rounded box section whose bottom follows the roof (just under the skin). */
  const pylonRing = (z, hwB, hwT, top, r) => {
    const pts = [];
    const bot = (x) => roofY(z, x) - 0.015;
    const yS = bot(hwB);
    for (let k = 0; k <= 8; k++) { const x = hwB - (2 * hwB * k) / 8; pts.push(V(x, bot(x), z)); }
    for (let k = 1; k <= 3; k++) { const t = k / 4; pts.push(V(-(hwB + (hwT - hwB) * t), yS + (top - r - yS) * t, z)); }
    for (let k = 0; k <= 5; k++) { const a = Math.PI - (k / 5) * (Math.PI / 2); pts.push(V(-hwT + r + Math.cos(a) * r, top - r + Math.sin(a) * r, z)); }
    for (let k = 0; k <= 5; k++) { const a = Math.PI / 2 - (k / 5) * (Math.PI / 2); pts.push(V(hwT - r + Math.cos(a) * r, top - r + Math.sin(a) * r, z)); }
    for (let k = 1; k <= 3; k++) { const t = 1 - k / 4; pts.push(V(hwB + (hwT - hwB) * t, yS + (top - r - yS) * t, z)); }
    return pts;
  };
  const pylon = (secs, colour = cBody) => {
    const dense = [];
    for (let i = 0; i < secs.length - 1; i++) {
      const a = secs[i], b = secs[i + 1];
      const n = Math.max(1, Math.ceil(Math.abs(b[0] - a[0]) / 0.25));
      for (let k = 0; k < n; k++) dense.push(a.map((v, j) => v + (b[j] - v) * (k / n)));
    }
    dense.push(secs[secs.length - 1]);
    const rows = dense.map(([z, hwB, hwT, top, r]) => pylonRing(z, hwB, hwT, top, r));
    const n = rows[0].length, pos = [], idx = [];
    for (const r of rows) for (const p of r) pos.push(p.x, p.y, p.z);
    for (let i = 0; i < rows.length - 1; i++) for (let j = 0; j < n; j++) {
      const j1 = (j + 1) % n, a = i * n + j, b = i * n + j1, c = (i + 1) * n + j, d = (i + 1) * n + j1;
      idx.push(a, c, b, b, c, d);
    }
    for (const ri of [0, rows.length - 1]) {
      const tip = pos.length / 3, cc = rows[ri].reduce((s, p) => s.add(p), V(0, 0, 0)).multiplyScalar(1 / n);
      pos.push(cc.x, cc.y, cc.z);
      for (let j = 0; j < n; j++) idx.push(tip, ri * n + j, ri * n + ((j + 1) % n));
    }
    const zMid = (secs[0][0] + secs[secs.length - 1][0]) / 2;
    const g = orient(indexed(pos, idx), (m) => {
      if (Math.abs(m.z - secs[0][0]) < 1e-4) return V(0, 0, Math.sign(secs[0][0] - zMid));
      if (Math.abs(m.z - secs[secs.length - 1][0]) < 1e-4) return V(0, 0, Math.sign(secs[secs.length - 1][0] - zMid));
      return V(m.x, m.y - 3.0, 0).normalize();
    });
    add("body", part(g, XMAT.skin, colour));
  };
  // Front pylon, right over the cockpit: [z, half width at the roof, at the top, top, corner radius].
  const FP_TOP = 4.3, RP_TOP = 5.1;
  pylon([[6.92, 0.3, 0.26, 3.05, 0.13], [6.88, 0.55, 0.45, 3.55, 0.25], [6.8, 0.66, 0.56, 3.95, 0.32], [6.65, 0.72, 0.62, 4.2, 0.36], [6.4, 0.74, 0.64, FP_TOP, 0.38], [4.7, 0.74, 0.64, FP_TOP, 0.38], [4.45, 0.72, 0.62, 4.18, 0.36], [4.2, 0.66, 0.56, 3.85, 0.3], [3.95, 0.55, 0.46, 3.5, 0.25], [3.8, 0.4, 0.34, 3.33, 0.18]]);
  // The tall rear pylon, its back edge leaning forward over the tail.
  pylon([[-2.3, 0.5, 0.45, 3.36, 0.2], [-2.45, 0.7, 0.62, 3.75, 0.3], [-2.65, 0.8, 0.7, 4.25, 0.35], [-2.85, 0.83, 0.73, 4.65, 0.38], [-3.1, 0.84, 0.74, 4.95, 0.4], [-3.45, 0.84, 0.74, RP_TOP, 0.4], [-7.05, 0.8, 0.72, RP_TOP, 0.4], [-7.3, 0.79, 0.71, 4.98, 0.38], [-7.5, 0.78, 0.7, 4.3, 0.36], [-7.7, 0.74, 0.66, 3.55, 0.32], [-7.82, 0.62, 0.55, 3.05, 0.25]]);
  // The tunnel along the roof for the shaft that keeps the two rotors in step.
  pylon([[4.05, 0.3, 0.27, 3.42, 0.08], [3.9, 0.42, 0.38, 3.44, 0.1], [-2.3, 0.42, 0.38, 3.44, 0.1], [-2.45, 0.3, 0.27, 3.42, 0.08]]);
  // Intake louvres on the rear pylon, blade aerials along the roof, handholds along the top edge.
  for (const side of [1, -1]) {
    const tilt = Math.atan2(0.1, RP_TOP - 3.3);
    add("body", part(new THREE.BoxGeometry(0.01, 0.4, 0.75).applyMatrix4(RZ(side * tilt)).applyMatrix4(T(side * 0.755, 4.62, -3.75)), MAT.dark, cBlack));
    for (let k = 0; k < 6; k++) add("body", part(new THREE.BoxGeometry(0.036, 0.022, 0.766).applyMatrix4(RZ(side * tilt)).applyMatrix4(T(side * 0.763, 4.45 + k * 0.068, -3.75)), MAT.paint, cPaint));
    for (const z of [3.1, 1.6, 0.3, -1.0, -2.0]) {
      const y = 2.98, x = halfW(z, y);
      add("body", part(new THREE.BoxGeometry(0.035, 0.035, 0.2).applyMatrix4(T(side * (x + 0.02), y, z)), MAT.dark, cBlack));
    }
  }
  for (const [z, h, l] of [[3.3, 0.28, 0.3], [1.9, 0.12, 0.38], [0.6, 0.16, 0.22], [-1.1, 0.3, 0.3]]) {
    const g = new THREE.BoxGeometry(0.03, h, l);
    const pos = g.attributes.position;
    for (let k = 0; k < pos.count; k++) if (pos.getY(k) > 0) pos.setZ(k, pos.getZ(k) - l * 0.35); // swept back
    g.computeVertexNormals();
    add("body", part(g.applyMatrix4(T(0.2, 3.44 + h / 2, z)), MAT.paint, cPaint));
  }

  // ---------------------------------------------------------------- engines
  // Turboshafts on stubs either side of the rear pylon: a round intake (the particle separator)
  // in front, the hot exhaust pipe behind.
  for (const side of [1, -1]) {
    const ex = side * 1.32, ey = 3.45;
    const prof = [[0.36, -3.86], [0.41, -3.9], [0.43, -3.98], [0.435, -4.1], [0.45, -4.3], [0.462, -4.6], [0.462, -5.4], [0.455, -6.0], [0.43, -6.33], [0.39, -6.5], [0.36, -6.58], [0.335, -6.6], [0.33, -6.72], [0.325, -6.92], [0.31, -6.95], [0.295, -6.92], [0.28, -6.6]];
    const wrapped = (q, c) => { const s = c.x < ex ? -1 : 1; return q.map((p) => inPlace(OUT, OUT.engine, (-3.86 - p.z) / 3.09, Math.acos(Math.max(-1, Math.min(1, (p.y - ey) / Math.max(0.001, Math.hypot(p.x - ex, p.y - ey))))) / Math.PI)); };
    add("body", part(lathe(prof, 40, T(ex, ey, 0)), XMAT.skin, white, { smooth: true, tex: wrapped }));
    // The intake: a mesh dome set in a ring (it keeps sand out), round the starter's nose cone.
    const dome = lathe([[0.36, -3.86], [0.34, -3.84], [0.3, -3.78], [0.2, -3.71], [0.1, -3.68], [0.001, -3.675]], 32, T(ex, ey, 0));
    add("body", part(dome, MAT.dark, white, { smooth: true, tex: (q) => q.map((p) => inPlace(OUT, OUT.mesh, 0.5 + (p.x - ex) / 0.74, 0.5 - (p.y - ey) / 0.74)) }));
    // Deep in the exhaust: the dark end, a cone and four struts.
    add("body", part(new THREE.CircleGeometry(0.285, 24).applyMatrix4(RY(Math.PI)).applyMatrix4(T(ex, ey, -6.62)), MAT.dark, cBlack, { noAO: true, spot: "black" }));
    add("body", part(lathe([[0.13, -6.62], [0.12, -6.7], [0.07, -6.82], [0.001, -6.87]], 20, T(ex, ey, 0)), MAT.metal, C("#5d5348"), { smooth: true }));
    for (const a of [0, 1]) add("body", part(new THREE.BoxGeometry(0.57, 0.012, 0.06).applyMatrix4(RZ(0.6 + a * Math.PI / 2)).applyMatrix4(T(ex, ey, -6.68)), MAT.metal, C("#4d453d")));
    // The stub that holds it to the pylon, faired over, and two latches along the cowling's edge.
    add("body", part(new RoundedBoxGeometry(0.42, 0.3, 1.5, 3, 0.1).applyMatrix4(T(side * 0.93, ey - 0.05, -5.2)), XMAT.skin, cPaint, { spot: "paint" }));
    for (const z of [-4.6, -5.2, -5.8]) add("body", part(new THREE.BoxGeometry(0.02, 0.035, 0.1).applyMatrix4(T(ex + side * 0.462, ey - 0.04, z)), MAT.metal, cMetal));
  }

  // ---------------------------------------------------------------- rotor heads
  const ROT = { fz: 6.45, fy: 4.58, rz: -5.49, ry: 5.58, R: 9.14 };
  for (const [z, y, top] of [[ROT.fz, ROT.fy, FP_TOP], [ROT.rz, ROT.ry, RP_TOP]]) {
    add("body", part(cylinderBetween(V(0, top - 0.05, z), V(0, y - 0.12, z), 0.17, 16), MAT.metal, cMetal));
    add("body", part(new THREE.CylinderGeometry(0.34, 0.4, 0.12, 20).applyMatrix4(T(0, top + 0.02, z)), MAT.dark, cHub));
    add("body", part(new THREE.CylinderGeometry(0.42, 0.42, 0.05, 24).applyMatrix4(T(0, (top + y - 0.15) / 2, z)), MAT.metal, cMetal));
  }
  // Rotors: three wide blades (yellow tips) on a fully articulated hub with drag dampers and
  // pitch links. The front rotor turns one way, the rear the other, so their leading edges differ.
  const airfoil = (chord, thick, le) => {
    const pts = [];
    const tk = (u) => 5 * thick * (0.2969 * Math.sqrt(u) - 0.126 * u - 0.3516 * u * u + 0.2843 * u ** 3 - 0.1015 * u ** 4);
    const us = [0, 0.03, 0.1, 0.22, 0.4, 0.6, 0.8, 1];
    for (const u of us) pts.push([u, tk(u)]);
    for (const u of [...us].reverse().slice(1, -1)) pts.push([u, -tk(u)]);
    return pts.map(([u, h]) => [le * (u - 0.25) * chord, h * chord]);
  };
  const rotor = (phase, le, swash) => {
    const parts = [];
    parts.push(part(new THREE.CylinderGeometry(0.26, 0.3, 0.3, 28), MAT.metal, C("#565c5e")));
    parts.push(part(new THREE.CylinderGeometry(0.335, 0.335, 0.035, 28).applyMatrix4(T(0, 0.12, 0)), MAT.metal, C("#7b8184")));
    parts.push(part(new THREE.CylinderGeometry(0.335, 0.335, 0.035, 28).applyMatrix4(T(0, -0.12, 0)), MAT.metal, C("#7b8184")));
    parts.push(part(new THREE.CylinderGeometry(0.44, 0.44, 0.03, 28).applyMatrix4(T(0, swash, 0)), MAT.metal, C("#9aa0a4")));
    parts.push(part(new THREE.SphereGeometry(0.23, 24, 8, 0, Math.PI * 2, 0, Math.PI / 2).applyMatrix4(T(0, 0.15, 0)), MAT.dark, cHub));
    for (let i = 0; i < 3; i++) {
      const a = phase + (i * Math.PI * 2) / 3;
      const m = RY(a);
      const P = (x, y, z) => V(x, y, z).applyMatrix4(m);
      parts.push(part(new RoundedBoxGeometry(0.46, 0.16, 0.2, 2, 0.035).applyMatrix4(T(0.42, 0, 0)).applyMatrix4(m), MAT.dark, cHub));
      parts.push(part(new THREE.CylinderGeometry(0.09, 0.09, 0.28, 12).applyMatrix4(T(0.66, 0, 0)).applyMatrix4(m), MAT.metal, cMetal));
      parts.push(part(cylinderBetween(P(0.3, 0.04, le * 0.2), P(0.95, 0.03, le * 0.13), 0.045, 8), MAT.metal, cMetal));
      parts.push(part(cylinderBetween(P(0.5, swash, -le * 0.16), P(0.52, -0.04, -le * 0.14), 0.022, 6), MAT.metal, cMetal));
      // The blade: a cuff at the root, then a constant 0.81 m chord out to the tip, a little
      // twist, and a slight droop.
      const span = [0.62, 0.8, 1.1, 1.5, 2.5, 4, 5.5, 7, 8.1, ROT.R - 0.5, ROT.R - 0.48, ROT.R - 0.05, ROT.R];
      const rows = span.map((r) => {
        const t = r / ROT.R;
        const chord = r < 1.5 ? 0.38 + (0.81 - 0.38) * ((r - 0.62) / 0.88) : 0.81;
        const thick = r < 1.5 ? 0.3 - 0.18 * ((r - 0.62) / 0.88) : 0.11;
        const twist = -(6 - 10 * t) * DEG * le; // leading edge up at the root, washed out to the tip
        const droop = -0.15 * t * t + 0.06;
        return airfoil(chord, thick, le).map(([z, y]) => {
          const zz = z * Math.cos(twist) - y * Math.sin(twist), yy = z * Math.sin(twist) + y * Math.cos(twist);
          return P(r, droop + yy, zz);
        });
      });
      const g = strip(rows, true);
      const tipC = rows[rows.length - 1].reduce((s, p) => s.add(p), V(0, 0, 0)).multiplyScalar(1 / rows[0].length);
      const n0 = rows[0].length, pos = [...g.attributes.position.array], idx = [...g.index.array];
      const tip = pos.length / 3;
      pos.push(tipC.x, tipC.y, tipC.z);
      for (let j = 0; j < n0; j++) idx.push(tip, (rows.length - 1) * n0 + j, (rows.length - 1) * n0 + ((j + 1) % n0));
      const bg = orient(indexed(pos, idx), (q) => {
        const lq = q.clone().applyMatrix4(m.clone().invert());
        return lq.x > ROT.R - 0.01 ? V(1, 0, 0).applyMatrix4(m) : V(0, lq.y - 0.06 + 0.15 * (lq.x / ROT.R) ** 2, lq.z).applyMatrix4(m);
      });
      const back = m.clone().invert(), bp = part(bg, MAT.dark, white, { smooth: true });
      layOn(bp, (q) => { const l = q.map((p) => p.clone().applyMatrix4(back)); return l.map((p) => inPlace(OUT, OUT.blade, (p.x - 0.62) / (ROT.R - 0.62), 0.25 + (le * p.z) / (p.x < 1.5 ? 0.38 + 0.43 * ((p.x - 0.62) / 0.88) : 0.81))); });
      bp.laid = true;
      parts.push(bp);
      // Bolts through the root, and the weight on top of the damper.
      for (const [bx, bz] of [[0.86, 0.05], [0.86, -0.05], [0.98, 0.05], [0.98, -0.05]]) parts.push(part(new THREE.CylinderGeometry(0.018, 0.018, 0.17, 8).applyMatrix4(T(bx, 0.06, bz)).applyMatrix4(m), MAT.metal, C("#b9bec2")));
      parts.push(part(cylinderBetween(P(0.44, 0.045, le * 0.185), P(0.72, 0.035, le * 0.155), 0.07, 14), MAT.dark, C("#4a4f50")));
    }
    return parts;
  };
  const swashY = (top, y) => (top + y - 0.15) / 2;
  nodes.rotorF = { parts: rotor(0, 1, swashY(FP_TOP, ROT.fy) - ROT.fy), translation: [0, ROT.fy, ROT.fz] };
  nodes.rotorR = { parts: rotor(Math.PI / 3, -1, swashY(RP_TOP, ROT.ry) - ROT.ry), translation: [0, ROT.ry, ROT.rz] };

  // ---------------------------------------------------------------- landing gear
  // Twin wheels on each front leg, a single castoring wheel on each rear one.
  const WR = 0.27;
  const TYRE = [[0.105, -0.075], [0.15, -0.09], [0.151, -0.09], [0.19, -0.094], [0.235, -0.088], [0.26, -0.068], [0.27, -0.035], [0.27, 0.035], [0.26, 0.068], [0.235, 0.088], [0.19, 0.094], [0.151, 0.09], [0.15, 0.09], [0.105, 0.075], [0.001, 0.06]];
  const tyre = (x, z) => {
    const g = new THREE.LatheGeometry([[0.001, -0.06], ...TYRE].map(([r, y]) => new THREE.Vector2(r, y)), 32).applyMatrix4(RZ(Math.PI / 2));
    const pt = wheel(part(g, MAT.rubber, white, { smooth: true }), OUT, WR, 0.15);
    pt.geo.applyMatrix4(T(x, WR, z));
    add("body", pt);
  };
  const GF = 2.95, GR = -3.9;
  for (const side of [1, -1]) {
    const xc = side * 1.62;
    tyre(xc - side * 0.15, GF);
    tyre(xc + side * 0.15, GF);
    add("body", part(cylinderBetween(V(xc - side * 0.1, WR, GF), V(xc + side * 0.1, WR, GF), 0.05, 10), MAT.metal, cMetal));
    add("body", part(cylinderBetween(V(xc, WR, GF), V(xc, 0.66, GF + 0.1), 0.065, 12), MAT.metal, cMetal));
    add("body", part(cylinderBetween(V(xc, WR + 0.08, GF), V(xc, 0.82, GF + 0.36), 0.04, 8), MAT.paint, cPaint));
    const xr = side * 1.7;
    tyre(xr, GR);
    for (const s of [-1, 1]) add("body", part(new THREE.BoxGeometry(0.03, 0.34, 0.12).applyMatrix4(T(xr + s * 0.12, WR + 0.12, GR + 0.04)), MAT.paint, cPaint));
    add("body", part(new THREE.BoxGeometry(0.27, 0.05, 0.14).applyMatrix4(T(xr, WR + 0.3, GR + 0.06)), MAT.paint, cPaint));
    add("body", part(cylinderBetween(V(xr, WR + 0.3, GR + 0.08), V(xr, 0.66, GR + 0.1), 0.06, 12), MAT.metal, cMetal));
    add("body", part(cylinderBetween(V(xr, WR + 0.3, GR + 0.08), V(xr, 0.64, GR + 0.5), 0.035, 8), MAT.paint, cPaint));
  }

  // ---------------------------------------------------------------- lights and markings
  add("body", part(new THREE.SphereGeometry(0.06, 10, 6).applyMatrix4(T(1.88, 1.3, 0.8)), MAT.navRed, C("#ffffff"), { noAO: true }));
  add("body", part(new THREE.SphereGeometry(0.06, 10, 6).applyMatrix4(T(-1.88, 1.3, 0.8)), MAT.navGreen, C("#ffffff"), { noAO: true }));
  add("body", part(new THREE.SphereGeometry(0.05, 10, 6).applyMatrix4(T(0, 2.98, -7.88)), MAT.white, C("#ffffff"), { noAO: true }));
  for (const x of [0.28, -0.28]) add("body", part(new THREE.CylinderGeometry(0.08, 0.08, 0.04, 14).applyMatrix4(T(x, 0.66, 7.05)), MAT.white, C("#fff6e0"), { noAO: true }));
  nodes.beacon = { parts: [part(new THREE.SphereGeometry(0.08, 10, 6), MAT.navRed, C("#ffffff"), { noAO: true })], translation: [0, RP_TOP + 0.06, -6.75] };
  // Pitot probes either side of the nose.
  for (const side of [1, -1]) {
    add("body", part(cylinderBetween(V(side * 0.5, 1.55, 7.78), V(side * 0.52, 1.55, 8.2), 0.012, 6), MAT.metal, cMetal));
    add("body", part(cylinderBetween(V(side * 0.48, 1.55, 7.7), V(side * 0.5, 1.55, 7.86), 0.03, 8), MAT.paint, cPaint));
  }
  // The callsign, painted above the windows.
  for (const side of [1, -1]) for (const b of registration(REGISTRATION, side, (z, y) => halfW(z, y), 2.57, -1.0, 0.3)) add("body", part(b, XMAT.skin, C("#e8b52c"), { noAO: true }));

  // ---------------------------------------------------------------- the small things outside
  {
    const y0 = 2.72, rail = (side, z0, z1, y) => {
      const X = (z) => side * (halfW(z, y) + 0.09), n = 6;
      add("body", part(cylinderBetween(V(X(z0), y, z0), V(X(z1), y, z1), 0.013, 8), MAT.dark, cPaint));
      for (let k = 0; k <= n; k++) { const z = z0 + ((z1 - z0) * k) / n; add("body", part(cylinderBetween(V(X(z), y, z), V(X(z) - side * 0.12, y - 0.02, z), 0.009, 6), MAT.dark, cPaint)); }
    };
    rail(1, 1.2, -3.2, y0 + 0.12); // the long radio aerial on the left
    // Warning sensors looking out from the corners, and little radar-warning domes.
    for (const side of [1, -1]) {
      for (const [z, y, a] of [[6.35, 2.62, 0.55], [-6.95, 2.72, 2.5]]) {
        const x = side * (halfW(z, y) + (z > 0 ? 0.01 : 0.03)), m = T(x, y, z).multiply(RY(side * a)), R = new THREE.Matrix4().makeRotationX(Math.PI / 2);
        // (On a foot that goes into the skin: the front ones hung in the air beside the roof's curve.)
        add("body", part(new THREE.CylinderGeometry(0.09, 0.115, 0.16, 18).applyMatrix4(R).applyMatrix4(T(0, 0, -0.12)).applyMatrix4(m), MAT.paint, cPaint));
        add("body", part(new THREE.CylinderGeometry(0.075, 0.09, 0.1, 18).applyMatrix4(R).applyMatrix4(m), MAT.paint, cPaint));
        add("body", part(new THREE.SphereGeometry(0.055, 14, 6, 0, Math.PI * 2, 0, Math.PI / 2).applyMatrix4(R).applyMatrix4(T(0, 0, 0.045)).applyMatrix4(m), MAT.dark, C("#1a1c20"), { spot: "gloss" }));
      }
      // Pale strips that glow faintly for formation flying at night.
      for (const [z, y, l] of [[5.0, 2.42, 0.36], [-5.9, 2.42, 0.5]]) add("body", part(new THREE.BoxGeometry(0.012, 0.045, l).applyMatrix4(T(side * (halfW(z, y) + 0.004), y, z)), MAT.paint, C("#b9c58a")));
      // Windscreen wipers.
      const w = (z, a) => ringPt(z, side > 0 ? a * DEG : Math.PI - a * DEG, -0.02);
      add("body", part(cylinderBetween(w(7.55, 78), w(7.12, 66), 0.009, 6), MAT.dark, cBlack));
      add("body", part(cylinderBetween(w(7.36, 60), w(7.02, 70), 0.012, 6), MAT.dark, cBlack));
      // Steps up to the cockpit side.
      for (const [z, y] of [[5.18, 1.02], [5.18, 1.42]]) add("body", part(new THREE.BoxGeometry(0.02, 0.09, 0.2).applyMatrix4(T(side * (halfW(z, y) + 0.004), y, z)), MAT.dark, cBlack, { spot: "black" }));
    }
    // The blade that cuts wires, above the windscreen and under the nose.
    for (const [y0, y1, z0, z1, lean] of [[3.02, 3.3, 6.93, 6.72, -0.16], [0.62, 0.42, 6.75, 6.45, -0.12]]) {
      const s = new THREE.Shape([[z0, y0], [z1, y0], [z1 + lean * 0.4, y1], [z1 + lean * 0.4 + 0.06, y1]].map(([z, y]) => new THREE.Vector2(-z, y)));
      add("body", part(kit.faceted(new THREE.ExtrudeGeometry(s, { depth: 0.016, bevelEnabled: false }).applyMatrix4(RY(Math.PI / 2)).applyMatrix4(T(-0.008, 0, 0))), MAT.paint, cPaint));
    }
    // Three cargo hooks under the belly.
    for (const z of [2.3, 0, -2.6]) {
      add("body", part(new THREE.BoxGeometry(0.12, 0.05, 0.2).applyMatrix4(T(0, 0.485, z)), MAT.metal, C("#5d6366")));
      add("body", part(new THREE.TorusGeometry(0.055, 0.017, 10, 20, Math.PI * 1.55).applyMatrix4(RY(Math.PI / 2)).applyMatrix4(T(0, 0.4, z)), MAT.metal, C("#9aa0a4")));
    }
    // Aerials under the belly; exhaust of the little engine in the tail that starts the big ones.
    for (const z of [1.2, -1.3]) add("body", part(new RoundedBoxGeometry(0.025, 0.16, 0.2, 2, 0.01).applyMatrix4(T(0.3, 0.44, z)), MAT.paint, cPaint));
    add("body", part(new THREE.CylinderGeometry(0.085, 0.085, 0.14, 20, 1, true).applyMatrix4(new THREE.Matrix4().makeRotationX(Math.PI / 2)).applyMatrix4(T(0.32, 3.3, -7.58)), MAT.metal, C("#7a6e60")));
    add("body", part(new THREE.CircleGeometry(0.083, 18).applyMatrix4(RY(Math.PI)).applyMatrix4(T(0.32, 3.3, -7.62)), MAT.dark, cBlack, { spot: "black", noAO: true }));
    // Handholds and folding steps up the side of the rear pylon.
    for (const side of [1, -1]) for (const [y, z, into] of [[4.05, -3.15, 0.03], [4.4, -3.2, 0.04], [4.75, -3.3, 0]]) add("body", part(new THREE.BoxGeometry(0.012, 0.06, 0.17).applyMatrix4(T(side * (0.845 - into - 0.07 * ((y - 3.3) / 1.8)), y, z)), MAT.dark, cBlack, { spot: "black" }));
  }

  // ---------------------------------------------------------------- inside
  const inn = (n) => spotAt(IN, IN_SPOTS, n);
  const tilt = (x, y, z, rx = 0, ry = 0, rz = 0) => new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), V(1, 1, 1));
  const boxM = (w, h, d, m) => new THREE.BoxGeometry(w, h, d).applyMatrix4(m), padM = (w, h, d, m, r = 0.03) => new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2.2, h / 2.2, d / 2.2)).applyMatrix4(m);
  const box = (w, h, d, x, y, z, rx = 0, ry = 0) => boxM(w, h, d, tilt(x, y, z, rx, ry));
  const pad = (w, h, d, x, y, z, rx = 0, r = 0.03) => padM(w, h, d, tilt(x, y, z, rx), r);
  /** One face of something that lies `m` shows a place of the picture (its own x across, y up; or z up when it faces up or down). */
  const faceOf = (place, m, w, h, face, other = "ink") => {
    const inv = m.clone().invert(), axis = V(...face).transformDirection(m), o = inn(other), sx = face[0] ? 0 : 1;
    return (q, c, n) => (n.dot(axis) > 0.55 ? q.map((p) => { const l = p.clone().applyMatrix4(inv); return sx ? inPlace(IN, IN[place], 0.5 - l.x / w, 0.5 - (face[1] ? l.z : l.y) / h) : inPlace(IN, IN[place], 0.5 - l.z / w, 0.5 - l.y / h); }) : [o, o, o]);
  };
  const at = (geo, mat, colour, opts = {}) => add("body", part(geo, mat, colour, { ...INSIDE, ...opts }));
  const cGrip = C("#1b1d1f"), cKnob = C("#c9cdd1"), cPipe = C("#8f9599");

  // ---- the cabin
  const CAB_FRONT = BULK_Z, CAB_BACK = -4.9;
  const FLOOR_HW = halfW(0, 0.85) - CB_LIN - 0.05;
  // The floor in ten painted lengths (tracks, tie-down rings, rivets).
  const floorTex = (z0, len) => { const o = inn("ink"); return (q, c, n) => (n.y > 0.6 ? q.map((p) => inPlace(IN, IN.floor, 0.5 - p.x / (2 * FLOOR_HW), (z0 - p.z) / len)) : [o, o, o]); };
  {
    const n = 10, l = (CAB_FRONT - CAB_BACK) / n;
    for (let i = 0; i < n; i++) at(box(2 * FLOOR_HW, 0.06, l, 0, 0.77, CAB_FRONT - (i + 0.5) * l), MAT.metal, white, { tex: floorTex(CAB_FRONT - i * l, l) });
  }
  for (const x of [-0.98, 0.98]) at(box(0.08, 0.02, CAB_FRONT - CAB_BACK - 0.6, x, 0.81, (CAB_FRONT + CAB_BACK) / 2 - 0.2), MAT.metal, cTube);
  // The hatch over the middle cargo hook.
  at(box(0.82, 0.008, 0.82, 0, 0.803, -0.05), MAT.dark, white, { tex: (() => { const o = inn("ink"); return (q, c, n) => (n.y > 0.6 ? q.map((p) => inPlace(IN, IN.hatch, 0.5 - p.x / 0.82, 0.5 - (p.z + 0.05) / 0.82)) : [o, o, o]); })() });
  // The closed ramp (its floor rising to the tail) and the upper door above it.
  const bulkTex = (y0, y1, hw, dir) => { const o = inn("ink"); return (q, c, n) => (n.z * dir > 0.6 || !dir ? q.map((p) => inPlace(IN, IN.bulk, 0.5 - p.x / (2 * hw), (y1 - p.y) / (y1 - y0))) : [o, o, o]); };
  {
    const rise = floorY(RAMP_END) - 0.8, len = Math.hypot(CAB_BACK - RAMP_END, rise), ang = Math.atan2(rise, CAB_BACK - RAMP_END);
    const zm = (CAB_BACK + RAMP_END) / 2, ym = (0.8 + floorY(RAMP_END)) / 2 - 0.03, dz = (CAB_BACK - RAMP_END) / 2;
    for (const k of [0, 1]) at(boxM(2 * (FLOOR_HW - 0.04), 0.06, len / 2, tilt(0, ym + (k - 0.5) * rise / 2, zm + (0.5 - k) * dz, ang)), MAT.metal, white);
    nodes.body.parts.splice(-2).forEach((pt, k) => { pt.tex = floorTex(CAB_BACK - k * dz, dz); add("ramp", pt); });
    const wy0 = floorY(RAMP_END) - 0.05, wh = CEIL - wy0 + 0.02;
    add("rampDoor", part(box(2 * (halfW(RAMP_END, CEIL) - CB_LIN - 0.02), wh, 0.05, 0, wy0 + wh / 2, RAMP_END + 0.03), XMAT.quilt, cQuilt, { ...INSIDE, tex: bulkTex(wy0 - 0.5, wy0 + wh, 1.2, 1) }));
    add("rampDoor", part(box(1.6, 0.04, 0.06, 0, floorY(RAMP_END) + 0.25, RAMP_END + 0.07), MAT.dark, cFrame, INSIDE));
    // The ramp, the door over it and the body round them are closed boxes, not bare sheets: the
    // edges between the skin and the floor or lining, seen as soon as the ramp comes down.
    const LINT = CEIL + 0.15, hwF = FLOOR_HW - 0.04, zr = ZROWS.filter((z) => z <= -4.9 && z >= RAMP_END), cols = (t0, t1) => [t0, ...COLS.filter((t) => t > t0 + 1e-4 && t < t1 - 1e-4), t1];
    const tipRow = (t) => ringPt(-7.3, bend(-7.3, t < -Math.PI / 2 ? t + Math.PI * 2 : t)), edge = cPaint.clone().multiplyScalar(0.7), rim = (node, rows) => { for (const flip of [false, true]) { const g = strip(rows); if (flip) { const k = g.index.array; for (let i = 0; i < k.length; i += 3) [k[i + 1], k[i + 2]] = [k[i + 2], k[i + 1]]; } g.computeVertexNormals(); const q = g.attributes.position, m = g.attributes.normal; for (let i = 0; i < q.count; i++) q.setXYZ(i, q.getX(i) + m.getX(i) * 0.0008, q.getY(i) + m.getY(i) * 0.0008, q.getZ(i) + m.getZ(i) * 0.0008); /* (its two sides 1.6 mm apart: in one place they flash) */ add(node, part(g, XMAT.skin, edge, { spot: "paint" })); } };
    const outer = (z, t) => { const p = ringPt(z, bend(z, t)); p.y = Math.min(p.y, LINT); return p; };
    const lining = (z, t) => { const p = ringPt(z, bend(z, t), CB_LIN); p.y = clamp(p.y, floorY(z) - 0.02, CEIL); return p; };
    for (const side of [1, -1]) {
      const t = side > 0 ? TR : Math.PI - TR;
      rim("body", zr.map((z) => [outer(z, t), lining(z, t)]));
      rim("ramp", [...zr, -7.3].map((z) => [outer(z, t), V(side * hwF, floorY(Math.max(z, RAMP_END)) - 0.005, Math.max(z, RAMP_END))]));
    }
    // the tip of the ramp; the body's edge at the back; the hinge's bulkhead under the floor
    const under = COLS.filter((t) => t <= TR + 1e-4 || t >= Math.PI - TR - 1e-4).map((t) => (t > Math.PI / 2 ? t - Math.PI * 2 : t)).sort((a, b) => a - b);
    rim("ramp", [under.map((t) => tipRow(t)), under.map((t) => { const p = tipRow(t); return V(clamp(p.x, -hwF, hwF), floorY(RAMP_END) - 0.03, RAMP_END); })]);
    const arch = cols(TR, Math.PI - TR);
    rim("body", [arch.map((t) => outer(-7.15, t)), arch.map((t) => lining(-7.15, t))]);
    rim("body", [under.map((t) => ringPt(-4.9, t)), under.map((t) => { const p = ringPt(-4.9, t); return V(clamp(p.x, -hwF, hwF), 0.77, -4.9); })]);
    // the door: from its skin's edge to the quilted plate inside it, and the lids where it leaves the body
    const pw = halfW(RAMP_END, CEIL) - CB_LIN - 0.02, toPlate = (p) => V(clamp(p.x, -pw, pw), clamp(p.y, wy0, wy0 + wh), RAMP_END + 0.02);
    const down = cols(TR, TD).reverse(), round = [...down.map((t) => ringPt(-7.15, bend(-7.15, t))), ...[...under].reverse().map((t) => tipRow(t)), ...[...down].reverse().map((t) => ringPt(-7.15, bend(-7.15, Math.PI - t)))];
    rim("rampDoor", [round, round.map(toPlate)]);
    const zt = ZROWS.filter((z) => z <= -7.15 + 1e-6 && sec(z).top > LINT + 0.03), lid = (dy) => zt.map((z) => [outer(z, TD), outer(z, Math.PI - TD)].map((p) => V(p.x, p.y + dy, p.z)));
    rim("body", lid(0.004));
    rim("rampDoor", lid(-0.012));
    rim("rampDoor", [[V(-pw, wy0 + wh, RAMP_END + 0.02), V(pw, wy0 + wh, RAMP_END + 0.02)], [outer(-7.15, Math.PI - TD), outer(-7.15, TD)].map((p) => V(p.x, p.y - 0.012, p.z))]);
  }
  // The ramp hinges at the back of the cabin floor and lowers until its tip rests on the ground;
  // the upper door hinges at its top and swings up out of the way.
  const RAMP_HINGE = [0, 0.78, CAB_BACK], DOOR_HINGE = [0, CEIL + 0.15, RAMP_END];
  const turnX = (p, deg, h) => { const a = deg * DEG, y = p[1] - h[1], z = p[2] - h[2]; return [p[0], h[1] + y * Math.cos(a) - z * Math.sin(a), h[2] + y * Math.sin(a) + z * Math.cos(a)]; };
  let RAMP_OPEN = -60;
  const RAMS = [];
  {
    const pts = [];
    for (const pt of nodes.ramp.parts) { const a = pt.geo.attributes.position; for (let k = 0; k < a.count; k += 3) pts.push([a.getX(k), a.getY(k), a.getZ(k)]); }
    for (let d = 0; d >= -70; d -= 0.25) if (Math.min(...pts.map((p) => turnX(p, d, RAMP_HINGE)[1])) <= 0.03) { RAMP_OPEN = d; break; }
  }
  // The two rams that lower and lift the ramp: each turns on a bracket on the wall while its rod
  // slides out, the end staying on the ramp's edge all the way (within a centimetre: hidden in the lug).
  {
    const A = [1.95, -5.5], P0 = [floorY(-6.33) + 0.045, -6.33], [, y1, z1] = turnX([0, ...P0], RAMP_OPEN, RAMP_HINGE);
    const d0 = [P0[0] - A[0], P0[1] - A[1]], d1 = [y1 - A[0], z1 - A[1]], L0 = Math.hypot(...d0), L1 = Math.hypot(...d1);
    const turn = (Math.atan2(d1[1], d1[0]) - Math.atan2(d0[1], d0[0])) / DEG;
    const X = V(0, d0[0] / L0, d0[1] / L0), Z = V(1, 0, 0), q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Z.clone().cross(X), Z));
    const cRam = C("#5a5f55"), cRod = C("#d3d7da"), tube = L0 - 0.1, ram = [], rod = [];
    for (const side of [1, -1]) {
      const x = side * 1.12, on = (a, b, r, c, n = 12) => part(cylinderBetween(V(a, 0, x), V(b, 0, x), r, n), MAT.metal, c);
      ram.push(on(-0.03, tube, 0.034, cRam), on(tube - 0.05, tube + 0.012, 0.042, cRam), on(-0.03, 0.05, 0.044, cRam));
      rod.push(on(tube - (L1 - L0) + 0.02, L0 - 0.02, 0.017, cRod, 10), part(cylinderBetween(V(L0, 0, x - 0.03), V(L0, 0, x + 0.03), 0.026, 12), MAT.metal, cRam));
      at(cylinderBetween(V(x - side * 0.05, A[0], A[1]), V(x + side * 0.17, A[0], A[1]), 0.02, 10), MAT.metal, cRod);
      at(box(0.1, 0.16, 0.12, x + side * 0.09, A[0], A[1]), MAT.metal, cRam);
      for (const s of [-1, 1]) add("ramp", part(box(0.012, 0.09, 0.1, x + s * 0.042, P0[0] - 0.012, P0[1]), MAT.metal, cRam));
      add("ramp", part(cylinderBetween(V(x - 0.055, P0[0], P0[1]), V(x + 0.055, P0[0], P0[1]), 0.013, 10), MAT.metal, cRod));
      add("ramp", part(box(0.16, 0.03, 0.2, side * 1.09, P0[0] - 0.05, P0[1]), MAT.metal, cRam));
    }
    nodes.ram = { parts: ram, translation: [0, ...A], rotation: [q.x, q.y, q.z, q.w], moving: true };
    nodes.ramRod = { parts: rod, translation: [0, 0, 0], parent: "ram", moving: true };
    RAMS.push({ node: "ram", axis: "z", deg: +turn.toFixed(2) }, { node: "ramRod", axis: "z", deg: 0, slide: +(L1 - L0).toFixed(3) });
  }
  for (const [name, h] of [["ramp", RAMP_HINGE], ["rampDoor", DOOR_HINGE]]) {
    for (const pt of nodes[name].parts) pt.geo.applyMatrix4(T(-h[0], -h[1], -h[2]));
    nodes[name].translation = h;
    nodes[name].moving = true;
  }
  // Frames round the walls and ceiling (not across the windows).
  const PORT_Z = PORTS.map((p) => p.zc);
  for (let z = 4.55; z > -6.9; z -= 0.51) {
    if (PORT_Z.some((pz) => Math.abs(pz - z) < 0.36)) continue;
    const lo = floorY(z) + 0.01;
    const t0 = thForY(z, lo, 1) + 0.02, t1 = Math.PI - t0;
    const ts = [t0, ...COLS.filter((t) => t > t0 && t < t1), t1];
    const P = (t, ins, cap, dz) => { const p = ringPt(z, t, ins); p.y = clamp(p.y, lo, cap); p.z = z + dz; return p; };
    // (A flanged frame: web, a flat edge you can see, web.)
    at(kit.faceted(strip([ts.map((t) => P(t, CB_LIN - 0.004, CEIL, 0.025)), ts.map((t) => P(t, CB_LIN + 0.035, CEIL - 0.035, 0.025)), ts.map((t) => P(t, CB_LIN + 0.035, CEIL - 0.035, -0.025)), ts.map((t) => P(t, CB_LIN - 0.004, CEIL, -0.025))])), XMAT.fabric, C("#7d8473"), { spot: "metal" });
  }
  // Ceiling: a cable tray down the middle, pipes and wiring along both sides, dome lights.
  at(box(0.26, 0.045, 11.0, 0, CEIL - 0.03, -1.0), XMAT.fabric, C("#6d7464"), { spot: "metal" });
  for (const side of [1, -1]) {
    for (const [x, y, r, c, m] of [[0.86, 2.705, 0.022, cPipe, "metal"], [0.92, 2.7, 0.014, cPipe, "metal"], [0.965, 2.69, 0.014, C("#b08d4a"), "metal"], [0.8, 2.72, 0.026, C("#2b2d2c"), "dark"]]) at(cylinderBetween(V(side * x, y, 4.9), V(side * x, y, -6.6), r, 8), MAT.metal, c, { spot: m });
    for (let z = 4.3; z > -6.5; z -= 1.02) at(box(0.24, 0.07, 0.05, side * 0.88, 2.7, z), MAT.metal, C("#a9aeb0"));
  }
  for (const z of [3.4, 1.0, -1.4, -3.8, -6.0]) for (const x of [-0.5, 0.5]) {
    add("body", part(box(0.15, 0.014, 0.25, x, CEIL - 0.02, z), MAT.white, C("#f4f1e4"), { noAO: true }));
    at(box(0.19, 0.016, 0.29, x, CEIL - 0.01, z), MAT.metal, C("#9da3a0"));
  }
  // The bulkhead behind the pilots, with the doorway into the cockpit.
  {
    const s = new THREE.Shape();
    const ring = COLS.map((t) => ringPt(BULK_Z, t, 0.02));
    s.moveTo(ring[0].x, ring[0].y);
    for (const p of ring.slice(1)) s.lineTo(p.x, p.y);
    s.closePath();
    const hole = new THREE.Path();
    hole.moveTo(-0.36, 0.9); hole.lineTo(0.36, 0.9); hole.lineTo(0.36, 2.55); hole.lineTo(-0.36, 2.55); hole.closePath();
    s.holes.push(hole);
    at(new THREE.ShapeGeometry(s).applyMatrix4(T(0, 0, BULK_Z)), XMAT.quilt, C("#dfe2da"), { tex: bulkTex(0.5, 3.3, 1.37, 0) });
    for (const x of [-0.39, 0.39]) at(box(0.06, 1.7, 0.08, x, 1.72, BULK_Z), MAT.dark, C("#59604f"), { spot: "metal" });
    at(box(0.84, 0.06, 0.08, 0, 2.58, BULK_Z), MAT.dark, C("#59604f"), { spot: "metal" });
  }
  // Racks of radio boxes either side of the doorway, a fire extinguisher and a first-aid case.
  for (const side of [1, -1]) {
    const m = tilt(side * 0.98, 1.98, 4.84);
    at(boxM(0.46, 1.1, 0.3, m), MAT.dark, white, { tex: faceOf("box", m, 0.46, 1.1, [0, 0, -1]) });
    const k = tilt(side * 0.98, 1.1, 4.84);
    at(boxM(0.46, 0.56, 0.3, k), MAT.dark, C("#4b5247"), { spot: "metal" });
  }
  at(new THREE.CylinderGeometry(0.055, 0.055, 0.34, 18).applyMatrix4(T(0.62, 1.3, 4.947)), MAT.dark, C("#c22a22"), { spot: "gloss" });
  at(new THREE.SphereGeometry(0.055, 16, 6, 0, Math.PI * 2, 0, Math.PI / 2).applyMatrix4(T(0.62, 1.47, 4.947)), MAT.dark, C("#c22a22"), { spot: "gloss" });
  at(box(0.03, 0.05, 0.09, 0.62, 1.55, 4.95), MAT.dark, cGrip);
  at(pad(0.2, 0.24, 0.1, -0.6, 1.6, 4.952, 0, 0.02), MAT.dark, C("#59684a"), { spot: "fabric" });
  for (const [w, h] of [[0.09, 0.028], [0.028, 0.09]]) at(box(w, h, 0.004, -0.6, 1.6, 4.899), MAT.dark, C("#f3f3ee"), { spot: "fabric" });
  // The crew door from inside, and the escape hatch.
  {
    const dw = DOOR.z1 - DOOR.z0, dh = DOOR.y1 - DOOR.y0, m = tilt(-(halfW(4.05, 1.75) - CB_LIN - 0.012), (DOOR.y0 + DOOR.y1) / 2 + 0.05, (DOOR.z0 + DOOR.z1) / 2);
    // (With its round window left open: the wall's own ring shows through.)
    const s = new THREE.Shape([[-dw / 2, -dh / 2], [dw / 2, -dh / 2], [dw / 2, dh / 2], [-dw / 2, dh / 2]].map((p) => new THREE.Vector2(...p))), hole = new THREE.Path();
    hole.absarc(4.05 - (DOOR.z0 + DOOR.z1) / 2, 2.12 - (DOOR.y0 + DOOR.y1) / 2 - 0.05, 0.22, 0, Math.PI * 2);
    s.holes.push(hole);
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.03, bevelEnabled: false, curveSegments: 14 }).applyMatrix4(T(0, 0, -0.015)).applyMatrix4(RY(-Math.PI / 2)).applyMatrix4(m), o = inn("ink");
    at(kit.faceted(g), MAT.dark, white, { tex: (q, c, n) => (n.x > 0.6 ? q.map((p) => inPlace(IN, IN.door, (DOOR.z1 - p.z) / dw, (DOOR.y1 + 0.05 - p.y) / dh)) : [o, o, o]) });
    at(box(0.04, 0.04, 0.22, -(halfW(4.05, 1.4) - CB_LIN - 0.05), 1.42, 3.8), MAT.metal, C("#d8b02a"));
  }
  // Fold-down troop seats along both walls: red webbing on a tube frame, with lap belts.
  const SEAT_Y = 1.22;
  const wallX = halfW(0, 1.5) - CB_LIN;
  const troopSeats = (side, zFrom, zTo) => {
    const n = Math.round((zFrom - zTo) / 0.5), w = (zFrom - zTo) / n;
    const fx = side * (wallX - 0.47), bx = side * (wallX - 0.035);
    for (let i = 0; i < n; i++) {
      const zc = zFrom - (i + 0.5) * w, L = w - 0.03;
      // The seat sags a little between its tubes; the back is webbing laced to a rail.
      const o = inn("fabric"), rowsS = [], xs = [0, 0.12, 0.3, 0.5, 0.7, 0.88, 1];
      for (const u of xs) rowsS.push([0, 0.25, 0.5, 0.75, 1].map((v) => V(side * (wallX - 0.05 - 0.42 * u), SEAT_Y + 0.012 - 0.02 * Math.sin(Math.PI * u) * Math.sin(Math.PI * v), zc + L / 2 - L * v)));
      at(strip(rowsS), XMAT.fabric, white, { tex: (q) => q.map((p) => inPlace(IN, IN.troopC, (zc + L / 2 - p.z) / L, (wallX - 0.05 - side * p.x) / 0.42)) });
      at(box(0.018, 0.46, L, bx, SEAT_Y + 0.25, zc), XMAT.fabric, white, { tex: (q, c, n) => (n.x * side < -0.6 ? q.map((p) => inPlace(IN, IN.troopB, (zc + L / 2 - p.z) / L, (SEAT_Y + 0.48 - p.y) / 0.46)) : [o, o, o].map(() => inPlace(IN, IN.troopB, 0.5, 0.5))) });
      // Two halves of a belt hanging from the back rail's foot over the seat, the buckle on one.
      for (const s of [-1, 1]) at(box(0.2, 0.005, 0.045, side * (wallX - 0.19), SEAT_Y + 0.017, zc + s * L * 0.4, 0, s * side * 0.12), XMAT.fabric, C("#3d4136"), { spot: "fabric" });
      at(box(0.05, 0.012, 0.055, side * (wallX - 0.31), SEAT_Y + 0.02, zc + L * 0.4 - 0.012, 0, side * 0.12), MAT.metal, cKnob);
      at(cylinderBetween(V(fx, SEAT_Y - 0.02, zc - w / 2 + 0.03), V(side * (wallX - 0.44), floorY(zc) + 0.01, zc - w / 2 + 0.08), 0.014, 8), MAT.metal, cTube);
      at(cylinderBetween(V(fx, SEAT_Y - 0.03, zc - w / 2 + 0.03), V(bx, 0.9, zc - w / 2 + 0.03), 0.01, 6), MAT.metal, cTube);
      at(cylinderBetween(V(bx, SEAT_Y, zc - w / 2), V(bx, SEAT_Y + 0.48, zc - w / 2), 0.014, 8), MAT.metal, cTube);
      at(new THREE.CylinderGeometry(0.03, 0.034, 0.01, 12).applyMatrix4(T(side * (wallX - 0.44), floorY(zc) + 0.008, zc - w / 2 + 0.08)), MAT.metal, C("#7f868a"));
    }
    at(cylinderBetween(V(fx, SEAT_Y - 0.008, zFrom), V(fx, SEAT_Y - 0.008, zTo), 0.018, 10), MAT.metal, cTube);
    at(cylinderBetween(V(bx, SEAT_Y + 0.48, zFrom), V(bx, SEAT_Y + 0.48, zTo), 0.016, 10), MAT.metal, cTube);
  };
  troopSeats(1, 3.4, -4.6);
  troopSeats(-1, 3.45, -4.6);

  // ---- the cockpit
  const FY = 0.92, PZ = 6.72, SZ = 5.55, CX = 0.6;
  const floorHW = Math.min(halfW(BULK_Z, FY), halfW(6.75, FY)) - 0.06;
  at(box(2 * floorHW, 0.05, 6.75 - BULK_Z, 0, FY - 0.025, (6.75 + BULK_Z) / 2), XMAT.fabric, C("#3c403b"));
  at(box(2 * FLOOR_HW, FY - 0.8, 0.06, 0, (FY + 0.8) / 2, BULK_Z - 0.03), MAT.dark, cFrame);
  // Panel (2 m of painted instruments), the hood over it, the centre console and the switches overhead.
  const front = PZ, PY0 = 1.07, PY1 = 1.83, dark3 = [0, 0, 0].map(() => inn("ink"));
  at(box(2.0, 0.76, 0.1, 0, 1.45, PZ + 0.05), MAT.dark, white, { tex: (q, c, n) => (n.z < -0.6 ? q.map((p) => inPlace(IN, IN.panel, 0.5 - p.x / 2, (PY1 - p.y) / 0.76)) : dark3) });
  {
    const rows = [], N = 28;
    for (const [z, y, r] of [[PZ - 0.1, 1.845, 0], [PZ - 0.115, 1.86, 0], [PZ - 0.1, 1.878, 0], [PZ - 0.02, 1.893, 0.004], [PZ + 0.14, 1.9, 0.006], [PZ + 0.32, 1.885, 0]]) rows.push(Array.from({ length: N + 1 }, (_, k) => { const u = (k / N) * 2 - 1; return V(u * (1.08 - (z > PZ ? (z - PZ) * 0.22 : 0)), y + r + 0.008 * Math.exp(-(((Math.abs(u) - 0.55) / 0.16) ** 2)), z); }));
    at(orient(strip(rows), (m) => V(0, m.y > 1.87 ? 1 : 0, m.y > 1.87 ? 0 : -1)), MAT.dark, white, { smooth: true, tex: (q) => q.map((p) => inPlace(IN, IN.hood, 0.5 - p.x / 2.2, (PZ + 0.34 - p.z) / 0.48)) });
    at(box(2.0, 0.03, 0.2, 0, 1.845, PZ + 0.02), MAT.dark, cBlack, { spot: "fabric" });
  }
  // The CH-47F's own arrangement: five equal upright displays (6 by 8 inches; a little larger here
  // to be read on a phone) in one row, two for each pilot and one between them; two small standby
  // displays either side of the middle one, with the two engines' fire handles above it.
  const DW = 0.176, DH = 0.2288, SCY = 1.5;
  const SBY = 1.55;
  const screen = (x, place) => {
    at(padM(DW + 0.045, DH + 0.06, 0.03, tilt(x, SCY, PZ - 0.008), 0.01), MAT.dark, cBlack, { noAO: true });
    const m = tilt(x, SCY, PZ - 0.0245);
    at(boxM(DW, DH, 0.003, m), MAT.dark, white, { tex: faceOf(place, m, DW, DH, [0, 0, -1]), lit: true, noAO: true, noOcclude: true });
    for (let k = 0; k < 5; k++) for (const [dx, dy] of [[(k - 2) * 0.032, DH / 2 + 0.014], [(k - 2) * 0.032, -DH / 2 - 0.014]]) at(box(0.02, 0.01, 0.008, x + dx, SCY + dy, PZ - 0.0255), MAT.dark, C("#7c8287"), { noAO: true });
  };
  for (const [x, p] of [[0.49, "pfd"], [0.735, "eng"], [0, "map"], [-0.49, "pfd"], [-0.735, "eng"]]) screen(x, p);
  for (const s of [1, -1]) {
    const x = s * 0.24, m = tilt(x, SBY, PZ - 0.0205);
    at(padM(0.115, 0.115, 0.03, tilt(x, SBY, PZ - 0.004), 0.008), MAT.dark, cBlack, { noAO: true });
    at(boxM(0.092, 0.092, 0.003, m), MAT.dark, white, { tex: faceOf("sfd", m, 0.092, 0.092, [0, 0, -1]), lit: true, noAO: true, noOcclude: true });
    at(new THREE.CylinderGeometry(0.006, 0.007, 0.012, 12).applyMatrix4(tilt(x - 0.043, SBY - 0.05, PZ - 0.024, Math.PI / 2)), MAT.dark, C("#7c8287"), { noAO: true });
    // The fire handle: a T you pull, its lamp in the bar.
    const fx = s * 0.105, fy = 1.725, f = tilt(fx, fy, PZ - 0.052);
    at(cylinderBetween(V(fx, fy, PZ), V(fx, fy, PZ - 0.045), 0.009, 10), MAT.metal, cMetal, { noAO: true });
    at(padM(0.13, 0.034, 0.03, f, 0.008), MAT.dark, (p) => (Math.floor((p.x + p.y + 2) * 60) % 2 ? C("#f2c230") : C("#17181a")), { spot: "gloss", noAO: true });
    const fl = tilt(fx, fy, PZ - 0.0685); at(boxM(0.088, 0.024, 0.003, fl), MAT.dark, white, { tex: faceOf("fire", fl, 0.088, 0.024, [0, 0, -1]), noAO: true, noOcclude: true });
  }
  for (const [x, node, y, R] of [[0.49, "attBall", SCY + 0.0396, 0.066], [-0.49, "attBall2", SCY + 0.0396, 0.066], [0.24, "attBall3", SBY + 0.006, 0.027], [-0.24, "attBall4", SBY + 0.006, 0.027]]) {
    const m = tilt(x, y, PZ - 0.0275), g = new THREE.CircleGeometry(R, 40).applyMatrix4(RY(Math.PI));
    const pt = layOn(part(g, MAT.dark, white, { ...INSIDE, noAO: true, noOcclude: true }), (q) => q.map((p) => inPlace(IN, IN.ball, 0.5 - p.x / (2 * R), 0.5 - p.y / (2 * R))));
    pt.laid = pt.lit = true;
    nodes[node] = { parts: [pt], translation: [x, y, PZ - 0.0275] };
    for (const s of [-1, 1]) at(box(R * 0.35, R * 0.055, 0.002, x + s * R * 0.35, y, PZ - 0.0295), MAT.dark, C("#ffcf33"), { spot: "gloss", noAO: true });
    at(box(R * 0.067, R * 0.067, 0.002, x, y, PZ - 0.0295), MAT.dark, C("#ffcf33"), { spot: "gloss", noAO: true });
  }
  // The console between the seats: painted top, two keypad units standing up from its front end.
  {
    const m = tilt(0, FY + 0.27, PZ - 0.52);
    at(boxM(0.36, 0.54, 0.9, m), MAT.dark, white, { tex: faceOf("console", m, 0.36, 0.9, [0, 1, 0]) });
    for (const x of [-0.095, 0.095]) { const c = tilt(x, FY + 0.565, PZ - 0.235, 0.5); at(padM(0.17, 0.03, 0.26, c, 0.008), MAT.dark, white, { tex: faceOf("cdu", c, 0.17, 0.26, [0, 1, 0]) }); }
    for (const [x, z, r, h, c] of [[-0.12, -0.58, 0.012, 0.02, cGrip], [0.12, -0.58, 0.012, 0.02, cGrip], [-0.12, -0.86, 0.016, 0.026, cGrip], [0.12, -0.86, 0.016, 0.026, cGrip], [0, -0.92, 0.02, 0.05, C("#d8b02a")]]) at(new THREE.CylinderGeometry(r * 0.85, r, h, 16).applyMatrix4(T(x, FY + 0.54 + h / 2, PZ + z)), MAT.dark, c, { spot: "gloss" });
    // Overhead: switches and the two engine condition levers.
    // (Its writing reads the right way up looking up from the seats: the top of the picture is its back end. It was mirrored.)
    const o = tilt(0, 2.885, 6.05);
    at(boxM(0.48, 0.23, 1.1, o), MAT.dark, white, { tex: faceOf("overhead", o, 0.48, -1.1, [0, -1, 0]) });
    for (const x of [-0.07, 0.07]) {
      at(cylinderBetween(V(x, 2.77, 6.385), V(x, 2.7, 6.335), 0.008, 8), MAT.metal, cKnob);
      at(new THREE.SphereGeometry(0.02, 14, 10).applyMatrix4(T(x, 2.695, 6.33)), MAT.dark, cGrip, { spot: "gloss" });
    }
    // A spare compass hanging from the middle post, and a grab handle over each side window.
    at(cylinderBetween(V(0, 2.93, 6.7), V(0, 2.67, 6.74), 0.008, 8), MAT.metal, cMetal);
    at(pad(0.085, 0.075, 0.08, 0, 2.63, 6.74, 0, 0.02), MAT.dark, cGrip);
    at(new THREE.CircleGeometry(0.027, 24).applyMatrix4(RY(Math.PI)).applyMatrix4(T(0, 2.63, 6.6985)), MAT.dark, C("#e9e7dc"), { spot: "gloss" });
    for (const side of [1, -1]) at(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(side * 1.21, 2.8, 6.08), V(side * 1.06, 2.66, 6.02), V(side * 1.06, 2.66, 5.84), V(side * 1.21, 2.8, 5.78)]), 16, 0.012, 8), MAT.dark, cGrip);
  }
  // The pilots' armoured seats, cyclic sticks, thrust levers, pedals.
  for (const side of [1, -1]) {
    const x = side * CX, cShell = C("#565d4e");
    for (const s of [-1, 1]) at(box(0.045, 0.05, 0.8, x + s * 0.17, FY + 0.025, SZ), MAT.metal, C("#83898c"));
    at(padM(0.4, 0.31, 0.4, tilt(x, FY + 0.195, SZ), 0.03), MAT.dark, C("#33382f"));
    at(pad(0.52, 0.08, 0.5, x, FY + 0.36, SZ, 0, 0.035), XMAT.fabric, cShell, { spot: "leather" });
    const cu = tilt(x, FY + 0.44, SZ + 0.01, -0.05), bk = tilt(x, FY + 0.82, SZ - 0.25, -0.2), hd = tilt(x, FY + 1.3, SZ - 0.38, -0.2);
    at(padM(0.46, 0.08, 0.46, cu, 0.035), XMAT.fabric, white, { tex: faceOf("crewC", cu, 0.46, 0.46, [0, 1, 0]) });
    at(pad(0.52, 0.86, 0.09, x, FY + 0.84, SZ - 0.32, -0.2, 0.04), XMAT.fabric, cShell, { spot: "leather" });
    at(padM(0.44, 0.66, 0.07, bk, 0.03), XMAT.fabric, white, { tex: faceOf("crewB", bk, 0.44, 0.66, [0, 0, 1]) });
    at(padM(0.3, 0.2, 0.1, hd, 0.04), XMAT.fabric, white, { tex: faceOf("head", hd, 0.3, 0.2, [0, 0, 1]) });
    for (const s of [-1, 1]) {
      // The seat's armoured side, curved at the front edge.
      const sh = new THREE.Shape(); sh.moveTo(-0.13, -0.34); sh.lineTo(0.1, -0.34); sh.quadraticCurveTo(0.17, -0.3, 0.15, -0.16); sh.quadraticCurveTo(0.03, 0.1, 0.0, 0.4); sh.lineTo(-0.13, 0.4); sh.closePath();
      const g = new THREE.ExtrudeGeometry(sh, { depth: 0.024, bevelEnabled: true, bevelSize: 0.006, bevelThickness: 0.004, bevelSegments: 2, curveSegments: 10 }).applyMatrix4(T(0, 0, -0.012)).applyMatrix4(RY(-Math.PI / 2)).applyMatrix4(tilt(x + s * 0.285, FY + 0.74, SZ - 0.2, -0.2));
      at(kit.faceted(g), XMAT.fabric, cShell, { spot: "leather" });
    }
    const cy = V(x, FY + 0.66, 5.95);
    const stick = new THREE.CatmullRomCurve3([V(x, FY + 0.01, 6.06), V(x, FY + 0.3, 6.03), V(x, FY + 0.52, 5.97), cy]);
    at(new THREE.TubeGeometry(stick, 14, 0.015, 10), MAT.dark, C("#3b3f42"), { spot: "metal" });
    at(new THREE.CylinderGeometry(0.02, 0.05, 0.07, 18).applyMatrix4(T(x, FY + 0.035, 6.06)), MAT.dark, C("#232523"));
    at(new THREE.CylinderGeometry(0.023, 0.021, 0.13, 14).applyMatrix4(T(cy.x, cy.y + 0.06, cy.z)), MAT.dark, cGrip, { spot: "leather" });
    at(padM(0.055, 0.05, 0.055, tilt(cy.x, cy.y + 0.145, cy.z - 0.004, 0.2), 0.018), MAT.dark, cGrip, { spot: "leather" });
    for (const [dx, dy, c] of [[0.013, 0.165, "#c9302c"], [-0.013, 0.165, "#c9cdd2"], [0, 0.135, "#8a9097"]]) at(new THREE.SphereGeometry(0.0065, 8, 6).applyMatrix4(T(cy.x + dx, cy.y + dy, cy.z - 0.03)), MAT.dark, C(c), { spot: "gloss" });
    const cx = x + 0.315; // (close to the seat, so there is room to step past)
    at(cylinderBetween(V(cx, FY + 0.22, SZ - 0.2), V(cx, FY + 0.5, SZ + 0.3), 0.017, 10), MAT.metal, C("#6b7175"));
    at(cylinderBetween(V(cx, FY + 0.43, SZ + 0.17), V(cx, FY + 0.515, SZ + 0.32), 0.024, 12), MAT.dark, cGrip, { spot: "leather" });
    at(padM(0.06, 0.06, 0.085, tilt(cx, FY + 0.54, SZ + 0.35, -0.5), 0.018), MAT.dark, cGrip, { spot: "leather" });
    for (const [dx, c] of [[-0.015, "#c9302c"], [0.008, "#d8b02a"], [0.02, "#c9cdd2"]]) at(new THREE.SphereGeometry(0.0065, 8, 6).applyMatrix4(T(cx + dx, FY + 0.574, SZ + 0.345)), MAT.dark, C(c), { spot: "gloss" });
    at(padM(0.055, 0.24, 0.24, tilt(cx, FY + 0.12, SZ - 0.18), 0.02), MAT.dark, C("#2a2d2a"));
    for (const s of [-1, 1]) {
      at(padM(0.085, 0.15, 0.018, tilt(x + s * 0.13, FY + 0.1, 6.555, -0.5), 0.006), MAT.metal, C("#5c6066"));
      at(cylinderBetween(V(x + s * 0.13, FY + 0.04, 6.6), V(x + s * 0.13, FY + 0.26, 6.7), 0.012, 8), MAT.metal, C("#83898c"));
    }
  }

  // (The game puts your own pilot in the seat; this old figure's node only keeps its name.)
  nodes.pilot = { parts: [part(new THREE.SphereGeometry(0.01, 4, 3).applyMatrix4(T(-CX, FY + 0.7, SZ)), MAT.dark, cBlack, { noAO: true, noOcclude: true })] };

  // Where the pilot's eyes are; and a soldier's on the right-hand troop seats, looking across
  // the cabin and out of the windows on the other side.
  // For your own avatar: the pilot's seat (where the figure above sits), hands and feet.
  {
    const r3 = (v) => v.map((q) => +q.toFixed(3));
    rig.seat = { hip: r3([-CX, FY + 0.52, SZ - 0.03]), rec: 0.2, hands: [r3([-CX + 0.315, FY + 0.57, SZ + 0.33]), r3([-CX, FY + 0.7, 5.95])], feet: [r3([-CX + 0.13, FY + 0.13, 6.47]), r3([-CX - 0.13, FY + 0.13, 6.47])] };
  }
  // For your own avatar: the hold and the cockpit to walk in, the pilots' seats and the troop
  // seats along the walls (facing across), and the ramp. Playne frame: x left, y up, z forward.
  {
    const r3 = (v) => +v.toFixed(3);
    const foot = turnX([0, floorY(RAMP_END) + 0.03, RAMP_END], RAMP_OPEN, RAMP_HINGE);
    const troop = [];
    for (const [side, zFrom] of [[1, 3.4], [-1, 3.45]]) {
      const n = Math.round((zFrom + 4.6) / 0.5), w = (zFrom + 4.6) / n;
      for (let i = 0; i < n; i++) {
        const zc = zFrom - (i + 0.5) * w;
        troop.push({ kind: "pax", hip: [r3(side * (wallX - 0.26)), r3(SEAT_Y + 0.08), r3(zc)], facing: side > 0 ? 90 : -90, rec: 0.05, stand: [r3(side * (wallX - 0.8)), r3(zc)] });
      }
    }
    rig.cabin = {
      floors: [
        [-0.5, 0.5, CAB_BACK, r3(BULK_Z - 0.3), 0.8, CEIL], // the hold, between the troop seats
        [-0.12, 0.12, r3(BULK_Z - 0.32), r3(BULK_Z - 0.05), 0.8, 2.47, 1],
        [-0.12, 0.12, r3(BULK_Z - 0.05), r3(SZ - 0.38), FY, 2.47, 1], // through the bulkhead, between the pilots
      ],
      ramp: { x: [-0.7, 0.7], top: [CAB_BACK, 0.8], foot: [r3(foot[2]), r3(foot[1])] },
      door: {
        kind: "ramp",
        parts: [{ node: "ramp", axis: "x", deg: RAMP_OPEN }, { node: "rampDoor", axis: "x", deg: 75 }, ...RAMS],
        outside: [0, r3(foot[2] - 0.9)],
        inside: [0, CAB_BACK + 0.5],
      },
      seats: [
        { kind: "pilot", hip: rig.seat.hip, facing: 0, rec: 0.2, stand: [-0.08, r3(SZ - 0.45)] },
        { kind: "copilot", hip: [r3(CX), rig.seat.hip[1], rig.seat.hip[2]], facing: 0, rec: 0.2, stand: [0.08, r3(SZ - 0.45)] },
        ...troop,
      ],
    };
  }
  rig.eye = [-CX, FY + 1.27, SZ - 0.02];
  rig.windowEye = [-(wallX - 0.28), SEAT_Y + 0.73, -1.3];
  rig.fov = 80;
  rig.eyePitch = 8;

  // Quality check: nothing inside may poke out through the skin.
  {
    const bad = [];
    for (const [name, node] of Object.entries(nodes)) {
      if (name !== "body" && name !== "pilot") continue;
      node.parts.forEach((pt, i) => {
        if (pt.aoStrength === undefined) return;
        const pos = pt.geo.attributes.position;
        let worst = 0, atp = null;
        for (let k = 0; k < pos.count; k++) {
          const x = pos.getX(k), y = pos.getY(k), z = pos.getZ(k);
          if (z > Z_NOSE || z < Z_TAIL) continue;
          const f = sec(z);
          const over = y > f.top || y < f.bot ? 0.05 : Math.abs(x) - halfW(z, y);
          if (over > worst) { worst = over; atp = [x, y, z]; }
        }
        if (worst > 0.002) bad.push(`${name}#${i} sticks out ${(worst * 100).toFixed(1)} cm at (${atp.map((v) => v.toFixed(2)).join(", ")})`);
      });
    }
    if (bad.length) console.warn(`${ac.id}: interior parts outside the skin:\n  ` + bad.slice(0, 16).join("\n  "));
  }
  finish(kit, nodes, { OUT, IN, X: XMAT, keep: [XMAT.glass, MAT.navRed, MAT.navGreen, MAT.white], insideOf: (pt) => pt.aoStrength !== undefined });
  if (process.env.OUT_DIR) writeFileSync(join(process.env.OUT_DIR, "ch47.json"), JSON.stringify({
    id: "ch47", OUT, IN, SPOTS, IN_SPOTS, livery: ac.livery, paint: "#" + cPaint.getHexString(), floorHW: FLOOR_HW,
    shoulder: ZROWS.filter((z) => z < -4.9).map((z) => [z, halfW(z, CEIL + 0.15)]),
    hull: ZROWS.map((z) => { const f = sec(z); return [z, f.hw, f.top, f.mid, f.bot]; }), ports: PORTS.map((p) => [p.zc, p.yc, p.r]), cuts: CUTS.filter((w) => w.kind === "cockpit").map((w) => [w.z0, w.z1]),
  }));
  return { nodes, extraMaterials, rig };
}
