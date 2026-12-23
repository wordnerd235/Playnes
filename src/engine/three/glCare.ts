// The iPad takes a page's graphics memory away when it holds too much ("graphics reset": the map goes
// blank and loads again; owner, 23 Dec 2026: a larger jet, a few thousand feet up). Each one is written
// down, and for the next days the game holds less map on this device, so it doesn't happen again.
// Where it never happened, nothing changes.

/** Graphics resets, kept between visits (so a screenshot after a reload still shows them). */
const KEY = "playnes.t2.glLost";
/** How long one counts. */
const DAYS = 5;

export interface GlLost {
  t: number;
  d: string;
}

export function readGlLost(): GlLost[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

export function noteGlLost(d: string): void {
  try {
    const log = readGlLost().filter((e) => Date.now() - e.t < 7 * 24 * 3600_000);
    log.push({ t: Date.now(), d: d.slice(0, 120) });
    localStorage.setItem(KEY, JSON.stringify(log.slice(-20)));
  } catch {
    /* no storage */
  }
}

/** "Reset graphics safety" in the settings: back to the full amount. */
export function clearGlLost(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* no storage */
  }
}

/**
 * How much of the usual map to hold, 1 = all: a fifth less after a reset, a third less after a second.
 * Two within a minute count as one (a page can lose it again while it is still coming back).
 */
export function mapShare(log: GlLost[], now: number): number {
  let n = 0, last = -Infinity;
  for (const e of [...log].sort((a, b) => a.t - b.t)) {
    if (!(now - e.t < DAYS * 24 * 3600_000)) continue;
    if (e.t - last > 60_000) n++;
    last = e.t;
  }
  return n === 0 ? 1 : n === 1 ? 0.8 : 0.66;
}
