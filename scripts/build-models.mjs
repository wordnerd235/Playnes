// Builds "toy-real" GLB models for every aircraft in src/data/aircraft.ts, plus a hoop ring and
// a soft ground shadow. Real silhouettes and features in bright, clean shapes; no third-party
// model licensing needed.
//
// glTF conventions: +Y up, nose toward +Z, left wing toward +X. Origin = main-wheel contact point.
// Nodes the game animates:
//   gear                      shown when the gear is down
//   prop                      spins about its local Z
//   flapL flapR ailL ailR     rotate about their local X (the hinge line); negative = trailing edge down
//   elevL elevR rudder        same convention (rudder: positive = trailing edge to the right)
//   beacon strobe             blink
//
// Usage: node scripts/build-models.mjs

import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import * as THREE from "three";
import { mergeGeometries, mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
import { MeshBVH } from "three-mesh-bvh";
import { AIRCRAFT as STANDARD, NEW_AIRCRAFT } from "../src/data/aircraft.ts";
import { buildF16 } from "./model-f16.mjs";
import { buildC172 } from "./model-c172.mjs";
import { buildCh47 } from "./model-ch47.mjs";
import { buildPhenom300 } from "./model-phenom300.mjs";
import { buildJet } from "./jet-kit.mjs";
import { PHENOM300 } from "./spec-phenom300.mjs";
import { PC24 } from "./spec-pc24.mjs";
import { PRAETOR600 } from "./spec-praetor600.mjs";
import { LATITUDE } from "./spec-latitude.mjs";
import { CHALLENGER3500 } from "./spec-challenger3500.mjs";
import { PHENOM100 } from "./spec-phenom100.mjs";
import { FALCON8X } from "./spec-falcon8x.mjs";
import { HONDAJET } from "./spec-hondajet.mjs";
import { GLOBAL8000 } from "./spec-global8000.mjs";
import { PC12 } from "./spec-pc12.mjs";
import { G650ER } from "./spec-g650er.mjs";
import { G700 } from "./spec-g700.mjs";
import { LETTERS } from "./letters.mjs";
import { crc32, deflateSync } from "node:zlib";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = join(root, "public", "models");
mkdirSync(outDir, { recursive: true });

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const C = (hex) => new THREE.Color(hex);
const M = () => new THREE.Matrix4();
const T = (x, y, z) => M().makeTranslation(x, y, z);
const RX = (a) => M().makeRotationX(a);
const RY = (a) => M().makeRotationY(a);
const RZ = (a) => M().makeRotationZ(a);
const S = (x, y, z) => M().makeScale(x, y, z);
const chain = (...ms) => ms.reduce((acc, m) => acc.multiply(m), M());
const lerp = (a, b, t) => a + (b - a) * t;

// Materials (index into the glTF materials array).
const MAT = { paint: 0, glass: 1, metal: 2, rubber: 3, navRed: 4, navGreen: 5, white: 6, dark: 7 };
const MATERIALS = [
  { name: "paint", pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], metallicFactor: 0.2, roughnessFactor: 0.3 } },
  { name: "glass", pbrMetallicRoughness: { baseColorFactor: [0.06, 0.09, 0.14, 1], metallicFactor: 0.9, roughnessFactor: 0.05 } },
  { name: "metal", pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], metallicFactor: 0.85, roughnessFactor: 0.32 } },
  { name: "rubber", pbrMetallicRoughness: { baseColorFactor: [0.08, 0.08, 0.08, 1], metallicFactor: 0, roughnessFactor: 0.9 } },
  { name: "navRed", pbrMetallicRoughness: { baseColorFactor: [1, 0.1, 0.1, 1], metallicFactor: 0, roughnessFactor: 0.4 }, emissiveFactor: [1, 0.05, 0.05] },
  { name: "navGreen", pbrMetallicRoughness: { baseColorFactor: [0.1, 1, 0.3, 1], metallicFactor: 0, roughnessFactor: 0.4 }, emissiveFactor: [0.1, 1, 0.3] },
  { name: "white", pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], metallicFactor: 0, roughnessFactor: 0.4 }, emissiveFactor: [1, 1, 1] },
  { name: "dark", pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], metallicFactor: 0.1, roughnessFactor: 0.6 } },
];

/** A part = non-indexed geometry with normals + per-vertex colors, tagged with a material. */
function finish(geo, material, colorFn, matrix) {
  let g = geo.index ? geo : geo;
  g.deleteAttribute("uv");
  if (!g.attributes.normal) g.computeVertexNormals();
  if (matrix) g.applyMatrix4(matrix);
  if (g.index) g = g.toNonIndexed();
  const pos = g.attributes.position;
  const col = new Float32Array(pos.count * 3);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i < pos.count; i += 3) {
    a.fromBufferAttribute(pos, i);
    b.fromBufferAttribute(pos, i + 1);
    c.fromBufferAttribute(pos, i + 2);
    const centroid = a.add(b).add(c).divideScalar(3);
    const color = typeof colorFn === "function" ? colorFn(centroid) : colorFn;
    for (let k = 0; k < 3; k++) {
      col[(i + k) * 3] = color.r;
      col[(i + k) * 3 + 1] = color.g;
      col[(i + k) * 3 + 2] = color.b;
    }
  }
  g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  return { geo: g, material };
}

function smooth(g) {
  g.computeVertexNormals();
  return g;
}

/** Loft closed rings (each an array of Vector3, same length) into an indexed surface with end caps. */
function loft(rings, { capStart = true, capEnd = true } = {}) {
  const n = rings[0].length;
  const pos = [];
  for (const r of rings) for (const p of r) pos.push(p.x, p.y, p.z);
  const idx = [];
  for (let i = 0; i < rings.length - 1; i++) {
    for (let j = 0; j < n; j++) {
      const a = i * n + j, b = i * n + ((j + 1) % n), c = (i + 1) * n + j, d = (i + 1) * n + ((j + 1) % n);
      idx.push(a, c, b, b, c, d);
    }
  }
  const addCap = (ringIndex, flip) => {
    const r = rings[ringIndex];
    const center = r.reduce((acc, p) => acc.add(p.clone()), V(0, 0, 0)).divideScalar(n);
    const ci = pos.length / 3;
    pos.push(center.x, center.y, center.z);
    for (let j = 0; j < n; j++) {
      const a = ringIndex * n + j, b = ringIndex * n + ((j + 1) % n);
      if (flip) idx.push(ci, b, a);
      else idx.push(ci, a, b);
    }
  };
  if (capStart) addCap(0, false);
  if (capEnd) addCap(rings.length - 1, true);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  return orientOutward(g);
}

function orientOutward(g) {
  // Make triangle winding consistent with "away from the centroid" (works for convex-ish parts).
  const p = g.attributes.position;
  const idx = g.index.array;
  const c = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) c.add(V(p.getX(i), p.getY(i), p.getZ(i)));
  c.divideScalar(p.count);
  let pos = 0, neg = 0;
  const a = V(0, 0, 0), b = V(0, 0, 0), d = V(0, 0, 0);
  for (let i = 0; i < idx.length; i += 3) {
    a.fromBufferAttribute(p, idx[i]);
    b.fromBufferAttribute(p, idx[i + 1]);
    d.fromBufferAttribute(p, idx[i + 2]);
    const n = b.clone().sub(a).cross(d.clone().sub(a));
    const mid = a.clone().add(b).add(d).divideScalar(3).sub(c);
    if (n.dot(mid) >= 0) pos++;
    else neg++;
  }
  if (neg > pos) {
    for (let i = 0; i < idx.length; i += 3) {
      const t = idx[i + 1];
      idx[i + 1] = idx[i + 2];
      idx[i + 2] = t;
    }
  }
  return g;
}

// ---------------------------------------------------------------- airfoil

const AF_N = 14;
/** Closed airfoil loop in (x along chord 0..cut, y thickness), cambered slightly. */
function airfoilLoop(thickness, cut = 1, camber = 0.02) {
  const pts = [];
  const xs = [];
  for (let i = 0; i <= AF_N; i++) xs.push(cut * (1 - Math.cos((i / AF_N) * Math.PI)) / 2);
  const half = (x) => 5 * thickness * (0.2969 * Math.sqrt(x) - 0.126 * x - 0.3516 * x * x + 0.2843 * x ** 3 - 0.1036 * x ** 4);
  const cam = (x) => camber * 4 * x * (1 - x);
  for (let i = AF_N; i >= 0; i--) pts.push([xs[i], cam(xs[i]) + half(xs[i])]); // upper, TE -> LE
  for (let i = 1; i < AF_N; i++) pts.push([xs[i], cam(xs[i]) - half(xs[i])]); // lower, LE -> TE
  return pts;
}

/**
 * A lifting surface along a straight leading edge from `root` to `tip` (model space).
 * Chord runs toward -Z (aft); thickness along `up`. Stations: [{t, chord, cut}] where cut < 1
 * removes the aft part of the chord (space for a control surface).
 */
function surface({ rootLE, tipLE, rootChord, tipChord, thickness, up = V(0, 1, 0), stations, camber = 0.02 }) {
  const rings = [];
  for (const st of stations) {
    const le = rootLE.clone().lerp(tipLE, st.t);
    const chord = lerp(rootChord, tipChord, st.t);
    const loop = airfoilLoop(thickness, st.cut ?? 1, camber);
    rings.push(loop.map(([x, y]) => le.clone().add(V(0, 0, -x * chord)).add(up.clone().multiplyScalar(y * chord))));
  }
  return smooth(loft(rings));
}

/**
 * A hinged control surface. Returns { geo (in node-local space), translation, rotation }.
 * Hinge runs from `a` to `b` (model space); the surface extends aft from the hinge by
 * chordA/chordB. Local X = hinge direction, local -Z = aft (chord) direction.
 */
