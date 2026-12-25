// The free space inside a cabin (src/next/rooms/, made from the model by scripts/pilot/room.py),
// and how a body keeps clear of what is there: the head leans, tilts or comes down round the
// ceiling, door frames and headrests; a foot is put down beside a seat's foot, not inside it.

import type { V3 } from "../avatar/pose.ts";

export interface RoomFile { x: number; z: number; nx: number; nz: number; y: number; hi: string; lo: string; foot: string }
interface Room extends Omit<RoomFile, "hi" | "lo" | "foot"> { hi: Uint8Array; lo: Uint8Array; foot: Uint8Array }

/** Runs of the same number: how many, which. */
function bytes(s: string, size: number): Uint8Array {
  const b = atob(s), out = new Uint8Array(size);
  for (let i = 0, at = 0; i < b.length; i += 2) at += (out.fill(b.charCodeAt(i + 1), at, at + b.charCodeAt(i)), b.charCodeAt(i));
  return out;
}
const open = new WeakMap<RoomFile, Room>();
function room(f: RoomFile): Room {
  let r = open.get(f);
  if (!r) open.set(f, (r = { ...f, hi: bytes(f.hi, f.nx * f.nz), lo: bytes(f.lo, f.nx * f.nz), foot: bytes(f.foot, 4 * f.nx * f.nz) }));
  return r;
}
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** How the body moves aside: lean further forward, tilt to its right, and come down (metres). */
export interface Aside { lean: number; roll: number; sink: number }
export const NOWHERE: Aside = { lean: 0, roll: 0, sink: 0 };

/** Half the head's width (with its hat), and what stays between it and the ceiling. */
const HEAD_R = 0.11, GAP = 0.02;
const RING = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [0.7, 0.7], [-0.7, 0.7], [0.7, -0.7], [-0.7, -0.7]];

/** How far (metres, squared, summed) a head is inside things: its middle, top and chin. */
function inside(r: Room, x: number, z: number, top: number, chin: number, k: number): number {
  let sum = 0;
  for (const [a, b] of RING) {
    const i = Math.floor((x + a * HEAD_R * k - r.x) / 0.05), j = Math.floor((z + b * HEAD_R * k - r.z) / 0.05);
    if (i < 0 || j < 0 || i >= r.nx || j >= r.nz) continue;
    const n = i * r.nz + j;
    if (r.hi[n] === 255) continue;
    const over = Math.max(0, top + GAP - r.y - r.hi[n] / 100), under = Math.max(0, r.y + r.lo[n] / 100 - chin);
    // (Whichever way out is nearer; a wall is in the way both ways.)
    sum += over * over + under * under;
    // The neck, narrower, below the chin (between two headrests).
    if (a || b) {
      const i2 = Math.floor((x + a * 0.07 * k - r.x) / 0.05), j2 = Math.floor((z - 0.03 * k + b * 0.07 * k - r.z) / 0.05), n2 = i2 * r.nz + j2;
      if (i2 >= 0 && j2 >= 0 && i2 < r.nx && j2 < r.nz && r.hi[n2] !== 255) sum += Math.max(0, r.y + r.lo[n2] / 100 - chin + 0.08 * k) ** 2 * 0.5;
    }
  }
  return sum;
}

/**
 * The least the body has to move aside for its head to be clear. `head` says where the head is
 * for a given Aside: [x, z, top, chin]. Starts from the last moment's answer, and stays near it.
 */
export function clearHead(f: RoomFile, head: (a: Aside) => [number, number, number, number], last: Aside, k: number, most = 0.3): Aside {
  const r = room(f);
  const cost = (a: Aside) => {
    const [x, z, top, chin] = head(a);
    return inside(r, x, z, top, chin, k) * 60 + 0.05 * (a.lean * a.lean + 1.3 * a.roll * a.roll) + 0.12 * a.sink * a.sink + 0.03 * ((a.lean - last.lean) ** 2 + (a.roll - last.roll) ** 2 + (a.sink - last.sink) ** 2);
  };
  let best = NOWHERE, c = cost(best);
  const lastC = cost(last);
  if (lastC < c) { best = last; c = lastC; }
  if (c < 1e-6) return best;
  for (const step of [0.24, 0.12, 0.06, 0.03, 0.015]) {
    for (let n = 0; n < 6; n++) {
      let next = best;
      for (const [l, o, s] of MOVES) {
        const a = { lean: clamp(best.lean + l * step, -0.6, 0.6), roll: clamp(best.roll + o * step, -0.45, 0.45), sink: clamp(best.sink + s * step * 0.6, 0, most) }, q = cost(a);
        if (q < c - 1e-7) { c = q; next = a; }
      }
      if (next === best) break;
      best = next;
    }
  }
  return best;
}
const MOVES = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1], [1, 1, 0], [1, -1, 0], [-1, 1, 0], [-1, -1, 0], [1, 0, 1], [-1, 0, 1], [1, 0, -1], [-1, 0, -1]];

/**
 * Something to put a hand on beside a narrow aisle: the top of a seat back, table or armrest, or the
 * side of what is taller. `S`: the shoulder, `side`: which way out (x), `dir`: which way you go (z).
 */
