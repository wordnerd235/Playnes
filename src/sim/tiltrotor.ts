// The Osprey (V-22): a helicopter with its rotors up, a playne with them forward, and everything between.
//
// Two flying models run side by side and are mixed by how far the rotors are tilted and how fast it goes:
// the helicopter's (heli.ts: lever = up and down, stick = faster / slower) and the playne's (physics.ts: lever =
// power, stick = climb and dive).
//
// The real numbers (V-22 guidebook and flight test reports):
//   - the nacelles turn up to 8 degrees a second; from hover to playne takes 16 seconds at best
//   - each angle has a slowest and a fastest speed (the "conversion corridor"), and the real playne's computers stop
//     the pilot tilting out of it. Here they do the same, and bring the rotors up by themselves when it gets slow.
//   - on the ground the rotors stay up: forward, the blades would hit the ground.
//
// `flaps` holds the lever's step (it takes the flap lever's place, so it is saved, sent to friends and worked by the same
// buttons): 0 = rotors forward, 1 = 45 degrees, 2 = 75 degrees, 3 = straight up. `nacelle` is where they really are.

import type { AircraftDef } from "../data/aircraft.ts";
import { clamp } from "./geo.ts";
import { heliVelocity, stepHeli, type HeliEnv, type HeliEvent, type HeliPerf } from "./heli.ts";
import { indicated, perfFor, step, type FlightState, type Perf } from "./physics.ts";

const KT = 0.514444;
const DEG = Math.PI / 180;

/** Rotor angle for each step of the lever (degrees up from straight ahead). */
export const NACELLE_STEPS = [0, 45, 75, 90] as const;
/** Lowest angle with the wheels on, or nearly on, the ground. */
export const GROUND_NACELLE = 75;
/** Degrees a second: tilting forward and coming back up. */
const RATE_DOWN = 6;
const RATE_UP = 8;

export const OSPREY_PERF: HeliPerf = { maxSpeed: 100 * KT, climb: 7.6, accel: 2.4, brake: 3.4, hoverYawRate: 32, maxBank: 30, ceiling: 7620, backSpeed: 25 * KT, sideSpeed: 35 * KT };

export interface TiltInput {
  /** Lever 0..1: lift with the rotors up (0.5 = hover), power with them forward. */
  lever: number;
  /** Stick forward (+1) and back (-1) as a helicopter. */
  fwd: number;
  /** Stick right (+1). */
  turn: number;
  /** Slide buttons. */
  slide?: number;
  /** Stick as a playne: +1 = full back (climb). Default: -fwd. */
  climb?: number;
}

export type TiltEvent = HeliEvent | { type: "nacelle-wait"; why: "slow" | "fast" };

const table = (rows: readonly (readonly [number, number])[], x: number): number => {
  if (x <= rows[0][0]) return rows[0][1];
  for (let i = 1; i < rows.length; i++) {
    const [x1, y1] = rows[i], [x0, y0] = rows[i - 1];
    if (x <= x1) return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
  }
  return rows[rows.length - 1][1];
};

/** The corridor: the lowest and highest angle allowed at an indicated airspeed (m/s). */
export function lowestNacelle(ias: number): number {
  return table([[0, 60], [38, 60], [83, 30], [105, 0]], ias / KT);
}
export function highestNacelle(ias: number): number {
  return table([[80, 90], [95, 82], [183, 28], [220, 0]], ias / KT);
}
/** Fastest it goes with the rotors at this angle, m/s. */
export function nacelleSpeed(deg: number): number {
  return table([[0, 280], [28, 183], [82, 95], [90, 80]], deg) * KT;
}

const smooth = (x: number, a: number, b: number) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

/** Where the rotors are (a flight saved or started without the number: where the lever says). */
export function nacelleOf(s: FlightState): number {
  return s.nacelle ?? NACELLE_STEPS[clamp(Math.round(s.flaps), 0, 3)];
}

/** The lever's words, step by step. */
export const ROTOR_WORDS = ["FWD", "45°", "75°", "UP"] as const;

/** How much it flies like a playne: 0 = all helicopter, 1 = all playne. */
export function wingShare(nacelle: number, ias: number): number {
  return (1 - smooth(nacelle, 8, 68)) * smooth(ias / KT, 45, 100);
}

const perfs = new Map<string, Perf>();
/** The playne half's numbers: a turboprop with the Osprey's speeds. */
export function wingPerf(ac: AircraftDef): Perf {
  let p = perfs.get(ac.id);
  if (!p) {
    const book = perfFor({ ...ac, kind: "turboprop" });
    // (Below its stalling speed the rotors hold it up: the corridor sees to that, so the wing's own stall is left out.)
    p = { ...book, vstall: book.vstall * 0.4, vstalls: book.vstalls.map((v) => v * 0.4) as [number, number, number, number], propSwing: 0, reversers: false, stickPusher: false };
    perfs.set(ac.id, p);
  }
  return p;
}

