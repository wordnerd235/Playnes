// Cuts the ends of the rudder, elevators, ailerons and flaps back until each one swings through its
// whole travel (as src/game/planeView.ts moves it) without running into the playne or each other.
// (Owner, 25 Dec 2026: the Latitude's elevators cut into its tail. scripts/pilot/surfaces.py checks it.)
import * as THREE from "three";

export const TRAVEL = { rudder: [-20, 20], elev: [-16, 16], ail: [-18, 18], flap: [0, -35] };
const GAP = 0.012;
const corners = (geo, m) => {
  const g = geo.index ? geo.toNonIndexed() : geo, p = g.attributes.position, out = [];
  for (let i = 0; i < p.count; i++) out.push(new THREE.Vector3().fromBufferAttribute(p, i).applyMatrix4(m));
  return out;
};
const boxOf = (pts, box = new THREE.Box3()) => { for (const p of pts) box.expandByPoint(p); return box; };
/** Triangles (as a flat list of corners) that come near a box. */
const near = (tris, box) => { const out = [], t = new THREE.Box3(); for (let i = 0; i < tris.length; i += 3) { t.makeEmpty().expandByPoint(tris[i]).expandByPoint(tris[i + 1]).expandByPoint(tris[i + 2]); if (t.intersectsBox(box)) out.push(tris[i], tris[i + 1], tris[i + 2]); } return out; };
/** Where the edges of `a` go through the triangles of `b`. */
function through(a, b, out) {
  const ray = new THREE.Ray(), hit = new THREE.Vector3(), t = new THREE.Box3(), boxes = [];
  for (let i = 0; i < b.length; i += 3) boxes.push(new THREE.Box3().expandByPoint(b[i]).expandByPoint(b[i + 1]).expandByPoint(b[i + 2]));
  for (let i = 0; i < a.length; i += 3) for (let e = 0; e < 3; e++) {
    const p = a[i + e], q = a[i + ((e + 1) % 3)], len = p.distanceTo(q);
    if (len < 1e-4) continue;
    ray.origin.copy(p); ray.direction.copy(q).sub(p).divideScalar(len); t.makeEmpty().expandByPoint(p).expandByPoint(q);
    for (let k = 0; k < boxes.length; k++) if (boxes[k].intersectsBox(t) && ray.intersectTriangle(b[k * 3], b[k * 3 + 1], b[k * 3 + 2], false, hit) && hit.distanceTo(p) < len) out.push(hit.clone());
  }
}
const poses = ([a, b]) => [0, 0.25, 0.5, 0.75, 1].map((t) => a + (b - a) * t);

