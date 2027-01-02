// The engine layer: what the game asks of the 3D engine that draws the world. Two engines
// implement it: Cesium (the main game and the test copy) and three.js (Test2).
//
// Positions and matrices use Cesium's maths types (Cartesian3, Matrix4, Color): plain numbers
// in Earth-centred (ECEF) metres, which both engines share. Test2 imports only these maths
// classes from Cesium (tree-shaken, about 50 KB), not its renderer.
//
// Model matrices follow Cesium's convention: a model's own frame is X forward, Y left, Z up
// (Cesium turns a glTF's +Z nose, +Y up, +X left into that when it loads one). Node matrices are
// in the glTF node's own frame, as in the file. The three.js engine converts on its side, so
// the game's maths stays the same for both.

import type { Cartesian3, Color, Matrix4 } from "cesium";

/** One part (glTF node) of a loaded model. */
export interface EngineNode {
  /** The node's local transform (replaces the one in the file). */
  matrix: Matrix4;
  /** The node's transform as built (in the file). */
  readonly originalMatrix: Matrix4;
  show: boolean;
}

export interface EngineModel {
  show: boolean;
  /** Model frame (X forward, Y left, Z up) to the world. */
  modelMatrix: Matrix4;
  /** Tint (alpha fades the whole model), as given when loading. */
  color: Color | undefined;
  /** Run `cb` once the model's parts can be looked up (at once if they already can). */
  onReady(cb: () => void): void;
  /** A part by name, or undefined (only after onReady). */
  getNode(name: string): EngineNode | undefined;
  /** The picture its cockpit screens are on, ready to be painted on: a name that changes when it is a new one ("" = not ready). */
  pictureStamp?(): string;
  /** Put these pieces on that picture. */
  paint?(parts: PicturePart[]): void;
  destroy(): void;
}

/** A piece of a model's picture, and where its top left corner goes (points). */
export interface PicturePart {
  canvas: HTMLCanvasElement;
  x: number;
  y: number;
  /** Only these pieces of the canvas (a round dial: its corners stay as they are). Left out = all of it. */
  only?: { x: number; y: number; w: number; h: number }[];
}

export interface ModelOptions {
  /** Never drawn smaller than this many pixels (far-off playnes stay visible). */
  minimumPixelSize?: number;
  maximumScale?: number;
  color?: Color;
  /** Mix the colour into the model's own colours by this much (0-1) instead of multiplying. */
  colorMix?: number;
  /** The game's own models: ground readings ignore them. */
  ignoreForGround?: boolean;
}

export type TimeOfDay = "midday" | "sunset" | "night" | "now";

export interface EnginePoint {
  position: Cartesian3;
  color: Color;
  pixelSize: number;
  show: boolean;
}

export interface PointSet {
  show: boolean;
  add(o: { position: Cartesian3; pixelSize: number; color: Color; outlineColor?: Color; outlineWidth?: number }): EnginePoint;
  destroy(): void;
}

/** A glowing line (the sky guide to a runway). */
export interface GlowLine {
  /** New points; null or fewer than 2 hides it. */
  setPositions(p: Cartesian3[] | null): void;
  destroy(): void;
}

export interface EngineLabel {
  text: string;
  position: Cartesian3;
  show: boolean;
}

export interface LabelOptions {
  position: Cartesian3;
  text: string;
  font: string;
  fill: Color;
  outline: Color;
  outlineWidth: number;
  /** Pixels above the point (the label sits on top of it). */
  liftPx: number;
  /** Size at 200 m and at 40 km (1 = as given). */
  scaleNear: number;
  scaleFar: number;
  /** Hidden beyond this distance, metres. */
  maxDistance: number;
  /** Labels with a priority never overlap on screen: the higher one wins (three.js only). */
  priority?: number;
}

export interface LabelSet {
  add(o: LabelOptions): EngineLabel;
  remove(l: EngineLabel): void;
  destroy(): void;
}

