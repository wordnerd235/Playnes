// How the avatar's body moves inside a playne, up its steps, into its seats and when it jumps:
// what the walker needs from it. Test3 has its own (src/next/moves.ts, which replaces this file in
// that build); here there is none, and the walker uses its simpler poses.

import type { CabinRig, CabinSeat, SeatRig } from "../data/rigTypes.ts";
import type { Pose, V3 } from "./pose.ts";

/** The body at one moment, in the playne's frame. */
export interface Figure {
  /** The avatar's origin (its feet, standing), which way it faces (right of the nose), its size. */
  root: V3;
  yaw: number;
  scale: number;
  pose: Pose;
  eye: V3;
  /** How fast you get along like this, as a part of a walk (shuffling sideways down a narrow aisle). */
  pace?: number;
}
export interface WalkMoment {
  dt: number;
  /** Feet (on the floor or the slope of the steps), speed over the floor. */
  at: V3;
  v: { x: number; z: number };
  /** Which way you look (right of the nose). */
  heading: number;
  scale: number;
  hat: string;
  duck: number;
  /** Off the floor (a hop), and how much the knees still give from landing (0..1). */
  hop: number;
  give: number;
  headPitch: number;
  cabin: CabinRig;
  onSteps: boolean;
  /** 1: a narrow place you go through along the playne; 2: across it (a doorway). */
  narrow: number;
  floor(x: number, z: number): number | null;
}
/** A move played from start (u 0) to end (u 1). */
export interface Script {
  dur: number;
  at(u: number): Figure;
}
export interface SeatMove {
  cabin: CabinRig;
  seat: CabinSeat;
  pilot?: SeatRig;
  scale: number;
  hat: string;
  /** Standing: where the feet are, and which way you face. */
  from: V3;
  yaw: number;
}
export interface Moves {
  /** A new walk (keeps the stride between moments). */
  walk(): (m: WalkMoment) => Figure;
  /** From standing in the cabin to sitting in a seat (and, played backwards, getting up). */
  sit(m: SeatMove): Script;
  /** From the ground into the seat of a playne with a car-style door or a ladder. */
  climb(m: SeatMove): Script;
  /** Walking or running outside (speed in m/s for a pilot of size 1), and how long a step is then. */
  gait(o: { speed: number; phase: number; headPitch?: number }): Pose;
  step(speed: number): number;
  /** In the air (vy: up, m/s), and landing (give 1 at touchdown, falling to 0). */
  jump(o: { vy: number; speed: number; phase: number; give: number; crouch: number }): Pose;
}
export const MOVES: Moves | null = null;

/** The same move, the other way round. */
export function backwards(s: Script): Script {
  return { dur: s.dur, at: (u) => s.at(1 - u) };
}
