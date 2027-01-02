// Parent-controlled settings, saved on this device.
import type { AirTemp } from "../sim/physics.ts";

export type WorldChoice = "auto" | "google" | "ion" | "basic" | "photo";
export type Quality = "auto" | "high" | "low";

export interface Settings {
  world: WorldChoice;
  googleKey: string;
  ionToken: string;
  quality: Quality;
  tilt: boolean;
  invertPitch: boolean;
  tiltFlipPitch: boolean;
  volume: number;
  assistLevel: number;
  /** Minutes before "time to land" reminder; 0 = off. */
  sessionMinutes: number;
  /** Free Flight: touching the ground off a runway is a crash (off = the co-pilot always saves you). */
  crashes: boolean;
  /** Free Flight: the lever picks a speed and the co-pilot works the engine (off = real throttle). */
  freeAutoSpeed: boolean;
  /** Charters already completed are flown solo (no tips or co-pilot help). */
  soloCharters: boolean;
  /** Free Flight: the co-pilot lines up, holds the glide path, flares and keeps the takeoff
   *  roll straight (off = you fly it all; autobrakes still stop you after touchdown). */
  freeLandingHelp: boolean;
  /** Free Flight: real controls. The stick sets roll and pitch rates and the playne stays
   *  where it is put when let go (off = Easy: let go and it levels out). */
  realControls: boolean;
  /** Free Flight: real stalls for playnes without fly-by-wire protection (off = the co-pilot
   *  always keeps the wing flying). */
  realStalls: boolean;
  /** Free Flight: wind (off, light or strong), from a new direction each flight. */
  wind: "off" | "light" | "strong";
  /** Free Flight: realistic details (rudder, propeller swing, ground effect, bounces, F-16
   *  aerobraking, Chinook taxiing). */
  realism: boolean;
  /** Weight in the controls: playnes take a moment to start and stop tilting and pulling up (not in lessons). */
  heavy: boolean;
  /** Chinook: the air cushion near the ground, more lift when moving, sinking into its own downwash. */
  rotorAir: boolean;
  /** Free Flight: wheels left up come down by themselves just before the ground (off = warned, then a crash). */
  autoGear: boolean;
  /** Free Flight: the air's temperature, picked where you pick the airport. */
  airTemp: AirTemp;
  /** Free Flight: the co-pilot's tips (spoken instructions and flashing hints on the controls). */
  freeTips: boolean;
  /** Puffy clouds and the cruise cloud layer. */
  clouds: boolean;
  /** Test2: the 3D clouds lighter (default), at full detail, or painted instead. */
  cloudStyle?: "light" | "full" | "painted";
  /** Menus show the light cartoon map instead of the flying map (Google, Cesium ion, photos):
   *  smoother on iPads. Unset means on. */
  homeCartoon?: boolean;
  /** The map behind the menus holds still (a fixed view of the airport) instead of slowly
   *  circling it. Unset means on (owner, 20 Dec 2026: the spinning map isn't great). */
  menuStill?: boolean;
  /** The stunt biplane's smoke (src/game/smoke.ts SMOKES). */
  smokeColor?: number;
  /** With a game controller: the on-screen touch controls are hidden (the "Clean view" button). */
  cleanView?: boolean;
  /** Small performance readout in the corner while flying (for troubleshooting slowdowns). */
  perfStats: boolean;
  /** Google mode: names of cities and towns over the map (the "Names" button). */
  placeNames: boolean;
  /** Free Flight: start outside, beside the playne, as your avatar (walk to the door, climb in). */
  walkStart: boolean;
  /** Free Flight in the Blackbird: start at 80,000 feet and Mach 3. */
  highStart: boolean;
  /** Test2: the sun's time (midday as the main game, sunset, or now by the device clock). */
  timeOfDay?: "midday" | "sunset" | "night" | "now";
  /** Game controller stick sensitivity, 1 (gentle) to 10 (sharp); unset = 5. Left = the yoke,
   *  right = looking round. */
  leftStick?: number;
  rightStick?: number;
  /** Test2 and Test3: how big the buttons and text are, 0.5 to 1; unset or 0 = automatic (pageSize.ts). */
  uiSize?: number;
  /** Test2: map detail 1 (smoothest) to 5 (sharpest); 3 is the default. */
  mapDetail?: number;
}

const KEY = "playnes.settings.v1";

