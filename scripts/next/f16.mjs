// Test3's F-16: a better-looking copy of scripts/model-f16.mjs (same shape, hinges and seat),
// painted by paint_f16.py.
// The F-16 Fighting Falcon, built from its real proportions (metres): 14.5 m fuselage plus nose
// probe, 9.45 m span over the wingtip rails, 40-degree leading edges, 5.58 m tailplane span,
// 4.0 m wheelbase and 2.37 m wheel track, fin top about 5.1 m above the ground.
//
// glTF conventions (same as build-models.mjs): +Y up, nose toward +Z, left wing toward +X,
// origin on the ground between the main wheels.
//
// Nodes the game animates (see src/game/planeView.ts and the generated src/data/rigs.ts):
//   gearL gearR gearN      legs: rotate about their local X to retract (angles in the rig)
//   wheelL wheelR wheelN   children of the legs: spin about their local X
//   gearDoors              shown while the gear is out
//   ailL ailR              flaperons          elevL elevR   all-moving tailplanes
//   rudder                 brakeLU brakeLD brakeRU brakeRD  speedbrake petals beside the nozzle
//   burner                 afterburner flame  strobe        fin-top light
//   pilot canopy hudGlass  hidden when the camera is the pilot's eyes (rig.eye; rig.hud = the glass)

