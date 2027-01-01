// Planning a guided flight (charters and lessons) before it starts: which way to take off and land,
// how to climb out and come down clear of the hills, how high to cruise, and whether the runway is
// long enough for the playne. Pure sums (no drawing), so the tests can fly every airport.
//
// Before this (review of 26 Dec 2026, docs/MISSIONS-REVIEW.md) every approach was a straight 3 degrees
// to the nearest runway end, whatever stood there: at Eagle, Colorado, it began inside a mountain.

import type { Airport, RunwayEnd } from "../data/airports.ts";
import { computeCommands, createMemory, type Guidance } from "../sim/assist.ts";
import { angleDiff, bearing, clamp, destination, distance, type LatLon } from "../sim/geo.ts";
import { createState, step, type FlightState, type Perf } from "../sim/physics.ts";
import { pickEnd } from "./runway.ts";

const FT = 0.3048;
const NM = 1852;
const DEG = Math.PI / 180;

/** Aiming point, metres past the threshold (the 1,000 ft markers). */
const AIM = 305;
/** Where landing starts at this runway end, metres past it (0 at most). */
export const landingStart = (e: RunwayEnd) => (e.displacedFt ?? 0) * FT;
/** The aiming point at this end, metres past the runway's end. */
export const aimAt = (e: RunwayEnd) => AIM + landingStart(e);
/** The normal glide path, degrees. */
export const GLIDE = 3;
/** The steepest one we plan (Aspen's and Eagle's real approaches are steep too). */
const STEEPEST = 5.5;
/** No turns below this height above the runway (400 ft, as pilots do). */
export const FIRST_TURN = 400 * FT;

// ---------------------------------------------------------------- hills

/** Height of the highest ground around a point, metres above the airport's field (0 = nothing in the way known). */
export type Hills = (p: LatLon) => number;
export const NO_HILLS: Hills = () => 0;

const N = 48, CELL = 500, STEP = 20;
let table: Record<string, string> | null = null;

/** The hills round an airport (src/data/hills.ts, fetched when first needed; most airports have none listed). */
export async function hillsAround(a: Airport): Promise<Hills> {
  if (!table) {
    try {
      table = (await import("../data/hills.ts")).HILLS;
    } catch {
      return NO_HILLS; // (offline and never fetched: plan as if flat)
    }
  }
  const code = table[a.code];
  if (!code) return NO_HILLS;
  const raw = atob(code);
  const kx = 111320 * Math.cos(a.lat * DEG);
  return (p) => {
    const i = Math.floor(((p.lon - a.lon) * kx) / CELL + N / 2), j = Math.floor(((p.lat - a.lat) * 111320) / CELL + N / 2);
    return i < 0 || j < 0 || i >= N || j >= N ? 0 : raw.charCodeAt(j * N + i) * STEP;
  };
}

// ---------------------------------------------------------------- landing

export interface ApproachPlan {
  end: RunwayEnd;
  other: RunwayEnd;
  /** Where the approach starts, metres before the aiming point. */
  from: number;
  /** Glide path, degrees. */
  glide: number;
}

const fieldOf = (a: Airport) => ((a.runway.ends[0].elevFt + a.runway.ends[1].elevFt) / 2) * FT;

/** How far out a normal approach starts for this playne, metres. */
export const approachLength = (p: Perf) => Math.max(2 * NM, p.vapp * 95);

/** The flattest glide path to `end` that clears the ground from `from` metres out, degrees. */
export function glideNeeded(a: Airport, end: RunwayEnd, other: RunwayEnd, from: number, hills: Hills): number {
  if (hills === NO_HILLS) return 0;
  const back = (bearing(end, other) + 180) % 360;
  const rise = end.elevFt * FT - fieldOf(a);
  const aim = aimAt(end);
  let need = 0;
  // (The square nearest the runway isn't asked: it holds the runway itself and what stands beside it.)
  for (let d = 1200; d <= from; d += 100) {
    // Clearance: 10 m near the runway to 60 m two miles out.
    const top = hills(destination(end, back, d - aim)) - rise + clamp((d - 800) * 0.02, 10, 60);
    need = Math.max(need, Math.atan2(top, d) / DEG);
  }
  return need;
}

