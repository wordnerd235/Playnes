// Free Flight route to a destination: a turn from the playne's heading, a straight leg, a turn onto
// the runway's extended centreline a few km out, then a straight final approach, the way real
// pilots line up for landing. The turns are as wide as this playne flies them at its speed (owner,
// 23 Dec 2026: "the pink guide path in free flight needs to consider playne turn radii").

import type { Airport, RunwayEnd } from "../data/airports.ts";
import { alongTrack, angleDiff, bearing, crossTrack, destination, distance, type LatLon } from "./geo.ts";

/** Length of the straight final approach, metres (~3.2 nm). */
export const FINAL_M = 6000;

export interface RoutePlan {
  /** The path, from the playne to the runway threshold. */
  points: LatLon[];
  /** Index of the start of the straight final (the "final approach fix"). */
  finalIndex: number;
  /** Landing threshold and the far end of the runway (null for a helicopter's direct route). */
  end: RunwayEnd | null;
  other: RunwayEnd | null;
  /** Landing direction, degrees (null for a direct route). */
  heading: number | null;
}

/** Which runway end to land on, coming from `pos`: the one needing the least turning (prevailing-wind end on ties). */
export function landingEnd(pos: LatLon, ap: Airport): { end: RunwayEnd; other: RunwayEnd } {
  const [a, b] = ap.runway.ends;
  const course = bearing(pos, ap);
  const da = Math.abs(angleDiff(course, bearing(a, b)));
  const db = Math.abs(angleDiff(course, bearing(b, a)));
  if (Math.abs(da - db) < 25) return ap.runway.preferred === a.id ? { end: a, other: b } : { end: b, other: a };
  return da < db ? { end: a, other: b } : { end: b, other: a };
}

const RAD = Math.PI / 180;

/** How this playne turns, for a route it can really fly. */
export interface Turns {
  /** Radius of the turn from here, and of the turn onto final (slower there), metres. */
  first: number;
  last: number;
  /** Straight ahead before the first turn: rolling into it or, on the ground, taking off and climbing. */
  lead: number;
}

/**
 * Turns at a comfortable bank (30 degrees; 45 in a fighter): less than the playne can do, so
 * the player has some in hand to get back onto the line. Speeds in m/s (true); `vclimb` and `vapp`
 * are the playne's climb and approach speeds.
 */
export function turnsFor(o: { speed: number; vclimb: number; vapp: number; fighter?: boolean; onGround?: boolean }): Turns {
  const radius = (v: number, bank: number) => Math.max(400, (v * v) / (9.81 * Math.tan(bank * RAD)));
  const bank = o.fighter ? 45 : 30;
  const v = Math.max(o.speed, o.onGround ? o.vclimb : o.vapp);
  // Onto final: slowed towards approach speed, though not all the way down to it.
  const slow = Math.min(v, o.vapp * 1.6);
  return { first: radius(v, bank), last: radius(slow, bank), lead: o.onGround ? 1500 + 20 * o.vclimb : 3 * v };
}

/** Without a playne (tests, a first guess): a small jet at about 180 knots. */
const PLAIN: Turns = { first: 1500, last: 1500, lead: 0 };

/** Degrees turned from heading `a` to `b`, all in direction `s` (1 right, -1 left): 0 to 360. */
function sweep(a: number, b: number, s: number): number {
  const d = (((s * (b - a)) % 360) + 360) % 360;
  return d > 359 ? 0 : d; // (a hair the other way is no turn at all, not a full circle)
}

interface Leg { s1: number; s2: number; a1: number; a2: number; course: number; c1: LatLon; c2: LatLon; length: number }

/**
 * The shortest way from `from` (heading `h1`) to `to` (heading `h2`): a turn, a straight leg, a turn.
 * Each may be to the right or to the left: four ways, of which at least the two that turn the same
 * way both times always exist when the circles aren't one inside the other.
 */
function shortest(from: LatLon, h1: number, to: LatLon, h2: number, r1: number, r2: number): Leg | null {
  let best: Leg | null = null;
  for (const s1 of [1, -1]) {
    const c1 = destination(from, h1 + s1 * 90, r1);
    for (const s2 of [1, -1]) {
      const c2 = destination(to, h2 + s2 * 90, r2);
      const D = distance(c1, c2);
      // The straight leg touches both circles: it runs at this angle to the line between them.
      const k = (r1 * s1 - r2 * s2) / Math.max(D, 0.001);
      if (Math.abs(k) >= 1) continue;
      const off = Math.asin(k) / RAD;
      const course = bearing(c1, c2) + off;
      const arrive = bearing(c2, c1) + 180 + off; // (a long leg's course changes on the way)
      const a1 = sweep(h1, course, s1), a2 = sweep(arrive, h2, s2);
      const length = (a1 * r1 + a2 * r2) * RAD + D * Math.cos(off * RAD);
      if (!best || length < best.length) best = { s1, s2, a1, a2, course, c1, c2, length };
    }
  }
  return best;
}

