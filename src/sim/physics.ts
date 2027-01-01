// "Arcade-realistic" flight model. Simple underneath, honest on the outside:
// - turn rate comes from real coordinated-turn physics: rate = g * tan(bank) / speed
// - speed follows an energy balance: thrust - drag - weight component along the climb path
// - fly-by-wire style protections: no stalls, limited bank, release-to-level
// Position is kept as lat/lon (degrees) + ellipsoid height (meters).

import type { AircraftDef } from "../data/aircraft.ts";
import { BLACKBIRD_ACCEL, BLACKBIRD_BURNER, BLACKBIRD_DRAG_K, BLACKBIRD_INDUCED_K, BLACKBIRD_LAPSE, BLACKBIRD_LIFTOFF_KT, CHUTE_DROP_KT, blackbirdBank, chuteDecel, machDrag, machLiftDrag, ramThrust, spillDrag } from "./blackbird.ts";
import type { AirState } from "./biplane.ts";
import { DEG, KT, approach, clamp, metersPerDegree, wrap360 } from "./geo.ts";

export const G = 9.80665;

export interface FlightState {
  lat: number;
  lon: number;
  /** Ellipsoid height of the wheels (model origin), meters. */
  alt: number;
  /** True heading, degrees. */
  heading: number;
  /** Nose attitude, degrees (positive = nose up). */
  pitch: number;
  /** Bank, degrees (positive = right wing down). */
  bank: number;
  /** Flight path angle, degrees. */
  gamma: number;
  /** True airspeed, m/s (no wind in this version, so also ground speed). */
  speed: number;
  /** Vertical speed, m/s. */
  vs: number;
  throttle: number;
  /** 0 = up, 1, 2, 3 = full. (The Osprey: the rotors' lever, 0 = forward, 3 = straight up; tiltrotor.ts.) */
  flaps: number;
  /** The Osprey: where the rotors are now, degrees up from straight ahead. */
  nacelle?: number;
  gearDown: boolean;
  onGround: boolean;
  /** Load factor ("g"): 1 in level flight, 2 in a 60-degree banked turn, more when pulling up. */
  load?: number;
  /** The passing part of it from the nose moving, signed and eased (fighters). */
  pull?: number;
  /**
   * Where the flaps are now on their way to `flaps` (they take a second or two a step, as real ones do).
   * Lift, drag and the nose's attitude follow this, so nothing snaps when the lever moves (owner, 23 Dec
   * 2026: "flap adjustments make the playne snap to a different position").
   */
  flapsNow?: number;
  /** Nose attitude carried over from the wheels at lift-off, fading away (degrees). */
  noseOff?: number;
  /** Seconds since lift-off. */
  aloft?: number;
  /** "Real stalls": the wing has stalled (too slow for the lift it's asked for). */
  stalled?: boolean;
  /** It lifted off by itself (nobody pulled back): it climbs a little, clear of the ground. */
  climbsOut?: boolean;
  /** "Weight in the controls": how fast it is rolling and pitching right now, degrees a second. */
  rollV?: number;
  pitchV?: number;
  /** The Blackbird's parachute: 0 = packed, up to 1 = full (it blooms over a second); -1 = used and let go. */
  chute?: number;
  /** The stunt biplane's own part: its real movement through the air and its turning (biplane.ts). */
  air?: AirState;
}

export interface Commands {
  /** Wanted bank angle, degrees. */
  targetBank: number;
  /** Wanted vertical speed, m/s (air only). */
  targetVs: number;
  throttle: number;
  /** 0..1 wheel brakes (ground only). */
  brake: number;
  /** Pilot is pulling back: rotates on the ground once fast enough. */
  rotate: boolean;
  /** Ground steering: hold this heading (centerline assist). Null = steer with bank input. */
  groundHeading: number | null;
  /** 0..1 speedbrakes in the air / ground spoilers on the runway (playnes that have them). */
  spoilers?: number;
  /** Thrust reversers (on the ground, playnes that have them). */
  reverse?: boolean;
  /** Rudder, -1 (yaw left) .. 1 (yaw right): "realistic details" only. */
  rudder?: number;
  /** F-16 after touchdown: hold the nose high so the air slows it ("aerobraking"). */
  aerobrake?: boolean;
  /** The Blackbird's parachute, after touchdown. */
  chute?: boolean;
}

export type FlightEvent =
  | { type: "liftoff" }
  | { type: "touchdown"; sinkFpm: number }
  | { type: "stall-protect" }
  | { type: "stall-warning" }
  | { type: "stall" }
  | { type: "stall-recovered" }
  | { type: "stick-pusher" }
  | { type: "bounce"; sinkFpm: number }
  | { type: "chute"; out: boolean };

export interface StepEnv {
  /** Ellipsoid height of the ground under the aircraft, meters. */
  groundHeight: number;
  /** What the wheels roll on (grass slows you down more). Default runway. */
  surface?: "runway" | "grass";
  /**
   * Grown-up "Real controls": engines that take their
   * real time to wind up (a jet about 4 s from idle to full power).
   */
  real?: boolean;
  /**
   * Grown-up "real stalls" (playnes without fly-by-wire protection): too slow and the wing
   * stalls: the nose drops and height is lost until the pilot lowers the nose and adds power.
   */
  realStall?: boolean;
  /**
   * Grown-up "realistic details": rudder and sideslip, the propeller's swing at full power,
   * ground effect (the float just above the runway), bounces on hard landings, the F-16's
   * aerobraking and full roll rate.
   */
  realism?: boolean;
  /** Grown-up "weight in the controls": tilting and pulling up build and die away over a moment (Perf.rollLag, pitchLag). */
  heavy?: boolean;
}

