// The avatar's skeleton: joint positions and the eye, shared by the model builder (build.ts,
// which needs three.js) and the game (no three.js), so walking doesn't load three.js twice.

/** Joint positions (metres, scale 1, relative to the parent joint). */
export const JOINTS = {
  hips: [0, 0.9, 0],
  torso: [0, 0.06, 0],
  head: [0, 0.51, 0],
  armL: [0.215, 0.42, 0],
  armR: [-0.215, 0.42, 0],
  foreL: [0, -0.29, 0],
  foreR: [0, -0.29, 0],
  legL: [0.095, -0.01, 0],
  legR: [-0.095, -0.01, 0],
  shinL: [0, -0.41, 0],
  shinR: [0, -0.41, 0],
} as const;
export type JointName = keyof typeof JOINTS;
export const JOINT_NAMES = Object.keys(JOINTS) as JointName[];

/** The head is drawn a little big, toy style. */
export const HEAD_K = 1.15;
/** Eye position relative to the head joint (scale 1): just ahead of the face, so the camera clears it. */
export const EYE_IN_HEAD = [0, 0.165 * HEAD_K, 0.18 * HEAD_K] as const;
/** Eye height above the feet, standing (scale 1). */
export const EYE_HEIGHT = 0.9 + 0.06 + 0.51 + EYE_IN_HEAD[1];


/** Knee to ankle, and elbow to the middle of the hand. */
export const SHIN_LEN = 0.41;
export const FORE_LEN = 0.28;
/** How far the arms hang out from the body, standing (degrees). */
export const ARM_OUT = 4;
/** How far the top of the head (with the pilot's cap, the least of the hats) drops when the torso
 *  leans forward by 0, 10, 20 ... 80 degrees, with the head turned back by 0.7 of the lean to keep
 *  looking ahead: measured on the built model (scale 1). */
export const LEAN_DROP = [0, 0, 0.01, 0.039, 0.083, 0.139, 0.207, 0.283, 0.366];
/** Standing height to the top of the head (scale 1) with each hat, measured on the built model:
 *  the beanie's bobble is the tallest. */
export const HAT_TOP: Record<string, number> = { none: 1.82, pilotCap: 1.86, headset: 1.853, helmet: 1.85, baseball: 1.832, beanie: 1.92 };
/** How much higher than simple geometry the top of the head is when the back leans: metres per sine, and per sine squared. */
export const CROWN_LEAN = [0, 0] as const;
/** (These round hands sit right on the arm's line.) */
export const PALM = 0;
/** Hands resting in the lap: how far apart (share of the shoulders' width), above the hips and ahead, metres. */
export const LAP = [0.6, 0.13, 0.3] as const;
