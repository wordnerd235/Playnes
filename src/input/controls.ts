// One control state fed by every input method: on-screen yoke + throttle lever (touch/mouse),
// tilt (device motion), keyboard and game controller. Taps on buttons arrive as events.

import { clamp } from "../sim/geo.ts";
import { HeldStick, lookScale, pad, PB, shapeYoke } from "./pad.ts";
import { padNav, topLayer } from "../ui/padNav.ts";

/** "flaps" lowers the flaps one notch, "flaps-up" raises them one notch. "look-reset": point the
 *  view ahead again; "map": open / close the big map; "names": town names on / off. */
export type ControlEvent = "gear" | "flaps" | "flaps-up" | "speedbrake" | "camera" | "radio" | "use" | "pause" | "help" | "throttle-full" | "look-reset" | "map" | "names" | "smoke" | "stunts";

/** The big map, worked from the controller (src/ui/maps.ts BigMap). */
export interface MapPad {
  pan(x: number, y: number, dt: number): void;
  zoom(v: number, dt: number): void;
  reset(): void;
  pick(): void;
  go(): void;
  clear(): void;
  close(): void;
}

/** Where the controller's buttons go right now. */
export type PadMode = "guide" | "menu" | "map" | "game";

export interface ControlState {
  roll: number;
  pitch: number;
  /** Lever position 0..1 (absolute). */
  throttle: number;
  brake: number;
  /** True once the player has touched the throttle since it was last reset. */
  throttleTouched: boolean;
  /** Helicopter slide, or playne rudder with "realistic details": -1 = left, +1 = right
   *  (the on-screen buttons, Q / E keys, a controller's right stick). */
  slide: number;
}

type Listener = (e: ControlEvent) => void;

/** The bumpers as a zoom: 1 the right one (in), -1 the left one (out). */
const bumpers = () => (pad.pressed[PB.RB] ? 1 : 0) - (pad.pressed[PB.LB] ? 1 : 0);

export class Controls {
  state: ControlState = { roll: 0, pitch: 0, throttle: 0, brake: 0, throttleTouched: false, slide: 0 };
  invertPitch = false;
  tiltEnabled = false;
  /** Some browsers report gravity with the opposite sign; parents can flip tilt up/down. */
  tiltFlipPitch = false;

  private touchRoll = 0;
  private touchPitch = 0;
  private touchActive = false;
  /** The on-screen yoke is being touched (it wins over the controller). */
  get touching(): boolean {
    return this.touchActive;
  }
  /** Slide buttons on screen (helicopter). */
  touchSlide = 0;
  private keys = new Set<string>();
  /** What each physical key pressed: let go of Shift first and "+" comes up as "=", which left the "+" held and the
   *  power sliding to full (27 Dec 2026). */
  private keyWas = new Map<string, string>();
  private tiltRoll = 0;
  private tiltPitch = 0;
  private tiltCal: { roll: number; pitch: number } | null = null;
  private listeners: Listener[] = [];
  private lastTiltRaw: { roll: number; pitch: number } | null = null;

  /** Set by the flight each frame: on foot (the buttons walk), and the wheels on the ground (Y is the brakes). */
  /** holdYoke: Free Flight with real controls on: the controller's yoke stays where it's left
   *  (otherwise it springs back to level with the stick, owner 22 Dec 2026). */
  /** (`gentle`: the stunt biplane. A key is all or nothing, and all of its stick rolls it right over: so keys alone give it an
   *  ordinary turn or climb, and X held with them the whole stick.) */
  ctx = { walking: false, onGround: false, holdYoke: false, gentle: false };
  /** Stick sensitivity, 1 to 10 (settings): left = the yoke, right = looking round. */
  stickLevel = { left: 5, right: 5 };

  /** The controller's yoke as the playne gets it: held or springing back, then the sensitivity. */
  get padYokeOut(): { x: number; y: number } {
    const raw = this.ctx.holdYoke ? { x: this.padYoke.x, y: this.padYoke.y } : pad.stick(0);
    return shapeYoke(raw, this.stickLevel.left);
  }
  /** The big map, when it's open (set by the HUD). */
  mapPad: MapPad | null = null;
  /** The "Controller guide" open: it gets every button (src/ui/padGuide.ts). */
  guide: ((i: number, down: boolean) => void) | null = null;
  /** Where the controller's buttons go (worked out each frame). */
  padMode: PadMode = "game";
  /** The yoke on the left stick: stays where it's left (pad.ts HeldStick). */
  readonly padYoke = new HeldStick();
  private padJump = false;
  private padAct = false;
  private padOther = false;

