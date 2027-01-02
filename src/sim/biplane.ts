// The stunt biplane (a Pitts S-2B's figures): the one playne that flies any way up.
//
// The others fly with physics.ts, which never lets them past a steep climb or bank. This one is worked out from the
// forces on it: lift and drag from the angle the air meets the wings at, the propeller's pull, and its weight, whichever
// way up it is. Loops, rolls, hammerheads, tail slides, snap rolls and spins all come out of that.
//
// Real figures (docs/HANDOFF.md, "Stunt biplane", has where each is from):
//   - 260 hp, about 1,550 lb with one pilot, 125 sq ft of wing; stalls at 53 knots at its heaviest, never above 184 knots
//   - +6 g and -3 g; rolls 240 degrees a second; climbs 2,700 ft a minute
//   - a 10-turn spin took 32 seconds and 3,400 ft; hands off it stops by itself within a turn and a half
//   - sits with its nose 11.5 degrees up on the tail wheel
//
// FlightState's heading, pitch and bank are the MODEL's, and the model is built sitting on its tail wheel (so parked it is
// level, like every other playne's). Flying level it therefore has a pitch of about -11: noseOf() gives the real one.

import { anglesOf, axesOf, cross, dot, mix, turn, unit, type Axes, type V3 } from "./axes.ts";
import { DEG, KT, approach, clamp, metersPerDegree, wrap360 } from "./geo.ts";

import { G, densityRatio, type FlightEvent, type FlightState } from "./physics.ts";

/** Nose-up angle on the ground, standing on the tail wheel (degrees). */
export const SIT = 11.5;
const MASS = 703; // kg: empty 1,175 lb, a pilot, and fuel for aerobatics
const AREA = 11.7;
const POWER = 194000; // W (260 hp)
const STATIC_PULL = 4100; // N, standing still
const CL_MAX = 1.42; // (53 knots at 1,700 lb)
const A_STALL = 16; // degrees
const CD0 = 0.034;
const K_LIFT = 0.082;
const SIDE = 0.62; // side force a radian of sideslip: body, fin and struts
export const BIPLANE_G = { up: 6, down: 3 };
/** Indicated speeds, knots. */
export const BIPLANE_VNE = 184;
const V_STALL = 50; // one pilot aboard
const V_LIFTOFF = 58;
const TURN_TIME = 3.2; // seconds a turn in a spin

/** Pitch the axes up by `deg` (the model's to the real nose: SIT). */
function pitched(a: Axes, deg: number): Axes {
  const c = Math.cos(deg * DEG), s = Math.sin(deg * DEG);
  return { f: mix(a.f, c, a.u, s), r: a.r, u: mix(a.u, c, a.f, -s) };
}
/** The real nose's axes of a biplane in this state. */
export function noseAxes(s: Pick<FlightState, "heading" | "pitch" | "bank">): Axes {
  return pitched(axesOf(s.heading, s.pitch, s.bank), SIT);
}
/** ...and its heading, pitch and bank, as its pilot would say them. */
export function noseOf(s: Pick<FlightState, "heading" | "pitch" | "bank">): { heading: number; pitch: number; bank: number } {
  return anglesOf(noseAxes(s));
}

/** What the biplane carries in its state besides the angles. */
export interface AirState {
  /** Through the air, m/s [east, north, up]. */
  v: V3;
  /** Rolling (right), pitching (up) and yawing (right) now, degrees a second. */
  p: number;
  q: number;
  y: number;
  /** One wing stalled more than the other, turning it by itself: -1 (left) .. 1 (right). A snap roll, or a spin. */
  auto: number;
  /** ...with the wings stalled the normal way (1) or upside down (-1). */
  way: 1 | -1;
  /** Turns of it so far. */
  turns: number;
  /** Angle the air meets the wings at, and from the side (degrees). */
  alpha: number;
  beta: number;
  /** Felt g, straight up out of the seat, and the most and least since take-off (the meter's own two needles). */
  g: number;
  gMax: number;
  gMin: number;
  /** Easy controls are pulling it out of a dive at the ground. */
  saving?: boolean;
  /** What the state's angles and speed were when this was written (changed from outside, it starts afresh). */
  key: string;
}
const keyOf = (s: FlightState) => `${s.heading.toFixed(4)},${s.pitch.toFixed(4)},${s.bank.toFixed(4)},${s.speed.toFixed(3)}`;