/** Derived per-aircraft constants. Speeds are m/s; vr/vapp/vclimb/vstall/vmo are indicated airspeeds. */
export interface Perf {
  vr: number;
  vapp: number;
  vclimb: number;
  /** Stall speed with the flaps up (see stallSpeed for the rest). */
  vstall: number;
  /** Stall speeds with flaps 0, 1, 2 and 3. */
  vstalls: readonly [number, number, number, number];
  /** The flaps-up stall speed is the maker's own, not worked out from the flaps-down one. */
  bookStall: boolean;
  /** Maximum operating indicated airspeed. */
  vmo: number;
  mmo: number;
  /** Cruise true airspeed at cruise altitude. */
  cruiseTas: number;
  /** Highest auto-throttle target (250 kt below 10,000 ft rule, or Vmo if lower). */
  speedLimit: number;
  /** Sea-level static thrust as an acceleration (m/s^2). */
  accel: number;
  /** Thrust falls with air density^lapse (jets ~0.7, turboprops ~0.8, pistons ~1). */
  lapse: number;
  /** Parasite drag: dragK * sigma * V^2 (V true airspeed). */
  dragK: number;
  /** Induced drag (from making lift): inducedK / (sigma * V^2). Only in the air. */
  inducedK: number;
  /** Best glide ratio used for calibration. */
  glideRatio: number;
  /** Drag of a propeller the air turns (power at idle), like dragK. 0 = none. */
  windmillK: number;
  /** "Weight in the controls": seconds to reach (and to stop from) the full roll and pitch rate. */
  rollLag: number;
  pitchLag: number;
  /** Share of the climb's thrust there is on the takeoff roll (AircraftDef.takeoffPush). */
  takeoffPush: number;
  /** Wheel brakes at full, and what the spoilers add to them, in g. */
  brakeG: number;
  spoilerG: number;
  fixedGear: boolean;
  rollRate: number;
  /** Steepest flight path (sine of the angle) the playne will fly. */
  maxPathSin: number;
  /** Has speedbrakes / ground spoilers. */
  speedbrakes: boolean;
  /** Fighter: forward stick sets a dive angle (full forward = nearly straight down). */
  diveByAngle: boolean;
  /** The Blackbird: its own thrust, drag and limits (blackbird.ts). */
  blackbird: boolean;
  /** Fly-by-wire with envelope protection: it won't stall even with "real stalls" on. */
  protectedEnvelope: boolean;
  /** A stick pusher shoves the nose down just before the stall (the PC-12). */
  stickPusher: boolean;
  /** Wingspan, m (ground effect works within about half of it). */
  span: number;
  /** Propeller swing at full power, degrees a second of yaw to the left (0 = jets). */
  propSwing: number;
  /** Piston, turboprop, jet, fighter or helicopter (how the engines respond). */
  kind: AircraftDef["kind"];
  /** Has thrust reversers (or reverse pitch props). */
  reversers: boolean;
  /** How strong they are, as a share of full reversers on every engine. */
  reverserShare: number;
  climbMax: number;
  /** Service ceiling (m): the climb fades out over the last stretch below it (see step). */
  ceiling: number;
  descentMax: number;
  gammaRate: number;
  /** Most g the airframe (or its fly-by-wire) allows, pulling and pushing. */
  gLimit: number;
  gNeg: number;
}

// ----- International Standard Atmosphere -----

/** Free Flight's air: how much warmer (degrees C) than a standard day, 15 C at sea level. Hot = 95 F, cold = 14 F. */
export type AirTemp = "cold" | "normal" | "hot";
const AIR_TEMPS: Record<AirTemp, number> = { cold: -25, normal: 0, hot: 20 };
let warmer = 0;
/** Set for a whole flight, when it starts (the air is the same for everything that flies in it). */
export function setAirTemp(t: AirTemp): void {
  warmer = AIR_TEMPS[t] ?? 0;
}
/** Air density against a standard day's (hot air is thinner: 0.94 at 95 F). */
export function warmAirRatio(h: number): number {
  const t = standardTemp(h);
  return t / (t + warmer);
}
/** A standard day's temperature (kelvin) at a height in meters. */
function standardTemp(h: number): number {
  return h < 11000 ? 288.15 - 0.0065 * Math.max(-500, h) : 216.65;
}

/** The air's temperature today (Celsius) at a height in meters. */
export function airTempC(h: number): number {
  return standardTemp(h) + warmer - 273.15;
}

/** Air density ratio (sigma = rho / rho0) at a height in meters. */
export function densityRatio(h: number): number {
  const z = Math.max(-500, h);
  const standard = z < 11000 ? (1 - 2.25577e-5 * z) ** 4.2559 : 0.29707 * Math.exp(-(z - 11000) / 6341.6);
  return warmer ? standard * warmAirRatio(h) : standard;
}

/** Speed of sound (m/s) at a height in meters. */
export function speedOfSound(h: number): number {
  return 20.0468 * Math.sqrt(standardTemp(h) + warmer);
}

/** Indicated airspeed (m/s) from true airspeed at height h (low-speed approximation, EAS). */
export function indicated(tas: number, h: number): number {
  return tas * Math.sqrt(densityRatio(h));
}

/** Thrust speed lapse: thrust falls by this fraction at cruise speed. */
const SPEED_LAPSE = 0.25;
/** Power setting that gives book cruise speed at cruise altitude. */
const CRUISE_POWER = 0.92;

/**
 * Engine thrust against speed (1 at the speeds a jet cruises at). The fighter's engine is fed by its own
 * speed: standing still it gives 1.1 times the playne's weight, near the speed of sound a good half more.
 */
function speedShape(kind: AircraftDef["kind"], tas: number, h: number, cruiseTas: number): number {
  const ram = kind === "fighter" ? 0.62 + 0.38 * clamp(tas / speedOfSound(h) / 0.9, 0, 1) : 1;
  return ram * Math.max(0, 1 - SPEED_LAPSE * (tas / cruiseTas));
}

