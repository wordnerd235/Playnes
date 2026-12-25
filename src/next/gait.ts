// Test3: walking and running outside. The feet follow the path a person's feet take past the hips
// (down in front, back along the ground, heel up behind, knee through), and the legs follow the feet.
// (Until 25 Dec 2026 the legs swung to and fro with 0.62 m steps at any speed: nearly seven steps a
// second at a run. Owner: "the fast running animation outside looks silly". A runner takes about three.)

import type { Pose, V3 } from "../avatar/pose.ts";
import { ANKLE, figure } from "./moves.ts";
import { ARM_OUT, JOINTS } from "./rig.ts";

const DEG = Math.PI / 180, HIP_Y = JOINTS.hips[1], TOE = 0.215;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const ease = (t: number) => { const k = clamp(t, 0, 1); return k * k * (3 - 2 * k); };

/** One foot through a whole stride (two steps), from touching down: [when, ankle ahead of the hips,
 *  sole above the ground, toes down (radians)]. */
type Key = [number, number, number, number];
const WALK: Key[] = [
  [0, 0.36, 0.0, -0.3], [0.1, 0.21, 0, 0], [0.32, -0.12, 0, 0], [0.47, -0.35, 0, 0.18], [0.6, -0.49, 0.005, 0.62],
  [0.7, -0.34, 0.025, 0.55], [0.8, -0.02, 0.045, 0.12], [0.9, 0.29, 0.045, -0.2],
];
const RUN: Key[] = [
  [0, 0.27, 0.0, -0.05], [0.08, 0.05, 0, 0], [0.2, -0.29, 0.0, 0.25], [0.31, -0.55, 0.02, 0.8],
  [0.43, -0.62, 0.26, 1.35], [0.56, -0.42, 0.42, 1.3], [0.69, 0.0, 0.36, 0.7], [0.81, 0.38, 0.23, 0.15], [0.92, 0.42, 0.08, -0.1],
];
/** The steps those were drawn for (m, scale 1). */
const WALK_STEP = 0.74, RUN_STEP = 1.35;

/** Smoothly through the keys, round and round. */
function through(keys: Key[], u: number): [number, number, number] {
  const n = keys.length, x = u - Math.floor(u), at = (i: number): Key => { const q = keys[((i % n) + n) % n], w = Math.floor(i / n); return [q[0] + w, q[1], q[2], q[3]]; };
  let i = n - 1;
  while (keys[i][0] > x) i--;
  const a = at(i - 1), b = at(i), c = at(i + 1), d = at(i + 2), h = c[0] - b[0], t = (x - b[0]) / h, t2 = t * t, t3 = t2 * t;
  return [1, 2, 3].map((k) => {
    const s0 = ((c[k] - a[k]) / (c[0] - a[0])) * h, s1 = ((d[k] - b[k]) / (d[0] - b[0])) * h;
    return b[k] * (2 * t3 - 3 * t2 + 1) + s0 * (t3 - 2 * t2 + t) + c[k] * (3 * t2 - 2 * t3) + s1 * (t3 - t2);
  }) as [number, number, number];
}

/** How long a step is at this speed (m/s and m, for a pilot of size 1). */
export function stepLength(speed: number): number {
  return speed < 1.5 ? 0.4 + 0.23 * speed : Math.min(0.745 + (speed - 1.5) * 0.225, 1.5);
}

/** `phase`: half a turn a step; `speed`: m/s for a pilot of size 1. */
export function gait(o: { speed: number; phase: number; headPitch?: number }): Pose {
  const u = o.phase / (2 * Math.PI), run = ease((o.speed - 1.75) / 1.1), go = ease(o.speed / 0.5), len = stepLength(o.speed);
  const feet: V3[] = [], toes: [number, number] = [0, 0], swing: number[] = [];
  for (const i of [0, 1]) {
    const x = u + i / 2, w = through(WALK, x), r = through(RUN, x), sg = i ? -1 : 1;
    const z = mix(w[0] * (len / WALK_STEP), r[0] * (len / RUN_STEP), run) * go, up = Math.max(0, mix(w[1], r[1], run)) * go, toe = mix(w[2], r[2], run) * go;
    toes[i] = toe;
    // (On its toes the ankle is higher, and further forward than when the foot was flat.)
    feet.push([sg * mix(0.09, mix(0.075, 0.05, run), go), up + ANKLE + TOE * Math.sin(Math.max(0, Math.min(toe, 1))) * (up > 0.1 ? 1 - ease((up - 0.1) / 0.2) : 1), z - 0.05]);
    swing.push(Math.sin(2 * Math.PI * (x + 0.02)));
  }
  // Walking, the hips are highest as one leg passes under them; running, in the air between two steps.
  const bob = mix(-0.03 + 0.014 * Math.cos(4 * Math.PI * (u - 0.31)), -0.03 + 0.034 * Math.cos(4 * Math.PI * (u - 0.42)), run) * go;
  const hipY = HIP_Y - 0.012 + bob, lean = mix(0.02, 0.17, run) * go;
  const g = figure({ hip: [0, hipY, 0], yaw: 0, scale: 1, lean, headPitch: (o.headPitch ?? 0) - 0.03 * run * go, feet: feet as [V3, V3], toes, swing: [0, 0] });
  // Arms against the legs: loose at a walk; at a run elbows bent square, driven back from the shoulder,
  // the hand from the hip up to the chest and a little in toward the middle.
  for (const [i, s] of [[0, "L"], [1, "R"]] as const) {
    const sg = i ? -1 : 1, back = Math.cos(2 * Math.PI * (u + i / 2 + 0.07 * run)); // (+1: furthest back, as the foot on its own side lands in front)
    const arm = mix(0.32 * back * go, 0.06 + 0.62 * back, run), fore = mix(-(0.2 + 0.18 * Math.max(0, -back)) * mix(0.6, 1, go), -(1.62 - 0.22 * back), run);
    g.pose.turns[`arm${s}`] = [arm - lean * mix(0.75, 0.4, run), sg * mix(ARM_OUT * DEG, 13 * DEG, run)];
    g.pose.turns[`fore${s}`] = [fore, -sg * 0.3 * run * (0.6 - 0.4 * back)];
  }
  // The body sways a little over the foot it stands on.
  const roll = Math.sin(2 * Math.PI * (u + mix(0.05, 0.1, run))) * mix(0.012, 0.03, run) * go, t = g.pose.turns;
  t.torso = [t.torso![0], roll];
  t.head = [t.head![0], -roll];
  return { ...g.pose, drop: HIP_Y - hipY };
}
