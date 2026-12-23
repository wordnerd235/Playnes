// How Test2 and Test3 draw each frame: choices that trade graphics work for looks
// (docs/PLAN-fps-and-detail.md), and the parts the speed test switches off one at a time to see
// what each costs. Both use all of them but `sharpen`, which won nothing on the owner's iPad (speed
// test, 22 Dec). Test2 since 23 Dec, after the owner's iPad ran them at 60 fps in Test3.

export interface Tuning {
  /** Glow, tone mapping and colour in one full-screen step instead of three (same picture). */
  merged: boolean;
  /** The picture buffers at half the size per pixel (11+11+10 bits instead of 4 x 16). */
  smallColour: boolean;
  /** The 3D clouds' inner shadow maps with a quarter of the points, every 8th frame or when the
   *  view turns. */
  lightClouds: boolean;
  /** Edge smoothing: three full-screen steps ("smaa"), or one ("fxaa", a little softer). */
  edges: "smaa" | "fxaa";
  /** Google's pictures: the slant filter (1 = off). Keeps the ground crisp towards the horizon. */
  slant: number;
  /** Google's map: detail where you look and a little ahead, and no more than there is room for. */
  focusMap: boolean;
  /** Google's map pictures packed for the graphics chip, an eighth of the memory (when a flight starts). */
  packed: boolean;
  /** Google's map: choosing, tidying and sending pieces spread over the frames (mapPace.ts). */
  steady: boolean;
  /** Google's map: pieces that may be on screen, against device.ts's number (when a flight starts). */
  pieces: number;
  /** The depth buffer read where it is instead of copied, and not kept when nobody reads it. */
  leanDepth: boolean;
  /** The glow worked out from half the picture's size (needs `merged`). */
  smallGlow: boolean;
  /** Buttons and dials without the blur behind them (the iPad redoes it every frame). */
  flatGlass: boolean;
  /** Sharper and Sharpest: draw a fifth fewer pixels each way, then enlarge and sharpen. */
  sharpen: boolean;
}

/** Parts of the picture the speed test can leave out (true = drawn). */
export interface Parts {
  /** The 3D clouds' inner shadow maps (false: left as they are, not worked out again). */
  cloudShadows: boolean;
  glow: boolean;
  edges: boolean;
  /** The sky and haze step. */
  haze: boolean;
  /** The playne, the pilot and their shadow. */
  playne: boolean;
  /** Google's map. */
  map: boolean;
}

/** Everything as it was before 22 Dec 2026. */
export const TUNE_BEFORE: Readonly<Tuning> = { merged: false, smallColour: false, lightClouds: false, edges: "smaa", slant: 1, focusMap: false, packed: false, steady: false, pieces: 1, leanDepth: false, smallGlow: false, flatGlass: false, sharpen: false };
/** Test2: as the owner's iPad ran it at 60 fps (the card of 23 Dec, 4846dd1). */
export const TUNE_TEST2: Readonly<Tuning> = { ...TUNE_BEFORE, merged: true, smallColour: true, lightClouds: true, edges: "fxaa", slant: 4, focusMap: true, packed: true, steady: true, pieces: 1.4, leanDepth: true, smallGlow: true, flatGlass: true };
/** Test3: a little more map: that card's "a third more pieces", which still ran at 60. (1.4 flew smoothly on 23 Dec.) */
export const TUNE_TEST3: Readonly<Tuning> = { ...TUNE_TEST2, pieces: 1.6 };
export const ALL_PARTS: Readonly<Parts> = { cloudShadows: true, glow: true, edges: true, haze: true, playne: true, map: true };

const TEST3 = typeof __TEST3__ !== "undefined" && __TEST3__;

/** The game's own choice; ?tune=slant:4,sharpen:1 changes it (test tools). */
export function defaultTuning(search = typeof location === "undefined" ? "" : location.search, test3 = TEST3): Tuning {
  const t: Tuning = { ...(test3 ? TUNE_TEST3 : TUNE_TEST2) };
  for (const part of (new URLSearchParams(search).get("tune") ?? "").split(",")) {
    const [k, v] = part.split(":");
    if (k === "edges") t.edges = v === "fxaa" ? "fxaa" : "smaa";
    else if (k === "pieces") t.pieces = Math.max(0.5, Math.min(4, Number(v) || 1));
    else if (k === "slant") t.slant = Math.max(1, Math.min(16, Number(v) || 1));
    else if (k === "merged" || k === "smallColour" || k === "lightClouds" || k === "focusMap" || k === "packed" || k === "steady" || k === "leanDepth" || k === "smallGlow" || k === "flatGlass" || k === "sharpen") t[k] = v !== "0";
  }
  return t;
}