export function stepTilt(s: FlightState, inp: TiltInput, ac: AircraftDef, env: HeliEnv, dt: number): TiltEvent[] {
  const events: TiltEvent[] = [];
  const p = wingPerf(ac), ias = indicated(s.speed, s.alt);
  const agl = s.alt - env.groundHeight;

  // ---- the rotors tilt towards the lever's step, inside the corridor
  const now = nacelleOf(s), pitch0 = s.pitch, asked = NACELLE_STEPS[clamp(Math.round(s.flaps), 0, 3)];
  const low = Math.max(lowestNacelle(ias), s.onGround || (agl < 12 && ias < 110 * KT) ? GROUND_NACELLE : 0), high = Math.max(highestNacelle(ias), Math.min(low, 90));
  const goal = clamp(asked, Math.min(low, high), high);
  if (s.onGround && asked < GROUND_NACELLE - 1) s.flaps = 2;
  else if (Math.abs(now - goal) < 1 && Math.abs(asked - goal) > 20) events.push({ type: "nacelle-wait", why: asked > goal ? "fast" : "slow" });
  s.nacelle = now + clamp(goal - now, -RATE_DOWN * dt, RATE_UP * dt);
  const n = s.nacelle, share = s.onGround ? 0 : wingShare(n, ias);

  // ---- as a playne (a copy of the state, one step on)
  let wing: FlightState | null = null;
  if (share > 0) {
    wing = { ...s, flaps: 0, flapsNow: 0, noseOff: 0, aloft: 99, stalled: false };
    const stick = clamp(inp.climb ?? -inp.fwd, -1, 1);
    let targetVs = stick * (stick > 0 ? p.climbMax * 1.3 : 20);
    if (env.cushion && agl < 60) targetVs = Math.max(targetVs, -0.6 - agl * 0.12);
    // Asked for more rotor than the speed allows: power off until it is slow enough to tilt.
    const power = asked > n + 2 ? 0 : clamp(inp.lever, 0, 1);
    step(wing, { throttle: power, targetBank: clamp(inp.turn, -1, 1) * 60, targetVs, brake: 0, rotate: false, groundHeading: null }, p, { groundHeight: env.groundHeight - 5000 }, dt);
    // (Its huge propellers pull hardest when it is slow: that carries it from the rotors' lift onto the wing's.)
    wing.speed += 2.4 * power * (1 - smooth(ias / KT, 90, 210)) * dt;
  }

  // ---- as a helicopter: faster the further the rotors lean
  const top = nacelleSpeed(n), vel = heliVelocity(s);
  // (With the rotors leaning they pull it along by themselves, whatever the stick does.)
  const pull = !s.onGround && inp.fwd > -0.05 && n < 89 ? clamp((top * 0.92 - vel.fwd) * 0.15, 0, 3.4 * Math.sin((90 - n) * DEG) + 0.3) * (0.6 + 0.8 * inp.lever) : 0;
  vel.fwd += pull * dt;
  // (Leaning forward, more of the power goes into speed and less into climbing.)
  const collective = inp.lever > 0.5 ? 0.5 + (inp.lever - 0.5) * smooth(n, 15, 78) : inp.lever;
  for (const e of stepHeli(s, { collective, fwd: inp.fwd, turn: inp.turn, slide: inp.slide }, { ...OSPREY_PERF, maxSpeed: Math.max(top, vel.fwd) }, env, dt)) events.push(e);
  // Too fast for this angle: the rotors, broadside to the air, are a brake.
  if (!s.onGround) {
    const limit = Math.min(top, asked > n + 2 ? nacelleSpeed(Math.min(asked, n + 12)) : Infinity), over = vel.fwd - limit;
    if (over > 0) vel.fwd -= Math.min(over, clamp(over * 0.25, 0.4, 2.6) * dt);
    s.speed = Math.hypot(vel.fwd, vel.side);
  }
  if (!wing || s.onGround) return events;

  // ---- and the mix of the two
  const mix = (a: number, b: number) => a + (b - a) * share;
  const turnBy = ((wing.heading - s.heading + 540) % 360) - 180;
  s.lat = mix(s.lat, wing.lat);
  s.lon = mix(s.lon, wing.lon);
  s.alt = mix(s.alt, wing.alt);
  s.heading = (s.heading + turnBy * share + 360) % 360;
  // (Each moves the nose its own way: mix the movements, not the places, or the smallest share would win.)
  s.pitch = pitch0 + mix(s.pitch - pitch0, (wing.pitch - pitch0) * Math.min(1, dt * 6));
  s.bank = mix(s.bank, wing.bank);
  s.gamma = mix(s.gamma, wing.gamma);
  s.vs = mix(s.vs, wing.vs);
  s.throttle = mix(s.throttle, wing.throttle);
  s.load = wing.load;
  vel.fwd = mix(vel.fwd, wing.speed * Math.cos(wing.gamma * DEG));
  vel.side *= 1 - share;
  s.speed = mix(s.speed, wing.speed);
  if (s.alt <= env.groundHeight) {
    events.push({ type: "touchdown", sinkFpm: Math.max(0, -s.vs) * 196.85, speedKt: s.speed / KT });
    s.alt = env.groundHeight;
    s.vs = 0;
    s.bank = 0;
    s.onGround = true;
  }
  return events;
}