/** The state's air part, made from its angles when it has none (a start in the air, a saved flight, a friend's playne). */
export function airOf(s: FlightState): AirState {
  const old = s.air;
  if (old && old.key === keyOf(s)) return old;
  const a = noseAxes(s), q = 0.5 * 1.225 * densityRatio(s.alt) * Math.max(s.speed, 1) ** 2, al = s.onGround ? 0 : clamp(((MASS * G) / (q * AREA) / CL_MAX) * A_STALL, 0, A_STALL - 2);
  const d = pitched(a, -al).f;
  return { v: [d[0] * s.speed, d[1] * s.speed, d[2] * s.speed], p: 0, q: 0, y: 0, auto: 0, way: 1, turns: 0, alpha: al, beta: 0, g: 1, gMax: old?.gMax ?? 1, gMin: old?.gMin ?? 1, key: "" };
}

export interface StuntInput {
  /** Stick: right (+1), back (+1). */
  roll: number;
  pitch: number;
  /** Pedals: right (+1). */
  rudder: number;
  throttle: number;
  brake: number;
  /**
   * Somebody else flies it (the big map's autopilot, the turn back at the map's edge, the help down to a runway): this bank
   * (degrees) and climb (m/s) instead of the stick.
   */
  hold?: { bank: number; vs: number } | null;
}
export interface StuntEnv {
  groundHeight: number;
  grass?: boolean;
  /**
   * The stick let go: false = it settles level by itself (right way up, or upside down if that is nearer), true = it stays
   * the way it was put ("real controls").
   */
  stays?: boolean;
  /** "Realistic details": the full 240 degrees a second, the propeller's pull to the left. */
  realism?: boolean;
  /** "Real stalls": the stick all the way back can stall the wings at any speed (else only together with a pedal). */
  realStall?: boolean;
  /** Save it from the ground (crashes off). */
  guard?: boolean;
  /** Ground roll: keep to this heading. */
  groundHeading?: number | null;
}
export type StuntEvent = FlightEvent | { type: "spin" } | { type: "spin-over"; turns: number };

/** Lift of both wings together against the angle of the air (degrees), stalled or not, either way up. */
export function liftCoef(alpha: number): number {
  const a = Math.abs(alpha), sg = Math.sign(alpha), up = alpha >= 0 ? 1 : 0.9;
  if (a <= A_STALL) return sg * up * CL_MAX * (a / A_STALL);
  const flat = 1.05 * Math.sin(2 * Math.min(a, 180) * DEG);
  const k = clamp((a - A_STALL) / 9, 0, 1);
  return sg * (up * CL_MAX * (1 - k) + Math.max(flat, a > 90 ? flat : 0.2) * k);
}
export function dragCoef(alpha: number, beta: number): number {
  const a = Math.min(Math.abs(alpha), 180), cl = a <= A_STALL ? liftCoef(alpha) : CL_MAX;
  const k = clamp((a - A_STALL) / 9, 0, 1);
  return (CD0 + K_LIFT * cl * cl) * (1 - k) + (0.12 + 1.75 * Math.sin(a * DEG) ** 2) * k + 0.75 * Math.sin(beta * DEG) ** 2;
}
/** The propeller's pull (N). */
export function pull(throttle: number, speed: number, alt: number): number {
  const v = Math.max(0, speed), most = 1 / Math.hypot(1 / STATIC_PULL, v / (POWER * 0.85));
  // (Closed, the air turns the propeller: a brake, as in "glides like a brick".)
  const idle = -0.024 * 0.5 * 1.225 * v * v * AREA;
  const t = clamp(throttle, 0, 1);
  return densityRatio(alt) * (most * t + idle * (1 - clamp(t / 0.25, 0, 1)));
}

/** Most g the wings can give at this indicated speed (m/s). */
const wingG = (ias: number) => (ias / (V_STALL * KT)) ** 2;

