// The stunt biplane's figures, flown by the co-pilot ("Show me"): each one is the steps a real pilot takes, as stick, pedals
// and power for biplane.ts. They go through the same flying as the player's own stick, so what they show can be done by hand.
// (Entry speeds and how each is flown: the Pitts training notes named in docs/HANDOFF.md, "Stunt biplane".)

import { noseAxes, noseOf, trackOf, type StuntInput } from "./biplane.ts";
import { DEG, KT, angleDiff, clamp } from "./geo.ts";
import { indicated, type FlightState } from "./physics.ts";

export type FigureId = "loop" | "roll" | "immelmann" | "cuban" | "hammerhead" | "spin" | "snap" | "inverted" | "knife" | "tailslide";

export interface Figure {
  id: FigureId;
  name: string;
  /** Said and shown before it is flown. */
  how: string;
  /** Lowest height above the ground to start at, feet (real practice heights, rounded). */
  startFt: number;
  /** Points in the airshow for a perfect one. */
  points: number;
}

export const FIGURES: Figure[] = [
  { id: "loop", name: "Loop", how: "140 knots, full power. Pull back and keep pulling, easing off over the top, until the world comes round again.", startFt: 800, points: 100 },
  { id: "roll", name: "Roll", how: "Nose up a little, then the stick hard over and hold it. Let go when the wings come level.", startFt: 600, points: 80 },
  { id: "immelmann", name: "Immelmann", how: "Half a loop. At the top, upside down, half a roll: higher up and going back the way you came.", startFt: 600, points: 130 },
  { id: "cuban", name: "Cuban eight", how: "Three quarters of a loop, half a roll on the way down, then the same again back the other way: an 8 on its side.", startFt: 1000, points: 200 },
  { id: "hammerhead", name: "Hammerhead", how: "Straight up. Just before it stops, full pedal: it turns over on its wingtip and comes straight back down.", startFt: 800, points: 180 },
  { id: "spin", name: "Spin", how: "Power off, stick all the way back. As it stalls, full pedal and hold. Opposite pedal and let go of the stick to stop it.", startFt: 2500, points: 150 },
  { id: "snap", name: "Snap roll", how: "Around 100 knots: stick all the way back and full pedal together. One wing stalls and it flicks round in a second.", startFt: 1000, points: 160 },
  { id: "inverted", name: "Upside-down pass", how: "Half a roll and let go: it stays upside down. Push a little to climb, pull a little to go down.", startFt: 500, points: 110 },
  { id: "knife", name: "Knife edge", how: "Wings straight up and down, and the top pedal to hold the nose up: the side of the body does the flying.", startFt: 600, points: 120 },
  { id: "tailslide", name: "Tail slide", how: "Straight up with the power off until it stops and slides backward. Hold on: the nose swaps ends by itself.", startFt: 1500, points: 220 },
];
export const figure = (id: FigureId): Figure => FIGURES.find((f) => f.id === id)!;

/** What a figure asks for at one moment; `stays` flies that moment with "real controls" (see StuntEnv). */
export type FigureInput = StuntInput & { stays?: boolean };
type Ask = Partial<FigureInput>;
type Script = Generator<Ask, void, void>;

/** Flies one figure: call `next` every step until it gives null. */
export class FigurePilot {
  private readonly run: Script;
  private last = 0;
  private rolled = 0;
  /** Seconds it has been flying. */
  time = 0;

  readonly id: FigureId;
  private readonly s: FlightState;

  constructor(id: FigureId, s: FlightState) {
    this.id = id;
    this.s = s;
    this.run = this[id]();
  }

  next(dt: number): FigureInput | null {
    this.time += dt;
    this.last = dt;
    this.rolled += (this.s.air?.p ?? 0) * dt;
    const r = this.run.next();
    if (r.done || this.time > 75) return null;
    return { roll: 0, pitch: 0, rudder: 0, throttle: 1, brake: 0, ...r.value };
  }

