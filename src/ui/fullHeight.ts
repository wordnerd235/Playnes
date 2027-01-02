// The Home Screen app on iPad: the game draws under the status bar (black-translucent), but
// iPadOS still reports the page as shorter by the status bar's height, so the bottom strip of
// the screen was left empty (a plain blue band, owner 22 Dec 2026). There, the page's height
// is set to the real screen height (--app-h in styles.css).

import { pageSize } from "./pageSize.ts";

export function fillStandaloneScreen(): void {
  if (typeof window === "undefined") return;
  const nav = navigator as Navigator & { standalone?: boolean };
  const standalone = matchMedia("(display-mode: standalone), (display-mode: fullscreen)").matches || nav.standalone === true;
  if (!standalone) return;
  solidTop();
  let last = "";
  const apply = () => {
    const landscape = innerWidth > innerHeight;
    const k = pageSize(); // (buttons and text drawn smaller: more page points on the same screen)
    const fullW = (landscape ? Math.max(screen.width, screen.height) : Math.min(screen.width, screen.height)) / k;
    const fullH = (landscape ? Math.min(screen.width, screen.height) : Math.max(screen.width, screen.height)) / k;
    const gap = fullH - innerHeight;
    // Only for the whole-screen app, short by about a status bar (not a window beside another).
    const v = Math.abs(innerWidth - fullW) < 2 && gap > 0 && gap <= 60 / k ? `${Math.round(fullH * 10) / 10}px` : "";
    if (v === last) return;
    last = v;
    if (v) document.documentElement.style.setProperty("--app-h", v);
    else document.documentElement.style.removeProperty("--app-h");
    // (The 3D view sizes itself to its box on the next resize.)
    setTimeout(() => dispatchEvent(new Event("resize")), 0);
  };
  apply();
  addEventListener("resize", apply);
  addEventListener("orientationchange", () => setTimeout(apply, 300));
  // (iPadOS doesn't always say so when it makes the page shorter, after a reload or coming back from another app: the
  // blue band was back on 2 Jan 2027.)
  addEventListener("pageshow", apply);
  document.addEventListener("visibilitychange", () => setTimeout(apply, 300));
  setInterval(() => !document.hidden && apply(), 1000);
}

/** For the performance numbers: the page's size, the screen's, and the height drawn instead (Home Screen app only). */
export function screenSizes(): string {
  return `page ${innerWidth}x${innerHeight} of screen ${screen.width}x${screen.height}, drawn ${document.documentElement.style.getPropertyValue("--app-h") || "as is"}`;
}

/**
 * iPadOS 26 blurs the top of a Home Screen app (the status bar and some 40 points under it) unless
 * it finds a solid bar there: a fixed box at the top middle, nearly as wide as the page and more than
 * 10 points tall. Then it fills the status bar with that box's colour and leaves the page sharp. The box
 * must be on top of everything to be found. (Same way as coder/coder pull request 31027, confirmed there on
 * an iPad, with the icon freshly added to the Home Screen.) That one paints nothing; so did ours until the
 * owner still saw the blur (23 Dec 2026): now it's a real strip in the title bar's colour, as tall
 * as the status bar, that taps land on too, so there is nothing to miss.
 */
function solidTop(): void {
  const bar = document.createElement("div");
  bar.className = "ios-top-bar";
  bar.setAttribute("aria-hidden", "true");
  document.body.append(bar);
}
