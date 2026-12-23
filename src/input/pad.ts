// The game controller (an Xbox-style pad, the browser's "standard" button layout), read once per
// screen frame in one place, so a press is seen exactly once wherever it goes: the menus, the
// big map, flying or walking (src/input/controls.ts routes it; src/ui/padNav.ts moves round the
// menus; src/ui/padGuide.ts is the "Controller guide" from the "?" button).

/** Button numbers in the standard layout. */
export const PB = { A: 0, B: 1, X: 2, Y: 3, LB: 4, RB: 5, LT: 6, RT: 7, VIEW: 8, MENU: 9, LS: 10, RS: 11, UP: 12, DOWN: 13, LEFT: 14, RIGHT: 15 } as const;

/** Stick dead zone (sticks rest a little off centre), rescaled so the rest of the travel is 0..1. */
export const STICK_DZ = 0.15;

export function deadzone(x: number, y: number, dz = STICK_DZ): { x: number; y: number } {
  const m = Math.hypot(x, y);
  if (m < dz) return { x: 0, y: 0 };
  const k = Math.min(1, (m - dz) / (1 - dz)) / m;
  return { x: x * k, y: y * k };
}

/**
 * Stick sensitivity, 1 (gentle) to 10 (sharp), set by a grown-up in the settings. The left
 * stick (the yoke) gets a curve: small pushes do little, a full push is always full (level
 * 10 = about straight through, as before; 5, the default, gives about two thirds as much at
 * half a push). The right stick (looking round) just turns slower or faster.
 */
export function shapeYoke(v: { x: number; y: number }, level: number): { x: number; y: number } {
  const m = Math.hypot(v.x, v.y);
  if (m < 1e-6) return { x: 0, y: 0 };
  const L = Math.min(10, Math.max(1, level));
  const k = 1 + (10 - L) * 0.13;
  // A full push is always full control (the tightest turn the playne can make): sticks often
  // stop just short of 1, so 95% counts as all the way (owner, 22 Dec 2026).
  const out = Math.pow(Math.min(1, m / 0.95), k);
  return squareStick({ x: (v.x / m) * out, y: (v.y / m) * out });
}

/**
 * A stick moves in a circle, so pushed all the way over and pulled back a little it gave less than
 * full bank: at the diagonal 57 degrees instead of the F-16's 80, and a full circle took 109 s
 * instead of 36 (owner, 23 Dec 2026: "the f16 turn radius isn't at full potential"). Here the
 * circle is stretched to a square: at the rim whichever way is pushed most is always full.
 * Pure left / right / up / down stay as they are. (The yoke on the screen uses it too.)
 */
export function squareStick(v: { x: number; y: number }): { x: number; y: number } {
  const most = Math.max(Math.abs(v.x), Math.abs(v.y));
  if (most < 1e-6) return { x: 0, y: 0 };
  const k = Math.hypot(v.x, v.y) / most;
  return { x: Math.min(1, Math.max(-1, v.x * k)), y: Math.min(1, Math.max(-1, v.y * k)) };
}

export function lookScale(level: number): number {
  const L = Math.min(10, Math.max(1, level));
  return 0.4 + ((L - 1) * 1.2) / 9;
}

type ButtonFn = (i: number, down: boolean, heldMs: number) => void;
type TickFn = (now: number, dt: number) => void;

export class Pad {
  /** A controller is connected (and has been used, or reported itself). */
  connected = false;
  pressed: boolean[] = [];
  /** Analog value of each button 0..1 (triggers). */
  values: number[] = [];
  private since: number[] = [];
  /** Raw sticks: left x, left y, right x, right y (y down = positive). */
  axes = [0, 0, 0, 0];
  /** When a button or stick was last used (ms), or -Infinity. */
  lastUsed = -Infinity;
  private buttonFns: ButtonFn[] = [];
  private tickFns: TickFn[] = [];
  private connectFns: ((on: boolean) => void)[] = [];
  private last = 0;
  /** For the performance numbers: reads in the last second, the slowest handling (ms), errors. */
  stats = { reads: 0, perSec: 0, slowMs: 0, errors: 0, lastError: "", focused: true, lostFocus: 0, seenMs: 0, keys: [] as string[], grabbedBack: 0 };
  /** When the controller's own clock last moved (it ticks when anything on it changes). */
  private stampAt = 0;
  private stamp = -1;
  private statsAt = 0;
  private readsSince = 0;
  private slowSince = 0;

  /** The page has lost the focus: what the controller shows is frozen, not the player. */
  private away = false;
  /** Buttons held when the focus came back (the press that brought it back): ignored until let go. */
  private muted: boolean[] = [];

  constructor(
    private readonly source: () => (Gamepad | null)[] = () => (typeof navigator !== "undefined" && typeof navigator.getGamepads === "function" ? [...navigator.getGamepads()] : []),
    private readonly hasFocus: () => boolean = () => typeof document === "undefined" || document.hasFocus(),
  ) {}

