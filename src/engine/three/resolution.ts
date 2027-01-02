// How many pixels Test2 and Test3 draw: the browser's page zoom taken back out, and an automatic
// step down in resolution while flying is slow on the Sharper and Sharpest settings.

/**
 * The share of a real screen point that one of the page's points covers: 1 normally, 0.5 with
 * Safari's page zoom at 50% (the page is then told the window is twice as big, and the game drew
 * four times the pixels: 3496x1508 on an iPhone whose screen has 2622x1206; owner, 22 Dec 2026).
 */
export function pageZoom(w: number, h: number, screenW: number, screenH: number): number {
  const page = Math.max(w, h), real = Math.max(screenW, screenH);
  return real > 0 && page > real * 1.02 ? real / page : 1;
}

/** How far the resolution may drop at each map detail setting (1 = not at all): Sharper to
 *  Normal's sharpness, Sharpest to just above it. The softer settings are left as they are. */
export function resolutionFloorFor(level: number): number {
  return level >= 5 ? 0.7 : level === 4 ? 0.8 : 1;
}

/** Slower than this (ms) counts as slow: 45 frames a second. */
const SLOW_MS = 1000 / 45;
/**
 * On a computer: 57 a second. Its screen shows 60, and a frame that isn't ready waits for the next turn: at the owner's
 * 49 a second (laptop, Sharper, 28 Dec 2026, "awfully stuttery") every fourth or fifth picture stood twice as long.
 */
const SLOW_MS_COMPUTER = 1000 / 57;
/** The frame time (ms) a computer's step down aims for: a little under 60 a second, so there is room. */
const AIM_MS = 15;
/**
 * The graphics chip's own time for a frame (ms), where the browser tells it (gpuClock.ts): over CHIP_MOST there is no
 * room left, and it aims for CHIP_AIM. Under CHIP_FREE the chip isn't what slows the game, and fewer pixels
 * would only blur. (Owner's laptop, 29 Dec 2026. Built-in chip: 15 ms at 56 frames a second, with stutters, the resolution
 * already down to 1.2; the frame times alone had called that nearly fine. Its fast chip: 9 ms, one hitch of 61 that was not the chip's.)
 */
const CHIP_MOST = 12.5, CHIP_AIM = 11, CHIP_FREE = 10;
/** Tries at more sharpness on a computer: after this many calm windows (30 s) at first, 10 minutes at most. */
const UP_COMPUTER = 15, UP_COMPUTER_MOST = 300;
/**
 * The same on iPads and phones: 16 s at first, five minutes at most. (It was 8 s, doubling up to two minutes. Every change makes all the
 * picture buffers anew, a hitch of its own: the owner's numbers at Sharpest, 2 Jan 2027, "changed 8" and "tons of hitches".)
 */
const UP_TOUCH = 8, UP_TOUCH_MOST = 150;

/** How far it may drop on a computer: to the screen's own points (1 to 1), at any map detail setting. Laptops draw 1.25 to 2 times as many each way. */
export function computerFloor(level: number, full: number): number {
  // (In tenths, as it is used.)
  return Math.min(resolutionFloorFor(level), Math.max(0.5, Math.ceil(10 / Math.max(1, full) - 0.01) / 10));
}
const WINDOW_MS = 2000;

/**
 * Lowers the drawing resolution a tenth at a time while frames stay under 45 a second, and brings
 * it back when there's clearly room. Every change makes the 3D clouds start afresh, so it is slow
 * to act and doesn't go back up only to come straight down again. When fewer pixels don't help
 * (the iPad's Low Power Mode holds every page at 30), it gives the sharpness back and waits.
 */
export class ResolutionGovernor {
  scale = 1;
  private floor = 1;
  private frames: number[] = [];
  private windowStart = -1;
  private slow = 0;
  private calm = 0;
  private quietUntil = 0;
  private blockedUntil = 0;
  private blockMs = 60_000;
  private raisedAt = -1e9;
  private upWait = 4;
  /** Frame time before the first step down (ms). */
  private before = 0;
  private chipSum = 0;
  private chipN = 0;
  private checked = false;

  /** `computer`: see SLOW_MS_COMPUTER. It gets there in one step, because every change shows. */
  constructor(private readonly computer = false) {
    this.upWait = computer ? UP_COMPUTER : UP_TOUCH;
  }

  /** Change how far it may go. */
  setFloor(floor: number): void {
    this.floor = floor;
    this.scale = Math.max(this.scale, floor);
  }

  /** Back to full resolution, forgetting what it measured. */
  reset(): void {
    this.scale = 1;
    this.slow = this.calm = 0;
    this.blockedUntil = 0;
    this.blockMs = 60_000;
    this.raisedAt = -1e9;
    this.upWait = this.computer ? UP_COMPUTER : UP_TOUCH;
    this.checked = false;
    this.restart(0);
  }

