// Live cockpit screens (Test3): what the instruments are told each time, and the figures worked out from it.
// Not in the game, so left as painted: fuel, oil and hydraulic pressures, radio frequencies, the transponder's code.
import type { LatLon } from "../../sim/geo.ts";
import { clamp } from "./kit.ts";

export interface Port extends LatLon {
  code: string;
  name: string;
  /** Its runway (the airport picked): both ends, the end to land on first. */
  rw?: { id: string; a: LatLon; b: LatLon; ft: number; elev: number };
}
export interface ScreenData {
  id: string;
  /** Knots: through the air as the wing feels it, true, over the ground. */
  kt: number;
  tas: number;
  gs: number;
  mach: number;
  /** Feet: above the sea, above the ground. */
  alt: number;
  agl: number;
  /** Feet a minute. */
  vs: number;
  /** Degrees: the nose, the way over the ground, the attitude. */
  hdg: number;
  trk: number;
  pitch: number;
  bank: number;
  gamma: number;
  load: number;
  /** The most and least g since take-off (the stunt biplane's meter keeps a needle on each). */
  gMax?: number;
  gMin?: number;
  /** 0..1: the engines' power now. */
  power: number;
  burner: boolean;
  /** 1 = down and locked, 0 = up. */
  gear: number;
  flaps: number;
  ground: boolean;
  /** The Osprey's rotors, degrees up from straight ahead. */
  nac: number;
  wind: { from: number; kt: number } | null;
  /** Celsius: the air outside. */
  oat: number;
  /** The co-pilot (or the autopilot) is flying. */
  ap: boolean;
  selAlt: number;
  selKt: number;
  vmo: number;
  mmo: number;
  vmin: number;
  pos: LatLon;
  from: Port | null;
  to: Port | null;
  /** Nautical miles and degrees to it. */
  dist: number;
  brg: number;
  /** The way there (the pink line), from the playne on. */
  route: LatLon[] | null;
  ports: Port[];
  friends: (LatLon & { heading: number; alt: number })[];
  now: Date;
}

export const p2 = (v: number): string => String(v).padStart(2, "0");
/** The time right now where the player is, and in UTC. */
export const clock = (d: Date): string => `${p2(d.getHours())}:${p2(d.getMinutes())}`;
export const utc = (d: Date): string => `${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}`;
/** Minutes to go to the airport picked (null: none picked, or not moving). */
export const minutes = (d: ScreenData): number | null => (d.to && d.gs > 20 ? (d.dist / d.gs) * 60 : null);
/** Hours and minutes to go, as the boxes show it. */
export const ete = (d: ScreenData): string => {
  const m = minutes(d);
  return m === null || m > 5999 ? "-:--" : `${Math.floor(m / 60)}:${p2(Math.floor(m % 60))}`;
};
/** Minutes and seconds for short trips, hours and minutes for long ones. */
export const eteShort = (d: ScreenData): string => {
  const m = minutes(d);
  return m === null ? "--:--" : m >= 60 ? ete(d) : `${Math.floor(m)}:${p2(Math.floor((m % 1) * 60))}`;
};
/** When it lands. */
export const eta = (d: ScreenData): string => {
  const m = minutes(d);
  return m === null || m > 5999 ? "--:--" : clock(new Date(d.now.getTime() + m * 60000));
};
export const nm = (v: number): string => (v < 10 ? v.toFixed(1) : String(Math.round(v)));
export const comma = (v: number): string => Math.round(v).toLocaleString("en-US");
export const signed = (v: number, unit = ""): string => `${v < -0.5 ? "-" : v >= 0.5 ? "+" : ""}${Math.abs(Math.round(v))}${unit}`;
export const windText = (d: ScreenData): string => (d.wind && d.wind.kt >= 0.5 ? `${String(Math.round(d.wind.from / 10) * 10 || 360).padStart(3, "0")}/${p2(Math.round(d.wind.kt))}` : "CALM");
export const tat = (d: ScreenData): number => (d.oat + 273.15) * (1 + 0.2 * d.mach * d.mach) - 273.15;
export const flapText = (d: ScreenData): string => ["UP", "1", "2", "FULL"][clamp(Math.round(d.flaps), 0, 3)];
export const gearText = (d: ScreenData): string => (d.gear > 0.98 ? "DOWN" : d.gear < 0.02 ? "UP" : "- - -");
/** The height of the air in the cabin: rises slowly to 6,000 ft at the top of the climb. */
export const cabinAlt = (d: ScreenData): number => Math.round((d.alt < 8000 ? Math.min(d.alt, d.alt * 0.25 + 500) : 2500 + ((d.alt - 8000) / 43000) * 3500) / 100) * 100;

/** How each engine is doing, from its power (every engine its own small difference, as real ones have). */
export interface Engine { n1: number; n2: number; itt: number; ff: number; tq: number }
export function engine(d: ScreenData, k = 0, burn = 1600): Engine {
  const p = clamp(d.power, 0, 1.05), own = [0, -0.3, 0.2, -0.1][k % 4], thin = clamp(1 - d.alt / 75000, 0.3, 1);
  return {
    n1: 24 + 74 * p ** 0.62 + own,
    n2: 58 + 39 * p ** 0.55 + own,
    itt: 430 + 370 * p ** 0.9 + own * 14 + d.alt / 1500,
    ff: Math.round((burn * (0.09 + 0.91 * p ** 1.25) * thin * (1 + own / 100)) / 10) * 10,
    tq: 3 + 95 * p + own,
  };
}
/** Nose above the way it is going through the air. */
export const aoa = (d: ScreenData): number => (d.ground ? 0 : d.pitch - d.gamma * Math.cos((d.bank * Math.PI) / 180));