/** The F-16's lever: up to here without the afterburner, above it with. */
export const BURNER_LEVER = 0.9;
/** Thrust without the afterburner, as a share of the most (17,000 of 29,000 lb). */
const DRY_THRUST = 0.59;
/** Where the afterburners light on this playne's lever (1.1 = it has none). */
export function burnerLever(p: Pick<Perf, "kind" | "blackbird">): number {
  return p.blackbird ? BLACKBIRD_BURNER : p.kind === "fighter" ? BURNER_LEVER : 1.1;
}
/** Share of the engine's full thrust at a lever setting. */
export function leverThrust(kind: AircraftDef["kind"], lever: number): number {
  if (kind !== "fighter") return lever;
  return lever <= BURNER_LEVER ? (lever / BURNER_LEVER) * DRY_THRUST : DRY_THRUST + ((lever - BURNER_LEVER) / (1 - BURNER_LEVER)) * (1 - DRY_THRUST);
}

/** Wheel brakes at full and what ground spoilers add, in g: fitted to the published landing distances (tests/bookNumbers.test.ts). */
const BRAKES: Record<AircraftDef["kind"], [number, number]> = { piston: [0.17, 0], turboprop: [0.27, 0], jet: [0.24, 0.1], fighter: [0.2, 0.06], helicopter: [0.3, 0] };

/**
 * Calibrated so that each aircraft
 *   1. climbs at its book climb rate at its climb speed at sea level (clean, full power), and
 *   2. cruises at its book true airspeed at its cruise altitude at 92% power.
 * Thrust falls with altitude and speed; drag grows with density x speed^2.
 */
export function perfFor(ac: AircraftDef): Perf {
  // (The book's numbers are for a standard day, whatever today's air is.)
  const today = warmer;
  warmer = 0;
  if (ac.blackbird) {
    warmer = today;
    return blackbirdPerf(ac);
  }
  try {
    return calibrate(ac);
  } finally {
    warmer = today;
  }
}

/** The Blackbird: straight from its real figures (blackbird.ts), nothing to work out from a climb and a cruise. */
function blackbirdPerf(ac: AircraftDef): Perf {
  const vstall = ac.vstall * KT;
  return {
    vr: ac.vr * KT, vapp: ac.vapp * KT, vclimb: ac.vclimb * KT, vstall, bookStall: false, vstalls: [vstall, vstall, vstall, vstall],
    vmo: ac.vmo * KT, mmo: ac.mmo, cruiseTas: ac.cruiseKt * KT, speedLimit: ac.vmo * KT * 0.95,
    accel: BLACKBIRD_ACCEL, lapse: BLACKBIRD_LAPSE, dragK: BLACKBIRD_DRAG_K, inducedK: BLACKBIRD_INDUCED_K, glideRatio: 10, windmillK: 0,
    rollLag: 0.45, pitchLag: 0.6, takeoffPush: 0.88, brakeG: 0.2, spoilerG: 0, fixedGear: false, rollRate: ac.rollRate,
    speedbrakes: false, diveByAngle: false, blackbird: true, kind: ac.kind, protectedEnvelope: true, stickPusher: false,
    span: ac.shape.span, propSwing: 0, reversers: false, reverserShare: 0,
    climbMax: ac.climbFpm * FT_PER_MIN, ceiling: ac.ceilingFt * 0.3048, descentMax: 15000 * FT_PER_MIN,
    gammaRate: 5, maxPathSin: 0.5, gLimit: 2.5, gNeg: 0.5,
  };
}

