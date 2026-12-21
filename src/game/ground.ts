// How the game uses the ground (every world): one set of rules for landing, crashing, starting
// on a runway and the height-above-ground figure, whichever map draws the ground.
//
// The map says how high the ground is and whether that is KNOWN (see GroundFix in
// world/types.ts; Test2's Google map: groundIndex.ts). The rules here:
// - The wheels only ever touch known ground. In the air over ground that isn't known yet, there
//   is nothing to touch: no landing is called, the playne isn't put down, the brakes don't come
//   on. (Before 21 Dec a coarse map piece above a low playne was taken as the ground: "great
//   landing", and the playne was held on it.)
// - Parked or rolling while the ground isn't known: the playne stays at the height it has.
// - Ground that becomes known ABOVE a playne in the air (it flew into a hill while the map there
//   was still coarse) isn't a landing: it's a crash with crashes on, else the playne is lifted
//   clear.
// - A start (a runway, a respawn) waits until the ground there is known; if it never becomes
//   known, the playne starts safely above the best guess, never under it.

import type { GroundFix } from "../world/types.ts";

/** A reading from a map piece this fine (metres of error) or finer is known. */
export const FINE_ERR = 2;
/** "Nothing to touch here": far below any ground. */
export const NO_GROUND = -1e6;
/** Known ground found this far (metres) above a playne in the air is "flew into it", not a landing. */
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
 * Turns the ground reading into what the physics may touch, one physics step at a time.
 */
export class GroundContact {
  private wasKnown = true;
  /** Steps in a row with the ground unknown in the air (for the performance readout). */
  unknownSteps = 0;

  /**
   * `ground`: the height the wheels may touch this step (NO_GROUND: nothing to touch).
   * `revealed`: known ground just appeared above the playne in the air (not a landing).
   */
  step(r: GroundRead, alt: number, onGround: boolean): { ground: number; revealed: boolean } {
    if (r.known && Number.isFinite(r.h)) {
      const revealed = !onGround && !this.wasKnown && r.h - alt > REVEAL_M;
      this.wasKnown = true;
      this.unknownSteps = 0;
      return { ground: r.h, revealed };
    }
    if (onGround) return { ground: alt, revealed: false };
    this.wasKnown = false;
    this.unknownSteps++;
    return { ground: NO_GROUND, revealed: false };
  }

  /** After a teleport or a start: forget the past. */
  reset(): void {
    this.wasKnown = true;
    this.unknownSteps = 0;
  }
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