export function stepBiplane(s: FlightState, inp: StuntInput, env: StuntEnv, dt: number): StuntEvent[] {
  const events: StuntEvent[] = [];
  s.throttle = approach(s.throttle, clamp(inp.throttle, 0, 1), dt * 1.6);
  s.flaps = 0;
  s.flapsNow = 0;
  const air = airOf(s);
  if (s.onGround) onGround(s, air, inp, env, dt, events);
  else {
    // (Half steps: fast rolls and the top of a hammerhead stay exact.)
    flying(s, air, inp, env, dt / 2, events);
    flying(s, air, inp, env, dt / 2, events);
    if (s.alt <= env.groundHeight) touchDown(s, air, env, events);
  }
  s.load = air.g;
  s.air = air;
  air.key = keyOf(s);
  return events;
}

function setAngles(s: FlightState, a: Axes): void {
  const e = anglesOf(pitched(a, -SIT));
  s.heading = e.heading;
  s.pitch = e.pitch;
  s.bank = e.bank;
}

// ---------------------------------------------------------------- on its wheels

function onGround(s: FlightState, air: AirState, inp: StuntInput, env: StuntEnv, dt: number, events: StuntEvent[]): void {
  const sig = densityRatio(s.alt), ias = s.speed * Math.sqrt(sig), kt = ias / KT;
  const q = 0.5 * 1.225 * sig * s.speed * s.speed * AREA;
  const roll = s.speed > 0.1 ? (env.grass ? 0.05 : 0.015) * G + clamp(inp.brake, 0, 1) * 0.2 * G : 0;
  const a = (pull(s.throttle, s.speed, s.alt) - q * (CD0 + 0.02 + 0.07 * clamp(s.pitch / SIT + 1, 0, 1))) / MASS - roll;
  s.speed = Math.max(0, s.speed + a * dt);
  // The tail comes up by itself at about 30 knots with the power on, and goes down again as it slows; back stick holds it
  // down, forward stick lifts it sooner. (Level is -11.5: see SIT.)
  const lifts = clamp((kt - 26 - inp.pitch * 14) / 12, 0, 1) * clamp(0.35 + s.throttle * 1.2, 0, 1);
  // (Lifting off it is held a few degrees nose up, a good angle for the wings to take the weight.)
  const wantNose = SIT - lifts * (SIT - 2) + (kt > V_LIFTOFF - 6 && inp.pitch > 0.1 ? inp.pitch * 6 : 0);
  s.pitch = approach(s.pitch, clamp(wantNose, 1, SIT) - SIT, (s.throttle > 0.3 ? 12 : 9) * dt);
  s.bank = approach(s.bank, 0, 20 * dt);
  s.gamma = 0;
  s.vs = 0;
  s.alt = env.groundHeight;
  if (env.groundHeading !== null && env.groundHeading !== undefined && Math.abs(inp.rudder) < 0.1) {
    const d = ((env.groundHeading - s.heading + 540) % 360) - 180;
    s.heading = wrap360(s.heading + clamp(d, -10 * dt, 10 * dt));
  } else {
    const quick = clamp(s.speed / 8, 0, 1), rate = (clamp(inp.roll, -1, 1) * 16 * (kt > 35 ? 0.55 : 1) + clamp(inp.rudder, -1, 1) * 14) * quick;
    // (The propeller's swing to the left as the power comes up, until the rudder has air to work with.)
    const swing = env.realism ? 2.2 * s.throttle * clamp(s.speed / 8, 0, 1) * clamp(1 - kt / 60, 0, 1) : 0;
    s.heading = wrap360(s.heading + (rate - swing) * dt);
  }
  move(s, s.speed * Math.sin(s.heading * DEG), s.speed * Math.cos(s.heading * DEG), 0, dt);
  const h = s.heading * DEG;
  air.v = [Math.sin(h) * s.speed, Math.cos(h) * s.speed, 0];
  air.p = air.q = air.y = air.auto = air.turns = air.alpha = air.beta = 0;
  air.g = 1;
  const power = s.throttle > 0.45 && inp.brake < 0.1;
  if (kt >= V_LIFTOFF && power && (inp.pitch > 0.1 || kt > V_LIFTOFF * 1.18) && inp.pitch > -0.3) {
    s.onGround = false;
    s.aloft = 0;
    s.climbsOut = inp.pitch <= 0.1;
    air.v[2] = 0.3;
    air.gMax = air.gMin = 1;
    events.push({ type: "liftoff" });
  }
}

