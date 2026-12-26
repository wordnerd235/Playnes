// How friends see each other move (Test3): out of the pilot's seat, a player's game sends the pose
// it is drawing, so climbing, steps, stooping, sitting down and jumping look the same to everyone.
// About 30 small numbers, 15 times a second, only while up. Other copies of the game ignore them.

import type { Figure } from "../avatar/moves.ts";
import type { Pose } from "../avatar/pose.ts";
import { JOINT_NAMES } from "../avatar/rig.ts";

/** What is drawn: where (in the playne's frame; or on the ground, and then only how far above the sent spot). */
export interface Body extends Omit<Figure, "eye"> {
  inside: boolean;
}

/** inside, x, y, z, yaw, size, hips' drop, toes (2), then each joint's two turns (and after these, now and then, each wrist's three, the upper arms' own two and the head's). */
export const BODY_LEN = 9 + JOINT_NAMES.length * 2;
const WRISTS = 9;
const r = (v: number, d: number) => Math.round(v * d) / d;

export function packBody(b: Body): number[] {
  const out = [b.inside ? 1 : 0, ...b.root.map((v) => r(v, 1000)), r(b.yaw, 10), r(b.scale, 1000), r(b.pose.drop, 1000), r(b.pose.feet?.[0] ?? 0, 100), r(b.pose.feet?.[1] ?? 0, 100)];
  for (const j of JOINT_NAMES) out.push(r(b.pose.turns[j]?.[0] ?? 0, 100), r(b.pose.turns[j]?.[1] ?? 0, 100));
  // (The wrists only while they turn: a hand on a rail or a seat back.)
  const h = b.pose.hands || b.pose.twist ? [...(b.pose.hands?.flat() ?? [0, 0, 0, 0, 0, 0]), ...(b.pose.twist ?? [0, 0, 0])].map((x) => r(x, 100)) : [];
  if (h.some((x) => x !== 0)) out.push(...h);
  return out;
}

export function unpackBody(v: number[]): Body {
  const turns: Pose["turns"] = {};
  JOINT_NAMES.forEach((j, i) => (turns[j] = [v[9 + i * 2], v[10 + i * 2]]));
  return { inside: v[0] === 1, root: [v[1], v[2], v[3]], yaw: v[4], scale: v[5], pose: { turns, drop: v[6], feet: [v[7], v[8]], ...(v.length > BODY_LEN ? { hands: [v.slice(BODY_LEN, BODY_LEN + 3), v.slice(BODY_LEN + 3, BODY_LEN + 6)] as Pose["hands"], twist: v.slice(BODY_LEN + 6) as Pose["twist"] } : {}) } };
}

/** What a friend sent, checked: the right length, and every number a sensible one. */
export function readBody(v: unknown): number[] | undefined {
  if (!Array.isArray(v) || (v.length !== BODY_LEN && v.length !== BODY_LEN + WRISTS)) return undefined;
  for (let i = 0; i < v.length; i++) {
    const most = i === 0 ? 1 : i < 4 ? 60 : i === 4 ? 720 : i === 5 ? 1.6 : i === 6 ? 2 : 7;
    if (typeof v[i] !== "number" || !Number.isFinite(v[i]) || Math.abs(v[i]) > most) return undefined;
  }
  return v[5] < 0.3 ? undefined : (v as number[]);
}

/** Between two updates (turns the short way round). */
export function lerpBody(a: number[], b: number[], t: number): number[] {
  if (a[0] !== b[0] || Math.hypot(a[1] - b[1], a[2] - b[2], a[3] - b[3]) > 1.5) return t < 0.5 ? a : b;
  const n = Math.max(a.length, b.length), full = (v: number[]) => (v.length < n ? [...v, ...Array(n - v.length).fill(0)] : v);
  a = full(a); b = full(b);
  return a.map((v, i) => {
    if (i === 0) return v;
    let d = b[i] - v;
    if (i === 4) d = ((((d + 180) % 360) + 360) % 360) - 180;
    else if (i > 8 && Math.abs(d) > Math.PI) d -= Math.sign(d) * Math.PI * 2;
    return v + d * t;
  });
}