function controlSurface(a, b, chordA, chordB, thicknessA, aftHint = V(0, 0, -1)) {
  const h = b.clone().sub(a);
  const len = h.length();
  h.normalize();
  const aft = aftHint.clone().sub(h.clone().multiplyScalar(aftHint.dot(h))).normalize();
  const zAxis = aft.clone().negate();
  const yAxis = zAxis.clone().cross(h).normalize();
  const basis = new THREE.Matrix4().makeBasis(h, yAxis, zAxis);
  const q = new THREE.Quaternion().setFromRotationMatrix(basis);
  // Local geometry: wedge from hinge (thick) to trailing edge (thin).
  const rings = [];
  for (const t of [0, 1]) {
    const x = t * len;
    const ch = lerp(chordA, chordB, t);
    const th = thicknessA * lerp(1, chordB / chordA, t);
    rings.push([V(x, th / 2, 0), V(x, th * 0.1, -ch), V(x, -th * 0.1, -ch), V(x, -th / 2, 0), V(x, 0, th * 0.35)]);
  }
  const g = smooth(loft(rings));
  return { geo: g, translation: [a.x, a.y, a.z], rotation: [q.x, q.y, q.z, q.w] };
}

// ---------------------------------------------------------------- fuselage

/** Fuselage from stations (z, half-width, half-height, center-y), RADIAL points per ring. */
const RADIAL = 56;
function fuselageGeo(stations, radial = RADIAL) {
  const rings = stations.map(([z, hw, hh, yc]) => {
    const r = [];
    for (let j = 0; j < radial; j++) {
      const a = (j / radial) * Math.PI * 2;
      // Super-ellipse for a slightly boxy, airliner-like cross-section.
      const c = Math.cos(a), s = Math.sin(a);
      const e = 2.3; // keep in sync with E in buildAircraft
      const x = Math.sign(c) * Math.abs(c) ** (2 / e) * hw;
      const y = Math.sign(s) * Math.abs(s) ** (2 / e) * hh;
      r.push(V(x, yc + y, z));
    }
    return r;
  });
  return smooth(loft(rings));
}

function lathe(profile, segments, matrix) {
  const g = new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(Math.max(r, 0.0005), y)), segments);
  g.applyMatrix4(RX(Math.PI / 2)); // lathe axis Y -> Z (forward)
  if (matrix) g.applyMatrix4(matrix);
  return g;
}

function cylinderBetween(p0, p1, r, seg = 10) {
  const len = p0.distanceTo(p1);
  const g = new THREE.CylinderGeometry(r, r, len, seg);
  const q = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), p1.clone().sub(p0).normalize());
  g.applyMatrix4(new THREE.Matrix4().compose(p0.clone().add(p1).multiplyScalar(0.5), q, V(1, 1, 1)));
  return g;
}

// ---------------------------------------------------------------- aircraft

export const REGISTRATION = "PLAYNE123";

/**
 * The callsign painted on one side. `side` +1 = left (+X), -1 = right; the text reads
 * left-to-right for someone looking at that side. `xAt(z, y)` says roughly how far out the skin
 * is there. Returns a placeholder: the letters are cut to fit the skin itself once the whole
 * playne is built (paintLetters, below).
 */
function registration(text, side, xAt, y0, zMid, h) {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute([0, 0, 0, 0, 0, 0, 0, 0, 0], 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
  g.setIndex([0, 1, 2]);
  g.userData = { letters: { text, side, xAt, y0, zMid, h } };
  return [g];
}

/** The part of polygon `poly` ([[z, y], ...]) inside the triangle `tri` (either way round). */
function clipToTriangle(poly, tri) {
  const area = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const s = Math.sign(area(...tri));
  let out = poly;
  for (let e = 0; e < 3 && out.length; e++) {
    const a = tri[e], b = tri[(e + 1) % 3], next = [];
    for (let i = 0; i < out.length; i++) {
      const p = out[i], q = out[(i + 1) % out.length];
      const dp = s * area(a, b, p), dq = s * area(a, b, q);
      if (dp >= 0) next.push(p);
      if (dp * dq < 0) next.push([lerp(p[0], q[0], dp / (dp - dq)), lerp(p[1], q[1], dp / (dp - dq))]);
    }
    out = next;
  }
  return out;
}

// The callsign's picture: how much room is left around the letters (in letter heights), so the
// smaller copies the graphics chip makes of it keep clear edges.
const CALLSIGN_PAD = 0.25;
const callsignWidth = (text) => [...text].reduce((w, ch) => w + LETTERS[ch].w, 0);

/** The callsign as a small picture (PNG): white, see-through except for the letters. */
function callsignPng(text) {
  const H = 128, SS = 4;
  const w = callsignWidth(text) + 2 * CALLSIGN_PAD, k = H / (1 + 2 * CALLSIGN_PAD);
  const W = Math.ceil((w * k) / 4) * 4, kx = W / w;
  // Even-odd scanlines, 4 x 4 samples per pixel.
  const cover = new Uint16Array(W * H);
  let u = CALLSIGN_PAD;
  for (const ch of text) {
    const edges = LETTERS[ch].c.flatMap((c) => c.map((p, i) => [p, c[(i + 1) % c.length]]));
    for (let j = 0; j < H * SS; j++) {
      const y = 1 + CALLSIGN_PAD - (j + 0.5) / SS / k;
      const xs = edges.filter(([p, q]) => p[1] > y !== q[1] > y).map(([p, q]) => (u + p[0] + ((y - p[1]) / (q[1] - p[1])) * (q[0] - p[0])) * kx * SS).sort((m, n) => m - n);
      for (let i = 0; i + 1 < xs.length; i += 2) for (let x = Math.ceil(xs[i] - 0.5); x + 0.5 < xs[i + 1]; x++) cover[Math.floor(j / SS) * W + Math.floor(x / SS)]++;
    }
    u += LETTERS[ch].w;
  }
  const raw = Buffer.alloc(H * (1 + W * 2));
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    raw[y * (1 + W * 2) + 1 + x * 2] = 255;
    raw[y * (1 + W * 2) + 2 + x * 2] = Math.round((cover[y * W + x] * 255) / (SS * SS));
  }
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]), out = Buffer.alloc(8);
    out.writeUInt32BE(data.length, 0);
    out.writeUInt32BE(crc32(body), 4);
    return Buffer.concat([out.subarray(0, 4), body, out.subarray(4)]);
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(W, 0);
  head.writeUInt32BE(H, 4);
  head.set([8, 4, 0, 0, 0], 8); // 8 bits, grey + alpha
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", head), chunk("IDAT", deflateSync(raw, { level: 9 })), chunk("IEND", Buffer.alloc(0))]);
}

/**
 * Lay the callsigns on the skin: a small picture of the text, cut along the skin's own triangles
 * and laid 3 mm out, so it follows the skin exactly. (Until 22 Dec the letters were raised pixel
 * blocks at a worked-out distance; where the skin's flat faces bulged past that they went under
 * it. And as shapes, however exact, they broke up into specks from behind, where each stroke is
 * thinner than a pixel: a picture is smoothed by the graphics chip, shapes aren't.)
 * `material` is the material that carries the picture. Returns the picture, or null if this
 * playne has no callsign.
 */
function paintLetters(id, nodes, material) {
  let png = null;
  for (const node of Object.values(nodes)) {
    const marks = node.parts.filter((pt) => pt.geo.userData.letters);
    if (!marks.length) continue;
    const skin = node.parts.filter((pt) => !pt.noOcclude && !pt.noAO && pt.aoStrength === undefined);
    for (const mark of marks) {
      const { text, side, h, ...L } = mark.geo.userData.letters;
      png ??= callsignPng(text);
      // (Models are moved as a whole at the end; the placeholder, made at 0, says how far.)
      const moved = V().fromBufferAttribute(mark.geo.attributes.position, 0);
      const y0 = L.y0 + moved.y, zMid = L.zMid + moved.z;
      const xAt = (z, y) => L.xAt(z - moved.z, y - moved.y);
      const dir = side > 0 ? -1 : 1; // reading direction along Z
      const width = callsignWidth(text);
      const kx = Math.min(h, (h * 53) / 7 / width); // no longer than the space the old lettering had
      const halfZ = (width / 2 + CALLSIGN_PAD) * kx, halfY = (0.5 + CALLSIGN_PAD) * h;
      const z0 = zMid - halfZ, z1 = zMid + halfZ, ya = y0 - halfY, yb = y0 + halfY;
      const rect = [[z0, ya], [z1, ya], [z1, yb], [z0, yb]];
      const uvAt = (z, y) => [0.5 + (dir * (z - zMid)) / (2 * halfZ), 0.5 - (y - y0) / (2 * halfY)];
      const pos = [], nor = [], uv = [];
      let covered = 0;
      const areaOf = (q) => Math.abs(q.reduce((a, p, i) => a + p[0] * q[(i + 1) % q.length][1] - p[1] * q[(i + 1) % q.length][0], 0)) / 2;
      const A = [V(), V(), V()], N = [V(), V(), V()], fn = V(), e1 = V(), e2 = V();
      for (const pt of skin) {
        const P = pt.geo.attributes.position, Q = pt.geo.attributes.normal, idx = pt.geo.index;
        for (let i = 0; i < (idx ? idx.count : P.count); i += 3) {
          for (let k = 0; k < 3; k++) { const v = idx ? idx.getX(i + k) : i + k; A[k].fromBufferAttribute(P, v); N[k].fromBufferAttribute(Q, v); }
          if (Math.max(A[0].z, A[1].z, A[2].z) < z0 || Math.min(A[0].z, A[1].z, A[2].z) > z1 || Math.max(A[0].y, A[1].y, A[2].y) < ya || Math.min(A[0].y, A[1].y, A[2].y) > yb) continue;
          fn.crossVectors(e1.subVectors(A[1], A[0]), e2.subVectors(A[2], A[0])).normalize();
          if (fn.x * side < 0) fn.negate();
          // Only skin that faces this side.
          if (fn.x * side < 0.2) continue;
          // (Some engine covers have their normals pointing in.)
          if ((N[0].x + N[1].x + N[2].x) * side < 0) for (const n of N) n.negate();
          const flat = A.map((a) => [a.z, a.y]);
          const d = (flat[1][0] - flat[0][0]) * (flat[2][1] - flat[0][1]) - (flat[2][0] - flat[0][0]) * (flat[1][1] - flat[0][1]);
          if (Math.abs(d) < 1e-10) continue;
          const q = clipToTriangle(rect, flat);
          if (q.length < 3 || areaOf(q) < 1e-9) continue;
          const pts = q.map(([z, y]) => {
            const b = ((z - flat[0][0]) * (flat[2][1] - flat[0][1]) - (flat[2][0] - flat[0][0]) * (y - flat[0][1])) / d;
            const c = ((flat[1][0] - flat[0][0]) * (y - flat[0][1]) - (z - flat[0][0]) * (flat[1][1] - flat[0][1])) / d;
            const mix3 = (M) => V().addScaledVector(M[0], 1 - b - c).addScaledVector(M[1], b).addScaledVector(M[2], c);
            return { p: mix3(A), n: mix3(N).normalize(), t: uvAt(z, y) };
          });
          // The skin meant, not something else at the same height (the body behind an engine).
          if (Math.abs(pts[0].p.x * side - xAt(q[0][0], q[0][1])) > 0.08) continue;
          covered += areaOf(q);
          for (let k = 1; k + 1 < pts.length; k++) {
            const tri = [pts[0], pts[k], pts[k + 1]];
            // Wound to face outwards.
            if (e1.subVectors(tri[1].p, tri[0].p).cross(e2.subVectors(tri[2].p, tri[0].p)).x * side < 0) tri.reverse();
            for (const { p, n, t } of tri) { pos.push(p.x + fn.x * 0.003, p.y + fn.y * 0.003, p.z + fn.z * 0.003); nor.push(n.x, n.y, n.z); uv.push(...t); }
          }
        }
      }
      const share = covered / (4 * halfZ * halfY);
      if (share < 0.97 || share > 1.1) console.warn(`${id}: the ${side > 0 ? "left" : "right"} callsign covers ${(share * 100).toFixed(0)}% of its place`);
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
      g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
      const c = mark.geo.attributes.color, col = new Float32Array(pos.length);
      for (let i = 0; i < col.length; i += 3) { col[i] = c.getX(0); col[i + 1] = c.getY(0); col[i + 2] = c.getZ(0); }
      g.setAttribute("color", new THREE.BufferAttribute(col, 3));
      mark.geo = mergeVertices(g, 1e-5);
      mark.material = material;
    }
  }
  return png;
}

