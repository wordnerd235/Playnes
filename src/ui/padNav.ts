// Moving round the menus with a game controller (src/input/controls.ts sends it the presses
// while a menu, a pop-up card or the tour is on screen): the left stick or the D-pad moves a
// yellow ring to the nearest button that way, A presses it, B goes back. Range sliders (volume)
// move with left / right while ringed.

import { onPageFocus, pad, PB } from "../input/pad.ts";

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

/** Buttons that work on a press (pointerdown), not a click: A presses them, and holds them while held. */
const PRESS = ".meet-spot, .chat-picker button, .watch-stop, [data-pad-hold]";

const BACK = [".arrival-close", '[aria-label="Back"]', '[aria-label="Close"]', '[data-t="back"]', '[data-a="back"]', '[data-a="go"]', '[data-a="done"]', '[data-a="close"]', ".bigmap-close", '[data-t="skip"]'];

/**
 * Scrolls a picked button into view, clear of the title bar that stays on top of a scrolling page. (The
 * browser's own scrollIntoView counts a row under that bar as in view, so going back up left the top row
 * cut off, and it can shift the whole page as well; owner, 23 Dec 2026, the hangar.)
 */
export function reveal(e: HTMLElement): void {
  for (let p = e.parentElement; p; p = p.parentElement) {
    const st = getComputedStyle(p);
    const v = /auto|scroll/.test(st.overflowY) && p.scrollHeight > p.clientHeight, w = /auto|scroll/.test(st.overflowX) && p.scrollWidth > p.clientWidth;
    if (!v && !w) continue;
    const r = e.getBoundingClientRect(), box = p.getBoundingClientRect(), gap = 14;
    if (v) {
      const bar = [...p.querySelectorAll<HTMLElement>(".topbar")].find((b) => !b.contains(e) && getComputedStyle(b).position === "sticky");
      const top = box.top + (bar?.offsetHeight ?? 0) + gap, bottom = box.top + p.clientHeight - gap;
      if (!bar?.contains(e) && !e.closest(".topbar")) {
        let to = p.scrollTop;
        if (r.top < top) to += r.top - top;
        else if (r.bottom > bottom) to += Math.min(r.bottom - bottom, r.top - top);
        // Nearly at the top: all the way, so what's above the first row shows too.
        if (to !== p.scrollTop) p.scrollTop = to < 90 && r.top < bottom - 90 ? 0 : to;
      } else p.scrollTop = 0;
    }
    if (w) {
      if (r.left < box.left + gap) p.scrollLeft += r.left - box.left - gap;
      else if (r.right > box.right - gap) p.scrollLeft += r.right - box.right + gap;
    }
  }
}

/** A short note under a button, gone after a few seconds. */
function tipNear(el: HTMLElement, text: string): void {
  document.querySelector(".pad-tip")?.remove();
  const r = el.getBoundingClientRect();
  const tip = document.createElement("div");
  tip.className = "pad-tip";
  tip.textContent = text;
  tip.style.top = `${Math.round(r.bottom + 12)}px`;
  const w = Math.min(320, window.innerWidth - 32);
  tip.style.left = `${Math.round(Math.max(16, Math.min(window.innerWidth - 16 - w, r.left + r.width / 2 - w / 2)))}px`;
  document.body.append(tip);
  setTimeout(() => tip.remove(), 4000);
}

// The iPad took the focus away from the game (a controller press it kept for itself): say so,
// if the controller was in use lately; gone when the game has it back.
if (typeof window !== "undefined") {
  let note: HTMLElement | null = null;
  onPageFocus((focused) => {
    note?.remove();
    note = null;
    if (focused || performance.now() - pad.lastUsed > 60_000) return;
    note = document.createElement("div");
    note.className = "pad-tip pad-lost";
    note.textContent = "🎮 The iPad took the controller away from the game. Tap the screen once to give it back.";
    document.body.append(note);
  });
}

