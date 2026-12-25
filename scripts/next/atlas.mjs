// Where everything goes on the two pictures of a rebuilt jet (Test3): "outside" (2048 x 2048)
// and "inside" (2048 x 2048). jet-kit.mjs lays the shapes on these places; paint_jet.py paints
// them. All places are { x, y, w, h } in pixels.
import * as THREE from "three";
import { mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";

export const OUT = {
  size: [2048, 2048],
  wingT: { x: 0, y: 1024, w: 2048, h: 230 }, wingB: { x: 0, y: 1258, w: 2048, h: 160 },
  fin: { x: 0, y: 1424, w: 520, h: 420 }, tailplane: { x: 0, y: 1848, w: 520, h: 196 },
  nacelle: { x: 526, y: 1424, w: 760, h: 420 }, winglet: { x: 526, y: 1848, w: 380, h: 196 }, hot: { x: 912, y: 1848, w: 374, h: 196 },
  fan: { x: 1292, y: 1424, w: 256, h: 256 }, hub: { x: 1552, y: 1424, w: 128, h: 128 }, tread: { x: 1552, y: 1556, w: 128, h: 64 }, blade: { x: 1684, y: 1424, w: 80, h: 256 },
  swatches: { x: 1292, y: 1690, step: 34, cols: 8 },
};
export const IN = {
  size: [2048, 2048],
  pfd: { x: 0, y: 0, w: 512, h: 344 }, mfd: { x: 512, y: 0, w: 512, h: 344 }, eng: { x: 1024, y: 0, w: 512, h: 344 }, monitor: { x: 1536, y: 0, w: 512, h: 288 },
  ball: { x: 1536, y: 292, w: 218, h: 218 }, stby: { x: 1760, y: 292, w: 140, h: 140 }, cdu: { x: 1904, y: 292, w: 142, h: 218 },
  // The cockpit (each playne its own: cockpits.mjs): the instrument panel, the ceiling panel, the side console, the
  // centre stack (lying on its side), touch controllers and tablets.
  panel: { x: 0, y: 1026, w: 1400, h: 382 }, overhead: { x: 1404, y: 1026, w: 320, h: 382 }, console: { x: 1728, y: 1026, w: 320, h: 382 },
  stack: { x: 0, y: 348, w: 640, h: 300 }, gtc: { x: 644, y: 348, w: 186, h: 300 }, tab: { x: 834, y: 348, w: 190, h: 300 }, tsc: { x: 1028, y: 348, w: 220, h: 220 },
  pseatB: { x: 408, y: 652, w: 200, h: 260 }, pseatC: { x: 612, y: 652, w: 200, h: 200 },
  tech: { x: 0, y: 652, w: 200, h: 260 }, cup: { x: 204, y: 652, w: 200, h: 100 }, entry: { x: 816, y: 652, w: 200, h: 200 },
  wall: { x: 408, y: 916, w: 400, h: 104 }, leather: { x: 0, y: 916, w: 400, h: 104 },
  // The cabin (each jet its own: cabins.mjs says what, cabin_look.py paints it): seat back, cushion, headrest and
  // the shell behind, carpet, bulkhead panel, a film on the big screen, sofa cloth, linen, side panel, table, stone.
  seatB: { x: 0, y: 1412, w: 320, h: 420 }, seatC: { x: 324, y: 1412, w: 320, h: 320 }, rest: { x: 324, y: 1736, w: 320, h: 96 }, shellB: { x: 648, y: 1412, w: 260, h: 420 },
  carpet: { x: 912, y: 1412, w: 512, h: 512 }, panel: { x: 1428, y: 1412, w: 300, h: 420 }, film: { x: 1732, y: 1412, w: 316, h: 178 }, sofa: { x: 1732, y: 1594, w: 316, h: 238 },
  side: { x: 0, y: 1836, w: 640, h: 208 }, linen: { x: 644, y: 1836, w: 130, h: 130 }, pillow: { x: 778, y: 1836, w: 130, h: 130 }, throw: { x: 644, y: 1970, w: 264, h: 74 },
  table: { x: 1428, y: 1836, w: 300, h: 208 }, stone: { x: 1732, y: 1836, w: 316, h: 208 }, art: { x: 912, y: 1928, w: 512, h: 116 },
  wood: { x: 1252, y: 514, w: 512, h: 200 }, lavDoor: { x: 1768, y: 514, w: 276, h: 508 }, marble: { x: 1252, y: 718, w: 160, h: 120 }, galley: { x: 1416, y: 718, w: 340, h: 262 }, rubber: { x: 1252, y: 842, w: 160, h: 138 },
  swatches: { x: 1028, y: 796, step: 36, cols: 6 },
};
// Plain spots: [name, how rough (0-255), how metallic (0-255)]; the colour comes with the shape.
export const OUT_SPOTS = [["paint", 62, 0], ["metal", 90, 235], ["chrome", 24, 255], ["rubber", 215, 0], ["dark", 130, 0], ["black", 235, 0], ["lamp", 40, 0], ["satin", 120, 40]];
export const IN_SPOTS = [["fabric", 232, 0], ["leather", 140, 0], ["wood", 60, 0], ["metal", 80, 235], ["dark", 150, 0], ["gloss", 60, 0], ["display", 200, 0], ["brass", 70, 235], ["ink", 150, 0],
  // (These come painted in the cabin's own colours: cabin_look.py.)
  ["hide", 128, 0], ["hide2", 128, 0], ["shell", 128, 0], ["veneer", 76, 0], ["piano", 84, 0], ["accent", 62, 235], ["lower", 150, 0], ["rail", 150, 0], ["cloth", 225, 0], ["ledge", 100, 0], ["petal", 170, 0], ["leaf", 150, 0], ["linenS", 225, 0]];
export const spot = (sheet, spots, name) => {
  const i = spots.findIndex((s) => s[0] === name), S = sheet.swatches;
  if (i < 0) throw new Error(`no spot "${name}"`);
  return [(S.x + (i % S.cols) * S.step + S.step / 2 - 1) / sheet.size[0], (S.y + Math.floor(i / S.cols) * S.step + S.step / 2 - 1) / sheet.size[1]];
};
/** A place on the picture: (a, b) in 0..1 (b from the top) to texture coordinates. */
export const inPlace = (sheet, r, a, b, m = 1.5) => [(r.x + m + Math.min(1, Math.max(0, a)) * (r.w - 2 * m)) / sheet.size[0], (r.y + m + Math.min(1, Math.max(0, b)) * (r.h - 2 * m)) / sheet.size[1]];
/**
 * A repeating material (carpet, wood grain) in one place of the picture: the place shows the
 * pattern from 0.25 before to 0.25 after one repeat, and each triangle picks its repeat by its
 * middle (so no triangle may be longer than about half a repeat).
 */
export const PAD = 0.25;
export const repeat = (sheet, r, pu, pv, axes) => (q, ctr, nrm) => {
  const [u, v] = axes ?? (Math.abs(nrm.y) > 0.7 ? ["z", "x"] : Math.abs(nrm.x) > 0.7 ? ["z", "y"] : ["x", "y"]);
  const ou = Math.floor(ctr[u] / pu), ov = Math.floor(ctr[v] / pv);
  return q.map((p) => inPlace(sheet, r, (p[u] / pu - ou + PAD) / (1 + 2 * PAD), 1 - (p[v] / pv - ov + PAD) / (1 + 2 * PAD)));
};
/**
 * Lay a part on a picture, triangle by triangle: fn(three corners, their middle, the way they
 * face) gives three [u, v]. `matrix` takes the part's own space to the model's.
 */
export function layOn(pt, fn, matrix = null) {
  let g = pt.geo;
  g.deleteAttribute("uv");
  if (g.index) g = g.toNonIndexed();
  const P = g.attributes.position, N = g.attributes.normal, uv = new Float32Array(P.count * 2);
  const q = [0, 1, 2].map(() => new THREE.Vector3()), c = new THREE.Vector3(), n = new THREE.Vector3(), t = new THREE.Vector3(), e = new THREE.Vector3();
  for (let i = 0; i < P.count; i += 3) {
    n.set(0, 0, 0);
    for (let k = 0; k < 3; k++) { q[k].fromBufferAttribute(P, i + k); if (matrix) q[k].applyMatrix4(matrix); t.fromBufferAttribute(N, i + k); if (matrix) t.transformDirection(matrix); n.add(t); }
    c.copy(q[0]).add(q[1]).add(q[2]).divideScalar(3);
    const f = q[1].clone().sub(q[0]).cross(e.copy(q[2]).sub(q[0])).normalize();
    if (f.dot(n) < 0) f.negate();
    fn(q, c, f).forEach((w, k) => uv.set(w, (i + k) * 2));
  }
  g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  pt.geo = mergeVertices(g, 1e-5);
  return pt;
}
/** The whole part on one plain spot. */
export function onSpot(pt, uv) {
  const n = pt.geo.attributes.position.count, a = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) a.set(uv, i * 2);
  pt.geo.setAttribute("uv", new THREE.BufferAttribute(a, 2));
  return pt;
}