  constructor() {
    pad.onButton((i, down) => this.onPadButton(i, down));
    pad.onTick((now, dt) => this.onPadTick(now, dt));
    window.addEventListener("keydown", (e) => this.onKey(e, true));
    window.addEventListener("keyup", (e) => this.onKey(e, false));
    window.addEventListener("blur", () => this.keys.clear());
    window.addEventListener("devicemotion", (e) => this.onMotion(e));
  }

  on(fn: Listener): () => void {
    this.listeners.push(fn);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== fn);
    };
  }

  emit(e: ControlEvent): void {
    for (const l of this.listeners) l(e);
  }

  setThrottle(v: number, fromPlayer = true): void {
    this.state.throttle = clamp(v, 0, 1);
    if (fromPlayer) this.state.throttleTouched = true;
  }

  setTouchYoke(roll: number, pitch: number, active: boolean): void {
    this.touchRoll = clamp(roll, -1, 1);
    this.touchPitch = clamp(pitch, -1, 1);
    this.touchActive = active;
  }

  /** Ask iOS for motion permission. Must be called from a tap. */
  static async requestMotionPermission(): Promise<boolean> {
    const DME = (window as unknown as { DeviceMotionEvent?: { requestPermission?: () => Promise<string> } }).DeviceMotionEvent;
    if (DME && typeof DME.requestPermission === "function") {
      try {
        return (await DME.requestPermission()) === "granted";
      } catch {
        return false;
      }
    }
    return typeof window.DeviceMotionEvent !== "undefined";
  }

  /** Use the way the device is held right now as "neutral". */
  calibrateTilt(): void {
    this.tiltCal = this.lastTiltRaw ? { ...this.lastTiltRaw } : null;
  }

  private onMotion(e: DeviceMotionEvent): void {
    const g = e.accelerationIncludingGravity;
    if (!g || g.x === null || g.y === null || g.z === null) return;
    // Rotate gravity into screen coordinates for the current orientation.
    const angle = (screen.orientation?.angle ?? (window as unknown as { orientation?: number }).orientation ?? 0) as number;
    const r = (angle * Math.PI) / 180;
    const sx = g.x * Math.cos(r) - g.y * Math.sin(r);
    const sy = g.x * Math.sin(r) + g.y * Math.cos(r);
    // Steering-wheel roll: rotation of the gravity vector within the screen plane.
    // Turning the iPad clockwise (like a wheel to the right) gives positive roll. Browsers
    // disagree on the sign of gravity readings, which only adds a constant offset here,
    // and calibration removes it.
    const roll = Math.atan2(-sx, sy);
    // Pitch: tilting the top edge toward/away from the player.
    const pitch = Math.atan2(g.z, Math.hypot(sx, sy));
    this.lastTiltRaw = { roll, pitch };
    if (!this.tiltCal) this.tiltCal = { roll, pitch };
    const wrapPi = (v: number) => Math.atan2(Math.sin(v), Math.cos(v));
    const dr = wrapPi(roll - this.tiltCal.roll);
    const dp = (pitch - this.tiltCal.pitch) * (this.tiltFlipPitch ? -1 : 1);
    const deadzone = (v: number, dz: number) => (Math.abs(v) < dz ? 0 : (v - Math.sign(v) * dz) / (1 - dz));
    this.tiltRoll = clamp(deadzone(clamp(dr / 0.45, -1, 1), 0.08), -1, 1);
    this.tiltPitch = clamp(deadzone(clamp(dp / 0.35, -1, 1), 0.1), -1, 1);
  }

  private onKey(e: KeyboardEvent, down: boolean): void {
    const target = e.target as HTMLElement | null;
    if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT")) return;
    let k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    if (e.code) {
      if (down) {
        const was = this.keyWas.get(e.code);
        if (was && was !== k) this.keys.delete(was);
        this.keyWas.set(e.code, k);
      } else {
        k = this.keyWas.get(e.code) ?? k;
        this.keyWas.delete(e.code);
      }
    }
    if (down) {
      if (!this.keys.has(k)) {
        if (k === "g") this.emit("gear");
        if (k === "f") this.emit("flaps");
        if (k === "v") this.emit("flaps-up");
        if (k === "b") this.emit("speedbrake");
        if (k === "c") this.emit("camera");
        if (k === "r" || k === "t") this.emit("radio");
        if (k === "p" || k === "Escape") this.emit("pause");
        if (k === "h" || k === "?") this.emit("help");
      }
      this.keys.add(k);
      if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", " ", "PageUp", "PageDown"].includes(k)) e.preventDefault();
    } else {
      this.keys.delete(k);
    }
  }

  /** Call once per frame. Merges all sources into `state`. */
  update(dt: number): void {
    const k = this.keys;
    let roll = 0;
    let pitch = 0;
    if (k.has("ArrowLeft") || k.has("a")) roll -= 1;
    if (k.has("ArrowRight") || k.has("d")) roll += 1;
    // Arrow down / S = pull back (nose up), like a real yoke.
    if (k.has("ArrowDown") || k.has("s")) pitch += 1;
    if (k.has("ArrowUp") || k.has("w")) pitch -= 1;
    if (this.ctx.gentle && !k.has("x")) {
      roll *= 0.5;
      pitch *= 0.45;
    }
    if (k.has("PageUp") || k.has("=") || k.has("+") || k.has("Shift")) this.setThrottle(this.state.throttle + dt * 0.6);
    if (k.has("PageDown") || k.has("-") || k.has("Control")) this.setThrottle(this.state.throttle - dt * 0.6);
    let brake = k.has(" ") ? 1 : 0;
    let slide = this.touchSlide;
    if (k.has("q")) slide -= 1;
    if (k.has("e")) slide += 1;
    this.state.slide = clamp(slide, -1, 1);

    // Game controller (src/input/pad.ts): only while flying or walking (not in the menus or
    // the big map). Left stick: the yoke, which stays where it's left; bumpers: power (a tap
    // nudges it, held it slides); D-pad left / right: rudder (or the Chinook's slide); Y held
    // on the ground: brakes.
    if (pad.connected && this.padMode === "game" && !this.ctx.walking && !this.touchActive) {
      // (The yoke follows the stick in onPadTick, every screen frame.)
      const y = this.padYokeOut;
      roll += y.x;
      pitch += y.y;
      const now = performance.now();
      if (pad.heldMs(PB.RB, now) > 250) this.setThrottle(this.state.throttle + dt * 0.5);
      if (pad.heldMs(PB.LB, now) > 250) this.setThrottle(this.state.throttle - dt * 0.5);
      this.state.slide = clamp(this.state.slide + (pad.pressed[PB.RIGHT] ? 1 : 0) - (pad.pressed[PB.LEFT] ? 1 : 0), -1, 1);
      if (pad.pressed[PB.Y] && this.ctx.onGround) brake = 1;
    }

    if (this.touchActive) {
      roll += this.touchRoll;
      pitch += this.touchPitch;
    }
    if (this.tiltEnabled && !this.touchActive) {
      roll += this.tiltRoll;
      pitch += this.tiltPitch;
    }
    if (this.invertPitch) pitch = -pitch;
    this.state.roll = clamp(roll, -1, 1);
    this.state.pitch = clamp(pitch, -1, 1);
    this.state.brake = brake;
  }

  private walkPrev = { jump: false, act: false, other: false, view: false };

  /**
   * Walking (call once per frame): W/S or up/down arrows move, A/D step sideways, left/right
   * arrows turn, Shift runs, Space jumps, E or Enter acts (climb in). A game controller: left
   * stick moves, right stick looks, the bumpers zoom (right: in), A jumps, X acts (the View button switches view and Menu
   * pauses: onPadButton).
   */
  walkInput(dt: number): { fwd: number; side: number; turn: number; lookUp: number; zoom: number; run: boolean; jump: boolean; act: boolean; other: boolean; view: boolean } {
    const k = this.keys;
    let fwd = 0, side = 0, turn = 0, lookUp = 0, zoom = 0;
    if (k.has("w") || k.has("ArrowUp")) fwd += 1;
    if (k.has("s") || k.has("ArrowDown")) fwd -= 1;
    if (k.has("d")) side += 1;
    if (k.has("a")) side -= 1;
    if (k.has("ArrowRight")) turn += 1;
    if (k.has("ArrowLeft")) turn -= 1;
    let jump = k.has(" ");
    let act = k.has("e") || k.has("Enter");
    let other = k.has("q");
    let view = false;
    let padRun = false;
    if (pad.connected && this.padMode === "game") {
      const l = pad.stick(0), r = pad.stick(1);
      // Like the touch pad: push the stick nearly all the way to run.
      padRun = Math.hypot(l.x, l.y) > 0.9;
      side += l.x;
      fwd -= l.y;
      const k = lookScale(this.stickLevel.right);
      turn += r.x * k;
      lookUp -= r.y * k;
      zoom = bumpers();
      // (A and X arrive as presses: onPadButton.)
      jump ||= this.padJump;
      act ||= this.padAct;
      other ||= this.padOther;
    }
    this.padJump = this.padAct = this.padOther = false;
    const p = this.walkPrev;
    const out = {
      fwd: clamp(fwd, -1, 1),
      side: clamp(side, -1, 1),
      turn: clamp(turn, -1, 1) * dt,
      lookUp: clamp(lookUp, -1, 1) * dt,
      zoom: zoom * dt,
      run: k.has("Shift") || padRun,
      jump: jump && !p.jump,
      act: act && !p.act,
      other: other && !p.other,
      view: view && !p.view,
    };
    this.walkPrev = { jump, act, other, view };
    return out;
  }

  /** The right stick, for looking around while flying (0 in the menus, the map, or on foot). */
  get padLook(): { x: number; y: number } {
    if (!(pad.connected && this.padMode === "game" && !this.ctx.walking)) return { x: 0, y: 0 };
    const r = pad.stick(1), k = lookScale(this.stickLevel.right);
    return { x: r.x * k, y: r.y * k };
  }

  /** Each screen frame: where the buttons go, and the menus / big map moved by the sticks. */
  private layerAt = -Infinity;
  private layer: HTMLElement | null = null;

  /**
   * Which menu is up (and so where the controller goes). Looking makes the browser measure the
   * page, so while flying it's looked at 5 times a second, not every frame; a press looks again.
   */
  private refreshMode(now: number, fresh = false): HTMLElement | null {
    if (fresh || this.padMode !== "game" || now - this.layerAt > 200) {
      this.layerAt = now;
      this.layer = this.guide ? null : topLayer();
    }
    const layer = this.layer;
    this.padMode = this.guide ? "guide" : layer?.classList.contains("bigmap") ? "map" : layer ? "menu" : "game";
    return layer;
  }

  private onPadTick(now: number, dt: number): void {
    const layer = this.refreshMode(now);
    if (this.padMode === "game" && !this.ctx.walking && !this.touchActive) {
      const l = pad.stick(0);
      this.padYoke.update(l.x, l.y, now);
    }
    if (this.padMode === "menu") padNav.tick(layer!, now);
    else padNav.leave();
    if (this.padMode === "map" && this.mapPad) {
      const l = pad.stick(0);
      if (l.x || l.y) this.mapPad.pan(l.x, l.y, dt);
      const r = pad.stick(1);
      const z = clamp(bumpers() - r.y, -1, 1); // (right bumper: in, left: out; or the right stick)
      if (z) this.mapPad.zoom(z, dt);
      const d = (pad.pressed[PB.RIGHT] ? 1 : 0) - (pad.pressed[PB.LEFT] ? 1 : 0), e = (pad.pressed[PB.DOWN] ? 1 : 0) - (pad.pressed[PB.UP] ? 1 : 0);
      if (d || e) this.mapPad.pan(d * 0.7, e * 0.7, dt);
    }
  }

  /** A controller button pressed (down) or let go, routed by where the player is. */
  private onPadButton(i: number, down: boolean): void {
    if (this.guide) {
      this.guide(i, down);
      return;
    }
    if (!down) {
      if (this.padMode === "menu") padNav.button(i, false);
      return;
    }
    this.refreshMode(performance.now(), true);
    // Menu pauses (and resumes) everywhere.
    if (i === PB.MENU) {
      this.emit("pause");
      return;
    }
    if (this.padMode === "menu") {
      padNav.button(i);
      return;
    }
    if (this.padMode === "map" && this.mapPad) {
      const m = this.mapPad;
      if (i === PB.A) m.pick();
      else if (i === PB.X) m.go();
      else if (i === PB.Y) m.clear();
      else if (i === PB.B || i === PB.RT) m.close();
      else if (i === PB.RS) m.reset();
      return;
    }
    const walking = this.ctx.walking;
    switch (i) {
      case PB.A:
        if (walking) this.padJump = true;
        else this.emit("gear");
        break;
      case PB.X:
        if (walking) this.padAct = true;
        else this.emit("use"); // (the radio when a call is waiting, else stand up or get out)
        break;
      case PB.B:
        if (walking) this.padOther = true;
        break;
      case PB.Y:
        // In the air: speedbrakes out / in. On the ground it's the brakes, while held (update).
        if (!walking && !this.ctx.onGround) this.emit("speedbrake");
        break;
      case PB.RB:
      case PB.LB:
        if (!walking) this.setThrottle(this.state.throttle + (i === PB.RB ? 0.1 : -0.1));
        break;
      case PB.UP:
        if (!walking) this.emit("flaps-up");
        break;
      case PB.DOWN:
        if (!walking) this.emit("flaps");
        break;
      case PB.LS:
        this.padYoke.centre();
        break;
      case PB.RS:
        this.emit("look-reset");
        break;
      case PB.VIEW:
        this.emit("camera");
        break;
      case PB.RT:
        this.emit("map");
        break;
      case PB.LT:
        this.emit("names");
        break;
      default:
        break;
    }
  }

  reset(): void {
    this.padYoke.centre();
    this.state = { roll: 0, pitch: 0, throttle: 0, brake: 0, throttleTouched: false, slide: 0 };
    this.touchActive = false;
    this.touchSlide = 0;
  }
}
