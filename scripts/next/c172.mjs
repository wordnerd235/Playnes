// SAMPLE, not in the game: a better-looking copy of scripts/model-c172.mjs. Every hinge, the door
// and the eye position are the same; the floor and seats are 14 cm lower, as on the real one (a
// grown person's head went through the ceiling); scripts/next/paint_c172.py paints it.
// The Cessna 172 Skyhawk, built from its real proportions (metres): 8.28 m long, 11.0 m span,
// 2.72 m tall at the fin, high strut-braced wing (1.63 m chord inboard, tapering outboard,
// 1.7 degrees of dihedral), fixed tricycle gear (2.54 m track, about 1.65 m wheelbase) on
// spring-steel main legs, 1.9 m two-blade propeller, four seats.
//
// glTF conventions (same as build-models.mjs): +Y up, nose toward +Z, left wing toward +X,
// origin on the ground between the main wheels.
//
// Nodes the game animates (src/game/planeView.ts):
//   prop                     spins about its local Z
//   flapL flapR ailL ailR    hinge about local X (negative = trailing edge down)
//   elevL elevR rudder       hinges
//   gearN                    nose fork: steers (retractDeg 0: fixed gear never folds)
//   wheelL wheelR wheelN     spin about local X
//   needleIas needleAlt      panel needles: turn about local Z (clockwise as the pilot sees it)
//   attBall                  attitude indicator: turns with the bank
//   propDisc                 the blur of a fast propeller (shown when it spins fast)
//   beacon strobe            blink
//   pilot canopy             hidden when the camera is inside (rig.eye, rig.windowEye)

import { clearances } from "./clearances.mjs";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

