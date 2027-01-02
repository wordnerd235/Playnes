// The "Controller guide" (from the "?" button, offered only while a game controller is
// connected): a drawn controller with what every button does when flying, walking, and in the
// menus and the big map. Pressing a button lights it up on the drawing; the sticks move.

import type { Controls } from "../input/controls.ts";
import { pad, PB } from "../input/pad.ts";

type Key = "LT" | "LB" | "RT" | "RB" | "LSTICK" | "LS" | "RSTICK" | "RS" | "DPAD" | "DPADLR" | "A" | "B" | "X" | "Y" | "VIEW" | "MENU";
type Tab = "fly" | "walk" | "menu";

const TEXT: Record<Tab, Partial<Record<Key, [string, string]>>> = {
  fly: {
    LT: ["LT", "Town names on / off"],
    LB: ["LB", "Less power: tap for a bit, hold to slide"],
    LSTICK: ["Left stick", "Fly. Let go to level out (stays put with real controls)"],
    LS: ["Click left stick", "Fly straight again"],
    DPAD: ["D-pad up / down", __TEST3__ ? "Flaps up / down (Osprey: rotors; stunt biplane: stunts)" : "Flaps up / down (Osprey: rotors forward / up)"],
    DPADLR: ["D-pad left / right", "Rudder (Chinook, Osprey: slide)"],
    RT: ["RT", "Big map"],
    RB: ["RB", "More power: tap for a bit, hold to slide"],
    Y: ["Y", "Speed brakes (power under 70%). On the ground, hold: brakes"],
    B: ["B", "Back"],
    X: ["X", "Get out / stand up. When asked to call: radio"],
    A: ["A", __TEST3__ ? "Wheels up / down (stunt biplane: smoke)" : "Wheels up / down"],
    RSTICK: ["Right stick", "Look around"],
    RS: ["Click right stick", "Look ahead again"],
    VIEW: ["View", "Change camera"],
    MENU: ["Menu", "Pause"],
  },
  walk: {
    LT: ["LT", "Town names on / off"],
    LB: ["LB", "Hold: zoom out"],
    RB: ["RB", "Hold: zoom in, to read small screens"],
    LSTICK: ["Left stick", "Walk"],
    RSTICK: ["Right stick", "Look around"],
    RS: ["Click right stick", "Look ahead again"],
    A: ["A", "Jump"],
    X: ["X", "Use: doors and seats"],
    B: ["B", "The other one, if two are near"],
    VIEW: ["View", "Your eyes / over your shoulder"],
    MENU: ["Menu", "Pause"],
  },
  menu: {
    LSTICK: ["Left stick", "Move between buttons; map: move it"],
    DPAD: ["D-pad", "Move between buttons"],
    A: ["A", "Press it. Map: pick the airport at the cross"],
    B: ["B", "Back"],
    X: ["X", "Map: fly there"],
    Y: ["Y", "Map: clear the route"],
    LB: ["LB", "Map: zoom out"],
    RB: ["RB", "Map: zoom in"],
    RSTICK: ["Right stick", "Map: zoom in / out"],
    RS: ["Click right stick", "Map: the whole map"],
    RT: ["RT", "Map: open / close"],
    MENU: ["Menu", "Pause / keep flying"],
  },
};

/** Where each label sits (text anchor point; side) and the point on the controller it points to. */
const PLACE: Record<Key, { x: number; y: number; side: "l" | "r" | "bl" | "br"; to: [number, number] }> = {
  LT: { x: 200, y: 85, side: "l", to: [300, 126] },
  LB: { x: 200, y: 145, side: "l", to: [286, 160] },
  LSTICK: { x: 200, y: 222, side: "l", to: [330, 250] },
  LS: { x: 200, y: 282, side: "l", to: [360, 262] },
  DPAD: { x: 200, y: 342, side: "l", to: [420, 306] },
  DPADLR: { x: 200, y: 402, side: "l", to: [400, 332] },
  RT: { x: 795, y: 85, side: "r", to: [700, 126] },
  RB: { x: 795, y: 140, side: "r", to: [714, 160] },
  Y: { x: 795, y: 198, side: "r", to: [654, 212] },
  B: { x: 795, y: 256, side: "r", to: [696, 250] },
  X: { x: 795, y: 300, side: "r", to: [592, 262] },
  A: { x: 795, y: 344, side: "r", to: [654, 292] },
  RSTICK: { x: 795, y: 406, side: "r", to: [600, 340] },
  RS: { x: 795, y: 458, side: "r", to: [572, 358] },
  VIEW: { x: 470, y: 512, side: "bl", to: [465, 252] },
  MENU: { x: 530, y: 512, side: "br", to: [535, 252] },
};

