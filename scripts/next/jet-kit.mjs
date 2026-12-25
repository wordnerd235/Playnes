// Test3's builder for the business jets (and the PC-12): scripts/jet-kit.mjs, rebuilt so every
// surface is laid on a painted picture. The measurements (scripts/spec-<id>.mjs) and the node
// names are the same; see that file for the conventions. atlas.mjs says where things go on the
// pictures, liveries.mjs how each playne is painted, paint_jet.py paints them.
//
//   NEXT=1 OUT_DIR=/tmp/j node scripts/build-models.mjs latitude
//   python3 scripts/next/paint_jet.py /tmp/j/latitude.glb public-next/models/latitude.glb

import { clearances } from "./clearances.mjs";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { IN, IN_SPOTS, OUT, OUT_SPOTS, inPlace, layOn, onSpot, repeat, spot } from "./atlas.mjs";
import { LIVERIES } from "./liveries.mjs";

/**
 * Speedbrake panels on top of a wing, just ahead of the flap: `panels` segments on one hinge
 * line along their front edge, as one node (hinge about local X; positive = trailing edge up).
 */
export function wingSpoilers(kit, o) {
  const { V, part, asNode, sheet } = kit;
  const half = (u) => 5 * o.thickness * (0.2969 * Math.sqrt(u) - 0.126 * u - 0.3516 * u * u + 0.2843 * u ** 3 - 0.1036 * u ** 4);
  const top = (x, c) => {
    const ch = o.chordAt(x);
    return V(o.side * x, o.wingY(x) + (0.02 * 4 * c * (1 - c) + half(c)) * ch + 0.006, o.leAt(x) - c * ch);
  };
  const parts = [];
  for (let k = 0; k < o.panels; k++) {
    const xa = o.x0 + ((o.x1 - o.x0) * k) / o.panels + 0.015, xb = o.x0 + ((o.x1 - o.x0) * (k + 1)) / o.panels - 0.015;
    const rowsT = [], rowsB = [];
    for (let i = 0; i <= 4; i++) {
      const x = xa + ((xb - xa) * i) / 4, rt = [], rb = [];
      for (let j = 0; j <= 3; j++) {
        const p = top(x, o.c0 + ((o.c1 - o.c0) * j) / 3);
        rt.push(p);
        rb.push(p.clone().add(V(0, -0.012, 0)));
      }
      rowsT.push(rt);
      rowsB.push(rb);
    }
    parts.push(part(sheet(rowsT), o.mat, o.colour, o.opts), part(sheet(rowsB), o.mat, o.colour.clone().multiplyScalar(0.75))); // the underside shows grey when raised
  }
  const A = top(o.x0, o.c0), B = top(o.x1, o.c0);
  const xAxis = B.clone().sub(A).normalize();
  if (xAxis.x < 0) xAxis.negate();
  return asNode(parts, A, xAxis, V(0, 1, 0), { moving: true });
}

const SLIM = { hondajet: 0.4, phenom100: 0.4, phenom300: 0.4, pc12: 0.4 };

/**
 * The PC-12 as Pilatus's own side-on photos show it (main and nose wheels, windows, doors and wing
 * measured against its 14.4 m): the passengers' door with the steps at the front left, right behind
 * the cockpit's side window and ahead of the wing, and the big cargo door at the back. The shared
 * spec has the body 75 cm too far back on its wheels and the wing 40 cm too far forward.
 */
const PC12_DZ = 0.75;
function pc12Front(S) {
  const d = PC12_DZ, z0 = (list) => list.map(([z, ...r]) => [z + d, ...r]), by = (o, ...keys) => ({ ...o, ...Object.fromEntries(keys.map((k) => [k, o[k] + d])) }), all = (v) => v.map((z) => z + d);
  return {
    ...S,
    fus: z0(S.fus),
    windows: { ...S.windows, left: all([-0.07, -0.67, -1.44, -2.6]), right: all([-0.07, -0.67, -1.44, -2.02, -2.6]) },
    cockpitWindows: S.cockpitWindows.map((w) => ({ ...w, z0: 1.12 + d, z1: 1.5 + d })),
    windshield: { ...by(S.windshield, "z1"), lower: z0(S.windshield.lower) },
    lining: by(S.lining, "z0", "z1"),
    cockpit: { ...S.cockpit, bulkheadZ: 0.65 + d, panelZ: 1.95 + d },
    cabin: { ...S.cabin, lavZ: S.cabin.lavZ + d, rows: [{ z: -0.3 + d, facing: "aft" }, { z: -1.45 + d }, { z: -2.42 + d }], tables: [-0.88 + d], galleyZ: 0.35 + d, windowSeat: -1.44 + d },
    door: { ...S.door, z0: 0.22 + d, z1: 0.84 + d },
    exits: [{ side: 1, z0: -3.35 + d, z1: -2.0 + d, y0: 1.32, y1: 2.68 }],
    wing: { ...S.wing, le0: S.wing.le0 - 0.4 },
    fairing: { ...S.fairing, keys: z0(S.fairing.keys) },
    fin: { ...S.fin, rootLE: [S.fin.rootLE[0], S.fin.rootLE[1] + d], tipLE: [S.fin.tipLE[0], S.fin.tipLE[1] + d] },
    dorsal: by(S.dorsal, "z0", "z1", "ze"),
    strakes: by(S.strakes, "z0", "z1"),
    tailplane: by(S.tailplane, "rootLE", "tipLE"),
    prop: by(S.prop, "z", "exhaustZ"),
    registration: by(S.registration, "z"),
    stripe: by(S.stripe, "riseFrom", "z0", "z1"),
    antennas: z0(S.antennas),
    pitot: [S.pitot[0] + d, S.pitot[1]],
  };
}