export function buildC172(ac, kit) {
  const { THREE, V, C, T, RX, RY, RZ, lerp, MAT, MATERIALS, loft, smooth, surface, controlSurface, lathe, cylinderBetween, registration, REGISTRATION, part, sheet, curve, asNode } = kit;

  const X0 = MATERIALS.length;
  // Beyond the usual ones, a material here only says which picture a part gets (paint_c172.py).
  const NAMES = ["cabinGlass", "fabric", "screen", "propBlur", "skin", "wing", "tailplane", "seat", "carpet", "wall", "headliner", "panel", "chrome", "spinner"];
  const XMAT = { glass: X0, fabric: X0 + 1, screen: X0 + 2, blur: X0 + 3, skin: X0 + 4, wing: X0 + 5, tailp: X0 + 6, seat: X0 + 7, carpet: X0 + 8, wall: X0 + 9, headliner: X0 + 10, panel: X0 + 11, chrome: X0 + 12, spinner: X0 + 13 };
  const extraMaterials = [
    { name: "cabinGlass", pbrMetallicRoughness: { baseColorFactor: [0.62, 0.74, 0.86, 0.22], metallicFactor: 0.7, roughnessFactor: 0.04 }, alphaMode: "BLEND", doubleSided: true },
    { name: "fabric", pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], metallicFactor: 0, roughnessFactor: 0.9 }, doubleSided: true },
    { name: "screen", pbrMetallicRoughness: { baseColorFactor: [0.02, 0.06, 0.035, 1], metallicFactor: 0.3, roughnessFactor: 0.2 }, emissiveFactor: [0.03, 0.14, 0.06], doubleSided: true },
    { name: "propBlur", pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 0.16], metallicFactor: 0, roughnessFactor: 0.6 }, alphaMode: "BLEND", doubleSided: true },
    ...NAMES.slice(4).map((name) => ({ name, pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], metallicFactor: 0, roughnessFactor: 0.5 }, doubleSided: true })),
  ];

  const nodes = {};
  const add = (node, pt) => (nodes[node] ??= { parts: [] }).parts.push(pt);
  const rig = { retractDeg: { gearN: 0 }, wheelRadius: {} };
  const INSIDE = { aoStrength: 0.42 };

  // ---- colours: classic white with a red-and-blue side stripe
  const cWhite = C(ac.livery.body), cRed = C(ac.livery.stripe), cBlue = C(ac.livery.accent);
  const cLine = C("#9aa0a6"), cBlack = C("#16181b"), cMetal = C("#9aa0a7"), cTyre = C("#1c1d1f");
  const skin = cWhite; // the side stripe is drawn as thin ribbons on the skin (below), so its edges are clean

  const superRing = (z, hw, top, bot, e, n = 48) => {
    const yc = (top + bot) / 2, hh = (top - bot) / 2;
    const r = [];
    for (let j = 0; j < n; j++) {
      const a = (j / n) * Math.PI * 2;
      const c = Math.cos(a), s = Math.sin(a);
      r.push(V(Math.sign(c) * Math.abs(c) ** (2 / e) * hw, yc + Math.sign(s) * Math.abs(s) ** (2 / e) * hh, z));
    }
    return r;
  };
  const halfWidthAt = (f) => (z, y) => {
    const [hw, top, bot, e] = f(z);
    const s = Math.min(1, Math.abs((y - (top + bot) / 2) / ((top - bot) / 2)));
    return hw * (1 - s ** e) ** (1 / e);
  };

  // ---- cowling: [z, half-width, top, bottom, roundness]
  const cowl = curve([
    [2.46, 0.3, 1.36, 0.93, 2.4],
    [2.36, 0.4, 1.41, 0.8, 2.6],
    [2.1, 0.46, 1.43, 0.68, 2.8],
    [1.7, 0.5, 1.43, 0.6, 3.0],
    [1.32, 0.53, 1.43, 0.56, 3.2],
  ]);
  // Air intakes either side of the spinner, oil door on top, exhaust under the right side.
  for (const side of [1, -1]) {
    const g = new THREE.SphereGeometry(0.078, 24, 12).applyMatrix4(RX(Math.PI / 2)).applyMatrix4(new THREE.Matrix4().makeScale(1.35, 0.8, 0.22)).applyMatrix4(T(side * 0.2, 1.1, 2.452));
    add("body", part(g, MAT.dark, cBlack, { noAO: true }));
  }
  if (0) add("body", part(new THREE.BoxGeometry(0.22, 0.006, 0.28).applyMatrix4(T(0, 1.432, 1.78)), MAT.paint, C("#e2e4e6"), { noAO: true, noOcclude: true }));
  add("body", part(cylinderBetween(V(-0.18, 0.66, 1.56), V(-0.2, 0.52, 1.42), 0.025, 10), MAT.metal, C("#6a6560")));
  // Landing light in the front of the cowling.
  add("body", part(new THREE.CylinderGeometry(0.04, 0.04, 0.02, 14).applyMatrix4(RX(Math.PI / 2)).applyMatrix4(T(0.05, 0.94, 2.43)), MAT.white, C("#ffffff"), { noAO: true }));

  // ---- cabin: the lower body up to the window sill (an open U-shape along the cabin)
  const SILL = 1.3, ROOF = 1.9, BELLY = 0.55; // belly checked against a side-on photo
  const cabinHW = (z) => lerp(0.535, 0.56, Math.min(1, Math.max(0, (1.4 - z) / 0.4)));
  // The cowling is round and the cabin below the windows is a box with rounded corners; over
  // the cowling's last 30 cm its lower half blends into the cabin's exact shape, so the two meet
  // with no step or gap (they used to be butted together, leaving sky showing underneath).
  const cowlBlend = (z) => Math.min(1, Math.max(0, (1.7 - z) / 0.3));
  const cabinEdge = (z, cy, dx, dy) => {
    // Where a ray from (0, cy) in direction (dx, dy) leaves the cabin's rounded box.
    const hw = cabinHW(z), r = 0.2, bx = 0, by = (BELLY + SILL) / 2, hx = hw, hy = (SILL - BELLY) / 2;
    const sdf = (x, y) => {
      const qx = Math.abs(x - bx) - (hx - r), qy = Math.abs(y - by) - (hy - r);
      return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
    };
    let lo = 0, hi = 2;
    for (let k = 0; k < 30; k++) { const m = (lo + hi) / 2; if (sdf(dx * m, cy + dy * m) < 0) lo = m; else hi = m; }
    return [dx * lo, cy + dy * lo];
  };
  const cowlRing = (z) => {
    const [hw, top, bot, e] = cowl(z), cy = (top + bot) / 2, w = cowlBlend(z);
    const square = superRing(z, lerp(hw, 0.545, w), lerp(top, 1.436, w), bot, 9);
    return superRing(z, hw, top, bot, e).map((p, i) => {
      p.lerp(square[i], w);
      const wy = w * Math.min(1, Math.max(0, (SILL - 0.02 - p.y) / 0.15));
      if (wy <= 0) return p;
      const len = Math.hypot(p.x, p.y - cy) || 1;
      const [tx, ty] = cabinEdge(z, cy, p.x / len, (p.y - cy) / len);
      return V(lerp(p.x, tx, wy), lerp(p.y, ty, wy), z);
    });
  };
  {
    const czs = [];
    for (let z = 2.46; z > 1.4; z -= 0.06) czs.push(z);
    czs.push(1.4);
    add("body", part(smooth(loft(czs.map(cowlRing))), XMAT.skin, skin));
  }
  /** The lower body's cross-section; `door`: without the sides above the doors' bottom edge (the doors fill them). */
  const uRing = (z, door = false) => {
    const hw = cabinHW(z), r = 0.2, pts = [];
    if (!door) {
      pts.push(V(hw, SILL, z));
      for (let i = 0; i < 4; i++) pts.push(V(hw, lerp(SILL, BELLY + r, i / 4), z));
    }
    pts.push(V(hw, BELLY + r, z)); // y 0.75: the door's bottom edge
    for (let i = 1; i <= 6; i++) {
      const a = (i / 6) * (Math.PI / 2);
      pts.push(V(hw - r + r * Math.cos(a), BELLY + r - r * Math.sin(a), z));
    }
    for (let i = 1; i <= 6; i++) pts.push(V(lerp(hw - r, -(hw - r), i / 7), BELLY, z));
    for (let i = 0; i <= 6; i++) {
      const a = (i / 6) * (Math.PI / 2);
      pts.push(V(-(hw - r) - r * Math.sin(a), BELLY + r - r * Math.cos(a), z));
    }
    if (!door) for (let i = 1; i <= 4; i++) pts.push(V(-hw, lerp(BELLY + r, SILL, i / 4), z));
    return pts.reverse(); // run left to right so the skin faces outward
  };
  // The doors (the pilot's on the left, +X; the passengers' on the right): hinged at their front
  // edge, from the floor line up to the roof, window and all. The lower body is built in three
  // lengths so the doors' part of the sides can be left out (their panels fill it, and swing open).
  const DOOR = { z0: 0.06, z1: 1.28, y0: BELLY + 0.2 }; // y0 = 0.75
  const doorParts = { 1: [], [-1]: [] }; // each door's pieces, gathered as the model is built (see "the doors")
  const zRange = (a, b, step = 0.12) => { const zs = []; for (let z = a; z > b + 1e-6; z -= step) zs.push(z); zs.push(b); return zs; };
  add("body", part(sheet(zRange(1.4, DOOR.z1).map((z) => uRing(z))), XMAT.skin, skin));
  add("body", part(sheet(zRange(DOOR.z1, DOOR.z0).map((z) => uRing(z, true))), XMAT.skin, skin));
  add("body", part(sheet(zRange(DOOR.z0, -0.82).map((z) => uRing(z))), XMAT.skin, skin));

  // ---- windows, pillars and roof
  /** A flat window pane at x through the outline points [z, y] (convex, in order). */
  const pane = (x, outline) => {
    const pos = [];
    for (const [z, y] of outline) pos.push(x, y, z);
    const idx = [];
    for (let i = 1; i < outline.length - 1; i++) idx.push(0, i, i + 1);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  };
  const glass = [];
  const doorWindow = { 1: [], [-1]: [] }; // the doors' windows (they move with the doors)
  // Windshield: from the top of the cowling up to the roof, bulging forward a little.
  const wsRows = [];
  for (let i = 0; i <= 6; i++) {
    const t = i / 6;
    const z0 = lerp(1.36, 0.86, t), y = lerp(1.43, ROOF, t), hw = lerp(0.52, 0.555, t);
    const row = [];
    for (let j = 0; j <= 10; j++) {
      const u = j / 10 * 2 - 1;
      row.push(V(u * hw, y, z0 + 0.07 * (1 - u * u) * Math.sin(t * Math.PI) * 0.6 + 0.03 * (1 - u * u)));
    }
    wsRows.push(row);
  }
  glass.push(part(sheet(wsRows), XMAT.glass, C("#ffffff"), { noAO: true, noOcclude: true }));
  /** A side panel with round-cornered openings: outline and holes as [z, y] points. */
  const rounded = (pts, r, P = THREE.Path) => {
    const s = new P(), n = pts.length, at = (i) => new THREE.Vector2(...pts[(i + n) % n]);
    for (let i = 0; i < n; i++) {
      const c = at(i), a = at(i - 1).sub(c), b = at(i + 1).sub(c), k = Math.min(r, a.length() * 0.45, b.length() * 0.45);
      const p = c.clone().add(a.setLength(k)), q = c.clone().add(b.setLength(k));
      if (i) s.lineTo(p.x, p.y); else s.moveTo(p.x, p.y);
      s.quadraticCurveTo(c.x, c.y, q.x, q.y);
    }
    s.closePath();
    return s;
  };
  const framed = (side, outline, holes, x, r = 0.07, depth = 0.016) => {
    const shape = new THREE.Shape(outline.map(([z, y]) => new THREE.Vector2(z, y)));
    for (const h of holes) shape.holes.push(rounded(h, r));
    // (extruded along its own z, then turned: shape x = z, y = y, thickness across the cabin)
    const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.004, bevelOffset: 0, bevelSegments: 2, curveSegments: 7 });
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) p.setXYZ(i, side * (x + p.getZ(i)), p.getY(i), p.getX(i));
    if (side > 0) for (let i = 0; i < p.count; i += 3) { const a = [p.getX(i), p.getY(i), p.getZ(i)]; p.setXYZ(i, p.getX(i + 1), p.getY(i + 1), p.getZ(i + 1)); p.setXYZ(i + 1, ...a); }
    g.computeVertexNormals();
    return g;
  };
  for (const side of [1, -1]) {
    const x = 0.535;
    // Front: the door's window, its front edge along the windshield; behind it the rear window.
    const front = [[1.28, SILL - 0.002], [0.06, SILL - 0.002], [0.06, ROOF - 0.005], [0.86, ROOF - 0.005], [1.28, 1.505]];
    const frontHole = [[1.20, SILL + 0.045], [0.125, SILL + 0.045], [0.125, ROOF - 0.06], [0.84, ROOF - 0.06], [1.20, 1.52]];
    const rear = [[0.056, SILL - 0.002], [-0.82, SILL - 0.002], [-0.82, ROOF - 0.005], [0.056, ROOF - 0.005]];
    const rearHole = [[0.0, SILL + 0.05], [-0.60, SILL + 0.085], [-0.735, SILL + 0.19], [-0.70, ROOF - 0.10], [-0.52, ROOF - 0.065], [0.0, ROOF - 0.06]];
    const fr = part(framed(side, front, [frontHole], x), XMAT.skin, cWhite), rr = part(framed(side, rear, [rearHole], x), XMAT.skin, cWhite);
    doorParts[side].push(fr);
    add("body", rr);
    // The corner between the door and the cowling, and dark rubber round each pane.
    add("body", part(framed(side, [[1.404, SILL - 0.002], [1.284, SILL - 0.002], [1.284, 1.502], [1.404, 1.40]], [], x - 0.006), XMAT.skin, cWhite));
    const gx = side * (x + 0.002);
    const doorPane = part(pane(gx, [[1.22, SILL + 0.03], [0.11, SILL + 0.03], [0.11, ROOF - 0.05], [0.85, ROOF - 0.05], [1.22, 1.525]]), XMAT.glass, C("#ffffff"), { noAO: true, noOcclude: true });
    doorWindow[side].push(doorPane);
    glass.push(part(pane(gx, [[0.012, SILL + 0.035], [-0.61, SILL + 0.07], [-0.75, SILL + 0.18], [-0.715, ROOF - 0.09], [-0.52, ROOF - 0.05], [0.012, ROOF - 0.045]]), XMAT.glass, C("#ffffff"), { noAO: true, noOcclude: true }));
    // Windshield post: slim, flat and rounded.
    add("body", part(cylinderBetween(V(0, 0, 0), V(0, 1, 0), 1, 12).applyMatrix4(new THREE.Matrix4().makeScale(0.013, 1, 0.026)).applyMatrix4(new THREE.Matrix4().compose(V(side * 0.538, 1.415, 1.375), new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), V(side * 0.02, ROOF - 1.415, 0.86 - 1.375).normalize()), V(1, V(side * 0.02, ROOF - 1.415, 0.86 - 1.375).length(), 1))), MAT.paint, cWhite));
  }
  // The windshield's dark seal along the cowling.
  add("body", part(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(wsRows[0].map((p) => p.clone().add(V(0, 0.004, 0.004)))), 24, 0.008, 5), MAT.dark, cBlack, { noAO: true, noOcclude: true }));
  nodes.canopy = { parts: glass };
  add("body", part(new THREE.BoxGeometry(1.12, 0.03, 1.7).applyMatrix4(T(0, ROOF + 0.005, 0.03)), XMAT.skin, cWhite));

  // ---- tailcone: [z, half-width, top, bottom, roundness]; the rear window is in its top
  const tail = curve([
    [-0.8, 0.56, 1.9, 0.55, 3.4],
    [-1.2, 0.53, 1.8, 0.58, 3.0],
    [-1.8, 0.47, 1.66, 0.64, 2.6],
    [-2.6, 0.38, 1.55, 0.73, 2.3],
    [-3.5, 0.28, 1.47, 0.84, 2.1],
    [-4.4, 0.19, 1.41, 0.95, 2.0],
    [-5.2, 0.11, 1.38, 1.05, 2.0],
    [-5.5, 0.04, 1.36, 1.1, 2.0],
  ]);
  const tailX = halfWidthAt(tail);
  // The tailcone is open at the front (it joins the cabin) and has a real rear window: the
  // window's cells are left out of the skin and filled with glass instead.
  const tzs = [];
  for (let z = -0.8; z > -5.5; z -= 0.1) tzs.push(+z.toFixed(3));
  tzs.push(-5.5);
  const TN = 48;
  const inRearWindow = (zc, ac) => zc < -0.86 && zc > -1.7 && Math.sin(ac) > 0.72;
  // The cabin ends in a square-cornered frame (roof edge, rear window posts) and the tailcone is
  // rounder: over its first 70 cm the tailcone's cross-section blends from the cabin's exact
  // shape into its own, so the two meet flush instead of the cabin's corners sticking out.
  const tailBlend = (z) => { const t = Math.min(1, Math.max(0, (z + 1.5) / 0.7)); return t * t * (3 - 2 * t); };
  const cabinBackEdge = (cy, dx, dy, inset) => {
    const hx = 0.56 - inset, yb = BELLY + inset, yt = ROOF + 0.02 - inset, by = (yb + yt) / 2, hy = (yt - yb) / 2;
    const sdf = (x, y) => {
      const r = y > by ? 0.05 : 0.2;
      const qx = Math.abs(x) - (hx - r), qy = Math.abs(y - by) - (hy - r);
      return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
    };
    let lo = 0, hi = 2;
    for (let k = 0; k < 30; k++) { const m = (lo + hi) / 2; if (sdf(dx * m, cy + dy * m) < 0) lo = m; else hi = m; }
    return [dx * lo, cy + dy * lo];
  };
  const tailRing = (z, inset, n = 48) => {
    const [hw, top, bot, e] = tail(z), cy = (top + bot) / 2, w = tailBlend(z);
    return superRing(z, hw - inset, top - inset, bot + inset, e, n).map((p) => {
      if (w <= 0) return p;
      const len = Math.hypot(p.x, p.y - cy) || 1;
      const [tx, ty] = cabinBackEdge(cy, p.x / len, (p.y - cy) / len, inset);
      return V(lerp(p.x, tx, w), lerp(p.y, ty, w), z);
    });
  };
  const tailSkin = (inset, keep) => {
    const pos = [], idx = [];
    for (const z of tzs) for (const p of tailRing(z, inset, TN)) pos.push(p.x, p.y, p.z);
    for (let i = 0; i < tzs.length - 1; i++) {
      const zc = (tzs[i] + tzs[i + 1]) / 2;
      for (let j = 0; j < TN; j++) {
        if (keep(zc, ((j + 0.5) / TN) * Math.PI * 2) === false) continue;
        const a = i * TN + j, b = i * TN + ((j + 1) % TN), c = (i + 1) * TN + j, d = (i + 1) * TN + ((j + 1) % TN);
        idx.push(a, c, b, b, c, d); // faces outward (the shadow bake looks along the normals)
      }
    }
    if (inset === 0) {
      const tip = pos.length / 3, last = tzs.length - 1, zl = tzs[last], [, tt, tb] = tail(zl);
      pos.push(0, (tt + tb) / 2, zl - 0.01);
      for (let j = 0; j < TN; j++) idx.push(tip, last * TN + j, last * TN + ((j + 1) % TN));
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  };
  add("body", part(tailSkin(0, (zc, ac) => !inRearWindow(zc, ac)), XMAT.skin, skin));
  add("canopy", part(tailSkin(0.004, (zc, ac) => inRearWindow(zc, ac)), XMAT.glass, C("#ffffff"), { noAO: true, noOcclude: true }));

  // ---- wings: constant chord to 2.6 m out, then tapering (the trailing edge stays straight)
  const DIH = (1.73 * Math.PI) / 180;
  const WY = ROOF + 0.02, LE0 = 0.86, CH0 = 1.63, CHT = 1.12, XB = 2.6, XT = 5.5;
  const wingY = (x) => WY + Math.abs(x) * Math.tan(DIH);
  const chordAt = (x) => (Math.abs(x) <= XB ? CH0 : lerp(CH0, CHT, (Math.abs(x) - XB) / (XT - XB)));
  const leAt = (x) => LE0 - (CH0 - chordAt(x));
  const FLAP = [0.6, 2.6], AIL = [2.7, 5.05], FCUT = 0.7, ACUT = 0.75;
  for (const side of [1, -1]) {
    const up = V(-side * Math.sin(DIH), Math.cos(DIH), 0);
    const LE = (x) => V(side * x, wingY(x), leAt(x));
    const stations = (x0, x1, cuts) => cuts.map(([x, cut]) => ({ t: (x - x0) / (x1 - x0), cut }));
    add("body", part(surface({ rootLE: LE(0), tipLE: LE(XB), rootChord: CH0, tipChord: CH0, thickness: 0.12, camber: 0.02, up, stations: stations(0, XB, [[0, 1], [FLAP[0], 1], [FLAP[0], FCUT], [XB, FCUT]]) }), XMAT.wing, cWhite));
    add("body", part(surface({ rootLE: LE(XB), tipLE: LE(XT), rootChord: CH0, tipChord: CHT, thickness: 0.115, camber: 0.02, up, stations: stations(XB, XT, [[XB, 1], [AIL[0], 1], [AIL[0], ACUT], [AIL[1], ACUT], [AIL[1], 1], [XT, 1]]) }), XMAT.wing, cWhite));
    // Rounded wingtip cap.
    add("body", part(new THREE.SphereGeometry(1, 16, 8).applyMatrix4(new THREE.Matrix4().makeScale(0.07, 0.06, CHT * 0.5)).applyMatrix4(T(side * (XT + 0.01), wingY(XT) + 0.02, leAt(XT) - CHT * 0.45)), MAT.paint, cWhite));
    // Flap and aileron (hinges toward +X on both sides, so "negative = trailing edge down").
    const hinge = (x, cut) => V(side * x, wingY(x) - 0.01, leAt(x) - cut * chordAt(x));
    const mk = (range, cut, name) => {
      const [x0, x1] = side > 0 ? range : [range[1], range[0]];
      const cs = controlSurface(hinge(x0, cut), hinge(x1, cut), (1 - cut) * chordAt(x0), (1 - cut) * chordAt(x1), 0.05);
      nodes[name] = { parts: [part(cs.geo, XMAT.wing, cWhite)], translation: cs.translation, rotation: cs.rotation };
    };
    mk(FLAP, FCUT, side > 0 ? "flapL" : "flapR");
    mk(AIL, ACUT, side > 0 ? "ailL" : "ailR");
    // Wing strut, from the bottom of the cabin (its end just inside the skin, not in the cabin) to about 55% of the way out.
    {
      const a = V(side * 0.53, 0.74, 0.02), b = V(side * 2.95, wingY(2.95) - 0.08, 0.28), d = b.clone().sub(a), len = d.length(); d.normalize();
      const chord = V(0, 0, 1).addScaledVector(d, -d.z).normalize(), th = new THREE.Vector3().crossVectors(d, chord);
      const ring = (t, c, h) => Array.from({ length: 16 }, (_, i) => { const q = (i / 16) * Math.PI * 2, cx = Math.cos(q); return a.clone().addScaledVector(d, t * len).addScaledVector(chord, (cx > 0 ? cx * 0.4 : cx * 0.6 ) * c).addScaledVector(th, Math.sin(q) * h * (cx > 0 ? 1 : 1 + 0.55 * cx)); });
      add("body", part(smooth(loft([ring(0.006, 0.15, 0.036), ring(0.025, 0.14, 0.034), ring(0.045, 0.1, 0.021), ring(0.95, 0.1, 0.021), ring(0.968, 0.15, 0.032), ring(1.02, 0.17, 0.05)])), MAT.paint, cWhite));
    }
    // Fuel cap near the root, navigation and strobe lights at the tip.
    add("body", part(new THREE.CylinderGeometry(0.035, 0.035, 0.012, 12).applyMatrix4(T(side * 1.6, wingY(1.6) + 0.122, 0.25)), MAT.metal, cMetal));
    add("body", part(new THREE.SphereGeometry(0.035, 10, 8).applyMatrix4(T(side * (XT + 0.07), wingY(XT) + 0.02, leAt(XT) - 0.15)), side > 0 ? MAT.navRed : MAT.navGreen, C("#ffffff"), { noAO: true }));
    add("strobe", part(new THREE.SphereGeometry(0.03, 10, 8).applyMatrix4(T(side * (XT + 0.07), wingY(XT) + 0.02, leAt(XT) - 0.32)), MAT.white, C("#ffffff"), { noAO: true }));
  }
  // Stall-warning vent and pitot tube under the left wing.
  add("body", part(cylinderBetween(V(3.4, wingY(3.4) - 0.07, leAt(3.4) - 0.2), V(3.4, wingY(3.4) - 0.07, leAt(3.4) + 0.12), 0.012, 8), MAT.metal, cMetal));

  // ---- tailplane with elevators
  const HY = 1.24, EF = 0.42;
  for (const side of [1, -1]) {
    const rootLE = V(side * 0.1, HY, -4.35), tipLE = V(side * 1.73, HY + 0.02, -4.72);
    add("body", part(surface({ rootLE, tipLE, rootChord: 1.25, tipChord: 0.85, thickness: 0.1, camber: 0, stations: [{ t: 0, cut: 1 - EF }, { t: 1, cut: 1 - EF }] }), XMAT.tailp, cWhite));
    const a0 = rootLE.clone().add(V(0, 0, -(1 - EF) * 1.25)), b0 = tipLE.clone().add(V(0, 0, -(1 - EF) * 0.85));
    const [a, b, ca, cb] = side > 0 ? [a0, b0, EF * 1.25, EF * 0.85] : [b0, a0, EF * 0.85, EF * 1.25];
    const cs = controlSurface(a, b, ca, cb, 0.05);
    nodes[side > 0 ? "elevL" : "elevR"] = { parts: [part(cs.geo, XMAT.tailp, cWhite)], translation: cs.translation, rotation: cs.rotation };
  }

  // ---- fin, rudder and the dorsal fillet in front of it
  const fin = { rootLE: V(0, 1.4, -3.85), tipLE: V(0, 2.58, -5.0), rootChord: 1.4, tipChord: 0.8 };
  const RF = 0.4;
  add("body", part(surface({ rootLE: fin.rootLE, tipLE: fin.tipLE, rootChord: fin.rootChord, tipChord: fin.tipChord, thickness: 0.1, camber: 0, up: V(1, 0, 0), stations: [{ t: 0, cut: 1 - RF }, { t: 1, cut: 1 - RF }] }), XMAT.skin, cWhite));
  {
    const a = fin.rootLE.clone().add(V(0, -0.12, -(1 - RF) * fin.rootChord)), b = fin.tipLE.clone().add(V(0, 0, -(1 - RF) * fin.tipChord));
    const cs = controlSurface(a, b, RF * fin.rootChord, RF * fin.tipChord, 0.06);
    nodes.rudder = { parts: [part(cs.geo, XMAT.skin, cWhite)], translation: cs.translation, rotation: cs.rotation };
  }
  // Dorsal fillet: wide where it meets the tailcone and narrowing to a rounded ridge, rising from
  // behind the rear window into the fin's leading edge (and ending hidden inside the fin). Each
  // cross-section has concave sides that start just below the skin, so it blends in.
  {
    const finLE = (z) => fin.rootLE.y + ((fin.rootLE.z - z) / (fin.rootLE.z - fin.tipLE.z)) * (fin.tipLE.y - fin.rootLE.y);
    const skinTop = (z, x) => {
      const [hw, top, bot, e] = tail(z);
      const yc = (top + bot) / 2, hh = (top - bot) / 2;
      return yc + hh * Math.max(0, 1 - Math.abs(x / hw) ** e) ** (1 / e);
    };
    const Z0 = -2.1, Z1 = -4.2, ZE = -4.75; // starts, meets the fin's leading edge, ends
    const rings = [];
    for (let i = 0; i <= 18; i++) {
      const z = lerp(Z0, ZE, i / 18);
      const sRise = Math.min(1, (Z0 - z) / (Z0 - Z1));
      const top0 = tail(z)[1];
      let apex = top0 + 0.015 + Math.pow(sRise, 1.5) * (finLE(Z1) - tail(Z1)[1]);
      if (z < Z1) apex = finLE(z) - 0.06; // behind the meeting point: tucked inside the fin
      const hw = tail(z)[0];
      let wb = Math.min(0.72 * hw, 0.04 + 0.16 * Math.sqrt(sRise));
      if (z < Z1) wb = lerp(wb, 0.03, (Z1 - z) / (Z1 - ZE)); // narrow to the fin's thickness
      const ring = [];
      const side = 9;
      // Left base (+x) up to the ridge and down to the right base; then a point inside the cone.
      for (let k = 0; k <= side; k++) {
        const t = k / side;
        const xr = wb * Math.pow(1 - t, 2.2); // concave sides closing to the ridge
        const yb = skinTop(z, wb) - 0.03;
        ring.push(V(xr, lerp(yb, apex, t), z));
      }
      for (let k = side - 1; k >= 0; k--) ring.push(V(-ring[k].x, ring[k].y, z));
      ring.push(V(0, skinTop(z, 0) - 0.08, z));
      rings.push(ring);
    }
    add("body", part(smooth(loft(rings)), XMAT.skin, cWhite));
  }
  nodes.beacon = { parts: [part(new THREE.SphereGeometry(0.045, 10, 8), MAT.navRed, C("#ffffff"), { noAO: true })], translation: [0, 2.63, -5.25] };
  // Antennas: a whip on the roof and the navigation "V" on the fin.
  add("body", part(cylinderBetween(V(0, ROOF - 0.02, -0.2), V(0, ROOF + 0.9, -0.55), 0.006, 6), MAT.dark, cBlack));
  for (const side of [1, -1]) add("body", part(cylinderBetween(V(0, 2.0, -4.6), V(side * 0.35, 2.12, -4.35), 0.006, 6), MAT.metal, cMetal));

  // ---- landing gear: spring-steel main legs, nose oleo strut, wheels with speed fairings
  const tyre = (R, w) => {
    const prof = [];
    for (let i = 0; i <= 18; i++) { const q = -Math.PI * 0.62 + (i / 18) * Math.PI * 1.24, c = Math.cos(q); prof.push([R * 0.7 + (c > 0 ? c ** 0.8 : c) * R * 0.3, Math.sign(Math.sin(q)) * Math.abs(Math.sin(q)) ** 0.75 * (w / 2)]); }
    // three grooves round the tread
    for (const g of [-0.22, 0, 0.22]) { let k = 0; prof.forEach((p, i) => { if (Math.abs(p[1] - g * w) < Math.abs(prof[k][1] - g * w)) k = i; }); prof[k][0] -= R * 0.022; }
    return new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 36).applyMatrix4(RZ(-Math.PI / 2));
  };
  const wheelParts = (R, w) => {
    const parts = [part(tyre(R, w), MAT.rubber, cTyre)];
    for (const sx of [-1, 1]) {
      const hub = new THREE.LatheGeometry([[0.001, 0.36], [0.13, 0.36], [0.16, 0.3], [0.2, 0.2], [0.42, 0.17], [0.5, 0.3], [0.56, 0.36], [0.6, 0.33]].map(([r, y]) => new THREE.Vector2(r * R, y * w * 1.1)), 28).applyMatrix4(RZ((-Math.PI / 2) * sx));
      parts.push(part(hub, MAT.paint, C("#eceae4")));
      for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; parts.push(part(new THREE.CylinderGeometry(R * 0.045, R * 0.045, 0.012, 6).applyMatrix4(RZ(-Math.PI / 2)).applyMatrix4(T(sx * w * 0.215, Math.cos(a) * R * 0.31, Math.sin(a) * R * 0.31)), MAT.metal, C("#8f9499"))); }
    }
    parts.push(part(new THREE.CylinderGeometry(R * 0.5, R * 0.5, 0.012, 24).applyMatrix4(RZ(-Math.PI / 2)), MAT.metal, C("#9da2a7")));
    return parts;
  };
  /**
   * Speed fairing over the top of a wheel: a teardrop, rounded in front and tapering behind,
   * with the bottom open so you can see the tyre turn. A thin red pinstripe along each side.
   */
  const fairing = (cx, cy, cz, R, w) => {
    const g = new THREE.SphereGeometry(1, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.62);
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      let x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      if (z < 0) {
        const k = 1 + 0.5 * z; // tail narrows to half
        x *= k;
        y = y * k + (1 - k) * 0.25; // and its top line slopes down gently
        z *= 1.7;
      }
      pos.setXYZ(i, cx + x * w * 0.95, cy - R * 0.2 + y * R * 1.3, cz + R * 0.35 + z * R * 2.0);
    }
    g.computeVertexNormals();
    const stripe = cy + R * 0.42;
    return part(g, MAT.paint, (p) => (Math.abs(p.y - stripe) < 0.013 ? cRed : cWhite));
  };
  const MR = 0.215, MW = 0.15;
  for (const side of [1, -1]) {
    // Leg: a flat steel bar curving down and out to the axle.
    // (Its root stays under the cabin floor: it stuck up beside the back seats.)
    const pts = [V(side * 0.42, 0.65, -0.08), V(side * 0.7, 0.6, -0.06), V(side * 0.98, 0.42, -0.03), V(side * 1.17, MR + 0.04, 0)];
    const leg = new THREE.CatmullRomCurve3(pts);
    const rings = Array.from({ length: 13 }, (_, i) => {
      const t = i / 12, p = leg.getPoint(t), tg = leg.getTangent(t), up = V(-tg.y * Math.sign(tg.x), Math.abs(tg.x), 0).normalize(), w = lerp(0.1, 0.05, t) * 0.62, h = lerp(0.026, 0.019, t);
      return Array.from({ length: 12 }, (_, k) => { const q = (k / 12) * Math.PI * 2; return p.clone().addScaledVector(up, Math.sin(q) * h).add(V(0, 0, Math.cos(q) * w)); });
    });
    add("body", part(smooth(loft(rings)), MAT.paint, cWhite));
    // Brake line down the leg, brake caliper by the wheel.
    add("body", part(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => p.clone().add(V(0, 0.002, -0.036)))), 12, 0.005, 5), MAT.dark, cBlack));
    add("body", part(new THREE.BoxGeometry(0.03, 0.07, 0.05).applyMatrix4(T(side * 1.175, MR + 0.02, -0.085)), MAT.metal, C("#7c8186")));
    // A step on the leg, for climbing in.
    add("body", part(new RoundedBoxGeometry(0.13, 0.014, 0.1, 2, 0.006).applyMatrix4(T(side * 0.8, 0.562, 0.02)), MAT.dark, cMetal));
    const W = V(side * 1.27, MR, 0);
    nodes[side > 0 ? "wheelL" : "wheelR"] = { parts: wheelParts(MR, MW), translation: [W.x, W.y, W.z], moving: true };
    rig.wheelRadius[side > 0 ? "wheelL" : "wheelR"] = MR;
  }
  {
    const NR = 0.19, NW = 0.13;
    const P = V(0, 0.8, 1.5), W = V(0, NR, 1.65);
    const parts = [
      part(cylinderBetween(P, V(0, 0.5, 1.6), 0.042, 12), MAT.paint, cWhite),
      part(cylinderBetween(V(0, 0.52, 1.6), V(0, 0.36, 1.635), 0.03, 12), MAT.metal, C("#e8eaec")),
      part(cylinderBetween(V(0.085, 0.38, 1.64), V(0.085, NR, 1.65), 0.018, 8), MAT.paint, cWhite),
      part(cylinderBetween(V(-0.085, 0.38, 1.64), V(-0.085, NR, 1.65), 0.018, 8), MAT.paint, cWhite),
      part(new RoundedBoxGeometry(0.2, 0.035, 0.065, 3, 0.012).applyMatrix4(T(0, 0.39, 1.64)), MAT.paint, cWhite),
      part(cylinderBetween(V(0, 0.54, 1.59), V(0, 0.47, 1.52), 0.011, 8), MAT.metal, C("#b9bdc2")),
      part(cylinderBetween(V(0, 0.47, 1.52), V(0, 0.4, 1.62), 0.011, 8), MAT.metal, C("#b9bdc2")),
      part(cylinderBetween(V(-0.11, NR, 1.65), V(0.11, NR, 1.65), 0.012, 10), MAT.metal, C("#b9bdc2")),
    ];
    nodes.gearN = asNode(parts, P, V(1, 0, 0), V(0, 1, 0), { moving: true });
    const m = new THREE.Matrix4().compose(V(...nodes.gearN.translation), new THREE.Quaternion(...nodes.gearN.rotation), V(1, 1, 1)).invert();
    const local = W.clone().applyMatrix4(m);
    nodes.wheelN = { parts: wheelParts(NR, NW), translation: [local.x, local.y, local.z], parent: "gearN", moving: true };
    rig.wheelRadius.wheelN = NR;
  }

  // ---- spinner and propeller (1.9 m, two blades with painted tips)
  const PY = 1.165, PZ = 2.5;
  add("body", part(lathe([[0.17, 0], [0.165, 0.08], [0.13, 0.2], [0.06, 0.3], [0.001, 0.34]], 36, T(0, PY, 2.46)), XMAT.spinner, C("#ffffff")));
  {
    const parts = [];
    for (let i = 0; i < 2; i++) {
      const b = new THREE.BoxGeometry(0.15, 0.95, 0.03, 1, 10, 1);
      const p = b.attributes.position;
      for (let k = 0; k < p.count; k++) {
        const y = p.getY(k) + 0.475 + 0.08;
        const t = (y - 0.08) / 0.95;
        const chord = (0.55 + 0.5 * Math.sin(Math.min(1, t * 1.3) * Math.PI * 0.75)) * (t > 0.92 ? 1 - (t - 0.92) * 6 : 1);
        let x = p.getX(k) * chord;
        let z = p.getZ(k);
        const ang = (1 - t) * 0.65 + 0.15;
        [x, z] = [x * Math.cos(ang) - z * Math.sin(ang), x * Math.sin(ang) + z * Math.cos(ang)];
        p.setXYZ(k, x, y, z);
      }
      b.applyMatrix4(RZ(i * Math.PI));
      parts.push(part(b, MAT.dark, (q) => {
        const r = Math.hypot(q.x, q.y);
        return r > 0.97 ? cRed : r > 0.93 ? C("#f2f2ee") : r > 0.89 ? cRed : C("#3a3d42");
      }, { smooth: true }));
    }
    nodes.prop = { parts, translation: [0, PY, PZ] };
    // What the eye sees of a fast-turning propeller: a faint disc, with the tips a pale ring.
    const disc = new THREE.RingGeometry(0.17, 0.95, 40, 3);
    nodes.propDisc = { parts: [part(disc, XMAT.blur, (p) => (Math.hypot(p.x, p.y) > 0.86 ? C("#d88a8a") : C("#2a2c30")), { noAO: true, noOcclude: true })], translation: [0, PY, PZ + 0.01] };
  }

  // ---- inside: floor, walls, ceiling, instrument panel, yokes, seats
  const FL = 0.7, LOW = 0.14; // the floor's height; how much lower the seats are than in the game now
  const cCarpet = C("#3b3e43"), cWall = C("#b9b3a7"), cCeiling = C("#d9d5cc"), cPanel = C("#34373b"), cSeat = C("#6d6458"), cSeatDark = C("#4f4840");
  const box = (w, h, d, x, y, z, rx = 0) => new THREE.BoxGeometry(w, h, d).applyMatrix4(new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, 0, 0)), V(1, 1, 1)));
  /** A padded shape (seats): a box with soft rounded edges. */
  const pad = (w, h, d, x, y, z, rx = 0, r = 0.035) => new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2.2, h / 2.2, d / 2.2)).applyMatrix4(new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, 0, 0)), V(1, 1, 1)));
  add("body", part(box(1.04, 0.03, 2.1, 0, FL, 0.2), XMAT.carpet, C("#ffffff"), INSIDE));
  // Side walls (they stop at the doors, whose own trim panels carry on below).
  for (const side of [1, -1]) add("body", part(box(0.02, SILL - FL, DOOR.z0 + 0.85, side * 0.528, (SILL + FL) / 2, (DOOR.z0 - 0.85) / 2), XMAT.wall, C("#ffffff"), INSIDE));
  // ---- the doors: outer skin (the piece left out of the lower body), window, inner trim with
  // an armrest, handles. Hinged at their front edge; they swing out about 75 degrees.
  for (const side of [1, -1]) {
    const HZ = DOOR.z1, hinge = V(side * (cabinHW(HZ) + 0.004), 0, HZ);
    const dp = doorParts[side];
    const rows = zRange(DOOR.z1, DOOR.z0).map((z) => {
      const hw = cabinHW(z), r = [];
      for (let i = 0; i <= 4; i++) r.push(V(side * hw, lerp(DOOR.y0, SILL, i / 4), z)); // bottom to top: faces outward
      return side > 0 ? r : r.reverse();
    });
    dp.push(part(sheet(rows), XMAT.skin, skin));
    // Inside: trim panel, armrest, and the inside handle.
    dp.push(part(box(0.02, SILL - 0.765, DOOR.z1 - DOOR.z0 - 0.03, side * 0.528, (SILL + 0.765) / 2, (DOOR.z0 + DOOR.z1) / 2 - 0.015), XMAT.wall, C("#ffffff"), INSIDE));
    dp.push(part(pad(0.06, 0.06, 0.5, side * 0.49, 1.08, 0.45, 0, 0.02), XMAT.fabric, C("#6d6458"), INSIDE));
    dp.push(part(new THREE.BoxGeometry(0.03, 0.02, 0.1).applyMatrix4(T(side * 0.505, 1.18, 0.86)), MAT.metal, cMetal, INSIDE));
    // Outside handle, and the stripes carried across the door (drawn on the body elsewhere).
    dp.push(part(new THREE.BoxGeometry(0.02, 0.025, 0.12).applyMatrix4(T(side * 0.572, 1.18, 0.2)), MAT.metal, cMetal));
    for (const pt of [...dp, ...doorWindow[side]]) pt.geo.applyMatrix4(T(-hinge.x, -hinge.y, -hinge.z));
    nodes[side > 0 ? "door" : "doorR"] = { parts: dp, translation: [hinge.x, hinge.y, hinge.z], moving: true };
    nodes[side > 0 ? "doorGlass" : "doorRGlass"] = { parts: doorWindow[side], parent: side > 0 ? "door" : "doorR", moving: true };
  }
  // Headliner: low enough to stay under the wing, whose underside dips a few centimetres below
  // the roof line (it used to show through from the back seat).
  add("body", part(box(1.06, 0.02, 1.74, 0, 1.815, 0.03), XMAT.headliner, C("#ffffff"), INSIDE));
  // Baggage area behind the rear seat: the tailcone lined inside (open where the rear window
  // is, so you see out of it), closed by a wall at the back of the compartment.
  {
    const IN = 0.025, ZA = -0.8, ZB = -1.95, n = 48, rows = [];
    for (let z = ZA; z > ZB - 1e-6; z -= 0.1) rows.push(z);
    if (rows.at(-1) > ZB + 0.01) rows.push(ZB); // (right up to the back wall)
    const ringAt = (z) => tailRing(z, IN, n);
    const pos = [], idx = [];
    for (const z of rows) for (const p of ringAt(z)) pos.push(p.x, p.y, p.z);
    for (let i = 0; i < rows.length - 1; i++) {
      const zc = (rows[i] + rows[i + 1]) / 2;
      for (let j = 0; j < n; j++) {
        const ac = ((j + 0.5) / n) * Math.PI * 2;
        if (inRearWindow(zc, ac)) continue; // the rear window
        const a = i * n + j, b = i * n + ((j + 1) % n), c = (i + 1) * n + j, d = (i + 1) * n + ((j + 1) % n);
        idx.push(a, b, c, b, d, c);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    const cBaggage = C("#4f4d49"); // dark carpet-grey, so the rear window looks dark from outside as on the real one
    add("body", part(g, XMAT.fabric, cBaggage, INSIDE));
    const back = ringAt(ZB).map((p) => new THREE.Vector2(p.x, p.y));
    add("body", part(new THREE.ShapeGeometry(new THREE.Shape(back)).applyMatrix4(T(0, 0, ZB)), XMAT.fabric, cBaggage, INSIDE));
  }
  for (const side of [1, -1]) add("body", part(box(0.03, 0.075, 1.26, side * 0.525, 0.735, 0.67), XMAT.carpet, C("#ffffff"), INSIDE)); // the doors' sills
  // Under the panel: the firewall ahead of your feet, side trim up to it, and the pedestal the
  // engine controls and trim wheel sit on.
  add("body", part(box(1.05, 0.74, 0.02, 0, 1.06, 1.385), MAT.dark, C("#2b2d30"), INSIDE));
  add("body", part(box(1.04, 0.03, 0.17, 0, FL, 1.31), XMAT.carpet, C("#ffffff"), INSIDE));
  for (const s of [-1, 1]) add("body", part(box(0.02, SILL - FL, 0.13, s * 0.522, (SILL + FL) / 2, 1.335), XMAT.wall, C("#ffffff"), INSIDE));
  add("body", part(new RoundedBoxGeometry(0.085, 0.33, 0.2, 3, 0.012).applyMatrix4(T(0.015, 0.865, 1.13)), MAT.dark, C("#3a3d41"), INSIDE));
  // Panel: a vertical slab facing the seats, with a glareshield over it.
  const PZP = 1.24;
  add("body", part(box(1.04, 0.42, 0.05, 0, 1.2, PZP + 0.025), XMAT.panel, C("#ffffff"), INSIDE));
  add("body", part(new RoundedBoxGeometry(1.06, 0.045, 0.21, 4, 0.02).applyMatrix4(T(0, 1.43, PZP - 0.02)), MAT.dark, cBlack, INSIDE));
  // Round dials: the classic "six-pack" in front of the pilot (left seat, +X).
  const dial = (x, y, r = 0.04) => {
    add("body", part(new THREE.TorusGeometry(r * 1.07, r * 0.1, 8, 32).applyMatrix4(T(x, y, PZP - 0.003)), MAT.dark, C("#1a1b1d"), { noAO: true }));
    for (const q of [45, 135, 225, 315]) add("body", part(new THREE.CylinderGeometry(0.0035, 0.0035, 0.004, 8).applyMatrix4(RX(Math.PI / 2)).applyMatrix4(T(x + Math.cos((q * Math.PI) / 180) * r * 1.32, y + Math.sin((q * Math.PI) / 180) * r * 1.32, PZP - 0.002)), MAT.metal, C("#4a4d51"), { noAO: true }));
  };
  const needle = (name, x, y, len, color = "#f4f4f0") => {
    nodes[name] = { parts: [part(new THREE.BoxGeometry(0.004, len, 0.002).applyMatrix4(T(0, len * 0.4, 0)), MAT.white, C(color), { noAO: true })], translation: [x, y, PZP - 0.016] };
  };
  const SIX = { x: 0.3, top: 1.3, bot: 1.19, dx: 0.095 };
  for (const dy of [SIX.top, SIX.bot]) for (const dx of [SIX.dx, 0, -SIX.dx]) dial(SIX.x + dx, dy);
  needle("needleIas", SIX.x + SIX.dx, SIX.top, 0.034);
  needle("needleAlt", SIX.x - SIX.dx, SIX.top, 0.03);
  // Attitude indicator: a sky-over-ground ball that turns with the bank, behind a fixed
  // orange playne symbol.
  {
    const r = 0.037;
    const sky = new THREE.CircleGeometry(r, 20, 0, Math.PI).applyMatrix4(new THREE.Matrix4().makeRotationY(Math.PI));
    const ground = new THREE.CircleGeometry(r, 20, Math.PI, Math.PI).applyMatrix4(new THREE.Matrix4().makeRotationY(Math.PI));
    nodes.attBall = {
      parts: [
        part(sky, MAT.paint, C("#3f86d6"), { noAO: true }),
        part(ground, MAT.paint, C("#8a5a32"), { noAO: true }),
        part(new THREE.BoxGeometry(r * 2, 0.003, 0.002), MAT.white, C("#ffffff"), { noAO: true }),
      ],
      translation: [SIX.x, SIX.top, PZP - 0.014],
    };
    add("body", part(new THREE.BoxGeometry(0.045, 0.005, 0.003).applyMatrix4(T(SIX.x, SIX.top - 0.004, PZP - 0.02)), MAT.paint, C("#f29a1d"), { noAO: true }));
    add("body", part(new THREE.BoxGeometry(0.006, 0.006, 0.003).applyMatrix4(T(SIX.x, SIX.top, PZP - 0.02)), MAT.paint, C("#f29a1d"), { noAO: true }));
  }
  // The other needles are fixed (heading card, turn coordinator, climb).
  for (const [dx, dy] of [[SIX.dx, SIX.bot], [0, SIX.bot], [-SIX.dx, SIX.bot]]) {
    add("body", part(new THREE.BoxGeometry(0.004, 0.03, 0.002).applyMatrix4(RZ(dx > 0 ? 0.4 : dx < 0 ? -1.5 : 0)).applyMatrix4(T(SIX.x + dx, dy + 0.008, PZP - 0.016)), MAT.white, C("#ffffff"), { noAO: true }));
  }
  // Radio stack in the middle, engine gauges and a glovebox on the right.
  for (let i = 0; i < 4; i++) for (const kx of [0.105, 0.118, -0.03]) add("body", part(new THREE.CylinderGeometry(0.0065, 0.0075, 0.014, 14).applyMatrix4(RX(Math.PI / 2)).applyMatrix4(T(kx, 1.36 - i * 0.055 + (kx < 0 ? 0 : 0), PZP - 0.007)), MAT.dark, C("#2a2b2e")));
  for (const [x, y] of [[-0.14, 1.32], [-0.22, 1.32], [-0.14, 1.23], [-0.22, 1.23]]) dial(x, y, 0.028);
  // Throttle (black) and mixture (red) knobs under the radios; the trim wheel low down.
  add("body", part(cylinderBetween(V(0.05, 1.07, PZP), V(0.05, 1.07, PZP - 0.07), 0.006, 6), MAT.metal, cMetal));
  add("body", part(new THREE.CylinderGeometry(0.018, 0.018, 0.02, 12).applyMatrix4(RX(Math.PI / 2)).applyMatrix4(T(0.05, 1.07, PZP - 0.08)), MAT.dark, cBlack));
  add("body", part(cylinderBetween(V(-0.02, 1.07, PZP), V(-0.02, 1.07, PZP - 0.05), 0.005, 6), MAT.metal, cMetal));
  add("body", part(new THREE.CylinderGeometry(0.015, 0.015, 0.018, 12).applyMatrix4(RX(Math.PI / 2)).applyMatrix4(T(-0.02, 1.07, PZP - 0.06)), MAT.paint, C("#c21f26")));
  add("body", part(new THREE.CylinderGeometry(0.055, 0.055, 0.018, 28).applyMatrix4(RZ(Math.PI / 2)).applyMatrix4(T(0.015, 0.90, 1.04)), MAT.dark, cBlack, INSIDE));
  // Two control wheels ("yokes") on shafts through the panel, and rudder pedals.
  const YZ = 0.765, UP = 0.07; // within reach of a grown person's arms, and clear of the knees getting in
  for (const x of [0.3, -0.3]) {
    add("body", part(cylinderBetween(V(x, 1.13, PZP), V(x, 1.13 + UP, YZ + 0.02), 0.016, 10), MAT.metal, cMetal, INSIDE));
    add("body", part(new RoundedBoxGeometry(0.085, 0.06, 0.04, 3, 0.014).applyMatrix4(T(x, 1.13 + UP, YZ + 0.005)), MAT.dark, cBlack, INSIDE));
    add("body", part(new THREE.CylinderGeometry(0.03, 0.036, 0.02, 20).applyMatrix4(RX(Math.PI / 2)).applyMatrix4(T(x, 1.13, PZP - 0.01)), MAT.dark, cBlack, INSIDE));
    add("body", part(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[-0.142, 1.255], [-0.146, 1.215], [-0.136, 1.155], [-0.105, 1.122], [-0.05, 1.122], [0, 1.128], [0.05, 1.122], [0.105, 1.122], [0.136, 1.155], [0.146, 1.215], [0.142, 1.255]].map(([dx, y]) => V(x + dx, y + UP, YZ))), 40, 0.0155, 10), MAT.dark, cBlack, INSIDE));
    for (const s of [-1, 1]) add("body", part(new THREE.SphereGeometry(0.0158, 10, 8).applyMatrix4(T(x + s * 0.142, 1.255 + UP, YZ)), MAT.dark, cBlack, INSIDE));
    add("body", part(new THREE.CylinderGeometry(0.006, 0.006, 0.01, 10).applyMatrix4(T(x + 0.142, 1.274 + UP, YZ)), MAT.paint, C("#c21f26"), INSIDE));
    for (const s of [-1, 1]) add("body", part(box(0.08, 0.13, 0.02, x + s * 0.09, 0.84, 1.17, -0.5), MAT.metal, C("#5c6066"), INSIDE)), add("body", part(cylinderBetween(V(x + s * 0.09, 0.84, 1.18), V(x + s * 0.09, 0.66, 1.24), 0.011, 8), MAT.metal, cMetal, INSIDE));
  }
  // Seats: two in front, a bench behind. Backs recline (a negative turn about x tips the top
  // toward the tail).
  // Front seats are drawn from their side profile: the back reclines 17 degrees from the
  // rear of the cushion, bulges a little at the small of the back, and rises into a narrower
  // headrest that is part of the same upholstery. The profile is extruded across the seat's
  // width with rounded edges.
  const SEAT = { hz: 0.29, hy: 1.05 - LOW, rec: 0.3 };
  const seatDir = [-Math.sin(SEAT.rec), Math.cos(SEAT.rec)], seatFwd = [Math.cos(SEAT.rec), Math.sin(SEAT.rec)];
  /** A point on the seat back: u up along the back from the hinge, v forward from its front face. */
  const seatPt = (u, v) => [SEAT.hz + seatDir[0] * u + seatFwd[0] * v, SEAT.hy + seatDir[1] * u + seatFwd[1] * v];
  const profileSlab = (x, width, front, rear, bev = 0.018) => {
    // front, rear: [u, v] lists, bottom to top (the outline is front up, then rear down).
    const shape = new THREE.Shape();
    const outline = [...front, ...[...rear].reverse()].map(([u, v]) => seatPt(u, v));
    shape.moveTo(-outline[0][0], outline[0][1]);
    for (const [z, y] of outline.slice(1)) shape.lineTo(-z, y);
    shape.closePath();
    const depth = width - 2 * bev;
    const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: bev, bevelSize: bev, bevelSegments: 3, curveSegments: 4 });
    // Shape x = -z, y = y, extruded along its z: turn so the extrusion runs across the cabin.
    return g.applyMatrix4(RY(Math.PI / 2)).applyMatrix4(T(x - depth / 2, 0, 0));
  };
  for (const x of [0.27, -0.27]) {
    // Cushion, its front edge a little higher than the back (thighs supported).
    add("body", part(pad(0.44, 0.12, 0.48, x, 0.99 - LOW, 0.52, -0.07), XMAT.seat, C("#ffffff"), INSIDE));
    const b = 0.018; // the rounded edge adds this all round, so the outline is drawn inside it
    add("body", part(profileSlab(x, 0.44,
      [[-0.04, -b], [0.12, 0.02 - b], [0.25, 0.03 - b], [0.4, 0.018 - b], [0.55, 0.004 - b], [0.63, -b]],
      [[-0.04, -0.11 + b], [0.3, -0.1 + b], [0.63, -0.085 + b]]), XMAT.seat, C("#ffffff"), INSIDE));
    add("body", part(profileSlab(x, 0.28,
      [[0.6, -0.002 - b], [0.7, 0.006 - b], [0.82, -b]],
      [[0.6, -0.075 + b], [0.82, -0.07 + b]], 0.03), XMAT.seat, C("#ffffff"), INSIDE));
    for (const s of [-1, 1]) {
      const edge = [[0.05, 0.0], [0.13, 0.03], [0.25, 0.042], [0.4, 0.03], [0.53, 0.012], [0.6, 0.0]].map(([u, v]) => { const [z, y] = seatPt(u, v); return V(x + s * 0.185, y, z); });
      add("body", part(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(edge), 20, 0.024, 10), XMAT.seat, C("#ffffff"), INSIDE));
      add("body", part(new THREE.CapsuleGeometry(0.026, 0.33, 6, 12).applyMatrix4(RX(Math.PI / 2 - 0.07)).applyMatrix4(T(x + s * 0.19, 1.043 - LOW, 0.53)), XMAT.seat, C("#ffffff"), INSIDE));
    }
    // Lap belts, lying across the cushion to a chrome buckle.
    for (const s of [-1, 1]) add("body", part(new RoundedBoxGeometry(0.17, 0.006, 0.045, 2, 0.003).applyMatrix4(new THREE.Matrix4().compose(V(x + s * 0.105, 1.062 - LOW, 0.40), new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.07, 0, -s * 0.10)), V(1, 1, 1))), MAT.dark, C("#26282c"), INSIDE));
    add("body", part(new RoundedBoxGeometry(0.06, 0.014, 0.05, 2, 0.005).applyMatrix4(T(x, 1.066 - LOW, 0.40)), MAT.metal, C("#c9cdd1"), INSIDE));
    // A darker seam where the headrest meets the back.
    add("body", part(profileSlab(x, 0.3, [[0.6, -0.012], [0.612, -0.012]], [[0.6, -0.068], [0.612, -0.068]], 0.004), XMAT.fabric, cSeatDark, INSIDE));
    // Seat frame and rails under the cushion.
    add("body", part(box(0.38, 0.1, 0.4, x, 0.89 - LOW, 0.52), MAT.dark, C("#2b2d30"), INSIDE));
    for (const s of [-1, 1]) add("body", part(box(0.03, 0.02, 0.7, x + s * 0.15, 0.855 - LOW, 0.55), MAT.metal, cMetal, INSIDE));
  }
  // The rear bench: one cushion, a back split in two (each side folds on the real one).
  add("body", part(pad(0.98, 0.11, 0.44, 0, 0.95 - LOW, -0.42), XMAT.seat, C("#ffffff"), INSIDE));
  add("body", part(box(0.92, 0.08, 0.34, 0, FL + 0.035, -0.44), MAT.dark, C("#2b2d30"), INSIDE)); // (what it stands on)
  for (const x of [0.245, -0.245]) add("body", part(pad(0.47, 0.62, 0.1, x, 1.24 - LOW + 0.03, -0.66, -0.18), XMAT.seat, C("#ffffff"), INSIDE));

  // ---- the pilot, in the left seat with a headset, hands on the control wheel
  {
    const pp = [];
    const cShirt = C("#3d6ea8"), cTrousers = C("#6d6550"), cSkin = C("#d9a77f"), cHair = C("#4a3626"), cHeadset = C("#24262a");
    const limb = (a, b, r, c) => pp.push(part(cylinderBetween(a, b, r, 10), XMAT.fabric, c, INSIDE));
    const ball = (p, r, c, mat = XMAT.fabric) => pp.push(part(new THREE.SphereGeometry(r, 14, 10).applyMatrix4(T(p.x, p.y, p.z)), mat, c, INSIDE));
    const x = 0.27;
    pp.push(part(new THREE.SphereGeometry(1, 16, 12).applyMatrix4(new THREE.Matrix4().compose(V(x, 1.3, 0.35), new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.3, 0, 0)), V(0.18, 0.26, 0.12))), XMAT.fabric, cShirt, INSIDE));
    // Sitting back in the seat: the torso along the seat back, the head just clear of the headrest.
    const head = V(x, 1.66, 0.235);
    limb(V(x, 1.48, 0.3), head.clone().add(V(0, -0.06, 0.01)), 0.045, cSkin);
    ball(head, 0.1, cSkin);
    pp.push(part(new THREE.SphereGeometry(0.104, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.45).applyMatrix4(new THREE.Matrix4().compose(head.clone().add(V(0, 0.005, -0.012)), new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.35, 0, 0)), V(1, 1, 1))), XMAT.fabric, cHair, INSIDE));
    for (const s of [-1, 1]) ball(head.clone().add(V(s * 0.1, -0.01, 0)), 0.04, cHeadset, MAT.dark);
    pp.push(part(new THREE.TorusGeometry(0.105, 0.012, 6, 16, Math.PI).applyMatrix4(new THREE.Matrix4().makeRotationY(Math.PI / 2)).applyMatrix4(new THREE.Matrix4().makeRotationX(0)).applyMatrix4(T(head.x, head.y + 0.005, head.z)), MAT.dark, cHeadset, INSIDE));
    pp.push(part(cylinderBetween(head.clone().add(V(0.1, -0.03, 0.02)), head.clone().add(V(0.03, -0.07, 0.1)), 0.006, 6), MAT.dark, cHeadset, INSIDE));
    for (const s of [-1, 1]) {
      const sh = V(x + s * 0.17, 1.46, 0.31), el = V(x + s * 0.2, 1.24, 0.6), hand = V(x + s * 0.135, 1.2, 0.97);
      limb(sh, el, 0.042, cShirt);
      limb(el, hand, 0.036, cSkin);
      ball(hand, 0.035, cSkin);
      const hip = V(x + s * 0.09, 1.11, 0.41), knee = V(x + s * 0.11, 1.15, 0.8), foot = V(x + s * 0.1, 0.9, 1.08);
      limb(hip, knee, 0.065, cTrousers);
      ball(knee, 0.063, cTrousers);
      limb(knee, foot, 0.05, cTrousers);
      pp.push(part(new THREE.BoxGeometry(0.09, 0.07, 0.2).applyMatrix4(T(foot.x, foot.y - 0.02, foot.z + 0.04)), MAT.dark, C("#3a2d24"), INSIDE));
    }
    nodes.pilot = { parts: pp };
  }

  // Where the pilot's eyes are, and a passenger's in the left rear seat (looking out the window).
  // Where a seated person's eyes are: the pilot sits back against the seat (head just clear of
  // the headrest), about 0.22 m above the glareshield; the passenger on the left of the rear bench. A wide view (degrees, across
  // the longer side of the screen) takes in the panel, both windshield posts and the roof edge,
  // as a person sitting there sees them.
  rig.eye = [0.27, 1.67, 0.31];
  rig.windowEye = [0.2, 1.55, -0.45];
  rig.fov = 85;
  // For your own avatar: the pilot's seat (where the figure above sits), the other seats, and
  // the pilot's door: stand beside it to open it, then step up onto the step on the main gear
  // leg and slide into the seat. Playne frame: x left, y up, z forward (metres).
  // headroom: the highest the top of a head can be (under the headliner).
  rig.seat = { hip: [0.27, 1.0, 0.37], rec: 0.3, headroom: 1.79, hands: [[0.42, 1.285, 0.765], [0.12, 1.285, 0.765]], feet: [[0.36, 0.81, 1.02], [0.18, 0.81, 1.02]] };
  rig.cabin = {
    door: {
      kind: "car",
      parts: [{ node: "door", axis: "y", deg: -75 }],
      outside: [1.3, 0.6],
      // Getting in: where your feet go, from standing outside to sitting (the last point is the
      // seat itself), with how far you've sat down at each.
      // (Low and sideways, turning out as you go, so your head clears the roof and the wing:
      // checked with scripts/pilot/pose.mjs climb.)
      // (Test3's movement: near foot, sill, floor, the step on the gear leg, the front post and the rear edge of the doorway.)
      entry: { foot: [0.86, 0, 0.46], sill: 0.54, floor: 0.71, step: [0.8, 0.57, 0.02], post: [0.53, 1.42, 0.93], rear: [0.55, 1.45, 0.06] },
      path: [[1.3, 0, 0.6, 0], [1.05, 0.05, 0.55, 0.35], [0.8, 0.14, 0.45, 0.9]],
    },
    seats: [
      { kind: "pilot", hip: [0.27, 1.0, 0.37], facing: 0, rec: 0.3, headroom: 1.79, floor: 0.3 },
      { kind: "copilot", hip: [-0.27, 1.0, 0.37], facing: 0, rec: 0.3, headroom: 1.79, floor: 0.3, feet: [[-0.18, 0.81, 1.02], [-0.36, 0.81, 1.02]] },
      { kind: "pax", hip: [0.245, 0.95, -0.45], facing: 0, rec: 0.18, headroom: 1.79, floor: 0.25 },
      { kind: "pax", hip: [-0.245, 0.95, -0.45], facing: 0, rec: 0.18, headroom: 1.79, floor: 0.25 },
    ],
  };
  // Passengers use the right door, as on the real one (the front seat backs are too close together
  // to climb between): the same numbers, on the other side.
  rig.guestDoor = { kind: "car", right: true, parts: [{ node: "doorR", axis: "y", deg: 75 }], outside: [-1.3, 0.6], entry: rig.cabin.door.entry, path: rig.cabin.door.path.map(([x, y, z, s]) => [-x, y, z, s]) };
  clearances(nodes, (n) => new THREE.Matrix4().compose(V(...(n.translation ?? [0, 0, 0])), new THREE.Quaternion(...(n.rotation ?? [0, 0, 0, 1])), V(1, 1, 1)), ac.id, null);
  return { nodes, extraMaterials, rig };
}