/** nodes: the model's parts; matOf(node): where a node stands. */
export function clearances(nodes, matOf, id, only = null) {
  const kind = (n) => Object.keys(TRAVEL).find((k) => new RegExp(`^${k}[LR]?$`).test(n)), at = (n, deg) => matOf(nodes[n]).multiply(new THREE.Matrix4().makeRotationX((deg * Math.PI) / 180));
  // (The fin's foot under the rudder isn't in the way: it is lowered to suit the rudder, below.)
  const body = nodes.body.parts.filter((p) => !p.foot).flatMap((p) => corners(p.geo, matOf(nodes.body))), foot = nodes.body.parts.filter((p) => p.foot).flatMap((p) => corners(p.geo, matOf(nodes.body))), done = [], cuts = {};
  const order = Object.keys(nodes).filter((n) => kind(n) && (!only || only.test(n))).sort((a, b) => "rfae".indexOf(a[0]) - "rfae".indexOf(b[0]));
  const said = [];
  for (const n of order) {
    const geo = nodes[n].parts[0].geo, P = geo.attributes.position, angles = poses(TRAVEL[kind(n)]), V = new THREE.Vector3();
    let chord = 0, len = 0;
    for (let i = 0; i < P.count; i++) { chord = Math.max(chord, -P.getZ(i)); len = Math.max(len, P.getX(i)); }
    const hi = Array.from({ length: P.count }, (_, i) => P.getX(i) > len / 2), x0 = Float64Array.from({ length: P.count }, (_, i) => P.getX(i)), f = Array.from({ length: P.count }, (_, i) => Math.min(1, Math.max(0, -P.getZ(i) / chord)));
    // Each end is a straight line from the hinge to the trailing edge.
    const line = (top) => { let a = 0, b = 0, na = 0, nb = 0; for (let i = 0; i < P.count; i++) if (hi[i] === top) { if (f[i] < 0.05) { a += x0[i]; na++; } else { b += x0[i]; nb++; } } return [a / na, b / nb]; };
    const L = { lo: line(false), hi: line(true) }, aftF = { lo: 0, hi: 0 }, cut = { lo: [0, 0], hi: [0, 0] };
    for (let i = 0; i < P.count; i++) aftF[hi[i] ? "hi" : "lo"] = Math.max(aftF[hi[i] ? "hi" : "lo"], f[i]);
    // (A flap's inner end runs into the belly fairing as into a slot: hidden, and cutting it would leave a hole.)
    const inner = kind(n) !== "flap" ? null : Math.abs(V.set(0, 0, 0).applyMatrix4(at(n, 0)).x) < Math.abs(V.set(len, 0, 0).applyMatrix4(at(n, 0)).x) ? "lo" : "hi";
    const whole = angles.flatMap((d) => corners(geo, at(n, d))), box = boxOf(whole).expandByScalar(0.03);
    const wall = [near(kind(n) === "rudder" ? body : [...body, ...foot], box), ...done.flatMap((o) => [...new Set([TRAVEL[kind(o)][0], 0, TRAVEL[kind(o)][1]])].map((d) => near(corners(nodes[o].parts[0].geo, at(o, d)), box)))].filter((w) => w.length);
    const lay = () => { for (let i = 0; i < P.count; i++) { const e = hi[i] ? "hi" : "lo", u = Math.min(1, f[i] / aftF[e]); P.setX(i, x0[i] + (hi[i] ? -1 : 1) * (cut[e][0] + (cut[e][1] - cut[e][0]) * u)); } geo.computeVertexNormals(); };
    cuts[n] = { cut, lay };
    const asks = {}; let pick = [0, 0];
    for (let turn = 0; turn < 14; turn++) {
      let more = false;
      for (const d of angles) {
        const m = at(n, d), back = m.clone().invert(), mine = corners(geo, m), hits = [];
        for (const w of wall) { through(mine, w, hits); through(w, mine, hits); }
        for (const h of hits) {
          h.applyMatrix4(back);
          if (-h.z < Math.max(kind(n) === "rudder" ? 0.06 : 0.045, 0.12 * chord)) continue; // (right at the hinge it only brushes the fin's own rear face)
          for (const e of ["lo", "hi"]) h[e] = Math.abs(h.x - (L[e][0] + (L[e][1] - L[e][0]) * Math.min(1, -h.z / chord / aftF[e])));
          const e = h.lo < h.hi ? "lo" : "hi", u = Math.min(1, -h.z / chord / aftF[e]), need = h[e] + GAP, c = cut[e];
          if (e === inner || need > 0.4 * len) continue;
          const short = need - (c[0] + (c[1] - c[0]) * u);
          if (short <= 1e-3) continue;
          (asks[e] ??= []).push([u, need]); more = true;
        }
      }
      if (!more) break;
      // The smallest slanting cut that gives every place its room.
      for (const e of Object.keys(asks)) {
        let best = Infinity;
        for (let a = cut[e][0]; a <= 0.4 * len; a += 0.01) {
          const b = Math.max(a, ...asks[e].map(([u, need]) => (u < 0.02 ? (need > a ? 9 : 0) : a + (need - a) / u))), cost = 1.5 * a + b;
          if (cost < best) { best = cost; pick = [a, b]; }
        }
        cut[e][0] = pick[0]; cut[e][1] = Math.max(cut[e][1], pick[1]);
      }
      lay();
    }
    // Left and right alike.
    const twin = n.endsWith("R") && cuts[n.slice(0, -1) + "L"];
    if (twin) {
      for (const [a, b] of [[cut.lo, twin.cut.hi], [cut.hi, twin.cut.lo]]) for (const k of [0, 1]) a[k] = b[k] = Math.max(a[k], b[k]);
      lay(); twin.lay();
    }
    if (kind(n) === "rudder") {
      // The fin's foot fills the space under the rudder's lower edge, wherever that swings.
      const ends = angles.map((d) => { const m = at(n, d), P0 = new THREE.Vector3(L.lo[0] + cut.lo[0], 0, 0).applyMatrix4(m), P1 = new THREE.Vector3(L.lo[1] + cut.lo[1], 0, -chord * aftF.lo).applyMatrix4(m); return [P0, P1]; });
      const z0 = Math.min(...ends.map(([a]) => a.z));
      const low = (z) => Math.min(...ends.map(([a, b]) => a.y + (b.y - a.y) * Math.min(1.1, Math.max(0, (a.z - z) / (a.z - b.z)))));
      const zEnd = Math.min(...ends.map(([, b]) => b.z));
      for (const p of nodes.body.parts.filter((p) => p.foot)) Object.assign(p, p.foot((z) => low(z) - 0.015, zEnd), { foot: p.foot });
      foot.splice(0, foot.length, ...nodes.body.parts.filter((p) => p.foot).flatMap((p) => corners(p.geo, matOf(nodes.body))));
    }
    for (const e of ["lo", "hi"]) if (Math.max(...cut[e]) > 0.03) said.push(`${n} ${e} ${cut[e].map((v) => Math.round(v * 100)).join("/")}`);
    done.push(n);
  }
  if (process.env.CLEAR_DEBUG) console.log(id, "ends cut back (cm at the hinge/trailing edge):", said.join(", "));
}
