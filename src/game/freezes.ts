// What held the picture up: every stop of a quarter of a second or more, with where the time went and what had just
// happened, for the performance numbers. Owner's iPad, 2 Jan 2027: about 2 seconds of nothing just after a snap roll,
// while the numbers said "hitches 0" (a frame over a second was taken for a hidden page), and nothing here could show it.

/** A frame this long is a hitch, one you can see (ms). */
export const HITCH_MS = 50;
/** Shortest stop written down (ms). */
export const FREEZE_MS = 250;
const KEEP = 3;

/** What just happened (newest last): a few short words, from anywhere in the game. */
const lately: { t: number; what: string }[] = [];
export function note(what: string): void {
  lately.push({ t: performance.now(), what });
  if (lately.length > 12) lately.shift();
}

export interface FrameParts {
  /** When this frame started, and how long since the one before (ms). */
  now: number;
  gap: number;
  /** The frame before: its game code and its drawing (ms). */
  game: number;
  draw: number;
  /** The page's own timer went on in the meantime: it was only the screen that waited. */
  ticks: number;
  /** Counts that only grow, or the amount now: shown as what changed over the stop. */
  counts: Record<string, number>;
}

export class FreezeLog {
  readonly lines: string[] = [];
  total = 0;
  private was: Record<string, number> | null = null;
  /** Hitches of the whole flight, by what held them up. (The 10 second count is back to 0 by the time anyone has paused to look: owner, 2 Jan 2027.) */
  hitches = 0;
  private worst = 0;
  private causes = new Map<string, number>();

  /** A new flight. */
  restart(): void {
    this.hitches = this.worst = this.total = 0;
    this.causes.clear();
    this.lines.length = 0;
    this.was = null;
  }

  /** "hitches this flight 12, worst 0.21 s: screen 8, drawing (picture size) 4" */
  summary(): string {
    const by = [...this.causes].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([k, n]) => `${k} ${n}`);
    return `hitches this flight ${this.hitches}${this.hitches ? `, worst ${(this.worst / 1000).toFixed(2)} s: ${by.join(", ")}` : ""}`;
  }

  /** One frame. `skip`: the page was hidden, or this isn't flying. */
  frame(f: FrameParts, clock: string, skip = false): void {
    const was = this.was;
    this.was = f.counts;
    if (skip || !was || f.gap <= HITCH_MS) return;
    const rest = Math.max(0, f.gap - f.game - f.draw);
    const most = Math.max(rest, f.game, f.draw);
    // Waiting between two frames: with the page's timer running, for the graphics; without it, the page itself stood still.
    const where = most === f.game ? "game" : most === f.draw ? "drawing" : f.ticks > (rest / 100) * 0.4 ? "screen" : "page";
    const grew = Object.entries(f.counts).filter(([k, n]) => n !== (was[k] ?? n)).map(([k, n]) => `${k} ${n > was[k] ? "+" : ""}${Math.round((n - was[k]) * 10) / 10}`);
    const from = f.now - f.gap;
    const before = lately.filter((e) => e.t > from - 3000).slice(-5).map((e) => `${e.what} ${e.t <= from ? `${((from - e.t) / 1000).toFixed(1)} s before` : "during"}`);
    const during = lately.filter((e) => e.t > from && e.t <= f.now).pop()?.what ?? ((f.counts.shapes ?? 0) > (was.shapes ?? 0) ? "map pieces" : "");
    const cause = during ? `${where} (${during})` : where;
    this.hitches++;
    this.worst = Math.max(this.worst, f.gap);
    this.causes.set(cause, (this.causes.get(cause) ?? 0) + 1);
    if (f.gap < FREEZE_MS) return;
    this.total++;
    this.lines.push(
      `freeze ${(f.gap / 1000).toFixed(1)} s at ${clock}: ${where} (game ${Math.round(f.game)}, drawing ${Math.round(f.draw)}, waiting ${Math.round(rest)}, ticks ${f.ticks})` +
        `${grew.length ? ` · ${grew.join(", ")}` : ""}${before.length ? ` · ${before.join(", ")}` : ""}`,
    );
    if (this.lines.length > KEEP) this.lines.shift();
  }
}
