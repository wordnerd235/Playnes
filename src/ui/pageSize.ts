// How big the buttons and text are (Test2 and Test3): the whole page drawn smaller, as Safari's own page zoom does it.
// A Home Screen app has no such zoom, and on a phone the game was too crowded (owner, 24 Dec 2026). It goes through
// the page's viewport tag, so every size and touch still agrees; the 3D picture takes it back out (engine
// pageZoom, resolution.ts), so it's as sharp and as much work as before.

import { deviceClass } from "../world/device.ts";

/** Phones, when it's left on Automatic. */
export const PHONE_SIZE = 0.75;
let size = 1;
/** Safari's own page zoom was already on when the game opened: Automatic leaves it at that. */
let zoomed: boolean | null = null;

/** The size to use for a setting (undefined or 0 = Automatic). */
export function sizeFor(set: number | undefined, device: string, alreadyZoomed: boolean): number {
  if (set) return Math.max(0.5, Math.min(1, set));
  return device === "phone" && !alreadyZoomed ? PHONE_SIZE : 1;
}

/** What a page point is worth on the screen, from this setting alone. */
export const pageSize = (): number => size;

export function applyPageSize(set: number | undefined): void {
  const tag = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
  if (!tag) return;
  zoomed ??= Math.max(innerWidth, innerHeight) > Math.max(screen.width, screen.height) * 1.02;
  const next = sizeFor(set, deviceClass(), zoomed);
  if (next === size) return;
  size = next;
  // (Without a width the page is as wide as the screen at that size, also after turning the phone.)
  tag.content = `${next === 1 ? "width=device-width, " : ""}initial-scale=${next}, minimum-scale=${next}, maximum-scale=${next}, user-scalable=no, viewport-fit=cover`;
  setTimeout(() => dispatchEvent(new Event("resize")), 60);
}