  onButton(fn: ButtonFn): () => void {
    this.buttonFns.push(fn);
    return () => (this.buttonFns = this.buttonFns.filter((f) => f !== fn));
  }
  onTick(fn: TickFn): () => void {
    this.tickFns.push(fn);
    return () => (this.tickFns = this.tickFns.filter((f) => f !== fn));
  }
  onConnect(fn: (on: boolean) => void): () => void {
    this.connectFns.push(fn);
    return () => (this.connectFns = this.connectFns.filter((f) => f !== fn));
  }

  /** How long (ms) a button has been held, or 0. */
  heldMs(i: number, now = performance.now()): number {
    return this.pressed[i] ? now - (this.since[i] ?? now) : 0;
  }

  /** A stick with the dead zone taken out: 0 = left, 1 = right. */
  stick(n: 0 | 1): { x: number; y: number } {
    return deadzone(this.axes[n * 2], this.axes[n * 2 + 1]);
  }

  /** Read the controller (once per screen frame). */
  poll(now: number): void {
    const t0 = performance.now();
    const dt = this.last ? Math.min(0.1, (now - this.last) / 1000) : 0;
    this.last = now;
    let gp: Gamepad | null = null;
    for (const p of this.source()) if (p && p.connected !== false) {
      gp = p;
      break;
    }
    const on = !!gp;
    if (on !== this.connected) {
      this.connected = on;
      for (const f of this.connectFns) f(on);
    }
    if (!gp) {
      for (let i = 0; i < this.pressed.length; i++) if (this.pressed[i]) this.set(i, false, now);
      this.axes = [0, 0, 0, 0];
      return;
    }
    // iPadOS keeps the bumper and trigger presses for itself (owner, 22 Dec 2026): a press moves
    // the focus out of the page, and until it comes back the page sees the controller frozen as
    // it was, that button still held (the power then slid to full). So with no focus: let go of
    // everything and wait; when it's back, the press that brought it back doesn't count.
    if (!this.hasFocus()) {
      if (!this.away) {
        this.away = true;
        for (let i = 0; i < this.pressed.length; i++) if (this.pressed[i]) this.set(i, false, now);
        this.axes = [0, 0, 0, 0];
      }
      for (const f of this.tickFns) this.safe(() => f(now, dt));
      return;
    }
    const back = this.away;
    this.away = false;
    for (let i = 0; i < 17; i++) {
      const b = gp.buttons[i];
      const v = b ? (typeof b === "number" ? b : b.value) : 0;
      // (Triggers count as pressed past half way; on some controllers `pressed` comes early.)
      const down = b ? (i === PB.LT || i === PB.RT ? v > 0.5 : (b as GamepadButton).pressed || v > 0.5) : false;
      this.values[i] = v;
      if (back && down) this.muted[i] = true;
      if (this.muted[i]) {
        if (!down) this.muted[i] = false;
        continue;
      }
      if (down !== !!this.pressed[i]) this.set(i, down, now);
    }
    for (let k = 0; k < 4; k++) this.axes[k] = gp.axes[k] ?? 0;
    if (gp.timestamp !== this.stamp) {
      this.stamp = gp.timestamp;
      this.stampAt = now;
    }
    this.stats.seenMs = now - this.stampAt;
    if (Math.hypot(this.axes[0], this.axes[1]) > 0.5 || Math.hypot(this.axes[2], this.axes[3]) > 0.5) this.lastUsed = now;
    for (const f of this.tickFns) this.safe(() => f(now, dt));
    const took = performance.now() - t0;
    this.slowSince = Math.max(this.slowSince, took);
    this.readsSince++;
    if (now - this.statsAt >= 1000) {
      this.stats.perSec = Math.round((this.readsSince * 1000) / Math.max(1, now - this.statsAt));
      this.stats.slowMs = this.slowSince;
      this.statsAt = now;
      this.readsSince = 0;
      this.slowSince = 0;
    }
  }

  /** A bug in one handler must not stop the controller (or the other handlers). */
  private safe(fn: () => void): void {
    try {
      fn();
    } catch (err) {
      this.stats.errors++;
      this.stats.lastError = String((err as Error)?.message ?? err).slice(0, 80);
      if (this.stats.errors < 5) console.error("controller handler error", err);
    }
  }

  private set(i: number, down: boolean, now: number): void {
    const held = down ? 0 : now - (this.since[i] ?? now);
    this.pressed[i] = down;
    if (down) {
      this.since[i] = now;
      this.lastUsed = now;
    }
    for (const f of this.buttonFns) this.safe(() => f(i, down, held));
  }
}

/** The one controller reader (polled every screen frame in the browser). */
export const pad = new Pad();

const focusFns: ((focused: boolean) => void)[] = [];
/** The page lost (false) or got back (true) the keyboard focus, which the controller needs. */
export function onPageFocus(fn: (focused: boolean) => void): void {
  focusFns.push(fn);
}