function buildAircraft(ac) {
  const s = ac.shape;
  const L = s.length;
  const D = s.fuselageDiameter;
  const R = D / 2;
  const semi = s.span / 2;
  const sweep = (s.sweepDeg * Math.PI) / 180;
  const body = C(ac.livery.body);
  const stripe = C(ac.livery.stripe);
  const accent = C(ac.livery.accent);
  const belly = body.clone().lerp(C("#9aa3ad"), 0.25);
  const isProp = s.engines === "prop-nose";
  const highWing = s.wing === "high";
  const fighter = s.engines === "fighter";

  const gearH = highWing ? 0.95 : Math.max(0.6, D * 0.42);
  const cy = gearH + R;
  const noseZ = L / 2;
  const tailZ = -L / 2;

  const nodes = {}; // name -> { parts: [], translation?, rotation? }
  const add = (node, part) => (nodes[node] ??= { parts: [] }).parts.push(part);

  // ---------------- fuselage
  const st = [];
  // Stations: denser toward the nose so the windshield edge stays clean.
  const ts = [];
  for (let i = 0; i <= 26; i++) ts.push((i / 26) * 0.78);
  for (let i = 1; i <= 24; i++) ts.push(0.78 + (i / 24) * 0.22);
  for (const t of ts) {
    const z = lerp(tailZ, noseZ, t);
    let k; // size factor
    let yOff = 0;
    if (fighter) {
      // Fighter: straight tube to the engine nozzle, long pointed radome.
      if (t < 0.1) k = 0.72 + 0.28 * (t / 0.1);
      else if (t < 0.6) k = 1;
      else {
        const u = (t - 0.6) / 0.4;
        k = Math.max(0.03, (1 - u) ** 0.8);
        yOff = -R * 0.1 * u;
      }
    } else if (t < 0.32) {
      const u = t / 0.32;
      k = 0.16 + 0.84 * Math.sin((u * Math.PI) / 2) ** 0.85;
      yOff = R * 0.5 * (1 - u) ** 1.6; // upswept tail cone
    } else if (t < 0.8) {
      k = 1;
    } else {
      const u = (t - 0.8) / 0.2;
      k = Math.sqrt(Math.max(0.0004, 1 - u ** (isProp ? 2.6 : 2.1)));
      yOff = -R * 0.12 * u * u; // nose droops a little
      if (isProp) k = Math.max(k, 0.45);
    }
    const hw = R * k * (isProp && t > 0.85 ? 0.9 : 1);
    const hh = R * k * 1.02;
    st.push([z, hw, hh, cy + yOff]);
  }
  const fus = fuselageGeo(st);
  const wsStart = noseZ - Math.max(D * 1.15, L * 0.11);
  const wsEnd = noseZ - (isProp ? L * 0.02 : D * 0.32);
  // Local (per-station) normalized coordinates so paint lines follow the fuselage shape.
  const stationAt = (z) => {
    for (let i = 0; i < st.length - 1; i++) {
      if (z >= st[i][0] && z <= st[i + 1][0]) {
        const t = (z - st[i][0]) / (st[i + 1][0] - st[i][0]);
        return { hw: lerp(st[i][1], st[i + 1][1], t), hh: lerp(st[i][2], st[i + 1][2], t), yc: lerp(st[i][3], st[i + 1][3], t) };
      }
    }
    const e = z < st[0][0] ? st[0] : st[st.length - 1];
    return { hw: e[1], hh: e[2], yc: e[3] };
  };
  const local = (p) => {
    const sa = stationAt(p.z);
    return { nx: p.x / Math.max(1e-3, sa.hw), ny: (p.y - sa.yc) / Math.max(1e-3, sa.hh) };
  };
  // Surface-grid coordinates: station index along the body and radial "row" angle, so paint
  // boundaries follow whole quads (no zig-zag edges).
  const E = 2.3;
  const rowAngle = (p) => {
    const { nx, ny } = local(p);
    const c = Math.sign(nx) * Math.abs(nx) ** (E / 2);
    const sn = Math.sign(ny) * Math.abs(ny) ** (E / 2);
    const step = (Math.PI * 2) / RADIAL;
    const a = Math.atan2(sn, c);
    return (Math.floor(a / step) + 0.5) * step; // centre angle of the quad's row
  };
  const stationIndex = (z) => {
    for (let i = 0; i < st.length - 1; i++) if (z >= st[i][0] && z < st[i + 1][0]) return i;
    return st.length - 1;
  };
  const stripeAt = (p) => {
    const sa = Math.sin(rowAngle(p));
    return sa > -0.36 && sa < -0.1;
  };
  // Split triangles into paint and glass (windshield).
  const fusPaint = [];
  const fusGlass = [];
  {
    const g = fus.toNonIndexed();
    const pos = g.attributes.position;
    const nor = g.attributes.normal;
    const a = V(0, 0, 0), b = V(0, 0, 0), c = V(0, 0, 0);
    for (let i = 0; i < pos.count; i += 3) {
      a.fromBufferAttribute(pos, i);
      b.fromBufferAttribute(pos, i + 1);
      c.fromBufferAttribute(pos, i + 2);
      const m = a.clone().add(b).add(c).divideScalar(3);
      const zi = stationIndex(m.z);
      const zt = (st[zi][0] - wsStart) / (wsEnd - wsStart);
      const ang = rowAngle(m);
      const sa = Math.sin(ang);
      const ca = Math.abs(Math.cos(ang));
      const glass = !fighter && zt >= 0 && zt <= 1 && sa > 0.18 && (sa < 0.93 || zt < 0.35) && ca > 0.02 + zt * 0.1;
      (glass ? fusGlass : fusPaint).push(i);
    }
    const pick = (list) => {
      const p = new Float32Array(list.length * 9), n = new Float32Array(list.length * 9);
      list.forEach((i, k) => {
        for (let v = 0; v < 3; v++) for (let d = 0; d < 3; d++) {
          p[k * 9 + v * 3 + d] = pos.array[(i + v) * 3 + d];
          n[k * 9 + v * 3 + d] = nor.array[(i + v) * 3 + d];
        }
      });
      const out = new THREE.BufferGeometry();
      out.setAttribute("position", new THREE.BufferAttribute(p, 3));
      out.setAttribute("normal", new THREE.BufferAttribute(n, 3));
      return out;
    };
    add("body", finish(pick(fusPaint), MAT.paint, (p) => (stripeAt(p) ? stripe : Math.sin(rowAngle(p)) < -0.7 ? belly : body)));
    add("body", finish(pick(fusGlass), MAT.glass, C("#ffffff")));
  }

  // Cabin windows and door outline.
  const oval = ac.maker === "Gulfstream";
  const nWin = fighter ? 0 : Math.max(2, Math.round((L * 0.36) / (oval ? 1.25 : 0.95)));
  if (fighter) {
    // Bubble canopy (gold-tinted) and its frame.
    const cz = noseZ - L * 0.3;
    add("body", finish(new THREE.SphereGeometry(1, 28, 16, 0, Math.PI * 2, 0, Math.PI / 2), MAT.glass, C("#f0d78a"), chain(T(0, cy + R * 0.62, cz), S(R * 0.55, R * 0.72, L * 0.13))));
    add("body", finish(new THREE.TorusGeometry(1, 0.06, 6, 24, Math.PI), MAT.dark, C("#2a2f35"), chain(T(0, cy + R * 0.62, cz - L * 0.04), S(R * 0.56, R * 0.74, 1), RZ(0))));
    // Belly air intake under the cockpit.
    const iz = noseZ - L * 0.42;
    add("body", finish(new THREE.CylinderGeometry(R * 0.5, R * 0.42, L * 0.2, 20, 1, true), MAT.paint, body, chain(T(0, cy - R * 0.95, iz - L * 0.06), RX(Math.PI / 2), S(1.1, 1, 0.75))));
    add("body", finish(new THREE.CircleGeometry(R * 0.44, 20), MAT.dark, C("#15191d"), chain(T(0, cy - R * 0.95, iz + L * 0.04), S(1.1, 0.75, 1))));
    // Engine nozzle.
    add("body", finish(lathe([[R * 0.7, 0], [R * 0.66, -0.25], [R * 0.6, -0.75], [R * 0.52, -0.8]], 24), MAT.metal, C("#5d646c"), T(0, cy, tailZ + 0.05)));
    add("body", finish(new THREE.CircleGeometry(R * 0.5, 20), MAT.dark, C("#1b1f23"), chain(T(0, cy, tailZ - 0.7), RY(Math.PI))));
  }
  const winStart = wsStart - D * 0.75;
  const winSpacing = oval ? 1.25 : 0.95;
  for (let i = 0; i < nWin; i++) {
    const z = winStart - i * winSpacing;
    for (const side of [1, -1]) {
      const w = new THREE.CylinderGeometry(1, 1, 0.05, 16);
      const ww = oval ? 0.3 : 0.22;
      const wh = oval ? 0.24 : 0.2;
      add("body", finish(w, MAT.glass, C("#ffffff"), chain(T(side * R * 1.005, cy + R * 0.18, z), RZ(Math.PI / 2), S(wh, 1, ww))));
    }
  }

  // Registration (callsign) on both sides of the rear fuselage.
  {
    let h = Math.min(0.42, Math.max(0.24, D * 0.24));
    let zMid = fighter ? tailZ + L * 0.36 : tailZ + L * (isProp ? 0.27 : 0.34);
    if (s.engines === "rear-twin" || s.engines === "rear-tri") {
      // Between the last cabin window and the engines (which would hide it).
      const winEnd = winStart - (nWin - 1) * winSpacing - 0.35;
      const nacFront = tailZ + L * 0.24 + Math.max(1.7, L * 0.17) / 2 + 0.2;
      h = Math.max(0.16, Math.min(h, (winEnd - nacFront) / 7.8));
      zMid = (winEnd + nacFront) / 2;
    }
    const y0 = fighter ? cy - R * 0.25 : cy - R * 0.12;
    const lum = (c) => 0.3 * c.r + 0.59 * c.g + 0.11 * c.b;
    const ink = lum(body) > 0.55 ? C("#1d2733") : C("#f4f6f8");
    for (const side of [1, -1]) {
      for (const b of registration(REGISTRATION, side, (z) => stationAt(z).hw, y0, zMid, h)) add("body", finish(b, MAT.paint, ink));
    }
  }

  // ---------------- wing
  const rootChord = Math.max(1.5, L * (fighter ? 0.34 : highWing ? 0.17 : 0.2));
  const tipChord = rootChord * (fighter ? 0.22 : highWing ? 0.92 : 0.38);
  const wingZ = fighter ? L * 0.1 : highWing ? L * 0.13 : L * 0.08; // leading edge at root
  const wingY = highWing ? cy + R * 0.98 : s.wing === "mid" ? cy - R * 0.1 : cy - R * 0.62;
  const dihedral = highWing ? 0.025 : fighter ? 0 : 0.07;
  const thick = fighter ? 0.05 : 0.13;
  const flapEnd = isProp && highWing ? 0.55 : 0.62; // fraction of semi-span
  const ailEnd = 0.93;
  const cf = highWing ? 0.28 : 0.27; // control surface chord fraction
  const rootT = R * 0.6 / semi;
  for (const side of [1, -1]) {
    const rootLE = V(side * R * 0.5, wingY, wingZ);
    const tipLE = V(side * semi, wingY + Math.tan(dihedral) * semi, wingZ - Math.tan(sweep) * semi);
    const stations = [
      { t: 0, cut: 1 },
      { t: rootT, cut: 1 },
      { t: rootT + 0.001, cut: 1 - cf },
      { t: flapEnd, cut: 1 - cf },
      { t: flapEnd + 0.001, cut: 1 - cf },
      { t: ailEnd, cut: 1 - cf },
      { t: ailEnd + 0.001, cut: 1 },
      { t: 1, cut: 1 },
    ];
    add("body", finish(surface({ rootLE, tipLE, rootChord, tipChord, thickness: thick, stations }), MAT.paint, body));

    // Hinged surfaces: hinge line at (1-cf) chord.
    const hingeAt = (t) => {
      const le = rootLE.clone().lerp(tipLE, t);
      const ch = lerp(rootChord, tipChord, t);
      return { p: le.add(V(0, 0, -(1 - cf) * ch)), ch: ch * cf, th: ch * thick * 0.55 };
    };
    const mk = (t0, t1, name, color) => {
      const h0 = hingeAt(t0), h1 = hingeAt(t1);
      // Hinge direction always toward +X so "negative = trailing edge down" holds on both sides.
      const [a, b, ca, cb] = side > 0 ? [h0.p, h1.p, h0.ch, h1.ch] : [h1.p, h0.p, h1.ch, h0.ch];
      const cs = controlSurface(a, b, ca, cb, h0.th);
      nodes[name] = { parts: [finish(cs.geo, MAT.paint, color)], translation: cs.translation, rotation: cs.rotation };
    };
    mk(rootT + 0.002, flapEnd - 0.002, side > 0 ? "flapL" : "flapR", body.clone().lerp(C("#c8ccd2"), 0.4));
    mk(flapEnd + 0.003, ailEnd - 0.002, side > 0 ? "ailL" : "ailR", body);

    // Winglet
    if (s.winglets) {
      const wlH = Math.max(0.7, semi * 0.13);
      const base = tipLE.clone();
      const top = base.clone().add(V(side * wlH * 0.25, wlH, -wlH * 0.7));
      const wl = surface({ rootLE: base, tipLE: top, rootChord: tipChord * 0.95, tipChord: tipChord * 0.4, thickness: 0.1, up: V(-side, 0.25, 0).normalize(), stations: [{ t: 0 }, { t: 1 }], camber: 0 });
      add("body", finish(wl, MAT.paint, accent));
    }
    // Fighter wingtip launch rails.
    if (fighter) add("body", finish(cylinderBetween(V(side * (semi + 0.05), wingY, wingZ - Math.tan(sweep) * semi + 0.4), V(side * (semi + 0.05), wingY, wingZ - Math.tan(sweep) * semi - tipChord - 0.6), 0.07), MAT.paint, C("#e8ebee")));
    // Nav light (red left/port, green right/starboard) and strobe.
    const lightPos = tipLE.clone().add(V(side * 0.05, 0, -tipChord * 0.15));
    add("body", finish(new THREE.SphereGeometry(Math.max(0.07, D * 0.04), 10, 8), side > 0 ? MAT.navRed : MAT.navGreen, C("#ffffff"), T(lightPos.x, lightPos.y, lightPos.z)));
    add("strobe", finish(new THREE.SphereGeometry(Math.max(0.06, D * 0.035), 8, 6), MAT.white, C("#ffffff"), T(lightPos.x, lightPos.y, lightPos.z - 0.18)));
    // High-wing struts
    if (highWing) {
      add("body", finish(cylinderBetween(V(side * R * 0.85, cy - R * 0.45, wingZ - rootChord * 0.3), V(side * semi * 0.48, wingY - 0.04, wingZ - rootChord * 0.35), 0.045), MAT.paint, body));
    }
  }
  // Wing-to-body fairing for low wings
  if (!highWing && !fighter) {
    add("body", finish(new THREE.SphereGeometry(1, 20, 10), MAT.paint, belly, chain(T(0, wingY + R * 0.1, wingZ - rootChord * 0.45), S(R * 1.02, R * 0.42, rootChord * 0.75))));
  }

  // ---------------- tail
  const finRoot = L * (fighter ? 0.2 : 0.19);
  const finTip = finRoot * (s.tail === "t-tail" ? 0.65 : 0.55);
  const finH = L * (s.tail === "t-tail" ? 0.18 : 0.16) + 0.35;
  const finSweep = ((isProp ? 28 : fighter ? 47 : 40) * Math.PI) / 180;
  const finLEz = tailZ + finRoot * 1.05;
  const finBaseY = st[2][3] + st[2][2] * 0.7;
  const finRootLE = V(0, finBaseY, finLEz);
  const finTipLE = V(0, finBaseY + finH, finLEz - Math.tan(finSweep) * finH);
  const rf = 0.3;
  add("body", finish(surface({ rootLE: finRootLE, tipLE: finTipLE, rootChord: finRoot, tipChord: finTip, thickness: 0.11, up: V(1, 0, 0), stations: [{ t: 0, cut: 1 - rf }, { t: 1, cut: 1 - rf }], camber: 0 }), MAT.paint, stripe));
  {
    const a = finRootLE.clone().add(V(0, 0, -(1 - rf) * finRoot));
    const b = finTipLE.clone().add(V(0, 0, -(1 - rf) * finTip));
    const cs = controlSurface(a, b, rf * finRoot, rf * finTip, finRoot * 0.11 * 0.5);
    nodes.rudder = { parts: [finish(cs.geo, MAT.paint, stripe)], translation: cs.translation, rotation: cs.rotation };
  }
  add("beacon", finish(new THREE.SphereGeometry(Math.max(0.08, D * 0.05), 10, 8), MAT.navRed, C("#ffffff"), T(0, cy + R * 1.0, wingZ - rootChord * 0.4)));
  add("body", finish(new THREE.SphereGeometry(0.07, 8, 6), MAT.white, C("#ffffff"), T(0, finBaseY - 0.1, tailZ + 0.05)));

  // Horizontal tail
  const hsSemi = Math.max(1.6, semi * 0.36);
  const hsRoot = finRoot * 0.72;
  const hsTip = hsRoot * 0.55;
  const hsSweep = Math.min(sweep * 1.15 + 0.08, 0.7);
  let hsY = st[3][3] + R * 0.05;
  let hsZ = tailZ + hsRoot * 1.15;
  if (s.tail === "t-tail") {
    hsY = finTipLE.y - 0.04;
    hsZ = finTipLE.z + finTip * 0.05;
    add("body", finish(lathe([[0.001, -finTip * 0.55], [finTip * 0.09, -finTip * 0.35], [finTip * 0.1, finTip * 0.2], [0.001, finTip * 0.5]], 14), MAT.paint, stripe, T(0, hsY, hsZ - finTip * 0.45)));
  } else if (s.tail === "cruciform") {
    hsY = finBaseY + finH * 0.42;
    hsZ = finLEz - Math.tan(finSweep) * finH * 0.42;
  }
  const ef = 0.32;
  for (const side of [1, -1]) {
    const rootLE = V(side * (s.tail === "conventional" ? R * 0.2 : 0.05), hsY, hsZ);
    const tipLE = V(side * hsSemi, hsY + (s.tail === "conventional" ? 0.15 : 0), hsZ - Math.tan(hsSweep) * hsSemi);
    add("body", finish(surface({ rootLE, tipLE, rootChord: hsRoot, tipChord: hsTip, thickness: 0.1, stations: [{ t: 0, cut: 1 - ef }, { t: 1, cut: 1 - ef }], camber: 0 }), MAT.paint, s.tail === "t-tail" ? stripe : body));
    const a0 = rootLE.clone().add(V(0, 0, -(1 - ef) * hsRoot));
    const b0 = tipLE.clone().add(V(0, 0, -(1 - ef) * hsTip));
    const [a, b, ca, cb] = side > 0 ? [a0, b0, ef * hsRoot, ef * hsTip] : [b0, a0, ef * hsTip, ef * hsRoot];
    const cs = controlSurface(a, b, ca, cb, hsRoot * 0.1 * 0.5);
    nodes[side > 0 ? "elevL" : "elevR"] = { parts: [finish(cs.geo, MAT.paint, s.tail === "t-tail" ? stripe : body)], translation: cs.translation, rotation: cs.rotation };
  }

  // ---------------- engines
  const nacLen = Math.max(1.7, L * 0.17);
  const nacR = Math.max(0.36, L * 0.031 + 0.13);
  const nacelle = (pos, color) => {
    const prof = [[nacR * 0.86, -nacLen / 2], [nacR * 0.98, -nacLen * 0.25], [nacR, nacLen * 0.15], [nacR * 0.97, nacLen * 0.42], [nacR * 0.9, nacLen / 2]];
    add("body", finish(lathe(prof, 24), MAT.paint, color, T(pos.x, pos.y, pos.z)));
    add("body", finish(lathe([[nacR * 0.9, nacLen / 2], [nacR * 0.82, nacLen / 2 + 0.03], [nacR * 0.74, nacLen / 2 - 0.04]], 24), MAT.metal, C("#d7dbe0"), T(pos.x, pos.y, pos.z)));
    add("body", finish(new THREE.CircleGeometry(nacR * 0.76, 20), MAT.dark, C("#20252b"), chain(T(pos.x, pos.y, pos.z + nacLen / 2 - 0.08))));
    add("body", finish(lathe([[nacR * 0.6, -nacLen / 2 + 0.02], [nacR * 0.3, -nacLen / 2 - nacR * 0.6], [0.001, -nacLen / 2 - nacR * 0.75]], 16), MAT.metal, C("#8c939b"), T(pos.x, pos.y, pos.z)));
  };
  if (s.engines === "rear-twin" || s.engines === "rear-tri") {
    const ez = tailZ + L * 0.24;
    const ey = cy + R * 0.32;
    for (const side of [1, -1]) {
      const ex = side * (R * 0.92 + nacR * 1.15);
      nacelle(V(ex, ey, ez), accent);
      add("body", finish(new THREE.BoxGeometry(Math.abs(ex) - R * 0.6, nacR * 0.3, nacLen * 0.45), MAT.paint, body, T(side * (R * 0.6 + (Math.abs(ex) - R * 0.6) / 2), ey, ez)));
    }
    if (s.engines === "rear-tri") {
      nacelle(V(0, cy + R + nacR * 0.45, ez - nacLen * 0.1), accent);
    }
  } else if (s.engines === "over-wing") {
    for (const side of [1, -1]) {
      const t = 0.38;
      const x = side * semi * t;
      const z = wingZ - Math.tan(sweep) * semi * t - rootChord * 0.3;
      const y = wingY + Math.tan(dihedral) * semi * t + rootChord * thick * 0.6 + nacR * 1.3;
      nacelle(V(x, y, z), accent);
      add("body", finish(new THREE.BoxGeometry(0.14, nacR * 1.1, nacLen * 0.55), MAT.paint, body, T(x, y - nacR * 0.95, z - nacLen * 0.05)));
    }
  } else if (isProp) {
    const spinnerLen = R * 0.9;
    add("body", finish(lathe([[R * 0.42, 0], [R * 0.36, spinnerLen * 0.5], [R * 0.16, spinnerLen * 0.9], [0.001, spinnerLen]], 20), MAT.paint, accent, T(0, cy - R * 0.05, noseZ - 0.05)));
    // PC-12 exhaust stacks
    if (ac.id === "pc12") for (const side of [1, -1]) add("body", finish(cylinderBetween(V(side * R * 0.8, cy, noseZ - R * 1.4), V(side * R * 1.05, cy - 0.05, noseZ - R * 1.8), 0.12), MAT.metal, C("#5b6066")));
    const blades = ac.id === "pc12" ? 5 : 2;
    const bladeLen = ac.id === "pc12" ? 1.3 : 0.95;
    const parts = [];
    for (let i = 0; i < blades; i++) {
      const prof = [];
      const b = new THREE.BoxGeometry(0.18, bladeLen, 0.035, 1, 6, 1);
      const p = b.attributes.position;
      for (let k = 0; k < p.count; k++) {
        const y = p.getY(k) + bladeLen / 2;
        const t = y / bladeLen;
        p.setX(k, p.getX(k) * (1 - 0.5 * t) * (t < 0.05 ? 0.6 : 1));
        p.setY(k, y);
        // twist
        const ang = (1 - t) * 0.5;
        const x = p.getX(k), z = p.getZ(k);
        p.setX(k, x * Math.cos(ang) - z * Math.sin(ang));
        p.setZ(k, x * Math.sin(ang) + z * Math.cos(ang));
      }
      void prof;
      b.computeVertexNormals();
      parts.push(finish(b, MAT.dark, C("#2c3036"), RZ((i / blades) * Math.PI * 2)));
    }
    nodes.prop = { parts, translation: [0, cy - R * 0.05, noseZ + spinnerLen * 0.35] };
  }

  // ---------------- landing gear (wheel bottoms at y = 0)
  const wr = Math.max(0.24, D * 0.16);
  const mainX = highWing ? 1.25 : Math.max(R * 1.25, semi * 0.24);
  const noseGearZ = noseZ - Math.max(D * 0.85, L * 0.12);
  const gearNode = s.fixedGear ? "body" : "gear";
  const wheel = (x, y, z, r, w) => {
    add(gearNode, finish(new THREE.TorusGeometry(r * 0.72, r * 0.3, 10, 20), MAT.rubber, C("#ffffff"), chain(T(x, y, z), RY(Math.PI / 2))));
    add(gearNode, finish(new THREE.CylinderGeometry(r * 0.5, r * 0.5, w * 0.9, 16), MAT.metal, C("#c9ced4"), chain(T(x, y, z), RZ(Math.PI / 2))));
  };
  for (const side of [1, -1]) {
    wheel(side * mainX, wr, 0, wr, wr * 0.7);
    add(gearNode, finish(cylinderBetween(V(side * mainX, wr, 0), V(side * Math.min(mainX, R * 0.85), cy - R * 0.55, 0.15), wr * 0.2), MAT.metal, C("#aeb4bb")));
    if (s.fixedGear) add("body", finish(new THREE.SphereGeometry(1, 14, 10), MAT.paint, stripe, chain(T(side * mainX, wr * 1.1, 0), S(wr * 0.42, wr * 0.75, wr * 1.25))));
  }
  wheel(0, wr * 0.8, noseGearZ, wr * 0.8, wr * 0.55);
  add(gearNode, finish(cylinderBetween(V(0, wr * 0.8, noseGearZ), V(0, cy - R * 0.6, noseGearZ - 0.12), wr * 0.18), MAT.metal, C("#aeb4bb")));

  return nodes;
}

