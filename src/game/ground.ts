// How the game uses the ground (every world): one set of rules for landing, crashing, starting
// on a runway and the height-above-ground figure, whichever map draws the ground.
//
// The map says how high the ground is and whether that is KNOWN (see GroundFix in
// world/types.ts; Test2's Google map: groundIndex.ts). The rules here:
// - The ground is always solid: the wheels touch the best height the map has, known or not,
//   so the playne never sinks through the drawn ground or a runway (owner, 21 Dec: clipped under
//   the runway at Greenville, and through rising ground with "0 ft above ground" showing).
// - Touching it counts as a LANDING only when the pilot is landing (wheels down and slow enough
//   to land, whatever the power; or lined up low with a runway; or just lifted off), and the
//   playne came down onto it (the ground didn't jump up past it). Flying into the ground
//   level and fast is not a landing (owner, 21 Dec: "I didn't crash"). Anything else is a
//   STRIKE: a crash with crashes on (else the playne is bumped back up), except in the first
//   8 s after a start or a respawn while the ground there isn't known yet (a bump then). Never
//   a "great landing" and the brakes on while flying past (owner, 20 Dec: F-16 low near
//   Tri-Cities, free look up).
// - A start (a runway, a respawn) waits until the ground there is known; if it never becomes
//   known, the playne starts safely above the best guess, never under it.

import type { GroundFix } from "../world/types.ts";

/** A reading from a map piece this fine (metres of error) or finer is known. */
export const FINE_ERR = 2;
/** Ground found this far (metres) above a playne in the air at touchdown: it jumped up past
 *  the playne (a piece loading in, a hill), not a landing. */
export const REVEAL_M = 3;
/** How long a start waits for known ground (seconds) before starting safely above the guess. */
export const START_WAIT_S = 25;
/** On a runway measured from known readings: how long to wait for readings that agree first (s). */
export const MEASURED_WAIT_S = 3;
/** How far above the best guess a start goes when the ground never became known (metres). */
export const START_ABOVE_M = 4;

/**
 * A measured runway height (ellipsoid metres) is believable for its published elevation: the
 * streamed maps measure from the ellipsoid, which in the US sits 8 to 50 m below sea level, and a
 * reading can be a little high (a parked airplane). Anything else is a bad reading (a coarse map
 * piece: hundreds of metres under the real runway), not the runway.
 */
export function plausibleRunwayHeight(h: number | undefined, elevFt: number): h is number {
  if (h === undefined || !Number.isFinite(h)) return false;
  const off = h - elevFt * 0.3048;
  return off > -60 && off < 20;
}
/** How far under its runway's line (metres) a start's reading can be before it isn't believed. */
export const BELOW_LINE_M = 20;

/** Is this reading good enough to land on, start on, or crash into? */
export function fixKnown(f: GroundFix | undefined): f is GroundFix {
  return !!f && Number.isFinite(f.h) && (f.final || f.err <= FINE_ERR);
}

/** The ground at a spot as the game uses it: the best height, and whether it is known. */
export interface GroundRead {
  h: number;
  known: boolean;
}

/**
 * What a touchdown is (see the rules at the top): `intent`: the pilot is landing (or just
 * lifted off); `jumpM`: how far the ground sat above the playne just before (metres); `popped`:
 * a map piece loaded in higher under a playne that was landing: not its fault. `known`
 * only matters for a strike in the first seconds after a start (flight.ts strike).
 */
export function touchdownKind(o: { known: boolean; intent: boolean; jumpM: number; popped?: boolean }): "landing" | "strike" {
  if (o.jumpM > REVEAL_M && !o.popped) return "strike";
  return o.intent ? "landing" : "strike";
}

/** A strike (touchdownKind) crashes with crashes on, except while a fresh start's ground
 *  isn't known yet (the first STRIKE_GRACE_S after the playne was put somewhere new). */
export const STRIKE_GRACE_S = 8;
export function strikeCrashes(o: { crashes: boolean; known: boolean; sincePlacedS: number }): boolean {
  return o.crashes && (o.known || o.sincePlacedS >= STRIKE_GRACE_S);
}

/**
 * Where a start (runway line-up) can put the playne. `read`: the ground under it; `runway`: on
 * a runway, whether three or more known readings along it agree, whether its ends were
 * measured from known readings, and its line's height there (null: not on a runway).
 * Ready once the ground is known (on a runway: agreed, or measured ends after a moment for
 * the readings to come); after START_WAIT_S, safely above the best guess and the runway's line.
 */
export function startHeight(o: { read: GroundRead; runway: { agreed: boolean; measured: boolean; line: number } | null; waitedS: number }): { ready: boolean; h: number; sure: boolean } {
  // (A reading far under the runway's line is a coarse map piece, not the runway: wait.)
  const believable = !o.runway || o.read.h > o.runway.line - BELOW_LINE_M;
  const sure = believable && (o.runway ? o.runway.agreed || (o.runway.measured && o.read.known && o.waitedS >= MEASURED_WAIT_S) : o.read.known);
  if (sure) return { ready: true, h: o.read.h, sure: true };
  if (o.waitedS < START_WAIT_S) return { ready: false, h: o.read.h, sure: false };
  const guess = Math.max(Number.isFinite(o.read.h) ? o.read.h : -Infinity, o.runway ? o.runway.line : -Infinity);
  return { ready: true, h: (Number.isFinite(guess) ? guess : 0) + START_ABOVE_M, sure: false };
}
