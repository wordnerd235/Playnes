// The avatar's poses, as turns of its joints: standing, walking and running, ducking under a low
// ceiling, sitting (with the hands reaching the control wheel and the feet the pedals). Pure
// maths, no Cesium or three.js, so it can be tested on its own.
//
// Joint turns are [about X, about Z] in radians, applied after the joint's rest position (see
// rig.ts). About X: a negative turn swings an arm or leg forward (a limb hangs down, -Y); for the
// torso and head a positive turn leans forward. About Z: a positive turn moves a hanging limb
// toward +X (the avatar's left).
//
// Avatar frame: x to its left, y up, z forward, metres at scale 1, origin at the feet. Targets
// given in metres are divided by the avatar's scale first (the model is built at scale 1).

import { ARM_OUT, FORE_LEN, HAT_TOP, JOINTS, LEAN_DROP, SHIN_LEN, type JointName, LAP, PALM } from "./rig.ts";

export type Turn = [number, number];
export interface Pose {
  turns: Partial<Record<JointName, Turn>>;
  /** How far the hips sink (metres at scale 1): bent knees. */
  drop: number;
  /** How far each foot's toes point down from level (radians), if the pose says. */
  feet?: [number, number];
  /** Turns of the wrists, left and right (about X, Z and the forearm), when a hand holds something (Test3). */
  hands?: [V3, V3];
  /** Each upper arm turned about its own length (left, right), and the head turned to its left (Test3). */
  twist?: V3;
}

export type V3 = [number, number, number];

const DEG = Math.PI / 180;
const THIGH = -JOINTS.shinL[1]; // 0.41
const SHIN = SHIN_LEN; // knee to ankle
const UPPER = -JOINTS.foreL[1]; // 0.29
const FORE = FORE_LEN; // elbow to the middle of the hand
const HIP_Y = JOINTS.hips[1];
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

export function leanDrop(lean: number): number {
  const k = clamp(lean / (10 * DEG), 0, 8), i = Math.min(7, Math.floor(k));
  return LEAN_DROP[i] + (LEAN_DROP[i + 1] - LEAN_DROP[i]) * (k - i);
}
/** The lean that lowers the head by `drop` (up to 0.366 m, bent nearly double). */
function leanFor(drop: number): number {
  if (drop <= 0) return 0;
  let lo = 0, hi = 80 * DEG;
  for (let k = 0; k < 24; k++) {
    const mid = (lo + hi) / 2;
    if (leanDrop(mid) < drop) lo = mid;
    else hi = mid;
  }
  return hi;
}

/** Standing, walking or running (stride: m/s; phase: the stride cycle), maybe ducking. */
export function standPose(o: { speed: number; phase: number; airborne: boolean; headPitch?: number; duck?: number }): Pose {
  const WALK = 1.5, RUN = 4.2;
  const turns: Pose["turns"] = {};
  if (o.airborne) {
    turns.legL = [-25 * DEG, 0];
    turns.shinL = [40 * DEG, 0];
    turns.legR = [10 * DEG, 0];
    turns.shinR = [20 * DEG, 0];
    turns.armL = [-20 * DEG, 50 * DEG];
    turns.armR = [-20 * DEG, -50 * DEG];
    turns.foreL = [-20 * DEG, 0];
    turns.foreR = [-20 * DEG, 0];
    return { turns, drop: 0 };
  }
  const v = o.speed;
  const runK = clamp((v - WALK) / (RUN - WALK), 0, 1);
  const walkK = clamp(v / WALK, 0, 1);
  const swing = (28 + 14 * runK) * DEG * walkK;
  const s = Math.sin(o.phase), c = Math.cos(o.phase);
  // Ducking: knees bend (the hips sink) and the body leans forward.
  const duck = clamp(o.duck ?? 0, 0, 0.75);
  const sink = Math.min(duck, 0.38);
  const bend = Math.acos(clamp(1 - sink / (THIGH + SHIN), -1, 1)); // thigh forward, shin back by twice that
  const lean = leanFor(duck - sink);
  turns.legL = [-swing * s - bend, 0];
  turns.legR = [swing * s - bend, 0];
  turns.shinL = [(Math.max(0, c) * (25 + 40 * runK) + 4) * DEG * walkK + 2 * bend, 0];
  turns.shinR = [(Math.max(0, -c) * (25 + 40 * runK) + 4) * DEG * walkK + 2 * bend, 0];
  const arm = (18 + 30 * runK) * DEG * walkK;
  turns.armL = [arm * s, ARM_OUT * DEG];
  turns.armR = [-arm * s, -ARM_OUT * DEG];
  turns.foreL = [-(10 + 70 * runK) * DEG * walkK - 6 * DEG, 0];
  turns.foreR = [-(10 + 70 * runK) * DEG * walkK - 6 * DEG, 0];
  turns.torso = [8 * DEG * runK + lean, 0];
  turns.head = [6 * DEG * runK - lean * 0.7 + (o.headPitch ?? 0), 0];
  return { turns, drop: sink };
}