function buildRing() {
  return { ring: { parts: [finish(new THREE.TorusGeometry(1, 0.07, 12, 56), MAT.paint, C("#ffffff"))] } };
}

function buildShadow() {
  // Soft dark disc (alpha in vertex colors) for a fake ground shadow.
  const seg = 32;
  const pos = [], col = [], nor = [];
  const rings = [0, 0.55, 1];
  const alpha = [0.55, 0.35, 0];
  for (let r = 0; r < rings.length - 1; r++) {
    for (let j = 0; j < seg; j++) {
      const a0 = (j / seg) * Math.PI * 2, a1 = ((j + 1) / seg) * Math.PI * 2;
      const pts = [
        [rings[r], a0, alpha[r]], [rings[r + 1], a0, alpha[r + 1]], [rings[r + 1], a1, alpha[r + 1]],
        [rings[r], a0, alpha[r]], [rings[r + 1], a1, alpha[r + 1]], [rings[r], a1, alpha[r]],
      ];
      for (const [rr, a, al] of pts) {
        pos.push(Math.cos(a) * rr, 0, Math.sin(a) * rr);
        nor.push(0, 1, 0);
        col.push(0, 0, 0, al);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 4));
  return { shadow: { parts: [{ geo: g, material: 8 }] } };
}

function buildVaporCone() {
  // Transonic "vapor cone": a soft white bell around the fuselage, apex forward (+Z),
  // unit radius at the back. Alpha in vertex colors, streaky so it looks like condensation.
  const seg = 48;
  const st = 12;
  const pos = [], col = [], nor = [];
  const ring = (i) => {
    const u = i / (st - 1); // 0 front .. 1 back
    const z = 0.35 - u * 0.95;
    const r = 0.1 + 0.9 * u ** 0.55;
    const alpha = Math.sin(Math.PI * Math.min(1, u * 1.15)) ** 1.4 * 0.75;
    return { z, r, alpha };
  };
  for (let i = 0; i < st - 1; i++) {
    const A = ring(i), B = ring(i + 1);
    for (let j = 0; j < seg; j++) {
      const a0 = (j / seg) * Math.PI * 2, a1 = ((j + 1) / seg) * Math.PI * 2;
      const streak = (a) => 0.7 + 0.3 * Math.sin(a * 9 + i * 1.7) * Math.sin(a * 4 + 0.6);
      const quad = [[A, a0], [B, a0], [B, a1], [A, a0], [B, a1], [A, a1]];
      for (const [R, a] of quad) {
        pos.push(Math.cos(a) * R.r, Math.sin(a) * R.r, R.z);
        nor.push(Math.cos(a), Math.sin(a), 0.3);
        col.push(1, 1, 1, Math.max(0, Math.min(1, R.alpha * streak(a))));
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 4));
  return { cone: { parts: [{ geo: g, material: 8 }] } };
}

// ---------------------------------------------------------------- GLB writer


// ---------------------------------------------------------------- detailed models (v3)
//
// Newer models (scripts/model-*.mjs) use indexed geometry with a colour per vertex, a node
// hierarchy (`parent`), and soft shadows baked into the colours ("ambient occlusion": creases,
// wheel wells and the places where parts meet get darker), so they look lit and solid at no
// cost while flying.

/** A part with smooth shading and a colour per vertex: colorFn(position, normal) or a Color. */
function part(geo, material, colorFn, opts = {}) {
  let g = geo;
  g.deleteAttribute("uv");
  if (!g.index) g = mergeVertices(g, 1e-5);
  if (!g.attributes.normal || opts.smooth) g.computeVertexNormals();
  const pos = g.attributes.position, nor = g.attributes.normal;
  const col = new Float32Array(pos.count * 3);
  const p = new THREE.Vector3(), n = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    const c = typeof colorFn === "function" ? colorFn(p.fromBufferAttribute(pos, i), n.fromBufferAttribute(nor, i)) : colorFn;
    col[i * 3] = c.r;
    col[i * 3 + 1] = c.g;
    col[i * 3 + 2] = c.b;
  }
  g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  return { geo: g, material, ...opts };
}

/** Flat-shaded copy (every face its own normal), e.g. the petals of a jet nozzle. */
function faceted(geo) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.deleteAttribute("normal");
  g.computeVertexNormals();
  return mergeVertices(g, 1e-5);
}

