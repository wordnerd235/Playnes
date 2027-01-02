// The stunt biplane in Free Flight: its own flying, "Show me", naming and counting the stunts, the airshow and the smoke.
// flight.ts hands it the controls each step and gets the flight's events back; everything else a playne does stays there.
import { note } from "./freezes.ts";
import type { Engine } from "../engine/types.ts";
import { RIGS } from "../data/rigs.ts";
import { stepBiplane, type StuntEnv, type StuntEvent, type StuntInput } from "../sim/biplane.ts";
import { FigurePilot } from "../sim/figures.ts";
import { KT, distance, type LatLon } from "../sim/geo.ts";
import type { FlightState } from "../sim/physics.ts";
import { Airshow, SHOW, StuntWatcher, figure, medalFor, type FigureId, type Medal, type ShowLine, type StuntDone } from "./stunts.ts";
import { SmokeMaker } from "./smoke.ts";

const FT = 0.3048;

export interface ShowResult {
  score: number;
  medal: Medal;
  lines: ShowLine[];
  low: number;
  /** It ended by landing: no card in the middle of the landing roll. */
  landed: boolean;
}

export interface StuntHooks {
  toast(text: string, kind: "big" | "good" | "info"): void;
  /** A stunt flown by the player. */
  done(d: StuntDone): void;
  showOver(r: ShowResult): void;
  sfx(name: "ding" | "star" | "click" | "cheer"): void;
}

export class StuntFlight {
  readonly smoke: SmokeMaker;
  smokeOn = false;
  /** What the stick, pedals and power were at the last step (for drawing the ailerons, the rudder...). */
  shown: StuntInput = { roll: 0, pitch: 0, rudder: 0, throttle: 0, brake: 0 };
  private watcher = new StuntWatcher();
  private landed = false;
  private show: { s: Airshow; centre: LatLon; begun: boolean } | null = null;
  private demo: { id: FigureId; pilot: FigurePilot | null; pulled: number } | null = null;

  constructor(engine: Engine, private hooks: StuntHooks, public color: number) {
    this.smoke = new SmokeMaker(engine, RIGS.s2b?.smoke ?? [[0, 0, 0]]);
  }

  /** The co-pilot is flying a figure. */
  get showing(): FigureId | null {
    return this.demo?.id ?? null;
  }
  /** The airshow's clock and score, or null. */
  get clock(): { left: number; score: number; begun: boolean } | null {
    return this.show ? { left: this.show.s.left, score: this.show.s.score, begun: this.show.begun } : null;
  }

  showMe(id: FigureId): void {
    this.demo = { id, pilot: null, pulled: 0 };
    this.hooks.toast(figure(id).name, "good");
  }
  stopDemo(text: string | null = "You have the controls"): void {
    if (!this.demo) return;
    this.demo = null;
    this.watcher.reset();
    if (text) this.hooks.toast(text, "info");
  }

  startShow(centre: LatLon): void {
    this.demo = null;
    this.show = { s: new Airshow(), centre: { lat: centre.lat, lon: centre.lon }, begun: false };
    this.smokeOn = true;
    this.watcher.reset();
    this.hooks.toast("Airshow: it starts at 500 feet", "good");
  }
  /** Over: with its card, or not (left, or crashed). */
  endShow(card: boolean): void {
    const q = this.show;
    if (!q) return;
    this.show = null;
    if (!card || !q.begun) return;
    this.hooks.sfx("cheer");
    this.hooks.showOver({ score: q.s.score, medal: medalFor(q.s.score), lines: q.s.lines, low: q.s.low, landed: this.landed });
  }

  toggleSmoke(): void {
    this.smokeOn = !this.smokeOn;
    note(`smoke ${this.smokeOn ? "on" : "off"}`);
  }

  /** One step of flying. `inp.hold`: the map's autopilot, the turn back at the map's edge or the landing help has it. */
  step(s: FlightState, inp: StuntInput, env: StuntEnv, dt: number): StuntEvent[] {
    const agl = (s.alt - env.groundHeight) / FT;
    let c: StuntInput = inp, stays = env.stays;
    const d = this.demo;
    if (d) {
      d.pulled = Math.hypot(inp.roll, inp.pitch) > 0.5 || Math.abs(inp.rudder) > 0.5 ? d.pulled + dt : 0;
      if (s.onGround || inp.hold) this.stopDemo(null);
      else if (d.pulled > 0.25) this.stopDemo();
      else if (!d.pilot) {
        // Up to a safe height first, level.
        const ready = agl >= figure(d.id).startFt && Math.abs(s.gamma) < 12 && Math.abs(s.bank) < 10;
        if (ready) d.pilot = new FigurePilot(d.id, s);
        c = { roll: 0, pitch: 0, rudder: 0, throttle: 1, brake: 0, hold: { bank: 0, vs: agl < figure(d.id).startFt ? (s.speed > 85 * KT ? 11 : 4) : 0 } };
      }
      if (this.demo?.pilot) {
        const f = this.demo.pilot.next(dt);
        if (f) {
          c = f;
          stays = f.stays ?? false;
        } else this.stopDemo(`${figure(this.demo.id).name}. Your turn!`);
      }
    }
    const byHand = !this.demo;
    const events = stepBiplane(s, c, { ...env, stays }, dt);
    this.shown = c;
    for (const e of events) if (e.type === "touchdown" && this.show?.begun) {
        this.landed = true;
        this.endShow(true);
        this.landed = false;
      }
    const done = this.watcher.update(s, events, dt);
    if (done && byHand && !inp.hold) this.count(s, done);
    this.runShow(s, agl, inp, dt);
    return events;
  }

  private count(s: FlightState, d: StuntDone): void {
    const q = this.show, stars = "★".repeat(d.stars) + "☆".repeat(3 - d.stars), name = figure(d.id).name;
    if (q?.begun && distance(s, q.centre) > SHOW.farM) {
      this.hooks.toast("Too far off: fly back over the crowd", "info");
      return;
    }
    const line = q?.begun ? q.s.add(d, this.smokeOn) : null;
    this.hooks.toast(line ? `${name} ${stars} +${line.points}` : `${name} ${stars}`, "big");
    this.hooks.sfx("star");
    this.hooks.done(d);
  }

  private runShow(s: FlightState, agl: number, inp: StuntInput, dt: number): void {
    const q = this.show;
    if (!q) return;
    if (!q.begun) {
      if (s.onGround || agl < 500) return;
      q.begun = true;
      q.centre = { lat: s.lat, lon: s.lon };
      this.hooks.toast("Showtime!", "big");
      this.hooks.sfx("cheer");
      return;
    }
    const landing = s.onGround || (inp.throttle < 0.3 && Math.abs(s.gamma) < 12 && Math.abs(s.bank) < 30);
    const say = q.s.tick(dt, agl, landing);
    if (say === "low") this.hooks.toast(`Too low! ${SHOW.floorFt} feet is the lowest: −25`, "info");
    if (say === "over") this.endShow(true);
  }

  destroy(): void {
    this.smoke.destroy();
  }
}