function calibrate(ac: AircraftDef): Perf {
  const vclimb = ac.vclimb * KT;
  const climbMax = ac.climbFpm * FT_PER_MIN;
  const vc = ac.cruiseKt * KT;
  const lapse = ac.kind === "piston" ? 1.0 : ac.kind === "turboprop" ? 0.8 : ac.kind === "fighter" ? 0.55 : 0.7;
  const sigC = densityRatio(ac.cruiseAltFt * 0.3048);
  // Best glide ratio (lift / drag): about 9 for a Cessna, 13 for a turboprop, 14-18 for jets.
  const glideRatio = ac.kind === "piston" ? 9 : ac.kind === "turboprop" ? 13 : ac.kind === "fighter" ? 8 : 14 + clamp((ac.shape.length - 12) / 22, 0, 1) * 4;
  // Drag = Kp*EAS^2 + Ki/EAS^2 has its minimum 2*sqrt(Kp*Ki) = g / glideRatio.
  // A propeller playne's glide is measured with the propeller turning in the wind, a brake of its own: its book
  // best-glide speed gives the drag from lift, and the propeller is what is missing at idle (windmillK).
  const vg = (ac.vglide ?? 0) * KT;
  const kiGlide = (G / glideRatio / 2) * vg * vg;
  const kiFor = (kp: number) => kiGlide || (G / glideRatio) ** 2 / (4 * kp);
  // Cruise balance gives thrust for a given Kp; then find Kp so the sea-level climb matches the book.
  const accelFor = (kp: number) => {
    const easC2 = sigC * vc * vc;
    return (kp * easC2 + kiFor(kp) / easC2) / (CRUISE_POWER * speedShape(ac.kind, vc, ac.cruiseAltFt * 0.3048, vc) * sigC ** lapse);
  };
  const climbResidual = (kp: number) =>
    accelFor(kp) * speedShape(ac.kind, vclimb, 0, vc) - kp * vclimb * vclimb - kiFor(kp) / (vclimb * vclimb) - (G * climbMax) / vclimb;
  // Find where the climb residual changes sign (scan Kp in log space, keep the largest-Kp
  // crossing: parasite drag dominates at cruise, as on real aircraft), then bisect.
  let lo = 0;
  let hi = 0;
  let prev = climbResidual(1e-8);
  for (let e = -7.98; e <= -1; e += 0.02) {
    const k = 10 ** e;
    const r = climbResidual(k);
    if (Math.sign(r) !== Math.sign(prev)) {
      lo = 10 ** (e - 0.02);
      hi = k;
    }
    prev = r;
  }
  if (lo === 0) throw new Error(`cannot calibrate ${ac.id}: book climb not reachable with glide ratio ${glideRatio}`);
  const loSign = Math.sign(climbResidual(lo));
  for (let i = 0; i < 60; i++) {
    const mid = Math.sqrt(lo * hi);
    if (Math.sign(climbResidual(mid)) === loSign) lo = mid;
    else hi = mid;
  }
  const dragK = Math.sqrt(lo * hi);
  const size = clamp((ac.shape.length - 8) / 26, 0, 1);
  const flaps0 = ac.vstallClean ?? ac.vstall;
  // (Flaps lower the stall speed by about 6% a step, or by what the maker says.)
  const stalls = ac.vstallClean ? [flaps0, ac.vstallTakeoff ?? flaps0 * 0.86, ac.vstall * 1.03, ac.vstall] : [0, 1, 2, 3].map((n) => flaps0 * (1 - 0.06 * n));
  return {
    vr: ac.vr * KT,
    vapp: ac.vapp * KT,
    vclimb,
    vstall: flaps0 * KT,
    bookStall: !!ac.vstallClean,
    vstalls: stalls.map((v) => v * KT) as [number, number, number, number],
    vmo: ac.vmo * KT,
    mmo: ac.mmo,
    cruiseTas: vc,
    speedLimit: Math.min(250 * KT, ac.vmo * KT * 0.97),
    accel: accelFor(dragK),
    lapse,
    dragK,
    inducedK: kiFor(dragK),
    glideRatio,
    windmillK: vg ? Math.max(0, G / glideRatio / 2 / (vg * vg) - dragK) : 0,
    // (A Cessna answers almost at once, a Global takes over half a second; the F-16 hardly any time.)
    rollLag: ac.kind === "fighter" ? 0.12 : 0.15 + 0.5 * size,
    pitchLag: ac.kind === "fighter" ? 0.18 : 0.2 + 0.6 * size,
    takeoffPush: ac.takeoffPush ?? 1,
    brakeG: BRAKES[ac.kind][0],
    spoilerG: BRAKES[ac.kind][1],
    fixedGear: ac.shape.fixedGear,
    rollRate: ac.rollRate,
    speedbrakes: ac.kind === "jet" || ac.kind === "fighter",
    diveByAngle: ac.kind === "fighter",
    blackbird: false,
    kind: ac.kind,
    protectedEnvelope: !!ac.flyByWire,
    stickPusher: ac.id === "pc12",
    span: ac.shape.span,
    propSwing: ac.kind === "piston" ? 1.5 : ac.kind === "turboprop" ? 2.5 : 0,
    reversers: (ac.reverser ?? (ac.kind === "jet" || ac.kind === "turboprop" ? 1 : 0)) > 0,
    reverserShare: ac.reverser ?? (ac.kind === "jet" || ac.kind === "turboprop" ? 1 : 0),
    climbMax,
    ceiling: ac.ceilingFt * 0.3048,
    // Fast descents (jets use their speedbrakes for these).
    descentMax: ({ piston: 2000, turboprop: 4000, jet: 6000, fighter: 80000, helicopter: 1800 } as const)[ac.kind] * FT_PER_MIN,
    // How quickly the nose comes up or down (deg/s) and the steepest climb/dive path (sine).
    gammaRate: ({ piston: 7, turboprop: 6, jet: 5, fighter: 20, helicopter: 6 } as const)[ac.kind],
    // Fighter: up to 85 degrees (a dive-bomb), short of vertical so the view never flips.
    maxPathSin: ({ piston: 0.4, turboprop: 0.45, jet: 0.5, fighter: 0.996, helicopter: 0.4 } as const)[ac.kind],
    // Certified limits: 3.8 g for a light playne, about 3.3 for the turboprop, 2.5 for jets
    // that carry passengers; the F-16's fly-by-wire holds it to 9.
    gLimit: ({ piston: 3.8, turboprop: 3.3, jet: 2.5, fighter: 9, helicopter: 2.5 } as const)[ac.kind],
    gNeg: ({ piston: 1.5, turboprop: 1.3, jet: 1, fighter: 3, helicopter: 0.5 } as const)[ac.kind],
  };
}

/** Engine thrust (as acceleration) at a speed, height and lever setting. */
export function thrustAccel(p: Perf, throttle: number, tas: number, h: number): number {
  if (p.blackbird) return p.accel * throttle * densityRatio(h) ** p.lapse * ramThrust(tas / speedOfSound(h));
  return p.accel * leverThrust(p.kind, throttle) * densityRatio(h) ** p.lapse * speedShape(p.kind, tas, h, p.cruiseTas);
}

/** Stall speed (indicated, m/s) with this much flap (0..3, also in between). */
export function stallSpeed(p: Perf, flaps: number): number {
  const f = clamp(flaps, 0, 3), i = Math.min(2, Math.floor(f));
  return p.vstalls[i] + (p.vstalls[i + 1] - p.vstalls[i]) * (f - i);
}

/**
 * How far above the stall speed the co-pilot keeps the wing: 1.2 times, but less in the first seconds after
 * lift-off (playnes leave the runway at about 1.1 times and speed up from there). Where the maker gives the
 * flaps-up stall speed, 1.1 times is enough with the flaps up or set for takeoff: a PC-12 raises them at about 100 knots.
 */
export function stallMargin(s: FlightState, p: Perf): number {
  const steady = p.bookStall ? 1.1 + 0.1 * clamp((s.flapsNow ?? s.flaps) - 1, 0, 1) : 1.2;
  return 1.07 + (steady - 1.07) * clamp(((s.aloft ?? 99) - 6) / 6, 0, 1);
}