/**
 * Two joints reaching for a target, in a limb's own frame: the limb hangs from `base` (its
 * joint), with lengths l1 and l2. `bendUp`: the middle joint points up/forward (a knee) rather
 * than down/back (an elbow). Returns the [x, z] turns of the upper and lower joint.
 */
export function reach(base: V3, target: V3, l1: number, l2: number, bendUp: boolean): [Turn, Turn] {
  const dx = target[0] - base[0], dy = target[1] - base[1], dz = target[2] - base[2];
  const d3 = Math.hypot(dx, dy, dz) || 1e-6;
  const az = Math.asin(clamp(dx / d3, -0.7, 0.7));
  const d = Math.hypot(dy, dz);
  const phi = Math.atan2(dz, -dy); // from straight down, toward forward
  const dc = clamp(d, Math.abs(l1 - l2) + 1e-3, l1 + l2 - 1e-3);
  const alpha = Math.acos(clamp((l1 * l1 + dc * dc - l2 * l2) / (2 * l1 * dc), -1, 1));
  const t1 = bendUp ? phi + alpha : phi - alpha;
  // The middle joint, and the lower part's direction from it to the target.
  const ky = -Math.cos(t1) * l1, kz = Math.sin(t1) * l1;
  const t2 = Math.atan2(dz - kz, -(dy - ky));
  return [[-t1, az], [-(t2 - t1), 0]];
}

/**
 * As `reach` for an arm, and right on the target however far out to the side it is (`reach` swings the arm out as if the
 * target hung straight below: 6 cm short of a side stick, which stands ahead and well outboard).
 */
export function reachHeld(base: V3, target: V3, l1: number, l2: number): [Turn, Turn] {
  const dx = target[0] - base[0], dy = target[1] - base[1], az = clamp(Math.atan2(dx, Math.max(-dy, 0.06)), -0.75, 0.75), c = Math.cos(az), s = Math.sin(az);
  // (Seen from the arm's own plane, swung out by `az`, the target is straight ahead.)
  const [up, low] = reach([0, 0, 0], [0, -dx * s + dy * c, target[2] - base[2]], l1, l2, false);
  return [[up[0], az], low];
}

/** Turn a point about X (the torso leaning): + leans +Y toward +Z. */
function rotX(p: V3, a: number): V3 {
  const c = Math.cos(a), s = Math.sin(a);
  return [p[0], p[1] * c - p[2] * s, p[1] * s + p[2] * c];
}

/**
 * Sitting: hips at their rest height above the avatar's origin, the back leaning back `rec`
 * radians with the seat. Hands and feet reach their targets if given (avatar frame, metres,
 * already divided by the scale); otherwise hands rest on the lap and feet on the floor `floor`
 * metres below the hips.
 */