if (typeof window !== "undefined" && typeof requestAnimationFrame === "function") {
  const loop = (t: number) => {
    // (Next frame asked for first: nothing in a read can stop the reading.)
    requestAnimationFrame(loop);
    try {
      pad.poll(t);
    } catch (err) {
      pad.stats.errors++;
      pad.stats.lastError = String((err as Error)?.message ?? err).slice(0, 80);
    }
  };
  requestAnimationFrame(loop);
  // iPadOS can take the keyboard focus away from the page when some controller buttons are
  // pressed (reported since iPadOS 26): the page then stops getting the controller at all. Watch
  // for it, so the game can say "tap the screen" (padNav.ts) and the numbers show it.
  // Experiment: when the focus is taken while the controller is in use, try to take it straight
  // back (the browser may not allow it; counted as "grabbed back" in the performance numbers).
  let sink: HTMLElement | null = null;
  const grabBack = () => {
    if (document.hasFocus() || document.visibilityState !== "visible") return;
    if (!sink) {
      sink = document.createElement("div");
      sink.tabIndex = -1;
      sink.setAttribute("aria-hidden", "true");
      sink.style.cssText = "position:fixed;left:0;top:0;width:1px;height:1px;opacity:0;pointer-events:none;outline:none";
      document.body.append(sink);
    }
    try {
      window.focus();
      sink.focus({ preventScroll: true });
    } catch {
      /* not allowed */
    }
    if (document.hasFocus()) {
      pad.stats.grabbedBack++;
      focusCheck();
    }
  };
  const focusCheck = () => {
    const f = document.hasFocus() && document.visibilityState === "visible";
    if (f === pad.stats.focused) return;
    pad.stats.focused = f;
    if (!f) {
      pad.stats.lostFocus++;
      if (performance.now() - pad.lastUsed < 30_000) for (const ms of [0, 60, 250]) setTimeout(grabBack, ms);
    }
    for (const fn of focusFns) fn(f);
  };
  // Keys the iPad sends (does a controller press arrive as a key, e.g. Tab?): listed in the
  // performance numbers. Tab while the controller is in use and no menu or text box is up is
  // stopped: it would move the focus off the game.
  window.addEventListener(
    "keydown",
    (e) => {
      pad.stats.keys = [...pad.stats.keys.slice(-4), e.key === " " ? "Space" : e.key];
      const t = e.target as HTMLElement | null;
      const typing = !!t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable);
      if (e.key === "Tab" && !typing && performance.now() - pad.lastUsed < 15_000) e.preventDefault();
    },
    true,
  );
  window.addEventListener("blur", focusCheck);
  window.addEventListener("focus", focusCheck);
  document.addEventListener("visibilitychange", focusCheck);
  setInterval(focusCheck, 500);
  // (Some browsers only list a controller after a button press: the poll finds it then.)
  window.addEventListener("gamepadconnected", () => pad.poll(performance.now()));
}

/**
 * The yoke on the left stick stays where you leave it (owner, 21 Dec): while the stick is pushed
 * the yoke follows it; when it's let go (it springs back to the middle in a few hundredths of a
 * second) the yoke keeps where the stick was just before. Brought back slowly by hand, the yoke
 * comes back with it. Clicking the stick (or `centre()`) puts the yoke in the middle: fly straight.
 */
export class HeldStick {
  x = 0;
  y = 0;
  private live = false;
  private hist: { t: number; x: number; y: number }[] = [];
  /** How far back (ms) to look for where the stick was before it sprang back. */
  static readonly SPRING_MS = 130;
  /** Nothing further out than this in that moment: brought back by hand, not let go. */
  static readonly SLOW_BELOW = 0.3;

  update(sx: number, sy: number, now: number): { x: number; y: number } {
    if (sx !== 0 || sy !== 0) {
      this.hist.push({ t: now, x: sx, y: sy });
      while (this.hist.length && now - this.hist[0].t > HeldStick.SPRING_MS) this.hist.shift();
      this.x = sx;
      this.y = sy;
      this.live = true;
    } else if (this.live) {
      // Let go, it sprang back from further out in the last moment: keep the furthest reading
      // from before the spring. Brought back slowly by hand, everything in the last moment was
      // small: keep the last reading (about the middle).
      let best = this.hist[this.hist.length - 1] ?? { x: 0, y: 0 };
      let m = 0;
      for (const h of this.hist) {
        if (now - h.t > HeldStick.SPRING_MS) continue;
        const hm = Math.hypot(h.x, h.y);
        if (hm > m) [m, best] = [hm, h];
      }
      if (m < HeldStick.SLOW_BELOW) best = this.hist[this.hist.length - 1] ?? { x: 0, y: 0 };
      this.x = best.x;
      this.y = best.y;
      this.live = false;
      this.hist = [];
    }
    return { x: this.x, y: this.y };
  }

  centre(): void {
    this.x = this.y = 0;
    this.live = false;
    this.hist = [];
  }
}
