// Test3's pilot: joint positions and sizes, in the same form as src/avatar/rig.ts (which this
// replaces in the Test3 build). The numbers come from scripts/pilot/kit.py, which prints them.

import type { JointName } from "../avatar/rig.ts";
export type { JointName };

/** Joint positions (metres, scale 1, relative to the parent joint). The spine, neck, shoulder,
 *  hand and foot joints in between move by themselves: see spread() below. */
export const JOINTS = {
  hips: [0, 0.9047, 0],
  torso: [0, 0.0799, -0.0264],
  head: [0, 0.5647, 0.0463],
  armL: [0.1773, 0.367, 0.0456],
  armR: [-0.1773, 0.367, 0.0456],
  foreL: [0, -0.2465, 0],
  foreR: [0, -0.2465, 0],
  legL: [0.1045, -0.01, 0],
  legR: [-0.1045, -0.01, 0],
  shinL: [0, -0.4046, 0],
  shinR: [0, -0.4046, 0],
} as const;
export const JOINT_NAMES = Object.keys(JOINTS) as JointName[];

export const HEAD_K = 1;
/** Eye position relative to the head joint: at the eyes, a little ahead of the face. */
export const EYE_IN_HEAD = [0, 0.043, 0.13] as const;
export const EYE_HEIGHT = JOINTS.hips[1] + JOINTS.torso[1] + JOINTS.head[1] + EYE_IN_HEAD[1];

export const SHIN_LEN = 0.4202;
/** Elbow to the middle of the closed hand. */
export const FORE_LEN = 0.2512 + 0.07;
export const ARM_OUT = 11;
export const LEAN_DROP = [0, 0.023, 0.058, 0.106, 0.164, 0.228, 0.293, 0.365, 0.442];
export const HAT_TOP: Record<string, number> = { none: 1.756, pilotCap: 1.767, headset: 1.756, helmet: 1.731, baseball: 1.73, beanie: 1.775 };
/** Measured with scripts/pilot/pose.mjs (the neck sits ahead of the spine, so leaning back lifts the head). */
export const CROWN_LEAN = [0.07, 0.08] as const;
/** A closed hand holds things in its palm: this far to the inside of the arm's own line (metres). */
export const PALM = 0.036;
/** Hands resting on the thighs: closer in than the old avatar's, clear of the cabin tables. */
export const LAP = [0.6, 0.115, 0.18] as const;

/** Every joint of the model that turns. */
export const ALL_JOINTS = ["hips", "torso", "chest", "neck", "head", "armL", "foreL", "handL", "armR", "foreR", "handR", "legL", "shinL", "footL", "legR", "shinR", "footR"] as const;
export type AnyJoint = (typeof ALL_JOINTS)[number];

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/**
 * The game moves 11 joints (src/avatar/pose.ts); this pilot has more, so a bend is shared out as
 * a body does it: leaning forward curls the whole back, a nod is half neck, and feet stay level.
 * (Leaning back in a seat keeps the back straight, so hands still reach what they were aimed at.)
 */
export function spread(turns: Partial<Record<JointName, [number, number]>>, feet?: [number, number], hands?: [number[], number[]], twist?: number[]): Record<AnyJoint, [number, number, number?]> {
  type T = [number, number, number?];
  const t = (j: JointName): T => turns[j] ?? [0, 0];
  const lean = t("torso"), curl = lean[0] > 0 ? lean[0] * 0.4 : 0, nod = t("head");
  const out = { torso: [lean[0] - curl, lean[1]] as T, chest: [curl, 0] as T, neck: [nod[0] * 0.45, nod[1] * 0.45, (twist?.[2] ?? 0) * 0.4] as T, head: [nod[0] * 0.55, nod[1] * 0.55, (twist?.[2] ?? 0) * 0.6] as T } as Record<AnyJoint, T>;
  for (const j of ["hips", "armL", "armR", "foreL", "foreR", "legL", "legR", "shinL", "shinR"] as const) out[j] = t(j);
  for (const [i, s] of [[0, "L"], [1, "R"]] as const) {
    // (A pose that places the feet says how they sit; otherwise they stay about level.)
    const flat = -(t(`leg${s}`)[0] + t(`shin${s}`)[0]);
    out[`foot${s}`] = feet ? [clamp(flat + feet[i], -0.95, 0.95), clamp(-t(`leg${s}`)[1], -0.4, 0.4)] : [clamp(flat * 0.8, -0.55, 0.75), 0];
    if (twist?.[i]) out[`arm${s}`] = [out[`arm${s}`][0], out[`arm${s}`][1], twist[i]];
    out[`hand${s}`] = (hands?.[i] ?? [0, 0]) as [number, number, number?];
  }
  return out;
}