/** An open sheet through rows of points (each row the same length): indexed, not wrapped. */
function sheet(rows) {
  const n = rows[0].length;
  const pos = [];
  for (const r of rows) for (const p of r) pos.push(p.x, p.y, p.z);
  const idx = [];
  for (let i = 0; i < rows.length - 1; i++) for (let j = 0; j < n - 1; j++) {
    const a = i * n + j, b = a + 1, c = a + n, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Smooth curve through keys [[z, a, b, ...], ...] (sorted by z, either way): returns f(z) -> [a, b, ...]. */
function curve(keys) {
  const ks = [...keys].sort((p, q) => p[0] - q[0]);
  const m = ks[0].length - 1;
  // Monotone-ish cubic (Catmull-Rom tangents, clamped) per column.
  const tang = ks.map((k, i) => {
    const a = ks[Math.max(0, i - 1)], b = ks[Math.min(ks.length - 1, i + 1)];
    return Array.from({ length: m }, (_, c) => (b[0] === a[0] ? 0 : (b[c + 1] - a[c + 1]) / (b[0] - a[0])));
  });
  return (z) => {
    if (z <= ks[0][0]) return ks[0].slice(1);
    if (z >= ks[ks.length - 1][0]) return ks[ks.length - 1].slice(1);
    let i = 0;
    while (ks[i + 1][0] < z) i++;
    const h = ks[i + 1][0] - ks[i][0], t = (z - ks[i][0]) / h;
    const t2 = t * t, t3 = t2 * t;
    return Array.from({ length: m }, (_, c) => (2 * t3 - 3 * t2 + 1) * ks[i][c + 1] + (t3 - 2 * t2 + t) * h * tang[i][c] + (-2 * t3 + 3 * t2) * ks[i + 1][c + 1] + (t3 - t2) * h * tang[i + 1][c]);
  };
}

/** Move parts (built in model space) into a node's own space: pivot + axes (xAxis, yAxis unit vectors). */
function asNode(parts, pivot, xAxis = V(1, 0, 0), yAxis = V(0, 1, 0), extra = {}) {
  const x = xAxis.clone().normalize();
  const z = x.clone().cross(yAxis).normalize();
  const y = z.clone().cross(x).normalize();
  const basis = new THREE.Matrix4().makeBasis(x, y, z);
  const q = new THREE.Quaternion().setFromRotationMatrix(basis);
  const inv = new THREE.Matrix4().compose(pivot, q, V(1, 1, 1)).invert();
  for (const pt of parts) {
    pt.geo.applyMatrix4(inv);
  }
  return { parts, translation: [pivot.x, pivot.y, pivot.z], rotation: [q.x, q.y, q.z, q.w], ...extra };
}

/**
 * GEAR_CHECK=1: fold each detailed model's gear in steps and report any part of a leg or wheel
 * left exposed from above (nothing over it: poking up through a wing or out of the body).
 * Under the playne is fine: that's the wheel well.
 */
function checkGear(id, nodes, rig) {
  const legs = ["gearL", "gearR", "gearN"].filter((n) => nodes[n] && rig.retractDeg[n]);
  if (!legs.length) return;
  const skip = new Set(["gearL", "gearR", "gearN", "wheelL", "wheelR", "wheelN", "gearDoors", "canopy", "pilot", "rotorF", "rotorR", "burner", "prop", "propDisc", "beacon", "strobe"]);
  // Occluders: the outside of the playne (interior parts carry aoStrength), triangles on an xz grid.
  const tris = [];
  for (const [name, n] of Object.entries(nodes)) {
    if (skip.has(name) || (n.parent && skip.has(n.parent))) continue;
    const m = n.translation || n.rotation || n.parent ? nodeWorldMatrix(nodes, name) : new THREE.Matrix4();
    for (const pt of n.parts) {
      if ((pt.aoStrength !== undefined && !process.env.GEAR_INTERIOR) || pt.noOcclude) continue;
      const g = pt.geo, pos = g.attributes.position, idx = g.index ? g.index.array : null;
      const cnt = idx ? idx.length : pos.count;
      const P = (k) => V(pos.getX(k), pos.getY(k), pos.getZ(k)).applyMatrix4(m);
      for (let i = 0; i < cnt; i += 3) tris.push([P(idx ? idx[i] : i), P(idx ? idx[i + 1] : i + 1), P(idx ? idx[i + 2] : i + 2)]);
    }
  }
  const CELL = 0.2, grid = new Map(), key = (x, z) => `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`;
  for (const t of tris) {
    const x0 = Math.min(t[0].x, t[1].x, t[2].x), x1 = Math.max(t[0].x, t[1].x, t[2].x), z0 = Math.min(t[0].z, t[1].z, t[2].z), z1 = Math.max(t[0].z, t[1].z, t[2].z);
    for (let x = Math.floor(x0 / CELL); x <= Math.floor(x1 / CELL); x++) for (let z = Math.floor(z0 / CELL); z <= Math.floor(z1 / CELL); z++) {
      const k = `${x},${z}`;
      if (!grid.has(k)) grid.set(k, []);
      grid.get(k).push(t);
    }
  }
  const covered = (p) => {
    for (const [a, b, c] of grid.get(key(p.x, p.z)) ?? []) {
      const d = (b.z - c.z) * (a.x - c.x) + (c.x - b.x) * (a.z - c.z);
      if (Math.abs(d) < 1e-12) continue;
      const l1 = ((b.z - c.z) * (p.x - c.x) + (c.x - b.x) * (p.z - c.z)) / d, l2 = ((c.z - a.z) * (p.x - c.x) + (a.x - c.x) * (p.z - c.z)) / d, l3 = 1 - l1 - l2;
      if (l1 < -1e-6 || l2 < -1e-6 || l3 < -1e-6) continue;
      if (l1 * a.y + l2 * b.y + l3 * c.y > p.y + 0.005) return true;
    }
    return false;
  };
  const problems = [];
  for (const f of [0, 0.15, 0.3, 0.45, 0.6, 0.75, 0.9, 1]) {
    const saved = {};
    for (const leg of legs) {
      const n = nodes[leg];
      saved[leg] = n.rotation;
      const q = new THREE.Quaternion(...(n.rotation ?? [0, 0, 0, 1])).multiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), (f * rig.retractDeg[leg] * Math.PI) / 180));
      n.rotation = [q.x, q.y, q.z, q.w];
    }
    for (const name of ["gearL", "gearR", "gearN", "wheelL", "wheelR", "wheelN"]) {
      const n = nodes[name];
      if (!n) continue;
      const m = nodeWorldMatrix(nodes, name);
      let worst = null, count = 0;
      for (const pt of n.parts) {
        const pos = pt.geo.attributes.position;
        for (let k = 0; k < pos.count; k += 3) {
          const p = V(pos.getX(k), pos.getY(k), pos.getZ(k)).applyMatrix4(m);
          if (!covered(p)) { count++; if (!worst || p.y > worst.y) worst = p; }
        }
      }
      if (count > 2 && process.env.GEAR_DEBUG === id && f === 0) {
        const hs = [];
        for (const [a, b, c] of grid.get(key(worst.x, worst.z)) ?? []) hs.push(((a.y + b.y + c.y) / 3).toFixed(2));
        console.log("debug", name, worst, "cell tris", hs.length, [...new Set(hs)].sort().join(" "));
      }
      if (count > 2) problems.push(`${Math.round(f * 100)}% folded: ${name} ${count} points exposed, highest at (${worst.x.toFixed(2)}, ${worst.y.toFixed(2)}, ${worst.z.toFixed(2)})`);
    }
    for (const leg of legs) nodes[leg].rotation = saved[leg];
  }
  console.log(problems.length ? `${id} gear:\n  ` + problems.join("\n  ") : `${id} gear: ok`);
}