function touchDown(s: FlightState, air: AirState, env: StuntEnv, events: StuntEvent[]): void {
  const sink = Math.max(0, -air.v[2]), fpm = sink * 196.85;
  // Just off the ground and climbing: a bump in the runway isn't a landing.
  s.alt = env.groundHeight;
  if ((s.aloft ?? 99) < 2 && sink < 0.5) {
    s.alt += 0.02;
    air.v[2] = Math.max(air.v[2], 0.2);
    return;
  }
  const n = noseOf(s);
  // Any way but on its wheels (a wing, the nose, its back) is no landing at all.
  if (Math.abs(n.bank) > 30 || n.pitch < -14 || n.pitch > 35) {
    events.push({ type: "touchdown", sinkFpm: Math.max(fpm, 3000) });
    s.onGround = true;
    s.vs = s.gamma = 0;
    return;
  }
  if (env.realism && fpm > 350 && fpm < 1500) {
    // Its sprung legs throw it back up: the famous bounce.
    air.v[2] = Math.min(2.2, sink * 0.35);
    s.alt += 0.05;
    events.push({ type: "bounce", sinkFpm: fpm });
    return;
  }
  s.onGround = true;
  s.speed = Math.hypot(air.v[0], air.v[1]);
  s.vs = s.gamma = 0;
  s.heading = n.heading;
  s.pitch = clamp(n.pitch, 0, SIT) - SIT;
  s.bank = clamp(s.bank, -6, 6);
  events.push({ type: "touchdown", sinkFpm: fpm });
}

// ---------------------------------------------------------------- in the air

/** Easy controls start no spin or snap roll with less than this below (metres). */
const SPIN_ROOM = 200;
/** A gentle middle, all of it at the end: small corrections stay small on a stick this quick. */
const feel = (x: number) => 0.4 * x + 0.6 * x * x * x;