  /** Ignore the next `ms` (a new place is loading). */
  hold(now: number, ms: number): void {
    this.slow = this.calm = 0;
    this.restart(Math.max(this.quietUntil, now + ms));
  }

  private restart(quietUntil: number): void {
    this.quietUntil = quietUntil;
    this.frames.length = this.chipSum = this.chipN = 0;
    this.windowStart = -1;
  }

  /** Feed it every frame (`now` in ms); `chip`: the graphics chip's own time (ms) on a computer, if known. True when `scale` changed. */
  frame(now: number, dtMs: number, chip: number | null = null): boolean {
    if (this.floor >= 1 || now < this.quietUntil) return false;
    if (this.windowStart < 0) this.windowStart = now;
    if (this.computer && chip !== null) (this.chipSum += chip), this.chipN++;
    if (dtMs > 0 && dtMs < 250) this.frames.push(dtMs);
    if (now - this.windowStart < WINDOW_MS || this.frames.length < 10) return false;
    // The usual frame: the slowest tenth (map pieces arriving) left out.
    const f = this.frames.sort((a, b) => a - b), n = Math.ceil(f.length * 0.9);
    let sum = 0;
    for (let i = 0; i < n; i++) sum += f[i];
    const avg = sum / n;
    this.frames.length = 0;
    this.windowStart = now;
    const gpu = this.chipN ? this.chipSum / this.chipN : null;
    this.chipSum = this.chipN = 0;
    if (gpu !== null) return this.byChip(now, avg, gpu);

    const slowMs = this.computer ? SLOW_MS_COMPUTER : SLOW_MS;
    // As low as it goes: did it help?
    if (this.scale <= this.floor && !this.checked) {
      this.checked = true;
      if (avg > slowMs && avg > this.before * 0.94) {
        this.blockedUntil = now + this.blockMs;
        this.blockMs = Math.min(480_000, this.blockMs * 2);
        return this.to(1, now);
      }
    }
    if (avg > slowMs) {
      this.calm = 0;
      if (++this.slow < 2 || this.scale <= this.floor || now < this.blockedUntil) return false;
      if (this.scale === 1) {
        this.before = avg;
        this.checked = false;
      }
      const soon = now - this.raisedAt < 60_000;
      if (this.computer) {
        this.upWait = soon ? Math.min(UP_COMPUTER_MOST, this.upWait * 2) : UP_COMPUTER;
        // (The time goes with the pixels, so with the square. After a try at more: just back.)
        const to = soon ? this.scale - 0.1 : Math.min(this.scale - 0.1, Math.floor(this.scale * Math.sqrt(AIM_MS / avg) * 10 + 0.3) / 10);
        return this.to(Math.max(this.floor, to), now);
      }
      this.upWait = soon ? Math.min(UP_TOUCH_MOST, this.upWait * 4) : UP_TOUCH;
      return this.to(Math.max(this.floor, this.scale - 0.1), now);
    }
    this.slow = 0;
    if (this.scale >= 1) return false;
    // Room to go back up: only if the extra pixels should still leave it above 45.
    const next = Math.min(1, this.scale + 0.1);
    // (A computer at a steady 60 can't tell how much room there is: it tries now and then.)
    if (!this.computer && avg * (next / this.scale) ** 2 > slowMs * 0.99) this.calm = 0;
    else if (++this.calm >= this.upWait) {
      this.raisedAt = now;
      return this.to(next, now);
    }
    return false;
  }

  /** A computer whose chip's own time is known: that decides, not how many frames came late. */
  private byChip(now: number, avg: number, gpu: number): boolean {
    if (gpu > CHIP_MOST || (avg > SLOW_MS_COMPUTER && gpu > CHIP_FREE)) {
      this.calm = 0;
      if (++this.slow < 2 || this.scale <= this.floor) return false;
      this.upWait = now - this.raisedAt < 60_000 ? Math.min(UP_COMPUTER_MOST, this.upWait * 2) : UP_COMPUTER;
      return this.to(Math.max(this.floor, Math.min(this.scale - 0.1, Math.floor(this.scale * Math.sqrt(CHIP_AIM / gpu) * 10 + 0.3) / 10)), now);
    }
    this.slow = 0;
    if (this.scale >= 1) return false;
    const next = Math.min(1, this.scale + 0.1);
    if (gpu * (next / this.scale) ** 2 > CHIP_AIM) this.calm = 0;
    else if (++this.calm >= this.upWait) {
      this.raisedAt = now;
      return this.to(next, now);
    }
    return false;
  }

  private to(scale: number, now: number): boolean {
    this.scale = Math.round(scale * 10) / 10;
    this.slow = this.calm = 0;
    // (The change itself, at most 4 s later, makes a slow frame or two.)
    this.restart(now + 1500);
    return true;
  }
}