function nodeWorldMatrix(nodes, name) {
  const n = nodes[name];
  const m = new THREE.Matrix4().compose(
    n.translation ? V(...n.translation) : V(0, 0, 0),
    n.rotation ? new THREE.Quaternion(...n.rotation) : new THREE.Quaternion(),
    V(1, 1, 1),
  );
  return n.parent ? nodeWorldMatrix(nodes, n.parent).multiply(m) : m;
}

/**
 * Bake soft shadows into the vertex colours. Every vertex looks around its half of the sky;
 * the more of it is blocked by nearby surfaces, the darker it gets. Moving parts (node.moving:
 * landing gear, doors) are shaded by everything but don't shade the body, so there are no
 * ghost shadows when they're retracted. Parts with noOcclude (glass) don't block light, and
 * parts with noAO (lights, glass) keep their colour. A part can set aoStrength (interiors use a
 * lighter touch, or a closed cabin goes nearly black).
 */
function bakeAO(nodes, { rays = 40, reach = 1.5, strength = 0.72 } = {}) {
  const world = {};
  const collect = (filter) => {
    const geos = [];
    for (const [name, node] of Object.entries(nodes)) {
      if (!filter(node)) continue;
      world[name] ??= nodeWorldMatrix(nodes, name);
      for (const pt of node.parts) {
        if (pt.noOcclude) continue;
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", pt.geo.attributes.position.clone());
        if (pt.geo.index) g.setIndex(pt.geo.index.clone());
        g.applyMatrix4(world[name]);
        geos.push(g.index ? g.toNonIndexed() : g);
      }
    }
    return new MeshBVH(mergeGeometries(geos));
  };
  const bvhStatic = collect((n) => !n.moving);
  const bvhAll = collect(() => true);
  // Cosine-weighted directions around +Z.
  const dirs = [];
  for (let i = 0; i < rays; i++) {
    const u = (i + 0.5) / rays;
    let v = 0;
    for (let b = i, f = 0.5; b; b >>= 1, f /= 2) if (b & 1) v += f;
    const r = Math.sqrt(u), a = 2 * Math.PI * v;
    dirs.push(V(r * Math.cos(a), r * Math.sin(a), Math.sqrt(1 - u)));
  }
  const ray = new THREE.Ray();
  const p = V(0, 0, 0), n = V(0, 0, 0), t = V(0, 0, 0), b = V(0, 0, 0), d = V(0, 0, 0);
  let count = 0;
  for (const [name, node] of Object.entries(nodes)) {
    const m = (world[name] ??= nodeWorldMatrix(nodes, name));
    const nm = new THREE.Matrix3().getNormalMatrix(m);
    const bvh = node.moving ? bvhAll : bvhStatic;
    for (const pt of node.parts) {
      if (pt.noAO) continue;
      const pos = pt.geo.attributes.position, nor = pt.geo.attributes.normal, col = pt.geo.attributes.color;
      for (let i = 0; i < pos.count; i++) {
        p.fromBufferAttribute(pos, i).applyMatrix4(m);
        n.fromBufferAttribute(nor, i).applyMatrix3(nm).normalize();
        t.set(Math.abs(n.y) < 0.9 ? 0 : 1, Math.abs(n.y) < 0.9 ? 1 : 0, 0).cross(n).normalize();
        b.crossVectors(n, t);
        const spin = (Math.sin(p.x * 91.7 + p.y * 37.3 + p.z * 53.1) * 43758.5453) % (2 * Math.PI);
        const cs = Math.cos(spin), sn = Math.sin(spin);
        let occ = 0;
        for (const s of dirs) {
          const dx = s.x * cs - s.y * sn, dy = s.x * sn + s.y * cs;
          d.set(0, 0, 0).addScaledVector(t, dx).addScaledVector(b, dy).addScaledVector(n, s.z).normalize();
          ray.origin.copy(p).addScaledVector(n, 0.006);
          ray.direction.copy(d);
          const hit = bvh.raycastFirst(ray, THREE.DoubleSide);
          if (hit && hit.distance < reach) occ += 1 - hit.distance / reach;
        }
        const k = 1 - (pt.aoStrength ?? strength) * Math.pow(occ / rays, 0.85);
        col.setXYZ(i, col.getX(i) * k, col.getY(i) * k, col.getZ(i) * k);
        count++;
      }
    }
  }
  return count;
}

