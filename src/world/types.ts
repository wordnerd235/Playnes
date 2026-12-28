// The world the game flies in, whichever engine draws it (Cesium: world.ts; three.js, Test2:
// engine/three/world3.ts). Kept free of engine code so both can share it.

import type { Parts, Tuning } from "../engine/three/tuning.ts";
import type { Quality } from "../game/settings.ts";
import type { Engine } from "../engine/types.ts";
import type { LatLon } from "../sim/geo.ts";
import type { CartoonDataCore } from "./cartoonData.ts";

/** "cartoon" = offline cartoon world; "basic" = bare globe if the offline data is missing;
 *  "photo" = the cartoon world plus public-data photo patches (test). */
export type WorldKind = "google" | "ion" | "cartoon" | "basic" | "photo";

/** One speed-test setting: map detail (allowed blur in pixels), drawing resolution, edge smoothing. */
export interface BenchSettings {
  /** Map pieces allowed on screen, against the usual number (Test3's speed test; default 1). */
  pieces?: number;
  sse: number;
  res: number;
  fxaa: boolean;
  /** Force pre-loading the tiles beside the view on or off (default: the game's own rule). */
  siblings?: boolean;
  /** Tile memory budget for this test (default: the device's). */
  cacheMB?: number;
  /** Cesium's level-of-detail skipping (the old setting; default off). */
  skipLod?: boolean;
}

/** For the test tools: the same questions answered by either engine. */
export interface WorldDebug {
  /** The camera: where it is (degrees, metres above the ellipsoid) and where it looks (degrees). */
  camera(): { lat: number; lon: number; height: number; heading: number; pitch: number };
  /** What the streamed map is doing right now (Test2 and Test3; for tests). */
  mapNow?(): object;
  /** What takes scraps of ground out of the sky (Google's map; for tests). */
  scraps?(): object;
  /** Is this world drawing and on screen? */
  shown(): boolean;
  /** Has the visible map finished loading? */
  tilesLoaded(): boolean;
  /** Zoom of the terrain piece drawn at lat/lon (Test2 cartoon and photo maps), for test tools. */
  terrainZoom?(lat: number, lon: number): number;
}

/**
 * A ground reading with how sure it is (Test2's Google map): `h` ellipsoid metres, `err` how far
 * the map piece it came from may be off (metres), `final` true when no finer piece exists there.
 */
export interface GroundFix {
  h: number;
  err: number;
  final: boolean;
}

export interface World {
  kind: WorldKind;
  debug: WorldDebug;
  /** What draws it (models, camera, lines and labels the game adds). */
  engine: Engine;
  /**
   * Height of the terrain as drawn right now (lat/lon degrees), for worlds drawn on a terrain
   * globe; undefined while hidden. Null for Google's 3D world, which has no globe.
   */
  drawnGround: ((lat: number, lon: number) => number | undefined) | null;
  /** Best-effort ellipsoid ground height under a point, from data already loaded. */
  /** `precise`: don't reuse a reading from a few metres away (walking needs the exact spot). */
  groundHeight(p: LatLon, precise?: boolean): number | undefined;
  /**
   * Test2's Google map: the ground with how sure it is (see GroundFix). The game lands, starts
   * and crashes only on known readings (fine, or the finest the map has). Worlds without it
   * draw their own ground, and their readings are taken as known.
   */
  groundFix?(p: LatLon): GroundFix | undefined;
  /**
   * The ground exactly as drawn up close (Google's 3D world: its most detailed version; the quick
   * groundHeight can read a coarser one, a metre off). For walking. Doesn't hide anything while
   * it measures (the player's own models are in `exclude`).
   */
  groundHeightDetailed(p: LatLon): Promise<number | undefined>;
  /** Precise ellipsoid heights (loads data as needed). Missing values are undefined. */
  sampleHeights(points: LatLon[]): Promise<(number | undefined)[]>;
  setGroundVisible(v: boolean): void;
  /** True when the ground under the camera has finished loading. */
  groundReady(): boolean;
  /** Objects (plane, hoops) that ground sampling must ignore. */
  exclude: object[];
  /** Offline map data (also used by the minimap and big map in every world). */
  cartoon: CartoonDataCore | null;
  /** Keep clouds/trees around this point. */
  updateScenery(p: LatLon, alt: number, agl: number): void;
  /** Top (ellipsoid height) of a tree, house or airport building within `radius` m of p, or null. */
  obstacleTop(p: LatLon, radius: number): number | null;
  /** The playne jumped somewhere new (respawn, line-up): let go of map tiles from the old spot. */
  afterTeleport?(): void;
  /** How fast the playne is going (m/s): streaming maps ease detail at jet speed. */
  setMotion?(speed: number): void;
  /** The grown-up "Clouds" setting: puffy clouds and the cruise cloud layer on or off. */
  setClouds(on: boolean): void;
  /** Test2: map detail 1 (smoothest) to 5 (sharpest), 3 = normal. */
  setMapDetail?(level: number): void;
  /** Numbers for the optional performance readout (grown-up setting). */
  perfStats?(): string;
  /** The speed test (Google mode): fix detail, resolution and smoothing (null = back to normal,
   *  with the automatic detail governor). */
  benchmark?(o: BenchSettings | null): void;
  /** The speed test in Test2 and Test3: how frames are drawn, and parts to leave out (null = this
   *  copy's own choices, everything drawn). */
  tune?(t: Partial<Tuning> | null, parts: Partial<Parts> | null): void;
  /** Photo map (test): is this point on a public-data photo patch (real ground photos, no
   *  drawn runways)? Undefined in the other maps. */
  photoCovers?(lat: number, lon: number): boolean;
  /** Photo map (three.js): the exact ground on a runway, whatever piece of the map is drawn there now. */
  runwayGround?(p: LatLon): number;
  /** Photo map in Test3: where this airport's runway markings are on the photo, and the ground there;
   *  null where they weren't found (the photo shows alone). */
  photoRunway?(code: string): { ends: [number, number][]; bars: boolean[]; ground(lat: number, lon: number): number } | null;
  /** Photo map (test): the patches' boxes (they're playable beside the offline map's area). */
  photoAreas?: { south: number; north: number; west: number; east: number }[];
  /** Photo map (test): top of a tall building (15 m and up) within `r` m of p, or null. */
  photoTallTop?(p: LatLon, r: number): number | null;
  /** Trees on the photo map here? null: no; else their height in metres (0: not known). */
  photoTree?(lat: number, lon: number): number | null;
  /** Names of cities and towns floating over them (Google mode only; null elsewhere). */
  placeNames: { readonly visible: boolean; setVisible(on: boolean): void } | null;
  destroy(): void;
}

export interface WorldOptions {
  googleKey?: string;
  ionToken?: string;
  quality: Quality;
}

function isTouchDevice(): boolean {
  return navigator.maxTouchPoints > 1 || /iPad|iPhone/.test(navigator.userAgent);
}

export function qualityLevel(q: Quality): "high" | "medium" | "low" {
  if (q === "high") return "high";
  if (q === "low") return "low";
  return isTouchDevice() ? "medium" : "high";
}

/** Called with a short message whenever graphics recovery switches something off. */
export let onGraphicsRecovered: (msg: string) => void = () => {};
export function setGraphicsRecoveredHandler(fn: (msg: string) => void): void {
  onGraphicsRecovered = fn;
}
