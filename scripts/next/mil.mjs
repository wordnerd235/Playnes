// Shared by Test3's F-16 and Chinook: laying their shapes on two pictures. The outside is painted
// as seen from the side, from above and from below (a plan drawing), each triangle on the one it
// faces; paint_f16.py / paint_ch47.py paint them.
import { layOn, onSpot, inPlace } from "./atlas.mjs";

export const SPOTS = [["paint", 118, 0], ["metal", 92, 235], ["chrome", 28, 255], ["rubber", 215, 0], ["dark", 140, 0], ["black", 235, 0], ["satin", 90, 60], ["gloss", 50, 0], ["ink", 170, 0]];
export const IN_SPOTS = [["fabric", 232, 0], ["leather", 140, 0], ["metal", 80, 235], ["dark", 160, 0], ["gloss", 60, 0], ["ink", 150, 0]];
export const spotAt = (sheet, spots, name) => {
  const i = spots.findIndex((s) => s[0] === name), S = sheet.swatches;
  if (i < 0) throw new Error(`no spot "${name}"`);
  return [(S.x + (i % S.cols) * S.step + S.step / 2 - 1) / sheet.size[0], (S.y + Math.floor(i / S.cols) * S.step + S.step / 2 - 1) / sheet.size[1]];
};
/** A view on the picture: `h` runs across from h0 (left edge), `v` down from v0 (top edge); k = pixels a metre. */
const at = (sheet, r, h, v) => inPlace(sheet, r, ((r.h0 - h) * (r.flip ? -1 : 1) * r.k) / r.w, ((r.v0 - v) * (r.down ? -1 : 1) * r.k) / r.h, 1);
/** Lays each triangle on the view it faces. `only` = "side" | "top" | "bot" forces one. */
export const views = (OUT, only) => (q, c, n) => {
  const pick = only ?? (OUT.front && n.z > 0.72 && c.z > OUT.front.from ? "front" : OUT.front && n.z < -0.72 && c.z < OUT.back.from ? "back" : n.y > 0.62 ? "top" : n.y < -0.62 ? "bot" : "side");
  if (pick === "front" || pick === "back") return q.map((p) => at(OUT, OUT[pick], Math.abs(p.x), p.y));
  return pick === "side" ? q.map((p) => at(OUT, OUT.side, p.z, p.y)) : q.map((p) => at(OUT, OUT[pick], p.z, Math.abs(p.x)));
};
/** A picture laid flat over a box: `pick(p)` gives (across 0..1, down 0..1), only for the faces `front(n)` accepts. */
export const flat = (IN, place, pick, front, other) => (q, c, n) => (front(n) ? q.map((p) => inPlace(IN, IN[place], ...pick(p))) : [other, other, other]);

/** A tyre or hub round its own x axis: tread round the outside, the hub's picture on both faces. */
export function wheel(pt, OUT, R, rHub) {
  const rub = spotAt(OUT, SPOTS, "ink");
  layOn(pt, (q, c, n) => {
    const r = Math.hypot(c.y, c.z);
    if (Math.abs(n.x) > 0.6 && r < rHub) return q.map((p) => inPlace(OUT, OUT.hub, 0.5 + p.z / (2 * rHub), 0.5 - p.y / (2 * rHub)));
    if (Math.abs(n.x) < 0.5 && r > R * 0.9) { const a0 = Math.atan2(c.y, c.z), k = Math.floor((a0 / Math.PI) * 8); return q.map((p) => { let a = (Math.atan2(p.y, p.z) / Math.PI) * 8 - k; if (a > 8) a -= 16; if (a < -8) a += 16; return inPlace(OUT, OUT.tread, a, 0.5 + p.x / (R * 0.76)); }); }
    return [rub, rub, rub];
  });
  pt.laid = true;
  return pt;
}

/** Puts every part on its picture and names its material. */
export function finish(kit, nodes, { OUT, IN, X, keep, insideOf }) {
  const { THREE, V, MAT } = kit;
  const matOf = (n) => { const m = new THREE.Matrix4().compose(V(...(n.translation ?? [0, 0, 0])), new THREE.Quaternion(...(n.rotation ?? [0, 0, 0, 1])), V(1, 1, 1)); return n.parent ? matOf(nodes[n.parent]).multiply(m) : m; };
  const named = { [MAT.paint]: "paint", [MAT.metal]: "metal", [MAT.rubber]: "rubber", [MAT.dark]: "dark", [X.matte]: "paint", [X.fabric]: "dark" };
  for (const [name, node] of Object.entries(nodes)) {
    const m = matOf(node);
    for (const pt of node.parts) {
      if (pt.geo.userData.letters || keep.includes(pt.material) || ((name === "beacon" || name === "body") && pt.lamp) || (name === "strobe")) continue;
      if (process.env.CHECK) { pt.geo.deleteAttribute("uv"); continue; }
      const inside = insideOf(pt, name), want = pt.spot ?? named[pt.material] ?? "paint";
      if (pt.laid) {}
      else if (pt.tex) layOn(pt, pt.tex, m);
      else onSpot(pt, inside ? spotAt(IN, IN_SPOTS, { paint: "gloss", rubber: "dark", chrome: "metal", black: "dark", satin: "metal" }[want] ?? want) : spotAt(OUT, SPOTS, want));
      pt.material = pt.lit ? X.display : inside ? X.inside : X.outside;
    }
  }
}