export interface BillboardOptions {
  position: Cartesian3;
  /** Picture (a data URL; billboards with the same one share a texture). */
  image: string;
  /** Size in metres. */
  width: number;
  height: number;
  /** Anchored at its bottom edge (else its centre). */
  bottom: boolean;
  /** Drawn this many metres nearer the eye than it is (so the ground in front can't cut it). */
  towardEye?: number;
  /** Grey multiplier, 0-255 (default 255: the picture's own colours). */
  shade?: number;
  /** Invisible nearer than fade[0] metres, fully shown beyond fade[1]. */
  fade?: [number, number];
}

/** Pictures standing upright in the world (turning about the local up to face the camera):
 *  trees, houses and puffy clouds. */
export interface BillboardSet {
  show: boolean;
  add(o: BillboardOptions): void;
  removeAll(): void;
  destroy(): void;
}

/** A solid block: a footprint (lat/lon ring) raised from `base` to `top` (metres). */
export interface Extrusion {
  ring: { lat: number; lon: number }[];
  base: number;
  top: number;
  color: Color;
}

export interface ExtrusionSet {
  show: boolean;
  destroy(): void;
}

/** Flat coloured shapes lying on the ground (runway surfaces and paint). */
export interface FlatShapes {
  /** Built and drawing (they are made in the background). */
  readonly ready: boolean;
  destroy(): void;
}

/** The sea of cloud tops seen from cruise height. */
export interface CloudLayer {
  opacity: number;
  update(cameraPos: { lat: number; lon: number; height: number }, cloudTopHeight: number, scrollEast: number, scrollNorth: number): void;
  destroy(): void;
}

/** Smoke left hanging in the air behind a playne (three.js only: src/engine/three/smoke.ts). */
export interface SmokeTrail {
  /** One puff here, flown along `way` (a unit vector), this many metres from the one before, let out `ago` seconds ago. */
  add(at: Cartesian3, way: Cartesian3, long: number, color: string, ago?: number): void;
  /** `drift`: the wind, metres a second. */
  update(dt: number, drift: Cartesian3): void;
  clear(): void;
  destroy(): void;
}

export interface EngineCamera {
  /** Put the camera at `eye`, looking along `dir` with `up` (all world, ECEF). */
  setView(eye: Cartesian3, dir: Cartesian3, up: Cartesian3): void;
  /** Same, by heading/pitch/roll (radians) in the local east-north-up frame at `eye`. */
  setViewHpr(eye: Cartesian3, heading: number, pitch: number, roll: number): void;
  /** Field of view (radians) across the wider side of the screen. */
  fov: number;
  /** Near clipping distance, metres. */
  near: number;
  /** Camera position (world). */
  readonly position: Cartesian3;
  /** Where a world point lands on the canvas (CSS pixels), or undefined (behind the camera). */
  toScreen(p: Cartesian3): { x: number; y: number } | undefined;
}

export interface Engine {
  readonly kind: "cesium" | "three";
  readonly camera: EngineCamera;
  /** Test2: the sun's time ("midday" as the main game, "sunset", or "now" by the device clock). */
  timeOfDay?: TimeOfDay;
  /** Test2: how much the runway lights show, 0 (daylight) to 1 (night), from the sun's height. */
  nightLights?(): number;
  loadModel(url: string, o?: ModelOptions): Promise<EngineModel>;
  points(): PointSet;
  glowLine(color: Color, width: number): GlowLine;
  smoke?(): SmokeTrail;
  labels(): LabelSet;
  /** Flat polygons (each a ring of world points) with one colour each, drawn `pull` times nearer
   *  the camera than terrain at the same spot (1 = asphalt; paint a touch more). */
  flatShapes(parts: { positions: Cartesian3[]; color: Color }[], pull: number): FlatShapes;
  cloudLayer(): CloudLayer;
  billboards(): BillboardSet;
  /** Solid blocks (airport buildings), built in the background. */
  extrusions(items: Extrusion[]): ExtrusionSet;
  /** Called every frame before drawing; returns a function that stops it. */
  onPreUpdate(cb: () => void): () => void;
  /** Called every frame after drawing. */
  onPostRender(cb: () => void): () => void;
  /** The size of the picture being drawn, in device pixels. */
  drawingSize(): { width: number; height: number };
  /** Draw frames (false: stop drawing, e.g. while another world shows behind the menus). */
  rendering: boolean;
}