function flying(s: FlightState, air: AirState, inp: StuntInput, env: StuntEnv, dt: number, events: StuntEvent[]): void {
  let ax = noseAxes(s);
  const sig = densityRatio(s.alt), rho = 1.225 * sig;
  const V = Math.hypot(...air.v), ias = V * Math.sqrt(sig), kt = ias / KT;
  const vh: V3 = V > 0.5 ? unit(air.v) : ax.f;
  const alpha = Math.atan2(-dot(vh, ax.u), dot(vh, ax.f)) / DEG, beta = Math.asin(clamp(dot(vh, ax.r), -1, 1)) / DEG;
  const gamma = Math.asin(clamp(vh[2], -1, 1)) / DEG, e = anglesOf(ax), up = Math.cos(e.bank * DEG);
  const wash = pull(s.throttle, 0, s.alt) / STATIC_PULL; // the propeller's wind over the tail, 0..1
  // How well the controls bite: all of it from about 62 knots, little when it hangs on the propeller.
  const bite = clamp((kt / 62) ** 2, 0, 1), tailBite = clamp((kt / 62) ** 2 + 0.12 * wash, 0, 1);

  let roll = clamp(inp.roll, -1, 1), stick = clamp(inp.pitch, -1, 1), rud = clamp(inp.rudder, -1, 1);
  const handsOff = Math.abs(stick) < 0.06, rollFree = Math.abs(roll) < 0.06;
  let wantP: number, wantN: number;
  const level = (gammaTo: number, rate: number) => {
    // g to bend the path towards this climb angle, whichever way up it is.
    const gd = clamp((gammaTo - gamma) * 1.6, -rate, rate), c = Math.abs(up) < 0.35 ? 0.35 * (up < 0 ? -1 : 1) : up;
    return ((Math.max(V, 15) * gd * DEG) / G + Math.cos(gamma * DEG)) / c;
  };
  const save = !!env.guard && !inp.hold && needsSaving(s, air, env.groundHeight, e, gamma, V);
  air.saving = save;
  if (inp.hold || save) {
    const bank = save ? 0 : clamp(inp.hold!.bank, -60, 60), climb = save ? 8 : (Math.asin(clamp(inp.hold!.vs / Math.max(V, 20), -0.35, 0.25)) / DEG);
    wantP = clamp((bank - e.bank) * 3, save ? -220 : -90, save ? 220 : 90);
    wantN = Math.abs(e.bank) > 75 ? (save ? 0.3 : up) : clamp(level(climb, save ? 60 : 10), -1, save ? 5.5 : 2.2);
    rud = 0;
    roll = stick = 0;
  } else {
    const most = env.realism ? 240 : 200, steady = !env.stays && gamma < 50;
    // Stick sideways: up to two thirds of the way a bank to turn with (when right way up); further, it rolls.
    if (!env.stays && Math.abs(roll) < 0.66 && Math.abs(e.bank) < 80 && Math.abs(gamma) < 50 && !rollFree) wantP = clamp(((roll / 0.66) * 62 - e.bank) * 4, -120, 120);
    else if (rollFree) {
      const inverted = Math.abs(e.bank) > 105 && gamma > -50;
      // Let go: wings level, the nearest way up. (Steep up or down, or pulling: as it is.)
      wantP = steady && (handsOff || Math.abs(e.bank) < 20) ? clamp(((inverted ? Math.sign(e.bank) * 180 : 0) - e.bank) * 2.5, -90, 90) : 0;
    } else wantP = feel(roll) * most;
    // (Pulling while upside down starts from no lift at all, not from holding itself up there: a loop goes on round.)
    const held = trim(), n0 = stick > 0 && held < 0 ? held * (1 - clamp(stick / 0.15, 0, 1)) : held;
    wantN = stick >= 0 ? n0 + (BIPLANE_G.up - 0.2 - n0) * feelPull(stick) : n0 + (BIPLANE_G.down - 0.2 + n0) * -feelPull(-stick);
    // Held back to climb, it goes up no steeper than it can keep up (first thing anyone tries: full power, stick back, wait).
    // A loop is a hard pull with some speed: 95 knots or more, 110 close to the ground. (Real controls: the pilot's own job.)
    const agl = s.alt - env.groundHeight;
    if (!env.stays && stick > 0 && !air.auto && up > 0.5 && gamma < 60) {
      const most = clamp((kt - 64) * 0.75, 0, 18) + Math.max(0, kt - 88) * 0.4, easy = stick < 0.5;
      if (easy || (kt < (agl < 300 ? 110 : 95) && gamma < most + 12)) wantN = Math.min(wantN, Math.max(level(most, 12), easy ? 0.2 : 0.4));
    }
    // Coming in to land (power off, close to the ground): the stick sets how fast it sinks, a smooth flare; all the way back
    // it floats along just above the runway until the wings give up: a three-point landing.
    if (!air.auto && agl < 22 && s.throttle < 0.35 && up > 0.8 && Math.abs(gamma) < 16 && stick > 0.06) {
      const sink = Math.max(1.2, V * Math.sin(glide() * -DEG)), near = clamp(1 - (agl - 3) / 19, 0, 1), back = clamp(stick / 0.35, 0, 1);
      const vs = -sink * (1 - back) - (0.3 + agl * 0.12) * back + Math.max(0, stick - 0.75) * 2.4;
      wantN += (clamp(level(Math.asin(clamp(vs / Math.max(V, 15), -0.3, 0.3)) / DEG, 14), 0.3, 2.6) - wantN) * near;
    }
    // ...and with easy controls it rounds out a good part of the way by itself when nobody does.
    else if (!air.auto && !env.stays && agl < 9 && s.throttle < 0.35 && up > 0.8 && Math.abs(gamma) < 16 && handsOff) {
      const vs = -(1.5 + agl * 0.3);
      if (air.v[2] < vs) wantN = Math.max(wantN, clamp(level(Math.asin(clamp(vs / Math.max(V, 15), -0.3, 0)) / DEG, 20), 0.3, 2.6));
    }
    if (s.climbsOut) {
      if (!handsOff || s.throttle < 0.5 || s.alt > env.groundHeight + 150) s.climbsOut = false;
      else wantN = clamp(level(6, 6), 0.5, 1.6);
    }
  }
  /** How far the path leans from straight up, towards the top of the wings (radians). */
  function alongUp(): number {
    return dot([0, 0, 1], mix(ax.u, 1, vh, -dot(ax.u, vh)));
  }
  /** Power off and the stick let go: nose down just enough to keep its speed, like any trimmed playne. */
  function glide(): number {
    return -clamp((0.35 - s.throttle) / 0.25, 0, 1) * clamp(9 - (kt - 82) * 0.45, 0, 14);
  }
  function trim(): number {
    // Hands off the elevator: how much lift to ask for.
    const turning = Math.abs(up) > 0.5 ? 1 / up : up * 4; // (holds its height in a bank up to 60 degrees, less and less after)
    if (env.stays) return Math.abs(gamma) > 60 ? up * Math.cos(gamma * DEG) : Math.cos(gamma * DEG) * clamp(turning, -2, 2);
    // Nearly straight up: it holds that line exactly, for a hammerhead. Steep but less: straight on as it is.
    if (gamma >= 50) return up * Math.cos(gamma * DEG) + (gamma > 74 && V > 12 ? clamp(((alongUp() * V * 1.2) / G), -1.5, 1.5) : 0);
    // A steep dive: out of it, once there is the speed to.
    if (gamma < -50) return Math.abs(e.bank) < 40 ? clamp(level(0, 22), 0, clamp(wingG(ias) * 0.7, 0.5, 4)) : up * Math.cos(gamma * DEG);
    // Rolling round with the stick hard over: lift away from the ground, so the nose stays on its point.
    if (!rollFree && Math.abs(roll) >= 0.66) return clamp(level(0, 8), -1.55, 1.55);
    return clamp(level(up > 0.3 ? glide() : 0, 14), -2.5, 3);
  }

  // ---- one wing stalled: a snap roll, slowing down into a spin
  const full = Math.abs(stick) > 0.8, kick = Math.abs(rud) > 0.55;
  if (!air.auto && full && kick && kt < 150 && V > 4 && Math.abs(alpha) < 60 && !inp.hold && !save && !(env.guard && s.alt - env.groundHeight < SPIN_ROOM)) {
    air.way = stick > 0 ? 1 : -1;
    air.turns = 0;
    air.auto = 0.01 * Math.sign(rud);
  }
  if (air.auto) {
    const dir = Math.sign(air.auto), feeds = full && Math.sign(stick) === air.way;
    const held = (kick && Math.sign(rud) === dir) || (feeds && Math.sign(rud) !== -dir);
    // Real: opposite pedal stops a spin in well under a turn, letting go of everything in a turn and a half.
    const fast = clamp((kt - 60) / 40, 0, 1), against = save || (kick && Math.sign(rud) === -dir), out = against ? (feeds ? 1.4 : 0.6) : 2.9;
    air.auto = held && !save ? approach(air.auto, dir, dt * 3.2) : approach(air.auto, 0, dt / (out * (1 - fast) + 0.22 * fast));
    if (Math.abs(air.auto) < 0.02 && !held) {
      if (air.turns >= 0.75 && fast < 0.5) events.push({ type: "spin-over", turns: air.turns });
      air.auto = 0;
      air.turns = 0;
    }
  }

  // ---- which angle to the air that needs, and how fast to turn there
  const q = 0.5 * rho * V * V * AREA, W = MASS * G;
  let wantA = q > 1 ? (((wantN * W) / q) * A_STALL) / CL_MAX : 0;
  if (wantN < 0) wantA /= 0.9;
  // (Just after takeoff even the real controls stop short of the break: held right back from the start, it hung, dropped a wing and crashed.)
  const edge = env.realStall && full && stick > 0 && (kick || s.alt - env.groundHeight > 120) ? A_STALL + 6 : A_STALL - 1;
  const lim = inp.hold ? A_STALL - 3 : edge;
  const low = wantA > lim || wantA < -lim;
  wantA = clamp(wantA, -lim, lim);
  let wantB = -rud * 17;
  const au = Math.abs(air.auto), slow = 1 - clamp((kt - 62) / 30, 0, 1);
  if (au) {
    wantA = wantA * (1 - au) + air.way * au * (26 + 15 * slow + 4 * s.throttle * slow);
    wantB *= 1 - au;
  }
  // How fast the path itself bends (the nose has to keep up with it, or the angles would change).
  const CL = liftCoef(alpha), L = q * CL, D = q * dragCoef(alpha, beta), Y = -q * SIDE * beta * DEG, T = pull(s.throttle, dot(air.v, ax.f), s.alt);
  const lift = Math.abs(dot(ax.u, vh)) < 0.999 ? unit(mix(ax.u, 1, vh, -dot(ax.u, vh))) : ax.u, side = Math.abs(dot(ax.r, vh)) < 0.999 ? unit(mix(ax.r, 1, vh, -dot(ax.r, vh))) : ax.r;
  const acc: V3 = [0, 1, 2].map((i) => (ax.f[i] * T + lift[i] * L + side[i] * Y - vh[i] * D) / MASS - (i === 2 ? G : 0)) as V3;
  const Vp = Math.max(V, 14), bendUp = dot(acc, lift) / Vp / DEG, bendRight = dot(acc, side) / Vp / DEG;

  const wantQ = clamp(bendUp + (wantA - wrapA(alpha)) * 6, -150, 150) * tailBite + (1 - tailBite) * clamp(-wrapA(alpha) * 1.4 * (V / 14) ** 2, -70, 70);
  const wantY = clamp(bendRight + (beta - wantB) * 4, -90, 90) * tailBite + (1 - tailBite) * (rud * (55 + 75 * wash) + clamp(beta * 1.2 * (V / 14) ** 2, -50, 50));
  let P = wantP * Math.sqrt(bite) * (1 - au * 0.85);
  // The pedals lean it a little the same way; hanging on its propeller it twists to the left.
  P += -beta * 0.2 * bite;
  if (env.realism && env.stays) P -= 5 * s.throttle * (1 - bite);
  // Stalled without a pedal: it breaks, and the lower wing drops a little way; held there it mushes down, shaking. (Only a
  // pedal as well makes it spin.)
  if (!au && Math.abs(alpha) > A_STALL + 1 && Math.abs(alpha) < 90 && V > 8) {
    P += (e.bank >= 0 ? 1 : -1) * 45 * clamp(1 - Math.abs(e.bank) / 25, -0.6, 1) * up;
    if (!s.stalled) events.push({ type: "stall" });
    s.stalled = true;
  } else if (s.stalled && Math.abs(alpha) < A_STALL - 2) {
    s.stalled = false;
    events.push({ type: "stall-recovered" });
  }
  if (low && !au && !s.stalled && wantN > 0 && kt < V_STALL * 1.15 && handsOff) events.push({ type: "stall-warning" });
  air.p += (P - air.p) * Math.min(1, dt / 0.07);
  air.q += (wantQ - air.q) * Math.min(1, dt / (0.06 + 0.3 * (1 - tailBite)));
  air.y += (wantY - air.y) * Math.min(1, dt / (0.08 + 0.2 * (1 - tailBite)));

  // ---- turn
  let w: V3 = mix(mix(ax.f, air.p * DEG, ax.r, air.q * DEG), 1, ax.u, -air.y * DEG);
  if (au) {
    // Round the way it is going: 112 degrees a second falling in a spin, about 320 in a snap roll.
    const rate = (360 / TURN_TIME) * (1 + 0.15 * s.throttle * slow) + 215 * clamp((kt - 62) / 48, 0, 1), dir = Math.sign(air.auto) * air.way;
    w = mix(w, 1, vh, dir * au * rate * DEG);
    const before = air.turns;
    air.turns += (au * rate * dt) / 360;
    if (before < 1 && air.turns >= 1 && slow > 0.5) events.push({ type: "spin" });
  }
  // (East, north, up is a right-handed set; pitching up turns the nose towards `u`, about the right wing: r x f = u.)
  const rate = Math.hypot(...w);
  if (rate > 1e-6) {
    const k = unit(w), a = rate * dt;
    const f = unit(turn(ax.f, k, a)), r0 = turn(ax.r, k, a), r = unit(mix(r0, 1, f, -dot(r0, f)));
    ax = { f, r, u: cross(r, f) };
  }

  // ---- and move
  // (Past its never-exceed speed the air is a wall, and the co-pilot eases the power: it can't be dived to pieces.)
  const over = clamp((kt - BIPLANE_VNE) / 12, 0, 1);
  for (let i = 0; i < 3; i++) air.v[i] += (acc[i] - vh[i] * over * 9) * dt;
  move(s, air.v[0], air.v[1], air.v[2], dt);
  const v2 = Math.hypot(...air.v);
  s.speed = v2;
  s.vs = air.v[2];
  s.gamma = v2 > 1 ? Math.asin(clamp(air.v[2] / v2, -1, 1)) / DEG : 0;
  s.aloft = (s.aloft ?? 99) + dt;
  air.alpha = alpha;
  air.beta = beta;
  const g = (acc[0] * ax.u[0] + acc[1] * ax.u[1] + (acc[2] + G) * ax.u[2]) / G;
  air.g += (g - air.g) * Math.min(1, dt * 12);
  air.gMax = Math.max(air.gMax, air.g);
  air.gMin = Math.min(air.gMin, air.g);
  setAngles(s, ax);
}