export function buildJet(ac, kit, S) {
  // Room to come in behind the pilot: the door 22 cm and the four cabin seats 30 cm further back.
  if (ac.id === "hondajet") S = { ...S, door: { ...S.door, z0: S.door.z0 - 0.22, z1: S.door.z1 - 0.22 }, cabin: { ...S.cabin, rows: S.cabin.rows.map((q) => ({ ...q, z: q.z - 0.3 })), tables: S.cabin.tables.map((z) => z - 0.3), windowSeat: S.cabin.windowSeat - 0.3 } };
  if (ac.id === "pc12") S = pc12Front(S);
  // The Gulfstreams' cockpit 40 cm further forward: the panel up under the windshield and the pilots beside their
  // side windows, where they really sit. (They were beside the entrance door, and the stairs were squeezed into its rear half.)
  if (ac.id === "g650er" || ac.id === "g700") S = { ...S, lining: { ...S.lining, z0: S.lining.z0 + 0.4 }, cockpit: { ...S.cockpit, bulkheadZ: S.cockpit.bulkheadZ + 0.4, panelZ: S.cockpit.panelZ + 0.4 } };
  // The Falcon's tailplane measured on Dassault's own top view of the 8X (25 Dec 2026): swept 43 degrees, not 53,
  // tips drooping (its anhedral is what makes a Falcon's tail a Falcon's), tips as far back as the published length says.
  if (ac.id === "falcon8x") S = { ...S, tailplane: { ...S.tailplane, y: 4.75, rootLE: -6.2, root: 3.0, tipX: 4.5, tipLE: -10.1, tip: 1.45, tipDy: -0.7 } };
  // The small cabins' seats are slim, as the real ones are: room to walk between them.
  if (SLIM[ac.id]) S = { ...S, cabin: { ...S.cabin, seatWidth: SLIM[ac.id] } };
  const { THREE, V, C, T, RY, RZ, lerp, MAT, MATERIALS, loft, smooth, surface, controlSurface, lathe, cylinderBetween, registration, REGISTRATION, part, curve, asNode, mergeVertices } = kit;
  const DEG = Math.PI / 180;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  const X0 = MATERIALS.length;
  const XMAT = { glass: X0, fabric: X0 + 1, display: X0 + 2, skin: X0 + 3, leather: X0 + 4, wood: X0 + 5, blur: X0 + 6, outside: X0 + 7, inside: X0 + 8 };
  const extraMaterials = [
    { name: "cabinGlass", pbrMetallicRoughness: { baseColorFactor: [0.3, 0.38, 0.46, 0.4], metallicFactor: 0.85, roughnessFactor: 0.04 }, alphaMode: "BLEND", doubleSided: true },
    { name: "fabric", pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], metallicFactor: 0, roughnessFactor: 0.85 }, doubleSided: true },
    // Screens glow in their own colours whatever the light (unlit): a grey glow added on top washed
    // every colour out to blank-looking grey.
    { name: "display", pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], metallicFactor: 0, roughnessFactor: 1 }, extensions: { KHR_materials_unlit: {} }, doubleSided: true },
    // The skin is two-sided: from the cockpit you see the inside of the frame around the windshield.
    { name: "skin", pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], metallicFactor: 0.2, roughnessFactor: 0.3 }, doubleSided: true },
    { name: "leather", pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], metallicFactor: 0, roughnessFactor: 0.55 }, doubleSided: true },
    { name: "wood", pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], metallicFactor: 0.05, roughnessFactor: 0.22 }, doubleSided: true },
    { name: "propBlur", pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 0.16], metallicFactor: 0, roughnessFactor: 0.6 }, alphaMode: "BLEND", doubleSided: true },
    { name: "playne", pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1] }, doubleSided: true },
    { name: "cabin", pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1] }, doubleSided: true },
  ];
  const LV = LIVERIES[ac.id], paintOf = (c) => ac.livery[c] ?? c;

  const nodes = {};
  // KIT_STATS=<id>: print how many vertices each section of that model uses, then stop.
  let SECTION = "skin";
  const STATS = {};
  const add = (node, pt) => {
    STATS[SECTION] = (STATS[SECTION] ?? 0) + pt.geo.attributes.position.count;
    if (process.env.KIT_STATS === ac.id && pt.geo.attributes.position.count > 3000) console.log("  big part", SECTION, node, pt.geo.attributes.position.count, new Error().stack.split("\n")[2].trim());
    pt.section ??= SECTION;
    (nodes[node] ??= { parts: [] }).parts.push(pt);
  };
  const rig = { retractDeg: {}, wheelRadius: {} };
  const INSIDE = { aoStrength: 0.62 };

  // ---- colours
  const cWhite = C("#ffffff"), cStripe = C(S.stripe?.colour ?? ac.livery.stripe), cAccent = C(S.stripe?.accent ?? ac.livery.accent);
  const cWing = C(S.wingColour ?? "#eceef0"), cMetal = C("#a3a8ae"), cBlack = C("#151719"), cTyre = C("#1c1d1f"), cSeam = C("#8d939a");
  const PAL = { leather: "#cdbb9c", trim: "#9c8566", crew: "#4a4d52", wood: "#74503a", carpet: "#6b635a", wall: "#ddd4c3", dado: "#7d6b59", ...(LV.cabin ?? {}) };
  const cBelly = C(paintOf(LV.belly?.colour ?? "body"));
  const cHead = C("#efeae0"), cSide = C(PAL.wall), cDado = C(PAL.dado), cCarpet = C(PAL.carpet), cCock = C("#43474c"), cOne = C("#ffffff");
  const cLeather = C(PAL.leather), cLeatherDk = C(PAL.trim), cPilotSeat = C(PAL.crew), cWood = C(PAL.wood);
  /** A part laid on the inside picture in its own space (before it is put in place). */
  const laid = (geo, colour, tex, opts = {}) => { const pt = part(geo, opts.mat ?? XMAT.fabric, colour, { ...INSIDE, ...opts }); layOn(pt, tex); pt.laid = true; return pt; };
  const plainIn = (name) => { const uv = spot(IN, IN_SPOTS, name); return () => [uv, uv, uv]; };
  /** One face ("z" front or "y" top) of a block w x h shows a place of the picture, the rest a plain spot. */
  const faceOn = (place, face, w, h, other = "leather") => { const o = spot(IN, IN_SPOTS, other); return (q, c, n) => (n[face] > 0.55 ? q.map((p) => inPlace(IN, IN[place], p.x / w + 0.5, face === "z" ? 0.5 - p.y / h : 0.5 - p.z / h)) : [o, o, o]); };
  const CARPET = repeat(IN, IN.carpet, 0.5, 0.5), RUBBER = repeat(IN, IN.rubber, 0.3, 0.3), WOODZ = repeat(IN, IN.wood, 1.2, 0.5);
  const skinColor = cWhite;

  // ---------------------------------------------------------------- fuselage
  // Cross-sections: [z, half width, top, bottom, squareness].
  // Tail cones that ended in a tall upright edge now run out to a rounded point.
  const CONE = {
    latitude: [[-6.2, 0.4, 3.33, 1.6, 2.05], [-6.95, 0.27, 3.22, 1.78, 2], [-7.6, 0.18, 3.1, 2.07, 2], [-8.1, 0.09, 2.96, 2.36, 2], [-8.3, 0.03, 2.8, 2.55, 2]],
    pc12: [[-7, 0.24, 2.9, 1.86, 2], [-8.0, 0.12, 2.7, 2.06, 2], [-8.35, 0.06, 2.58, 2.2, 2], [-8.45, 0.02, 2.48, 2.32, 2]].map(([z, ...r]) => [z + PC12_DZ, ...r]),
  }[ac.id];
  if (CONE) S = { ...S, fus: [...S.fus.filter((q) => q[0] > CONE[0][0] + 0.01), ...CONE] };
  const FUS = curve(S.fus);
  const Z_NOSE = S.fus[0][0], Z_TAIL = S.fus[S.fus.length - 1][0];
  const LIFT = S.lift ?? 0;
  const ringPt = (z, th, inset = 0) => {
    const [hw, top, bot, e] = FUS(z);
    const yc = (top + bot) / 2, hh = (top - bot) / 2 - inset, w = hw - inset;
    const c = Math.cos(th), s = Math.sin(th);
    return V(Math.sign(c) * Math.abs(c) ** (2 / e) * w, yc + Math.sign(s) * Math.abs(s) ** (2 / e) * hh, z);
  };
  const centreY = (z) => { const f = FUS(z); return (f[1] + f[2]) / 2; };
  const thForY = (z, y, side = 1) => {
    const [, top, bot, e] = FUS(z);
    const yc = (top + bot) / 2, hh = (top - bot) / 2;
    const t = Math.max(-1, Math.min(1, (y - yc) / hh));
    const th = Math.asin(Math.sign(t) * Math.abs(t) ** (e / 2));
    return side > 0 ? th : Math.PI - th;
  };
  const halfW = (z, y) => {
    const [hw, top, bot, e] = FUS(z);
    const yc = (top + bot) / 2, hh = (top - bot) / 2;
    const t = Math.min(1, Math.abs((y - yc) / hh));
    return hw * Math.max(0, 1 - t ** e) ** (1 / e);
  };
  const thOf = (p) => {
    const z = Math.max(Z_TAIL, Math.min(Z_NOSE, p.z)), [hw, top, bot, e] = FUS(z), yc = (top + bot) / 2, hh = (top - bot) / 2;
    return Math.atan2(Math.sign(p.y - yc) * Math.abs((p.y - yc) / hh) ** (e / 2), Math.abs(p.x / hw) ** (e / 2));
  };
  const ARCS = new Map(), ARC_N = 40;
  /** [height, distance round the hull from its middle line] from the keel up to the crown. */
  const arcs = (z) => {
    const k = Math.round(Math.max(Z_TAIL, Math.min(Z_NOSE, z)) / 0.02);
    if (!ARCS.has(k)) {
      const t = [];
      let s = 0, last = null;
      for (let i = 0; i <= ARC_N; i++) { const p = ringPt(k * 0.02, -Math.PI / 2 + (i / ARC_N) * Math.PI); if (last) s += p.distanceTo(last); t.push([p.y, s]); last = p; }
      const m = t[ARC_N / 2][1];
      ARCS.set(k, t.map(([y, d]) => [y, d - m]));
    }
    return ARCS.get(k);
  };
  const arcAt = (z, th) => { const t = arcs(z), f = Math.max(0, Math.min(ARC_N - 1e-6, (th / Math.PI + 0.5) * ARC_N)), i = Math.floor(f); return lerp(t[i][1], t[i + 1][1], f - i); };
  const SIDE = (() => {
    let S_ = 0;
    for (let z = Z_TAIL; z < Z_NOSE; z += 0.2) { const t = arcs(z); S_ = Math.max(S_, t[ARC_N][1], -t[0][1]); }
    const L = Z_NOSE - Z_TAIL, k = Math.min((2 * 2040 - 80) / (L + 0.2), 504 / (2 * S_ + 0.04));
    const len = 2040 / k, mid = Z_NOSE + 0.1 - len + 0.5;
    return { k, S: S_, split: mid, strips: [{ y: 2, z0: Z_NOSE + 0.1 }, { y: 512, z0: L + 0.2 > len ? mid + 0.5 : -1e3 }] };
  })();
  const sidePx = (z, a, k) => [(4 + (SIDE.strips[k].z0 - z) * SIDE.k) / 2048, (SIDE.strips[k].y + (SIDE.S + 0.02 - a) * SIDE.k) / 2048];
  /** Lays a part of the hull on the side picture (left and right share it). */
  const SKIN = (q, c) => q.map((p) => sidePx(p.z, arcAt(p.z, thOf(p)), c.z > SIDE.split ? 0 : 1));
  const HULL = { tex: SKIN };
  /** Exact shading for the hull: the way each point of the real curve faces. */
  const hullNormals = (g) => {
    const P = g.attributes.position, N = g.attributes.normal, p = V(0, 0, 0);
    for (let i = 0; i < P.count; i++) {
      p.fromBufferAttribute(P, i);
      const z = Math.max(Z_TAIL, Math.min(Z_NOSE, p.z)), th = thOf(p), sx = p.x < 0 ? -1 : 1;
      if (z !== p.z && Math.abs(p.x) < 1e-4) { N.setXYZ(i, 0, 0, z < p.z ? 1 : -1); continue; }
      const h = 0.03, a = ringPt(Math.min(Z_NOSE, z + h), th), b = ringPt(Math.max(Z_TAIL, z - h), th), c = ringPt(z, th + 0.03), d = ringPt(z, th - 0.03);
      const n = c.sub(d).cross(a.sub(b)).normalize();
      if (n.dot(V(Math.cos(th), Math.sin(th), 0)) < 0) n.negate();
      N.setXYZ(i, n.x * sx, n.y, n.z);
    }
    return g;
  };
  const radial = (p) => V(p.x, p.y - centreY(p.z), 0).normalize();
  // Cabin reference values (the widest, constant section).
  const CAB = FUS(S.cabinRefZ ?? (S.lining.z0 + S.lining.z1) / 2);
  const HW = CAB[0], TOP = CAB[1];
  const LEDGE = S.floor; // the floor the seats stand on
  const AISLE = LEDGE - (S.aisleDrop ?? 0.07);
  // A lowered headliner where the real cabin is lower than our hull leaves room for (published
  // cabin height over the aisle); otherwise the lining is the ceiling.

  // ---- openings
  const RV = S.rv ?? HW * 1.047; // metres per radian (true-size rounded corners)
  const M = 0.04;
  const WIN = [];
  const snap = (t) => Math.round(t / 0.004) * 0.004; // windows at nearly the same height share grid columns
  const addWin = (z0, z1, t0, t1, r, kind) => WIN.push({ z0, z1, t0: snap(Math.min(t0, t1)), t1: snap(Math.max(t0, t1)), r, kind });
  const W = S.windows;
  const cabinWin = (zc, side) => addWin(zc - W.w / 2, zc + W.w / 2, thForY(zc, W.yc - W.h / 2, side), thForY(zc, W.yc + W.h / 2, side), W.r, "cabin");
  for (const z of W.left) cabinWin(z, 1);
  for (const z of W.right) cabinWin(z, -1);
  for (const cw of S.cockpitWindows) for (const side of [1, -1]) addWin(cw.z0, cw.z1, thForY(cw.zc ?? (cw.z0 + cw.z1) / 2, cw.y0, side), thForY(cw.zc ?? (cw.z0 + cw.z1) / 2, cw.y1, side), cw.r ?? 0.08, "cockpit");
  {
    const WS = S.windshield, post = WS.post ?? 2.5;
    // Rounds a pane's corners (in metres on the hull).
    const round = (poly, r) => {
      const P = poly.map(([z, t]) => new THREE.Vector2(z, t * RV)), o = [];
      P.forEach((b, i) => {
        const a = P[(i + P.length - 1) % P.length], c = P[(i + 1) % P.length], u = a.clone().sub(b), v = c.clone().sub(b), bend = Math.abs(u.x * v.y - u.y * v.x) / (u.length() * v.length());
        if (bend < 0.35) return o.push([b.x, b.y / RV]);
        const k = Math.min(r, u.length() * 0.45, v.length() * 0.45), p = b.clone().add(u.setLength(k)), q = b.clone().add(v.setLength(k));
        for (let j = 0; j <= 4; j++) { const t = j / 4, x = p.clone().multiplyScalar((1 - t) ** 2).addScaledVector(b, 2 * t * (1 - t)).addScaledVector(q, t * t); o.push([x.x, x.y / RV]); }
      });
      return o;
    };
    const panes = (side) => {
      const c = side > 0 ? (90 - post) * DEG : (90 + post) * DEG, lower = WS.lower.map(([z, y]) => [z, thForY(z, y, side)]);
      const zt = WS.lower[0][0], n = lower.length;
      if (WS.side === 0) return [round([[WS.z1 - 0.005, c], [zt, c], ...lower], 0.07)];
      // The post between the front and side panes: from the top edge down to the front corner.
      const top = lerp(c, lower[0][1], WS.side ?? 0.5), g = ((WS.sidePost ?? 0.05) / RV) * (side > 0 ? 1 : -1), end = lower[n - 1];
      const front = [[WS.z1 - 0.005, c], [zt, c], [zt, top + g], [end[0] - 0.005, end[1] + g * 0.9]];
      const back = [[zt, top - g], ...lower.slice(0, n - 1), [lerp(lower[n - 2][0], end[0], 0.35), lerp(lower[n - 2][1], end[1], 0.35)]];
      return [round(front, 0.07), round(back, 0.07)];
    };
    // The cut-out hugs the two panes (a wider one only adds skin to cut and patch).
    const polys = [...panes(1), ...panes(-1)], ths = polys.flat().map((p) => p[1]);
    WIN.push({ z0: WS.lower[0][0], z1: WS.z1, t0: Math.min(...ths) - 0.02, t1: Math.max(...ths) + 0.02, r: 0, kind: "windshield", polys });
  }
  // The airstair door (left): cut out like a window; the door itself is its own node (below).
  const D = S.door;
  {
    const zc = (D.z0 + D.z1) / 2;
    for (const w of WIN) if (w.z1 > D.z0 - 0.1 && w.z0 < D.z1 + 0.1 && w.t1 > thForY(zc, D.y0, 1) && w.t0 < thForY(zc, D.y1, 1)) console.warn(`${ac.id}: a ${w.kind} window overlaps the door`);
    addWin(D.z0, D.z1, thForY(zc, D.y0, 1), thForY(zc, D.y1, 1), D.r ?? 0.07, "door");
  }
  const MT = M / RV;
  const inCut = (z, th) => WIN.some((w) => z > w.z0 - M && z < w.z1 + M && th > w.t0 - MT && th < w.t1 + MT);

  const zRows = (() => {
    const nose = [];
    // Fine rows over the whole nose (to behind the windshield), where the shape changes fastest.
    const zs = S.noseRows ?? (() => {
      const r = [0, 0.02, 0.05, 0.1, 0.16];
      for (let d = 0.24; d < Z_NOSE - S.windshield.lower[0][0] + 0.5; d += 0.08) r.push(+d.toFixed(3));
      return r;
    })();
    for (const d of zs) nose.push(Z_NOSE - d);
    const s = [...nose];
    const zStart = Z_NOSE - zs[zs.length - 1] - 0.16, cabin = S.rowStep ?? 0.28, ends = S.rowStepEnds ?? 0.11; // the cabin is a straight tube: rows there only carry shading
    for (let z = zStart; z > Z_TAIL; z -= z > S.lining.z1 - 0.6 && z < S.lining.z0 ? cabin : ends) s.push(z);
    s.push(Z_TAIL);
    const edges = WIN.flatMap((w) => [w.z0 - M, w.z1 + M]), wall = S.cockpit.bulkheadZ;
    if (!edges.some((e) => Math.abs(e - wall) < 0.004)) edges.push(wall); // (the cockpit's lining stops here)
    const keep = s.filter((z) => z >= zStart || z <= Z_TAIL || !edges.some((e) => Math.abs(e - z) < 0.06));
    return [...new Set([...keep, ...edges].map((z) => +z.toFixed(4)))].sort((a, b) => b - a);
  })();
  const thCols = (() => {
    const s = [];
    const n = S.columns ?? 88;
    for (let i = 0; i < n; i++) s.push(-Math.PI / 2 + (i / n) * Math.PI * 2);
    const edges = WIN.flatMap((w) => [w.t0 - MT, w.t1 + MT]);
    const keep = s.filter((t) => !edges.some((e) => Math.abs(e - t) < 0.035));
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
  const lattice = (inset, zFrom, zTo, inward, caps = false) => {
    const rows = zRows.filter((z) => z <= zFrom + 1e-6 && z >= zTo - 1e-6);
    const n = thCols.length, pos = [], idx = [];
    for (const z of rows) for (const th of thCols) { const p = ringPt(z, th, inset); pos.push(p.x, p.y, p.z); }
    for (let i = 0; i < rows.length - 1; i++) {
      const zc = (rows[i] + rows[i + 1]) / 2;
      for (let j = 0; j < n; j++) {
        const j1 = (j + 1) % n;
        const tc = j1 ? (thCols[j] + thCols[j1]) / 2 : (thCols[j] + thCols[0] + Math.PI * 2) / 2;
        if (inCut(zc, tc)) continue;
        const a = i * n + j, b = i * n + j1, c = (i + 1) * n + j, d = (i + 1) * n + j1;
        idx.push(a, c, b, b, c, d);
      }
    }
    if (caps) {
      for (const [ri, z] of [[0, rows[0] + 0.03], [rows.length - 1, rows[rows.length - 1] - 0.03]]) {
        const tip = pos.length / 3;
        pos.push(0, centreY(z), z);
        for (let j = 0; j < n; j++) idx.push(tip, ri * n + j, ri * n + ((j + 1) % n));
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    return orient(g, (m) => {
      if (m.z > Z_NOSE - 0.01) return V(0, 0, 1);
      if (m.z < Z_TAIL + 0.01) return V(0, 0, -1);
      const r = radial(m);
      return inward ? r.negate() : r;
    });
  };
  const roundRect = (z0, z1, v0, v1, r, seg = 7) => {
    r = Math.min(r, (z1 - z0) / 2 - 1e-4, (v1 - v0) / 2 - 1e-4);
    const pts = [];
    const corners = [[z1 - r, v1 - r, 0], [z0 + r, v1 - r, 0.5], [z0 + r, v0 + r, 1], [z1 - r, v0 + r, 1.5]];
    for (const [cz, cv, a0] of corners) for (let k = 0; k <= seg; k++) {
      const a = (a0 + (k / seg) * 0.5) * Math.PI;
      pts.push(new THREE.Vector2(cz + Math.cos(a) * r, cv + Math.sin(a) * r));
    }
    return pts;
  };
  const densRect = (z0, z1, v0, v1, step = 0.035) => {
    const pts = [];
    const edge = (a, b) => { const n = Math.max(1, Math.ceil(a.distanceTo(b) / step)); for (let k = 0; k < n; k++) pts.push(a.clone().lerp(b, k / n)); };
    const A = new THREE.Vector2(z0, v0), B = new THREE.Vector2(z1, v0), Cc = new THREE.Vector2(z1, v1), D = new THREE.Vector2(z0, v1);
    edge(A, B); edge(B, Cc); edge(Cc, D); edge(D, A);
    return pts;
  };
  /** Split long edges (flat z, v layout) so shapes laid on the curved skin follow it. */
  const refine = (g, maxLen) => {
    const pos = [...g.attributes.position.array];
    let idx = [...g.index.array];
    for (let pass = 0; pass < 10; pass++) {
      const mids = new Map();
      const key = (a, b) => (a < b ? a * 1e6 + b : b * 1e6 + a);
      const len = (a, b) => Math.hypot(pos[a * 3] - pos[b * 3], pos[a * 3 + 1] - pos[b * 3 + 1]);
      const mid = (a, b) => {
        const k = key(a, b);
        if (!mids.has(k)) { mids.set(k, pos.length / 3); pos.push((pos[a * 3] + pos[b * 3]) / 2, (pos[a * 3 + 1] + pos[b * 3 + 1]) / 2, 0); }
        return mids.get(k);
      };
      const longE = new Set();
      for (let i = 0; i < idx.length; i += 3) for (const [a, b] of [[idx[i], idx[i + 1]], [idx[i + 1], idx[i + 2]], [idx[i + 2], idx[i]]]) if (len(a, b) > maxLen) longE.add(key(a, b));
      if (!longE.size) break;
      const next = [];
      for (let i = 0; i < idx.length; i += 3) {
        const [a, b, c] = [idx[i], idx[i + 1], idx[i + 2]];
        const sab = longE.has(key(a, b)), sbc = longE.has(key(b, c)), sca = longE.has(key(c, a));
        const n = +sab + +sbc + +sca;
        if (n === 0) next.push(a, b, c);
        else if (n === 3) { const x = mid(a, b), y = mid(b, c), z = mid(c, a); next.push(a, x, z, x, b, y, z, y, c, x, y, z); }
        else if (n === 1) {
          if (sab) { const x = mid(a, b); next.push(a, x, c, x, b, c); }
          else if (sbc) { const y = mid(b, c); next.push(a, b, y, a, y, c); }
          else { const z = mid(c, a); next.push(a, b, z, z, b, c); }
        } else {
          if (!sca) { const x = mid(a, b), y = mid(b, c); next.push(x, b, y, a, x, y, a, y, c); }
          else if (!sab) { const y = mid(b, c), z = mid(c, a); next.push(z, y, c, a, b, y, a, y, z); }
          else { const x = mid(a, b), z = mid(c, a); next.push(a, x, z, x, b, c, x, c, z); }
        }
      }
      idx = next;
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    out.setIndex(idx);
    return out;
  };
  const polyPts = (poly, step = 0.02) => {
    const pts = [];
    for (let i = 0; i < poly.length; i++) {
      const a = new THREE.Vector2(poly[i][0], poly[i][1] * RV), b = new THREE.Vector2(poly[(i + 1) % poly.length][0], poly[(i + 1) % poly.length][1] * RV);
      const n = Math.max(1, Math.ceil(a.distanceTo(b) / step));
      for (let k = 0; k < n; k++) pts.push(a.clone().lerp(b, k / n));
    }
    return pts;
  };
  const onSkin = (shape, inset, want, maxLen = 0.13) => {
    const g = refine(new THREE.ShapeGeometry(shape, 8), maxLen);
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) { const p = ringPt(pos.getX(i), pos.getY(i) / RV, inset); pos.setXYZ(i, p.x, p.y, p.z); }
    g.deleteAttribute("uv");
    return orient(g, want);
  };
  const LIN = 0.065;
  const HEADY = Math.min(TOP - LIN, S.cabin.headroom ? AISLE + S.cabin.headroom : Infinity);
  const out = (m) => radial(m), inn = (m) => radial(m).negate();
  /**
   * Window frames as light rings: sample the window's rounded outline and its rectangular
   * cut-out in the same directions from the window's centre (with the rectangle's corners
   * among them), so a frame is one strip between the two (about 90 vertices, where a split-up
   * flat patch took thousands).
   */
  const ndirs = (hz, hv) => {
    const a = [];
    for (let k = 0; k < 40; k++) a.push((k / 40) * Math.PI * 2);
    for (const [sz, sv] of [[1, 1], [-1, 1], [-1, -1], [1, -1]]) a.push((Math.atan2(sv * hv, sz * hz) + Math.PI * 2) % (Math.PI * 2));
    return [...new Set(a.map((x) => +x.toFixed(6)))].sort((p, q) => p - q);
  };
  const rrAt = (zc, vc, hz, hv, r, a) => {
    const dx = Math.cos(a), dy = Math.sin(a);
    r = Math.min(r, hz - 1e-4, hv - 1e-4);
    const sdf = (x, y) => { const qx = Math.abs(x) - (hz - r), qy = Math.abs(y) - (hv - r); return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r; };
    let lo = 0, hi = Math.hypot(hz, hv) * 1.5;
    for (let k = 0; k < 32; k++) { const m = (lo + hi) / 2; if (sdf(dx * m, dy * m) < 0) lo = m; else hi = m; }
    return new THREE.Vector2(zc + dx * lo, vc + dy * lo);
  };
  const toSkin = (pts, inset) => pts.map((q) => ringPt(q.x, q.y / RV, inset));
  const strip = (inner, outer, innerInset, outerInset, want) => {
    let g = loft([toSkin(inner, innerInset), toSkin(outer, outerInset)], { capStart: false, capEnd: false });
    g.deleteAttribute("normal");
    if (g.attributes.uv) g.deleteAttribute("uv");
    if (!g.index) g = mergeVertices(g, 1e-6);
    return orient(g, want);
  };
  const fan = (pts, inset, want) => {
    const c = pts.reduce((m, q) => m.add(q), new THREE.Vector2()).multiplyScalar(1 / pts.length);
    const P = toSkin([c, ...pts], inset), pos = [], idx = [];
    for (const p of P) pos.push(p.x, p.y, p.z);
    for (let i = 1; i <= pts.length; i++) idx.push(0, i, (i % pts.length) + 1);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    return orient(g, want);
  };

  add("body", part(hullNormals(lattice(0, Z_NOSE, Z_TAIL, false, true)), XMAT.skin, skinColor, HULL));
  for (const w of WIN) {
    const v0 = w.t0 * RV, v1 = w.t1 * RV;
    const frame = new THREE.Shape(densRect(w.z0 - M, w.z1 + M, v0 - M, v1 + M, 0.08));
    if (w.polys) {
      for (const poly of w.polys) frame.holes.push(new THREE.Path(polyPts(poly, 0.05)));
      add("body", part(hullNormals(onSkin(frame, 0, out, 0.17)), XMAT.skin, skinColor, HULL));
      add("body", part(onSkin(frame, 0.03, inn, 0.17), XMAT.fabric, cCock, INSIDE));
      for (const poly of w.polys) {
        add("canopy", part(onSkin(new THREE.Shape(polyPts(poly, 0.05)), 0.01, out, 0.17), XMAT.glass, C("#ffffff"), { noAO: true, noOcclude: true }));
        const P3 = polyPts(poly, 0.05).map((q) => ringPt(q.x, q.y / RV, -0.004));
        for (let i = 0; i < P3.length; i++) add("body", part(cylinderBetween(P3[i], P3[(i + 1) % P3.length], 0.007, 5), MAT.dark, cBlack, { noAO: true, noOcclude: true }));
      }
      continue;
    }
    {
      const zc = (w.z0 + w.z1) / 2, vc = (v0 + v1) / 2, hz = (w.z1 - w.z0) / 2, hv = (v1 - v0) / 2, dirs = ndirs(hz + M, hv + M);
      const inner = dirs.map((a) => rrAt(zc, vc, hz, hv, w.r, a)), rect = dirs.map((a) => rrAt(zc, vc, hz + M, hv + M, 0, a));
      add("body", part(hullNormals(strip(inner, rect, 0, 0, out)), XMAT.skin, skinColor, HULL));
      if (w.kind === "door") continue; // the door fills it
      add("canopy", part(fan(inner, 0.012, out), XMAT.glass, C("#ffffff"), { noAO: true, noOcclude: true }));
    }
    if (w.kind === "door") {
      // A thin seam round the door.
      const ring = new THREE.Shape(roundRect(w.z0 - 0.008, w.z1 + 0.008, v0 - 0.008, v1 + 0.008, w.r + 0.008));
      ring.holes.push(new THREE.Path(roundRect(w.z0, w.z1, v0, v1, w.r)));
      add("body", part(onSkin(ring, -0.002, out), MAT.dark, cSeam, { noAO: true, noOcclude: true }));
    } else if (w.kind !== "cabin") {
      // (its dark seal is painted)
    }
  }

  SECTION = "lining";
  // ---- the cabin lining, with enlarged window surrounds and reveals
  const Z_LIN0 = S.lining.z0, Z_LIN1 = S.lining.z1;
  const cockpitZ = S.cockpit.bulkheadZ;
  const WALL = (() => {
    const dark = spot(IN, IN_SPOTS, "fabric"), Y0 = AISLE, Y1 = TOP - LIN;
    return { tex: (q, c) => (c.z > cockpitZ ? [dark, dark, dark] : q.map((p) => inPlace(IN, IN.wall, (p.y - Y0) / (Y1 - Y0), 0.5))) };
  })();
  // (Cut in two at the cockpit's back wall: one piece whose triangles cross it had a saw-tooth edge there.)
  for (const [a, b] of [[Z_LIN0, cockpitZ], [cockpitZ, Z_LIN1]]) add("body", part(lattice(LIN, a, b, true), XMAT.fabric, a > cockpitZ ? cCock : cOne, { ...INSIDE, ...WALL }));
  add("body", part(lattice(0.03, S.windshield.z1 + 0.3, Z_LIN0, true), XMAT.fabric, cCock, INSIDE));
  add("body", part(loft([thCols.map((t) => ringPt(Z_LIN0, t, LIN)), thCols.map((t) => ringPt(Z_LIN0, t, 0.03))], { capStart: false, capEnd: false }), XMAT.fabric, cCock, INSIDE));
  for (const w of WIN) {
    if (w.z1 > Z_LIN0) continue;
    const v0 = w.t0 * RV, v1 = w.t1 * RV, zc = (w.z0 + w.z1) / 2, vc = (v0 + v1) / 2;
    const grow = (half) => half + Math.min(half * 0.12, M - 0.012);
    const hz = grow((w.z1 - w.z0) / 2), hv = grow((v1 - v0) / 2);
    const h0z = (w.z1 - w.z0) / 2, h0v = (v1 - v0) / 2, dirs = ndirs(h0z + M, h0v + M);
    const big = dirs.map((a) => rrAt(zc, vc, hz, hv, w.r + (hz - h0z), a));
    const small = dirs.map((a) => rrAt(zc, vc, h0z, h0v, w.r, a));
    const rect = dirs.map((a) => rrAt(zc, vc, h0z + M, h0v + M, 0, a));
    add("body", part(strip(big, rect, LIN, LIN, inn), XMAT.fabric, zc < cockpitZ ? cOne : cCock, zc < cockpitZ ? { ...INSIDE, ...WALL } : INSIDE));
    add("body", part(strip(small, big, 0.004, LIN, (m) => V(m.x, m.y - centreY(m.z), 0).normalize().negate()), XMAT.fabric, w.kind === "cabin" ? C("#f4f1ea") : w.kind === "door" ? C("#cfc8ba") : cCock, { ...INSIDE, spot: w.kind === "cabin" ? "gloss" : "fabric" }));
  }
  const crossSection = (z, inset, yMin) => {
    const pts = [];
    for (let i = 0; i <= 64; i++) {
      const p = ringPt(z, -Math.PI / 2 + (i / 64) * Math.PI * 2, inset);
      pts.push(new THREE.Vector2(p.x, Math.max(p.y, yMin)));
    }
    return new THREE.Shape(pts);
  };
  const flatAt = (shape, z) => new THREE.ShapeGeometry(shape, 4).applyMatrix4(T(0, 0, z));
  add("body", part(flatAt(crossSection(Z_LIN1, LIN - 0.01, AISLE - 0.01), Z_LIN1), XMAT.fabric, cSide, INSIDE));
  {
    // Lavatory (or baggage) wall at the back of the cabin, with its door.
    // A full-height door, as in the real cabins: up to just under the ceiling (the lowered
    // headliner where there is one), at most 1.85 m, and only as tall as the curved wall allows.
    const zL = S.cabin.lavZ;
    const dw = Math.min(0.6, 2 * (Math.min(halfW(zL, LEDGE + 0.02), halfW(zL + 0.03, LEDGE + 0.02)) - LIN) - 0.12); // door width (narrow at a tapering wall)
    let dh = Math.min(1.85, HEADY - 0.1 - LEDGE);
    while (dh > 1.0 && Math.min(halfW(zL, LEDGE + dh), halfW(zL + 0.03, LEDGE + dh)) - LIN < dw / 2 + 0.06) dh -= 0.02;
    add("body", part(flatAt(crossSection(zL, LIN - 0.01, AISLE - 0.01), zL), XMAT.wood, cSide, { ...INSIDE, spot: "fabric" }));
    { const d = laid(new THREE.BoxGeometry(dw, dh, 0.02), cWood, faceOn("lavDoor", "z", dw, dh, "wood"), { mat: XMAT.wood }); d.geo.applyMatrix4(T(0, LEDGE + dh / 2, zL + 0.012)); add("body", d); }
    for (const x of [dw / 2, -dw / 2]) add("body", part(new THREE.BoxGeometry(0.012, dh, 0.012).applyMatrix4(T(x, LEDGE + dh / 2, zL + 0.024)), MAT.metal, cMetal, INSIDE));
    add("body", part(new THREE.BoxGeometry(dw, 0.012, 0.012).applyMatrix4(T(0, LEDGE + dh, zL + 0.024)), MAT.metal, cMetal, INSIDE));
    add("body", part(new THREE.BoxGeometry(0.03, 0.12, 0.03).applyMatrix4(T(-dw / 2 + 0.08, LEDGE + 0.72, zL + 0.035)), MAT.metal, cMetal, INSIDE));
  }

  SECTION = "wings";
  // ---------------------------------------------------------------- wings
  const WG = S.wing;
  const DIH = WG.dihedral * DEG, SWEEP = WG.sweep * DEG, XT = WG.span;
  const wingY = (x) => WG.y0 + Math.abs(x) * Math.tan(DIH);
  const chordAt = (x) => lerp(WG.rootChord, WG.tipChord, Math.abs(x) / XT);
  const leAt = (x) => WG.le0 - Math.abs(x) * Math.tan(SWEEP);
  // The wing's picture: along the span (across) and the chord (down), top and underside.
  const XE = XT + (WG.tip && !WG.winglet ? WG.tip.out : 0);
  const WING = { tex: (q, c, n) => q.map((p) => inPlace(OUT, n.y > 0 ? OUT.wingT : OUT.wingB, Math.abs(p.x) / XE, (leAt(Math.min(XT, Math.abs(p.x))) - p.z) / chordAt(Math.min(XT, Math.abs(p.x))))) };
  const FLAP = WG.flap, AIL = WG.aileron, FCUT = WG.flapCut ?? 0.72, ACUT = WG.aileronCut ?? 0.74;
  // A swept surface's ends run straight back, as the tailplane's do. (Cut square to the hinge, the
  // inner corners crossed the middle and stuck out of the fin's other side; owner, 23 Dec.)
  const alongside = (cs, top = false) => {
    const q = new THREE.Quaternion(...cs.rotation).invert(), d = V(0, 0, -1).applyQuaternion(q), p = cs.geo.attributes.position, k = d.x / d.z;
    let mid = 0; for (let i = 0; i < p.count; i++) mid = Math.max(mid, p.getX(i));
    for (let i = 0; i < p.count; i++) if (p.getZ(i) < 0 && (!top || p.getX(i) > mid / 2)) p.setX(i, p.getX(i) + p.getZ(i) * k);
  };
  for (const side of [1, -1]) {
    const up = V(-side * Math.sin(DIH), Math.cos(DIH), 0);
    const LE = (x) => V(side * x, wingY(x), leAt(x));
    const st = (x0, x1, cuts) => cuts.map(([x, cut]) => ({ t: (x - x0) / (x1 - x0), cut }));
    // Inside the fuselage the wing box passes under the cabin floor: a station where the wing
    // meets the side, and everything inboard of it kept below the aisle (a thick, high wing
    // root used to show up through the floor, as in the Falcon 8X).
    // Stations close together where the wing meets the hull, from its width at the floor out to
    // its width at the top of the wing root; every point of the wing inside the hull and above
    // the floor is pushed down under it.
    const zMid = WG.le0 - WG.rootChord / 2;
    const xIn = halfW(zMid, AISLE) - 0.06, xOut = halfW(zMid, wingY(0) + (WG.thickness ?? 0.12) * WG.rootChord) + 0.03;
    const inner = xIn > 0.1 && xOut < FLAP[0] - 0.1 ? Array.from({ length: 9 }, (_, i) => [xIn + ((xOut - xIn) * i) / 8, 1]) : [];
    const wingGeo = surface({ rootLE: LE(0), tipLE: LE(XT), rootChord: chordAt(0), tipChord: chordAt(XT), thickness: WG.thickness ?? 0.12, camber: 0.02, up,
      stations: st(0, XT, [[0, 1], ...inner, [FLAP[0], 1], [FLAP[0], FCUT], [FLAP[1], FCUT], [FLAP[1], 1], [AIL[0], 1], [AIL[0], ACUT], [AIL[1], ACUT], [AIL[1], 1], [XT, 1]].flatMap(([x, c], i, a) => {
        // (more stations along the span, for softer shadows)
        const b = a[i + 1], n = b ? Math.max(1, Math.ceil((b[0] - x) / 0.9)) : 1;
        return Array.from({ length: n }, (_, k) => [x + ((b ? b[0] - x : 0) * k) / n, c]);
      })) });
    {
      const pos = wingGeo.attributes.position, cap = AISLE - 0.03;
      for (let i = 0; i < pos.count; i++) if (inner.length && pos.getY(i) > cap && Math.abs(pos.getX(i)) < halfW(pos.getZ(i), pos.getY(i)) + 0.005) pos.setY(i, cap);
      wingGeo.computeVertexNormals();
    }
    add("body", part(wingGeo, MAT.paint, cWing, WING));
    const hinge = (x, cut) => V(side * x, wingY(x) - 0.012, leAt(x) - cut * chordAt(x));
    const mk = (range, cut, name) => {
      const [x0, x1] = side > 0 ? range : [range[1], range[0]];
      const cs = controlSurface(hinge(x0, cut), hinge(x1, cut), (1 - cut) * chordAt(x0), (1 - cut) * chordAt(x1), 0.06);
      alongside(cs);
      nodes[name] = { parts: [part(cs.geo, MAT.paint, cWing, WING)], translation: cs.translation, rotation: cs.rotation };
    };
    mk(FLAP, FCUT, side > 0 ? "flapL" : "flapR");
    if (S.slats) {
      // Leading-edge slats: the front of the wing droops forward with the flaps (lets the wing
      // fly slower on approach). A strip of the airfoil's nose, hinged along its top edge.
      const t = WG.thickness ?? 0.12, U = 0.13;
      const half = (u) => 5 * t * (0.2969 * Math.sqrt(u) - 0.126 * u - 0.3516 * u * u + 0.2843 * u ** 3 - 0.1036 * u ** 4);
      const x0 = S.slats.from * XT, x1 = S.slats.to * XT;
      const us = [U, 0.08, 0.045, 0.02, 0.006, 0, 0.006, 0.02, 0.045, 0.08, U];
      const rows = [];
      for (let i = 0; i <= 8; i++) {
        const x = x0 + ((x1 - x0) * i) / 8, c = chordAt(x);
        rows.push(us.map((u, j) => {
          const up = j < 5 ? 1 : j > 5 ? -1 : 0;
          return V(side * x, wingY(x) + (0.02 * 4 * u * (1 - u) + up * half(u)) * c * 1.02 + (up === 0 ? 0 : up * 0.002), leAt(x) - u * c + 0.004);
        }));
      }
      const hinge0 = V(side * x0, wingY(x0) + half(U) * chordAt(x0), leAt(x0) - U * chordAt(x0));
      const hinge1 = V(side * x1, wingY(x1) + half(U) * chordAt(x1), leAt(x1) - U * chordAt(x1));
      const ax = hinge1.clone().sub(hinge0).normalize();
      if (ax.x < 0) ax.negate();
      nodes[side > 0 ? "slatL" : "slatR"] = asNode([part(kit.sheet(rows), XMAT.skin, cWing, WING)], hinge0, ax, V(0, 1, 0), { moving: true });
    }
    mk(AIL, ACUT, side > 0 ? "ailL" : "ailR");
    const WL = WG.winglet;
    let lightY = wingY(XT) + 0.05, lightX = XT + 0.05;
    if (WL) {
      const wr = LE(XT).add(V(0, -0.01, -0.02)), wt = V(side * (XT + WL.out), wingY(XT) + WL.height, leAt(XT) - WL.back);
      add("body", part(surface({ rootLE: wr, tipLE: wt, rootChord: chordAt(XT) * 0.98, tipChord: WL.tipChord, thickness: 0.1, camber: 0, up: V(side, 0, 0), stations: [{ t: 0 }, { t: 0.33 }, { t: 0.66 }, { t: 1 }] }), MAT.paint, cWhite, { tex: (q) => q.map((p) => { const t = clamp((p.y - wr.y) / (wt.y - wr.y), 0, 1); return inPlace(OUT, OUT.winglet, (lerp(wr.z, wt.z, t) - p.z) / lerp(chordAt(XT) * 0.98, WL.tipChord, t), 1 - t); }) }));
      add("body", part(new THREE.SphereGeometry(1, 14, 8).applyMatrix4(new THREE.Matrix4().makeScale(0.07, 0.07, chordAt(XT) * 0.45)).applyMatrix4(T(side * XT, wingY(XT) + 0.02, leAt(XT) - chordAt(XT) * 0.47)), MAT.paint, cWhite));
    } else if (WG.tip) {
      // Raked tip (wing.tip: { out, back, chord, up }): the outer panel swept back to a narrow
      // tip and turned up slightly, as on the PC-24 (no winglet).
      const R = WG.tip, wr = LE(XT).add(V(0, 0, 0.004)), wt = V(side * (XT + R.out), wingY(XT) + (R.up ?? 0), leAt(XT) - R.back);
      add("body", part(surface({ rootLE: wr, tipLE: wt, rootChord: chordAt(XT) * 1.0, tipChord: R.chord, thickness: WG.thickness ?? 0.12, camber: 0.02, up: V(0, 1, 0), stations: [{ t: 0 }, { t: 1 }] }), MAT.paint, cWing, WING));
      lightX = XT + R.out * 0.5; lightY = wingY(XT) + (R.up ?? 0) * 0.5 + 0.02;
    } else {
      // Plain rounded tip.
      add("body", part(new THREE.SphereGeometry(1, 16, 8).applyMatrix4(new THREE.Matrix4().makeScale(0.12, chordAt(XT) * 0.06, chordAt(XT) * 0.5)).applyMatrix4(T(side * XT, wingY(XT) + 0.01, leAt(XT) - chordAt(XT) * 0.48)), MAT.paint, cWing));
      lightX = XT + 0.1;
    }
    add("body", part(new THREE.SphereGeometry(0.04, 10, 8).applyMatrix4(T(side * lightX, lightY, leAt(XT) - 0.05 - (WG.tip && !WL ? WG.tip.back * 0.5 : 0))), side > 0 ? MAT.navRed : MAT.navGreen, C("#ffffff"), { noAO: true }));
    add("strobe", part(new THREE.SphereGeometry(0.035, 10, 8).applyMatrix4(T(side * (lightX + 0.01), lightY + 0.07, leAt(XT) - Math.min(0.75, chordAt(XT) * 0.8))), MAT.white, C("#ffffff"), { noAO: true }));
  }
  // Speedbrakes: spoiler panels on the wings ahead of the flaps (most jets), or petals on the
  // tail cone (the HondaJet's are there, which keeps them quiet).
  if (S.speedbrake !== "tail") {
    const fs = FLAP[1] - FLAP[0];
    for (const side of [1, -1]) nodes[side > 0 ? "spoilerL" : "spoilerR"] = wingSpoilers(kit, { side, wingY, chordAt, leAt, thickness: WG.thickness ?? 0.12, x0: FLAP[0] + fs * (ac.id === "phenom100" ? 0.14 : 0.06), /* (clear of the belly fairing) */ x1: FLAP[0] + fs * 0.8, c0: FCUT - 0.17, c1: FCUT - 0.025, panels: XT > 10 ? 3 : 2, mat: XMAT.skin, colour: cWing.clone().multiplyScalar(0.985), opts: WING });
  } else {
    // Petals on the sides of the tail cone, hinged at their front edge, opening outward. (No
    // baked shadows: lying on the skin, they came out as a grey patch.)
    const zf = Z_TAIL + (S.tailBrake?.front ?? 1.45), zr = Z_TAIL + (S.tailBrake?.back ?? 0.75);
    for (const side of [1, -1]) {
      const outer = [], inner = [];
      for (let i = 0; i <= 4; i++) {
        const z = zf + ((zr - zf) * i) / 4, [, top, bot] = FUS(z), yc = (top + bot) / 2, h = Math.min(0.17, (top - bot) * 0.3);
        const ro = [], ri = [];
        for (let j = 0; j <= 3; j++) {
          const y = yc - h + (2 * h * j) / 3, x = halfW(z, y);
          ro.push(V(side * (x + 0.005), y, z));
          ri.push(V(side * (x - 0.007), y, z));
        }
        outer.push(ro);
        inner.push(ri);
      }
      const yc = (FUS(zf)[1] + FUS(zf)[2]) / 2;
      nodes[side > 0 ? "brakeLU" : "brakeRU"] = asNode([part(kit.sheet(outer), XMAT.skin, cWhite, { noAO: true, ...HULL }), part(kit.sheet(inner), XMAT.skin, cWhite, { noAO: true })], V(side * halfW(zf, yc), yc, zf), V(0, -side, 0), V(0, 0, 1), { moving: true });
    }
  }
  const superRing = (z, hw, top, bot, e, n = 56) => {
    const yc = (top + bot) / 2, hh = (top - bot) / 2, r = [];
    for (let j = 0; j < n; j++) {
      const a = (j / n) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
      r.push(V(Math.sign(c) * Math.abs(c) ** (2 / e) * hw, yc + Math.sign(s) * Math.abs(s) ** (2 / e) * hh, z));
    }
    return r;
  };
  // The wing's thickness at (x, z): its lower and upper surface heights (null off the wing).
  const wingSec = (x, z) => {
    const ax = Math.abs(x);
    if (ax > XT) return null;
    const c = chordAt(ax), u = (leAt(ax) - z) / c;
    if (u < 0 || u > 1) return null;
    const t = WG.thickness ?? 0.12;
    const half = 5 * t * (0.2969 * Math.sqrt(u) - 0.126 * u - 0.3516 * u * u + 0.2843 * u ** 3 - 0.1036 * u ** 4) * c;
    // Behind the flap hinge the flap itself is much thinner than the wing box.
    if (ax > FLAP[0] && ax < FLAP[1] && u > FCUT - 0.02) return { lo: wingY(ax) - 0.035, hi: wingY(ax) + 0.012 };
    const mid = wingY(ax) + 0.02 * 4 * u * (1 - u) * c;
    return { lo: mid - half, hi: mid + half };
  };
  // The belly (wing-to-body) fairing: keys [z, half width, bottom, top?] smoothed along its
  // length (a key's own top lets the tail end follow the fuselage as its belly sweeps up). It is
  // then fitted round the middle of the wing: as wide as the fuselage over the wing root, and
  // deep enough that no part of the wing shows under the body. The wing comes out of its sides,
  // as on the real jets (seen from behind, the wing's trailing edge must not run across the belly).
  const FE = S.fairing?.e ?? 2.0;
  const fairSec = (() => {
    if (!S.fairing) return () => null;
    const ks = S.fairing.keys.map(([z, hw, bot, top]) => [z, hw, bot, top ?? S.fairing.top]);
    const F = curve(ks);
    const zLE = WG.le0, zTE = WG.le0 - WG.rootChord;
    const zA = Math.max(...ks.map((k) => k[0]), zLE + 0.7), zB = Math.max(Z_TAIL + 0.5, Math.min(...ks.map((k) => k[0]), zTE - 4.0));
    const keyA = Math.max(...ks.map((k) => k[0])), keyB = Math.min(...ks.map((k) => k[0]));
    const STEP = 0.05, zs = [], hw = [], bot = [], top = [];
    for (let z = zA; z > zB - 1e-6; z -= STEP) {
      let [h, b, t] = z > keyA || z < keyB ? [0.0, (FUS(z)[2] + 0.01), FUS(z)[2] + 0.2] : F(z);
      const w = clamp((zLE + 0.6 - z) / 0.6, 0, 1) * clamp((z - (zTE - 1.0)) / 1.0, 0, 1);
      h = Math.max(h, lerp(h, FUS(z)[0] * 1.0, w));
      zs.push(z); hw.push(h); bot.push(b); top.push(Math.max(t, Math.min(S.fairing.top, FUS(z)[2] + 0.2)));
    }
    const N = zs.length, R = Math.round(0.45 / STEP);
    const avg = (arr, r) => arr.map((_, i) => { const a = arr.slice(Math.max(0, i - r), i + r + 1).filter(Number.isFinite); return a.length ? a.reduce((p, q) => p + q, 0) / a.length : Infinity; });
    // Smoothed widths, but never narrower than the fuselage over the wing root.
    const hwS = avg(hw, Math.round(0.3 / STEP)).map((v, i) => Math.max(v, hw[i]));
    // Deep enough that the wing's underside fits inside the fairing's rounded section right out
    // to where the wing leaves it.
    const need = zs.map((z, i) => {
      const h = hwS[i], tt = top[i];
      let n = Infinity;
      for (let k = 0; k <= 12; k++) {
        const x = (k / 12) * h * 0.97, ws = wingSec(x, z);
        if (!ws) continue;
        let bb = Math.min(bot[i], ws.lo - 0.035);
        const inside = (bb) => { const yc = (tt + bb) / 2, hh = (tt - bb) / 2; return (x / Math.max(h, 1e-3)) ** FE + (Math.abs(ws.lo - yc) / hh) ** FE <= 0.97; };
        while (!inside(bb) && bb > ws.lo - 0.6) bb -= 0.01;
        n = Math.min(n, bb);
      }
      return n;
    });
    // Smooth the wing's demands along the length (a gentle bulge, not a step at the trailing edge).
    const needMin = need.map((_, i) => Math.min(...need.slice(Math.max(0, i - R), i + R + 1)));
    const needS = avg(needMin, R).map((v, i) => (Number.isFinite(needMin[i]) ? Math.min(v, need[i]) : Infinity));
    const bF = bot.map((b, i) => Math.min(b, needS[i]));
    // Taper gently: its depth below the fuselage's own belly shrinks no faster than 0.55 m per
    // metre and its width no faster than 0.5 m per metre, both ways (no blunt lump behind the
    // wing, and it follows the belly as that sweeps up to the tail).
    const fb = zs.map((z) => FUS(z)[2]);
    const dep = bF.map((b, i) => fb[i] - b);
    const DS = 0.55 * STEP, WS = 0.5 * STEP;
    for (let i = 1; i < N; i++) { dep[i] = Math.max(dep[i], dep[i - 1] - DS); hwS[i] = Math.max(hwS[i], hwS[i - 1] - WS); }
    for (let i = N - 2; i >= 0; i--) { dep[i] = Math.max(dep[i], dep[i + 1] - DS); hwS[i] = Math.max(hwS[i], hwS[i + 1] - WS); }
    // Behind the wing, the depth closes up in step with the width (a smooth tail, not a wall).
    let iw = N - 1;
    while (iw > 0 && !Number.isFinite(need[iw])) iw--;
    for (let i = iw + 1; i < N; i++) dep[i] = Math.min(dep[i], (dep[iw] * hwS[i]) / Math.max(hwS[iw], 1e-3));
    for (let i = 0; i < N; i++) bF[i] = fb[i] - dep[i];
    // Never below where the fuselage's own belly is; close up where the width runs out.
    for (let i = 0; i < N; i++) { top[i] = Math.max(top[i], Math.min(FUS(zs[i])[2] + 0.2, FUS(zs[i])[1])); if (bF[i] > FUS(zs[i])[2]) hwS[i] = Math.min(hwS[i], Math.max(0.01, hwS[i] * (1 - (bF[i] - FUS(zs[i])[2]) / 0.15))); }
    let last = N - 1;
    while (last > 1 && hwS[last - 1] < 0.03) last--;
    if (process.env.FAIR_DEBUG === ac.id) for (let i = 0; i < N; i += 4) console.log(zs[i].toFixed(2), "hw", hwS[i].toFixed(3), "bot", bF[i].toFixed(3), "top", top[i].toFixed(3), "fb", FUS(zs[i])[2].toFixed(3), "fw", FUS(zs[i])[0].toFixed(3), i > last ? "CUT" : "");
    zs.length = last + 1;
    const M = zs.length;
    return (z) => {
      if (z > zs[0] || z < zs[M - 1]) return null;
      const f = (zs[0] - z) / STEP, i = Math.min(M - 2, Math.floor(f)), u = f - i;
      return { hw: lerp(hwS[i], hwS[i + 1], u), bot: lerp(bF[i], bF[i + 1], u), top: lerp(top[i], top[i + 1], u), z0: zs[0], z1: zs[M - 1] };
    };
  })();
  if (S.fairing) {
    const { z0, z1 } = fairSec(0) ?? fairSec(WG.le0 - WG.rootChord / 2);
    const rings = [];
    for (let z = z0; z > z1 + 1e-6; z -= 0.12) {
      const f = fairSec(z);
      if (f) rings.push(superRing(z, Math.max(0.01, f.hw), Math.max(f.top, f.bot + 0.02), f.bot, FE));
    }
    const fl = fairSec(z1 + 1e-4);
    rings.push(superRing(z1, Math.max(0.01, fl.hw), Math.max(fl.top, fl.bot + 0.02), fl.bot, FE));
    // Its top is hidden inside the hull: keep it under the cabin floor (the HondaJet's deep
    // dropped aisle used to show the fairing's white top along the aisle).
    const ckFloor = Math.min(AISLE, LEDGE - (S.cockpit.floorDrop ?? 0.03)) - 0.05, atDoor = (p) => p.x > 0 && p.z > D.z0 - 0.13 && p.z < D.z1 + 0.13, // (and under the step in the doorway)
      capAt = (z, p) => Math.min(z > S.cockpit.bulkheadZ - 0.5 ? ckFloor : AISLE - 0.03, p && atDoor(p) ? D.y0 - 0.02 : 9);
    for (const r of rings) for (const p of r) if (p.y > capAt(p.z, p) && p.z < S.windshield.z1 + 0.6 && p.z > S.cabin.lavZ - 0.3 && Math.abs(p.x) < halfW(p.z, p.y) - 0.005) p.y = Math.max(capAt(p.z, p), FUS(p.z)[2] + 0.005);
    // Beside the entrance door the fairing keeps out of the open door's way: it bulged out just under a low sill
    // (Phenom 100, PC-12), and the shell of the open door went 10 cm into it.
    // Slimmer on both sides from the door forward, and widening again behind it.
    if (ac.id === "phenom100" || ac.id === "pc12") for (const r of rings) {
      const z = r[0].z, near = clamp(1 - (D.z0 - 0.08 - z) / 1.3, 0, 1), wide = Math.max(...r.map((p) => p.x)), at = r.find((p) => p.x === wide);
      const k = Math.min(1, Math.max(0.3, (halfW(z, Math.max(at.y, D.y0 - 0.06, FUS(z)[2] + 0.06)) + 0.01) / wide));
      for (const p of r) p.x *= lerp(1, k, near * near * (3 - 2 * near));
    }
    add("body", part(smooth(loft(rings)), XMAT.skin, cBelly));
  }
  // Quality check: under the fuselage, every bit of the wing must be inside the body or the fairing.
  {
    const insideFair = (x, y, z) => {
      const f = fairSec(z);
      if (!f || y > f.top || y < f.bot) return false;
      const yc = (f.top + f.bot) / 2, hh = (f.top - f.bot) / 2;
      return (Math.abs(x) / Math.max(f.hw, 1e-3)) ** FE + (Math.abs(y - yc) / hh) ** FE <= 1.0001;
    };
    let bad = 0, worst = null;
    for (let z = WG.le0; z > WG.le0 - WG.rootChord - 0.01; z -= 0.08) {
      // The body's underside: as wide as the fuselage a fifth of the way up from its bottom (out
      // beside its curved lower flank the wing is simply meeting the side).
      const fz = FUS(z), fw = halfW(z, fz[2] + (fz[1] - fz[2]) * 0.2);
      for (let x = 0; x <= fw; x += 0.05) {
        const ws = wingSec(x, z);
        if (!ws) continue;
        for (const y of [ws.lo, (ws.lo + ws.hi) / 2]) {
          const f = FUS(z), inBody = y < f[1] && y > f[2] && Math.abs(x) < halfW(z, y);
          // Only what hangs below the body's underside matters (beside it, the wing meets the side).
          if (inBody || y >= f[2] || insideFair(x, y, z)) continue;
          bad++;
          if (!worst || y < worst[1]) worst = [x, y, z];
        }
      }
    }
    if (bad) console.warn(`${ac.id}: the wing shows under the belly at ${bad} points, lowest at (${worst.map((v) => v.toFixed(2)).join(", ")})`);
  }

  SECTION = "tail";
  // ---------------------------------------------------------------- tail
  const F = S.fin;
  const fin = { rootLE: V(0, ...F.rootLE), tipLE: V(0, ...F.tipLE), rootChord: F.rootChord, tipChord: F.tipChord };
  const RF = F.rudder ?? 0.3;
  const FIN = { tex: (q) => q.map((p) => { const t = clamp((p.y - fin.rootLE.y) / (fin.tipLE.y - fin.rootLE.y), 0, 1); return inPlace(OUT, OUT.fin, (lerp(fin.rootLE.z, fin.tipLE.z, t) - p.z) / lerp(fin.rootChord, fin.tipChord, t), 1 - t); }) };
  const fine = (cut) => [0, 0.15, 0.3, 0.45, 0.6, 0.75, 0.9, 1].map((t) => ({ t, cut }));
  add("body", part(surface({ rootLE: fin.rootLE, tipLE: fin.tipLE, rootChord: fin.rootChord, tipChord: fin.tipChord, thickness: F.thickness ?? 0.11, camber: 0, up: V(1, 0, 0), stations: fine(1 - RF) }), MAT.paint, cWhite, FIN));
  {
    const a = fin.rootLE.clone().add(V(0, 0.1, -(1 - RF) * fin.rootChord)), b = fin.tipLE.clone().add(V(0, -0.04, -(1 - RF) * fin.tipChord));
    const cs = controlSurface(a, b, RF * fin.rootChord, RF * fin.tipChord, 0.07);
    nodes.rudder = { parts: [part(cs.geo, MAT.paint, cWhite, FIN)], translation: cs.translation, rotation: cs.rotation };
  }
  // The fin's foot: carries it down into the hull along its whole length (and under the rudder).
  {
    const hz = fin.rootLE.z - (1 - RF) * fin.rootChord, dy = fin.tipLE.y - fin.rootLE.y, dz = fin.rootLE.z - (1 - RF) * fin.rootChord - (fin.tipLE.z - (1 - RF) * fin.tipChord), ry = fin.rootLE.y;
    const half = (c) => (F.thickness ?? 0.11) * 5 * fin.rootChord * (0.2969 * Math.sqrt(c) - 0.126 * c - 0.3516 * c * c + 0.2843 * c ** 3 - 0.1036 * c ** 4);
    const topAt = (z) => (z >= hz ? ry + 0.02 : ry + 0.1 - (hz - z) * (dz / dy) - 0.02), hullTop = (z) => (z > Z_TAIL ? FUS(z)[1] - 0.05 : 1e3), rows = [];
    for (let i = 0; i <= 40; i++) {
      const z = fin.rootLE.z - (i / 40) * fin.rootChord, t = topAt(z), b = Math.min(hullTop(z), t - 0.004), w = Math.max(0.006, half(Math.min(0.999, i / 40)) * (z < hz ? 0.92 : 1));
      if (hullTop(z) > 100) break;
      rows.push([V(w, t, z), V(w * 1.05, b, z), V(-w * 1.05, b, z), V(-w, t, z)]);
    }
    if (rows.length > 2) add("body", Object.assign(part(kit.faceted(loft(rows)), MAT.paint, cWhite, FIN), { foot: true }));
  }
  const finLE = (z) => fin.rootLE.y + ((fin.rootLE.z - z) / (fin.rootLE.z - fin.tipLE.z)) * (fin.tipLE.y - fin.rootLE.y);
  if (S.dorsal) {
    const { z0: Z0, z1: Z1, ze: ZE, width = 0.2 } = S.dorsal, rings = [];
    for (let i = 0; i <= 14; i++) {
      const z = lerp(Z0, ZE, i / 14);
      const s = Math.min(1, (Z0 - z) / (Z0 - Z1));
      const top = FUS(z)[1];
      let apex = top + 0.01 + s ** 1.6 * (finLE(Z1) - FUS(Z1)[1]);
      if (z < Z1) apex = finLE(z) - 0.08;
      let wb = 0.05 + width * Math.sqrt(s);
      if (z < Z1) wb = lerp(wb, 0.04, (Z1 - z) / (Z1 - ZE));
      const ring = [];
      for (let k = 0; k <= 8; k++) { const t = k / 8; ring.push(V(wb * (1 - t) ** 2.2, lerp(top - 0.04, apex, t), z)); }
      for (let k = 7; k >= 0; k--) ring.push(V(-ring[k].x, ring[k].y, z));
      ring.push(V(0, top - 0.12, z));
      rings.push(ring);
    }
    // (Painted as the fin is at its foot, further forward as the hull under it.)
    add("body", part(smooth(loft(rings)), MAT.paint, C(LV.dorsal ?? LV.finFoot ?? ac.livery[LV.fin.colour] ?? LV.fin.colour)));
  }
  if (S.strakes) for (const side of [1, -1]) {
    const { z0, z1 } = S.strakes, y0 = (z) => FUS(z)[2] + 0.03;
    const rootLE = V(side * 0.06, y0(z0), z0), tipLE = V(side * 0.3, y0(z0) - 0.22, z0 - 0.45);
    add("body", part(surface({ rootLE, tipLE, rootChord: z0 - z1, tipChord: 0.42, thickness: 0.06, camber: 0, up: V(Math.cos(0.5), side * Math.sin(0.5), 0).multiplyScalar(side), stations: [{ t: 0 }, { t: 1 }] }), MAT.paint, C(LV.strake ?? ac.livery.body)));
  }
  // Tailplane: T-tail on top of the fin, cruciform part-way up, or low on the tailcone.
  const HT = { ...S.tailplane }, EF = HT.elevator ?? 0.34;
  if ((HT.rootX ?? 0) > 0.1) { // (in to the fin's side, or there is a gap between them)
    const k = (HT.rootX - 0.1) / (HT.tipX - HT.rootX);
    HT.rootLE += (HT.rootLE - HT.tipLE) * k; HT.root += (HT.root - HT.tip) * k; HT.rootX = 0.1;
  }
  const TAILP = { tex: (q) => q.map((p) => { const t = clamp((Math.abs(p.x) - (HT.rootX ?? 0.05)) / (HT.tipX - (HT.rootX ?? 0.05)), 0, 1); return inPlace(OUT, OUT.tailplane, t, (lerp(HT.rootLE, HT.tipLE, t) - p.z) / lerp(HT.root, HT.tip, t)); }) };
  for (const side of [1, -1]) {
    const rootLE = V(side * (HT.rootX ?? 0.05), HT.y, HT.rootLE), tipLE = V(side * HT.tipX, HT.y + (HT.tipDy ?? -0.04), HT.tipLE);
    add("body", part(surface({ rootLE, tipLE, rootChord: HT.root, tipChord: HT.tip, thickness: 0.1, camber: 0, stations: fine(1 - EF) }), MAT.paint, cWhite, TAILP));
    const a0 = rootLE.clone().add(V(0, 0, -(1 - EF) * HT.root)), b0 = tipLE.clone().add(V(0, 0, -(1 - EF) * HT.tip));
    const [a, b, ca, cb] = side > 0 ? [a0, b0, EF * HT.root, EF * HT.tip] : [b0, a0, EF * HT.tip, EF * HT.root];
    const cs = controlSurface(a, b, ca, cb, 0.05);
    alongside(cs);
    nodes[side > 0 ? "elevL" : "elevR"] = { parts: [part(cs.geo, MAT.paint, cWhite, TAILP)], translation: cs.translation, rotation: cs.rotation };
  }
  const tTail = HT.y > Math.min(finLE(HT.rootLE), fin.tipLE.y) - 0.2 && /* (a tailplane that starts behind the fin's tip too: the Praetor's lost its fairing) */ HT.y > fin.tipLE.y - 0.9; // (not the Falcon's, part-way up)
  if (tTail) {
    // Bullet fairing where the tailplane meets the top of the fin.
    // tailplane.bullet: { r: radius, len, fwd: how far its nose runs ahead of the tailplane root,
    // dy: how far its centre sits above the tailplane (the Challenger's rises well above it) }
    // (big jets have a large rounded "acorn" here, seen as a bump ahead of the fin top).
    const BU = HT.bullet ?? {}, br = (BU.r ?? 0.11) / 0.11;
    const len = BU.len ?? HT.root * 1.5, zb = HT.rootLE + (BU.fwd ?? 0.35);
    add("body", part(lathe([[0.001, 0], [0.06 * br, len * 0.06], [0.1 * br, len * 0.21], [0.11 * br, len * 0.53], [0.09 * br, len * 0.79], [0.04 * br, len * 0.95], [0.001, len]], 18, T(0, HT.y + 0.02 + (BU.dy ?? 0), zb - len)), MAT.paint, C(LV.bullet ?? LV.finTop ?? ac.livery.body)));
    nodes.beacon = { parts: [part(new THREE.SphereGeometry(0.045, 10, 8), MAT.navRed, C("#ffffff"), { noAO: true })], translation: [0, HT.y + 0.03 + (BU.dy ?? 0) + 0.11 * br, zb - len * 0.47] };
  } else {
    const zt = fin.tipLE.z - fin.tipChord * 0.4;
    nodes.beacon = { parts: [part(new THREE.SphereGeometry(0.045, 10, 8), MAT.navRed, C("#ffffff"), { noAO: true })], translation: [0, fin.tipLE.y + 0.04, zt] };
  }
  const bz = S.fus[Math.floor(S.fus.length / 2)][0];
  add("beacon", part(new THREE.SphereGeometry(0.04, 10, 8).applyMatrix4(T(0, FUS(bz)[2] - 0.02 - nodes.beacon.translation[1], bz - nodes.beacon.translation[2])), MAT.navRed, C("#ffffff"), { noAO: true }));
  add("body", part(new THREE.SphereGeometry(0.035, 8, 6).applyMatrix4(T(0, centreY(Z_TAIL + 0.05), Z_TAIL - 0.02)), MAT.white, C("#ffffff"), { noAO: true }));

  SECTION = "engines";
  // ---------------------------------------------------------------- engines
  const nacelleProfile = (r, len) => [[r * 0.64, 0], [r * 0.69, len * 0.02], [r * 0.85, len * 0.16], [r * 0.96, len * 0.4], [r, len * 0.68], [r * 0.99, len * 0.86], [r * 0.92, len * 0.96], [r * 0.85, len * 0.99], [r * 0.78, len]];
  const nacelle = (EX, EY, ZI, LEN, R) => {
    const at = T(EX, EY, ZI - LEN), side = EX < 0 ? -1 : 1;
    const NAC = { tex: (q, c) => { const mid = Math.atan2(side * (c.x - EX), c.y - EY); return q.map((p) => { let a = Math.atan2(side * (p.x - EX), p.y - EY); if (a - mid > Math.PI) a -= 2 * Math.PI; if (a - mid < -Math.PI) a += 2 * Math.PI; return inPlace(OUT, OUT.nacelle, (ZI - p.z) / LEN, 0.5 - (a / Math.PI) * 0.5); }); } };
    const HOT = { tex: (q) => q.map((p) => inPlace(OUT, OUT.hot, 0.5 + Math.atan2(p.x - EX, p.y - EY) / (2 * Math.PI), clamp((ZI - LEN + R * 0.8 - p.z) / (R * 1.2), 0, 1))) };
    add("body", part(lathe(nacelleProfile(R, LEN), 40, at), XMAT.skin, cWhite, NAC));
    // The lip rolls in to the duct, then the duct runs back to the fan.
    add("body", part(lathe([[R * 0.76, LEN * 0.8], [R * 0.735, LEN * 0.9], [R * 0.735, LEN * 0.965], [R * 0.752, LEN * 0.992], [R * 0.78, LEN]], 36, at), MAT.metal, C("#c6cacf"), { spot: "satin" }));
    const zf = ZI - R * 0.62, Rf = R * 0.745;
    add("body", part(new THREE.CircleGeometry(Rf, 40).applyMatrix4(T(EX, EY, zf - R * 0.1)), MAT.dark, C("#ffffff"), { aoStrength: 0.35, tex: (q) => q.map((p) => inPlace(OUT, OUT.fan, 0.5 + (p.x - EX) / (2 * Rf), 0.5 - (p.y - EY) / (2 * Rf))) }));
    // Fan blades: wide, twisted from root to tip.
    const nb = 22, pos = [], idx = [];
    for (let i = 0; i < nb; i++) {
      const a = (i / nb) * Math.PI * 2, b0 = pos.length / 3;
      for (let k = 0; k <= 3; k++) {
        const t = k / 3, r = lerp(R * 0.2, Rf * 0.985, t), w = lerp(0.075, 0.115, t) * R, tw = lerp(0.35, 1.05, t), sweep = 0.16 * t * t;
        for (const sgn of [-1, 1]) { const da = a + sweep + (sgn * w * Math.sin(tw)) / r; pos.push(EX + Math.sin(da) * r, EY + Math.cos(da) * r, zf + sgn * w * Math.cos(tw)); }
        if (k) idx.push(b0 + 2 * k - 2, b0 + 2 * k - 1, b0 + 2 * k, b0 + 2 * k - 1, b0 + 2 * k + 1, b0 + 2 * k);
      }
    }
    const fg = new THREE.BufferGeometry();
    fg.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); fg.setIndex(idx); fg.computeVertexNormals();
    add("body", part(fg, MAT.metal, C("#aab0b7"), { aoStrength: 0.45 }));
    add("body", part(lathe([[0.001, R * 0.5], [R * 0.05, R * 0.47], [R * 0.13, R * 0.32], [R * 0.19, R * 0.14], [R * 0.21, 0]], 18, T(EX, EY, zf - R * 0.02)), MAT.metal, C("#d8dbdf"), { tex: (q) => q.map((p) => inPlace(OUT, OUT.hub, 0.5 + (p.x - EX) / (R * 0.44), 0.5 - (p.y - EY) / (R * 0.44))) }));
    // The exhaust: a heat-stained nozzle showing past the cowl, the dark inside, and the core's cone.
    add("body", part(lathe([[R * 0.565, -R * 0.2], [R * 0.6, 0], [R * 0.655, R * 0.3], [R * 0.66, R * 0.5]], 32, at), MAT.metal, C("#ffffff"), HOT));
    add("body", part(lathe([[R * 0.54, -R * 0.2], [R * 0.57, R * 0.5]], 32, at), MAT.dark, C("#4a4743"), { spot: "black" }));
    add("body", part(new THREE.CircleGeometry(R * 0.57, 28).applyMatrix4(RY(Math.PI)).applyMatrix4(T(EX, EY, ZI - LEN + R * 0.45)), MAT.dark, C("#1d1c1b"), { spot: "black" }));
    add("body", part(lathe([[R * 0.36, 0], [R * 0.3, R * 0.3], [R * 0.17, R * 0.62], [0.001, R * 0.86]], 20, new THREE.Matrix4().makeRotationY(Math.PI).premultiply(T(EX, EY, ZI - LEN + R * 0.5))), MAT.metal, C("#7b736a")));
  };
  for (const E of S.engines ?? []) {
    for (const side of [1, -1]) {
      const EX = side * E.x;
      nacelle(EX, E.y, E.zi, E.len, E.r);
      if (E.mount === "wing") {
        // Over-the-wing pylon (HondaJet): from the wing's top surface up to the nacelle.
        // It is bolted to the wing's main box: its foot starts well ahead of the flap, sunk into the
        // wing, runs back just clear of the flap (which moves down away from it), and it leans aft
        // up into the nacelle. (Standing on the flap's edge it looked ready to snap; owner, 25 Dec.)
        const hingeZ = leAt(E.x) - FCUT * chordAt(E.x), wingTE = leAt(E.x) - chordAt(E.x), z0 = hingeZ + 0.75;
        const rc = z0 - wingTE - 0.12, yw = wingY(E.x) + 0.045, zt = E.zi - 0.22;
        add("body", part(surface({ rootLE: V(EX, yw, z0), tipLE: V(EX, E.y - E.r * 0.75, zt), rootChord: rc, tipChord: E.len * 0.56, thickness: 0.14, camber: 0, up: V(1, 0, 0), stations: [{ t: 0 }, { t: 1 }] }), MAT.paint, C(LV.pylon ?? ac.livery.body)));
      } else {
        const yP = E.y - 0.02;
        add("body", part(surface({ rootLE: V(side * (halfW(E.zi - E.len * 0.47, yP) - 0.08), yP, E.zi - E.len * 0.29), tipLE: V(side * (E.x - E.r * 0.77), yP, E.zi - E.len * 0.32), rootChord: E.len * 0.55, tipChord: E.len * 0.49, thickness: 0.11, camber: 0, stations: [{ t: 0 }, { t: 0.5 }, { t: 1 }] }), MAT.paint, C(LV.pylon ?? ac.livery.body)));
      }
    }
  }
  if (S.centreEngine) {
    // Falcon 8X: the third engine sits in the tail; its intake is an S-duct on top of the fuselage
    // in front of the fin, its exhaust at the very end of the tailcone.
    const CE = S.centreEngine;
    const top = (z) => FUS(z)[1];
    const lipTop = CE.top, rings = [];
    for (let i = 0; i <= 10; i++) {
      const t = i / 10, z = lerp(CE.z0, CE.z1, t);
      const yTop = Math.max(lipTop + (top(CE.z1) - lipTop) * t * t, top(z) + 0.02);
      rings.push(superRing(z, CE.w * (1 - 0.15 * t), yTop, top(z) - 0.35, 2.2, 32));
    }
    add("body", part(smooth(loft(rings, { capStart: false, capEnd: false })), XMAT.skin, cWhite, HULL));
    // The intake opening at the front, and a polished lip round it.
    const yc = (lipTop + top(CE.z0)) / 2 + 0.04, hh = (lipTop - top(CE.z0)) / 2 - 0.03;
    add("body", part(new THREE.CircleGeometry(1, 28).applyMatrix4(new THREE.Matrix4().makeScale(CE.w * 0.82, hh, 1)).applyMatrix4(T(0, yc, CE.z0 - 0.005)), MAT.dark, C("#2a2c2f"), { noAO: true }));
    add("body", part(new THREE.TorusGeometry(1, 0.035, 6, 28).applyMatrix4(new THREE.Matrix4().makeScale(CE.w * 0.86, hh + 0.02, 1)).applyMatrix4(T(0, yc, CE.z0 - 0.01)), MAT.metal, C("#c8ccd1"), { noAO: true }));
    // The tail engine's exhaust: a short metal nozzle out of the blunt end of the tailcone.
    add("body", part(lathe([[CE.nozzle * 1.05, 0], [CE.nozzle, 0.25], [CE.nozzle * 0.92, 0.4]], 24, new THREE.Matrix4().makeRotationY(Math.PI).premultiply(T(0, centreY(Z_TAIL), Z_TAIL + 0.1))), MAT.metal, C("#7d8288")));
    add("body", part(new THREE.CircleGeometry(CE.nozzle * 0.88, 24).applyMatrix4(RY(Math.PI)).applyMatrix4(T(0, centreY(Z_TAIL), Z_TAIL - 0.28)), MAT.dark, C("#26282b"), { noAO: true }));
  }
  if (S.prop) {
    // Turboprop nose: spinner, propeller (spins), the blur disc, exhaust stacks.
    const P = S.prop;
    add("body", part(lathe([[P.spinner, 0], [P.spinner * 0.97, P.spinnerLen * 0.25], [P.spinner * 0.75, P.spinnerLen * 0.6], [P.spinner * 0.35, P.spinnerLen * 0.88], [0.001, P.spinnerLen]], 24, T(0, P.y, P.z)), MAT.paint, C(P.spinnerColour ?? "#ffffff")));
    const parts = [];
    for (let b = 0; b < P.blades; b++) {
      const a = (b / P.blades) * Math.PI * 2;
      const prof = [];
      for (let i = 0; i <= 8; i++) {
        const t = i / 8, r = lerp(P.spinner * 0.8, P.r, t), wdt = lerp(0.2, 0.09, t) * (P.r / 1.3), tw = lerp(0.9, 0.25, t);
        prof.push([V(-wdt / 2 * Math.cos(tw), r, wdt / 2 * Math.sin(tw)), V(wdt / 2 * Math.cos(tw), r, -wdt / 2 * Math.sin(tw)), V(wdt / 2 * Math.cos(tw) + 0.004, r, -wdt / 2 * Math.sin(tw) - 0.012), V(-wdt / 2 * Math.cos(tw) + 0.004, r, wdt / 2 * Math.sin(tw) - 0.012)]);
      }
      const g = loft(prof).applyMatrix4(RZ(a));
      parts.push(part(g, MAT.dark, (p) => (Math.hypot(p.x, p.y) > P.r - 0.12 ? C("#e8e8e8") : C("#26282b"))));
    }
    // (Clear of the engine cover's lip: at 5 cm the twisted blades cut 7 cm into it, seen from the cockpit.)
    nodes.prop = { parts, translation: [0, P.y, P.z + 0.17] };
    nodes.propDisc = { parts: [part(new THREE.RingGeometry(P.spinner, P.r, 48, 2), XMAT.blur, (p) => (Math.hypot(p.x, p.y) > P.r - 0.12 ? C("#d8d8d8") : C("#2a2c30")), { noAO: true, noOcclude: true })], translation: [0, P.y, P.z + 0.18] };
    for (const side of [1, -1]) {
      const zE = P.exhaustZ;
      add("body", part(cylinderBetween(V(side * (halfW(zE, P.y) - 0.03), P.y + 0.05, zE), V(side * (halfW(zE, P.y) + 0.1), P.y + 0.02, zE - 0.22), 0.07, 12), MAT.metal, C("#5a5550")));
    }
  }

  SECTION = "markings";
  // ---------------------------------------------------------------- markings
  const R = S.registration;
  if (R.on === "nacelle") {
    const E = S.engines[0];
    const prof = nacelleProfile(E.r, E.len);
    const nacR = (z) => {
      const u = z - (E.zi - E.len);
      for (let i = 1; i < prof.length; i++) if (u <= prof[i][1]) return lerp(prof[i - 1][0], prof[i][0], (u - prof[i - 1][1]) / (prof[i][1] - prof[i - 1][1]));
      return prof[prof.length - 1][0];
    };
    for (const side of [1, -1]) {
      const onNacelle = (z, y) => E.x + Math.sqrt(Math.max(0, nacR(z) ** 2 - (y - E.y) ** 2));
      for (const b of registration(REGISTRATION, side, onNacelle, E.y, E.zi - E.len * 0.53, R.h ?? 0.19)) add("body", part(b, MAT.paint, C(LV.letters ?? "#22262b"), { noAO: true, noOcclude: true }));
    }
  } else {
    for (const side of [1, -1]) for (const b of registration(REGISTRATION, side, halfW, R.y, R.z, R.h)) add("body", part(b, MAT.paint, C(LV.letters ?? "#22262b"), { noAO: true, noOcclude: true }));
  }
  const doorParts = []; // the door's pieces (built below), in model coordinates
  const seam = (side, pts) => {
    const P3 = pts.map(([z, y]) => ringPt(z, thForY(z, y, side), -0.003));
    for (let i = 0; i < P3.length - 1; i++) add("body", part(cylinderBetween(P3[i], P3[i + 1], 0.004, 5), MAT.dark, cSeam, { noAO: true, noOcclude: true }));
  };
  const rectSeam = (side, z0, z1, y0, y1) => {
    const pts = [];
    for (let k = 0; k <= 6; k++) pts.push([z0, lerp(y0, y1, k / 6)]);
    for (let k = 1; k <= 3; k++) pts.push([lerp(z0, z1, k / 3), y1]);
    for (let k = 1; k <= 6; k++) pts.push([z1, lerp(y1, y0, k / 6)]);
    for (let k = 1; k <= 3; k++) pts.push([lerp(z1, z0, k / 3), y0]);
    seam(side, pts);
  };
  // ---- the airstair door. Hinged along its bottom edge, it swings out and down about the
  // fuselage's axis until its far end rests on the ground (the angle is worked out for each
  // playne from its door's size and sill height). Steps folded inside it swing out level, and a
  // handrail swings up from its rear edge. (Ported from the Phenom 300E's own model.)
  let doorRig = null;
  {
    const w = WIN.find((q) => q.kind === "door");
    const v0 = w.t0 * RV, v1 = w.t1 * RV, zc = (w.z0 + w.z1) / 2;
    const outline = roundRect(w.z0, w.z1, v0, v1, w.r);
    const hinge = ringPt(zc, w.t0, 0.03);
    hinge.z = zc;
    // On the skin's outermost place along the door's lower edge, as a real door's hinge is: turning about its middle,
    // 3 cm inside the skin, one side of the open door's shell went into the hull (the nose tapers there).
    for (let k = 0; k <= 8; k++) { const q = ringPt(lerp(w.z0, w.z1, k / 8), w.t0, 0); hinge.x = Math.max(hinge.x, q.x); hinge.y = Math.min(hinge.y, q.y); }
    const dp = doorParts;
    dp.push(part(hullNormals(onSkin(new THREE.Shape(outline), 0, out)), XMAT.skin, skinColor, HULL));
    dp.push(part(onSkin(new THREE.Shape(outline), LIN, inn), XMAT.fabric, C("#ddd6c8"), INSIDE));
    const ringAt = (pts, inset) => pts.map((q) => ringPt(q.x, q.y / RV, inset));
    dp.push(part(loft([ringAt(outline, 0), ringAt(outline, LIN)], { capStart: false, capEnd: false }), XMAT.fabric, C("#b9b2a5"), INSIDE));
    // Handles: outside, and a grab handle inside.
    const hy = D.y0 + Math.min(0.57, (D.y1 - D.y0) * 0.4), gy = lerp(D.y0, D.y1, 0.62);
    dp.push(part(new THREE.BoxGeometry(0.02, 0.03, 0.14).applyMatrix4(T(halfW(D.z0 + 0.1, hy) + 0.008, hy, D.z0 + 0.12)), MAT.metal, cMetal));
    dp.push(part(new THREE.BoxGeometry(0.03, 0.025, 0.16).applyMatrix4(T(halfW(zc, gy) - LIN - 0.02, gy, zc)), MAT.metal, cMetal, INSIDE));
    for (const pt of dp) pt.geo.applyMatrix4(T(-hinge.x, -hinge.y, -hinge.z));
    nodes.door = { parts: dp, translation: [hinge.x, hinge.y, hinge.z], moving: true };

    // Rotations in the plane across the fuselage (x, y), about its axis (z).
    const rot = (p, deg) => { const a = (deg * Math.PI) / 180, c = Math.cos(a), sn = Math.sin(a); return [p[0] * c - p[1] * sn, p[0] * sn + p[1] * c]; };
    const ang = (v) => (Math.atan2(v[1], v[0]) * 180) / Math.PI;
    /** A point on the door's inner face at height y (before the door moves), relative to the hinge. */
    const face = (y, inset = LIN + 0.004) => { const q = ringPt(zc, thForY(zc, y, 1), inset); return [q.x - hinge.x, q.y - hinge.y]; };
    // Open: the stairs run straight from the sill to the ground, no steeper than a real airstair
    // (50 degrees), and the door swings down until it lies just under them. A door too short to
    // reach the ground stops short of it, and the stair frame runs on past its end.
    const ground = -LIFT + 0.04, drop = hinge.y + LIFT, X0 = 0.05;
    const far = (deg, inset) => rot(face(D.y1 - 0.01, inset), deg);
    let lo = -178, hi = -95;
    if (hinge.y + far(lo, 0)[1] > ground) hi = lo;
    else for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (hinge.y + far(m, 0)[1] < ground) lo = m; else hi = m; }
    const rest = far(hi), lie = (Math.atan2(-(rest[1] + 0.1), rest[0] - X0) * 180) / Math.PI;
    const SLOPE = clamp(lie, 38, 50), cs = Math.cos((SLOPE * Math.PI) / 180), sn = Math.sin((SLOPE * Math.PI) / 180);
    // (How far the door's end is below the stair line, square to it.)
    const under = (deg) => { const e = far(deg); return -((e[0] - X0) * sn + e[1] * cs); };
    let OPEN = hi;
    if (lie > 50) { let u = -95, v = hi; for (let i = 0; i < 40; i++) { const m = (u + v) / 2; if (under(m) < 0.12) u = m; else v = m; } OPEN = v; }
    OPEN = +OPEN.toFixed(1);
    const n = clamp(Math.round(drop / 0.215) - 1, 3, 9), rise = drop / (n + 1), run = rise * (cs / sn);
    // (Its back is where the shut stairs' front rail would be in the jets below, and the first seat's headrest or the
    // door's trim behind them: measured with scripts/pilot/rails.py.)
    const SEAT_BACK = { phenom100: 2.505, hondajet: 2.655, pc12: 1.505, global8000: 14.505, challenger3500: 6.845, falcon8x: 9.185 }[ac.id] ?? Infinity, BEHIND = { phenom100: 0.075, challenger3500: 0.065, g700: 0.06, g650er: 0.06, global8000: 0.065 }[ac.id] ?? 0.04;
    const SD = 0.24, ST = 0.03, sz0 = w.z0 + BEHIND, sz1 = Math.min(w.z1 - ({ g650er: 0.09, g700: 0.09, praetor600: 0.07 }[ac.id] ?? 0.04), S.cockpit.panelZ - 1.01, SEAT_BACK), SWD = sz1 - sz0, sm = (sz0 + sz1) / 2;
    // (Folded away behind the shut door, they must clear the left pilot's head and arm: where that seat is beside the
    // door's front edge, the stairs are a little narrower, and toward the tail.)
    // The stairs, as real ones are: solid pieces that fold, stowed on the inside of the door. The treads lie flat against
    // the frame and swing out level, the handrails lie across the treads and swing up, and where the stairs are longer
    // than the door, their lower part is folded back over the rest and swings out. Everything is modelled here as it
    // is when open, each piece about its own pivot, and saved in the model as it is stowed; `folds` says how it opens.
    // Stair space: u down the slope from the sill, n square to it (up), z along the fuselage.
    const len = drop / sn, at2 = (u, n = 0) => [X0 + u * cs + n * sn, -u * sn + n * cs];
    const doorLen = Math.hypot(...face(D.y1 - 0.01)), HR = 0.84, rz = SWD / 2 - 0.012 + (ac.id === "phenom100" ? 0.006 : 0);
    const xTop = Math.max(0.14, halfW(zc, D.y0 + HR) - hinge.x + 0.07), tTop = (xTop - X0) / cs, back = Math.max(0, 0.1 + HR - tTop);
    // (Stowed, the rails end inside the door: `back` is how far their feet slide along it to clear the sill.)
    const room = doorLen - 0.08 - back, tBot = Math.min(len - 0.1, room + 0.5, room + HR);
    const ts = Array.from({ length: n }, (_, k) => ((k + 1) * rise) / sn);
    // The joint: between two treads, inside the door's length.
    let joint = null;
    if (len > doorLen) for (let k = 0; k < n - 1; k++) { const u = (ts[k] + ts[k + 1]) / 2 + 0.02; if (u <= doorLen - 0.02) joint = u; }
    const SM = new THREE.Matrix4().makeBasis(V(cs, -sn, 0), V(sn, cs, 0), V(0, 0, 1)).setPosition(X0, 0, sm - zc);
    const deg2 = Math.PI / 180, folds = [], NR0 = 0.022, NJ = 0.045; // (NR0: the rails' pivots above the stair line; NJ: the joint's)
    const inv = (m) => m.clone().invert(), shift = (u, nn, z) => new THREE.Matrix4().makeTranslation(u, nn, z);
    const turnZ = (a) => new THREE.Matrix4().makeRotationZ(a * deg2), turnX = (a) => new THREE.Matrix4().makeRotationX(a * deg2);
    const ride = new THREE.Matrix4().makeRotationZ(-OPEN * deg2).multiply(SM); // stair space, seen from the door
    const pose = (m) => { const t = V(), q = new THREE.Quaternion(), k = V(); m.decompose(t, q, k); return { translation: t.toArray(), rotation: q.toArray() }; };
    /** A solid piece: its parts in stair space, its frame there (`at`), its parent's frame, and the turn that opens it. */
    const piece = (name, parent, parentAt, at, axis, deg, when, parts, slide = 0) => {
      const stow = (axis === "z" ? turnZ(-deg) : turnX(-deg)).multiply(shift(slide, 0, 0)), local = inv(parentAt).multiply(at);
      for (const pt of parts) { pt.geo.applyMatrix4(inv(at)); pt.noAO = pt.noOcclude = true; } // (no baked shadows: they would be those of the folded pile)
      nodes[name] = { parts, ...pose(local.multiply(stow)), parent, moving: true };
      folds.push({ node: name, axis, deg, when, ...(slide ? { slide: -slide } : {}), stow: true });
    };
    const beam = (u0, u1, h, th, z) => new THREE.BoxGeometry(u1 - u0, h, th).applyMatrix4(shift((u0 + u1) / 2, -0.03, z));
    // (The lower part is narrower, to fold back between the handrails of the upper one.)
    const SWL = SWD - 0.08;
    const plates = (u0, u1, wide = SWD) => [-1, 1].map((sd) => part(beam(u0, u1, 0.08, 0.022, sd * (wide / 2 - 0.011)), MAT.metal, C("#b9bec4")));
    const treadAt = (u, wide) => { // (level in the world: turned back by the slope in stair space)
      const m = shift(u, 0, 0).multiply(turnZ(SLOPE)), at = (x, y, z) => m.clone().multiply(shift(x, y, z));
      return [part(new THREE.BoxGeometry(SD, ST, wide).applyMatrix4(at(0.02, -ST / 2, 0)), MAT.metal, C("#4b5056")), part(new THREE.BoxGeometry(0.022, ST + 0.006, wide).applyMatrix4(at(0.129, -ST / 2, 0)), MAT.metal, C("#d9b640"))];
    };
    const I = new THREE.Matrix4();
    // Handrails: posts that turn on their feet and carry the rails down with them, always parallel to the stairs, until
    // all of it lies along the frame's edges, toward the sill (a parallel link, as on real ones). They used to turn
    // inward across the treads: taller than the stairs are wide, they went through each other and, on the small
    // jets, the door's frame (owner, 25 Dec; scripts/pilot/rails.py measures it). Both sides move as one.
    // (The HondaJet's door has one, as its maker describes: "folding handrail". On its rear edge: the pilot's seat is at the other.)
    const SIDES = ac.id === "hondajet" ? [-1] : [-1, 1];
    const upAt = (u, h) => V(u - sn * HR * h, NR0 + cs * HR * h, 0), both = (f) => SIDES.map((sd) => part(f(V(0, 0, sd * rz)), MAT.metal, cMetal));
    const rails = (parent, at, u0, u1, posts, when) => {
      const down = -(90 - SLOPE), feet = posts.map((u) => shift(u, NR0, 0));
      // (The posts stand on shoes that slide along the frame.)
      piece("doorShoes", parent, at, I, "z", 0, when, posts.flatMap((u) => both((z) => new THREE.BoxGeometry(0.05, 0.02, 0.022).applyMatrix4(shift(u, 0.018, z.z)))), back);
      posts.forEach((u, k) => piece(`doorPost${k + 1}`, "doorShoes", I, feet[k], "z", down, when, both((z) => cylinderBetween(upAt(u, 0).add(z), upAt(u, 1).add(z), 0.012, 8))));
      const line = (name, a, b, h, r, off = 0) => piece(name, "doorPost1", feet[0], shift(...upAt(posts[0], h).toArray()), "z", -down, when, both((z) => cylinderBetween(upAt(a, h).add(z).setZ(z.z - Math.sign(z.z) * off), upAt(b, h).add(z).setZ(z.z - Math.sign(z.z) * off), r, 10)));
      line("doorRail", u0, u1, 1, 0.017);
      line("doorRailMid", posts[0], posts[posts.length - 1], 0.5, 0.009, -0.027); // (on the outer side of the posts: the rail passes it as they fold)
    };
    const steps = [], uEnd = joint ?? len - 0.03, mainFrame = I;
    // (The Phenom 100's starts further down: its thick, narrow door frame is in the way of the top of it.)
    nodes.doorStair = { parts: plates(ac.id === "phenom100" ? 0.11 : /^g[67]/.test(ac.id) ? 0.07 : 0.02, uEnd), ...pose(ride), parent: "door", moving: true };
    for (const pt of nodes.doorStair.parts) pt.noAO = pt.noOcclude = true;
    folds.push({ node: "doorStair", axis: "z", deg: 0, stow: true });
    const lowAt = joint === null ? null : shift(joint, NJ, 0);
    if (lowAt) {
      const hinges = [-1, 1].map((sd) => part(new THREE.BoxGeometry(0.05, NJ + 0.05, 0.014).applyMatrix4(shift(joint + 0.028, NJ / 2, sd * (SWL / 2 - 0.014))), MAT.metal, C("#8e949b")));
      piece("doorStairLow", "doorStair", mainFrame, lowAt, "z", -178, [0.34, 0.9], [...plates(joint + 0.004, len - 0.03, SWL), ...hinges]);
    }
    ts.forEach((u, k) => {
      const low = joint !== null && u > joint, x = at2(u)[0], y = at2(u)[1];
      piece(`doorTread${k + 1}`, low ? "doorStairLow" : "doorStair", low ? lowAt : mainFrame, shift(u, 0, 0), "z", SLOPE, low ? [0.72, 0.98] : [0.3, 0.85], treadAt(u, low ? SWL - 0.044 : SWD - 0.06));
      steps.push({ x: [+(hinge.x + x - 0.1).toFixed(3), +(hinge.x + x - 0.1 + SD).toFixed(3)], y: +(hinge.y + y).toFixed(3) });
    });
    const top = at2(tTop, NR0), bot = at2(tBot, NR0);
    // (One rail a side, on the upper part: it reaches out over the lower one.)
    const last = Math.min(tBot - 0.02, uEnd - 0.04, room) - (ac.id === "hondajet" ? 0.07 : 0);
    rails("doorStair", mainFrame, tTop, tBot, [tTop + 0.04, (tTop + last) / 2, last], joint === null ? [0.55, 1] : [0.72, 1]);
    // How far in the folded stairs reach, with the door shut (people keep clear of them).
    let stowed = Infinity;
    const pokes = {};
    const worldOf = (nm) => { const q = nodes[nm], m = new THREE.Matrix4().compose(V(...q.translation), new THREE.Quaternion(...(q.rotation ?? [0, 0, 0, 1])), V(1, 1, 1)); return q.parent ? worldOf(q.parent).multiply(m) : m; };
    for (const f of folds) { const m = worldOf(f.node); for (const pt of nodes[f.node].parts) { const P = pt.geo.attributes.position; for (let i = 0; i < P.count; i++) { const q = V().fromBufferAttribute(P, i).applyMatrix4(m); stowed = Math.min(stowed, q.x); if (process.env.KIT_FOLDS) { const o = q.x - (halfW(q.z, q.y, 0) || 0) + 0.02; if (o > (pokes[f.node]?.[0] ?? 0)) pokes[f.node] = [+o.toFixed(3), +(q.y - D.y1).toFixed(2)]; } } } }
    if (process.env.KIT_FOLDS) console.log(`POKES ${ac.id} ${JSON.stringify(pokes)}`); // (stowed pieces through the skin)
    const rail = { ...(SIDES.length === 1 ? { one: true } : {}), z: [+(sm - rz).toFixed(3), +(sm + rz).toFixed(3)], from: [+(hinge.x + top[0]).toFixed(3), +(hinge.y + top[1] + HR).toFixed(3)], to: [+(hinge.x + bot[0]).toFixed(3), +(hinge.y + bot[1] + HR).toFixed(3)] };
    if (process.env.KIT_CABIN) console.log(`STAIR ${ac.id} slope ${SLOPE.toFixed(0)} door ${OPEN} treads ${n} rise ${rise.toFixed(3)} run ${run.toFixed(3)} width ${SWD.toFixed(2)} stairs ${len.toFixed(2)} door ${doorLen.toFixed(2)} joint ${joint?.toFixed(2)}`);
    if (process.env.KIT_FOLDS) console.log(`FOLDS ${JSON.stringify([{ node: "door", axis: "z", deg: OPEN }, ...folds])}`); // (for tools/preview-door.cjs)
    if (process.env.KIT_FOLDS) console.log(`HINGE ${hinge.x} ${hinge.y} ${hinge.z} ${-LIFT}`);
    doorRig = { hinge: [hinge.x, hinge.y, hinge.z], z: [w.z0, w.z1], open: OPEN, steps, rail, folds, stowed: +stowed.toFixed(3) };
  }
  // The picture of the skin is shared by both sides, with the left's windows painted on it: a
  // window only the right side has gets its polished rim and dark seal as thin rings.
  for (const w of WIN) {
    if (w.kind !== "cabin" || w.t0 < Math.PI / 2) continue;
    if (WIN.some((q) => q.kind === "cabin" && q.t0 < Math.PI / 2 && Math.abs(q.z0 - w.z0) < 0.02)) continue;
    const at = (g) => roundRect(w.z0 - g, w.z1 + g, w.t0 * RV - g, w.t1 * RV + g, w.r + g);
    for (const [g0, g1, lift, mat, col] of [[0.006, 0.034, -0.002, MAT.metal, "#d3d6da"], [-0.002, 0.008, -0.003, MAT.dark, "#242629"]]) {
      const ring = (g) => at(g).map((q) => ringPt(q.x, q.y / RV, lift));
      add("body", part(loft([ring(g1), ring(g0)], { capStart: false, capEnd: false }), mat, C(col), { noAO: true, noOcclude: true }));
    }
  }
  for (const ex of S.exits ?? []) rectSeam(ex.side, ex.z0, ex.z1, ex.y0, ex.y1);
  // Blade antennas: swept and thin, on the crown, and one under the belly.
  const bladeAt = (y, z, h, up) => add("body", part(surface({ rootLE: V(0, y - up * 0.02, z + 0.11), tipLE: V(0, y + up * h, z - 0.02), rootChord: 0.22, tipChord: 0.1, thickness: 0.1, camber: 0, up: V(1, 0, 0), stations: [{ t: 0 }, { t: 1 }] }), MAT.paint, C("#e9eaeb")));
  for (const [z, h] of S.antennas ?? []) bladeAt(FUS(z)[1], z, h, 1);
  { const z = S.lining.z0 - 1.6; if (!fairSec(z)) bladeAt(FUS(z)[2], z, 0.16, -1); }
  // Static wicks along the trailing edges (thin black whiskers that let electricity off).
  const wick = (x, y, z, l = 0.12) => add("body", part(cylinderBetween(V(x, y, z + 0.02), V(x, y - 0.004, z - l), 0.004, 4), MAT.dark, cBlack, { noAO: true, noOcclude: true }));
  for (const side of [1, -1]) {
    for (const f of [0.8, 0.88, 0.96]) { const x = XT * f; if (x < AIL[1]) continue; wick(side * x, wingY(x), leAt(x) - chordAt(x)); }
// (The tailplane's go on its elevators, further down.)
  }
  if (S.pitot) for (const side of [1, -1]) { const [z, y] = S.pitot; add("body", part(cylinderBetween(V(side * halfW(z, y), y, z), V(side * (halfW(z, y) + 0.09), y, z + 0.12), 0.01, 6), MAT.metal, cMetal)); }

  SECTION = "gear";
  // ---------------------------------------------------------------- landing gear
  const tyre = (Rr, w) => {
    const prof = [[Rr * 0.55, -w / 2], [Rr * 0.86, -w / 2], [Rr * 0.97, -w * 0.36], [Rr, -w * 0.15], [Rr, w * 0.15], [Rr * 0.97, w * 0.36], [Rr * 0.86, w / 2], [Rr * 0.55, w / 2]];
    return new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 28).applyMatrix4(RZ(-Math.PI / 2));
  };
  const wheelParts = (Rr, w, offsets = [0]) => {
    const parts = [];
    for (const ox of offsets) {
      parts.push(part(tyre(Rr, w).applyMatrix4(T(ox, 0, 0)), MAT.rubber, cTyre), part(new THREE.CylinderGeometry(Rr * 0.56, Rr * 0.56, w * 0.86, 22).applyMatrix4(RZ(-Math.PI / 2)).applyMatrix4(T(ox, 0, 0)), MAT.metal, C("#c5c9ce")));
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        for (const sx of [-1, 1]) parts.push(part(new THREE.CylinderGeometry(Rr * 0.08, Rr * 0.08, 0.02, 8).applyMatrix4(RZ(-Math.PI / 2)).applyMatrix4(T(ox + sx * w * 0.44, Math.cos(a) * Rr * 0.33, Math.sin(a) * Rr * 0.33)), MAT.dark, cBlack));
      }
    }
    return parts;
  };
  const worldOf = (n) => new THREE.Matrix4().compose(V(...n.translation), new THREE.Quaternion(...n.rotation), V(1, 1, 1));
  const adopt = (parentName, child) => {
    const m = worldOf(nodes[parentName]).invert().multiply(worldOf(child));
    const t = V(0, 0, 0), q = new THREE.Quaternion(), s = V(1, 1, 1);
    m.decompose(t, q, s);
    return { ...child, translation: [t.x, t.y, t.z], rotation: [q.x, q.y, q.z, q.w], parent: parentName, moving: true };
  };
  const G = S.gear;
  // Where a folded wheel can hide: inside the fuselage, the belly fairing or the wing. Points
  // under the playne are "covered" (a wheel well seen from below); anything else is exposed
  // (poking up through the wing or out of the side), which the fold must avoid.
  const fairAt = fairSec;
  const wingHalf = wingSec;
  // Ahead of the windshield the nose is closed: the nose wheel may fold up into it.
  const noseBay = S.windshield.z1 + 0.05;
  const place = (p) => {
    const f = FUS(Math.min(Z_NOSE, Math.max(Z_TAIL, p.z)));
    let inBody = p.y < f[1] && p.y > f[2] && Math.abs(p.x) < halfW(p.z, p.y);
    const fr = fairAt(p.z);
    if (!inBody && fr && p.y < fr.top && p.y > fr.bot) {
      const yc = (fr.top + fr.bot) / 2, hh = (fr.top - fr.bot) / 2;
      if (Math.abs(p.x) < fr.hw * Math.sqrt(Math.max(0, 1 - ((p.y - yc) / hh) ** 2))) return 0;
    }
    if (inBody && p.y > S.floor - 0.04 && p.z < noseBay) return 10; // up in the cabin or cockpit
    if (inBody) return 0;
    const wg = wingHalf(p.x, p.z);
    if (wg && p.y > wg.lo && p.y < wg.hi) return 0;
    if ((wg && p.y <= wg.lo) || (p.y <= f[2] && Math.abs(p.x) < f[0]) || (fr && p.y <= fr.bot && Math.abs(p.x) < fr.hw)) return 1;
    return 10;
  };
  /** How badly a leg folding from u to w (about pivot P) shows: sampled along the swing. */
  const foldScore = (P, pts, u, w) => {
    const axis = u.clone().cross(w).normalize(), ang = Math.acos(Math.max(-1, Math.min(1, u.dot(w))));
    let score = 0;
    for (const [f, wt] of [[0.35, 0.3], [0.7, 0.5], [1, 3]]) {
      const q = new THREE.Quaternion().setFromAxisAngle(axis, ang * f);
      for (const p of pts) score += wt * place(p.clone().sub(P).applyQuaternion(q).add(P));
    }
    return score;
  };
  {
    const MR = G.mainR, MW = G.mainW, gx = G.mainX, gz = G.mainZ ?? 0;
    const dual = G.mainDual ? [-(MW * 0.55), MW * 0.55] : [0];
    // The leg's top (the pivot) is inside the wing: ahead of the thin flap if need be (the leg then
    // leans back a little), and well in through the wing's underside.
    let pz = gz + 0.12;
    const thick = (z) => { const w = wingHalf(gx, z); return w ? w.hi - w.lo : 0; };
    while (thick(gz + 0.12) > 0 && thick(pz) < 0.13 && pz < gz + 0.75) pz += 0.02;
    const wr = wingHalf(gx, pz);
    if (process.env.GEAR_DEBUG === ac.id) console.log(ac.id, "wing at the leg top", wr, "spec pivot", G.pivotY, "forward", +(pz - gz - 0.12).toFixed(2));
    const pivotY = wr ? Math.min(Math.max(G.pivotY, wr.lo + 0.08), wr.hi - (G.legR ?? 0.05) * 0.5 - 0.015) : G.pivotY;
    for (const side of [1, -1]) {
      const name = side > 0 ? "gearL" : "gearR";
      const P = V(side * gx, pivotY, pz), K = V(side * gx, MR - LIFT + 0.13, gz + 0.13), A = V(side * gx, MR - LIFT, gz), Wc = V(side * (gx + (G.mainDual ? 0 : 0.14)), MR - LIFT, gz);
      const u = Wc.clone().sub(P).normalize();
      // Sample the wheel(s) and the leg, then fold inward at whichever angle hides them best.
      const pts = [];
      for (const ox of dual) for (const sx of [-1, 1]) for (let k = 0; k < 12; k++) {
        const a = (k / 12) * Math.PI * 2;
        pts.push(V(Wc.x + ox + (sx * MW) / 2, Wc.y + Math.cos(a) * MR, Wc.z + Math.sin(a) * MR));
      }
      for (let k = 0; k <= 4; k++) pts.push(P.clone().lerp(A, k / 4));
      const dx = side * (gx + 0.07 + (G.mainDual ? MW * 0.9 : 0)), dh = (pivotY - MR + LIFT) * 0.62, dy = (pivotY + MR - LIFT) / 2 + 0.05, dl = 0.15 * (MR / 0.27);
      for (const sy of [-1, 1]) for (const sz of [-1, 1]) pts.push(V(dx, dy + (sy * dh) / 2, gz + 0.13 + sz * dl));
      let w = V(-side, 0.06, 0).normalize(), best = Infinity;
      // ...also leaning forward, so the wheel can tuck into the deep wing box ahead of the flap.
      for (const fwd of [0, 0.15, 0.3, 0.45]) for (let deg = -80; deg <= 25; deg += 2.5) {
        const cand = V(-side * Math.cos(deg * DEG), Math.sin(deg * DEG), fwd).normalize();
        const sc = foldScore(P, pts, u, cand) + Math.abs(deg) * 0.01 + fwd * 0.5;
        if (sc < best) { best = sc; w = cand; }
      }
      const axis = u.clone().cross(w).normalize();
      rig.retractDeg[name] = +((Math.acos(u.dot(w)) * 180) / Math.PI).toFixed(1);
      const legR = G.legR ?? 0.05;
      const parts = [
        part(cylinderBetween(P, K, legR, 12), MAT.metal, C("#c9cdd2")),
        part(cylinderBetween(P.clone().lerp(K, 0.55), K, legR * 0.72, 12), MAT.metal, C("#eef0f2")),
        part(cylinderBetween(K, A, legR * 0.68, 10), MAT.metal, cMetal),
        part(new THREE.BoxGeometry(0.02, (pivotY - MR + LIFT) * 0.62, 0.3 * (MR / 0.27)).applyMatrix4(T(side * (gx + 0.07 + (G.mainDual ? MW * 0.9 : 0)), (pivotY + MR - LIFT) / 2 + 0.05, gz + 0.13)), XMAT.skin, cWing),
      ];
      // (Twin wheels: the door stands clear outside them, on two stays.)
      if (G.mainDual) for (const f of [0.2, 0.62]) parts.push(part(cylinderBetween(P.clone().lerp(A, f), V(side * (gx + 0.07 + MW * 0.9), P.y + (A.y - P.y) * f, gz + 0.05), 0.016, 8), MAT.metal, cMetal));
      if (!G.mainDual) parts.push(part(cylinderBetween(A.clone().add(V(-side * 0.02, 0, 0)), Wc, 0.025, 8), MAT.metal, cMetal));
      else parts.push(part(cylinderBetween(A.clone().add(V(-MW * 1.1, 0, 0)), A.clone().add(V(MW * 1.1, 0, 0)), 0.03, 8), MAT.metal, cMetal));
      nodes[name] = asNode(parts, P, axis, u.clone().negate(), { moving: true });
      const wn = side > 0 ? "wheelL" : "wheelR";
      nodes[wn] = adopt(name, { parts: wheelParts(MR, MW, dual), translation: [Wc.x, Wc.y, Wc.z], rotation: [0, 0, 0, 1] });
      rig.wheelRadius[wn] = MR;
    }
  }
  {
    const NR = G.noseR, NW = G.noseW, nz = G.noseZ, py = G.nosePivotY ?? 0.8;
    const P = V(0, py, nz + 0.05), Wn = V(0, NR - LIFT, nz - 0.02), Fk = NR - LIFT + 0.16;
    const parts = [
      part(cylinderBetween(P, V(0, Fk + 0.06, nz + 0.02), 0.045, 12), MAT.metal, C("#c9cdd2")),
      part(cylinderBetween(V(0, Fk + 0.2, nz + 0.02), V(0, Fk - 0.03, nz), 0.032, 12), MAT.metal, C("#eef0f2")),
      part(cylinderBetween(V(0.1, Fk, nz), V(0.1, Wn.y, Wn.z), 0.022, 8), MAT.metal, cMetal),
      part(cylinderBetween(V(-0.1, Fk, nz), V(-0.1, Wn.y, Wn.z), 0.022, 8), MAT.metal, cMetal),
      part(new THREE.BoxGeometry(0.22, 0.04, 0.07).applyMatrix4(T(0, Fk, nz)), MAT.metal, cMetal),
      part(cylinderBetween(V(0, py - 0.04, nz - 0.4), V(0, Fk + 0.25, nz), 0.02, 8), MAT.metal, cMetal),
      part(new THREE.SphereGeometry(0.045, 10, 8).applyMatrix4(T(0, Fk + 0.3, nz + 0.09)), MAT.white, C("#ffffff"), { noAO: true }),
    ];
    // Folds forward (or back, if that hides it better) about the pivot.
    let nAxis = V(-1, 0, 0), nDeg = G.noseRetract ?? 95;
    if (G.noseRetract === undefined) {
      const pts = [];
      for (const sx of G.noseDual ? [-NW * 1.1, NW * 1.1] : [-NW / 2, NW / 2]) for (let k = 0; k < 12; k++) { const a = (k / 12) * Math.PI * 2; pts.push(V(sx, Wn.y + Math.cos(a) * NR, Wn.z + Math.sin(a) * NR)); }
      const down = Wn.clone().sub(P).normalize();
      let best = Infinity;
      for (const dirSign of [1, -1]) for (let d = 70; d <= 115; d += 2.5) {
        const ax = V(-dirSign, 0, 0);
        const w = down.clone().applyQuaternion(new THREE.Quaternion().setFromAxisAngle(ax, d * DEG));
        const sc = foldScore(P, pts, down, w) + Math.abs(d - 95) * 0.01 + (dirSign < 0 ? 0.05 : 0);
        if (sc < best) { best = sc; nAxis = ax; nDeg = d; }
      }
    }
    nodes.gearN = asNode(parts, P, nAxis, nAxis.x < 0 ? V(0, 1, 0) : V(0, -1, 0), { moving: true });
    rig.retractDeg.gearN = nDeg;
    nodes.wheelN = adopt("gearN", { parts: wheelParts(NR, NW, G.noseDual ? [-NW * 0.6, NW * 0.6] : [0]), translation: [Wn.x, Wn.y, Wn.z], rotation: [0, 0, 0, 1] });
    rig.wheelRadius.wheelN = NR;
    const doors = [];
    for (const side of [1, -1]) doors.push(part(new THREE.BoxGeometry(0.015, 0.3, 0.72).applyMatrix4(new THREE.Matrix4().compose(V(side * 0.15, FUS(nz)[2] - 0.1, nz + 0.15), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, side * 0.12)), V(1, 1, 1))), XMAT.skin, cBelly));
    nodes.gearDoors = { parts: doors, moving: true };
  }

  SECTION = "cabin";
  // ---------------------------------------------------------------- inside
  const box = (w, h, d, x, y, z, rx = 0, ry = 0) => new THREE.BoxGeometry(w, h, d).applyMatrix4(new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, 0)), V(1, 1, 1)));
  /**
   * A soft block: rounded edges, and its front (+z) or top (+y) face puffed out by `puff`.
   * userData.pic = the place on the inside picture for that face (stitching and all).
   */
  const soft = (w, h, d, { r = 0.03, puff = 0, face = "z", n = [3, 3], back = true, fine = false } = {}) => {
    const H = { x: w / 2, y: h / 2, z: d / 2 }, R = Math.min(r, H.x * 0.9, H.y * 0.9, H.z * 0.9);
    const line = (hh, k) => { const e = fine ? [0, R * 0.3, R] : [0, R * 0.65] /* (from the very edge: starting just inside it left a slit along every edge) */, a = e.map((x) => x - hh); for (let i = 1; i < k; i++) a.push(-hh + R + ((2 * hh - 2 * R) * i) / k); return [...a, ...e.map((x) => hh - x).reverse()]; };
    const pos = [], idx = [], p = V(0, 0, 0), q = V(0, 0, 0);
    for (const [u, v, w_] of [["x", "y", "z"], ["x", "z", "y"], ["y", "z", "x"]]) for (const s of [1, -1]) {
      const main = w_ === face, us = line(H[u], main && s > 0 ? n[0] : 1), vs = line(H[v], main && s > 0 ? n[1] : 1), b = pos.length / 3;
      if (main && s < 0 && !back) continue;
      for (const a of us) for (const c of vs) {
        p[u] = a; p[v] = c; p[w_] = s * H[w_];
        for (const k of ["x", "y", "z"]) q[k] = clamp(p[k], -(H[k] - R), H[k] - R);
        const o = p.clone().sub(q).normalize().multiplyScalar(R).add(q);
        if (main && s > 0) o[w_] += puff * Math.max(0, 1 - (a / H[u]) ** 4) * Math.max(0, 1 - (c / H[v]) ** 4);
        pos.push(o.x, o.y, o.z);
      }
      for (let i = 0; i + 1 < us.length; i++) for (let j = 0; j + 1 < vs.length; j++) { const a = b + i * vs.length + j, c = a + vs.length; idx.push(a, c, a + 1, a + 1, c, c + 1); }
    }
    let g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
    g = mergeVertices(g, 1e-5);
    const P = g.attributes.position, I = g.index.array, A = V(0, 0, 0), B = V(0, 0, 0), Cc = V(0, 0, 0);
    for (let i = 0; i < I.length; i += 3) { A.fromBufferAttribute(P, I[i]); B.fromBufferAttribute(P, I[i + 1]); Cc.fromBufferAttribute(P, I[i + 2]); const m = A.clone().add(B).add(Cc); if (B.clone().sub(A).cross(Cc.clone().sub(A)).dot(m) < 0) [I[i + 1], I[i + 2]] = [I[i + 2], I[i + 1]]; }
    g.computeVertexNormals();
    return g;
  };
  const pad = (w, h, d, m, r = 0.03) => soft(w, h, d, { r }).applyMatrix4(m);
  const at = (x, y, z, rx = 0, ry = 0) => new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, 0, "YXZ")), V(1, 1, 1));

  const CK = S.cockpit, PZ = CK.panelZ, CX = CK.seatX;
  // The cabin floor runs from the cockpit bulkhead back until the belly starts to rise into it.
  // ...and while the hull is still wide enough at floor level for the aisle.
  const aisleHalf = S.cabin.aisleHalf ?? 0.38;
  const wide = (z) => halfW(z, AISLE - 0.04) - LIN > aisleHalf + 0.05;
  let floorEnd = S.cabin.lavZ;
  while (!wide(floorEnd) && floorEnd < CK.bulkheadZ - 1) floorEnd += 0.05;
  while (floorEnd > Z_LIN1 + 0.05 && FUS(floorEnd - 0.05)[2] < AISLE - 0.22 && wide(floorEnd - 0.05)) floorEnd -= 0.05;
  const cabinLen = CK.bulkheadZ - floorEnd, cabinMid = (CK.bulkheadZ + floorEnd) / 2;
  const floorHalf = Math.min(halfW(cabinMid, AISLE - 0.02), halfW(CK.bulkheadZ, AISLE - 0.02), halfW(floorEnd, AISLE - 0.02), halfW(floorEnd, LEDGE)) - LIN;
  // Floors: cockpit, the aisle, and raised side ledges (where the cabin has a dropped aisle).
  // The doorway: the floor stops short of the sill, with a step (or two) down to it, so there is
  // somewhere to put your feet. (A dropped aisle runs straight out to the door.)
  const DROP = AISLE - D.y0, HX = doorRig.hinge[0], WELLN = DROP > 0.45 ? 2 : DROP > 0.05 ? 1 : 0, WD = Math.min(0.24, (HX - 0.16) / Math.max(1, WELLN));
  const WZ0 = D.z0 + 0.035, WZ1 = D.z1 - 0.035, WELLX = WELLN ? HX - WELLN * WD : Math.min(halfW(D.z0, AISLE - 0.02), halfW(D.z1, AISLE - 0.02)) - LIN;
  /** A floor (or any flat top) with the carpet's or rubber's pattern. */
  const flat = (w, d, x, y, z, colour, tex, step = 0.24) => { const g = new THREE.PlaneGeometry(w, d, Math.ceil(w / step), Math.ceil(d / step)).applyMatrix4(new THREE.Matrix4().makeRotationX(-Math.PI / 2)).applyMatrix4(T(x, y, z)); add("body", laid(g, colour, tex)); };
  /** A floor area with the doorway's step well (from x = edge outward) left out of it. */
  const floor = (w, d, x, y, z, colour, tex, step, edge = WELLX) => {
    const x0 = x - w / 2, x1 = x + w / 2, z0 = z - d / 2, z1 = z + d / 2, a = Math.max(z0, WZ0), b = Math.min(z1, WZ1);
    if (x1 <= edge + 0.002 || b <= a + 0.002) return void flat(w, d, x, y, z, colour, tex, step);
    for (const [p, q, u, v] of [[x0, x1, z0, a], [x0, Math.max(x0, edge), a, b], [x0, x1, b, z1]]) if (q - p > 0.004 && v - u > 0.004) flat(q - p, v - u, (p + q) / 2, y, (u + v) / 2, colour, tex, step);
  };
  // (A raised cockpit floor, on the big Gulfstreams, starts past the doorway: up to it the cabin's goes on.)
  const RAISED = (CK.floorDrop ?? 0.03) < 0, CF0 = RAISED ? CK.bulkheadZ + 0.575 : CK.bulkheadZ;
  if (RAISED) floor(2 * (Math.min(halfW(CF0, AISLE - 0.02), halfW(CK.bulkheadZ, AISLE - 0.02)) - 0.1), CF0 - CK.bulkheadZ + 0.02, 0, AISLE, (CF0 + CK.bulkheadZ) / 2, cCarpet, CARPET);
  { const fy = LEDGE - (CK.floorDrop ?? 0.03) - 0.02, w = 2 * (Math.min(halfW(PZ, fy - 0.02), halfW(CK.bulkheadZ - 0.05, fy - 0.02)) - 0.1); floor(w, PZ - CF0, 0, fy + 0.021, (PZ + CF0) / 2, C("#8d9094"), RUBBER, 0.14); const z1 = clamp(WZ1, CF0, PZ), h = w / 2, e = Math.min(h, WELLX); for (const [a, b, c, d] of [[-h, h, z1, PZ], [-h, e, CF0, z1]]) if (d - c > 0.004) add("body", part(box(b - a, 0.04, d - c, (a + b) / 2, fy, (c + d) / 2), MAT.dark, C("#2a2c2f"), INSIDE)); }
  floor(2 * aisleHalf, cabinLen, 0, AISLE, cabinMid, cCarpet, CARPET);
  {
    const zm = (WZ0 + WZ1) / 2, zw = WZ1 - WZ0;
    if (WELLN) for (let i = 0; i < WELLN; i++) {
      const y = AISLE - (DROP * (i + 1)) / WELLN, up = DROP / WELLN, x0 = WELLX + i * WD, out = i === WELLN - 1 ? 0.012 : 0;
      flat(WD + out, zw, x0 + (WD + out) / 2, y, zm, cCock, RUBBER);
      add("body", part(box(0.014, up, zw, x0 - 0.007, y + up / 2 - 0.004, zm), XMAT.wood, cWood, INSIDE)); // the riser, and a bright edge on it
      add("body", part(box(0.022, 0.012, zw, x0 - 0.009, y + up - 0.005, zm), MAT.metal, cMetal, INSIDE));
      for (const z of [WZ0 - 0.006, WZ1 + 0.006]) add("body", part(box(WD + out, y < AISLE ? AISLE - y : 0.01, 0.012, x0 + (WD + out) / 2, (AISLE + y) / 2 - 0.002, z), XMAT.wood, cWood, INSIDE));
    }
    // (Past a dropped aisle's edge, its floor carries on to the door.)
    if (WELLX > aisleHalf) flat(WELLX - aisleHalf, zw, (WELLX + aisleHalf) / 2, AISLE, zm, cCarpet, CARPET);
  }
  // Where the belly rises before the lav wall (PC-12, Phenom 100) the floor still reaches the
  // wall, narrower (the hull used to show through the gap).
  if (floorEnd > S.cabin.lavZ + 0.02) {
    // (It follows the wall lining all the way: cut square, the hull showed in the two corners beside it.)
    const n = 10, at = (i) => floorEnd + 0.01 + ((S.cabin.lavZ - 0.02 - floorEnd) * i) / n, half = (z) => Math.max(0.12, Math.min(halfW(z, AISLE) - LIN + 0.02, floorHalf + 0.02));
    const g = new THREE.PlaneGeometry(1, 1, 4, n), P = g.attributes.position;
    for (let i = 0; i <= n; i++) for (let k = 0; k <= 4; k++) P.setXYZ(i * 5 + k, (k / 2 - 1) * half(at(i)), AISLE, at(i));
    const I = g.index.array, up = (a, b, c) => (P.getZ(b) - P.getZ(a)) * (P.getX(c) - P.getX(a)) - (P.getX(b) - P.getX(a)) * (P.getZ(c) - P.getZ(a));
    for (let i = 0; i < I.length; i += 3) if (up(I[i], I[i + 1], I[i + 2]) < 0) [I[i + 1], I[i + 2]] = [I[i + 2], I[i + 1]];
    g.computeVertexNormals();
    add("body", laid(g, cCarpet, CARPET));
  }
  if (AISLE < LEDGE - 0.01) for (const side of [1, -1]) {
    const w = floorHalf - aisleHalf;
    floor(w, cabinLen, side * (aisleHalf + w / 2), LEDGE, cabinMid, cCarpet, CARPET, undefined, side > 0 ? aisleHalf : 9);
    for (const [z0, z1] of side > 0 ? [[floorEnd, Math.min(WZ0, CK.bulkheadZ)], [Math.max(WZ1, floorEnd), CK.bulkheadZ]] : [[floorEnd, CK.bulkheadZ]]) {
      if (z1 - z0 < 0.01) continue;
      add("body", part(box(0.02, LEDGE - AISLE + 0.01, z1 - z0, side * (aisleHalf + 0.01), (LEDGE + AISLE) / 2 - 0.008, (z0 + z1) / 2), XMAT.wood, cWood, INSIDE));
      add("body", part(box(0.012, 0.012, z1 - z0, side * (aisleHalf + 0.005), LEDGE - 0.005, (z0 + z1) / 2), MAT.metal, cMetal, INSIDE));
    }
    if (side > 0) for (const z of [WZ0 - 0.006, WZ1 + 0.006]) if (z > floorEnd && z < CK.bulkheadZ) add("body", part(box(w, LEDGE - AISLE + 0.01, 0.012, aisleHalf + w / 2, (LEDGE + AISLE) / 2 - 0.008, z), XMAT.wood, cWood, INSIDE));
  } else for (const side of [1, -1]) {
    const w = floorHalf - aisleHalf;
    floor(w, cabinLen, side * (aisleHalf + w / 2), LEDGE, cabinMid, cCarpet, CARPET, undefined, side > 0 ? Math.max(WELLX, aisleHalf) : 9);
  }

  // The step between the cabin's floor and the cockpit's (up or down): closed in front.
  if (!RAISED) {
    const fy = LEDGE - (CK.floorDrop ?? 0.03), z = CK.bulkheadZ + 0.002, wide = halfW(z, Math.min(AISLE, fy)) - LIN + 0.015;
    for (const [x0, x1, y] of [[-aisleHalf, aisleHalf, AISLE], [aisleHalf, wide, LEDGE], [-wide, -aisleHalf, LEDGE]]) {
      if (Math.abs(fy - y) < 0.006 || (x1 > aisleHalf + 0.01 && z > WZ0 && z < WZ1)) continue;
      add("body", part(box(x1 - x0, Math.abs(fy - y) + 0.012, 0.012, (x0 + x1) / 2, (fy + y) / 2 - 0.007, z), XMAT.wood, cWood, INSIDE));
    }
  }
  // The floor is as wide as the cabin is at its narrowest: from there out to the curved wall, a strip
  // that follows it (the outer shell showed in the gap).
  for (const side of [1, -1]) {
    const z0 = floorEnd - 0.01, z1 = CK.bulkheadZ, n = Math.ceil((z1 - z0) / 0.12), half = (z) => Math.max(floorHalf, halfW(z, LEDGE) - LIN + 0.015), pos = [], idx = [];
    for (let i = 0; i <= n; i++) { const z = z0 + ((z1 - z0) * i) / n; pos.push(side * (floorHalf - 0.01), LEDGE - 0.001, z, side * half(z), LEDGE - 0.001, z); }
    for (let i = 0; i < n; i++) {
      const za = z0 + ((z1 - z0) * i) / n, zb = z0 + ((z1 - z0) * (i + 1)) / n;
      if (half(za) + half(zb) < 2 * floorHalf + 0.004 || (side > 0 && zb > WZ0 && za < WZ1)) continue;
      const a = i * 2; idx.push(...(side > 0 ? [a, a + 2, a + 1, a + 1, a + 2, a + 3] : [a, a + 1, a + 2, a + 1, a + 3, a + 2]));
    }
    if (!idx.length) continue;
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    add("body", laid(g, cCarpet, CARPET));
  }

  /** A long rail with rounded edges (width x, height y), in short lengths so its grain repeats. */
  const rail = (w, h, len, r = 0.012) => {
    const s = new THREE.Shape(), a = w / 2, b = h / 2;
    [[-a + r, -b], [a - r, -b], [a, -b + r], [a, b - r], [a - r, b], [-a + r, b], [-a, b - r], [-a, -b + r]].forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y)));
    return new THREE.ExtrudeGeometry(s, { depth: len, bevelEnabled: false, steps: Math.max(1, Math.ceil(len / 0.4)) }).applyMatrix4(T(0, 0, -len / 2));
  };
  const seat = (m, { width = 0.52, cushionY = 0.43, rec = 0.22, backLen = 0.66, colour = cLeather, trim = cLeatherDk, arms = [-1, 1], tuck = false, base = true, crew = false, slim = 0 } = {}) => {
    // The back's own frame: its foot at the hip, up along it, forward out of it.
    const B = at(0, cushionY + 0.02, -0.2, -rec), parts = [], k = crew ? "pseat" : "seat";
    const put = (geo, col, tex, mm) => { const pt = laid(geo, col, tex, { mat: XMAT.leather }); if (mm) pt.geo.applyMatrix4(mm); parts.push(pt); };
    const inB = (x, u, v, rz = 0) => B.clone().multiply(T(x, u, v)).multiply(RZ(rz));
    // (Slim: a narrower back, set 2 cm toward the wall, so that shoulders pass between two of them.)
    const L_ = plainIn("leather"), bl = backLen, bw = slim ? width - 0.045 : width, bx = slim * 0.02;
    put(soft(bw, bl + 0.07, 0.12, { r: 0.045, puff: 0.02, n: [5, 6] }), colour, faceOn(k + "B", "z", bw, bl + 0.07), inB(bx, bl / 2 - 0.025, -0.05));
    for (const sx of [-1, 1]) put(soft(0.075, bl * 0.82, 0.08, { r: 0.036 }), colour, L_, inB(bx + sx * (bw / 2 - 0.036), bl * 0.45, -0.005, sx * -0.03));
    put(soft(width * 0.62, 0.2, crew ? 0.07 : 0.085, { r: 0.036, puff: 0.012, n: [4, 3] }), colour, faceOn("seatC", "z", width * 0.9, 0.3), inB(bx, bl + 0.115, crew ? -0.045 : -0.062));
    put(soft(bw * 0.93, bl * 0.86, 0.03, { r: 0.014 }), trim, L_, inB(bx, bl * 0.47, -0.112));
    // The cushion rolls down at its front edge, under the knees.
    const cu = soft(width, 0.14, 0.5, { r: 0.045, puff: 0.012, face: "y", n: [5, 5] }), P = cu.attributes.position;
    for (let i = 0; i < P.count; i++) { const z = P.getZ(i); if (z > 0.08) P.setY(i, P.getY(i) - 0.055 * ((z - 0.08) / 0.17) ** 2); }
    cu.computeVertexNormals();
    put(cu, colour, faceOn(k + "C", "y", width, 0.5), at(0, cushionY - 0.05, 0.05, -0.05));
    for (const sx of arms) {
      // Tucked: the armrest slides down inside the edge of the cushion, clear of a narrow aisle.
      if (tuck) { put(soft(0.05, 0.03, 0.4, { r: 0.012 }), trim, L_, at(sx * (width / 2 - 0.034), cushionY + 0.03, -0.01)); continue; }
      const ax = sx * (width / 2 + 0.03);
      put(soft(0.075, 0.055, crew ? 0.42 : 0.44, { r: 0.026 }), trim, L_, at(ax, cushionY + 0.208, crew ? -0.04 : 0.01));
      if (crew) put(new THREE.BoxGeometry(0.03, 0.05, 0.12), C("#25272a"), plainIn("dark"), at(ax, cushionY + 0.16, -0.16));
      else { put(soft(0.05, 0.2, 0.36, { r: 0.02 }), colour, L_, at(ax, cushionY + 0.1, -0.02)); put(new THREE.BoxGeometry(0.052, 0.012, 0.362), C("#c9a877"), plainIn("brass"), at(ax, cushionY + 0.176, -0.02)); }
    }
    if (base) { put(soft(0.31, cushionY - 0.12, 0.4, { r: 0.02 }), crew ? C("#2c2e31") : trim, crew ? plainIn("dark") : L_, at(0, (cushionY - 0.12) / 2 + 0.012, 0.02)); put(new THREE.BoxGeometry(ac.id === "pc12" ? 0.27 : 0.33, 0.014, 0.44), cMetal, plainIn("metal"), at(0, 0.007, 0.02)); }
    for (const pt of parts) { pt.geo.applyMatrix4(m); add("body", pt); }
  };
  const inPut = (geo, colour, tex, m, opts) => { const pt = laid(geo, colour, tex, opts); if (m) pt.geo.applyMatrix4(m); add("body", pt); return pt; };
  // Cabin seats: rows of a seat each side (facing forward or aft), tables between facing pairs,
  // a polished side shelf under the windows (the outboard armrest), a divan if the spec has one.
  const CB = S.cabin, SW = CB.seatWidth ?? 0.46;
  const wallAt = (z) => halfW(z, LEDGE + 0.645) - LIN;
  // Seats sit as far out as the hull allows: the cushion tucks in under the side shelf, the
  // narrow base clears the wall at the floor, the back clears it higher up. (That leaves the
  // aisle between them as wide as the real one, even in the small jets.)
  const inside = (y) => halfW(cabinMid, LEDGE + y) - LIN;
  let SX = CB.seatX ?? Math.min(wallAt(cabinMid) - SW / 2 - 0.1, inside(0.45) - SW / 2 - 0.02, inside(1.0) - SW / 2 - 0.04, inside(0.04) - 0.17, inside(0.2) - 0.2);
  // Seat backs as tall as the spec asks, but never through the curved hull near the ceiling:
  // the headrest's outer top corner and the back's outer shoulder keep 2.5 cm from the lining
  // (in the small jets that means a shorter back, as in the real ones).
  const backGap = (bl, z0, dz) => Math.min(...[[SW * 0.33, bl + 0.2], [SW / 2, bl]].map(([hx, u]) => {
    const y = LEDGE + 0.45 + u * Math.cos(0.22) + 0.03, z = z0 + dz * (0.2 + u * Math.sin(0.22));
    return Math.min(halfW(z, y) - LIN - (SX + hx), HEADY - 0.06 - y);
  }));
  // In a roomy cabin, first move the seats a little inboard (keeping a 0.6 m aisle between them).
  if (CB.seatX == null) {
    const need = Math.max(0, ...CB.rows.map((row) => 0.025 - backGap(CB.backLen ?? 0.66, row.z, row.facing === "aft" ? 1 : -1)));
    SX -= Math.min(need, Math.max(0, SX - SW / 2 - 0.3));
  }
  const fitBack = (row) => {
    const dz = row.facing === "aft" ? 1 : -1;
    let bl = CB.backLen ?? 0.66;
    while (bl > 0.42 && backGap(bl, row.z, dz) < 0.025) bl -= 0.01;
    if (process.env.KIT_CABIN) console.log(`SEAT ${ac.id} z ${row.z} backLen ${bl.toFixed(2)} gap ${backGap(bl, row.z, dz).toFixed(3)}`);
    return bl;
  };
  const TUCK = SX - SW / 2 < 0.36; // (a gap of under 0.7 m between the cushions)
  for (const row of CB.rows) {
    const bl = fitBack(row);
    for (const side of [1, -1]) {
      if (row.sides && !row.sides.includes(side)) continue;
      const aft = row.facing === "aft";
      seat(at(side * SX, LEDGE, row.z, 0, aft ? Math.PI : 0), { width: SW, arms: [aft ? side : -side], backLen: bl, tuck: TUCK, slim: SW < 0.42 ? (aft ? -side : side) : 0 });
    }
  }
  for (const tz of CB.tables ?? []) for (const side of [1, -1]) {
    const fore = CB.rows.filter((q) => q.z > tz && q.facing === "aft").map((q) => q.z), aftZ = CB.rows.filter((q) => q.z < tz && q.facing !== "aft").map((q) => q.z);
    const tl = Math.min(0.56, (fore.length && aftZ.length ? Math.min(...fore) - Math.max(...aftZ) : 9) - 0.54); // (room for a tall pilot's knees while sitting down)
    // A polished table on a slim post, with a bright edge.
    inPut(soft(0.4, 0.026, tl, { r: 0.012, face: "y", n: [1, 1] }), cWood, faceOn("wood", "y", 0.42, tl + 0.04, "wood"), at(side * (SX + 0.07), LEDGE + 0.672, tz), { mat: XMAT.wood });
    add("body", part(box(0.404, 0.008, tl + 0.004, side * (SX + 0.07), LEDGE + 0.668, tz), MAT.metal, C("#cdb083"), { ...INSIDE, spot: "brass" }));
    // (The post reaches the wall, all the way up: it hung in the air in the widest cabins.)
    const wallIn = halfW(tz, LEDGE + 0.49) - LIN + 0.012, postIn = Math.min(SX + 0.24, halfW(tz, LEDGE + 0.3) - LIN - 0.03) - 0.0175;
    add("body", part(pad(Math.max(0.035, wallIn - postIn), 0.34, 0.14, at(side * (postIn + Math.max(0.035, wallIn - postIn) / 2), LEDGE + 0.49, tz), 0.014), XMAT.wood, cWood, INSIDE));
  }
  if (CB.divan) {
    const { z0, z1, side } = CB.divan, x = side * (Math.min(wallAt((z0 + z1) / 2), halfW((z0 + z1) / 2, LEDGE + 0.02) - LIN) - 0.36);
    // Three cushions, three backs, two loose pillows and a skirt.
    const n = 3, w = (z1 - z0) / n, F = side > 0 ? -Math.PI / 2 : Math.PI / 2;
    for (let k = 0; k < n; k++) {
      const z = z0 + (k + 0.5) * w;
      inPut(soft(w - 0.004, 0.15, 0.56, { r: 0.045, puff: 0.014, face: "y", n: [4, 4] }), cLeather, faceOn("seatC", "y", w, 0.56), at(x, LEDGE + 0.36, z, 0, F), { mat: XMAT.leather });
      inPut(soft(w - 0.004, 0.46, 0.14, { r: 0.045, puff: 0.018, n: [4, 4] }), cLeather, faceOn("seatB", "z", w, 0.46), at(x + side * 0.185, LEDGE + 0.62, z, -0.12, F), { mat: XMAT.leather });
    }
    // (In the middle, between the two places to sit; a short sofa has no room for one.)
    if (z1 - z0 > 1.4) for (const [z, c] of [[(z0 + z1) / 2, PAL.pillow ?? ac.livery.stripe]]) inPut(soft(0.36, 0.34, 0.11, { r: 0.05, puff: 0.035, n: [4, 4] }), C(c), plainIn("fabric"), at(x + side * 0.05, LEDGE + 0.6, z, -0.3, F));
    add("body", part(box(0.5, 0.28, z1 - z0 - 0.04, x, LEDGE + 0.145, (z0 + z1) / 2), XMAT.leather, cLeatherDk, INSIDE));
    // Across the aisle: a wooden credenza with the cabin's screen on it.
    const s2 = -side, zc = (z0 + z1) / 2, len = Math.min(1.35, z1 - z0 - 0.1);
    if (!CB.rows.some((row) => (!row.sides || row.sides.includes(s2)) && row.z > z0 - 0.35 && row.z < z1 + 0.35)) {
      const wx = Math.min(...[0.03, 0.4, 0.72].flatMap((y) => [halfW(zc - len / 2, LEDGE + y), halfW(zc + len / 2, LEDGE + y)])) - LIN - 0.02, dp = Math.min(0.42, wx - aisleHalf - 0.02), cx = s2 * (wx - dp / 2);
      const F2 = s2 > 0 ? -Math.PI / 2 : Math.PI / 2;
      inPut(new THREE.BoxGeometry(len, 0.7, dp), cWood, faceOn("wood", "z", len, 0.7, "wood"), at(cx, LEDGE + 0.35, zc, 0, F2), { mat: XMAT.wood });
      for (const k of [-1, 0, 1]) { add("body", part(box(0.006, 0.6, 0.004, cx - s2 * (dp / 2 + 0.002), LEDGE + 0.36, zc + (k * len) / 3 + len / 6 * (k === 1 ? 0 : 0)), MAT.dark, cBlack, INSIDE)); add("body", part(box(0.012, 0.1, 0.012, cx - s2 * (dp / 2 + 0.006), LEDGE + 0.45, zc + (k * len) / 3 + 0.05), MAT.metal, C("#cdb083"), { ...INSIDE, spot: "brass" })); }
      inPut(soft(len + 0.02, 0.025, dp + 0.02, { r: 0.01, face: "y", n: [1, 1] }), C("#ffffff"), faceOn("marble", "y", len, dp, "gloss"), at(cx, LEDGE + 0.712, zc, 0, F2));
      const mw = Math.min(0.92, len - 0.2), mh = mw * 0.5625, my = LEDGE + 0.74 + mh / 2 + 0.03, mx = s2 * (Math.min(...[0, mh].flatMap((y) => [halfW(zc - mw / 2, my - mh / 2 + y), halfW(zc + mw / 2, my - mh / 2 + y)])) - LIN - 0.035);
      add("body", part(box(0.03, mh + 0.03, mw + 0.03, mx, my, zc), MAT.dark, C("#0c0d0f"), { ...INSIDE, spot: "gloss" }));
      inPut(new THREE.PlaneGeometry(mw, mh), cOne, faceOn("monitor", "z", mw, mh), at(mx - s2 * 0.017, my, zc, 0, F2), { mat: XMAT.display, noAO: true, noOcclude: true, screen: true });
    }
  }
  for (const side of [1, -1]) {
    // The shelf runs along the cabin wall, stopping at the door (left) and the galley (right),
    // wherever they are (the PC-12's door is at the back).
    const stop = side > 0 ? [D.z0 - 0.1, D.z1 + 0.1] : [CB.galleyZ - 0.32, CB.galleyZ + 0.32];
    const aft = (side > 0 ? D.z1 : CB.galleyZ) < cabinMid;
    let z0 = aft ? stop[1] : Math.max(Z_LIN1 + 0.68, floorEnd + 0.2), z1 = aft ? CK.bulkheadZ - 0.3 : stop[0];
    if (z1 - z0 < 0.3) continue;
    const wallX = wallAt(cabinMid);
    while (z1 - z0 > 0.5 && wallAt(z0) + LIN < wallX + 0.03) z0 += 0.05; // (it stops before the tapering tail)
    inPut(rail(0.13, 0.045, z1 - z0, 0.014), cWood, WOODZ, T(side * (wallX - 0.05), LEDGE + 0.645, (z0 + z1) / 2), { mat: XMAT.wood });
    add("body", part(box(0.006, 0.012, z1 - z0 - 0.02, side * (wallX - 0.118), LEDGE + 0.645, (z0 + z1) / 2), MAT.metal, C("#cdb083"), { ...INSIDE, spot: "brass" }));
    inPut(rail(0.02, 0.09, z1 - z0 - 0.02, 0.004), cLeatherDk, plainIn("leather"), T(side * (wallX - 0.1), LEDGE + 0.585, (z0 + z1) / 2), { mat: XMAT.leather });
  }
  {
    const zc = cabinMid, len = cabinLen - 0.9, yTop = HEADY;
    if (HEADY < TOP - LIN - 0.02) {
      // The headliner: a flat panel across the cabin, in short lengths that follow the hull,
      // with a light cove along each edge.
      const z0 = floorEnd + 0.02, z1 = CK.bulkheadZ - 0.02, n = Math.ceil((z1 - z0) / 0.2), hws = [];
      for (let k = 0; k <= n; k++) { const z = z0 + ((z1 - z0) * k) / n; hws.push([z, Math.min(halfW(z, HEADY), halfW(z, HEADY + 0.03)) - LIN + 0.01]); }
      const band = (a, b, y, mat, colour, opts) => {
        const pos = [], idx = [];
        hws.forEach(([z, w], k) => { pos.push(a(w), y, z, b(w), y, z); if (k) idx.push(2 * k - 2, 2 * k - 1, 2 * k, 2 * k - 1, 2 * k + 1, 2 * k); });
        const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
        if (g.attributes.normal.getY(0) > 0) { for (let i = 0; i < idx.length; i += 3) [idx[i], idx[i + 1]] = [idx[i + 1], idx[i]]; g.setIndex(idx); g.computeVertexNormals(); }
        add("body", part(g, mat, C(colour), opts));
      };
      for (const f of [-1, -0.33, 0.33]) band((w) => f * w, (w) => (f + 0.667) * w, HEADY, XMAT.fabric, "#eeeade", INSIDE);
      for (const sx of [-1, 1]) band((w) => sx * (w - 0.1), (w) => sx * (w - 0.13), HEADY - 0.005, MAT.white, "#fff6e0", { noAO: true, noOcclude: true });
    }
    inPut(rail(0.42, 0.05, len, 0.02), C("#f0ece3"), plainIn("fabric"), T(0, yTop - 0.03, zc));
    for (const sx of [-1, 1]) add("body", part(box(0.012, 0.008, len - 0.1, sx * 0.23, yTop - 0.045, zc), MAT.white, C("#ffffff"), { noAO: true, noOcclude: true }));
    // Over each seat row: an air vent and a reading light a side.
    for (const row of CB.rows) for (const sx of [-1, 1]) for (const [dz, r0, lit] of [[0, 0.022, false], [0.075, 0.016, true]]) {
      const z = row.z + dz * (row.facing === "aft" ? -1 : 1);
      add("body", part(new THREE.CylinderGeometry(r0, r0 * 0.8, 0.012, 14).applyMatrix4(T(sx * 0.15, yTop - 0.058, z)), MAT.metal, cMetal, INSIDE));
      if (lit) add("body", part(new THREE.CylinderGeometry(r0 * 0.7, r0 * 0.7, 0.004, 12).applyMatrix4(T(sx * 0.15, yTop - 0.0655, z)), MAT.white, C("#fff3d8"), { noAO: true, noOcclude: true }));
    }
  }
  // Refreshment centre opposite the airstair door.
  {
    const g1 = Math.min(CB.galleyZ + 0.3, CK.panelZ - 1.3), g0 = CB.galleyZ - 0.3, gz = CB.galleyZ > CK.panelZ - 3 ? (g0 + g1) / 2 : CB.galleyZ, GL = CB.galleyZ > CK.panelZ - 3 ? g1 - g0 : 0.6, wl = Math.min(wallAt(gz), halfW(gz + GL / 2, LEDGE) - LIN, halfW(gz - GL / 2, LEDGE) - LIN), gw = Math.min(0.34, wl - aisleHalf - 0.03), gx = -(wl - gw / 2 - 0.02);
    const lower = (q, c, n) => (n.z > 0.55 ? q.map((p) => inPlace(IN, IN.galley, (p.x / GL) * Math.min(1, GL / 0.6) + 0.5, 0.42 + 0.58 * (0.5 - p.y / 0.84))) : plainIn("wood")());
    inPut(new THREE.BoxGeometry(GL, 0.84, gw), cWood, lower, at(gx, LEDGE + 0.42, gz, 0, Math.PI / 2), { mat: XMAT.wood });
    inPut(soft(GL + 0.02, 0.03, gw + 0.03, { r: 0.012, face: "y", n: [1, 1] }), cOne, faceOn("marble", "y", GL + 0.02, gw + 0.03, "gloss"), at(gx + 0.01, LEDGE + 0.855, gz, 0, Math.PI / 2));
    // The cupboards above it, as deep as the curved wall leaves.
    const y0 = LEDGE + 1.22, y1 = Math.min(HEADY - 0.05, LEDGE + 1.72), ow = Math.min(halfW(gz - GL / 2, y1), halfW(gz + GL / 2, y1)) - LIN - 0.01, od = Math.min(gw * 0.8, ow - aisleHalf - 0.06);
    if (y1 - y0 > 0.25 && od > 0.1) {
      const upper = (q, c, n) => (n.z > 0.55 ? q.map((p) => inPlace(IN, IN.galley, (p.x / GL) * Math.min(1, GL / 0.6) + 0.5, 0.42 * (0.5 - p.y / (y1 - y0)))) : plainIn("wood")());
      inPut(new THREE.BoxGeometry(GL, y1 - y0, od), cWood, upper, at(-(ow - od / 2), (y0 + y1) / 2, gz, 0, Math.PI / 2), { mat: XMAT.wood });
      add("body", part(box(od * 0.5, 0.008, GL - 0.1, -(ow - od / 2), y0 - 0.004, gz), MAT.white, C("#fff0d0"), { noAO: true, noOcclude: true }));
    }
    // A coffee pot and two cups.
    add("body", part(new THREE.CylinderGeometry(0.045, 0.055, 0.17, 14).applyMatrix4(T(gx - 0.02, LEDGE + 0.955, gz - GL * 0.27)), MAT.metal, C("#d5d8dc"), INSIDE));
    for (const z of [GL * 0.1, GL * 0.27]) add("body", part(new THREE.CylinderGeometry(0.036, 0.026, 0.07, 12).applyMatrix4(T(gx, LEDGE + 0.905, gz + z)), MAT.white, C("#f3f1ec"), { ...INSIDE, spot: "gloss", lit: false }));
  }
  for (const side of [1, -1]) {
    const ph = Math.min(1.0, TOP - LIN - LEDGE - 0.12), py = LEDGE + 0.67;
    if (side > 0 && CK.bulkheadZ > D.z0 - 0.15 && CK.bulkheadZ < D.z1 + 0.15) continue; // (the door is there)
    const bx = Math.min(...[py - ph / 2, py, py + ph / 2].flatMap((y) => [halfW(CK.bulkheadZ - 0.04, y), halfW(CK.bulkheadZ + 0.04, y)])) - LIN - 0.1;
    // (Where it stands beside the pilots' seats, only the strip outboard of them is left.)
    const inner = CK.bulkheadZ > PZ - 1.28 ? Math.max(bx - 0.14, CX + (CK.seatWidth ?? 0.5) / 2 + 0.06) : bx - 0.14, bw = bx + 0.02 - inner;
    if (bw < 0.04) continue;
    // (Its outer edge follows the wall: a straight board left a gap you could see through.)
    const board = new THREE.Shape(), wallAt = (y) => Math.max(inner + bw, Math.min(halfW(CK.bulkheadZ - 0.04, y), halfW(CK.bulkheadZ + 0.04, y)) - LIN + 0.01);
    board.moveTo(inner, py - ph / 2); for (let k = 0; k <= 10; k++) { const y = py - ph / 2 + (ph * k) / 10; board.lineTo(wallAt(y), y); } board.lineTo(inner, py + ph / 2); board.closePath();
    const slab = new THREE.ExtrudeGeometry(board, { depth: 0.06, bevelEnabled: false }).applyMatrix4(T(0, 0, CK.bulkheadZ - 0.03));
    if (side < 0) { slab.applyMatrix4(new THREE.Matrix4().makeScale(-1, 1, 1)); const P = slab.attributes.position, N = slab.attributes.normal; for (let t = 0; t < P.count; t += 3) for (const at_ of [P, N]) { const q = [at_.getX(t), at_.getY(t), at_.getZ(t)]; at_.setXYZ(t, at_.getX(t + 1), at_.getY(t + 1), at_.getZ(t + 1)); at_.setXYZ(t + 1, ...q); } }
    slab.deleteAttribute("uv");
    inPut(slab, cWood, (q, c, n) => (Math.abs(n.z) > 0.55 ? q.map((p) => inPlace(IN, IN.wood, 0.5 - (p.y - py) / 1.2, (p.x - side * (inner + bw / 2)) / 0.5 + 0.5)) : plainIn("wood")()), null, { mat: XMAT.wood });
    add("body", part(box(0.008, ph, 0.064, side * (inner - 0.004), py, CK.bulkheadZ), MAT.metal, C("#cdb083"), { ...INSIDE, spot: "brass" }));
  }

  SECTION = "cockpit";
  // Cockpit: two pilot seats, the panel with three big screens, glareshield, pedestal, wheels
  // (or side-sticks), rudder pedals.
  const FY = LEDGE - (CK.floorDrop ?? 0.03); // cockpit floor (often a step below the cabin's)
  if (process.env.KIT_CABIN) for (let z = CK.bulkheadZ; z < S.windshield.z1; z += 0.2) console.log(ac.id, "z", z.toFixed(2), "hull foot", FUS(z)[2].toFixed(2), "fairing top", fairSec(z)?.top?.toFixed(2), "floor", FY.toFixed(2), "coaming", (FY + 0.92).toFixed(2), "crown", FUS(z)[1].toFixed(2), "PZ", PZ);
  for (const side of [1, -1]) seat(at(side * CX, FY, PZ - 0.72), { width: CK.seatWidth ?? 0.5, colour: cPilotSeat, trim: C("#34373b"), tuck: CX - (CK.seatWidth ?? 0.5) / 2 < 0.3, rec: 0.2, backLen: CK.backLen ?? 0.68, crew: true });
  const panelW = 2 * (Math.min(halfW(PZ + 0.08, FY + 0.92), halfW(PZ + 0.08, FY + 0.38)) - 0.06), gsW = 2 * (Math.min(halfW(PZ + 0.24, FY + 0.94), halfW(PZ + 0.24, FY + 0.92)) - 0.06);
  // Three big screens (five in the big jets). Each pilot's own has a real moving horizon behind
  // a window in the panel; everything else on the glass is painted.
  const screenX = CK.screenX ?? CX * 1.055;
  const four = !!CK.extraScreens && screenX >= 0.58; // (the big jets: two in the middle)
  const DSW = four ? (screenX - 0.05) / 2 : Math.min(0.36, screenX - 0.022), DSH = Math.min(0.235, DSW * 0.67), SCY = FY + 0.915 - DSH / 2 - 0.045;
  const mx = DSW / 2 + 0.012, screens = four ? [[screenX, "pfd"], [mx, "mfd"], [-mx, "eng"], [-screenX, "pfd"]] : [[screenX, "pfd"], [0, "mfd"], [-screenX, "pfd"]];
  const P0 = FY + 0.38, PH = 0.54, WX = 0.25 * DSW, WY = 0.27 * DSH, WCY = SCY + 0.06 * DSH; // (the horizon's window)
  const hole = (x, y, w, h) => new THREE.Path([new THREE.Vector2(x - w, y - h), new THREE.Vector2(x - w, y + h), new THREE.Vector2(x + w, y + h), new THREE.Vector2(x + w, y - h)]);
  {
    const s = new THREE.Shape(), a = panelW / 2, c = 0.05;
    [[-a + c, P0], [a - c, P0], [a, P0 + c], [a, P0 + PH], [-a, P0 + PH], [-a, P0 + c]].forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y)));
    for (const [x, k] of screens) if (k === "pfd") s.holes.push(hole(x, WCY, WX + 0.002, WY + 0.002));
    // (Seen from behind, the shape's left is the playne's right: its picture runs left to right as you face it.)
    inPut(new THREE.ShapeGeometry(s), cOne, (q) => q.map((p) => inPlace(IN, IN.panel, 0.5 - p.x / panelW, 1 - (p.y - P0) / PH)), T(0, 0, PZ), { mat: MAT.dark });
    add("body", part(box(panelW, PH, 0.02, 0, P0 + PH / 2, PZ + 0.07), MAT.dark, cBlack, INSIDE));
    rig.panelInfo = { w: panelW, h: PH, y0: P0, screens: screens.map(([x, k]) => ({ x, k })), dsw: DSW, dsh: DSH, scy: SCY, side: !!CK.sidestick, eng: (S.engines?.length ? 2 : 1) + (S.centreEngine ? 1 : 0), win: [WX, WY, WCY] };
  }
  const D0 = PZ - 0.004;
  const show = (place, w, h, x, y, dz, win) => {
    const s = new THREE.Shape([new THREE.Vector2(-w / 2, -h / 2), new THREE.Vector2(w / 2, -h / 2), new THREE.Vector2(w / 2, h / 2), new THREE.Vector2(-w / 2, h / 2)]);
    if (win) s.holes.push(hole(0, WCY - y, WX, WY));
    inPut(new THREE.ShapeGeometry(s), cOne, (q) => q.map((p) => inPlace(IN, IN[place], 0.5 - p.x / w, 0.5 - p.y / h)), T(x, y, D0 - dz), { mat: XMAT.display, noAO: true, noOcclude: true, screen: true });
  };
  let balls = 0;
  for (const [x, k] of screens) {
    show(k, DSW, DSH, x, SCY, 0, k === "pfd");
    if (k !== "pfd") continue;
    const R0 = Math.hypot(WX, WY) + 0.012, ball = laid(new THREE.CircleGeometry(R0, 36), cOne, (q) => q.map((p) => inPlace(IN, IN.ball, 0.5 - p.x / (2 * R0), 0.5 - p.y / (2 * R0))), { mat: XMAT.display, noAO: true, noOcclude: true, screen: true });
    nodes[balls++ ? "attBall2" : "attBall"] = { parts: [ball], translation: [x, WCY, PZ + 0.012] };
    // The fixed playne symbol, the roll pointer.
    const disp = (w, h, dx, dy, c, rz = 0) => add("body", part(new THREE.BoxGeometry(w, h, 0.001).applyMatrix4(RZ(rz)).applyMatrix4(T(x + dx, WCY + dy, D0 - 0.001)), XMAT.display, C(c), { noAO: true, noOcclude: true }));
    const u = DSW / 0.3;
    for (const sx of [-1, 1]) { disp(0.034 * u, 0.004, sx * 0.018 * u, -0.007, "#ffd21f", sx * -0.42 * -1); disp(0.016 * u, 0.0035, sx * 0.056 * u, 0, "#ffd21f"); }
    for (const a of [-60, -45, -30, -20, -10, 0, 10, 20, 30, 45, 60]) { const t = a * DEG, rr = WY * 0.9; disp(0.0014, a % 30 ? 0.005 : 0.009, Math.sin(t) * rr, Math.cos(t) * rr, "#ffffff", -t); }
  }
  // The glareshield: a dark padded hood with a soft front edge, sloping away forward.
  {
    const s = new THREE.Shape(), y = FY + 0.94;
    [[0.035, y - 0.03], [0.05, y - 0.012], [0.048, y + 0.008], [0.03, y + 0.022], [0, y + 0.027], [-0.12, y + 0.024], [-0.24, y + 0.012], [-0.24, y - 0.03]].forEach(([z, v], i) => (i ? s.lineTo(z, v) : s.moveTo(z, v)));
    s.closePath();
    const w0 = panelW + 0.03, g = new THREE.ExtrudeGeometry(s, { depth: w0, bevelEnabled: false, steps: 6 }).applyMatrix4(T(0, 0, -w0 / 2)).applyMatrix4(RY(Math.PI / 2)), P = g.attributes.position;
    // (RY turns the drawing's -x to +z: forward.) Narrower where the nose closes in.
    for (let i = 0; i < P.count; i++) P.setX(i, P.getX(i) * lerp(1, Math.min(1, gsW / w0), clamp(P.getZ(i) / 0.24, 0, 1)));
    g.computeVertexNormals();
    add("body", part(g.applyMatrix4(T(0, 0, PZ)), XMAT.fabric, C("#17181a"), INSIDE));
    // The autopilot's buttons, in the middle of it, where both pilots reach.
    const mw = Math.min(0.62, 2 * screenX - 0.06);
    inPut(soft(mw, 0.05, 0.05, { r: 0.008, n: [1, 1] }), cOne, (q, c, n) => (n.z > 0.55 ? q.map((p) => inPlace(IN, IN.mcp, p.x / mw + 0.5, 0.5 - p.y / 0.05)) : plainIn("ink")()), at(0, FY + 0.94, PZ - 0.045, 0, Math.PI), { mat: MAT.dark });
    for (const kx of [-0.4, -0.22, 0, 0.22, 0.4]) add("body", part(new THREE.CylinderGeometry(0.009, 0.011, 0.02, 10).applyMatrix4(new THREE.Matrix4().makeRotationX(Math.PI / 2)).applyMatrix4(T(kx * mw, FY + 0.932, PZ - 0.078)), MAT.dark, C("#b9bdc2"), { ...INSIDE, spot: "metal" }));
  }
  // The footwell's front wall and the floor up to it (the bare hull used to show under the panel).
  {
    const z = PZ + 0.2, sh = new THREE.Shape(crossSection(z, 0.03, FY - 0.03).getPoints().map((p) => new THREE.Vector2(p.x, Math.min(p.y, FY + 0.9))));
    add("body", part(flatAt(sh, z), XMAT.fabric, C("#26282b"), INSIDE));
    add("body", part(box(2 * (halfW(z, FY - 0.02) - 0.04), 0.02, 0.24, 0, FY - 0.012, PZ + 0.1), XMAT.fabric, C("#26282b"), INSIDE));
  }
  // The coaming: the top of the nose bay, from the glareshield forward to the windshield, so
  // nothing in the nose (the folded nose wheel) shows through the glass.
  {
    const cy = FY + 0.92, z0 = PZ + 0.24;
    let z1 = z0;
    while (z1 < S.windshield.z1 && FUS(z1 + 0.05)[1] > cy + 0.08 && FUS(z1 + 0.05)[2] < cy - 0.05) z1 += 0.05;
    if (z1 > z0 + 0.1) {
      const cw = Math.min(...[z0, (z0 + z1) / 2, z1].map((z) => halfW(z, cy))) - 0.05;
      add("body", part(box(2 * cw, 0.02, z1 - z0, 0, cy, (z0 + z1) / 2), XMAT.fabric, C("#0c0d0e"), INSIDE));
    }
  }
  // Centre pedestal: its top is painted (radios, trims), the levers and the two keypads are real.
  {
    const pw = 0.2, pd = 0.56, pz = PZ - 0.285;
    inPut(soft(pw, 0.42, pd, { r: 0.018, face: "y", n: [1, 1] }), cOne, (q, c, n) => (n.y > 0.55 ? q.map((p) => inPlace(IN, IN.pedestal, 0.5 - p.x / pw, 0.5 - p.z / pd)) : [0, 1, 2].map(() => spot(IN, IN_SPOTS, "ink"))), T(0, FY + 0.21, pz), { mat: MAT.dark, colourSide: true });
    const lever = (x, z, h, lean, knob, c, kw = 0.034) => {
      const top = V(x, FY + 0.42 + h, z + lean);
      add("body", part(cylinderBetween(V(x, FY + 0.415, z), top, 0.006, 6), MAT.metal, cMetal, INSIDE));
      add("body", part(pad(kw, knob, 0.045, T(top.x, top.y, top.z), 0.013), MAT.dark, C(c), INSIDE));
    };
    const n = S.centreEngine ? 3 : S.prop ? 1 : 2;
    for (let k = 0; k < n; k++) lever((k - (n - 1) / 2) * 0.05, PZ - 0.26, 0.125, -0.05, 0.03, "#24272b", n > 2 ? 0.042 : 0.044);
    lever(0.072, PZ - 0.36, 0.06, 0.02, 0.02, "#d8dade", 0.03); // flaps
    lever(-0.072, PZ - 0.36, 0.05, -0.02, 0.02, "#33363a", 0.026); // speed brakes
    for (const x of [0.05, -0.05]) inPut(soft(0.088, 0.012, 0.135, { r: 0.004, face: "y", n: [1, 1] }), cOne, (q, c, n_) => (n_.y > 0.55 ? q.map((p) => inPlace(IN, IN.cdu, 0.5 - p.x / 0.088, 0.5 - p.z / 0.135)) : [0, 1, 2].map(() => spot(IN, IN_SPOTS, "ink"))), at(x, FY + 0.432, PZ - 0.475, -0.16), { mat: MAT.dark });
  }
  // A bracket for each pilot: yoke (or side-stick), rudder pedals, a tablet at the window.
  for (const side of [1, -1]) {
    const x = side * CX * 1.055;
    if (CK.sidestick) {
      const sx = side * (Math.min(halfW(PZ - 0.7, FY + 0.6), halfW(PZ - 0.95, FY + 0.1), halfW(PZ - 0.25, FY + 0.1)) - 0.12);
      add("body", part(pad(0.15, 0.5, 0.72, at(sx, FY + 0.35, PZ - 0.6), 0.03), MAT.dark, C("#33373c"), INSIDE));
      add("body", part(pad(0.12, 0.03, 0.26, at(sx, FY + 0.612, PZ - 0.82), 0.014), XMAT.leather, C("#26282b"), INSIDE));
      add("body", part(new THREE.CylinderGeometry(0.026, 0.045, 0.06, 14).applyMatrix4(T(sx, FY + 0.62, PZ - 0.56)), XMAT.leather, cBlack, INSIDE));
      const grip = new THREE.CatmullRomCurve3([V(sx, FY + 0.63, PZ - 0.56), V(sx, FY + 0.7, PZ - 0.555), V(sx, FY + 0.76, PZ - 0.565), V(sx, FY + 0.815, PZ - 0.55)]);
      add("body", part(new THREE.TubeGeometry(grip, 8, 0.019, 10), MAT.dark, C("#141518"), INSIDE));
      add("body", part(pad(0.042, 0.04, 0.05, at(sx, FY + 0.82, PZ - 0.55, 0.3), 0.016), MAT.dark, C("#141518"), INSIDE));
      add("body", part(new THREE.SphereGeometry(0.007, 8, 6).applyMatrix4(T(sx - side * 0.012, FY + 0.843, PZ - 0.556)), MAT.dark, C("#d02a2a"), { ...INSIDE, spot: "gloss" }));
    } else {
      add("body", part(cylinderBetween(V(x, FY + 0.580, PZ), V(x, FY + 0.635, PZ - 0.31), 0.021, 12), MAT.metal, C("#5b5f65"), INSIDE));
      add("body", part(pad(0.1, 0.07, 0.05, T(x, FY + 0.642, PZ - 0.33), 0.018), MAT.dark, cBlack, INSIDE));
      const w = new THREE.CatmullRomCurve3([[-0.153, 0.6], [-0.152, 0.545], [-0.14, 0.487], [-0.1, 0.462], [0, 0.46], [0.1, 0.462], [0.14, 0.487], [0.152, 0.545], [0.153, 0.6]].map(([a, b]) => V(x + a, FY + b + 0.18, PZ - 0.34)));
      add("body", part(new THREE.TubeGeometry(w, 28, 0.0145, 8), MAT.dark, cBlack, INSIDE));
      for (const s of [-1, 1]) {
        add("body", part(new THREE.CapsuleGeometry(0.0195, 0.06, 4, 10).applyMatrix4(RZ(s * -0.05)).applyMatrix4(T(x + s * 0.152, FY + 0.740, PZ - 0.34)), XMAT.leather, C("#1d1f22"), INSIDE));
        add("body", part(pad(0.034, 0.026, 0.034, T(x + s * 0.15, FY + 0.787, PZ - 0.337), 0.01), MAT.dark, C("#2a2d31"), INSIDE));
        add("body", part(new THREE.SphereGeometry(0.0065, 8, 6).applyMatrix4(T(x + s * 0.145, FY + 0.792, PZ - 0.356)), MAT.dark, C(s > 0 ? "#d02a2a" : "#e8e8e8"), { ...INSIDE, spot: "gloss" }));
      }
    }
    for (const s of [-1, 1]) {
      add("body", part(pad(0.085, 0.11, 0.018, at(x + s * 0.09, FY + 0.075, PZ - 0.02, -0.45), 0.008), MAT.metal, C("#6a6e74"), INSIDE));
      add("body", part(cylinderBetween(V(x + s * 0.09, FY + 0.08, PZ + 0.02), V(x + s * 0.09, FY + 0.4, PZ + 0.12), 0.01, 6), MAT.metal, cMetal, INSIDE));
    }
  }
  // Overhead switches, where the cockpit is tall enough for them.
  if (CK.overhead ?? (CK.extraScreens || S.centreEngine)) {
    const z = S.windshield.lower[0][0] - 0.3;
    let y = FUS(z)[1];
    while (Math.min(...[-0.17, 0.17].map((d) => halfW(z + d, y + 0.03))) < 0.27) y -= 0.01;
    if (y - FY > 1.42) { inPut(soft(0.4, 0.34, 0.05, { r: 0.012, n: [1, 1] }), cOne, (q, c, n) => (n.z > 0.55 ? q.map((p) => inPlace(IN, IN.overhead, p.x / 0.4 + 0.5, 0.5 - p.y / 0.34)) : [0, 1, 2].map(() => spot(IN, IN_SPOTS, "ink"))), new THREE.Matrix4().compose(V(0, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, Math.PI, 0, "YXZ")), V(1, 1, 1)), { mat: MAT.dark }); }
  }

  SECTION = "pilot";
  // The pilot, in the left seat.
  {
    const pp = [];
    const cShirt = C("#f2f2f0"), cTrousers = C("#25303f"), cSkin = C("#d9a77f"), cHair = C("#3b2a1e"), cHeadset = C("#24262a");
    const limb = (a, b, r, c) => pp.push(part(cylinderBetween(a, b, r, 10), XMAT.fabric, c, INSIDE));
    const ball = (p, r, c, mat = XMAT.fabric) => pp.push(part(new THREE.SphereGeometry(r, 14, 10).applyMatrix4(T(p.x, p.y, p.z)), mat, c, INSIDE));
    const x = CX, fy = FY, fz = PZ - 0.72;
    pp.push(part(new THREE.SphereGeometry(1, 16, 12).applyMatrix4(new THREE.Matrix4().compose(V(x, fy + 0.72, fz - 0.06), new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.22, 0, 0)), V(0.19, 0.27, 0.12))), XMAT.fabric, cShirt, INSIDE));
    const head = V(x, fy + 1.12, fz - 0.15);
    limb(V(x, fy + 0.9, fz - 0.1), head.clone().add(V(0, -0.06, 0.01)), 0.045, cSkin);
    ball(head, 0.1, cSkin);
    pp.push(part(new THREE.SphereGeometry(0.104, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.45).applyMatrix4(new THREE.Matrix4().compose(head.clone().add(V(0, 0.005, -0.012)), new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.35, 0, 0)), V(1, 1, 1))), XMAT.fabric, cHair, INSIDE));
    for (const s of [-1, 1]) ball(head.clone().add(V(s * 0.1, -0.01, 0)), 0.04, cHeadset, MAT.dark);
    pp.push(part(new THREE.TorusGeometry(0.105, 0.012, 6, 16, Math.PI).applyMatrix4(new THREE.Matrix4().makeRotationY(Math.PI / 2)).applyMatrix4(T(head.x, head.y + 0.005, head.z)), MAT.dark, cHeadset, INSIDE));
    pp.push(part(cylinderBetween(head.clone().add(V(0.1, -0.03, 0.02)), head.clone().add(V(0.03, -0.07, 0.1)), 0.006, 6), MAT.dark, cHeadset, INSIDE));
    for (const s of [-1, 1]) {
      const handAt = CK.sidestick && s > 0 ? V(Math.min(halfW(PZ - 0.7, FY + 0.6), halfW(PZ - 0.95, FY + 0.1), halfW(PZ - 0.25, FY + 0.1)) - 0.12, FY + 0.8, PZ - 0.57) : V(x * 1.055 + s * 0.14 - (x * 1.055 - x), FY + 0.52, PZ - 0.34);
      const sh = V(x + s * 0.18, fy + 0.88, fz - 0.08), el = V(x + s * 0.21, fy + 0.62, fz + 0.2);
      limb(sh, el, 0.042, cShirt);
      limb(el, handAt, 0.036, cSkin);
      ball(handAt, 0.035, cSkin);
      const hip = V(x + s * 0.09, fy + 0.5, fz - 0.03), knee = V(x + s * 0.11, fy + 0.55, fz + 0.38), foot = V(x + s * 0.1, FY + 0.09, PZ - 0.08);
      limb(hip, knee, 0.065, cTrousers);
      ball(knee, 0.063, cTrousers);
      limb(knee, foot, 0.05, cTrousers);
      pp.push(part(new THREE.BoxGeometry(0.09, 0.07, 0.2).applyMatrix4(T(foot.x, foot.y - 0.02, foot.z - 0.04)), MAT.dark, C("#1b1b1d"), INSIDE));
    }
    nodes.pilot = { parts: pp };
  }

  // For your own avatar: the pilot's seat (where the figure above sits), hands and feet.
  {
    const hand = (s) => (CK.sidestick && s > 0 ? [Math.min(halfW(PZ - 0.7, FY + 0.6), halfW(PZ - 0.95, FY + 0.1), halfW(PZ - 0.25, FY + 0.1)) - 0.12, FY + 0.8, PZ - 0.57] : [CX + s * 0.145, FY + 0.71, PZ - 0.345]);
    rig.seat = { hip: [CX, FY + 0.5, PZ - 0.75], rec: 0.2, hands: [hand(1), hand(-1)], feet: [[CX + 0.1, FY + 0.09, PZ - 0.21], [CX - 0.1, FY + 0.09, PZ - 0.21]] };
  }
  // ...and the cabin you can walk around in: floor areas (with the headroom over them), seats
  // with a place to stand beside each, the door and its steps. Playne frame: x left, y up, z
  // forward (lifted onto the gear like everything else).
  {
    const L = (y) => +(y + LIFT).toFixed(3), r3 = (v) => +v.toFixed(3);
    // The highest the top of a seated head can go there (inside the lining): the crown (6 cm
    // either side of the middle) and the hat's brim (13 cm either side, 8 cm lower).
    const roofOver = (x, y0, z) => {
      const inside = (dx, y) => halfW(z, y + LIN) - LIN - 0.012 >= Math.abs(x) + dx;
      let lo = y0, hi = y0 + 1.6;
      for (let k = 0; k < 30; k++) {
        const mid = (lo + hi) / 2;
        if (inside(0.06, mid) && inside(0.13, mid - 0.08)) lo = mid;
        else hi = mid;
      }
      return lo;
    };
    // A seat's headroom: the head sits about 10 cm behind the hip point, leaning back with the seat.
    const headroomFor = (hip, facing) => L(roofOver(hip[0], hip[1] - LIFT, hip[2] + (facing === 180 ? 0.1 : -0.1)));
    const dz = doorRig.z, zc = (dz[0] + dz[1]) / 2;
    const ceil = HEADY - 0.065; // under the overhead strip (reading lights) down the middle
    // Room for the body: a quarter of a metre each side of its middle, arms and all. Where there
    // is less, a narrow lane down the middle (marked 1: you go through it along the playne).
    const freeHalf = Math.min(aisleHalf + 0.08, SX - SW / 2 - (TUCK ? 0 : 0.07)), walkHalf = Math.max(0.03, freeHalf - 0.26), tight = walkHalf < 0.12 ? 1 : 0;
    if (process.env.KIT_CABIN) console.log(`CABIN ${ac.id} aisle ${AISLE.toFixed(3)} ledge ${LEDGE} ceil ${ceil.toFixed(3)} head ${(ceil - AISLE).toFixed(3)} SX ${SX.toFixed(3)} SW ${SW} inner ${(SX - SW / 2).toFixed(3)} walkHalf ${walkHalf.toFixed(3)} aisleHalf ${aisleHalf} wallAtMid ${wallAt(cabinMid).toFixed(3)} floorHalf ${floorHalf.toFixed(3)} doorTop ${(D.y1 - AISLE).toFixed(3)} winTop ${(W.yc + W.h / 2 - AISLE).toFixed(3)} hw[floor,+.2,+.45,+.65,+1.0] ${[0.04, 0.2, 0.45, 0.65, 1.0].map((d) => (halfW(cabinMid, LEDGE + d) - LIN).toFixed(3)).join(',')} LIN ${LIN}`);
    const sillX = doorRig.hinge[0];
    // (Feet can go as far out as the wall at floor height, which is narrower than higher up.)
const vestX = Math.min(WELLX - 0.085, halfW(zc, AISLE + 1.0) - LIN - 0.02);
    let aisleZ1 = 0; const aisleZ0 = Math.min(Math.max(floorEnd, CB.lavZ) + 0.15, dz[0] + 0.05);
    // (Never so far forward that you stand against the pilots' seat backs.)
    aisleZ1 = Math.min(PZ - 1.33, Math.max(CK.bulkheadZ + 0.05, dz[0] + (dz[1] - dz[0]) * (dz[0] > CK.bulkheadZ - 2 ? 0.6 : 0)));
    const standZ = PZ - 1.36, cockCeil = FUS(standZ)[1] - 0.12;
    for (const row of CB.rows) if ((!row.sides || row.sides.includes(1)) && row.z > dz[0] - 0.25 && row.z < dz[1] + 0.25) console.warn(`${ac.id}: a seat row at z ${row.z} is in front of the door`);
    // (The doorway: along its middle, marked 2, so shoulders and rails don't meet.)
    // Clear of the pilot's seat back where the door is right behind it.
    const zm = Math.min((dz[0] + dz[1]) / 2, Math.max(dz[0] + 0.2, PZ - 1.4)), zw = clamp(PZ - 1.4, zc - Math.max(0.04, (D.z1 - D.z0) / 2 - 0.27), zc), dh = Math.max(0.03, (dz[1] - dz[0]) / 2 - 0.3), vh = Math.max(dh, (dz[1] - dz[0]) / 2 - 0.27);
    // (A door right behind the pilots: you walk through its rear half, clear of their seat backs.)
    const front = Math.max(PZ - 1.43, dz[0] + 0.34), zs = Math.min(zw, front - 0.04);
    const back = front < zw + 0.04 ? Math.max(zs - dh, front - 0.12) : zs - dh; // (and clear of the wall behind it)
    // A sofa along one side: past it the way through is nearer the other side.
    const sofa = CB.divan, sofaIn = sofa ? Math.min(wallAt((sofa.z0 + sofa.z1) / 2), halfW((sofa.z0 + sofa.z1) / 2, LEDGE + 0.02) - LIN) - 0.72 : 1;
    const by = sofa && sofaIn < freeHalf - 0.05 ? sofa.side * ((sofaIn - freeHalf) / 2) : 0, byHalf = by ? Math.max(0.03, (sofaIn + freeHalf) / 2 - 0.26) : 0;
    // (Where you stoop, the head is well ahead of the feet: stop short of the back wall.)
    const z0 = Math.min(aisleZ0 + 0.1 + clamp(1.75 - (ceil - AISLE), 0.1, 0.35), Math.min(...CB.rows.map((q) => q.z)) - 0.02);
    // Lanes from the back to the front: [x0, x1, z0, z1, tight], a wider bit where they change over.
    const lanes = [], wide = (z) => [Math.min(by - byHalf, -walkHalf), Math.max(by + byHalf, walkHalf), z - 0.08, z + 0.08, 0];
    if (!by) lanes.push([-walkHalf, walkHalf, z0, aisleZ1, tight]);
    else {
      const a0 = sofa.z0 - 0.25, a1 = sofa.z1 + 0.25, aft = a0 > aisleZ0 + 0.4;
      if (aft) lanes.push([-walkHalf, walkHalf, z0, a0, tight], wide(a0));
      lanes.push([by - byHalf, by + byHalf, aft ? a0 : z0, a1, byHalf < 0.12 ? 1 : 0], wide(a1), [-walkHalf, walkHalf, a1, aisleZ1, tight]);
    }
    const floors = [
      ...lanes.map(([a, b, c, d, t]) => [a, b, c, d, L(AISLE), L(ceil), t]), // the aisle between the seats
      [-walkHalf, Math.max(walkHalf, vestX - 0.2), zm - vh, Math.min(zm + vh, front), L(AISLE), L(Math.min(ceil, D.y1 + 0.3)), 0], // inside the door
      [-0.09, 0.09, !RAISED && standZ >= CF0 ? Math.min(CF0 + 0.05, standZ) : Math.min(CK.bulkheadZ, standZ) - 0.1, standZ + 0.03, L(RAISED || standZ < CF0 ? AISLE : FY), L(cockCeil), 1], // behind the pilots' seats
    ];
    // The doorway (a step inside it if its sill is well below the cabin floor).
    floors.push([Math.min(vestX - 0.25, 0), vestX, front < zw + 0.04 ? back : zm - dh, Math.min(zs + dh, Math.max(front, zs + 0.03)), L(AISLE), L(Math.min(ceil, D.y1 + 0.3)), 2]);
    if (WELLN === 2) floors.push([vestX - 0.05, HX - WD, back, Math.min(zs + dh, Math.max(front, zs + 0.03)), L((AISLE + D.y0) / 2), L(D.y1), 2]);
    if (!WELLN) floors.push([vestX - 0.05, sillX - 0.12, back, Math.min(zs + dh, Math.max(front, zs + 0.03)), L(AISLE), L(D.y1), 2]);
    floors.push([WELLN === 2 ? HX - WD : WELLN ? vestX - 0.05 : sillX - 0.17, sillX, back, Math.min(zs + dh, Math.max(front, zs + 0.03)), L(D.y0), L(D.y1), 2]);
    const steps = doorRig.steps;
    const pax = [];
    for (const row of CB.rows) for (const side of [1, -1]) {
      if (row.sides && !row.sides.includes(side)) continue;
      const aft = row.facing === "aft";
      pax.push({ kind: "pax", hip: [r3(side * SX), L(LEDGE + 0.5), r3(row.z + (aft ? 0.03 : -0.03))], facing: aft ? 180 : 0, rec: 0.22, stand: [r3(side * Math.min(0.08, walkHalf * 0.6)), r3(row.z)] });
    }
    // The sofa: two places, facing across the cabin (last, so the other seats keep their numbers).
    const lounge = [];
    if (sofa) {
      const wide = Math.min(wallAt((sofa.z0 + sofa.z1) / 2), halfW((sofa.z0 + sofa.z1) / 2, LEDGE + 0.02) - LIN) - 0.36, hx = wide - 0.03, drop = hx - 0.47 < aisleHalf ? LEDGE - AISLE : 0;
      for (const z of [sofa.z0 + 0.3, sofa.z1 - 0.3]) lounge.push({ kind: "pax", hip: [r3(sofa.side * hx), L(LEDGE + 0.5), r3(z)], facing: sofa.side * 90, rec: 0.2, ...(drop > 0.01 ? { floor: r3(0.5 + drop) } : {}), stand: [r3(by || sofa.side * -0.02), r3(clamp(z, z0 + 0.02, aisleZ1))] });
    }
    // (Between the pilots' seats: hardly off the middle, or a tall head stands in a headrest.)
    const MIDDLE = clamp((CX - 0.33) * 0.35, 0.015, 0.07);
    rig.cabin = {
      ...(AISLE < LEDGE - 0.01 ? { ledge: r3(aisleHalf) } : {}),
      floors: floors.map((f) => f.map((v, i) => (i < 4 ? r3(v) : v))),
      stairs: { z: [-0.04, 0.04].map((o) => r3((doorRig.rail.z[0] + doorRig.rail.z[1]) / 2 + o)), steps: steps.map((st) => ({ x: st.x, y: L(st.y) })), sill: [r3(sillX), L(D.y0)], rail: { ...(doorRig.rail.one ? { one: true } : {}), z: doorRig.rail.z.map(r3), from: [r3(doorRig.rail.from[0]), L(doorRig.rail.from[1])], to: [r3(doorRig.rail.to[0]), L(doorRig.rail.to[1])] } },
      door: {
        kind: "airstair",
        parts: [{ node: "door", axis: "z", deg: doorRig.open }, ...doorRig.folds.map((f) => ({ ...f, deg: r3(f.deg), ...(f.slide ? { slide: r3(f.slide) } : {}) }))],
        stowed: doorRig.stowed,
        outside: [r3(Math.max(...steps.map((st) => st.x[1])) + 0.45), r3(zc)],
        inside: [r3(vestX - 0.04), r3(Math.min(zm, front))],
      },
      seats: [
        { kind: "pilot", hip: [r3(CX), L(FY + 0.5), r3(PZ - 0.75)], facing: 0, rec: 0.2, stand: [MIDDLE, r3(standZ)] },
        { kind: "copilot", hip: [r3(-CX), L(FY + 0.5), r3(PZ - 0.75)], facing: 0, rec: 0.2, stand: [-MIDDLE, r3(standZ)] },
        ...pax,
        ...lounge,
      ],
    };
    for (const st of rig.cabin.seats) st.headroom = headroomFor(st.hip, st.facing);
    rig.seat.headroom = L(roofOver(rig.seat.hip[0], rig.seat.hip[1], rig.seat.hip[2] - 0.1)); // (rig.seat is lifted below)
  }
  rig.eye = [CX, FY + 1.16, PZ - 0.79];
  const we = CB.windowSeat;
  rig.windowEye = [SX - 0.01, Math.min(LEDGE + 1.14, W.yc + 0.12), we]; // eye level with the window, even in a low cabin
  rig.fov = S.fov ?? 80;
  rig.eyePitch = 9;
  if (process.env.KIT_STATS === ac.id) { console.log(ac.id, JSON.stringify(STATS), "rows", zRows.length, "cols", thCols.length); process.exit(0); }
  // Quality check: nothing inside the cabin may poke out through the skin.
  {
    const bad = [];
    for (const [name, node] of Object.entries(nodes)) {
      if (name !== "body" && name !== "pilot") continue;
      node.parts.forEach((pt, i) => {
        if (pt.aoStrength === undefined || pt.section === "engines") return;
        const pos = pt.geo.attributes.position;
        let worst = 0, atp = null;
        for (let k = 0; k < pos.count; k++) {
          const x = pos.getX(k), y = pos.getY(k), z = pos.getZ(k);
          if (z > Z_NOSE || z < Z_TAIL) continue;
          const [, top, bot] = FUS(z);
          const over = y > top || y < bot ? 0.05 : Math.abs(x) - halfW(z, y);
          if (over > worst) { worst = over; atp = [x, y, z]; }
        }
        if (worst > 0.002) bad.push(`${name}#${i} sticks out ${(worst * 100).toFixed(1)} cm at (${atp.map((v) => v.toFixed(2)).join(", ")})`);
      });
    }
    if (bad.length) console.warn(`${ac.id}: interior parts outside the skin:\n  ` + bad.slice(0, 12).join("\n  "));
  }
  clearances(nodes, (n) => new THREE.Matrix4().compose(V(...(n.translation ?? [0, 0, 0])), new THREE.Quaternion(...(n.rotation ?? [0, 0, 0, 1])), V(1, 1, 1)), ac.id);
  // Static wicks on the elevators' trailing edges: they move with them. (They hung in the air behind the tip.)
  for (const side of [1, -1]) for (const f of [0.62, 0.74]) {
    const n = nodes[side > 0 ? "elevL" : "elevR"]; if (!n) continue;
    const M = new THREE.Matrix4().compose(V(...(n.translation ?? [0, 0, 0])), new THREE.Quaternion(...(n.rotation ?? [0, 0, 0, 1])), V(1, 1, 1)), p = V(0, 0, 0), x = side * f * HT.tipX;
    let end = null; // (the trailing edge there)
    for (const pt of n.parts) { const P = pt.geo.attributes.position, I = pt.geo.index, N = I ? I.count : P.count; for (let t = 0; t < N; t += 3) { const q = [0, 1, 2].map((c) => V(0, 0, 0).fromBufferAttribute(P, I ? I.getX(t + c) : t + c).applyMatrix4(M)); for (let c = 0; c < 3; c++) { const u = q[c], w = q[(c + 1) % 3]; if ((u.x - x) * (w.x - x) > 0 || Math.abs(u.x - w.x) < 1e-6) continue; p.copy(u).lerp(w, (x - u.x) / (w.x - u.x)); if (!end || p.z < end.z) end = p.clone(); } } }
    if (end) { const w = part(cylinderBetween(V(end.x, end.y, end.z + 0.02), V(end.x, end.y - 0.004, end.z - 0.12), 0.004, 4), MAT.dark, cBlack, { noAO: true, noOcclude: true }); w.geo.applyMatrix4(M.invert()); n.parts.push(w); }
  }
  // Every part goes on one of the two pictures: on its own place, or a plain spot its colour tints.
  {
    const matOf = (n) => { const m = new THREE.Matrix4().compose(V(...(n.translation ?? [0, 0, 0])), new THREE.Quaternion(...(n.rotation ?? [0, 0, 0, 1])), V(1, 1, 1)); return n.parent ? matOf(nodes[n.parent]).multiply(m) : m; };
    const SPOT = { [MAT.paint]: "paint", [MAT.metal]: "metal", [MAT.rubber]: "rubber", [MAT.dark]: "dark", [MAT.white]: "lamp", [XMAT.skin]: "paint", [XMAT.fabric]: "fabric", [XMAT.leather]: "leather", [XMAT.wood]: "wood" };
    for (const [name, node] of Object.entries(nodes)) {
      const m = matOf(node);
      for (const pt of node.parts) {
        if (pt.geo.userData.letters || [XMAT.glass, XMAT.blur, MAT.navRed, MAT.navGreen].includes(pt.material) || (name === "strobe" && pt.material === MAT.white)) continue;
        const cabin = pt.inside ?? (pt.aoStrength === INSIDE.aoStrength || ["lining", "cabin", "cockpit", "pilot"].includes(pt.section) || [XMAT.fabric, XMAT.leather, XMAT.wood, XMAT.display].includes(pt.material));
        const screen = pt.material === XMAT.display || (cabin && pt.material === MAT.white && pt.lit !== false);
        if (process.env.CHECK) { pt.geo.deleteAttribute("uv"); continue; } // (for scripts/pilot/check.py: every part keeps its own material's name)
        if (pt.laid) {}
        else if (pt.tex) layOn(pt, pt.tex, m);
        else onSpot(pt, cabin ? spot(IN, IN_SPOTS, screen ? "display" : pt.spot ?? (SPOT[pt.material] === "paint" ? "gloss" : SPOT[pt.material])) : spot(OUT, OUT_SPOTS, pt.spot ?? SPOT[pt.material]));
        pt.material = screen ? XMAT.display : cabin ? XMAT.inside : XMAT.outside;
      }
    }
    // What the painter needs to know.
    const zs = [];
    for (let z = Z_NOSE; z > Z_TAIL - 0.02; z -= 0.04) zs.push(+z.toFixed(2));
    const E = S.engines?.[0];
    if (process.env.OUT_DIR) writeFileSync(join(process.env.OUT_DIR, `${ac.id}.json`), JSON.stringify({
      id: ac.id, livery: { ...LV, colours: ac.livery }, side: SIDE, zNose: Z_NOSE, zTail: Z_TAIL, arcs: zs.map((z) => [z, arcs(z).map(([y, a]) => [+y.toFixed(4), +a.toFixed(4)])]),
      ref: { top: CAB[1], bot: CAB[2], hw: CAB[0] }, windows: WIN.filter((w) => w.kind !== "windshield").map((w) => ({ z0: w.z0, z1: w.z1, a0: w.t0 > Math.PI / 2 ? null : arcAt((w.z0 + w.z1) / 2, w.t0), a1: w.t0 > Math.PI / 2 ? null : arcAt((w.z0 + w.z1) / 2, w.t1), r: w.r, kind: w.kind })).filter((w) => w.a0 !== null),
      panes: WIN.find((w) => w.kind === "windshield").polys.filter((p) => p[0][1] < Math.PI / 2).map((p) => p.map(([z, th]) => [z, arcAt(z, th)])),
      wing: { XE, XT, root: WG.rootChord, tip: WG.tipChord, flap: FLAP, aileron: AIL, fcut: FCUT, acut: ACUT, hull: halfW(WG.le0 - WG.rootChord / 2, wingY(0)) }, fin: { h: fin.tipLE.y - fin.rootLE.y, root: fin.rootChord, tip: fin.tipChord, rudder: RF, z: [fin.rootLE.z, fin.tipLE.z] }, tailplane: { w: HT.tipX, root: HT.root, tip: HT.tip, elevator: EF },
      nacelle: E ? { len: E.len, r: E.r } : null, strips: { door: [D.z0, D.z1, D.y0, D.y1] }, panel: rig.panelInfo ?? null, cabin: PAL, lining: { y0: AISLE, y1: TOP - LIN, ledge: LEDGE, head: HEADY }, gear: { noseZ: S.gear.noseZ }, prop: !!S.prop, engines: (S.engines?.length ? 2 : 1) + (S.centreEngine ? 1 : 0),
    }));
    delete rig.panelInfo;
  }
  for (const node of Object.values(nodes)) {
    if (node.parent) continue;
    if (node.translation) node.translation = [node.translation[0], node.translation[1] + LIFT, node.translation[2]];
    else for (const pt of node.parts) pt.geo.applyMatrix4(T(0, LIFT, 0));
  }
  rig.eye[1] += LIFT;
  rig.windowEye[1] += LIFT;
  for (const p of [rig.seat.hip, ...rig.seat.hands, ...rig.seat.feet]) p[1] = +(p[1] + LIFT).toFixed(3);
  for (const p of [rig.seat.hip, ...rig.seat.hands, ...rig.seat.feet]) for (let i = 0; i < 3; i++) p[i] = +p[i].toFixed(3);
  return { nodes, extraMaterials, rig };
}
