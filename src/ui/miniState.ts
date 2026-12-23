// The little picture row in the corner while the touch controls are hidden (cleanView.ts): power, flaps,
// wheels, and the air brake while it's out. Owner, 23 Dec 2026: "still have a simple, small visual
// indication of the throttle, flap position, wheel position". Each part looks like what it
// stands for, with a word or number under it: a filling bar, a wing whose flap swings down, three
// wheels that turn green, a plate standing up in the wind.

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
  gearDown: boolean;
  fixedGear: boolean;
  airbrake: boolean;
  /** The Chinook: no flaps, and the middle of the lever is "hover". */
  heli: boolean;
}

export class MiniState {
  readonly el = el("div", "clean-state");
  private fill: HTMLElement;
  private power: HTMLElement;
  private flap: Element;
  private words: Record<"flaps" | "gear", HTMLElement>;
  private parts: Record<"power" | "flaps" | "gear" | "brake", HTMLElement>;

  constructor() {
    const part = (cls: string, picture: string, word: string) => {
      const p = el("div", `mini ${cls}`, `<div class="mini-pic">${picture}</div><b>${word}</b>`);
      this.el.append(p);
      return p;
    };
    const svg = (inner: string) => `<svg viewBox="0 0 48 32" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;
    this.parts = {
      brake: part("mini-brake", svg(`<path d="M5 25h38"/><path d="M27 25L18 8" stroke-width="5"/><path d="M5 12h7M4 18h10" opacity=".6"/>`), "BRAKE"),
      flaps: part("mini-flaps", svg(`<path d="M4 14C7 7 18 7 30 11.5L30 16C20 18 8 18 4 14Z" fill="currentColor"/><path class="mini-flap" d="M31.5 12.2L45 15.2L31.5 16.4Z" fill="currentColor"/>`), "UP"),
      gear: part("mini-gear", svg(`<circle cx="24" cy="8" r="5"/><circle cx="10" cy="23" r="6"/><circle cx="38" cy="23" r="6"/>`), "UP"),
      power: part("mini-power", `<div class="mini-bar"><i></i></div>`, "0%"),
    };
    this.fill = this.parts.power.querySelector("i")!;
    this.power = this.parts.power.querySelector("b")!;
    this.flap = this.parts.flaps.querySelector(".mini-flap")!;
    this.words = { flaps: this.parts.flaps.querySelector("b")!, gear: this.parts.gear.querySelector("b")! };
  }

  update(d: MiniStateData): void {
    const pct = Math.round(d.power * 100);
    setStyle(this.fill, "height", `${pct}%`);
    setText(this.power, `${pct}%`);
    const p = this.parts;
    p.power.classList.toggle("hover-mark", d.heli);
    if (p.flaps.hidden !== d.heli) p.flaps.hidden = d.heli;
    setAttr(this.flap, "transform", `rotate(${FLAP_DEG[d.flaps] ?? 0} 31 13.5)`);
    setText(this.words.flaps, FLAP_WORD[d.flaps] ?? "");
    p.flaps.classList.toggle("on", d.flaps > 0 && !d.flapsTooFast);
    p.flaps.classList.toggle("warn", d.flapsTooFast);
    if (p.gear.hidden !== d.fixedGear) p.gear.hidden = d.fixedGear;
    p.gear.classList.toggle("on", d.gearDown);
    setText(this.words.gear, d.gearDown ? "DOWN" : "UP");
    if (p.brake.hidden === d.airbrake) p.brake.hidden = !d.airbrake;
  }
}