export function support(f: RoomFile, floor: number, S: V3, side: number, dir: number, arm: number, k: number): { at: V3; e: number } | null {
  const r = room(f), cap = S[1] - 0.24 * k, least = floor + 0.55;
  // (Not through a seat's back to the armrest in front of it.)
  const between = (a: V3, b: V3) => {
    for (let u = 0.25; u < 0.99; u += 0.06) {
      const x = a[0] + (b[0] - a[0]) * u, y = a[1] + (b[1] - a[1]) * u, z = a[2] + (b[2] - a[2]) * u;
      if (Math.hypot(x - b[0], z - b[2]) < 0.075) break;
      const i = Math.floor((x - r.x) / 0.05), j = Math.floor((z - r.z) / 0.05), n = i * r.nz + j;
      if (i >= 0 && i < r.nx && j >= 0 && j < r.nz && r.lo[n] && r.y + r.lo[n] / 100 > y + 0.02) return true;
    }
    return false;
  };
  let best: { at: V3; e: number } | null = null, c = 1e9;
  for (let on = 0.05; on <= 0.6; on += 0.05) {
    const z = S[2] + dir * on * k, j = Math.floor((z - r.z) / 0.05);
    if (j < 0 || j >= r.nz) continue;
    for (let out = 0.1; out <= 0.45; out += 0.05) {
      const i = Math.floor((side * out - r.x) / 0.05), n = i * r.nz + j;
      if (i < 0 || i >= r.nx) break;
      const h = r.hi[n] === 255 && !r.lo[n] ? 9 : r.lo[n] ? r.y + r.lo[n] / 100 : 0;
      if (h < least) continue;
      // (The first thing met going out; its top a little further in, if you reach over it.)
      const n2 = Math.min(r.nx - 1, Math.max(0, i + side)) * r.nz + j, top = Math.max(h, r.lo[n2] ? r.y + r.lo[n2] / 100 : 0), over = top <= cap, x0 = r.x + (i + (side > 0 ? 0 : 1)) * 0.05;
      const at: V3 = over ? [x0 + side * 0.05, top + 0.012, r.z + (j + 0.5) * 0.05] : [x0 - side * 0.004, Math.min(cap, top - 0.06), r.z + (j + 0.5) * 0.05];
      const d = Math.hypot(at[0] - S[0], at[1] - S[1], at[2] - S[2]);
      const cost = Math.abs(on - 0.38) + (over ? 0 : 0.12) + Math.abs(at[1] - (S[1] - 0.35 * k)) * 0.5;
      if (d < arm * 0.95 && d > arm * 0.35 && cost < c && !between(S, at)) { c = cost; best = { at, e: over ? 1.05 : 1.5 }; }
      break;
    }
  }
  return best;
}

/** Points of a sole, from its ankle: forward and to the side (scale 1). */
const SOLE: number[][] = [];
for (const f of [-0.065, -0.02, 0.03, 0.08, 0.13, 0.18]) for (const s of [-0.045, 0, 0.045]) SOLE.push([f, s]);
/** Where to go instead: nearest first. */
const AROUND: number[][] = [];
for (let x = -8; x <= 8; x++) for (let z = -8; z <= 8; z++) if (Math.hypot(x, z) <= 8) AROUND.push([x * 0.02, z * 0.02]);
AROUND.sort((a, b) => Math.hypot(a[0], a[1]) - Math.hypot(b[0], b[1]));

/** The most a foot steps up onto by itself (a floor curving up to the wall); more is in its way. */
const RISE = 0.1;

/** A foot (standing at p on the floor, toes toward `ahead`) put down beside what stands there, and
 *  on what is really under it: the floor curves up to the wall by the doors. */
export function clearFoot(f: RoomFile | undefined, p: V3, ahead: V3, k: number, move = true): V3 {
  if (!f) return p;
  const r = room(f), w = r.nz * 2;
  let up = 0;
  const cost = (x: number, z: number) => {
    let n = 0;
    up = -1;
    for (const [a, b] of SOLE) {
      const i = Math.floor((x + (ahead[0] * a + ahead[2] * b) * k - r.x) / 0.025), j = Math.floor((z + (ahead[2] * a - ahead[0] * b) * k - r.z) / 0.025);
      const v = i < 0 || j < 0 || i >= r.nx * 2 || j >= w ? 0 : r.foot[i * w + j];
      if (!v) continue;
      const h = v === 255 ? 1 : r.y - 0.2 + v / 200 - p[1];
      if (h > RISE) n++;
      else if (h > up) up = h;
    }
    return n + Math.max(0, up) * 12;
  };
  let best = cost(p[0], p[2]), at: V3 = up > -0.06 ? [p[0], p[1] + up, p[2]] : p;
  if (!move || best < 0.2) return at;
  for (const [x, z] of AROUND) {
    // (A free spot a little further beats a half-blocked one nearby.)
    const n = cost(p[0] + x, p[2] + z) + Math.hypot(x, z) * 25;
    if (n < best - 0.01) { best = n; at = [p[0] + x, p[1] + (up > -0.06 ? up : 0), p[2] + z]; }
  }
  return at;
}
