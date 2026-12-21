// How the game uses the ground (every world): one set of rules for landing, crashing, starting
// on a runway and the height-above-ground figure, whichever map draws the ground.
//
// The map says how high the ground is and whether that is KNOWN (see GroundFix in
// world/types.ts; Test2's Google map: groundIndex.ts). The rules here:
// - The ground is always solid: the wheels touch the best height the map has, known or not,
//   so the playne never sinks through the drawn ground or a runway (owner, 21 Dec: clipped under
//   the runway at Greenville, and through rising ground with "0 ft above ground" showing).
// - Touching it counts as a LANDING only when the pilot is landing (wheels down, slow, power
//   back, or lined up low with a runway, slow enough to land; or just lifted off), and the
//   playne came down onto it (the ground didn't jump up past it). Flying into the ground
//   level and fast is not a landing (owner, 21 Dec: "I didn't crash"). Anything else is a STRIKE: a crash with
//   crashes on and the ground known, else the playne is bumped back up (no crash on a coarse
//   piece that may be metres off the real ground, but no sinking through it either). Never a
//   "great landing" and the brakes on while flying past (owner, 20 Dec: F-16 low near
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
 * lifted off); `jumpM`: how far the ground sat above the playne just before (metres). `known`
 * ground decides what a strike does (flight.ts strike: a crash with crashes on, else a bump).
 */
export function touchdownKind(o: { known: boolean; intent: boolean; jumpM: number }): "landing" | "strike" {
  if (o.jumpM > REVEAL_M) return "strike";
  return o.intent ? "landing" : "strike";
}

/**
 * Where a start (runway line-up) can put the playne. `read`: the ground under it; `runway`: on
 * a runway, whether three or more known readings along it agree, whether its ends were
 * measured from known readings, and its line's height there (null: not on a runway).
 * Ready once the ground is known (on a runway: agreed, or measured ends after a moment for
 * the readings to come); after START_WAIT_S, safely above the best guess and the runway's line.
 */
export function startHeight(o: { read: GroundRead; runway: { agreed: boolean; measured: boolean; line: number } | null; waitedS: number }): { ready: boolean; h: number; sure: boolean } {
  const sure = o.runway ? o.runway.agreed || (o.runway.measured && o.read.known && o.waitedS >= MEASURED_WAIT_S) : o.read.known;
  if (sure) return { ready: true, h: o.read.h, sure: true };
  if (o.waitedS < START_WAIT_S) return { ready: false, h: o.read.h, sure: false };
  const guess = Math.max(Number.isFinite(o.read.h) ? o.read.h : -Infinity, o.runway ? o.runway.line : -Infinity);
  return { ready: true, h: (Number.isFinite(guess) ? guess : 0) + START_ABOVE_M, sure: false };
}