export const DEFAULT_SETTINGS: Settings = {
  world: "auto",
  googleKey: "",
  ionToken: "",
  quality: "auto",
  tilt: false,
  invertPitch: false,
  tiltFlipPitch: false,
  volume: 0.9,
  assistLevel: 1,
  sessionMinutes: 0,
  crashes: false,
  freeAutoSpeed: false,
  soloCharters: true,
  freeLandingHelp: false,
  realControls: false,
  realStalls: false,
  wind: "off",
  realism: false,
  heavy: false,
  rotorAir: false,
  autoGear: false,
  airTemp: "normal",
  freeTips: false,
  clouds: true,
  perfStats: false,
  placeNames: false,
  walkStart: false,
  highStart: false,
};

/** The speed test always flies the same way, whatever was last picked, so that its results can be compared: this
 *  playne, a calm midday, sitting in it on the runway, no names or numbers over the picture. */
export const SPEED_TEST_PLANE = "f16";
export function speedTestSettings(): Settings {
  return { ...DEFAULT_SETTINGS, timeOfDay: "midday" };
}

/** What a save file may set, and to what (a number pair is a range). Never the map keys. */
const SAVED: { [K in Exclude<keyof Settings, "googleKey" | "ionToken">]-?: "yes/no" | [number, number] | string[] } = {
  world: ["auto", "google", "ion", "basic", "photo"],
  quality: ["auto", "high", "low"],
  tilt: "yes/no",
  invertPitch: "yes/no",
  tiltFlipPitch: "yes/no",
  volume: [0, 1],
  assistLevel: [1, 2],
  sessionMinutes: [0, 240],
  crashes: "yes/no",
  freeAutoSpeed: "yes/no",
  soloCharters: "yes/no",
  freeLandingHelp: "yes/no",
  realControls: "yes/no",
  realStalls: "yes/no",
  wind: ["off", "light", "strong"],
  realism: "yes/no",
  heavy: "yes/no",
  rotorAir: "yes/no",
  autoGear: "yes/no",
  airTemp: ["cold", "normal", "hot"],
  freeTips: "yes/no",
  clouds: "yes/no",
  cloudStyle: ["light", "full", "painted"],
  homeCartoon: "yes/no",
  menuStill: "yes/no",
  cleanView: "yes/no",
  smokeColor: [0, 7],
  perfStats: "yes/no",
  placeNames: "yes/no",
  walkStart: "yes/no",
  highStart: "yes/no",
  timeOfDay: ["midday", "sunset", "night", "now"],
  leftStick: [1, 10],
  rightStick: [1, 10],
  mapDetail: [1, 5],
  uiSize: [0, 1],
};
/** Set for how fast the device is: kept as they are when the save comes from another kind of device. */
const DEVICE_ONLY = ["quality", "mapDetail", "cloudStyle", "uiSize"];

/** The settings for a save file, or from one: known ones with sensible values only, no map keys. */
export function settingsForSave(raw: unknown, sameDevice = true): Partial<Settings> {
  const out: Record<string, unknown> = {};
  if (typeof raw !== "object" || !raw) return {};
  for (const [k, rule] of Object.entries(SAVED)) {
    const v = (raw as Record<string, unknown>)[k];
    if (!sameDevice && DEVICE_ONLY.includes(k)) continue;
    if (rule === "yes/no" ? typeof v === "boolean" : typeof rule[0] === "number" ? typeof v === "number" && v >= rule[0] && v <= (rule[1] as number) : (rule as string[]).includes(v as string)) out[k] = v;
  }
  return out as Partial<Settings>;
}

export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch {
    /* storage unavailable */
  }
  return { ...DEFAULT_SETTINGS };
}

export function saveSettings(s: Settings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* storage unavailable */
  }
}

/** Google key from the parent corner, or one baked in at build time (VITE_GOOGLE_MAPS_API_KEY). */
export function googleKey(s: Settings): string {
  return s.googleKey.trim() || (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined)?.trim() || "";
}

export function ionToken(s: Settings): string {
  return s.ionToken.trim() || (import.meta.env.VITE_CESIUM_ION_TOKEN as string | undefined)?.trim() || "";
}

/** Which world actually loads, given the settings and available keys. */
export function resolveWorld(s: Settings): "google" | "ion" | "basic" | "photo" {
  if (s.world === "photo") return "photo";
  if (s.world === "google") return googleKey(s) ? "google" : "basic";
  if (s.world === "ion") return ionToken(s) ? "ion" : "basic";
  if (s.world === "basic") return "basic";
  if (googleKey(s)) return "google";
  if (ionToken(s)) return "ion";
  return "basic";
}
