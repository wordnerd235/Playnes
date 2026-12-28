// Loose scraps in Google's far-away map pieces. Owner's phone, 28 Dec 2026: "near JC, there was a strange bit of
// terrain built into the sky". It is in Google's own data: the coarse piece over Buffalo Mountain (Johnson City) holds
// a sheet 275 m across, joined to nothing, 71 m above everything below it, and there is another beside it. The finer
// pieces don't have them, so they only show from afar. They are taken out as the piece arrives.
//
// Nothing real may go: over New York and San Francisco the same search also found bridge spans (the
// Whitestone's: 2 triangles, 488 m long, 1 m thick) and harbour cranes, whose legs are missing in coarse pieces.
// So only on high ground, only a few triangles, and never something long and flat.

import type { BufferAttribute, BufferGeometry, Matrix4 } from "three";

/** Pieces finer than this (metres of error) are left alone: near ones, and cities close by. */
export const LOOSE_MIN_ERR = 64;
/** Only on ground at least this high (metres above the ellipsoid; the sea is at about -30). */
export const LOOSE_MIN_HEIGHT = 200;
const MAX_TRIS = 40;
/** Pieces with more loose parts than this are towns and woods, full of small real things; and going through them all took 40 ms on a slow phone. */
const MAX_PARTS = 80;
/** Larger pieces are left alone (the coarse ones have some hundreds of corners). */
const MAX_CORNERS = 3000;
/** How far it must hang above everything near it. */
const looseGap = (err: number) => Math.max(20, err * 0.05);

/**
 * The triangles to keep of a piece, or null when nothing is loose. `xyz`: corners as x, y, z with z up, in metres
 * (any origin); `index`: three corners per triangle.
 */
export function withoutLooseBits(xyz: Float32Array | Float64Array, index: ArrayLike<number>, err: number): Uint32Array | null {
  const n = xyz.length / 3;
  // Corners at the same place are one (pieces repeat them where the picture has a seam).
  const at = new Map<number, number>();
  const root = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    const k = (Math.round(xyz[i * 3] * 2) * 73856093) ^ (Math.round(xyz[i * 3 + 1] * 2) * 19349663) ^ (Math.round(xyz[i * 3 + 2] * 2) * 83492791);
    const j = at.get(k);
    if (j === undefined) at.set(k, i);
    root[i] = j ?? i;
  }
  const find = (a: number): number => {
    while (root[a] !== a) a = root[a] = root[root[a]];
    return a;
  };
  for (let t = 0; t < index.length; t += 3) {
    const a = find(index[t]);
    root[find(index[t + 1])] = a;
    root[find(index[t + 2])] = a;
  }
  const tris = new Map<number, number>();
  for (let t = 0; t < index.length; t += 3) {
    const r = find(index[t]);
    tris.set(r, (tris.get(r) ?? 0) + 1);
  }
  if (tris.size < 2 || tris.size > MAX_PARTS) return null;
  const part = new Int32Array(n);
  for (let i = 0; i < n; i++) part[i] = find(i);
  // Each small part's box.
  const box = new Map<number, number[]>();
  for (const [r, c] of tris) if (c <= MAX_TRIS) box.set(r, [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]);
  if (!box.size) return null;
  for (let i = 0; i < n; i++) {
    const b = box.get(part[i]);
    if (!b) continue;
    for (let q = 0; q < 3; q++) {
      const v = xyz[i * 3 + q];
      if (v < b[q]) b[q] = v;
      if (v > b[q + 3]) b[q + 3] = v;
    }
  }
  const gap = looseGap(err), drop = new Set<number>();
  for (const [r, b] of box) {
    const across = Math.hypot(b[3] - b[0], b[4] - b[1]), tall = b[5] - b[2];
    if (across > 100 && tall < across * 0.1) continue; // (a bridge)
    // Nothing of another part may come close to it...
    let clear = true;
    for (let i = 0; i < n && clear; i++) {
      const x = xyz[i * 3], y = xyz[i * 3 + 1], z = xyz[i * 3 + 2];
      if (x > b[0] - gap && x < b[3] + gap && y > b[1] - gap && y < b[4] + gap && z > b[2] - gap && z < b[5] + gap && part[i] !== r) clear = false;
    }
    if (!clear) continue;
    // ...and straight under its corners and its triangles' middles the ground must lie well below (a hillside beside it may be
    // higher).
    const spots: number[] = [];
    for (let t = 0; t < index.length; t += 3)
      if (part[index[t]] === r) {
        const mid = [0, 0, 0];
        for (let q = 0; q < 9; q++) {
          const v = xyz[index[t + Math.floor(q / 3)] * 3 + (q % 3)];
          spots.push(v);
          mid[q % 3] += v / 3;
        }
        spots.push(...mid);
      }
    let seen = false;
    for (let t = 0; t < index.length && clear; t += 3) {
      const p = index[t] * 3, q = index[t + 1] * 3, w = index[t + 2] * 3;
      if (Math.min(xyz[p], xyz[q], xyz[w]) > b[3] || Math.max(xyz[p], xyz[q], xyz[w]) < b[0]) continue;
      if (Math.min(xyz[p + 1], xyz[q + 1], xyz[w + 1]) > b[4] || Math.max(xyz[p + 1], xyz[q + 1], xyz[w + 1]) < b[1]) continue;
      if (part[index[t]] === r) continue;
      const ax = xyz[q] - xyz[p], ay = xyz[q + 1] - xyz[p + 1], bx = xyz[w] - xyz[p], by = xyz[w + 1] - xyz[p + 1];
      const d = ax * by - ay * bx;
      if (Math.abs(d) < 1e-6) continue;
      for (let k = 0; k < spots.length; k += 3) {
        const x = spots[k] - xyz[p], y = spots[k + 1] - xyz[p + 1];
        const u = (x * by - y * bx) / d, v = (ax * y - ay * x) / d;
        if (u < 0 || v < 0 || u + v > 1) continue;
        seen = true;
        if (xyz[p + 2] + u * (xyz[q + 2] - xyz[p + 2]) + v * (xyz[w + 2] - xyz[p + 2]) > spots[k + 2] - gap) clear = false;
      }
    }
    // A hole in the ground just there (coarse pieces have them): then the ground around it (not other small parts) must all lie well below.
    // None around either: can't tell, so it stays.
    if (!seen && clear) {
      const m = err * 0.4;
      let around = 0;
      for (let i = 0; i < n && clear; i++) {
        const x = xyz[i * 3], y = xyz[i * 3 + 1];
        if (x < b[0] - m || x > b[3] + m || y < b[1] - m || y > b[4] + m || (tris.get(part[i]) ?? 0) <= MAX_TRIS) continue;
        around++;
        if (xyz[i * 3 + 2] > b[2] - gap) clear = false;
      }
      seen = around > 2;
    }
    if (seen && clear) drop.add(r);
  }
  if (!drop.size) return null;
  const keep: number[] = [];
  for (let t = 0; t < index.length; t += 3) if (!drop.has(part[index[t]])) keep.push(index[t], index[t + 1], index[t + 2]);
  return keep.length ? Uint32Array.from(keep) : null;
}