function writeGlb(nodes, file, extraMaterials = [], picture = null) {
  const bufferParts = [];
  let offset = 0;
  const bufferViews = [];
  const accessors = [];
  const meshes = [];
  const gltfNodes = [];
  const allMaterials = [...MATERIALS.map((m) => ({ ...m, doubleSided: true })), ...extraMaterials];
  const addView = (typed, target) => {
    const bytes = new Uint8Array(typed.buffer, typed.byteOffset, typed.byteLength);
    const pad = (4 - (bytes.byteLength % 4)) % 4;
    bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: bytes.byteLength, target });
    bufferParts.push(bytes);
    if (pad) bufferParts.push(new Uint8Array(pad));
    offset += bytes.byteLength + pad;
    return bufferViews.length - 1;
  };
  for (const [name, node] of Object.entries(nodes)) {
    const byMat = new Map();
    for (const p of node.parts) {
      if (!byMat.has(p.material)) byMat.set(p.material, []);
      byMat.get(p.material).push(p.geo);
    }
    const primitives = [];
    for (const [material, geos] of byMat) {
      const g = geos.length === 1 ? geos[0] : mergeGeometries(geos);
      if (!g) throw new Error(`can't merge the parts of node "${name}" (mixed indexed / non-indexed?)`);
      const pos = new Float32Array(g.attributes.position.array);
      const nor = new Float32Array(g.attributes.normal.array);
      const colAttr = g.attributes.color;
      const comps = colAttr.itemSize;
      // Colors as normalized unsigned bytes (smaller files).
      const col = new Uint8Array(colAttr.count * 4);
      for (let i = 0; i < colAttr.count; i++) {
        col[i * 4] = Math.round(colAttr.array[i * comps] * 255);
        col[i * 4 + 1] = Math.round(colAttr.array[i * comps + 1] * 255);
        col[i * 4 + 2] = Math.round(colAttr.array[i * comps + 2] * 255);
        col[i * 4 + 3] = comps === 4 ? Math.round(colAttr.array[i * comps + 3] * 255) : 255;
      }
      const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
      for (let i = 0; i < pos.length; i += 3) for (let k = 0; k < 3; k++) {
        min[k] = Math.min(min[k], pos[i + k]);
        max[k] = Math.max(max[k], pos[i + k]);
      }
      const count = pos.length / 3;
      const aPos = accessors.push({ bufferView: addView(pos, 34962), componentType: 5126, count, type: "VEC3", min, max }) - 1;
      const aNor = accessors.push({ bufferView: addView(nor, 34962), componentType: 5126, count, type: "VEC3" }) - 1;
      const aCol = accessors.push({ bufferView: addView(col, 34962), componentType: 5121, normalized: true, count, type: "VEC4" }) - 1;
      const prim = { attributes: { POSITION: aPos, NORMAL: aNor, COLOR_0: aCol }, material };
      if (g.attributes.uv && (process.env.NEXT || allMaterials[material].pbrMetallicRoughness.baseColorTexture)) prim.attributes.TEXCOORD_0 = accessors.push({ bufferView: addView(new Float32Array(g.attributes.uv.array), 34962), componentType: 5126, count, type: "VEC2" }) - 1;
      if (g.index) {
        const big = count > 65535;
        const idx = big ? new Uint32Array(g.index.array) : new Uint16Array(g.index.array);
        prim.indices = accessors.push({ bufferView: addView(idx, 34963), componentType: big ? 5125 : 5123, count: idx.length, type: "SCALAR" }) - 1;
      }
      primitives.push(prim);
    }
    meshes.push({ name, primitives });
    const n = { name, mesh: meshes.length - 1 };
    if (node.translation) n.translation = node.translation;
    if (node.rotation) n.rotation = node.rotation;
    gltfNodes.push(n);
  }
  const pictures = picture ? { images: [{ bufferView: addView(picture), mimeType: "image/png" }], samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 33071, wrapT: 33071 }], textures: [{ source: 0, sampler: 0 }] } : {};
  // Hierarchy: a node with `parent` moves with it.
  const names = Object.keys(nodes);
  const roots = [];
  names.forEach((name, i) => {
    const parent = nodes[name].parent;
    if (!parent) return roots.push(i);
    const pi = names.indexOf(parent);
    if (pi < 0) throw new Error(`node "${name}": no parent "${parent}"`);
    (gltfNodes[pi].children ??= []).push(i);
  });
  const json = {
    asset: { version: "2.0", generator: "playnes build-models.mjs" },
    scene: 0,
    scenes: [{ nodes: roots }],
    nodes: gltfNodes,
    meshes,
    materials: allMaterials,
    ...pictures,
    // A material can ask to be shown unlit (screens: their own colours, untouched by the sun).
    ...(extraMaterials.some((m) => m.extensions?.KHR_materials_unlit) ? { extensionsUsed: ["KHR_materials_unlit"] } : {}),
    accessors,
    bufferViews,
    buffers: [{ byteLength: offset }],
  };
  const jsonBytes = new TextEncoder().encode(JSON.stringify(json));
  const jsonPad = (4 - (jsonBytes.byteLength % 4)) % 4;
  const jsonLen = jsonBytes.byteLength + jsonPad;
  const total = 12 + 8 + jsonLen + 8 + offset;
  const out = new Uint8Array(total);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, 0x46546c67, true);
  dv.setUint32(4, 2, true);
  dv.setUint32(8, total, true);
  dv.setUint32(12, jsonLen, true);
  dv.setUint32(16, 0x4e4f534a, true);
  out.set(jsonBytes, 20);
  for (let i = 0; i < jsonPad; i++) out[20 + jsonBytes.byteLength + i] = 0x20;
  let p = 20 + jsonLen;
  dv.setUint32(p, offset, true);
  dv.setUint32(p + 4, 0x004e4942, true);
  p += 8;
  for (const b of bufferParts) {
    out.set(b, p);
    p += b.byteLength;
  }
  writeFileSync(file, out);
  return total;
}

