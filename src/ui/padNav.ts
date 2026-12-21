// Moving round the menus with a game controller (src/input/controls.ts sends it the presses
// while a menu, a pop-up card or the tour is on screen): the left stick or the D-pad moves a
// yellow ring to the nearest button that way, A presses it, B goes back. Range sliders (volume)
// move with left / right while ringed.

import { pad, PB } from "../input/pad.ts";

/** What can be on top, top first: each one takes the controller while it shows. */
const LAYERS = [".pad-layer", ".tour", ".chat-picker", ".plane-sheet", ".bigmap:not([hidden])", ".pause-overlay", ".screens:not([hidden])"];

function shown(el: Element): el is HTMLElement {
  if (!(el instanceof HTMLElement) || !el.isConnected || el.closest("[hidden]")) return false;
  if (el.getClientRects().length === 0) return false;
  const cs = getComputedStyle(el);
  return cs.visibility !== "hidden" && cs.display !== "none";
}

/** The menu, card or overlay the controller works (null: flying or walking). */
export function topLayer(): HTMLElement | null {
  if (typeof document === "undefined") return null;
  for (const sel of LAYERS) {
    const all = [...document.querySelectorAll(sel)].filter(shown);
    if (all.length) return all[all.length - 1];
  }
  return null;
}

const FOCUSABLE = "button, a[href], input:not([type=hidden]):not([type=text]):not([type=search]):not([type=email]):not([type=password]):not([type=number]), select, [role=button], [tabindex]:not([tabindex='-1'])";

function items(layer: HTMLElement): HTMLElement[] {
  return [...layer.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((e) => {
    if ((e as HTMLButtonElement).disabled || !shown(e)) return false;
    // (A layer underneath a nested card isn't reachable: e.g. the big map's own buttons are.)
    const r = e.getBoundingClientRect();
    return r.width > 2 && r.height > 2;
  });
}

const BACK = ['[aria-label="Back"]', '[aria-label="Close"]', '[data-t="back"]', '[data-a="back"]', '[data-a="go"]', '[data-a="done"]', '[data-a="close"]', ".bigmap-close", '[data-t="skip"]'];

class PadNav {
  private cur: HTMLElement | null = null;
  private layer: HTMLElement | null = null;
  private dir: string | null = null;
  private nextAt = 0;
  private lastTry = 0;

  /** Each screen frame while a menu is up: stick / D-pad moves (repeating while held). */
  tick(layer: HTMLElement, now: number): void {
    if (layer !== this.layer) {
      this.layer = layer;
      this.clear();
      // A new menu: ring its main button, if the controller was used lately.
      if (now - pad.lastUsed < 120_000) this.focusDefault(layer);
    }
    // The ringed button went (the menu changed under it): ring the new menu's main button.
    if (this.cur && (!this.cur.isConnected || !layer.contains(this.cur) || !shown(this.cur))) {
      this.clear();
      if (now - pad.lastUsed < 120_000) this.focusDefault(layer);
    } else if (!this.cur && now - pad.lastUsed < 120_000 && now - this.lastTry > 400) {
      // (A menu that was still being built when it appeared.)
      this.lastTry = now;
      this.focusDefault(layer);
    }
    const s = pad.stick(0);
    let d: string | null = null;
    if (pad.pressed[PB.UP]) d = "up";
    else if (pad.pressed[PB.DOWN]) d = "down";
    else if (pad.pressed[PB.LEFT]) d = "left";
    else if (pad.pressed[PB.RIGHT]) d = "right";
    else if (Math.max(Math.abs(s.x), Math.abs(s.y)) > 0.5) d = Math.abs(s.x) > Math.abs(s.y) ? (s.x > 0 ? "right" : "left") : s.y > 0 ? "down" : "up";
    if (!d) {
      this.dir = null;
      return;
    }
    if (d !== this.dir) {
      this.dir = d;
      this.nextAt = now + 380;
      this.move(layer, d);
    } else if (now >= this.nextAt) {
      this.nextAt = now + 140;
      this.move(layer, d);
    }
  }

  /** No menu up any more. */
  leave(): void {
    if (!this.layer) return;
    this.layer = null;
    this.clear();
  }

  button(i: number): void {
    const layer = this.layer;
    if (!layer) return;
    if (i === PB.A) {
      if (!this.cur) {
        this.focusDefault(layer);
        return;
      }
      this.cur.click();
    } else if (i === PB.B) {
      for (const sel of BACK) {
        const b = [...layer.querySelectorAll<HTMLElement>(sel)].find((e) => shown(e) && !(e as HTMLButtonElement).disabled);
        if (b) {
          b.click();
          return;
        }
      }
      const byText = items(layer).find((e) => /^(back|close|cancel|done|not now|keep flying|back to flying)\b/i.test(e.textContent?.trim() ?? ""));
      byText?.click();
    }
  }

  /** The menu's main button: the big "go" button, a primary one, the first menu tile. */
  private focusDefault(layer: HTMLElement): void {
    const list = items(layer);
    let pick: HTMLElement | undefined;
    for (const sel of [".big-go", ".btn.primary", ".home-grid button, .home-grid [role=button]", ".btn"]) {
      pick = list.find((e) => e.matches(sel));
      if (pick) break;
    }
    pick ??= list[0];
    if (pick) this.focus(pick);
  }

  private clear(): void {
    this.cur?.classList.remove("pad-focus");
    this.cur = null;
  }

  private focus(e: HTMLElement): void {
    this.clear();
    this.cur = e;
    e.classList.add("pad-focus");
    try {
      e.focus({ preventScroll: true });
    } catch {
      /* not focusable: the ring still shows */
    }
    e.scrollIntoView({ block: "nearest", inline: "nearest" });
  }

  private move(layer: HTMLElement, d: string): void {
    const cur = this.cur;
    if (!cur) {
      this.focusDefault(layer);
      return;
    }
    // A slider: left / right moves it.
    if ((d === "left" || d === "right") && cur instanceof HTMLInputElement && cur.type === "range") {
      const min = Number(cur.min || 0), max = Number(cur.max || 100);
      const step = Number(cur.step) > 0 ? Math.max(Number(cur.step), (max - min) / 20) : (max - min) / 20;
      cur.value = String(Math.min(max, Math.max(min, Number(cur.value) + (d === "right" ? step : -step))));
      cur.dispatchEvent(new Event("input", { bubbles: true }));
      cur.dispatchEvent(new Event("change", { bubbles: true }));
      return;
    }
    const a = cur.getBoundingClientRect();
    const ax = a.left + a.width / 2, ay = a.top + a.height / 2;
    let best: HTMLElement | null = null;
    let bestScore = Infinity;
    for (const e of items(layer)) {
      if (e === cur || e.contains(cur) || cur.contains(e)) continue;
      const r = e.getBoundingClientRect();
      const bx = r.left + r.width / 2, by = r.top + r.height / 2;
      let along: number, across: number, overlap: boolean;
      if (d === "left" || d === "right") {
        along = d === "right" ? r.left - a.right : a.left - r.right;
        if (along < -a.width / 2) continue;
        across = Math.abs(by - ay);
        overlap = r.bottom > a.top && r.top < a.bottom;
      } else {
        along = d === "down" ? r.top - a.bottom : a.top - r.bottom;
        if (along < -a.height / 2) continue;
        across = Math.abs(bx - ax);
        overlap = r.right > a.left && r.left < a.right;
      }
      const score = Math.max(0, along) + (overlap ? 0 : across * 2.5);
      if (score < bestScore) [bestScore, best] = [score, e];
    }
    if (best) this.focus(best);
  }
}

export const padNav = new PadNav();