/** The way in: the runway end facing our course if the way to it is clear, else the other end, a shorter or a steeper approach. */
export function planApproach(a: Airport, course: number, p: Perf, hills: Hills, id?: string): ApproachPlan {
  const first = pickEnd(a, course);
  const full = approachLength(p);
  const room = id ? landingNeeded(id, p, fieldOf(a)) * SPARE : 0;
  let best: (ApproachPlan & { cost: number }) | null = null;
  for (const [k, e] of [first, { end: first.other, other: first.end }].entries()) {
    for (const share of [1, 0.85, 0.7, 0.6]) {
      const from = full * share;
      const need = glideNeeded(a, e.end, e.other, from, hills);
      const glide = clamp(need, GLIDE, STEEPEST);
      const cost = (glide - GLIDE) * 1.2 + Math.max(0, need - STEEPEST) * 10 + (1 - share) * 4 + k * 0.8 + (landingStart(e.end) && a.runway.lengthFt * FT - landingStart(e.end) < room ? 8 : 0);
      if (!best || cost < best.cost - 1e-6) best = { end: e.end, other: e.other, from, glide, cost };
    }
  }
  return best!;
}

// ---------------------------------------------------------------- taking off

export interface ClimbPoint extends LatLon {
  /** Metres above the runway. */
  h: number;
  heading: number;
  pitch: number;
  /** Seconds since lift-off. */
  t: number;
}

export interface DeparturePlan {
  end: RunwayEnd;
  other: RunwayEnd;
  /** Heading to turn to after the first straight climb. */
  course: number;
  /** Share of the playne's best climb to fly. */
  climb: number;
  /** The path, a point every half second from lift-off. */
  path: ClimbPoint[];
  /** The least height over the hills on the way, beyond what we ask for (m; negative = too close). */
  clear: number;
  /** Runway used up at lift-off, metres. */
  run: number;
}

const climbGuide = (heading: number, p: Perf, climb: number, onGround: boolean): Guidance => ({
  targetHeading: heading,
  targetVs: p.climbMax * climb,
  targetSpeed: onGround ? null : Math.min(p.vclimb, p.speedLimit),
  agl: 1000,
  runwayAgl: null,
  landing: false,
  autoFlare: false,
  groundHeading: onGround ? heading : null,
  wantRotate: true,
  autoRotate: true,
});
const HANDS_OFF = { roll: 0, pitch: 0, throttle: 1, brake: 0 };

/** The take-off run with a robot pilot, from 60 m past the threshold: the playne at lift-off, and the runway used (m). */
function takeoffRun(end: RunwayEnd, other: RunwayEnd, climb: number, p: Perf, alt0: number): { s: FlightState; run: number } {
  const heading = bearing(end, other);
  const at = destination(end, heading, 60);
  const s = createState({ lat: at.lat, lon: at.lon, alt: alt0, heading, flaps: 1, gearDown: true });
  const mem = createMemory();
  const dt = 1 / 30;
  for (let t = 0; t < 180 && s.onGround; t += dt) step(s, computeCommands(1, HANDS_OFF, climbGuide(heading, p, climb, true), s, p, mem, dt), p, { groundHeight: alt0 }, dt);
  return { s, run: distance(at, s) + 60 };
}

/** The climb after it: straight out to 400 ft, then a gentle turn to `course`. */
export function flyClimb(lift: FlightState, course: number, climb: number, p: Perf, seconds: number, alt0: number): ClimbPoint[] {
  const s = { ...lift };
  const mem = createMemory();
  const path: ClimbPoint[] = [];
  const out = s.heading;
  const dt = 1 / 20;
  let turn = false;
  for (let t = 0; t <= seconds; t += dt) {
    if (t > 6) s.gearDown = false;
    if (t > 14) s.flaps = 0;
    turn ||= s.alt - alt0 > FIRST_TURN;
    step(s, computeCommands(1, HANDS_OFF, climbGuide(turn ? course : out, p, climb, false), s, p, mem, dt), p, { groundHeight: alt0 - 500 }, dt);
    if (path.length * 0.5 <= t) path.push({ lat: s.lat, lon: s.lon, h: s.alt - alt0, heading: s.heading, pitch: s.gamma, t });
  }
  return path;
}