class PadNav {
  private cur: HTMLElement | null = null;
  private layer: HTMLElement | null = null;
  private dir: string | null = null;
  private nextAt = 0;
  private lastTry = 0;
  private held: HTMLElement | null = null;
  private last = new WeakMap<HTMLElement, HTMLElement>();

  /** Each screen frame while a menu is up: stick / D-pad moves (repeating while held). */
  tick(layer: HTMLElement, now: number): void {
    if (layer !== this.layer) {
      if (this.layer && this.cur) this.last.set(this.layer, this.cur);
      this.layer = layer;
      this.clear();
      // A new menu: ring its main button, if the controller was used lately; back on a menu
      // (a playne's card closed): the button you were on.
      if (now - pad.lastUsed < 120_000) {
        const was = this.last.get(layer);
        if (was && was.isConnected && layer.contains(was) && shown(was)) this.focus(was);
        else this.focusDefault(layer);
      }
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
    this.held = null;
    if (!this.layer) return;
    this.layer = null;
    this.clear();
  }

  button(i: number, down = true): void {
    const layer = this.layer;
    if (!layer) return;
    if (!down) {
      // Letting go of A: lets go of a held button (the grown-ups button opens after a 1.5 s hold).
      if (i === PB.A && this.held) {
        this.held.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, pointerId: 77 }));
        this.held = null;
      }
      return;
    }
    if (i === PB.A) {
      if (!this.cur) {
        this.focusDefault(layer);
        return;
      }
      if (this.cur.matches(PRESS)) {
        const r = this.cur.getBoundingClientRect();
        this.cur.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true, pointerId: 77, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }));
        this.held = this.cur;
      } else {
        const b = this.cur;
        b.click();
        // Browsers only allow full screen from a real tap or key: a controller press is refused.
        if (b.matches(".fs-btn")) {
          const doc = document as Document & { webkitFullscreenElement?: Element | null };
          setTimeout(() => {
            if (!doc.fullscreenElement && !doc.webkitFullscreenElement) tipNear(b, "Tap this with your finger for full screen (the browser doesn't let a controller do it).");
          }, 350);
        }
      }
    } else if (i === PB.LB || i === PB.RB) {
      // A playne's card: the bumpers page to the previous / next playne.
      const b = layer.querySelector<HTMLElement>(i === PB.LB ? ".sheet-page.prev" : ".sheet-page.next");
      if (b && shown(b)) b.click();
    } else if (i === PB.B) {
      // A playne's card closes when its backdrop is tapped.
      if (layer.matches(".plane-sheet")) {
        layer.click();
        return;
      }
      for (const sel of BACK) {
        const b = [...layer.querySelectorAll<HTMLElement>(sel)].find((e) => shown(e) && !(e as HTMLButtonElement).disabled);
        if (b) {
          b.click();
          return;
        }
      }
      const byText = items(layer).find((e) => /^(back|close|cancel|done|not now|maybe later|ok|keep flying|back to flying)\b/i.test(e.textContent?.trim() ?? ""));
      byText?.click();
    }
  }

  /** The menu's main button: the big "go" button, a primary one, the first menu tile. */
  private focusDefault(layer: HTMLElement): void {
    const list = items(layer);
    let pick: HTMLElement | undefined;
    for (const sel of [".big-go", ".free-resume-go", ".plane-card.selected", ".btn.primary", ".home-grid button, .home-grid [role=button]", ".btn"]) {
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
    reveal(e);
  }

  private move(layer: HTMLElement, d: string): void {
    const cur = this.cur;
    if (!cur) {
      this.focusDefault(layer);
      return;
    }
    // A drop-down list: left / right picks the previous / next choice.
    if ((d === "left" || d === "right") && cur instanceof HTMLSelectElement) {
      const i = Math.min(cur.options.length - 1, Math.max(0, cur.selectedIndex + (d === "right" ? 1 : -1)));
      if (i !== cur.selectedIndex) {
        cur.selectedIndex = i;
        cur.dispatchEvent(new Event("input", { bubbles: true }));
        cur.dispatchEvent(new Event("change", { bubbles: true }));
      }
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
