// On a computer: how fast Google's map pieces are fetched and unpacked, so the line of waiting pieces stays short.
// Owner's laptop, 27 Dec 2026: "tiles very close to the playne (even ones it's directly over) aren't loading fast
// enough". Measured on the same flight: pieces came in far faster than they were unpacked (three at a time, whatever
// the line), so 1,000 to 2,000 stood waiting, most of them for ground already behind, and all were sorted again
// in every frame. (iPads and phones have their own rule: google.ts.)

/** Pieces unpacked at once, with this many waiting. Most of a piece's work is done in the background. */
export function unpackAtOnce(waiting: number): number {
  return waiting > 80 ? 12 : waiting > 24 ? 8 : 5;
}

/** Starting pieces may take this much of a frame (ms). */
const START_MS = 3;
interface Line {
  items: unknown[];
  maxJobs: number;
  currJobs: number;
  sort(): void;
  tryRunJobs(): void;
  scheduleJobRun(): void;
}
/**
 * The library starts as many as it may in one go, inside a frame: with twelve allowed and a long line that is twelve
 * files opened in the same frame, a millisecond or two each. (Owner's laptop, 29 Dec 2026, on Sharpest in the F-16:
 * 273 waiting, and one frame of 61 ms.) Here: one after the other until the time is up, the rest in the next frame.
 */
export function startInSteps(line: Line, clock: () => number = () => performance.now(), ms = START_MS): void {
  const own = line.tryRunJobs.bind(line), sort = line.sort.bind(line);
  line.tryRunJobs = () => {
    const most = line.maxJobs, end = clock() + ms;
    sort();
    line.sort = () => {};
    try {
      for (let n = 0; n < most && line.items.length && line.currJobs < most && (!n || clock() < end); n++) {
        line.maxJobs = line.currJobs + 1;
        own();
      }
    } finally {
      line.maxJobs = most;
      line.sort = sort;
    }
    if (line.items.length && line.currJobs < most) line.scheduleJobRun();
  };
}

/** Pieces fetched at once: fewer while the unpacking is behind, so the next one fetched is the one needed now. */
export function fetchAtOnce(waiting: number): number {
  return waiting > 100 ? 3 : waiting > 48 ? 8 : 16;
}

/** Waiting and not asked for by the map for this long (ms): let go of. */
const STALE_MS = 1500;

/** Finds the waiting pieces the map stopped asking for a while ago (behind the playne, or no longer needed this fine). */
export class Leftovers<T extends object> {
  private since = new Map<T, number>();

  /** `now` in ms. What to let go of. */
  find(now: number, waiting: Iterable<T>, needed: (t: T) => boolean): T[] {
    const old = this.since, out: T[] = [];
    this.since = new Map();
    for (const t of waiting) {
      if (needed(t)) continue;
      const from = old.get(t) ?? now;
      if (now - from >= STALE_MS) out.push(t);
      else this.since.set(t, from);
    }
    return out;
  }
}