/** How far past Vmo/Mmo (0 = at or under, 1 = well over). */
function overspeed(p: Perf, ias: number, mach: number): number {
  return clamp(Math.max((ias - p.vmo) / (0.04 * p.vmo), p.mmo < 1 ? (mach - p.mmo) / 0.015 : p.blackbird ? (mach - p.mmo) / 0.05 : -1), 0, 1);
}

/** Deceleration from fully extended speedbrakes, m/s². */
const SPEEDBRAKE_DECEL = 0.16 * G;
/** Deceleration from thrust reversers on the landing roll, m/s². */
const REVERSER_DECEL = 0.07 * G;

/** The fighter's small wing makes much more drag the harder it pulls: it holds about 19 degrees a second, not 26. */
const HARD_TURN = 0.04;

/**
 * Aerodynamic drag as a deceleration (parasite + induced), m/s². `n` is the g being pulled:
 * the drag from making lift grows with its square (a 60-degree banked turn, 2 g, has four
 * times as much), which is why steep turns cost speed or height.
 */
function dragAccel(s: FlightState, p: Perf, n = 1): number {
  const sigma = densityRatio(s.alt);
  const eas2 = Math.max(sigma * s.speed * s.speed, (p.vstall * 0.8) ** 2);
  if (p.blackbird) {
    const mach = s.speed / speedOfSound(s.alt);
    const parasite = sigma * s.speed * s.speed * p.dragK * dragFactor(s, p) * machDrag(mach), making = s.onGround ? 0 : (p.inducedK * machLiftDrag(mach) * n * n) / eas2;
    return (parasite + making) * (1 + spillDrag(mach, s.throttle));
  }
  const lift = p.kind === "fighter" ? n * n * (1 + HARD_TURN * Math.max(0, n - 2) ** 2) : n * n;
  // (At idle the air turns the propeller; from a fifth of the power it pulls again.)
  const windmill = s.onGround ? 0 : p.windmillK * clamp(1 - s.throttle / 0.2, 0, 1);
  return sigma * s.speed * s.speed * (p.dragK * dragFactor(s, p) + windmill) + (s.onGround ? 0 : (p.inducedK * lift) / eas2);
}

/** The g of a steady level turn at the current bank. */
function turnLoad(s: FlightState): number {
  return s.onGround ? 1 : 1 / Math.cos(clamp(s.bank, -85, 85) * DEG);
}

/**
 * Thrust minus drag (m/s²) at the current speed and height for a throttle setting. Negative
 * means the playne can only keep its speed by descending: vs = V * excess / g.
 */
export function excessAccel(s: FlightState, p: Perf, throttle: number): number {
  const ias = s.speed * Math.sqrt(densityRatio(s.alt));
  const over = overspeed(p, ias, s.speed / speedOfSound(s.alt));
  // (The steady turn's g, not the passing g of a pull-up: this feeds the co-pilot's guidance.)
  return thrustAccel(p, throttle, s.speed, s.alt) * (1 - over) - dragAccel(s, p, turnLoad(s)) - over * SPEEDBRAKE_DECEL;
}

/**
 * How fast the engine follows the lever (throttle units per second). Easy: nearly at once.
 * Real: a piston engine answers in about a second, a turboprop in two, a jet winds up slowly
 * from idle and faster as it gets going (about 4 s to full power) and winds down in about 2.
 */
export function spoolRate(p: Perf, now: number, up: boolean, real: boolean): number {
  if (!real || p.kind === "piston" || p.kind === "helicopter") return 1.6;
  if (p.kind === "turboprop") return up ? 0.55 : 0.8;
  if (p.kind === "fighter") return up ? 0.2 + 0.5 * now : 0.6;
  return up ? 0.12 + 0.35 * now : 0.5;
}

const FT_PER_MIN = 0.3048 / 60;

export function createState(init: Partial<FlightState> & Pick<FlightState, "lat" | "lon" | "alt" | "heading">): FlightState {
  return {
    pitch: 0,
    bank: 0,
    gamma: 0,
    speed: 0,
    vs: 0,
    throttle: 0,
    flaps: 1,
    gearDown: true,
    onGround: true,
    ...init,
  };
}

/** Extra parasite drag from flaps (per notch) and lowered gear. Fixed gear is already in the calibration. */
const FLAP_DRAG = [0, 0.15, 0.4, 0.85];
function dragFactor(s: FlightState, p: Perf): number {
  const f = clamp(s.flapsNow ?? s.flaps, 0, 3), i = Math.min(2, Math.floor(f));
  return 1 + FLAP_DRAG[i] + (FLAP_DRAG[i + 1] - FLAP_DRAG[i]) * (f - i) + (s.gearDown && !p.fixedGear ? 0.35 : 0);
}

/** How fast the flaps move, steps a second. */
const FLAP_RATE = 0.6;
/** How long the nose takes to settle from its lift-off attitude (s). */
const NOSE_SETTLE = 0.9;

/** Angle between the nose and the flight path: more at low speed, less with flaps. */
function angleOfAttack(ias: number, flaps: number, p: Perf): number {
  // (A delta with no flaps flies nose high: 10 degrees coming in to land, 5 cruising at Mach 3.)
  if (p.blackbird) return clamp((10 * p.vapp) / Math.max(ias, 1), 0, 14);
  return clamp(5 * (p.vapp / Math.max(ias, 1)) ** 2 - flaps * 0.8, -1, 14);
}

/**
 * "Weight in the controls": the new turning speed (degrees a second) toward something `left` degrees away. It
 * takes `lag` seconds to build up to the full rate, and slows in time to stop there without swinging past.
 */
function weighty(now: number, left: number, up: number, down: number, lag: number, dt: number): number {
  const gain = Math.min(up, down) / lag;
  const want = Math.sign(left) * Math.min(left > 0 ? up : down, Math.sqrt(2 * gain * Math.abs(left)) * 0.85, Math.abs(left) * (3 / lag));
  return clamp(approach(now, want, gain * dt), -down, up);
}

