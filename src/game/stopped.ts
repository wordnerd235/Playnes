// Did the device stop the game in the middle of a flight? iPhones and iPads close a page that holds too much memory and open
// it again: nothing in the page hears of it. So a flight leaves a note every few seconds and takes it away when it ends,
// when the game is put aside, or when the page is closed the usual way. A note still there at the start means it was stopped.
// (Owner's iPhone, 30 Dec 2026, a long flight from Tri-Cities to the Biltmore House.)

const KEY = "playnes.flying";
/** Stopped longer ago than this: too old to mean anything. */
const OLD_MS = 7 * 24 * 3600_000;

export interface FlyingNote {
  /** When the flight began and when the note was last written (ms). */
  from: number;
  t: number;
  /** What the game held (for the performance numbers and the settings page). */
  d: string;
}

export function noteFlying(n: FlyingNote): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(n));
  } catch {
    /* no storage */
  }
}

export function flightOver(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* no storage */
  }
}

/** At the start: the flight the device stopped, or null. Told once. */
export function stoppedFlight(now = Date.now()): FlyingNote | null {
  try {
    const n = JSON.parse(localStorage.getItem(KEY) ?? "null") as FlyingNote | null;
    localStorage.removeItem(KEY);
    return n && Number.isFinite(n.t) && Number.isFinite(n.from) && now - n.t < OLD_MS ? { from: n.from, t: n.t, d: String(n.d ?? "") } : null;
  } catch {
    return null;
  }
}

/** For the log of graphics resets: "stopped after 24 min: ...". */
export function stoppedText(n: FlyingNote): string {
  return `stopped after ${Math.max(1, Math.round((n.t - n.from) / 60_000))} min: ${n.d}`;
}