import { tailMaker } from "./tail.mjs";
import { clearances } from "./clearances.mjs";
import { mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { inPlace, layOn } from "./atlas.mjs";
import { SPOTS, IN_SPOTS, finish, spotAt, views, wheel } from "./mil.mjs";
import { writeFileSync } from "node:fs";
import { join } from "node:path";

// Where things are on the two pictures (pixels). Views: h0/v0 = the metres at the left/top edge, k = pixels a metre.
const OUT = {
  size: [2048, 2048],
  side: { x: 0, y: 0, w: 2048, h: 634, h0: 8.52, v0: 5.13, k: 136 }, top: { x: 0, y: 636, w: 2048, h: 660, h0: 8.52, v0: 0, k: 136, down: true }, bot: { x: 0, y: 1298, w: 1446, h: 466, h0: 8.52, v0: 0, k: 96, down: true },
  petal: { x: 1450, y: 1298, w: 200, h: 460 }, throat: { x: 1654, y: 1298, w: 200, h: 460 }, hub: { x: 1858, y: 1298, w: 128, h: 128 }, tread: { x: 1858, y: 1430, w: 128, h: 64 }, door: { x: 0, y: 1768, w: 300, h: 160 },
  swatches: { x: 1858, y: 1500, step: 34, cols: 5 },
};
const IN = {
  size: [1024, 1024],
  mfdL: { x: 0, y: 0, w: 256, h: 256 }, mfdR: { x: 258, y: 0, w: 256, h: 256 }, ehsi: { x: 516, y: 0, w: 200, h: 200 }, ded: { x: 718, y: 0, w: 230, h: 84 }, rwr: { x: 718, y: 88, w: 112, h: 112 },
  bezel: { x: 516, y: 204, w: 256, h: 256 }, icp: { x: 776, y: 204, w: 246, h: 160 }, panel: { x: 0, y: 260, w: 512, h: 464 },
  consL: { x: 516, y: 464, w: 100, h: 556 }, consR: { x: 620, y: 464, w: 100, h: 556 }, seatB: { x: 724, y: 464, w: 150, h: 380 }, seatC: { x: 878, y: 464, w: 144, h: 150 }, strap: { x: 878, y: 618, w: 60, h: 226 }, head: { x: 724, y: 848, w: 150, h: 100 }, hood: { x: 0, y: 728, w: 250, h: 250 }, ball: { x: 254, y: 728, w: 160, h: 160 },
  swatches: { x: 878, y: 850, step: 34, cols: 4 },
};

export function buildF16(ac, kit) {
  const { THREE, V, C, T, RZ, lerp, MAT, MATERIALS, loft, smooth, surface, controlSurface, lathe, cylinderBetween, registration, REGISTRATION, part, faceted, sheet, curve, asNode } = kit;

  // Extra materials (after the shared ones).
  const X0 = MATERIALS.length;
  const XMAT = { matte: X0, canopy: X0 + 1, hud: X0 + 2, burner: X0 + 3, screen: X0 + 4, outside: X0 + 5, inside: X0 + 6, display: X0 + 7, fabric: X0 + 8 };
  const extraMaterials = [
    { name: "matte", pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], metallicFactor: 0.05, roughnessFactor: 0.55 }, doubleSided: true },
    // The F-16's canopy has a faint gold tint.
    { name: "canopy", pbrMetallicRoughness: { baseColorFactor: [0.72, 0.6, 0.34, 0.3], metallicFactor: 0.9, roughnessFactor: 0.04 }, alphaMode: "BLEND", doubleSided: true },
    { name: "hud", pbrMetallicRoughness: { baseColorFactor: [0.45, 0.95, 0.6, 0.14], metallicFactor: 0.2, roughnessFactor: 0.1 }, alphaMode: "BLEND", doubleSided: true },
    { name: "burner", pbrMetallicRoughness: { baseColorFactor: [1, 0.62, 0.25, 0.38], metallicFactor: 0, roughnessFactor: 1 }, emissiveFactor: [1, 0.55, 0.2], alphaMode: "BLEND", doubleSided: true },
    { name: "screen", pbrMetallicRoughness: { baseColorFactor: [0.02, 0.06, 0.035, 1], metallicFactor: 0.3, roughnessFactor: 0.2 }, emissiveFactor: [0.02, 0.12, 0.05], doubleSided: true },
    { name: "playne", pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1] }, doubleSided: true },
    { name: "cabin", pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1] }, doubleSided: true },
    { name: "display", pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1] }, extensions: { KHR_materials_unlit: {} }, doubleSided: true },
    { name: "seatFabric", pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1] }, doubleSided: true }, // (only names the seat for the clipping check)
  ];

  const nodes = {};
  const add = (node, pt) => { pt.cockpit ??= COCKPIT; (nodes[node] ??= { parts: [] }).parts.push(pt); };
  let COCKPIT = false; // the parts of the cockpit go on the second picture
  const skin = views(OUT), sideOnly = views(OUT, "side");
  /** Part of the painted skin. */
  const hull = (geo, colour = white, opts = {}) => { const pt = part(geo, XMAT.matte, colour, opts); pt.tex = opts.tex ?? skin; return pt; };
  const rig = { retractDeg: {}, wheelRadius: {} };

  // ---- colours: the three-grey scheme, a darker radome, and the livery accent on the fin
  const cMid = C("#8c97a0"), cLight = C("#b3bcc4");
  const cLine = C("#4a5158"), cBlack = C("#15171a"), cMetal = C("#8a8f96"), cHot = C("#4a4744");
  const white = C("#ffffff");

  // ---- canopy outline: one-piece bubble [z, half-width, sill, top], then the fairing behind it
  const canopy = curve([
    [5.5, 0.02, 2.3, 2.31],
    [5.2, 0.22, 2.27, 2.5],
    [4.8, 0.34, 2.25, 2.74],
    [4.3, 0.41, 2.24, 2.92],
    [3.8, 0.43, 2.24, 2.98],
    [3.2, 0.43, 2.26, 2.95],
    [2.7, 0.41, 2.3, 2.86],
    [2.35, 0.4, 2.33, 2.76],
    [1.6, 0.34, 2.38, 2.58],
    [0.7, 0.2, 2.4, 2.47],
  ]);
  // The cockpit tub: a trough cut into the top of the fuselage under the glass.
  const TUB0 = 2.5, TUB1 = 5.2, TUB_DEPTH = 0.6;
  const tubHalf = (z) => (z > TUB0 && z < TUB1 ? Math.max(0, canopy(z)[0] - 0.035) : 0);
  const tubFloor = (z) => canopy(z)[1] - TUB_DEPTH * Math.max(0, Math.min(1, (z - TUB0) / 0.1, (TUB1 - z) / 0.55));

  // ---- fuselage: [z, half-width, top, bottom, roundness]
  const body = curve([
    [8.0, 0.015, 1.925, 1.895, 2.0],
    [7.8, 0.09, 1.99, 1.81, 2.0],
    [7.5, 0.165, 2.05, 1.72, 2.0],
    [7.0, 0.26, 2.13, 1.61, 2.0],
    [6.5, 0.34, 2.19, 1.53, 2.0],
    [6.0, 0.41, 2.24, 1.47, 2.0],
    [5.4, 0.49, 2.28, 1.43, 2.1],
    [4.6, 0.56, 2.27, 1.42, 2.3],
    [3.6, 0.63, 2.27, 1.38, 2.4],
    [2.6, 0.71, 2.33, 1.22, 2.5],
    [1.6, 0.79, 2.44, 0.99, 2.6],
    [0.6, 0.83, 2.44, 0.95, 2.7],
    [-0.6, 0.84, 2.4, 0.95, 2.7],
    [-2.0, 0.8, 2.36, 1.0, 2.6],
    [-3.4, 0.72, 2.32, 1.07, 2.4],
    [-4.6, 0.64, 2.3, 1.1, 2.2],
    [-5.5, 0.6, 2.29, 1.11, 2.0],
  ]);
  const superRing = (z, hw, top, bot, e, n, grow = 0) => {
    const yc = (top + bot) / 2, hh = (top - bot) / 2 + grow;
    const r = [];
    for (let j = 0; j < n; j++) {
      const a = (j / n) * Math.PI * 2;
      const c = Math.cos(a), s = Math.sin(a);
      r.push(V(Math.sign(c) * Math.abs(c) ** (2 / e) * (hw + grow), yc + Math.sign(s) * Math.abs(s) ** (2 / e) * hh, z));
    }
    return r;
  };
  const bodyRing = (z, grow = 0, n = 64) => superRing(z, ...body(z), n, grow);
  /** Half-width of the fuselage at height y. */
  const bodyX = (z, y) => {
    const [hw, top, bot, e] = body(z);
    const s = Math.min(1, Math.abs((y - (top + bot) / 2) / ((top - bot) / 2)));
    return hw * (1 - s ** e) ** (1 / e);
  };
  const zs = [];
  for (let z = 8.0; z > 6.0; z -= 0.1) zs.push(z);
  for (let z = 6.0; z > -5.5; z -= 0.2) zs.push(z);
  zs.push(-5.5, TUB1 + 0.01, TUB1 - 0.02, TUB1 - 0.55, TUB0 + 0.1, TUB0 + 0.01, TUB0 - 0.01);
  zs.sort((p, q) => q - p);
  const tubRing = (z) => bodyRing(z).map((p) => (Math.abs(p.x) < tubHalf(z) && p.y > 2.0 ? V(p.x, tubFloor(z), p.z) : p));
  {
const wall = spotAt(OUT, SPOTS, "ink"), sunk = (p) => p.z > TUB0 - 0.02 && p.z < TUB1 + 0.02 && Math.abs(p.x) < tubHalf(p.z) + 0.002 && p.y < canopy(p.z)[1] - 0.06 && p.y > 1.6;
    add("body", hull(smooth(loft(zs.map((z) => tubRing(z)))), white, { tex: (q, c, n) => (q.some(sunk) ? [wall, wall, wall] : skin(q, c, n)) }));
  }
  // Nose probe.
  add("body", part(cylinderBetween(V(0, 1.91, 7.95), V(0, 1.91, 8.5), 0.012, 8), MAT.metal, cMetal));

  // ---- chin intake: [z, half-width, top, bottom]
  const intake = curve([
    [4.55, 0.5, 1.36, 0.93],
    [4.2, 0.54, 1.38, 0.9],
    [3.4, 0.6, 1.4, 0.88],
    [2.4, 0.68, 1.36, 0.92],
    [1.4, 0.74, 1.25, 0.97],
    [0.9, 0.74, 1.2, 1.0],
  ]);
  const intakeRing = (z, k = 1, zAt = z) => {
    const [hw, top, bot] = intake(z);
    const yc = (top + bot) / 2;
    return superRing(zAt, hw * k, yc + ((top - bot) / 2) * k, yc - ((top - bot) / 2) * k, 3.2, 48);
  };
  const izs = [];
  for (let z = 4.55; z > 0.9; z -= 0.2) izs.push(z);
  izs.push(0.9);
  add("body", hull(smooth(loft(izs.map((z) => intakeRing(z)), { capStart: false }))));
  add("body", part(smooth(loft([intakeRing(4.55), intakeRing(4.55, 0.955, 4.585), intakeRing(4.55, 0.9, 4.53)], { capStart: false, capEnd: false })), XMAT.matte, cLight));
  add("body", part(smooth(loft([intakeRing(4.55, 0.9, 4.53), intakeRing(4.1, 0.84), intakeRing(3.4, 0.7)], { capStart: false })), MAT.dark, cBlack));

  // ---- strakes, wing blend and the shelves beside the engine: [z, half-width, thickness, height]
  const shelf = curve([
    [5.3, 0.5, 0.02, 1.95],
    [4.6, 0.64, 0.05, 1.93],
    [3.6, 0.82, 0.08, 1.9],
    [2.6, 1.02, 0.12, 1.86],
    [1.8, 1.25, 0.18, 1.82],
    [1.0, 1.4, 0.26, 1.78],
    [0.0, 1.4, 0.3, 1.76],
    [-1.5, 1.38, 0.3, 1.76],
    [-3.0, 1.32, 0.26, 1.76],
    [-3.6, 1.28, 0.22, 1.76],
    [-5.2, 1.22, 0.2, 1.76],
  ]);
  const szs = [];
  for (let z = 5.3; z > -5.2; z -= 0.25) szs.push(z);
  szs.push(-5.2);
  add("body", hull(smooth(loft(szs.map((z) => {
    const [w, t, yc] = shelf(z);
    // (Under the cockpit it dips below the floor: it used to lie across the pilot's feet.)
    return superRing(z, w, yc + t / 2, yc - t / 2, 2.0, 40).map((p) => (z > TUB0 - 0.35 && Math.abs(p.x) < 0.41 ? V(p.x, 1.6 + (p.y - yc) * 0.2, z) : p));
  })))));

  // ---- wings (40-degree leading edge, straight trailing edge) with flaperons
  const WY = 1.76;
  const wing = { rootX: 1.3, tipX: 4.72, rootLEz: 0.95, tipLEz: -1.92, rootChord: 3.95, tipChord: 1.0, thick: 0.045 };
  const wingAt = (t, side) => ({ le: V(side * lerp(wing.rootX, wing.tipX, t), WY, lerp(wing.rootLEz, wing.tipLEz, t)), ch: lerp(wing.rootChord, wing.tipChord, t) });
  const F0 = 0.03, F1 = 0.615, CUT = 0.8;
  for (const side of [1, -1]) {
    add("body", hull(surface({
      rootLE: wingAt(0, side).le, tipLE: wingAt(1, side).le, rootChord: wing.rootChord, tipChord: wing.tipChord, thickness: wing.thick, camber: 0,
      stations: [{ t: 0, cut: 1 }, { t: F0, cut: 1 }, { t: F0, cut: CUT }, { t: F1, cut: CUT }, { t: F1, cut: 1 }, { t: 0.8, cut: 1 }, { t: 1, cut: 1 }],
    })));
    // Flaperon (hinge toward +X on both sides, so "negative = trailing edge down" holds).
    const h0 = wingAt(F0, side), h1 = wingAt(F1, side);
    const p0 = h0.le.clone().add(V(0, 0, -CUT * h0.ch)), p1 = h1.le.clone().add(V(0, 0, -CUT * h1.ch));
    const [a, b, ca, cb, th] = side > 0 ? [p0, p1, (1 - CUT) * h0.ch, (1 - CUT) * h1.ch, 0.021 * h0.ch] : [p1, p0, (1 - CUT) * h1.ch, (1 - CUT) * h0.ch, 0.021 * h1.ch];
    const cs = controlSurface(a, b, ca, cb, th);
    nodes[side > 0 ? "ailL" : "ailR"] = { parts: [hull(cs.geo)], translation: cs.translation, rotation: cs.rotation };
    // Wingtip launch rail and navigation light.
    const rx = side * 4.77;
    add("body", part(cylinderBetween(V(rx, WY, -3.2), V(rx, WY, -0.55), 0.055, 12), XMAT.matte, cMid));
    add("body", part(lathe([[0.055, 0], [0.045, 0.12], [0.02, 0.22], [0.001, 0.26]], 12, T(rx, WY, -0.55)), XMAT.matte, cMid));
    add("body", part(new THREE.SphereGeometry(0.035, 10, 8).applyMatrix4(T(rx + side * 0.03, WY, -1.6)), side > 0 ? MAT.navRed : MAT.navGreen, C("#ffffff"), { noAO: true }));
  }

  // ---- all-moving tailplanes (10 degrees of droop)
  const A10 = (10 * Math.PI) / 180;
  for (const side of [1, -1]) {
    const rootLE = V(side * 1.15, 1.76, -3.85);
    const tipLE = V(side * 2.79, 1.76 - 1.64 * Math.tan(A10), -5.23);
    const g = surface({ rootLE, tipLE, rootChord: 2.35, tipChord: 0.6, thickness: 0.04, camber: 0, up: V(side * Math.sin(A10), Math.cos(A10), 0), stations: [{ t: 0 }, { t: 0.5 }, { t: 1 }] });
    const pivot = V(side * 1.18, 1.755, -4.9);
    nodes[side > 0 ? "elevL" : "elevR"] = asNode([hull(g)], pivot, V(Math.cos(A10), -side * Math.sin(A10), 0));
  }

  // ---- fin, rudder, dorsal fairing and ventral fins
  const fin = { rootLE: V(0, 2.3, -2.8), tipLE: V(0, 5.0, -5.6), rootChord: 2.75, tipChord: 0.95 };
  const finAt = (t) => ({ le: fin.rootLE.clone().lerp(fin.tipLE, t), ch: lerp(fin.rootChord, fin.tipChord, t) });
  const R0 = 0.1, R1 = 0.74, RC = 0.74;
  add("body", hull(surface({
    rootLE: fin.rootLE, tipLE: fin.tipLE, rootChord: fin.rootChord, tipChord: fin.tipChord, thickness: 0.05, camber: 0, up: V(1, 0, 0),
    stations: [{ t: 0, cut: 1 }, { t: R0, cut: 1 }, { t: R0, cut: RC }, { t: R1, cut: RC }, { t: R1, cut: 1 }, { t: 0.86, cut: 1 }, { t: 0.865, cut: 1 }, { t: 1, cut: 1 }],
  }), white, { tex: sideOnly }));
  {
    const a = finAt(R0), b = finAt(R1);
    const cs = tailMaker(kit)(a.le.clone().add(V(0, 0, -RC * a.ch)), b.le.clone().add(V(0, 0, -RC * b.ch)), (1 - RC) * a.ch, (1 - RC) * b.ch, 0.028 * a.ch);
    nodes.rudder = { parts: [hull(cs.geo, white, { tex: sideOnly })], translation: cs.translation, rotation: cs.rotation };
  }
  const dorsal = curve([
    [-0.5, 0.04, 2.42, 2.3],
    [-2.0, 0.14, 2.56, 2.2],
    [-3.5, 0.17, 2.64, 2.2],
    [-5.3, 0.15, 2.6, 2.1],
    [-5.95, 0.07, 2.46, 2.2],
  ]);
  const dzs = [];
  for (let z = -0.5; z > -5.95; z -= 0.3) dzs.push(z);
  dzs.push(-5.95);
  add("body", hull(smooth(loft(dzs.map((z) => superRing(z, ...dorsal(z), 2.2, 20))))));
  for (const side of [1, -1]) {
    add("body", hull(surface({
      rootLE: V(side * 0.4, 1.16, -3.85), tipLE: V(side * 0.57, 0.56, -4.3), rootChord: 1.3, tipChord: 0.75, thickness: 0.05, camber: 0,
      up: V(1, side * 0.27, 0).normalize(), stations: [{ t: 0 }, { t: 1 }],
    }), white, { tex: sideOnly }));
  }
  nodes.strobe = { parts: [part(new THREE.SphereGeometry(0.05, 10, 8), MAT.white, C("#ffffff"), { noAO: true })], translation: [0, 5.05, -6.25] };

  // ---- canopy glass, fairing and sill rails (the outline is defined near the top)
  const arc = (z, n = 24, grow = 0) => {
    const [hw, sill, top] = canopy(z);
    const r = [];
    for (let j = 0; j <= n; j++) {
      const a = (j / n) * Math.PI;
      r.push(V(Math.cos(a) * (hw + grow), sill + Math.sin(a) ** 0.85 * (top - sill + grow), z));
    }
    return r;
  };
  const czs = [];
  for (let z = 5.5; z > 2.35; z -= 0.15) czs.push(z);
  czs.push(2.35);
  // The canopy hinges up at its back end (its node turns about local X to open: -37 degrees).
  const CANOPY_HINGE = [0, 2.42, 2.32];
  nodes.canopy = { parts: [part(sheet(czs.map((z) => arc(z))).applyMatrix4(T(-CANOPY_HINGE[0], -CANOPY_HINGE[1], -CANOPY_HINGE[2])), XMAT.canopy, C("#ffffff"), { noAO: true, noOcclude: true })], translation: CANOPY_HINGE, moving: true };
  const fzs = [];
  for (let z = 2.35; z > 0.7; z -= 0.2) fzs.push(z);
  fzs.push(0.7);
  // Closed rings for the fairing (arc plus a floor), so it's solid behind the glass.
  add("body", hull(smooth(loft(fzs.map((z) => [...arc(z, 20, 0.012), V(0, canopy(z)[1] - 0.08, z)])))));
  // Sill rails along both sides of the glass.
  for (const side of [1, -1]) {
    const rows = [...czs.filter((z) => z < 5.3), 2.1, 1.8, 1.5].map((z) => {
      // Solid, and down onto the hull on both sides: it used to be a thin strip a few centimetres above the skin, and
      // with the canopy open you saw right through under it (owner, 25 Dec 2026).
      const [w0, s0] = canopy(z), [, top, bot] = body(z), end = Math.max(0, (2.35 - z) / 0.85), hw = w0 - 0.05 * end, sill = s0 - 0.05 * end, hullY = (x) => { const [w, , , e] = body(z); return (top + bot) / 2 + ((top - bot) / 2) * (1 - Math.min(1, x / w) ** e) ** (1 / e); };
      const row = [V(side * (hw + 0.05), Math.min(sill - 0.02, hullY(hw + 0.05) - 0.008), z), V(side * (hw + 0.016), sill + 0.012, z), V(side * (hw + 0.012), sill + 0.035, z), V(side * (hw - 0.014), sill + 0.035, z), V(side * (hw - 0.05), Math.min(sill, hullY(hw - 0.05)) - 0.06, z)];
      return side > 0 ? row : row.reverse();
    });
    add("body", part(sheet(rows), XMAT.matte, cLine, { noAO: true, noOcclude: true }));
  }

  // ---- cockpit: ejection seat, panel with its screens, consoles, stick and throttle, HUD
  COCKPIT = true;
  const cDeck = C("#26292d"), cPanel = C("#2e3236"), cBezel = C("#1b1d20"), cKnob = C("#b9bec4"), cGrip = C("#1d1f22");
  const box = (w, h, d, m) => new THREE.BoxGeometry(w, h, d).applyMatrix4(m);
  const pad = (w, h, d, m, r = 0.02) => mergeVertices(new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2.01, h / 2.01, d / 2.01)).applyMatrix4(m), 1e-5);
  const quat = (rx, ry = 0, rz = 0) => new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz));
  const tilt = (x, y, z, rx, ry = 0, rz = 0) => new THREE.Matrix4().compose(V(x, y, z), quat(rx, ry, rz), V(1, 1, 1));
  const inn = (n) => spotAt(IN, IN_SPOTS, n);
  /** One face of something that lies `m` (its own x across, y up, -z or +y out) shows a place of the picture. */
  const faceOf = (place, m, w, h, face, other) => {
    const inv = m.clone().invert(), axis = V(...face).transformDirection(m), o = inn(other);
    return (q, c, n) => (n.dot(axis) > 0.55 ? q.map((p) => { const l = p.clone().applyMatrix4(inv); return inPlace(IN, IN[place], 0.5 - l.x / w, face[1] ? 0.5 - l.z / h : 0.5 - l.y / h); }) : [o, o, o]);
  };
  const RECLINE = 0.52; // the F-16 seat leans back 30 degrees
  {
    // The seat, in its own space: x across, y up the back, z toward the pilot's back (-z here is behind).
    const S = tilt(0, 2.265, 3.11, -RECLINE), on = (x, y, z, rx = 0) => S.clone().multiply(tilt(x, y, z, rx));
    const cShell = C("#3a3e42"), cSteel = C("#5a6067");
    add("body", part(box(0.4, 1.06, 0.035, on(0, 0, -0.02)), XMAT.fabric, cShell));
    for (const sx of [-1, 1]) {
      add("body", part(box(0.03, 1.12, 0.075, on(sx * 0.205, 0.02, -0.01)), XMAT.fabric, cSteel, { spot: "metal" }));
      for (let k = 0; k < 4; k++) add("body", part(new THREE.CylinderGeometry(0.011, 0.011, 0.008, 10).applyMatrix4(RZ(Math.PI / 2)).applyMatrix4(on(sx * 0.222, -0.4 + k * 0.27, -0.01)), MAT.metal, cKnob));
      // Belts over the shoulders and across the lap.
      const m = on(sx * 0.085, 0.13, 0.047);
      add("body", part(box(0.045, 0.52, 0.006, m), XMAT.fabric, white, { tex: faceOf("strap", m, 0.045, 0.52, [0, 0, 1], "ink") }));
      add("body", part(pad(0.05, 0.035, 0.014, on(sx * 0.085, 0.02, 0.05), 0.005), MAT.metal, cKnob));
      const lap = tilt(sx * 0.13, 1.892, 3.5, 0, sx * 0.5);
      add("body", part(box(0.15, 0.005, 0.045, lap), XMAT.fabric, C("#74786a"), { spot: "fabric" }));
      // Seat bucket sides, with the yellow-and-black edge.
      add("body", part(pad(0.022, 0.17, 0.5, tilt(sx * 0.212, 1.855, 3.58, 0.08), 0.01), XMAT.fabric, cShell));
    }
    const back = on(0, -0.12, 0.022), cush = tilt(0, 1.85, 3.6, 0.08), head = on(0, 0.42, 0.03);
    add("body", part(pad(0.35, 0.72, 0.045, back, 0.02), XMAT.fabric, white, { tex: faceOf("seatB", back, 0.35, 0.72, [0, 0, 1], "ink") }));
    add("body", part(pad(0.375, 0.06, 0.44, cush, 0.022), XMAT.fabric, white, { tex: faceOf("seatC", cush, 0.375, 0.44, [0, 1, 0], "ink") }));
    add("body", part(box(0.4, 0.05, 0.46, tilt(0, 1.805, 3.59, 0.08)), XMAT.fabric, cShell));
    add("body", part(box(0.32, 0.2, 0.36, tilt(0, 1.71, 3.52)), XMAT.fabric, cShell)); // (what it stands on)
    add("body", part(pad(0.27, 0.19, 0.07, head, 0.025), XMAT.fabric, white, { tex: faceOf("head", head, 0.27, 0.19, [0, 0, 1], "ink") }));
    add("body", part(pad(0.33, 0.13, 0.13, on(0, 0.5, -0.06), 0.02), XMAT.fabric, cShell));
    // The yellow-and-black pull handle between the legs.
    const hoop = new THREE.TorusGeometry(0.034, 0.0085, 8, 32).applyMatrix4(new THREE.Matrix4().makeScale(1.25, 1, 1)).applyMatrix4(tilt(0, 1.925, 3.83, -0.45));
    add("body", part(hoop, XMAT.fabric, (p) => (Math.floor((Math.atan2(p.y - 1.925, p.x) / Math.PI) * 7 + 20) % 2 ? C("#f2c230") : C("#17181a")), { spot: "gloss" }));
    add("body", part(cylinderBetween(V(0, 1.86, 3.8), V(0, 1.9, 3.82), 0.012, 8), MAT.metal, cKnob));
  }

  // Instrument panel: a slab facing the pilot, leaning away at the top. Things on it are placed
  // by (u = left, v = up the panel, w = out toward the pilot).
  const PT = 0.26, PC = V(0, 2.17, 4.22);
  const onPanel = (u, v, w = 0) => new THREE.Matrix4().compose(V(u, PC.y + v * Math.cos(PT) + w * Math.sin(PT), PC.z + v * Math.sin(PT) - w * Math.cos(PT)), quat(PT), V(1, 1, 1));
  const panelNormal = V(0, Math.sin(PT), -Math.cos(PT)), dark3 = inn("ink");
  /** The panel's own picture: 0.74 m across, from 0.47 m below its middle to 0.2 m above. */
  const panelTex = (q, c, n) => (n.dot(panelNormal) > 0.6 ? q.map((p) => inPlace(IN, IN.panel, 0.5 - p.x / 0.74, (0.2 - ((p.y - PC.y) * Math.cos(PT) + (p.z - PC.z) * Math.sin(PT))) / 0.67)) : [dark3, dark3, dark3]);
  /** A block standing on the panel whose front shows a place of the picture. */
  const block = (w, h, d, u, v, out, place, opts = {}) => { const m = onPanel(u, v, out); add("body", part(opts.r ? pad(w, h, d, m, opts.r) : box(w, h, d, m), MAT.dark, white, { tex: faceOf(place, m, w, h, [0, 0, -1], "ink"), ...opts })); };
  for (const [w, h, u, v, o] of [[0.74, 0.4, 0, 0], [0.124, 0.15, 0, -0.258, -0.03], [0.13, 0.2, 0.305, -0.3], [0.13, 0.2, -0.305, -0.3]]) add("body", part(box(w, h, 0.03, onPanel(u, v, o)), MAT.dark, white, { tex: panelTex }));
  const glow = { lit: true, noAO: true };
  for (const side of [1, -1]) {
    const u = side * 0.215;
    block(0.176, 0.176, 0.02, u, -0.012, 0.022, "bezel", { r: 0.008 });
    block(0.124, 0.124, 0.004, u, -0.012, 0.0325, side > 0 ? "mfdL" : "mfdR", glow);
  }
  block(0.168, 0.11, 0.05, 0, 0.128, 0.035, "icp", { r: 0.008 });
  add("body", part(pad(0.146, 0.064, 0.02, onPanel(-0.215, 0.135, 0.022), 0.007), MAT.dark, cBezel));
  block(0.122, 0.044, 0.004, -0.215, 0.135, 0.032, "ded", glow);
  add("body", part(pad(0.122, 0.122, 0.02, onPanel(0, -0.187, 0.02), 0.007), MAT.dark, cBezel));
  block(0.104, 0.104, 0.004, 0, -0.187, 0.0305, "ehsi", glow);
  const rim = (r0, r1, u, v, out, colour = cBezel, spot = "gloss") => add("body", part(new THREE.LatheGeometry([[r0, 0], [r0 + 0.001, 0.004], [(r0 + r1) / 2, 0.006], [r1, 0.002], [r1, -0.012]].map(([a, b]) => new THREE.Vector2(a, b)), 32).applyMatrix4(new THREE.Matrix4().makeRotationX(-Math.PI / 2)).applyMatrix4(onPanel(u, v, out)), MAT.dark, colour, { spot }));
  const face = (r, u, v, out, place, opts = {}) => { const m = onPanel(u, v, out); add("body", part(new THREE.CircleGeometry(r, 32).applyMatrix4(new THREE.Matrix4().makeRotationY(Math.PI)).applyMatrix4(m), MAT.dark, white, { tex: faceOf(place, m, r * 2, r * 2, [0, 0, -1], "ink"), ...opts })); };
  rim(0.034, 0.045, 0.215, 0.138, 0.022);
  face(0.036, 0.215, 0.138, 0.021, "rwr", glow);
  // The attitude ball: turns with the playne behind its ring.
  {
    const m = onPanel(0, -0.062, 0.018), g = new THREE.CircleGeometry(0.052, 36).applyMatrix4(new THREE.Matrix4().makeRotationY(Math.PI));
    const pt = layOn(part(g, MAT.dark, white, { noAO: true }), (q) => q.map((p) => inPlace(IN, IN.ball, 0.5 - p.x / 0.104, 0.5 - p.y / 0.104)));
    pt.laid = pt.cockpit = true;
    const t = V(0, 0, 0), q = new THREE.Quaternion(); m.decompose(t, q, V(1, 1, 1));
    nodes.attBall = { parts: [pt], translation: [t.x, t.y, t.z], rotation: [q.x, q.y, q.z, q.w] };
    rim(0.0425, 0.056, 0, -0.062, 0.024);
    // (As on the real one, by the Block 50 panel guides: angle of attack left of it, climb right, speed and height above, the compass below.)
    for (const u of [0.0585, -0.0585]) rim(0.0305, 0.036, u, 0.034, 0.02);
    add("body", part(box(0.03, 0.003, 0.002, onPanel(0, -0.062, 0.027)), MAT.dark, C("#ffb02a"), { spot: "gloss", noAO: true }));
  }
  // Landing gear handle (left side, with its wheel-shaped knob).
  add("body", part(new THREE.CylinderGeometry(0.007, 0.007, 0.06, 8).applyMatrix4(new THREE.Matrix4().makeRotationX(Math.PI / 2)).applyMatrix4(onPanel(0.305, -0.3, 0.04)), MAT.metal, cKnob));
  add("body", part(new THREE.CylinderGeometry(0.022, 0.022, 0.016, 18).applyMatrix4(RZ(Math.PI / 2)).applyMatrix4(onPanel(0.305, -0.3, 0.075)), MAT.dark, C("#f4f4f4"), { spot: "gloss" }));
  // Rudder pedals.
  for (const sx of [-1, 1]) {
    add("body", part(pad(0.1, 0.13, 0.018, tilt(sx * 0.2, 1.8, 4.53, 0.42), 0.006), MAT.metal, C("#50555b"), { spot: "metal" }));
    add("body", part(cylinderBetween(V(sx * 0.2, 1.82, 4.54), V(sx * 0.2, 1.6, 4.62), 0.014, 8), MAT.metal, cMetal));
  }

  // Glareshield hood over the panel, and the HUD on top of it.
  const hood = curve([
    [4.06, 0.385, 2.3, 2.43],
    [4.4, 0.36, 2.29, 2.42],
    [4.8, 0.3, 2.27, 2.39],
    [5.2, 0.17, 2.28, 2.33],
  ]);
  const hoodRing = (z) => {
    const [hw, sill, top] = hood(z);
    const r = [];
    for (let j = 0; j <= 24; j++) {
      const a = (j / 24) * Math.PI;
      r.push(V(Math.cos(a) * hw, sill + Math.sin(a) ** 0.6 * (top - sill), z));
    }
    // (Thin over the panel, so its top row shows: the keypad, the warning receiver, the data display.)
    for (const u of [-0.9, -0.6, -0.3, 0, 0.3, 0.6, 0.9]) r.push(V(u * hw, sill + Math.sqrt(1 - u * u) ** 0.6 * (top - sill) - 0.026, z));
    return r;
  };
  add("body", part(smooth(loft([4.17, 4.185, 4.21, 4.28, 4.4, 4.6, 4.8, 5.0, 5.2].map(hoodRing))), MAT.dark, white, { tex: (q, c, n) => (n.y > 0.2 ? q.map((p) => inPlace(IN, IN.hood, 0.5 - p.x / 0.8, (5.25 - p.z) / 1.25)) : [dark3, dark3, dark3]) }));
  add("body", part(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(hoodRing(4.17).slice(0, 25)), 40, 0.009, 8), MAT.dark, cGrip, { spot: "leather" }));
  const HUD = { centre: V(0, 2.79, 4.08), w: 0.24, h: 0.21, lean: -0.3 };
  add("body", part(pad(0.2, 0.1, 0.26, tilt(0, 2.445, 4.32, 0.1), 0.012), MAT.dark, cBezel));
  add("body", part(pad(0.236, 0.03, 0.17, tilt(0, 2.492, 4.27, 0.1), 0.01), MAT.dark, cDeck));
  add("body", part(new THREE.CylinderGeometry(0.056, 0.06, 0.014, 28).applyMatrix4(tilt(0, 2.512, 4.27, 0.1)), MAT.dark, cBezel, { spot: "gloss" }));
  add("body", part(new THREE.CylinderGeometry(0.049, 0.049, 0.004, 28).applyMatrix4(tilt(0, 2.5205, 4.27, 0.1)), MAT.dark, C("#16302a"), { spot: "leather", noAO: true }));
  nodes.hudGlass = { parts: [part(box(HUD.w, HUD.h, 0.008, tilt(HUD.centre.x, HUD.centre.y, HUD.centre.z, HUD.lean)), XMAT.hud, C("#ffffff"), { noAO: true, noOcclude: true })] };
  // Its side frames: thin plates that narrow towards the top.
  for (const sx of [-1, 1]) {
    const x = sx * (HUD.w / 2 + 0.006), top = HUD.centre.y + HUD.h / 2, shape = new THREE.Shape([[4.36, 2.47], [4.2, 2.47], [4.135, HUD.centre.y - HUD.h / 2 + 0.02], [HUD.centre.z - 0.045, top], [HUD.centre.z - 0.02, top], [4.18, HUD.centre.y - 0.03]].map(([z, y]) => new THREE.Vector2(-z, y)));
    const g = new THREE.ExtrudeGeometry(shape, { depth: 0.006, bevelEnabled: false }).applyMatrix4(new THREE.Matrix4().makeRotationY(Math.PI / 2)).applyMatrix4(T(x - 0.003, 0, 0));
    add("body", part(faceted(g), MAT.dark, cBezel, { noAO: true }));
  }
  add("body", part(box(HUD.w + 0.014, 0.008, 0.01, tilt(0, HUD.centre.y - HUD.h / 2, HUD.centre.z + 0.03, HUD.lean)), MAT.dark, cBezel, { noAO: true }));

  // Side consoles (painted switch panels, with some real knobs); throttle on the left, side-stick
  // and armrest on the right.
  const KX = 0.322, KW = 0.125;
  for (const side of [1, -1]) {
    const m = tilt(side * KX, 1.845, 3.34, 0), place = side > 0 ? "consL" : "consR";
    add("body", part(box(KW, 0.37, 1.18, m), MAT.dark, white, { tex: faceOf(place, m, KW, 1.18, [0, 1, 0], "ink") }));
    // (Ahead of it, below the gear handle and the fuel gauges: the ledge beside the feet.)
    add("body", part(box(KW + 0.03, 0.12, 0.38, tilt(side * (KX + 0.008), 1.72, 4.09, 0)), MAT.dark, C("#3a3e42"), { spot: "fabric" }));
    for (const [z, dx, r, h] of [[2.94, -0.02, 0.012, 0.02], [2.94, 0.02, 0.012, 0.02], [3.16, 0.02, 0.009, 0.025], ...(side > 0 ? [[3.4, -0.02, 0.013, 0.02], [3.4, 0.022, 0.013, 0.02]] : []), [3.875, 0, 0.016, 0.022]]) {
      add("body", part(new THREE.CylinderGeometry(r * 0.85, r, h, 14).applyMatrix4(T(side * KX + dx, 2.03 + h / 2, z)), MAT.dark, cGrip));
      add("body", part(box(0.002, 0.002, r * 1.4, T(side * KX + dx, 2.031 + h, z + r * 0.3)), MAT.dark, C("#f0f0ea"), { noAO: true, spot: "gloss" }));
    }
    for (let i = 0; i < 6; i++) add("body", part(cylinderBetween(V(side * KX + ((i % 3) - 1) * 0.034, 2.03, 3.06 - Math.floor(i / 3) * 0.05), V(side * KX + ((i % 3) - 1) * 0.034, 2.052, 3.068 - Math.floor(i / 3) * 0.05), 0.0035, 6), MAT.metal, cKnob, { noAO: true }));
  }
  {
    const x = KX;
    add("body", part(pad(0.05, 0.05, 0.07, tilt(x, 2.05, 3.79, 0.1), 0.012), MAT.dark, cBezel));
    add("body", part(cylinderBetween(V(x, 2.05, 3.79), V(x, 2.11, 3.805), 0.014, 10), MAT.metal, cMetal));
    add("body", part(pad(0.085, 0.062, 0.075, tilt(x, 2.137, 3.812, 0.25), 0.024), MAT.dark, cGrip, { spot: "leather" }));
    for (const [dx, dy, c] of [[-0.03, 0.012, "#8a9097"], [-0.012, 0.018, "#c9302c"], [0.01, 0.012, "#8a9097"]]) add("body", part(new THREE.SphereGeometry(0.007, 8, 6).applyMatrix4(T(x + dx, 2.142 + dy, 3.775)), MAT.dark, C(c), { spot: "gloss" }));
    add("body", part(pad(0.09, 0.035, 0.26, tilt(-x, 2.05, 3.45, 0), 0.015), MAT.dark, C("#33373a"), { spot: "leather" }));
    add("body", part(new THREE.CylinderGeometry(0.03, 0.038, 0.035, 18).applyMatrix4(T(-x, 2.047, 3.745)), MAT.dark, cBezel));
    const grip = new THREE.CatmullRomCurve3([V(-x, 2.06, 3.745), V(-x, 2.1, 3.75), V(-x, 2.15, 3.757), V(-x, 2.2, 3.772)]);
    add("body", part(new THREE.TubeGeometry(grip, 10, 0.02, 12), MAT.dark, cGrip, { spot: "leather" }));
    add("body", part(pad(0.05, 0.045, 0.055, tilt(-x, 2.215, 3.772, 0.25), 0.018), MAT.dark, cGrip, { spot: "leather" }));
    for (const [dx, c] of [[0.012, "#c9302c"], [-0.012, "#c9cdd2"]]) add("body", part(new THREE.SphereGeometry(0.007, 8, 6).applyMatrix4(T(-x + dx, 2.236, 3.762)), MAT.dark, C(c), { spot: "gloss" }));
  }
  // A canopy lever on the left wall, a handhold on each side of the glareshield.
  for (const sx of [-1, 1]) add("body", part(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(sx * 0.31, 2.4, 4.16), V(sx * 0.318, 2.46, 4.17), V(sx * 0.29, 2.485, 4.24), V(sx * 0.27, 2.44, 4.3)]), 14, 0.008, 8), MAT.dark, cGrip));
  COCKPIT = false;

  // (The game puts your own pilot in the seat; this old figure's node only keeps its name.)
  nodes.pilot = { parts: [part(new THREE.SphereGeometry(0.01, 4, 3).applyMatrix4(T(0, 2.2, 3.3)), MAT.dark, cBezel, { noAO: true, noOcclude: true })] };
  // Where the pilot's eyes are, and where the HUD glass is (for the view from the cockpit).
  // For your own avatar: the pilot's seat, hands and feet.
  rig.seat = { hip: [0, 1.95, 3.48], rec: +RECLINE.toFixed(3), hands: [[KX, 2.15, 3.8], [-KX, 2.19, 3.76]], feet: [[0.205, 1.75, 4.3], [-0.205, 1.75, 4.3]] };
  // The boarding ladder (yellow, hooked over the left canopy rail, its feet on the ground, a
  // bend resting on the strake): hidden until the canopy opens, then it grows down from the hook.
  {
    const LZ = 3.7, top = V(0.46, 2.27, LZ), bend = V(0.88, 1.97, LZ), foot = V(1.4, 0.0, LZ);
    const cLadder = C("#e0b52a"), lp = [];
    for (const dz of [-0.2, 0.2]) {
      const o = V(0, 0, dz);
      lp.push(part(cylinderBetween(top.clone().add(o), bend.clone().add(o), 0.02, 8), MAT.paint, cLadder));
      lp.push(part(cylinderBetween(bend.clone().add(o), foot.clone().add(o), 0.022, 8), MAT.paint, cLadder));
      lp.push(part(new THREE.BoxGeometry(0.1, 0.03, 0.06).applyMatrix4(T(foot.x, 0.015, foot.z + dz)), MAT.dark, cBlack));
    }
    for (let k = 1; k <= 7; k++) {
      const p = bend.clone().lerp(foot, k / 8);
      lp.push(part(cylinderBetween(V(p.x, p.y, LZ - 0.2), V(p.x, p.y, LZ + 0.2), 0.016, 6), MAT.metal, cMetal));
    }
    lp.push(part(cylinderBetween(V(bend.x - 0.06, bend.y + 0.03, LZ - 0.2), V(bend.x - 0.06, bend.y + 0.03, LZ + 0.2), 0.016, 6), MAT.metal, cMetal));
    for (const pt of lp) pt.geo.applyMatrix4(T(-top.x, -top.y, -top.z));
    nodes.ladder = { parts: lp, translation: [top.x, top.y, top.z], moving: true };
  }
  // Getting in: open the canopy (the ladder comes with it), climb the ladder onto the strake and
  // the canopy rail, and step down into the seat. Feet positions [x, y, z, how far sat down].
  rig.cabin = {
    door: {
      kind: "car",
      parts: [{ node: "canopy", axis: "x", deg: -37 }, { node: "ladder", axis: "y", deg: 0, grow: true }],
      outside: [1.75, 3.7],
      ladder: { z: 3.7, rail: [0.47, 2.27], rungs: [...[7, 6, 5, 4, 3, 2, 1].map((k) => [+(0.88 + (0.52 * k) / 8).toFixed(3), +(1.97 * (1 - k / 8) + 0.016).toFixed(3)]), [0.82, 2.016]] },
      path: [[1.62, 0, 3.7, 0], [1.16, 0.95, 3.7, 0], [1.0, 1.98, 3.7, 0], [0.56, 2.3, 3.62, 0.1], [0.22, 2.12, 3.55, 0.5]],
    },
    seats: [{ kind: "pilot", hip: rig.seat.hip, facing: 0, rec: rig.seat.rec }],
  };
  rig.eye = [0, 2.81, 3.3];
  rig.hud = { centre: [HUD.centre.x, HUD.centre.y, HUD.centre.z], halfHeight: HUD.h / 2 };

  // ---- registration on both sides, between the canopy and the wing
  for (const side of [1, -1]) {
    for (const b of registration(REGISTRATION, side, (z, y) => bodyX(z, y), 2.06, 1.15, 0.24)) add("body", part(b, XMAT.matte, C("#3d444b"), { noAO: true, noOcclude: true }));
  }

  // ---- engine nozzle: 18 overlapping petals over a darker cone, the throat inside, flame holder
  const EY = 1.7, NP = 18, NZ = -5.45, pitch = (Math.PI * 2) / NP;
  const polar = (place, along) => (q, c) => {
    const i = Math.floor(Math.atan2(c.y - EY, c.x) / pitch);
    return q.map((p) => { let a = Math.atan2(p.y - EY, p.x) / pitch - i; if (a > NP / 2) a -= NP; if (a < -NP / 2) a += NP; return inPlace(OUT, OUT[place], a, (NZ + 0.05 - p.z) / along); });
  };
  const petal = [[0.612, 0.02], [0.61, -0.12], [0.592, -0.32], [0.562, -0.52], [0.522, -0.74], [0.472, -0.96]];
  add("body", part(lathe([[0.6, 0.02], [0.596, -0.12], [0.55, -0.5], [0.462, -0.93]], NP * 2, T(0, EY, NZ)), MAT.metal, cHot, { tex: polar("throat", 1.1) }));
  for (let i = 0; i < NP; i++) {
    const rows = petal.map(([r, z], k) => [0.035, 0.27, 0.5, 0.73, 0.965].map((u) => { const a = (i + 0.5 + (u - 0.5) * (1 - k * 0.018)) * pitch; return V(Math.cos(a) * r, EY + Math.sin(a) * r, NZ + z); }));
    // (its edges turn down to the cone, and its end closes on the throat)
    const down = (p, d) => { const c = V(0, EY, p.z); return p.clone().sub(c).multiplyScalar(1 - d).add(c); };
    add("body", part(sheet(rows.map((r) => [down(r[0], 0.03), ...r, down(r[4], 0.03)])), MAT.metal, white, { smooth: true, tex: polar("petal", 1.1) }));
  }
  add("body", part(lathe([[0.472, -0.96], [0.452, -0.955], [0.485, -0.6], [0.5, -0.4], [0.45, -0.15], [0.43, 0.5]], NP * 2, T(0, EY, NZ)), MAT.metal, white, { tex: polar("throat", 1.1) }));
  add("body", part(new THREE.CircleGeometry(0.44, 32).applyMatrix4(new THREE.Matrix4().makeRotationY(Math.PI)).applyMatrix4(T(0, EY, NZ + 0.45)), MAT.dark, C("#120f0e"), { spot: "black" }));
  for (const r of [0.13, 0.25, 0.36]) add("body", part(new THREE.TorusGeometry(r, 0.012, 6, 36).applyMatrix4(T(0, EY, NZ + 0.2)), MAT.metal, C("#6a5a4c")));
  for (let i = 0; i < 9; i++) { const a = (i / 9) * Math.PI * 2; add("body", part(cylinderBetween(V(Math.cos(a) * 0.1, EY + Math.sin(a) * 0.1, NZ + 0.2), V(Math.cos(a) * 0.42, EY + Math.sin(a) * 0.42, NZ + 0.2), 0.009, 6), MAT.metal, C("#6a5a4c"))); }
  add("body", part(lathe([[0.001, 0.05], [0.07, 0.12], [0.1, 0.3]], 20, T(0, EY, NZ)), MAT.metal, C("#5a4c42")));
  // ---- small things on the skin: angle vanes on the nose, four blade aerials ahead of the canopy,
  // aerials on the back and belly, static wicks on the trailing edges, the gun port on the left
  const cPart = C("#7c868e");
  for (const sx of [-1, 1]) {
    const x = bodyX(7.1, 1.9);
    add("body", part(lathe([[0.012, 0], [0.01, 0.05], [0.001, 0.11]], 8, T(0, 0, 0)).applyMatrix4(new THREE.Matrix4().makeRotationY(sx * Math.PI / 2)).applyMatrix4(T(sx * (x - 0.005), 1.9, 7.1)), MAT.metal, cMetal));
  }
  const blade = (x, y, z, h, c, up = 1) => add("body", part(surface({ rootLE: V(x, y, z), tipLE: V(x, y + up * h, z - h * 0.45), rootChord: c, tipChord: c * 0.6, thickness: 0.09, camber: 0, up: V(1, 0, 0), stations: [{ t: 0 }, { t: 1 }] }), MAT.dark, cPart, { spot: "paint" }));
  for (let i = -1.5; i < 2; i++) blade(i * 0.05, body(5.78)[1] - 0.012 - Math.abs(i) * 0.002, 5.78, 0.07, 0.075);
  blade(0, canopy(0.95)[2] - 0.01, 0.95, 0.16, 0.2);
  blade(0, body(-1.6)[2] + 0.02, -1.6, 0.12, 0.16, -1);
  const wick = (p, l = 0.12) => add("body", part(cylinderBetween(p, p.clone().add(V(0, 0, -l)), 0.004, 5), MAT.dark, cBlack, { noAO: true, noOcclude: true }));
  for (const sx of [-1, 1]) for (const t of [0.7, 0.82, 0.95]) { const w = wingAt(t, sx); wick(V(w.le.x, WY, w.le.z - w.ch + 0.01)); }
  for (const t of [0.8, 0.9]) { const f = finAt(t); wick(V(0, f.le.y, f.le.z - f.ch + 0.01)); }
  {
    const y = 2.02, z = 3.35, x = bodyX(z, y);
    add("body", part(new THREE.SphereGeometry(1, 20, 12).applyMatrix4(new THREE.Matrix4().makeScale(0.05, 0.075, 0.42)).applyMatrix4(T(x - 0.008, y, z)), MAT.dark, C("#59626a"), { spot: "paint" }));
    add("body", part(new THREE.SphereGeometry(1, 16, 10).applyMatrix4(new THREE.Matrix4().makeScale(0.03, 0.035, 0.12)).applyMatrix4(T(x + 0.022, y, z + 0.24)), MAT.dark, C("#141516"), { spot: "black" }));
  }
  nodes.burner = {
    parts: [
      part(lathe([[0.4, 0], [0.34, -0.9], [0.2, -1.9], [0.02, -2.9]], 16), XMAT.burner, C("#ffb060"), { noAO: true, noOcclude: true }),
      part(lathe([[0.24, 0.02], [0.16, -0.7], [0.02, -1.5]], 12), XMAT.burner, C("#fff2d0"), { noAO: true, noOcclude: true }),
    ],
    translation: [0, EY, -6.3],
  };

  // ---- speedbrakes: a pair of petals each side of the nozzle, hinged at the front
  for (const side of [1, -1]) {
    for (const up of [1, -1]) {
      const rows = [];
      for (const z of [-5.2, -6.25]) {
        const k = (z + 5.2) / -1.05;
        const y0 = 1.76, th = lerp(0.1, 0.015, k);
        rows.push([V(side * 0.7, y0, z), V(side * 0.7, y0 + up * th, z), V(side * lerp(1.22, 1.08, k), y0 + up * th * 0.6, z), V(side * lerp(1.22, 1.08, k), y0, z)]);
      }
      const g = faceted(loft(rows));
      nodes[`brake${side > 0 ? "L" : "R"}${up > 0 ? "U" : "D"}`] = asNode([hull(g)], V(side * 0.95, 1.76 + up * 0.05, -5.2));
    }
  }

  // ---- landing gear
  const tyre = (R, w) => {
    const prof = [[R * 0.55, -w / 2], [R * 0.86, -w / 2], [R * 0.97, -w * 0.36], [R, -w * 0.15], [R, w * 0.15], [R * 0.97, w * 0.36], [R * 0.86, w / 2], [R * 0.55, w / 2]];
    return new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 28).applyMatrix4(RZ(-Math.PI / 2));
  };
  const hub = (R, w) => new THREE.CylinderGeometry(R * 0.56, R * 0.56, w * 0.86, 20).applyMatrix4(RZ(-Math.PI / 2));
  const wheelParts = (R, w) => {
    const parts = [wheel(part(tyre(R, w), MAT.rubber, C("#ffffff")), OUT, R, R * 0.56), wheel(part(hub(R, w), MAT.metal, C("#ffffff")), OUT, R, R * 0.56)];
    return parts;
  };
  const worldOf = (n) => new THREE.Matrix4().compose(V(...n.translation), new THREE.Quaternion(...n.rotation), V(1, 1, 1));
  /** Make `child` (built with asNode in model space) a child of `parentName`. */
  const adopt = (parentName, child) => {
    const m = worldOf(nodes[parentName]).invert().multiply(worldOf(child));
    const t = V(0, 0, 0), q = new THREE.Quaternion(), s = V(1, 1, 1);
    m.decompose(t, q, s);
    return { ...child, translation: [t.x, t.y, t.z], rotation: [q.x, q.y, q.z, q.w], parent: parentName, moving: true };
  };
  // Main legs: from the belly out to the wheels; they swing forward and inward into the belly.
  const MR = 0.34, MW = 0.24;
  for (const side of [1, -1]) {
    const name = side > 0 ? "gearL" : "gearR";
    const P = V(side * 0.55, 1.05, 0.15), W = V(side * 1.185, MR, 0);
    const u = W.clone().sub(P), len = u.length();
    u.normalize();
    const w = V(side * -0.4, 0.15, 0.85).normalize();
    const axis = u.clone().cross(w).normalize();
    rig.retractDeg[name] = +((Math.acos(u.dot(w)) * 180) / Math.PI).toFixed(1);
    const inner = W.clone().add(V(side * -0.16, 0, 0));
    const parts = [
      part(cylinderBetween(P, inner, 0.055, 12), MAT.metal, C("#c9cdd2")),
      part(cylinderBetween(P.clone().lerp(inner, 0.45), inner.clone().addScaledVector(u, 0.006), 0.04, 12), MAT.metal, C("#eef0f2")), // (6 mm out of the leg: never level with its end)
      part(cylinderBetween(inner, W, 0.035, 10), MAT.metal, cMetal),
      // Drag brace and a torque link.
      part(cylinderBetween(V(side * 0.5, 1.02, 0.75), P.clone().lerp(inner, 0.5), 0.028, 8), MAT.metal, cMetal),
      part(cylinderBetween(P.clone().lerp(inner, 0.55).add(V(0, 0, -0.1)), inner.clone().add(V(0, 0.02, -0.07)), 0.016, 6), MAT.metal, cMetal),
    ];
    nodes[name] = asNode(parts, P, axis, u.clone().negate(), { moving: true });
    void len;
    const wn = side > 0 ? "wheelL" : "wheelR";
    nodes[wn] = adopt(name, { parts: wheelParts(MR, MW), translation: [W.x, W.y, W.z], rotation: [0, 0, 0, 1] });
    rig.wheelRadius[wn] = MR;
  }
  // Nose leg: under the intake; swings back to lie flat.
  {
    const NR = 0.23, NW = 0.15;
    const P = V(0, 0.925, 3.98), W = V(0, NR, 4.0); // (its top in the skin under the duct: it used to stand up inside the intake)
    const parts = [
      part(cylinderBetween(P, V(0, 0.55, 3.99), 0.05, 12), MAT.metal, C("#c9cdd2")),
      part(cylinderBetween(V(0, 0.62, 3.99), V(0, 0.5, 4.0), 0.036, 12), MAT.metal, C("#eef0f2")),
      // Fork down one side to the axle, and the axle.
      part(cylinderBetween(V(-0.02, 0.505, 4.0), V(0.118, 0.485, 4.0), 0.03, 8), MAT.metal, cMetal),
      part(cylinderBetween(V(0.118, 0.5, 4.0), V(0.118, NR, 4.0), 0.028, 8), MAT.metal, cMetal),
      part(cylinderBetween(V(0.13, NR, 4.0), V(-0.02, NR, 4.0), 0.022, 8), MAT.metal, cMetal),
      // Drag brace.
      part(cylinderBetween(V(0, 0.91, 3.5), V(0, 0.62, 3.96), 0.024, 8), MAT.metal, cMetal),
    ];
    nodes.gearN = asNode(parts, P, V(1, 0, 0), V(0, 1, 0), { moving: true });
    rig.retractDeg.gearN = 108;
    nodes.wheelN = adopt("gearN", { parts: wheelParts(NR, NW), translation: [W.x, W.y, W.z], rotation: [0, 0, 0, 1] });
    rig.wheelRadius.wheelN = NR;
  }
  // Doors hanging open beside the bays.
  {
    const parts = [], dp = spotAt(OUT, SPOTS, "paint");
    const doorPart = (g) => { const b = new THREE.Box3().setFromBufferAttribute(g.attributes.position), s = b.getSize(V(0, 0, 0)); return part(g, XMAT.matte, white, { tex: (q, c, n) => (Math.abs(n.x) > 0.5 ? q.map((p) => inPlace(OUT, OUT.door, (b.max.z - p.z) / s.z, (b.max.y - p.y) / s.y)) : [dp, dp, dp]) }); };
    for (const side of [1, -1]) {
      // Hinged along the outer edge of the bay and held out, ahead of the leg and above its brace (it hung right through the leg).
      const hinge = V(side * 0.68, 1.045, 0), out = 0.55, wide = 0.34;
      parts.push(doorPart(box(0.02, wide, 1.0, new THREE.Matrix4().compose(V(hinge.x + (side * Math.cos(out) * wide) / 2, hinge.y - (Math.sin(out) * wide) / 2, 0.84), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, side * (Math.PI / 2 - out))), V(1, 1, 1)))));
    }
    // One nose door, down the right side of the bay, with the landing and taxi lights on its front edge.
    parts.push(doorPart(box(0.018, 0.3, 0.95, new THREE.Matrix4().compose(V(-0.19, 0.76, 3.5), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, -0.12)), V(1, 1, 1)))));
    for (const y of [0.82, 0.7]) parts.push(part(new THREE.CylinderGeometry(0.045, 0.04, 0.05, 14).applyMatrix4(new THREE.Matrix4().compose(V(-0.185, y, 3.985), new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0)), V(1, 1, 1))), MAT.white, white, { noAO: true }));
    nodes.gearDoors = { parts, moving: true };
  }

  finish(kit, nodes, { OUT, IN, X: XMAT, keep: [XMAT.canopy, XMAT.hud, XMAT.burner, MAT.navRed, MAT.navGreen, MAT.white], insideOf: (pt) => !!pt.cockpit });
  if (process.env.OUT_DIR) writeFileSync(join(process.env.OUT_DIR, "f16.json"), JSON.stringify({
    id: "f16", OUT, IN, SPOTS, IN_SPOTS, livery: ac.livery, body: zs.map((z) => [z, ...body(z)]), intake: izs.map((z) => [z, ...intake(z)]), shelf: szs.map((z) => [z, ...shelf(z)]), canopy: [...czs, ...fzs].map((z) => [z, ...canopy(z)]),
    wing: { ...wing, F0, F1, CUT, WY }, fin: { root: [fin.rootLE.z, fin.rootLE.y], tip: [fin.tipLE.z, fin.tipLE.y], rootChord: fin.rootChord, tipChord: fin.tipChord, R0, R1, RC }, tail: { rootX: 1.15, tipX: 2.79, rootLEz: -3.85, tipLEz: -5.23, rootChord: 2.35, tipChord: 0.6 },
  }));
  clearances(nodes, (n) => new THREE.Matrix4().compose(V(...(n.translation ?? [0, 0, 0])), new THREE.Quaternion(...(n.rotation ?? [0, 0, 0, 1])), V(1, 1, 1)), ac.id, /^rudder/);
  return { nodes, extraMaterials, rig };
}