/** The way out: towards `course` if that is clear of the hills, else the nearest way round that is. */
export function planDeparture(a: Airport, course: number | null, p: Perf, hills: Hills, seconds: number): DeparturePlan {
  const first = course === null ? { end: a.runway.ends[0], other: a.runway.ends[1] } : pickEnd(a, course);
  const field = fieldOf(a);
  let best: DeparturePlan | null = null;
  for (const e of [first, { end: first.other, other: first.end }]) {
    const hdg = bearing(e.end, e.other);
    const want = course ?? hdg;
    // Towards the destination, then ever further from it: straight out and either side of straight out.
    const ways = [want, ...[0, 30, -30, 60, -60, 90, -90].map((d) => (hdg + d + 360) % 360).sort((x, y) => Math.abs(angleDiff(x, want)) - Math.abs(angleDiff(y, want)))];
    for (const climb of [0.7, 0.95]) {
      const { s: lift, run } = takeoffRun(e.end, e.other, climb, p, e.end.elevFt * FT);
      for (const c of hills === NO_HILLS ? [want] : course === null ? [hdg] : ways) {
        const path = flyClimb(lift, c, climb, p, seconds, e.end.elevFt * FT);
        let clear = 1000;
        // Room to spare over the hills: none asked within a mile of lift-off (that is the airport's own
        // ground), growing to 60 m three miles out.
        for (const q of path) {
          const out = distance(lift, q);
          if (out > 1000) clear = Math.min(clear, q.h + e.end.elevFt * FT - field - hills(q) - clamp((out - 1600) * 0.0125, 0, 60));
        }
        const plan = { ...e, course: c, climb, path, clear, run };
        if (clear >= 0) return plan;
        if (!best || clear > best.clear) best = plan;
      }
    }
    if (hills === NO_HILLS) break;
  }
  return best!;
}

// ---------------------------------------------------------------- runway length

const runs = new Map<string, number>();

const landings = new Map<string, number>();
/** Room to spare when landing starts part way along (the F-16 rolled 30 m off the end at New Bern without it). */
const SPARE = 1.08;

/** Runway a playne needs for landing alone, from where landing starts, metres. */
export function landingNeeded(id: string, p: Perf, elev: number): number {
  const high = Math.round(Math.max(0, elev) / 250) * 250;
  const key = `${id}@${high}`;
  const had = landings.get(key);
  if (had !== undefined) return had;
  // Down about 500 m in (further in a fast jet), then braking.
  const s = createState({ lat: 37, lon: -95, alt: high, heading: 0, flaps: 3, gearDown: true });
  s.speed = p.vapp / Math.sqrt(Math.exp(-high / 9300));
  let roll = 0;
  for (let t = 0; t < 120 && s.speed > 4; t += 1 / 30) {
    step(s, { targetBank: 0, targetVs: 0, throttle: 0, brake: t > 1.5 ? 0.7 : 0, rotate: false, groundHeading: 0, spoilers: 1, reverse: s.speed > 20 }, p, { groundHeight: high }, 1 / 30);
    roll += s.speed / 30;
  }
  const need = 300 + p.vapp * 6 + roll;
  landings.set(key, need);
  return need;
}

/** Runway a playne needs at a field this high (m above the sea): the longer of taking off and landing, with a margin. */
export function runwayNeeded(id: string, p: Perf, elev: number): number {
  const high = Math.round(Math.max(0, elev) / 250) * 250;
  const key = `${id}@${high}`;
  const had = runs.get(key);
  if (had !== undefined) return had;
  const at = (lat: number, lon: number): RunwayEnd => ({ id: "", spoken: "", lat, lon, elevFt: high / FT });
  const { run } = takeoffRun(at(37, -95), at(37.05, -95), 0.7, p, high);
  // (The co-pilot pulls back a few seconds after rotation speed if the player hasn't.)
  const need = Math.max(run * 1.14 + p.vr * 3, landingNeeded(id, p, elev));
  runs.set(key, need);
  return need;
}

/** Can this playne use this airport's runway? */
export function runwayFits(a: Airport, id: string, p: Perf): boolean {
  const length = a.runway.lengthFt * FT;
  // (Landing from the end with more room, where part of the runway is for taking off only.)
  const start = Math.min(...a.runway.ends.map(landingStart));
  return length >= runwayNeeded(id, p, fieldOf(a)) && (!start || length - start >= landingNeeded(id, p, fieldOf(a)) * SPARE);
}

// ---------------------------------------------------------------- cruise

/** How high a trip of this length is flown (ft): short hops stay low, long ones go up to the playne's own cruising height. */
export function cruiseHeight(nm: number, highestFt: number, groundFt: number): number {
  const ft = Math.max(4500 + nm * 115, groundFt + 5000);
  return Math.min(highestFt, ft > 18_000 ? Math.round(ft / 1000) * 1000 : Math.round(ft / 500) * 500);
}