export function sitPose(o: { rec: number; hands?: V3[]; feet?: V3[]; floor?: number; lookPitch?: number }): Pose {
  const turns: Pose["turns"] = {};
  const lean = -o.rec; // leaning back
  turns.torso = [lean, 0];
  turns.head = [-lean * 0.85 + (o.lookPitch ?? 0), 0];
  const hips: V3 = [0, HIP_Y, 0];
  const torso: V3 = [hips[0], hips[1] + JOINTS.torso[1], hips[2]];
  for (const [i, side] of [[0, "L"], [1, "R"]] as const) {
    // Legs: from the hip joint to the pedal (or straight down to the floor, knees bent).
    const lj = side === "L" ? JOINTS.legL : JOINTS.legR;
    const hip: V3 = [lj[0], HIP_Y + lj[1], lj[2]];
    const floor = o.floor ?? 0.5;
    const foot: V3 = o.feet?.[i] ?? [lj[0] * 1.05, HIP_Y - floor + 0.09, 0.47];
    const [up, low] = reach(hip, foot, THIGH, SHIN, true);
    turns[`leg${side}`] = up;
    turns[`shin${side}`] = low;
    // Arms: in the torso's frame (it leans back), shoulder to the hand's target.
    const aj = side === "L" ? JOINTS.armL : JOINTS.armR;
    // (What it holds lies in the palm, not on the arm's line: until 29 Dec 2026 the hands floated beside the sticks.)
    const held = o.hands?.[i];
    const target: V3 = held ? [held[0] + Math.sign(aj[0]) * PALM, held[1], held[2]] : [aj[0] * LAP[0], HIP_Y + LAP[1], LAP[2]];
    const rel: V3 = rotX([target[0] - torso[0], target[1] - torso[1], target[2] - torso[2]], -lean);
    const [a1, a2] = held && PALM ? reachHeld([aj[0], aj[1], aj[2]], rel, UPPER, FORE) : reach([aj[0], aj[1], aj[2]], rel, UPPER, FORE, false);
    turns[`arm${side}`] = a1;
    turns[`fore${side}`] = a2;
  }
  return { turns, drop: 0 };
}

/** In between two poses (t 0 = a, 1 = b). */
export function blendPose(a: Pose, b: Pose, t: number): Pose {
  const k = clamp(t, 0, 1);
  const turns: Pose["turns"] = {};
  const names = new Set([...Object.keys(a.turns), ...Object.keys(b.turns)]) as Set<JointName>;
  for (const j of names) {
    const p = a.turns[j] ?? [0, 0], q = b.turns[j] ?? [0, 0];
    // (The short way round: a joint worked out as a full turn further on mustn't spin back.)
    const way = (d: number) => d - Math.round(d / (2 * Math.PI)) * 2 * Math.PI;
    turns[j] = [p[0] + way(q[0] - p[0]) * k, p[1] + way(q[1] - p[1]) * k];
  }
  const feet: Pose["feet"] = a.feet || b.feet ? [0, 1].map((i) => (a.feet?.[i] ?? 0) * (1 - k) + (b.feet?.[i] ?? 0) * k) as [number, number] : undefined;
  const none: V3 = [0, 0, 0], hands: Pose["hands"] = a.hands || b.hands ? ([0, 1].map((i) => (a.hands?.[i] ?? none).map((v, c) => v * (1 - k) + (b.hands?.[i] ?? none)[c] * k)) as [V3, V3]) : undefined;
  const twist: Pose["twist"] = a.twist || b.twist ? ((a.twist ?? none).map((v, c) => v * (1 - k) + (b.twist ?? none)[c] * k) as V3) : undefined;
  return { turns, drop: a.drop + (b.drop - a.drop) * k, feet, hands, twist };
}

/** Standing height to the top of the head (scale 1), with the pilot's cap. */
export const HEAD_TOP = HAT_TOP.pilotCap;
export function headTop(hat: string): number {
  return HAT_TOP[hat] ?? HEAD_TOP;
}
