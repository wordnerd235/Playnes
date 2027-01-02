// The little picture row in the corner while the touch controls are hidden (cleanView.ts): speed brakes,
// flaps, wheels and power. Owner, 23 Dec 2026: "still have a simple, small visual indication of the
// throttle, flap position, wheel position", then "visuals for controller hud for the flaps that show
// the speed needed for each position as well as one for speed brakes on/off". Each part looks like
// what it stands for: a filling bar, a wing whose flap swings down with the speed for each step
// beside it, three wheels that turn green, a plate that stands up in the wind.

import { ROTOR_WORDS } from "../sim/tiltrotor.ts";
import { setAttr, setStyle, setText } from "./dom.ts";

const el = (tag: string, cls: string, html = ""): HTMLElement => {
  const e = document.createElement(tag);
  e.className = cls;
  e.innerHTML = html;
  return e;
};

const FLAP_WORD = ["UP", "1", "2", "FULL"];
/** How far the drawn flap swings down for each step, degrees. */
const FLAP_DEG = [0, 14, 28, 44];

export interface MiniStateData {
  /** 0..1 */
  power: number;
  flaps: number;
  /** Going faster than the flaps that are out allow. */
  flapsTooFast: boolean;
  /** Fastest speed for each flap step (1, 2, FULL), knots. */
  flapLimitsKt: number[];
  /** Speed now, knots (0 on the ground, where every step is fine). */
  speedKt: number;
  gearDown: boolean;
  fixedGear: boolean;
  /** Speed brakes: null = this playne has none, else whether they're out. */
  airbrake: boolean | null;
  /** They would come out if asked now. */
  airbrakeOk: boolean;
  /** What the controller's X does now, or false. */
  use: string | false;
  /** The Chinook: no flaps, and the middle of the lever is "hover". */
  heli: boolean;
  /** The Osprey: its rotors' angle (degrees up from straight ahead), shown in place of the flaps. */
  nacelle: number | null;
  /** The stunt biplane has no flaps at all. */
  noFlaps?: boolean;
}

export class MiniState {
  readonly el = el("div", "clean-state");
  private fill: HTMLElement;
  private power: HTMLElement;
  private flap: Element;
  private plate: Element;
  private steps: { row: HTMLElement; word: HTMLElement; speed: HTMLElement }[];
  private rotor: Element;
  private words: Record<"flaps" | "gear" | "brake" | "use", HTMLElement>;
  private parts: Record<"use" | "power" | "flaps" | "gear" | "brake", HTMLElement>;

  constructor() {
    const part = (cls: string, picture: string, word: string) => {
      const p = el("div", `mini ${cls}`, `<div class="mini-pic">${picture}</div><b>${word}</b>`);
      this.el.append(p);
      return p;
    };
    const svg = (inner: string) => `<svg viewBox="0 0 48 32" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;
    const steps = FLAP_WORD.slice(1).map((w) => `<div class="mini-step"><i>${w}</i><span></span></div>`).join("");
    this.parts = {
      use: part("mini-use", `<span class="mini-x">X</span>`, ""),
      brake: part("mini-brake", svg(`<path d="M5 25h38"/><path class="mini-plate" d="M27 25L18 8" stroke-width="5"/><path class="mini-wind" d="M5 12h7M4 18h10" opacity=".6"/>`), "BRAKE IN"),
      flaps: part("mini-flaps", `${svg(`<path d="M4 14C7 7 18 7 30 11.5L30 16C20 18 8 18 4 14Z" fill="currentColor"/><path class="mini-flap" d="M31.5 12.2L45 15.2L31.5 16.4Z" fill="currentColor"/><g class="mini-rotor"><path d="M9 21L15 17.5H29Q33 17.5 33 21Q33 24.5 29 24.5H15Z" fill="currentColor"/><path d="M9 6V36"/></g>`)}<div class="mini-steps">${steps}</div>`, "UP"),
      gear: part("mini-gear", svg(`<circle cx="24" cy="8" r="5"/><circle cx="10" cy="23" r="6"/><circle cx="38" cy="23" r="6"/>`), "UP"),
      power: part("mini-power", `<div class="mini-bar"><i></i></div>`, "0%"),
    };
    const word = (k: keyof typeof this.parts) => this.parts[k].querySelector(":scope > b") as HTMLElement;
    this.fill = this.parts.power.querySelector("i")!;
    this.power = word("power");
    this.flap = this.parts.flaps.querySelector(".mini-flap")!;
    this.rotor = this.parts.flaps.querySelector(".mini-rotor")!;
    this.plate = this.parts.brake.querySelector(".mini-plate")!;
    this.steps = [...this.parts.flaps.querySelectorAll<HTMLElement>(".mini-step")].map((row) => ({ row, word: row.querySelector("i")!, speed: row.querySelector("span")! }));
    this.words = { flaps: word("flaps"), gear: word("gear"), brake: word("brake"), use: word("use") };
    this.parts.use.hidden = true;
  }

  update(d: MiniStateData): void {
    const pct = Math.round(d.power * 100);
    setStyle(this.fill, "height", `${pct}%`);
    setText(this.power, `${pct}%`);
    const p = this.parts;
    const hide = (e: HTMLElement, h: boolean) => {
      if (e.hidden !== h) e.hidden = h;
    };
    p.power.classList.toggle("hover-mark", d.heli);
    const tilt = d.nacelle !== null;
    hide(p.flaps, (d.heli && !tilt) || !!d.noFlaps);
    p.flaps.classList.toggle("rotors", tilt);
    if (tilt) setAttr(this.rotor, "transform", `rotate(${Math.round(d.nacelle!)} 22 21)`);
    else setAttr(this.flap, "transform", `rotate(${FLAP_DEG[d.flaps] ?? 0} 31 13.5)`);
    const words = tilt ? ROTOR_WORDS : FLAP_WORD;
    setText(this.words.flaps, tilt ? `${Math.round(d.nacelle!)}°` : words[d.flaps] ?? "");
    p.flaps.classList.toggle("on", d.flaps > 0 && !d.flapsTooFast);
    p.flaps.classList.toggle("warn", d.flapsTooFast);
    this.steps.forEach(({ row, word, speed }, i) => {
      setText(word, words[i + 1]);
      const most = Math.floor((d.flapLimitsKt[i] ?? 0) / 5) * 5; // (as on the flap lever)
      setText(speed, `${most} kt`);
      row.classList.toggle("ok", d.speedKt <= (d.flapLimitsKt[i] ?? 0));
      row.classList.toggle("now", d.flaps === i + 1);
    });
    hide(p.gear, d.fixedGear);
    p.gear.classList.toggle("on", d.gearDown);
    setText(this.words.gear, d.gearDown ? "DOWN" : "UP");
    hide(p.brake, d.airbrake === null);
    p.brake.classList.toggle("on", !!d.airbrake);
    p.brake.classList.toggle("off", !d.airbrake && !d.airbrakeOk);
    setAttr(this.plate, "transform", d.airbrake ? "" : "rotate(-57 27 25)");
    setText(this.words.brake, d.airbrake ? "BRAKE OUT" : "BRAKE IN");
    hide(p.use, !d.use);
    if (d.use) setText(this.words.use, d.use.toUpperCase());
  }
}