/** Advance the flight state by dt seconds. Returns events that happened during the step. */
export function step(s: FlightState, cmd: Commands, p: Perf, env: StepEnv, dt: number): FlightEvent[] {
  const events: FlightEvent[] = [];
  s.throttle = approach(s.throttle, clamp(cmd.throttle, 0, 1), dt * spoolRate(p, s.throttle, cmd.throttle > s.throttle, !!env.real));

  s.flapsNow = approach(s.flapsNow ?? s.flaps, s.flaps, FLAP_RATE * dt);

  // Thrust falls with altitude and speed; drag grows with air density and speed squared.
  const sigma = densityRatio(s.alt);
  const ias = s.speed * Math.sqrt(sigma);
  const mach = s.speed / speedOfSound(s.alt);
  // Overspeed protection (like fly-by-wire): at Vmo/Mmo the engines pull back to idle and the
  // speedbrakes come out. It never climbs on its own (that would look like a runaway altimeter).
  const over = overspeed(p, ias, mach);
  // (From the runway's thrust to the climb's over the first seconds in the air.)
  const push = s.onGround ? p.takeoffPush : p.takeoffPush + (1 - p.takeoffPush) * clamp((s.aloft ?? 99) / 3, 0, 1);
  const thrust = thrustAccel(p, s.throttle, s.speed, s.alt) * (1 - over) * push;
  const spoilers = p.speedbrakes ? clamp(cmd.spoilers ?? 0, 0, 1) : 0;
  // Speedbrakes bite harder the faster you go (they work on the air rushing past).
  const brakesOut = Math.max(over, spoilers * clamp((ias / p.vclimb) ** 2, 0.35, 1.2));
  const drag = dragAccel(s, p, s.onGround ? 1 : (s.load ?? 1)) + brakesOut * SPEEDBRAKE_DECEL;

  if (s.onGround) {
    // Ground spoilers dump the lift so the wheel brakes grip; reversers push the air forward.
    const rolling = (env.surface === "grass" ? 0.05 : 0.015) * G + cmd.brake * (p.brakeG + p.spoilerG * spoilers) * G;
    const reverser = cmd.reverse && p.reversers && s.speed > 12 ? REVERSER_DECEL * p.reverserShare : 0;
    // F-16 aerobraking: nose held high after touchdown, the whole underside braking on the air.
    const aero = !p.blackbird && env.realism && cmd.aerobrake && p.kind === "fighter" && s.speed > 25 ? 0.13 * G * clamp(s.pitch / 13, 0, 1) * clamp(s.speed / p.vapp, 0, 1.2) ** 2 : 0;
    // The Blackbird's parachute: out once it has landed, let go again before it stops.
    if (cmd.chute && (s.chute ?? 0) >= 0 && ias > CHUTE_DROP_KT * KT) {
      if (!s.chute) events.push({ type: "chute", out: true });
      s.chute = Math.min(1, (s.chute ?? 0) + dt / 1.2);
    } else if ((s.chute ?? 0) > 0) {
      s.chute = -1;
      events.push({ type: "chute", out: false });
    }
    const chute = (s.chute ?? 0) > 0 ? s.chute! ** 2 * chuteDecel(ias) : 0;
    const a = thrust - drag - aero - chute - (s.speed > 0.1 ? rolling + reverser : 0);
    s.speed = Math.max(0, s.speed + a * dt);
    s.bank = approach(s.bank, 0, 20 * dt);
    s.gamma = 0;
    s.vs = 0;
    s.alt = env.groundHeight;

    if (cmd.groundHeading !== null) {
      const d = ((cmd.groundHeading - s.heading + 540) % 360) - 180;
      s.heading = wrap360(s.heading + clamp(d, -10 * dt, 10 * dt));
    } else {
      const rate = (cmd.targetBank / 30) * 8 * clamp(s.speed / 8, 0, 1);
      s.heading = wrap360(s.heading + rate * dt);
    }
    if (env.realism) {
      // The rudder pedals steer too; and at full power on the takeoff roll a propeller pulls
      // the nose to the left until the rudder gets enough air (the PC-12's swing is strong).
      const rollRate = clamp(cmd.rudder ?? 0, -1, 1) * 10 * clamp(s.speed / 8, 0, 1);
      const swing = p.propSwing * 1.2 * s.throttle * clamp(s.speed / 10, 0, 1) * clamp(1 - s.speed / (p.vr * 1.2), 0, 1);
      s.heading = wrap360(s.heading + (rollRate - swing) * dt);
    }

    // Rotation: pulling back once near rotation speed raises the nose; enough nose-up + speed = liftoff.
    const aerobraking = !p.blackbird && env.realism && cmd.aerobrake && p.kind === "fighter" && s.speed > 25;
    // Never pulled back at all: trimmed for takeoff, a playne well past its takeoff speed lifts its own nose. (It used to
    // run along the ground at full power for ever: 270 knots, through whatever came after the runway.)
    const fliesItself = s.throttle > 0.6 && cmd.brake < 0.1 && cmd.targetVs > -0.5 && ias > p.vr * 1.35;
    if (aerobraking) {
      s.pitch = approach(s.pitch, 13, 4 * dt);
    } else if ((cmd.rotate && ias >= p.vr * 0.95) || fliesItself) {
      s.pitch = approach(s.pitch, p.blackbird ? 10 : 9, (p.blackbird ? 2.5 : 3.5) * dt);
    } else {
      s.pitch = approach(s.pitch, 0, 3 * dt);
    }
    if (s.pitch >= 6 && ias >= (p.blackbird ? BLACKBIRD_LIFTOFF_KT * KT : p.vr) && !aerobraking) {
      // Off the ground a little at a time, with the nose just where it was: the climb and the flying attitude
      // follow from there (it used to jump to a 2 degree climb and a new attitude in one frame).
      s.onGround = false;
      s.climbsOut = !cmd.rotate;
      s.gamma = 0.4;
      s.aloft = 0;
      s.chute = 0;
      s.rollV = s.pitchV = 0;
      s.noseOff = s.pitch - (s.gamma + angleOfAttack(ias, s.flapsNow, p));
      events.push({ type: "liftoff" });
    }
  } else {
    // Roll toward the commanded bank at the aircraft's roll rate.
    // No steeper than the g limit allows in a level turn (g = 1 / cos(bank)).
    const bankMax = p.blackbird ? blackbirdBank(mach) : Math.min(85, Math.acos(1 / p.gLimit) / DEG);
    // (The real F-16 rolls at 240 degrees a second; Easy keeps it at 180.)
    const rollRate = env.realism && p.kind === "fighter" && !p.blackbird ? Math.max(p.rollRate, 240) : p.rollRate;
    const wantBank = clamp(cmd.targetBank, -bankMax, bankMax);
    if (env.heavy) {
      s.rollV = weighty(s.rollV ?? 0, wantBank - s.bank, rollRate, rollRate, p.rollLag, dt);
      s.bank += s.rollV * dt;
    } else s.bank = approach(s.bank, wantBank, rollRate * dt);
    const nTurn = 1 / Math.cos(s.bank * DEG);

    // Envelope protection: never let the wing stall. Short of airspeed, the nose comes down
    // and the plane glides (trading height for speed), just like a real wing.
    let targetVs = clamp(cmd.targetVs, -p.descentMax, p.climbMax * 1.8);
    if (s.climbsOut) {
      if (cmd.targetVs < -0.5 || s.throttle < 0.5 || s.alt > env.groundHeight + 90) s.climbsOut = false;
      else targetVs = Math.max(targetVs, p.climbMax * 0.3);
    }
    // Service ceiling: the thin air leaves less and less to climb with, so the climb fades out
    // over the last stretch (5% of the ceiling, at least 1,500 ft) and stops at it. Above it
    // (a zoom climb carried past), the playne sinks gently back down.
    const ceilBand = Math.max(457, p.ceiling * 0.05);
    if (targetVs > 0) targetVs *= clamp((p.ceiling - s.alt) / ceilBand, 0, 1);
    if (s.alt > p.ceiling) targetVs = Math.min(targetVs, -clamp((s.alt - p.ceiling) * 0.05, 1, 15));
    // Flaps lower the stall speed.
    const vsEff = stallSpeed(p, s.flapsNow);
    // ...and turning raises it: a wing pulling n g stalls at sqrt(n) times the speed.
    const vsTurn = vsEff * Math.sqrt(nTurn);
    const lowSpeed = clamp((vsTurn * stallMargin(s, p) - ias) / (vsEff * 0.12), 0, 1);
    let stallGamma: number | null = null;
    let stallDrag = 0;
    if (!env.realStall) {
      s.stalled = false;
      if (lowSpeed > 0) {
        // (Close to the ground the sink is small: floating in with the power off and the stick back is a firm landing,
        // not a drop of 1,000 ft/min over the last few metres. That was a crash in the F-16.)
        targetVs = Math.min(targetVs, -lowSpeed * 7 * clamp(0.22 + Math.max(0, s.alt - env.groundHeight - 2) / 20, 0, 1));
        if (lowSpeed > 0.9) events.push({ type: "stall-protect" });
      }
    } else {
      // Real stalls: nothing stops the pilot slowing down; below the stall speed the wing lets
      // go. The nose drops (one wing first) and the playne sinks. Still pulling back keeps it
      // stalled, sinking fast; lowering the nose lets the speed build and the wing fly again.
      const pulling = cmd.targetVs > 0.5;
      if (p.stickPusher && !s.stalled && ias < vsTurn * 1.04) {
        // The stick pusher shoves the nose down before the wing can stall.
        // (Each push used to start from the last one: in a steep turn the PC-12 ended up 47 degrees nose down.)
        stallGamma = Math.max(Math.min(s.gamma, 0) - 6, -12);
        events.push({ type: "stick-pusher" });
      } else if (!s.stalled && ias < vsTurn) {
        s.stalled = true;
        s.bank += s.bank >= 0 ? 12 : -12;
        events.push({ type: "stall" });
      } else if (!s.stalled && ias < vsTurn * 1.1) events.push({ type: "stall-warning" });
      if (s.stalled) {
        if (ias > vsTurn * (pulling ? 1.35 : 1.2)) {
          s.stalled = false;
          events.push({ type: "stall-recovered" });
        } else {
          stallGamma = pulling ? -Math.asin(clamp(14 / Math.max(s.speed, 1), 0, 0.9)) / DEG : -22;
          // Held stalled, the wing at a huge angle is mostly drag: the speed stays near the stall.
          if (pulling) stallDrag = Math.max(0, ias - vsTurn * 0.97) * 3;
        }
      }
    }
    // Still too fast with the speedbrakes out: make the dive shallower (never a climb).
    if (over > 0.6 && targetVs < 0) targetVs *= 1 - (over - 0.6) / 0.4;
    const vsAvail = Math.max(s.speed, 1);
    let targetGamma = Math.asin(clamp(targetVs / vsAvail, -p.maxPathSin, p.maxPathSin)) / DEG;
    if (stallGamma !== null) targetGamma = Math.min(targetGamma, stallGamma);
    // Ground effect: within about half a wingspan of the ground the air cushions the wing. The
    // sink eases, and extra speed makes it float along above the runway until it bleeds off.
    const agl = s.alt - env.groundHeight;
    const ge = env.realism && targetGamma < 0.5 ? clamp(1 - agl / (p.span * 0.5), 0, 1) ** 2 : 0;
    if (ge > 0) targetGamma = Math.min(0.3, targetGamma + ge * (1.2 + 6 * clamp((ias - p.vapp) / (p.vapp * 0.25), 0, 1)));
    // How fast the nose can come up or go down is limited by g: pulling harder than the limit
    // isn't possible (g = turn part + speed x pitch rate / 9.81), and it tightens with speed.
    const vRef = Math.max(s.speed, 20);
    const upRate = Math.min(p.gammaRate, (Math.max(0.3, p.gLimit - nTurn) * G) / vRef / DEG);
    // Pushing over is limited by negative g. (The fighter's dive is flown the way pilots do
    // it, rolling in and pulling, so it gets its positive-g rate both ways.)
    const downRate = stallGamma !== null ? 14 : p.diveByAngle ? upRate : Math.min(p.gammaRate, ((1 + p.gNeg) * G) / vRef / DEG);
    const gammaBefore = s.gamma;
    if (env.heavy && stallGamma === null) {
      s.pitchV = weighty(s.pitchV ?? 0, targetGamma - s.gamma, upRate, downRate, p.pitchLag, dt);
      s.gamma += s.pitchV * dt;
    } else {
      s.pitchV = 0;
      s.gamma = approach(s.gamma, targetGamma, (targetGamma > s.gamma ? upRate : downRate) * dt);
    }
    const pull = dt > 0 ? (vRef * (s.gamma - gammaBefore) * DEG) / dt / G : 0;
    // (No more than the wing can give at this speed: slow, a jab at the stick used to count as 4 or 5 g, and the drag of
    // it took 20 knots off the F-16 with its wheels down at 70% power. Owner, 29 Dec 2026: "even little turns".)
    const wingG = Math.max(1, Math.min(p.gLimit, (ias / vsEff) ** 2));
    // (Rolling in and pulling counts both ways, but only a movement that lasts: small quick ones up and down, a thumb
    // trembling on the stick, cancel out. Each used to count as a pull, 2.4 g flying straight and level.)
    s.pull = (s.pull ?? 0) + (pull - (s.pull ?? 0)) * Math.min(1, dt * 4);
    const nNow = clamp(nTurn * Math.cos(s.gamma * DEG) + (p.diveByAngle ? Math.abs(s.pull) : pull), -p.gNeg, wingG);
    // Eased over about a quarter of a second (g builds as the nose moves; it doesn't jump).
    s.load = (s.load ?? 1) + (nNow - (s.load ?? 1)) * Math.min(1, dt * 4);

    const a = thrust - drag * (1 - 0.3 * ge) - G * Math.sin(s.gamma * DEG) - stallDrag;
    s.speed = Math.max((vsEff * 0.8) / Math.sqrt(sigma), s.speed + a * dt);
    s.vs = s.speed * Math.sin(s.gamma * DEG);
    s.alt += s.vs * dt;

    // Coordinated turn, as hard as the wing can pull at this speed: slow and banked steeply it can't hold the
    // playne up (it sinks, above), and it doesn't turn it any harder either. (Until 25 Dec 2026 the F-16 slowed
    // down in a hard turn and then spun round at 65 degrees a second.)
        const side = Math.sign(s.bank) * Math.min(Math.abs(Math.tan(s.bank * DEG)), Math.min(p.gLimit, (ias / vsEff) ** 2) * Math.abs(Math.sin(s.bank * DEG)));
    const turnRate = (G * side) / Math.max(s.speed, 20) / DEG;
    s.heading = wrap360(s.heading + turnRate * dt);
    if (env.realism) {
      // Rudder yaws the nose (a slow, skidding turn that also rolls the playne a little the same
      // way); at full power and low speed a propeller yaws it left unless the rudder holds it.
      const rud = clamp(cmd.rudder ?? 0, -1, 1);
      const swing = p.propSwing * s.throttle * clamp((p.vclimb * 1.3 - ias) / (p.vclimb * 0.6), 0, 1);
      s.heading = wrap360(s.heading + (rud * 5 - swing) * dt);
      s.bank += rud * 4 * dt;
    }

    // Nose attitude = flight path + angle of attack (more at low speed, less with flaps).
    s.aloft = (s.aloft ?? 99) + dt;
    s.noseOff = Math.abs(s.noseOff ?? 0) < 0.01 ? 0 : (s.noseOff ?? 0) * Math.exp(-dt / NOSE_SETTLE);
    s.pitch = s.gamma + angleOfAttack(ias, s.flapsNow, p) + s.noseOff;

    // Just off the ground and climbing: a runway that slopes up isn't a landing.
    if (s.alt <= env.groundHeight && s.aloft < 2 && targetVs > 0) s.alt = env.groundHeight + 0.02;

    if (s.alt <= env.groundHeight) {
      const sinkFpm = Math.max(0, -s.vs) / FT_PER_MIN;
      s.alt = env.groundHeight;
      if (env.realism && sinkFpm > 450 && sinkFpm < 1500) {
        // A hard arrival: the gear's springs throw it back into the air.
        const up = Math.min(2.5, (sinkFpm * FT_PER_MIN) * 0.3);
        s.vs = up;
        s.gamma = Math.asin(clamp(up / Math.max(s.speed, 1), 0, 0.3)) / DEG;
        s.alt += 0.05;
        events.push({ type: "bounce", sinkFpm });
      } else {
        s.onGround = true;
        s.vs = 0;
        s.gamma = 0;
        s.load = 1;
        s.pull = 0;
        events.push({ type: "touchdown", sinkFpm });
      }
    }
  }

  // Move over the ground.
  const ground = s.speed * Math.cos(s.gamma * DEG) * dt;
  const m = metersPerDegree(s.lat);
  s.lat += (ground * Math.cos(s.heading * DEG)) / m.lat;
  s.lon += (ground * Math.sin(s.heading * DEG)) / m.lon;
  return events;
}

export const UNITS = { FT_PER_MIN };
