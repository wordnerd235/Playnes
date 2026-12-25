// On-screen controls for walking: a thumb stick that appears wherever the left thumb lands, drag
// anywhere else to look around, and big buttons for jumping, the current action ("Climb in"),
// first / third person and pause. Keyboard and game controller go through Controls.walkInput().

import { clamp } from "../sim/geo.ts";
import { ICONS } from "./icons.ts";
import { toggleCleanView } from "./cleanView.ts";

const el = (tag: string, cls: string, html = ""): HTMLElement => {
  const e = document.createElement(tag);
  e.className = cls;
  if (html) e.innerHTML = html;
  return e;
};

export class WalkPad {
  root: HTMLElement;
  /** Stick: x right, y forward, -1..1. */
  stick = { x: 0, y: 0 };
  private jumpQueued = false;
  onLook: (dYaw: number, dPitch: number) => void = () => {};
  onAction: () => void = () => {};
  onOther: () => void = () => {};
  onView: () => void = () => {};
  onPause: () => void = () => {};
  onSay: () => void = () => {};
  onHud: () => void = () => {};
  onFly: () => void = () => {};
  private sayBtn: HTMLButtonElement;
  private hudBtn: HTMLButtonElement;
  private flyBtn: HTMLButtonElement;
  private actionBtn: HTMLButtonElement;
  private otherBtn: HTMLButtonElement;
  private hintEl: HTMLElement;
  private stickBase: HTMLElement;
  private stickKnob: HTMLElement;
  private rest: () => void = () => {};