  // ---- what it looks at
  private get kt(): number {
    return indicated(this.s.speed, this.s.alt) / KT;
  }
  private get nose() {
    return noseOf(this.s);
  }
  private get over(): boolean {
    return Math.abs(this.nose.bank) > 90;
  }

  // ---- pieces of figures
  /** Wings level and fast enough: a shallow dive if it has to (and no faster than that). */
  private *speed(kt: number, most = 1): Script {
    for (let t = 0; t < 14 && (this.kt < kt - 3 || Math.abs(this.nose.bank) > 4 || Math.abs(this.s.gamma) > 25); t += this.last) yield { throttle: most, hold: { bank: 0, vs: this.kt < kt ? -12 : 0 } };
    for (let t = 0; t < 2.5 && Math.abs(this.s.gamma) > 1.5; t += this.last) yield { throttle: most, hold: { bank: 0, vs: 0 } };
  }
  private *slow(kt: number): Script {
    for (let t = 0; t < 16 && this.kt > kt; t += this.last) yield { throttle: 0, hold: { bank: 0, vs: 0 } };
  }
  private *wait(s: number, ask: Ask = {}): Script {
    for (let t = 0; t < s; t += this.last) yield ask;
  }
  /** Wings and nose level again. */
  private *settle(): Script {
    for (let t = 0; t < 6 && (Math.abs(this.nose.bank) > 4 || Math.abs(this.s.gamma) > 3); t += this.last) yield { hold: { bank: 0, vs: 0 } };
  }
  /** Round and round the roll axis by this many degrees, then stop it. */
  private *rollBy(deg: number, ask: Ask = {}): Script {
    this.rolled = 0;
    const dir = Math.sign(deg);
    for (let t = 0; t < 6; t += this.last) {
      const left = Math.abs(deg) - this.rolled * dir;
      if (left < Math.abs(this.s.air?.p ?? 0) * 0.07 + 1) return;
      yield { roll: dir * clamp(left / 40, 0.35, 1), stays: true, ...ask };
    }
  }
  /** Pointing down, gathering speed: roll so that the pull-out ends on this heading. */
  private *down(heading: number, kt: number, throttle: number): Script {
    for (let t = 0; t < 7; t += this.last) {
      const u = noseAxes(this.s).u, err = angleDiff(heading, Math.atan2(u[0], u[1]) / DEG);
      if (this.kt >= kt && (Math.abs(err) < 2 || this.kt > kt + 25)) return;
      yield { throttle, stays: true, roll: this.nose.pitch < -45 ? clamp(err * 0.035, -0.6, 0.6) : 0 };
    }
  }
  /** Over the top of a loop: pull hard at the bottom, lightly floating over the top so that it comes out round. */
  private pulling(): Ask {
    return { pitch: 0.5 + 0.28 * Math.cos((this.over ? 180 - this.nose.pitch : this.nose.pitch) * DEG) };
  }
  private *up(): Script {
    for (let t = 0; t < 8 && this.nose.pitch < 84 && !this.over; t += this.last) yield { pitch: 0.72 };
  }

