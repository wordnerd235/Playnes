// The stunt biplane: which figure was that, and how well was it flown? And the airshow that counts them.
// (Pure sums over the flight's own state: tests/biplane.test.ts flies every figure through it.)
import { noseAxes, trackOf, type StuntEvent } from "../sim/biplane.ts";
import { FIGURES, figure, type FigureId } from "../sim/figures.ts";
import { KT, angleDiff } from "../sim/geo.ts";
import { indicated, type FlightState } from "../sim/physics.ts";

export interface StuntDone {
  id: FigureId;
  /** 1 to 3: how close it came out to where and how high it went in. */
  stars: number;
}

const near = (v: number, three: number, two: number) => (v <= three ? 3 : v <= two ? 2 : 1);

/** Follows the flight and says when a figure has been finished. */
export class StuntWatcher {
  private t = 0;
  /** The last time it flew level and upright: where a figure is measured from. */
  private from = { hdg: 0, alt: 0, kt: 0, t: 0 };
  /** Where in a loop: on the way up, over the top, on the way down. */
  private loop: "" | "up" | "top" | "down" = "";
  private rolled = 0;
  private rolling = 0;
  private still = 0;
  private rollFrom = { hdg: 0, alt: 0 };
  private halves = { n: 0, t: -99, hdg: 0, alt: 0 };
  /** Straight up, and what happened there. */
  private vertical = 0;
  private yawed = 0;
  private slid = 0;
  private turned: "" | "hammerhead" | "tailslide" = "";
  private auto = { turns: 0, kt: 0, on: false, done: "" as "" | "snap" | "spin" };
  private onBack = { t: 0, alt: 0, done: false };
  private onSide = { t: 0, alt: 0, done: false };

  reset(): void {
    Object.assign(this, { loop: "", rolled: 0, rolling: 0, still: 0, vertical: 0, yawed: 0, slid: 0, turned: "" });
    this.halves.n = 0;
    this.auto = { turns: 0, kt: 0, on: false, done: "" };
    this.onBack = { t: 0, alt: 0, done: false };
    this.onSide = { t: 0, alt: 0, done: false };
  }

  update(s: FlightState, events: StuntEvent[], dt: number): StuntDone | null {
    this.t += dt;
    const air = s.air;
    if (s.onGround || !air) {
      this.reset();
      return null;
    }
    if (events.some((e) => e.type === "touchdown")) this.reset();
    const a = noseAxes(s), up = a.u[2], nose = a.f[2], kt = indicated(s.speed, s.alt) / KT, level = Math.abs(s.gamma) < 15 && Math.abs(nose) < 0.35;
    const upright = up > 0.8 && level;

    // ---- one wing stalled: a snap roll or a spin
    if (air.auto) {
      if (!this.auto.on) this.auto = { turns: 0, kt, on: true, done: "" };
      this.auto.turns = Math.max(this.auto.turns, air.turns);
      this.loop = "";
      this.rolled = this.rolling = this.vertical = 0;
      this.turned = "";
      return null;
    }
    if (this.auto.on) {
      this.auto.on = false;
      this.auto.done = this.auto.turns >= 1 && this.auto.kt < 80 ? "spin" : this.auto.turns >= 0.6 && this.auto.kt >= 80 ? "snap" : "";
    }

    // ---- rolling about its own length
    const p = air.p;
    if (Math.abs(p) > 25) {
      if (this.rolling && Math.sign(p) !== this.rolling) this.rolled = 0;
      if (!this.rolled) this.rollFrom = { hdg: trackOf(s), alt: s.alt };
      this.rolling = Math.sign(p);
      this.rolled += p * dt;
      this.still = 0;
    } else {
      this.rolled += this.rolled ? p * dt : 0;
      this.still += dt;
      // (A rest half way round, upside down say: what comes after is another roll.)
      if (this.still > 1.5 && !this.loop) this.rolled = this.rolling = 0;
    }

    // ---- straight up
    if (nose > 0.9) {
      this.vertical += dt;
      if (this.vertical < 0.5) this.yawed = this.slid = 0;
    }
    if (this.vertical > 1 && kt < 45) {
      this.yawed += Math.abs(air.y) * dt;
      const back = -(air.v[0] * a.f[0] + air.v[1] * a.f[1] + air.v[2] * a.f[2]);
      if (nose > 0.3) this.slid = Math.max(this.slid, back);
    }
    if (this.vertical > 1 && nose < -0.75) {
      this.turned = this.slid > 2 && this.yawed < 110 ? "tailslide" : this.yawed > 100 ? "hammerhead" : "";
      this.vertical = 0;
      if (this.turned) this.loop = "";
    }

    // ---- round a loop
    const noRoll = Math.abs(this.rolled) < 50;
    if (nose > 0.9 && noRoll && !this.loop) this.loop = "up";
    if (this.loop === "up" && up < -0.6 && nose < 0.3) {
      this.loop = "top";
      this.rolled = 0;
    } else if (this.loop === "top" && nose < -0.9 && noRoll) this.loop = "down";

    let out: StuntDone | null = null;
    const done = (id: FigureId, stars: number) => (out = { id, stars });
    if (up < -0.85 && level) {
      if (!this.onBack.t) this.onBack.alt = s.alt;
      this.onBack.t += dt;
      if (this.onBack.t > 4 && !this.onBack.done) {
        this.onBack.done = true;
        this.loop = "";
        done("inverted", near(Math.abs(s.alt - this.onBack.alt), 25, 70));
      }
    } else if (up > 0) this.onBack = { t: 0, alt: 0, done: false };
    // (Flying on its side is not a steep turn: the nose isn't being pulled round.)
    if (Math.abs(up) < 0.35 && Math.abs(nose) < 0.5 && Math.abs(s.gamma) < 25 && Math.abs(air.q) < 14 && Math.abs(p) < 40) {
      if (!this.onSide.t) this.onSide.alt = s.alt;
      this.onSide.t += dt;
      if (this.onSide.t > 3 && !this.onSide.done) {
        this.onSide.done = true;
        done("knife", near(Math.abs(s.alt - this.onSide.alt), 30, 80));
      }
    } else if (Math.abs(up) > 0.6) this.onSide = { t: 0, alt: 0, done: false };

    // ---- level and the right way up again: what was that?
    if (upright && !out) {
      const hdg = trackOf(s), turnedBy = Math.abs(angleDiff(hdg, this.from.hdg)), high = s.alt - this.from.alt;
      if (this.turned) {
        if (this.turned === "hammerhead") done("hammerhead", near(Math.abs(180 - turnedBy), 18, 40));
        else done("tailslide", this.slid > 5 ? 3 : this.slid > 3 ? 2 : 1);
      } else if (this.auto.done === "spin") done("spin", this.auto.turns >= 2.5 ? 3 : this.auto.turns >= 1.7 ? 2 : 1);
      else if (this.auto.done === "snap") done("snap", Math.min(near(turnedBy, 32, 50), near(Math.abs(high), 60, 120)));
      else if (this.loop === "down") done("loop", Math.min(near(turnedBy, 12, 30), near(Math.abs(high), 70, 160)));
      else if (this.loop === "top" && Math.abs(this.rolled) > 130) {
        if (high > 90 && Math.abs(s.alt - this.rollFrom.alt) < 75 && turnedBy > 120) {
          done("immelmann", Math.min(near(180 - turnedBy, 12, 30), near(Math.abs(s.alt - this.rollFrom.alt), 25, 60)));
        } else if (this.t - this.halves.t < 30 && this.halves.n === 1) {
          done("cuban", Math.min(near(Math.abs(angleDiff(hdg, this.halves.hdg)), 15, 35), near(Math.abs(s.alt - this.halves.alt), 150, 250)));
          this.halves.n = 0;
        } else this.halves = { n: 1, t: this.t, hdg: this.from.hdg, alt: this.from.alt };
      } else if (!this.loop && Math.abs(this.rolled) > 320 && !this.onBack.done && !this.onSide.done) {
        done("roll", Math.min(near(Math.abs(angleDiff(hdg, this.rollFrom.hdg)), 10, 25), near(Math.abs(s.alt - this.rollFrom.alt), 35, 90)));
      }
      const gone = this.loop || this.turned || this.auto.done || out;
      if (gone || this.still > 0.5) this.rolled = this.rolling = 0;
      if (gone) this.vertical = 0;
      this.loop = "";
      this.turned = "";
      this.auto.done = "";
      if (Math.abs(p) < 15 || gone) this.from = { hdg, alt: s.alt, kt, t: this.t };
    }
    return out;
  }
}