/** Takes the loose scraps out of a piece's shape before it is drawn. `toWorld`: to Earth-centred metres. */
export function dropLooseBits(g: BufferGeometry, toWorld: Matrix4, err: number): boolean {
  const p = g.attributes.position as BufferAttribute | undefined, ix = g.index;
  if (!p || !ix || p.count < 4 || p.count > MAX_CORNERS) return false;
  const e = toWorld.elements;
  // The piece's own up, east and north, at its first corner.
  const wx = (i: number) => e[0] * p.getX(i) + e[4] * p.getY(i) + e[8] * p.getZ(i) + e[12];
  const wy = (i: number) => e[1] * p.getX(i) + e[5] * p.getY(i) + e[9] * p.getZ(i) + e[13];
  const wz = (i: number) => e[2] * p.getX(i) + e[6] * p.getY(i) + e[10] * p.getZ(i) + e[14];
  const x0 = wx(0), y0 = wy(0), z0 = wz(0), r = Math.hypot(x0, y0, z0), flat = Math.hypot(x0, y0);
  if (!(r > 1e6) || flat < 1) return false;
  // (How high the ellipsoid is here, to within metres.)
  const s = z0 / r;
  if (r - 6_378_137 * (1 - s * s / 298.257) < LOOSE_MIN_HEIGHT) return false;
  const ux = x0 / r, uy = y0 / r, uz = z0 / r, ex = -y0 / flat, ey = x0 / flat;
  const nx = -uz * ey, ny = uz * ex, nz = ux * ey - uy * ex;
  const xyz = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const x = wx(i) - x0, y = wy(i) - y0, z = wz(i) - z0, east = x * ex + y * ey, north = x * nx + y * ny + z * nz;
    xyz[i * 3] = east;
    xyz[i * 3 + 1] = north;
    // (Up, with the Earth's curve put back, so flat ground is flat across a wide piece.)
    xyz[i * 3 + 2] = x * ux + y * uy + z * uz + (east * east + north * north) / (2 * r);
  }
  const keep = withoutLooseBits(xyz, ix.array, err);
  if (!keep) return false;
  (ix.array as Uint16Array | Uint32Array).set(keep);
  g.setDrawRange(0, keep.length);
  // The leftover end becomes empty triangles, for whatever reads the whole list (the ground's rays).
  (ix.array as Uint16Array | Uint32Array).fill(keep[0], keep.length);
  ix.needsUpdate = true;
  return true;
}