export function planRoute(from: LatLon, heading: number, ap: Airport, opts: { direct?: boolean; turns?: Turns } = {}): RoutePlan {
  // Its own copy: the flight passes the playne itself, and a first point that flew along with it was always
  // the nearest one, so the line never cleared behind the playne nor was planned again off it (27 Dec 2026).
  const pos: LatLon = { lat: from.lat, lon: from.lon };
  if (opts.direct) {
    // Straight there, a point every kilometre or so (the line in the sky follows the curve of the Earth).
    const to = { lat: ap.lat, lon: ap.lon }, d = distance(pos, to), n = Math.max(1, Math.min(400, Math.ceil(d / 1000))), b = bearing(pos, to);
    const points = [pos, ...Array.from({ length: n - 1 }, (_, i) => destination(pos, b, (d * (i + 1)) / n)), to];
    return { points, finalIndex: Math.max(0, n - Math.max(1, Math.round((FINAL_M / Math.max(d, 1)) * n))), end: null, other: null, heading: null };
  }
  const { end, other } = landingEnd(pos, ap);
  const H = bearing(end, other);
  const T: LatLon = { lat: end.lat, lon: end.lon };
  const faf = destination(T, H + 180, FINAL_M);

  // Already on (or close to) the final approach and pointing the right way: straight in.
  const along = alongTrack(end, other, pos);
  const cross = crossTrack(end, other, pos);
  if (along < 0 && -along < FINAL_M + 2000 && Math.abs(cross) < 700 && Math.abs(angleDiff(heading, H)) < 35) {
    return { points: [pos, T], finalIndex: 0, end, other, heading: H };
  }

  const { first, last, lead } = opts.turns ?? PLAIN;
  const curve: LatLon[] = [pos];
  /** Straight on to `q`, with points close enough together to follow. */
  const straight = (q: LatLon) => {
    const from = curve[curve.length - 1];
    const d = distance(from, q), n = Math.min(400, Math.ceil(d / 1000)), b = bearing(from, q);
    for (let i = 1; i < n; i++) curve.push(destination(from, b, (d * i) / n));
    if (d > 1) curve.push(q);
  };
  /**
   * Round a circle in direction `s`: `deg` degrees, from or up to the point `at` on it. (Angles are
   * measured at the circle's centre: some km away "north" is turned by a hair, metres on the line.)
   */
  const turn = (c: LatLon, at: LatLon, deg: number, s: number, upTo = false) => {
    const n = Math.ceil(deg / 6), r = distance(c, at), a0 = bearing(c, at) - (upTo ? s * deg : 0);
    for (let i = 1; i <= n; i++) curve.push(destination(c, a0 + (s * deg * i) / n, r));
  };
  const start = lead > 0 ? destination(pos, heading, lead) : pos;
  if (lead > 0) straight(start);
  // (One circle inside the other, close to the airport: two equal ones always have a way.)
  const leg = shortest(start, heading, faf, H, first, last) ?? shortest(start, heading, faf, H, last, last);
  if (leg) {
    turn(leg.c1, start, leg.a1, leg.s1);
    straight(destination(leg.c2, bearing(leg.c2, faf) - leg.s2 * leg.a2, last));
    turn(leg.c2, faf, leg.a2, leg.s2, true);
  }
  if (curve.length > 1 && distance(curve[curve.length - 1], faf) < 100) curve[curve.length - 1] = faf; // (exactly)
  else curve.push(faf);
  const final: LatLon[] = [];
  for (let i = 1; i <= 12; i++) final.push(destination(faf, H, (FINAL_M * i) / 12));
  return { points: [...curve, ...final], finalIndex: curve.length - 1, end, other, heading: H };
}

/** How far `p` is from the route near point `i` (from the line, not only from its points). */
export function offRoute(route: LatLon[], p: LatLon, i: number): number {
  let d = distance(route[i], p);
  for (const j of [i - 1, i]) {
    const a = route[j], b = route[j + 1];
    if (!a || !b) continue;
    const s = alongTrack(a, b, p);
    if (s > 0 && s < distance(a, b)) d = Math.min(d, Math.abs(crossTrack(a, b, p)));
  }
  return d;
}

/**
 * Index of the route point nearest `p`, searching forward from `from` (the playne only moves
 * on) but only `window` points ahead, so a route that loops back near itself (turning around)
 * isn't skipped.
 */
export function nearestIndex(route: LatLon[], p: LatLon, from = 0, window = Infinity): { index: number; dist: number } {
  let best = Math.max(0, Math.min(from, route.length - 1));
  let bestD = distance(route[best], p);
  const last = Math.min(route.length - 1, best + window);
  for (let i = best + 1; i <= last; i++) {
    const d = distance(route[i], p);
    if (d < bestD) {
      best = i;
      bestD = d;
    }
  }
  return { index: best, dist: bestD };
}