const BUTTON_KEY: Partial<Record<number, Key>> = {
  [PB.A]: "A", [PB.B]: "B", [PB.X]: "X", [PB.Y]: "Y", [PB.LB]: "LB", [PB.RB]: "RB", [PB.LT]: "LT", [PB.RT]: "RT",
  [PB.VIEW]: "VIEW", [PB.MENU]: "MENU", [PB.LS]: "LS", [PB.RS]: "RS", [PB.UP]: "DPAD", [PB.DOWN]: "DPAD", [PB.LEFT]: "DPADLR", [PB.RIGHT]: "DPADLR",
};

/** Split a description into lines of about `n` characters. */
function wrap(t: string, n = 30): string[] {
  const out: string[] = [];
  let line = "";
  for (const w of t.split(" ")) {
    if (line && (line + " " + w).length > n) {
      out.push(line);
      line = w;
    } else line = line ? `${line} ${w}` : w;
  }
  if (line) out.push(line);
  return out;
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");

function drawing(): string {
  // (The controller is a plain drawing: two grips, sticks, D-pad, four face buttons.)
  return `
    <g class="pg-part" data-k="LT"><rect x="292" y="112" width="76" height="30" rx="12"/><text x="330" y="133">LT</text></g>
    <g class="pg-part" data-k="RT"><rect x="632" y="112" width="76" height="30" rx="12"/><text x="670" y="133">RT</text></g>
    <path class="pg-body" d="M330,178 C400,162 600,162 670,178 C722,192 748,228 762,282 C780,352 795,430 772,462 C752,492 708,484 686,454 C664,424 648,398 616,392 L384,392 C352,398 336,424 314,454 C292,484 248,492 228,462 C205,430 220,352 238,282 C252,228 278,192 330,178 Z"/>
    <g class="pg-part" data-k="LB"><rect x="282" y="148" width="122" height="24" rx="12"/><text x="343" y="166">LB</text></g>
    <g class="pg-part" data-k="RB"><rect x="596" y="148" width="122" height="24" rx="12"/><text x="657" y="166">RB</text></g>
    <g class="pg-part" data-k="LSTICK"><circle class="pg-well" cx="365" cy="250" r="38"/><circle class="pg-stick" data-s="0" cx="365" cy="250" r="25"/></g>
    <g class="pg-part" data-k="RSTICK"><circle class="pg-well" cx="568" cy="332" r="38"/><circle class="pg-stick" data-s="1" cx="568" cy="332" r="25"/></g>
    <g class="pg-part pg-dpad" data-k="DPAD"><rect x="420" y="296" width="24" height="26" rx="4"/><rect x="420" y="342" width="24" height="26" rx="4"/></g>
    <g class="pg-part pg-dpad" data-k="DPADLR"><rect x="394" y="320" width="26" height="24" rx="4"/><rect x="444" y="320" width="26" height="24" rx="4"/><rect x="420" y="320" width="24" height="24"/></g>
    <g class="pg-part" data-k="VIEW"><rect x="452" y="236" width="26" height="16" rx="8"/></g>
    <g class="pg-part" data-k="MENU"><rect x="522" y="236" width="26" height="16" rx="8"/></g>
    <circle class="pg-home" cx="500" cy="206" r="15"/>
    <g class="pg-part pg-face" data-k="Y"><circle cx="640" cy="212" r="19" style="--c:#f2c230"/><text x="640" y="219">Y</text></g>
    <g class="pg-part pg-face" data-k="X"><circle cx="602" cy="250" r="19" style="--c:#2f7fd8"/><text x="602" y="257">X</text></g>
    <g class="pg-part pg-face" data-k="B"><circle cx="678" cy="250" r="19" style="--c:#d8423a"/><text x="678" y="257">B</text></g>
    <g class="pg-part pg-face" data-k="A"><circle cx="640" cy="288" r="19" style="--c:#3aa64a"/><text x="640" y="295">A</text></g>
    <g class="pg-click" data-k="LS"><circle cx="365" cy="250" r="44"/></g>
    <g class="pg-click" data-k="RS"><circle cx="568" cy="332" r="44"/></g>`;
}

function labels(tab: Tab): string {
  const t = TEXT[tab];
  let out = "";
  for (const k of Object.keys(PLACE) as Key[]) {
    const p = PLACE[k];
    const v = t[k];
    if (!v) continue;
    const lines = wrap(v[1], p.side === "bl" || p.side === "br" ? 22 : 23);
    const anchor = p.side === "l" || p.side === "bl" ? "end" : "start";
    const lx = p.side === "l" ? p.x + 8 : p.side === "r" ? p.x - 8 : p.x + (p.side === "bl" ? -4 : 4);
    const ly = p.side === "bl" || p.side === "br" ? p.y - 22 : p.y - 6;
    out += `<g class="pg-label" data-k="${k}"><line x1="${lx}" y1="${ly}" x2="${p.to[0]}" y2="${p.to[1]}"/><text text-anchor="${anchor}" x="${p.x}" y="${p.y}"><tspan class="pg-name" x="${p.x}" dy="0">${esc(v[0])}</tspan>${lines.map((l) => `<tspan x="${p.x}" dy="19">${esc(l)}</tspan>`).join("")}</text></g>`;
  }
  return out;
}

/** "?" with a controller connected: the screen tour or the controller guide? */
export function helpChoice(parent: HTMLElement): Promise<"tour" | "pad" | "close"> {
  return new Promise((resolve) => {
    const el = document.createElement("div");
    el.className = "pause-overlay pad-layer";
    el.innerHTML = `<div class="pause-card"><h1>Help</h1><div class="pause-actions"><button type="button" class="btn secondary" data-a="tour">Screen tour</button><button type="button" class="btn primary" data-a="pad">🎮 Controller guide</button></div><div class="pause-actions"><button type="button" class="btn secondary" data-a="close">Close</button></div></div>`;
    el.addEventListener("click", (e) => {
      const a = (e.target as HTMLElement).closest("button")?.dataset.a as "tour" | "pad" | "close" | undefined;
      if (!a) return;
      el.remove();
      resolve(a);
    });
    parent.append(el);
  });
}

/** Show the controller guide until it's closed (B, Menu or the Close button). */
export function openPadGuide(parent: HTMLElement, controls: Controls, start: Tab = "fly"): Promise<void> {
  return new Promise((resolve) => {
    let tab: Tab = start;
    const el = document.createElement("div");
    el.className = "pad-layer pad-guide";
    el.innerHTML = `<div class="pg-card">
      <div class="pg-top"><div class="pg-tabs"><button type="button" data-t="fly">✈️ Flying</button><button type="button" data-t="walk">🚶 Walking</button><button type="button" data-t="menu">📋 Menus &amp; map</button></div><button type="button" class="round-btn pg-close" aria-label="Close">✕</button></div>
      <svg class="pg-svg" viewBox="0 40 1000 520" role="img" aria-label="Game controller buttons"><g class="pg-draw">${drawing()}</g><g class="pg-labels"></g></svg>
      <p class="pg-note">Press any button to see what it does. LB / RB change the page, B closes.</p>
    </div>`;
    const svg = el.querySelector(".pg-svg") as SVGSVGElement;
    const lab = el.querySelector(".pg-labels") as SVGGElement;
    const show = (t: Tab) => {
      tab = t;
      lab.innerHTML = labels(t);
      for (const b of Array.from(el.querySelectorAll<HTMLElement>(".pg-tabs button"))) b.classList.toggle("on", b.dataset.t === t);
      // Buttons that do nothing here are dimmed.
      for (const g of Array.from(svg.querySelectorAll<SVGGElement>(".pg-part"))) g.classList.toggle("unused", !TEXT[t][g.dataset.k as Key]);
    };
    const lit = (k: Key, on: boolean) => {
      for (const g of Array.from(svg.querySelectorAll<SVGGElement>(`[data-k="${k}"]`))) g.classList.toggle("lit", on);
    };
    const tabs: Tab[] = ["fly", "walk", "menu"];
    const close = () => {
      controls.guide = null;
      untick();
      el.remove();
      resolve();
    };
    controls.guide = (i, down) => {
      const k = BUTTON_KEY[i];
      if (k) lit(k, down);
      if (!down) return;
      if (i === PB.B || i === PB.MENU) close();
      else if (i === PB.RB || i === PB.LB) show(tabs[(tabs.indexOf(tab) + (i === PB.RB ? 1 : 2)) % 3]);
    };
    const sticks = Array.from(svg.querySelectorAll<SVGCircleElement>(".pg-stick"));
    const untick = pad.onTick(() => {
      for (const s of sticks) {
        const n = Number(s.dataset.s) as 0 | 1;
        s.setAttribute("transform", `translate(${pad.axes[n * 2] * 13} ${pad.axes[n * 2 + 1] * 13})`);
        s.parentElement!.classList.toggle("moved", Math.hypot(pad.axes[n * 2], pad.axes[n * 2 + 1]) > 0.3);
      }
    });
    el.addEventListener("click", (e) => {
      const b = (e.target as HTMLElement).closest("button");
      if (!b) return;
      if (b.classList.contains("pg-close")) close();
      else if (b.dataset.t) show(b.dataset.t as Tab);
    });
    parent.append(el);
    show(tab);
  });
}
