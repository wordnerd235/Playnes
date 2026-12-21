// The Home Screen app on iPad: the game draws under the status bar (black-translucent), but
// iPadOS still reports the page as shorter by the status bar's height, so the bottom strip of
// the screen was left empty (a plain blue band, owner 22 Dec 2026). There, the page's height
// is set to the real screen height (--app-h in styles.css).

export function fillStandaloneScreen(): void {
  if (typeof window === "undefined") return;
  const nav = navigator as Navigator & { standalone?: boolean };
  const standalone = matchMedia("(display-mode: standalone), (display-mode: fullscreen)").matches || nav.standalone === true;
  if (!standalone) return;
  let last = "";
  const apply = () => {
    const landscape = innerWidth > innerHeight;
    const fullW = landscape ? Math.max(screen.width, screen.height) : Math.min(screen.width, screen.height);
    const fullH = landscape ? Math.min(screen.width, screen.height) : Math.max(screen.width, screen.height);
    const gap = fullH - innerHeight;
    // Only for the whole-screen app, short by about a status bar (not a window beside another).
    const v = Math.abs(innerWidth - fullW) < 2 && gap > 0 && gap <= 60 ? `${fullH}px` : "";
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
}