  constructor(parent: HTMLElement) {
    this.root = el("div", "walk-pad");
    const area = el("div", "walk-area");
    this.stickBase = el("div", "walk-stick");
    this.stickKnob = el("div", "walk-knob");
    this.stickBase.append(this.stickKnob);
    // On touch screens the stick rests in the bottom-left corner, so you can see where to put
    // your thumb; it jumps to wherever the thumb actually lands.
    const touch = navigator.maxTouchPoints > 0 || matchMedia("(pointer: coarse)").matches;
    const rest = () => {
      this.stickBase.style.left = "";
      this.stickBase.style.top = "";
      this.stickKnob.style.transform = "translate(-50%, -50%)";
      this.stickBase.classList.toggle("rest", touch);
      this.stickBase.hidden = !touch;
    };
    this.rest = rest;
    rest();
    area.append(this.stickBase);

    const R = 62; // stick travel, px
    let stickId = -1;
    let origin = { x: 0, y: 0 };
    const looks = new Map<number, { x: number; y: number }>();
    area.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      area.setPointerCapture(e.pointerId);
      const rect = area.getBoundingClientRect();
      // Left part of the screen: the stick (where the thumb lands); anywhere else: look.
      if (stickId < 0 && e.clientX - rect.left < rect.width * 0.42) {
        stickId = e.pointerId;
        origin = { x: e.clientX, y: e.clientY };
        this.stickBase.classList.remove("rest");
        this.stickBase.style.left = `${e.clientX - rect.left}px`;
        this.stickBase.style.top = `${e.clientY - rect.top}px`;
        this.stickBase.hidden = false;
        this.stickKnob.style.transform = "translate(-50%, -50%)";
      } else looks.set(e.pointerId, { x: e.clientX, y: e.clientY });
    });
    area.addEventListener("pointermove", (e) => {
      if (e.pointerId === stickId) {
        let dx = e.clientX - origin.x, dy = e.clientY - origin.y;
        const d = Math.hypot(dx, dy);
        if (d > R) {
          dx *= R / d;
          dy *= R / d;
        }
        this.stickKnob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
        // A little dead zone in the middle, so resting a thumb doesn't creep.
        const dz = (v: number) => (Math.abs(v) < 0.12 ? 0 : (v - Math.sign(v) * 0.12) / 0.88);
        this.stick = { x: dz(clamp(dx / R, -1, 1)), y: dz(clamp(-dy / R, -1, 1)) };
        return;
      }
      const last = looks.get(e.pointerId);
      if (!last) return;
      looks.set(e.pointerId, { x: e.clientX, y: e.clientY });
      this.onLook((e.clientX - last.x) * 0.28, -(e.clientY - last.y) * 0.22);
    });
    const end = (e: PointerEvent) => {
      if (e.pointerId === stickId) {
        stickId = -1;
        this.stick = { x: 0, y: 0 };
        rest();
      }
      looks.delete(e.pointerId);
    };
    area.addEventListener("pointerup", end);
    area.addEventListener("pointercancel", end);
    area.addEventListener("lostpointercapture", end);
    // Mouse wheel / trackpad: look around too.
    area.addEventListener("wheel", (e) => {
      e.preventDefault();
      this.onLook(e.deltaX * 0.1, -e.deltaY * 0.08);
    }, { passive: false });

    const btn = (cls: string, html: string, label: string, fn: () => void) => {
      const b = el("button", `walk-btn ${cls}`, html) as HTMLButtonElement;
      b.type = "button";
      b.setAttribute("aria-label", label);
      b.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        e.stopPropagation();
        fn();
      });
      return b;
    };
    const top = el("div", "walk-top");
    this.sayBtn = btn("small say", `<b>💬</b><span>Say</span>`, "Say something to your friends", () => this.onSay());
    this.sayBtn.hidden = true;
    this.hudBtn = btn("small hudtoggle", `<b>⏱</b><span>Gauges</span>`, "Show or hide the playne's instruments", () => this.onHud());
    this.hudBtn.hidden = true;
    this.flyBtn = btn("small fly", `<b>🎮</b><span>Ask to fly</span>`, "Ask the pilot to let you fly", () => this.onFly());
    this.flyBtn.hidden = true;
    top.append(
      this.flyBtn,
      this.hudBtn,
      this.sayBtn,
      btn("small clean-btn", `${ICONS.touch}<span>Controls</span>`, "Show or hide the touch controls", toggleCleanView),
      btn("small view", `${ICONS.camera}<span>View</span>`, "Switch between your eyes and over your shoulder", () => this.onView()),
      btn("small", `${ICONS.pause}<span>Pause</span>`, "Pause", () => this.onPause()),
    );
    const right = el("div", "walk-right");
    this.actionBtn = btn("action", `<span></span>`, "Action", () => this.onAction());
    this.actionBtn.hidden = true;
    // (Two things within reach, a seat and the door: the second one.)
    this.otherBtn = btn("action other", `<span></span>`, "The other thing in reach", () => this.onOther());
    this.otherBtn.hidden = true;
    right.append(this.otherBtn, this.actionBtn, btn("jump", `<b>⤒</b><span>Jump</span>`, "Jump", () => (this.jumpQueued = true)));
    this.hintEl = el("div", "walk-hint");
    this.hintEl.hidden = true;
    this.root.append(area, top, right, this.hintEl);
    this.root.hidden = true;
    parent.append(this.root);
  }

  /** True once after the jump button was pressed. */
  takeJump(): boolean {
    const j = this.jumpQueued;
    this.jumpQueued = false;
    return j;
  }

  /** The big action button, and the second one beside it: shown with these labels, or hidden (null). */
  setAction(label: string | null, other: string | null = null): void {
    for (const [b, text] of [[this.actionBtn, label], [this.otherBtn, other]] as const) {
      if (b.hidden === !!text) b.hidden = !text;
      const span = b.firstElementChild as HTMLElement;
      if (text && span.textContent !== text) span.textContent = text;
    }
  }

  /** Riding in a friend's playne: the instruments button (shown, and whether they're on). */
  setHudToggle(shown: boolean, on: boolean): void {
    if (this.hudBtn.hidden === shown) this.hudBtn.hidden = !shown;
    this.hudBtn.classList.toggle("on", on);
  }

  /** In a friend's co-pilot seat: "Ask to fly" (null = hidden). */
  setFly(label: string | null): void {
    if (this.flyBtn.hidden === !!label) this.flyBtn.hidden = !label;
    const span = this.flyBtn.querySelector("span")!;
    if (label && span.textContent !== label) span.textContent = label;
  }

  /** Riding along with the instruments showing: the buttons move down, clear of them. */
  setRiding(on: boolean): void {
    this.root.classList.toggle("riding", on);
  }

  /** The quick-message button (flying with friends). */
  setSay(on: boolean): void {
    if (this.sayBtn.hidden === on) this.sayBtn.hidden = !on;
  }

  setHint(text: string | null): void {
    this.hintEl.hidden = !text;
    if (text) this.hintEl.textContent = text;
  }

  show(on: boolean): void {
    this.root.hidden = !on;
    if (!on) {
      this.stick = { x: 0, y: 0 };
      this.jumpQueued = false;
    }
    this.rest();
  }

  destroy(): void {
    this.root.remove();
  }
}
