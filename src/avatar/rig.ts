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