  // ---- the figures
  private *loop(): Script {
    yield* this.speed(138);
    for (let t = 0; t < 6 && !this.over; t += this.last) yield this.pulling();
    for (let t = 0; t < 10 && this.over; t += this.last) yield this.pulling();
    for (let t = 0; t < 8 && this.s.gamma < -4; t += this.last) yield { pitch: 0.84 };
    yield* this.settle();
  }
  private *roll(): Script {
    yield* this.speed(125);
    for (let t = 0; t < 2 && this.s.gamma < 7; t += this.last) yield { pitch: 0.35 };
    yield* this.rollBy(360, { stays: false });
    yield* this.settle();
  }
  private *halfLoop(): Script {
    yield* this.speed(142);
    for (let t = 0; t < 6 && !this.over; t += this.last) yield this.pulling();
    for (let t = 0; t < 8 && this.nose.pitch > 4; t += this.last) yield this.pulling();
  }
  private *immelmann(): Script {
    yield* this.halfLoop();
    yield* this.rollBy(180);
    yield* this.settle();
    yield* this.wait(1);
  }
  private *cuban(): Script {
    for (let k = 0; k < 2; k++) {
      yield* this.halfLoop();
      for (let t = 0; t < 6 && this.s.gamma > -40; t += this.last) yield this.pulling();
      yield* this.wait(0.7, { stays: true });
      yield* this.rollBy(180);
      yield* this.wait(0.5, { stays: true });
      for (let t = 0; t < 6 && this.s.gamma < -3; t += this.last) yield { pitch: 0.55 };
    }
    yield* this.settle();
  }
  private *hammerhead(): Script {
    yield* this.speed(145);
    const from = trackOf(this.s);
    yield* this.up();
    for (let t = 0; t < 12 && this.kt > 27; t += this.last) yield {};
    for (let t = 0; t < 5 && this.nose.pitch > -80 && this.kt < 60; t += this.last) yield { rudder: -1, stays: true };
    yield* this.down(from + 180, 80, 1);
    for (let t = 0; t < 8 && this.s.gamma < -4; t += this.last) yield { pitch: 0.6 };
    yield* this.settle();
  }
  private *spin(): Script {
    yield* this.slow(58);
    const from = trackOf(this.s);
    for (let t = 0; t < 14 && (this.s.air?.turns ?? 0) < 2.7; t += this.last) yield { throttle: 0, pitch: 1, rudder: t > 0.3 ? 1 : 0 };
    for (let t = 0; t < 4 && this.s.air?.auto; t += this.last) yield { throttle: 0, rudder: -1 };
    yield* this.down(from, 80, 0.3);
    for (let t = 0; t < 8 && this.s.gamma < -4; t += this.last) yield { pitch: 0.55, throttle: 0.7 };
    yield* this.settle();
  }
  private *snap(): Script {
    if (this.kt > 112) yield* this.slow(106);
    else yield* this.speed(100);
    for (let t = 0; t < 2 && this.s.gamma < 6; t += this.last) yield { pitch: 0.3 };
    for (let t = 0; t < 3 && (this.s.air?.turns ?? 0) < 0.8; t += this.last) yield { pitch: 1, rudder: 1 };
    yield* this.wait(0.3, { rudder: -0.5 });
    yield* this.wait(1.2);
    yield* this.settle();
  }
  private *inverted(): Script {
    yield* this.speed(130);
    for (let t = 0; t < 2 && this.s.gamma < 4; t += this.last) yield { pitch: 0.3 };
    yield* this.rollBy(180);
    yield* this.wait(7);
    yield* this.rollBy(180);
    yield* this.settle();
  }
  private *knife(): Script {
    yield* this.speed(150);
    for (let t = 0; t < 2 && this.s.gamma < 8; t += this.last) yield { pitch: 0.35 };
    yield* this.rollBy(90);
    for (let t = 0; t < 5; t += this.last) {
      const b = this.nose.bank;
      yield { roll: clamp((90 - b) * 0.03, -0.3, 0.3), rudder: -clamp(0.75 - this.s.gamma * 0.08, 0.1, 1), pitch: -0.03, stays: true };
    }
    yield* this.rollBy(-90);
    yield* this.settle();
  }
  private *tailslide(): Script {
    yield* this.speed(145);
    const from = trackOf(this.s);
    yield* this.up();
    for (let t = 0; t < 12 && this.s.vs > -1; t += this.last) yield { throttle: this.kt > 70 ? 1 : 0 };
    for (let t = 0; t < 8 && (this.nose.pitch > -50 || this.kt < 45); t += this.last) yield { throttle: 0, stays: true };
    yield* this.down(from, 80, 0.6);
    for (let t = 0; t < 8 && this.s.gamma < -4; t += this.last) yield { pitch: 0.55 };
    yield* this.settle();
  }
}
