// The stunt biplane's smoke (light oil let into the hot exhaust; dye makes the colours): where the puffs go. Drawn by
// src/engine/three/smoke.ts. Used for your own playne and a friend's.
import { Cartesian3, Matrix4, Transforms } from "cesium";
import type { Engine, SmokeTrail } from "../engine/types.ts";

export interface SmokeColor {
  name: string;
  /** One colour, or several taking turns. */
  colors: string[];
}
export const SMOKES: SmokeColor[] = [
  { name: "White", colors: ["#f7f9fb"] },
  { name: "Red", colors: ["#e8262c"] },
  { name: "Orange", colors: ["#ff8414"] },
  { name: "Yellow", colors: ["#ffd72a"] },
  { name: "Green", colors: ["#2fb457"] },
  { name: "Blue", colors: ["#2b6df0"] },
  { name: "Pink", colors: ["#ff5fb0"] },
  { name: "Red, white and blue", colors: ["#e8262c", "#f7f9fb", "#2b6df0"] },
];
/** Metres between puffs, and seconds of each colour when they take turns. */
const GAP = 1.9, TURN = 1.1;

export class SmokeMaker {
  private trail: SmokeTrail | null;
  private last: Cartesian3 | null = null;
  private since = 0;
  private time = 0;
  private drift = new Cartesian3();

  /** `pipes`: the ends of the exhaust pipes (model: x left, y up, z to the nose). */
  constructor(engine: Engine, private pipes: readonly (readonly number[])[]) {
    this.trail = engine.smoke?.() ?? null;
  }

  /** `frame`: the playne now; `color`: one of SMOKES, or -1 for off; `wind`: metres a second. */
  update(frame: Matrix4 | null, color: number, wind: { east: number; north: number } | null, dt: number): void {
    const t = this.trail;
    if (!t || dt <= 0) return;
    this.time += dt;
    const n = this.pipes.length, mid = [0, 1, 2].map((k) => this.pipes.reduce((a, p) => a + p[k], 0) / n);
    const at = frame ? Matrix4.multiplyByPoint(frame, new Cartesian3(mid[2], mid[0], mid[1]), new Cartesian3()) : null;
    if (at && wind) {
      const east = Matrix4.multiplyByPointAsVector(Transforms.eastNorthUpToFixedFrame(at), new Cartesian3(wind.east, wind.north, 0), this.drift);
      t.update(dt, east);
    } else t.update(dt, Cartesian3.clone(Cartesian3.ZERO, this.drift));
    const pick = SMOKES[color];
    if (!at || !pick) {
      this.last = null;
      return;
    }
    const from = this.last;
    this.since += dt;
    if (!from) {
      this.last = at;
      this.since = 0;
      return;
    }
    const far = Cartesian3.distance(from, at);
    // (A jump to somewhere else, not flown.)
    if (far > 60 + dt * 200) {
      this.last = at;
      return;
    }
    const steps = Math.floor(far / GAP), c = pick.colors[Math.floor(this.time / TURN) % pick.colors.length];
    const way = far > 0.01 ? Cartesian3.multiplyByScalar(Cartesian3.subtract(at, from, new Cartesian3()), 1 / far, new Cartesian3()) : Cartesian3.clone(Cartesian3.UNIT_X);
    if (!steps) {
      // Standing still or taxiing: a puff now and then.
      if (this.since > 0.12) {
        t.add(at, way, 0.3, c);
        this.last = at;
        this.since = 0;
      }
      return;
    }
    for (let i = 1; i <= steps; i++) {
      const k = (i * GAP) / far;
      t.add(Cartesian3.lerp(from, at, k, new Cartesian3()), way, GAP, c, this.since * (1 - k));
    }
    const k = (steps * GAP) / far;
    this.last = Cartesian3.lerp(from, at, k, new Cartesian3());
    this.since *= 1 - k;
  }

  clear(): void {
    this.trail?.clear();
    this.last = null;
  }

  destroy(): void {
    this.trail?.destroy();
    this.trail = null;
  }
}