const kit = { THREE, V, C, M, T, RX, RY, RZ, S, chain, lerp, MAT, MATERIALS, loft, smooth, surface, controlSurface, lathe, cylinderBetween, registration, REGISTRATION, part, faceted, sheet, curve, asNode, mergeGeometries, mergeVertices };
const DETAILED = { f16: buildF16, c172: buildC172, phenom300: buildPhenom300, ch47: buildCh47 };
// Jets built by the shared kit (scripts/jet-kit.mjs) from a measured spec.
const KIT = { pc24: PC24, praetor600: PRAETOR600, latitude: LATITUDE, challenger3500: CHALLENGER3500, phenom100: PHENOM100, falcon8x: FALCON8X, hondajet: HONDAJET, global8000: GLOBAL8000, pc12: PC12, g650er: G650ER, g700: G700 };
// SPEC_PATCH (dev, for photo-fitting experiments): JSON [[path, op, value], ...] applied to the
// kit specs before building, e.g. [["latitude.wing.le0", "+", 0.2], ["latitude.fus.*.2", "+", 0.05]]
// (op "=" sets, "+" adds, "*" scales; "*" in a path means every element; "a|b" changes both).
// "<id>.@nose" / "<id>.@tail" with op "+" stretch the nose (ahead of the constant cabin) or the
// tail (behind it) by v metres, moving everything in that part of the spec smoothly with it.
function stretchSpec(S, part, d) {
  const rows = S.fus, maxW = Math.max(...rows.map((r) => r[1]));
  const full = rows.filter((r) => r[1] >= maxW * 0.97);
  const zc = part === "nose" ? Math.max(...full.map((r) => r[0])) : Math.min(...full.map((r) => r[0]));
  const zEnd = part === "nose" ? rows[0][0] : rows[rows.length - 1][0];
  const L = Math.abs(zEnd - zc), k = (L + d) / L;
  const f = (z) => (part === "nose" ? (z > zc ? zc + (z - zc) * k : z) : (z < zc ? zc + (z - zc) * k : z));
  for (const r of rows) r[0] = f(r[0]);
  const zf = (o, key) => { if (o && typeof o[key] === "number") o[key] = f(o[key]); };
  if (S.windshield) { zf(S.windshield, "z1"); for (const q of S.windshield.lower || []) q[0] = f(q[0]); }
  for (const w of S.cockpitWindows || []) { zf(w, "z0"); zf(w, "z1"); }
  if (S.pitot) S.pitot[0] = f(S.pitot[0]);
  zf(S.stripe, "z0"); zf(S.stripe, "z1"); zf(S.gear, "noseZ"); zf(S.registration, "z");
  zf(S.cockpit, "panelZ"); zf(S.cockpit, "bulkheadZ"); zf(S.lining, "z0"); zf(S.lining, "z1"); zf(S.door, "z0"); zf(S.door, "z1");
  for (const a of S.antennas || []) a[0] = f(a[0]);
  if (S.fairing) for (const kk of S.fairing.keys) kk[0] = f(kk[0]);
  if (S.fin) { S.fin.rootLE[1] = f(S.fin.rootLE[1]); S.fin.tipLE[1] = f(S.fin.tipLE[1]); }
  if (S.tailplane) { zf(S.tailplane, "rootLE"); zf(S.tailplane, "tipLE"); }
  for (const key of ["dorsal", "strakes"]) if (S[key]) for (const kk of ["z0", "z1", "ze"]) zf(S[key], kk);
  for (const e of S.engines || []) if (e.mount !== "wing") zf(e, "zi");
}
function applyPatch(list) {
  for (const [pp, op, v] of list) for (const p of pp.split("|")) {
    if (p.includes(".@")) { const [id, part] = p.split(".@"); stretchSpec(KIT[id], part, v); continue; }
    const keys = p.split(".");
    const apply = (o, i) => {
      if (o == null) return;
      const k = keys[i];
      const targets = k === "*" ? Object.keys(o) : [k];
      for (const t of targets) {
        if (i === keys.length - 1) o[t] = op === "=" ? v : op === "+" ? o[t] + v : o[t] * v;
        else apply(o[t], i + 1);
      }
    };
    apply(KIT, 0);
  }
}
// A spec's photoFit: shape corrections found by fitting the model to photos (same form as
// SPEC_PATCH, with paths inside the spec), kept as a list so they stay easy to see and undo.
for (const [id, S] of Object.entries(KIT)) if (S.photoFit) applyPatch(S.photoFit.map(([p, op, v]) => [p.split("|").map((q) => `${id}.${q}`).join("|"), op, v]));
if (process.env.SPEC_PATCH) applyPatch(JSON.parse(process.env.SPEC_PATCH));
for (const [id, spec] of Object.entries(KIT)) DETAILED[id] = (ac, k) => buildJet(ac, k, spec);
// KIT_CHECK=1: build the Phenom 300E through the kit instead (to check the kit against it).
if (process.env.KIT_CHECK) DETAILED.phenom300 = (ac, k) => buildJet(ac, k, PHENOM300);
const rigs = {};
const only = process.argv[2];
// NEXT=1 with OUT_DIR and one id: Test3's version, from scripts/next/ (unpainted; see there).
if (process.env.NEXT) {
  if (!process.env.OUT_DIR) throw new Error("NEXT needs OUT_DIR: Test3's models never go into public/models");
  if (KIT[only] || only === "phenom300") {
    const { buildJet: next } = await import("./next/jet-kit.mjs");
    DETAILED[only] = (ac, k) => next(ac, k, only === "phenom300" ? PHENOM300 : KIT[only]);
  } else DETAILED[only] = Object.values(await import(`./next/${only}.mjs`)).find((f) => typeof f === "function");
  process.env.NO_RIGS = "1"; // and never into the game's src/data/rigs.ts
}
const AIRCRAFT = process.env.NEXT ? [...STANDARD, ...NEW_AIRCRAFT] : STANDARD;
for (const ac of AIRCRAFT) {
  if (only && ac.id !== only) {
    if (DETAILED[ac.id] && !process.env.FAST && !process.env.NO_RIGS) rigs[ac.id] = DETAILED[ac.id](ac, kit).rig;
    continue;
  }
  let bytes;
  if (DETAILED[ac.id]) {
    const { nodes, extraMaterials, rig } = DETAILED[ac.id](ac, kit);
    rigs[ac.id] = rig;
    // (RIG_OUT: where a new model's own measurements go, for src/next/rigs.ts)
    if (process.env.RIG_OUT) writeFileSync(process.env.RIG_OUT, `// Generated by scripts/build-models.mjs (NEXT=1 RIG_OUT=...). Do not edit by hand.\nimport type { Rig } from "../data/rigs.ts";\n\nexport const ${ac.id.toUpperCase()}: Rig = ${JSON.stringify(rig, null, 2)};\n`);
    if (process.env.GEAR_CHECK) { checkGear(ac.id, nodes, rig); continue; }
    const callsign = paintLetters(ac.id, nodes, MATERIALS.length + extraMaterials.length);
    if (callsign) extraMaterials.push({ name: "callsign", pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], baseColorTexture: { index: 0 }, metallicFactor: 0.1, roughnessFactor: 0.4 }, alphaMode: "BLEND" });
    const t0 = Date.now();
    // FAST=1 (with one id): skip the baked shadows and rigs.ts, for quick shape checks;
    // OUT_DIR puts the model somewhere else (e.g. to compare variants against photos).
    const verts = process.env.FAST ? 0 : bakeAO(nodes);
    bytes = writeGlb(nodes, join(process.env.OUT_DIR || outDir, `${ac.id}.glb`), extraMaterials, callsign);
    console.log(`${ac.id}.glb  ${(bytes / 1024).toFixed(0)} KB  (${verts} vertices, shadows baked in ${((Date.now() - t0) / 1000).toFixed(1)} s)`);
    continue;
  }
  bytes = writeGlb(buildAircraft(ac), join(outDir, `${ac.id}.glb`));
  console.log(`${ac.id}.glb  ${(bytes / 1024).toFixed(0)} KB`);
}
// (NO_RIGS=1 with one id: the baked model, without working out rigs.ts, so several can run at once.)
if (process.env.FAST || process.env.NO_RIGS) process.exit(0);
// How the game moves the detailed models' parts (generated; see scripts/model-*.mjs).
writeFileSync(
  join(root, "src", "data", "rigs.ts"),
  `// Generated by scripts/build-models.mjs. Do not edit by hand.\nimport type { CabinRig, SeatRig } from "./rigTypes.ts";\n// retractDeg: how far each gear leg turns about its own X axis to fold away.\n// wheelRadius: metres, for spinning the wheels at the right speed.\n// eye / hud: the view from a 3D cockpit.\nexport interface Rig {\n  retractDeg: Record<string, number>;\n  wheelRadius: Record<string, number>;\n  /** The pilot's eye in the model (x left, y up, z forward; metres), if it has a 3D cockpit. */\n  eye?: number[];\n  /** The HUD glass: its centre and half its height, in the same coordinates. */\n  hud?: { centre: number[]; halfHeight: number };\n  /** A passenger's eye, for the window view from a modelled cabin. */\n  windowEye?: number[];\n  /** Field of view from the seats, degrees across the longer side of the screen (default 60). */\n  fov?: number;\n  /** How far the cockpit view looks down by default, degrees (to take in the panel). */\n  eyePitch?: number;\n  /** Where the pilot sits, for your own avatar. */\n  seat?: SeatRig;\n  /** A cabin you can get into: door, seats, and (if you can stand up in it) floors and steps. */\n  cabin?: CabinRig;\n  /** The passengers' own door, if they don't use the pilot's. */\n  guestDoor?: CabinRig["door"];\n}\n\nexport const RIGS: Record<string, Rig> = ${JSON.stringify(rigs, null, 2)};\n`,
);
if (only) process.exit(0);
writeGlb(buildRing(), join(outDir, "ring.glb"));
writeGlb(buildShadow(), join(outDir, "shadow.glb"), [
  { name: "shadow", pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], metallicFactor: 0, roughnessFactor: 1 }, alphaMode: "BLEND", doubleSided: true },
]);
writeGlb(buildVaporCone(), join(outDir, "vaporcone.glb"), [
  { name: "vapor", pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], metallicFactor: 0, roughnessFactor: 1 }, emissiveFactor: [0.55, 0.55, 0.55], alphaMode: "BLEND", doubleSided: true },
]);
console.log("ring.glb, shadow.glb, vaporcone.glb");