// ---------------------------------------------------------------- the airshow

export type Medal = "gold" | "silver" | "bronze" | null;
export const SHOW = { seconds: 180, floorFt: 300, farM: 4000, gold: 900, silver: 600, bronze: 300 };
export const medalFor = (score: number): Medal => (score >= SHOW.gold ? "gold" : score >= SHOW.silver ? "silver" : score >= SHOW.bronze ? "bronze" : null);

export interface ShowLine {
  id: FigureId;
  stars: number;
  points: number;
}

/** Three minutes over the airfield: every figure counts, a different one each time counts most. */
export class Airshow {
  left = SHOW.seconds;
  score = 0;
  readonly lines: ShowLine[] = [];
  private lowFor = 0;
  /** Times it went under the floor. */
  low = 0;

  /** The points for a figure: a third for each star, half again and less for the same one again, a tenth more with smoke on. */
  add(d: StuntDone, smoke: boolean): ShowLine {
    const before = this.lines.filter((l) => l.id === d.id).length;
    const points = Math.round((figure(d.id).points * (d.stars / 3) * 0.5 ** before * (smoke ? 1.1 : 1)) / 5) * 5;
    const line = { ...d, points };
    this.lines.push(line);
    this.score += points;
    return line;
  }

  /** Returns what to say: "low" (points off), "over" when the time is up. */
  tick(dt: number, aglFt: number, landing: boolean): "low" | "over" | null {
    this.left = Math.max(0, this.left - dt);
    if (this.left === 0) return "over";
    if (aglFt < SHOW.floorFt && !landing) {
      if (this.lowFor === 0) {
        this.lowFor = dt;
        this.low++;
        this.score = Math.max(0, this.score - 25);
        return "low";
      }
      this.lowFor += dt;
      if (this.lowFor > 4) this.lowFor = 0;
    } else if (aglFt > SHOW.floorFt + 50) this.lowFor = 0;
    return null;
  }

  get different(): number {
    return new Set(this.lines.map((l) => l.id)).size;
  }
}

/** Wings paid the first time a figure is flown, and the first time each medal is won. */
export const FIRST_STUNT = 40;
export const MEDAL_WINGS: Record<"gold" | "silver" | "bronze", number> = { bronze: 75, silver: 150, gold: 300 };
export { FIGURES, figure, type FigureId };