/** Elevator feel: half the stick is about a third of the pull. */
const feelPull = (x: number) => 0.55 * x + 0.45 * x * x;
/** Sliding backwards the air comes from behind: which way the nose swings round is as good as chance. */
const wrapA = (a: number) => (a > 179 ? 179 : a < -179 ? -179 : a);

/** With crashes off: is it time to roll upright and pull out? (Height lost pulling out of this dive, and a bit.) */
function needsSaving(s: FlightState, air: AirState, ground: number, e: { bank: number }, gamma: number, V: number): boolean {
  if ((s.aloft ?? 99) < 4) return false;
  const agl = s.alt - ground, down = Math.max(0, -air.v[2]);
  // (Right way up and coming down no faster than on any approach: landing.)
  if (!air.saving && !air.auto && Math.abs(e.bank) < 25 && down < 8 && gamma > -14) return false;
  const g = clamp(wingG(V * Math.sqrt(densityRatio(s.alt))) * 0.85, 1.3, 5) - 1, r = (V * V) / (G * g);
  const turnUp = (Math.abs(e.bank) / 180) * 1.1 + 0.35;
  // Where the path will point by the time it is the right way up (on its back and pulling, it goes on bending down).
  const bend = (G * (air.g * Math.cos(e.bank * DEG) - Math.cos(gamma * DEG))) / Math.max(V, 15) / DEG, then = Math.min(0, gamma + Math.min(0, bend) * turnUp * 0.6);
  // (Once it has taken over it stays with it until there is some height again: let go at once, a stick still held in the corner
  // rolled it over and pulled it straight back down.)
  if (air.saving) return agl < 90 || air.v[2] < 4;
  return air.v[2] < 1 && agl < 25 + down * turnUp + r * (1 - Math.cos(Math.max(-90, then) * DEG)) * 1.2 + Math.abs(air.auto) * 110;
}

function move(s: FlightState, east: number, north: number, up: number, dt: number): void {
  const m = metersPerDegree(s.lat);
  s.lat += (north * dt) / m.lat;
  s.lon += (east * dt) / m.lon;
  s.alt += up * dt;
}

/** Way it is going over the ground, degrees (the nose's when it hangs still). */
export function trackOf(s: FlightState): number {
  const v = s.air?.v;
  return v && Math.hypot(v[0], v[1]) > 4 ? wrap360(Math.atan2(v[0], v[1]) / DEG) : noseOf(s).heading;
}
