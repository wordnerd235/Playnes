// "Clean view": with a game controller connected, one tap hides every on-screen touch control (and another
// brings them back). The gauges, the round map, captions and Pause stay. It's a class on the page, so it
// covers flying (hud.ts) and walking (walkPad.ts). Without a controller nothing is ever hidden: if
// it's switched off in the middle of a flight, the touch controls are back at once.

import { pad } from "../input/pad.ts";

let wanted = false;
let save: (on: boolean) => void = () => {};

function apply(): void {
  const c = document.body.classList;
  c.toggle("has-pad", pad.connected);
  c.toggle("clean-view", wanted && pad.connected);
  for (const b of document.querySelectorAll(".clean-btn")) b.setAttribute("aria-pressed", String(wanted && pad.connected));
}

/** `on`: how it was left last time; `onChange` keeps it for next time. */
export function initCleanView(on: boolean, onChange: (on: boolean) => void): void {
  wanted = on;
  save = onChange;
  pad.onConnect(apply);
  apply();
}

export function toggleCleanView(): void {
  if (!pad.connected) return;
  wanted = !wanted;
  save(wanted);
  apply();
}
