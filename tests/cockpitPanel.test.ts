// @vitest-environment happy-dom
// The flying screen in a pretend page: keyboard, touch controls, a pretend game controller, the gauges,
// the small and big maps, and moving round the menus with the controller.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Controls as ControlsType, ControlEvent } from "../src/input/controls.ts";
import type { Hud as HudType, HudData } from "../src/ui/hud.ts";
import type { MapState } from "../src/ui/maps.ts";

vi.useFakeTimers();
const drawn: { op: string; args: unknown[] }[] = [];
const ctx2d = new Proxy({} as Record<string, unknown>, {
  get: (t, k: string) => (k in t ? t[k] : (...args: unknown[]) => void drawn.push({ op: k, args })),
  set: (t, k: string, v) => ((t[k] = v), true),
});
HTMLCanvasElement.prototype.getContext = (() => ctx2d) as never;
HTMLElement.prototype.setPointerCapture = function (id: number) { (this as unknown as { cap: number }).cap = id; };
HTMLElement.prototype.hasPointerCapture = function (id: number) { return (this as unknown as { cap: number }).cap === id; };
(globalThis as unknown as { matchMedia: unknown }).matchMedia = () => ({ matches: false, addEventListener() {} });
document.hasFocus = () => true;
// The pretend page has no layout: places given by hand (x, y, w, h), else a small box.
const boxes = new Map<Element, [number, number, number, number]>();
const place = (e: Element, ...b: [number, number, number, number]) => boxes.set(e, b);
Element.prototype.getBoundingClientRect = function () {
  const [x, y, w, h] = boxes.get(this) ?? [0, 0, 20, 20];
  return { x, y, left: x, top: y, width: w, height: h, right: x + w, bottom: y + h, toJSON() {} } as DOMRect;
};
Element.prototype.getClientRects = function () { return [this.getBoundingClientRect()] as never; };
Object.defineProperty(HTMLElement.prototype, "clientWidth", { get() { return (boxes.get(this) ?? [0, 0, 0, 0])[2] || (this.classList.contains("bigmap-stage") || this.tagName === "CANVAS" ? 1000 : 200); }, configurable: true });
Object.defineProperty(HTMLElement.prototype, "clientHeight", { get() { return this.classList.contains("bigmap-stage") || this.tagName === "CANVAS" ? 700 : 200; }, configurable: true });

// A controller: buttons 0..16 and four stick axes, seen by the game each frame.
const gp = { on: false, buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })), axes: [0, 0, 0, 0] };
let stamp = 0;
(navigator as unknown as { getGamepads: () => unknown[] }).getGamepads = () => (gp.on ? [{ connected: true, buttons: gp.buttons, axes: gp.axes, timestamp: ++stamp }] : []);

const { Controls } = await import("../src/input/controls.ts");
const { PB } = await import("../src/input/pad.ts");
const { Hud } = await import("../src/ui/hud.ts");
const { topLayer } = await import("../src/ui/padNav.ts");
const { AIRPORTS, airportByCode, setPlayableArea } = await import("../src/data/airports.ts");
const { distance } = await import("../src/sim/geo.ts");

const controls: ControlsType = new Controls();
let events: ControlEvent[] = [];
controls.on((e) => events.push(e));
const key = (k: string, down = true, code = k, target: EventTarget = document.body) => target.dispatchEvent(new KeyboardEvent(down ? "keydown" : "keyup", { key: k, code, bubbles: true, cancelable: true }));
/** Frames of the game's own reading of the keys (60 a second). */
const frames = (s: number) => { for (let t = 0; t < s; t += 1 / 60) controls.update(1 / 60); };
const button = (i: number, down: boolean) => { gp.buttons[i] = { pressed: down, value: down ? 1 : 0 }; vi.advanceTimersByTime(40); };
const tap = (i: number) => { button(i, true); button(i, false); };
const stick = (...a: number[]) => { gp.axes = [...a, 0, 0, 0, 0].slice(0, 4); vi.advanceTimersByTime(40); };
const point = (e: Element, type: string, x = 0, y = 0, id = 1) => e.dispatchEvent(Object.assign(new Event(type, { bubbles: true, cancelable: true }), { clientX: x, clientY: y, pointerId: id }));

beforeAll(() => setPlayableArea(null));
afterAll(() => vi.useRealTimers());
beforeEach(() => {
  window.dispatchEvent(new Event("blur"));
  gp.on = false;
  gp.axes = [0, 0, 0, 0];
  gp.buttons = gp.buttons.map(() => ({ pressed: false, value: 0 }));
  document.body.replaceChildren();
  vi.advanceTimersByTime(400);
  controls.reset();
  controls.ctx = { walking: false, onGround: false, holdYoke: false, gentle: false };
  controls.invertPitch = controls.tiltEnabled = false;
  controls.mapPad = null;
  controls.guide = null;
  events = [];
});

describe("keyboard", () => {
  it("each key does its job once, however long it's held", () => {
    const jobs: [string, ControlEvent][] = [["g", "gear"], ["f", "flaps"], ["v", "flaps-up"], ["b", "speedbrake"], ["c", "camera"], ["r", "radio"], ["t", "radio"], ["p", "pause"], ["Escape", "pause"], ["h", "help"], ["?", "help"]];
    for (const [k] of jobs) { key(k); key(k); key(k); key(k, false); }
    expect(events).toEqual(jobs.map(([, e]) => e));
  });
  it("steers with the arrows or WASD, down and S pulling up", () => {
    for (const [k, roll, pitch] of [["ArrowLeft", -1, 0], ["d", 1, 0], ["ArrowDown", 0, 1], ["w", 0, -1], ["S", 0, 1]] as const) {
      key(k);
      frames(0.02);
      expect([controls.state.roll, controls.state.pitch], k).toEqual([roll, pitch]);
      key(k, false);
      frames(0.02);
      expect([controls.state.roll, controls.state.pitch]).toEqual([0, 0]);
    }
    controls.invertPitch = true;
    key("ArrowDown");
    frames(0.02);
    expect(controls.state.pitch).toBe(-1);
  });
  it("power slides while held and stops when let go", () => {
    key("PageUp");
    frames(1);
    key("PageUp", false);
    expect(controls.state.throttle).toBeCloseTo(0.6, 1);
    expect(controls.state.throttleTouched).toBe(true);
    frames(1);
    expect(controls.state.throttle).toBeCloseTo(0.6, 1);
    key("-");
    frames(5);
    key("-", false);
    expect(controls.state.throttle).toBe(0);
  });
  it("plus with Shift: stops too, whichever key is let go first", () => {
    key("Shift", true, "ShiftLeft");
    key("+", true, "Equal");
    frames(0.3);
    key("Shift", false, "ShiftLeft");
    key("=", false, "Equal"); // (Shift was let go first: the same key now says "=")
    const at = controls.state.throttle;
    frames(2);
    expect(controls.state.throttle).toBe(at);
  });
  it("space brakes, Q and E slide; nothing is stuck after another window was in front", () => {
    key(" ");
    key("q");
    frames(0.02);
    expect([controls.state.brake, controls.state.slide]).toEqual([1, -1]);
    window.dispatchEvent(new Event("blur"));
    frames(0.02);
    expect([controls.state.brake, controls.state.slide]).toEqual([0, 0]);
  });
  it("typing a name doesn't fly the playne", () => {
    const box = document.createElement("input");
    document.body.append(box);
    key("g", true, "KeyG", box);
    key("w", true, "KeyW", box);
    frames(0.02);
    expect([events, controls.state.pitch]).toEqual([[], 0]);
  });
  it("on foot: walks, turns and runs; jumping and climbing in happen once per press", () => {
    key("w");
    key("Shift");
    key("ArrowRight");
    key(" ");
    key("e");
    const a = controls.walkInput(0.1), b = controls.walkInput(0.1);
    expect(a).toMatchObject({ fwd: 1, turn: 0.1, run: true, jump: true, act: true });
    expect(b).toMatchObject({ fwd: 1, jump: false, act: false });
  });
});

describe("tilting the iPad", () => {
  const tilt = (deg: number, back = 0) => {
    const r = (deg * Math.PI) / 180, p = (back * Math.PI) / 180;
    window.dispatchEvent(Object.assign(new Event("devicemotion"), { accelerationIncludingGravity: { x: -9.8 * Math.sin(r) * Math.cos(p), y: 9.8 * Math.cos(r) * Math.cos(p), z: 9.8 * Math.sin(p) } }));
    frames(0.02);
    return controls.state;
  };
  it("measures from how it's held, ignores a tremble, and stays off until asked", () => {
    controls.reset();
    tilt(5);
    controls.calibrateTilt();
    expect(tilt(30).roll).toBe(0);
    controls.tiltEnabled = true;
    expect(tilt(5).roll).toBe(0);
    expect(tilt(6).roll).toBe(0);
    expect(tilt(20).roll).toBeGreaterThan(0.3);
    expect(tilt(-10).roll).toBeLessThan(-0.3);
    expect(tilt(80).roll).toBe(1);
    const up = tilt(5, 15).pitch;
    controls.tiltFlipPitch = true;
    expect(tilt(5, 15).pitch).toBeCloseTo(-up, 5);
    controls.tiltFlipPitch = false;
    expect(Math.abs(up)).toBeGreaterThan(0.3);
  });
});

describe("game controller, flying", () => {
  beforeEach(() => {
    gp.on = true;
    vi.advanceTimersByTime(300);
    events = [];
  });
  it("every button", () => {
    for (const [b, e] of [[PB.A, "gear"], [PB.X, "use"], [PB.Y, "speedbrake"], [PB.UP, "flaps-up"], [PB.DOWN, "flaps"], [PB.RS, "look-reset"], [PB.VIEW, "camera"], [PB.RT, "map"], [PB.LT, "names"], [PB.MENU, "pause"]] as const) {
      events = [];
      tap(b);
      expect(events, String(b)).toEqual([e]);
    }
  });
  it("bumpers: a tap nudges the power, holding slides it", () => {
    tap(PB.RB);
    expect(controls.state.throttle).toBeCloseTo(0.1, 5);
    button(PB.RB, true);
    vi.advanceTimersByTime(300);
    frames(1);
    button(PB.RB, false);
    expect(controls.state.throttle).toBeGreaterThan(0.6);
    const at = controls.state.throttle;
    tap(PB.LB);
    expect(controls.state.throttle).toBeCloseTo(at - 0.1, 5);
  });
  it("Y is the brakes on the ground, held", () => {
    controls.ctx.onGround = true;
    button(PB.Y, true);
    frames(0.02);
    expect([controls.state.brake, events]).toEqual([1, []]);
    button(PB.Y, false);
    frames(0.02);
    expect(controls.state.brake).toBe(0);
  });
  it("the stick springs back; with real controls it stays; the left stick's click centres it", () => {
    stick(1, 0);
    frames(0.02);
    expect(controls.state.roll).toBe(1);
    stick(0, 0);
    frames(0.02);
    expect(controls.state.roll).toBe(0);
    controls.ctx.holdYoke = true;
    stick(0.8, 0);
    vi.advanceTimersByTime(600);
    stick(0, 0);
    vi.advanceTimersByTime(600);
    frames(0.02);
    expect(controls.state.roll).toBeGreaterThan(0.2);
    tap(PB.LS);
    frames(0.02);
    expect(controls.state.roll).toBe(0);
  });
  it("a finger on the screen wins over the stick; unplugged, everything lets go", () => {
    stick(1, 0);
    controls.setTouchYoke(-0.5, 0, true);
    frames(0.02);
    expect(controls.state.roll).toBe(-0.5);
    controls.setTouchYoke(0, 0, false);
    gp.on = false;
    vi.advanceTimersByTime(40);
    frames(0.02);
    expect(controls.state.roll).toBe(0);
  });
  it("on foot: the same buttons jump and climb in, and the bumpers zoom instead of moving the power", () => {
    controls.ctx.walking = true;
    controls.walkInput(0.1);
    tap(PB.A);
    expect(controls.walkInput(0.1)).toMatchObject({ jump: true, act: false });
    tap(PB.X);
    expect(controls.walkInput(0.1)).toMatchObject({ jump: false, act: true });
    button(PB.RB, true);
    expect(controls.walkInput(0.1).zoom).toBeCloseTo(0.1);
    button(PB.RB, false);
    button(PB.LB, true);
    expect(controls.walkInput(0.1).zoom).toBeCloseTo(-0.1);
    button(PB.LB, false);
    stick(0, -0.95);
    expect(controls.walkInput(0.1)).toMatchObject({ fwd: expect.closeTo(0.94, 1), run: true });
    expect([controls.state.throttle, events]).toEqual([0, []]);
    expect(controls.padLook).toEqual({ x: 0, y: 0 });
  });
});

describe("game controller, in the menus", () => {
  const menu = (html: string) => {
    document.body.innerHTML = html;
    gp.on = true;
  };
  const at = (sel: string, x: number, y: number, w = 100, h = 50) => place(document.querySelector(sel)!, x, y, w, h);
  const ring = () => document.querySelector(".pad-focus")?.id ?? null;
  beforeEach(() => { gp.on = true; tap(PB.LS); });
  it("rings the main button, moves to the nearest one that way, presses it, and goes back", () => {
    menu(`<div class="screens"><button id="back" aria-label="Back"></button><button id="a" class="btn"></button><button id="b" class="btn primary"></button><button id="c" class="btn"></button><button id="off" class="btn" disabled></button></div>`);
    at("#back", 0, 0, 40, 40); at("#a", 100, 200); at("#b", 300, 200); at("#c", 300, 400); at("#off", 500, 200);
    const pressed: string[] = [];
    for (const b of document.querySelectorAll("button")) b.addEventListener("click", () => pressed.push(b.id));
    vi.advanceTimersByTime(300);
    expect([controls.padMode, ring()]).toEqual(["menu", "b"]);
    stick(-1, 0);
    expect(ring()).toBe("a");
    stick(0, 0);
    tap(PB.RIGHT);
    tap(PB.RIGHT); // (nothing further right but a button that's switched off)
    expect(ring()).toBe("b");
    tap(PB.DOWN);
    expect(ring()).toBe("c");
    tap(PB.A);
    tap(PB.B);
    expect(pressed).toEqual(["c", "back"]);
    expect(events.filter((e) => e !== "look-reset")).toEqual([]);
  });
  it("holding the stick keeps moving, after a moment", () => {
    menu(`<div class="screens">${Array.from({ length: 8 }, (_, i) => `<button id="r${i}" class="btn"></button>`).join("")}</div>`);
    for (let i = 0; i < 8; i++) at(`#r${i}`, 0, i * 60);
    vi.advanceTimersByTime(300);
    stick(0, 1);
    vi.advanceTimersByTime(200);
    expect(ring()).toBe("r1");
    vi.advanceTimersByTime(600);
    expect(Number(ring()!.slice(1))).toBeGreaterThanOrEqual(3);
  });
  it("sliders and lists change with left and right", () => {
    menu(`<div class="screens"><input id="vol" type="range" min="0" max="1" step="0.05" value="0.5"><select id="pick"><option value="x">x</option><option value="y">y</option></select></div>`);
    at("#vol", 0, 100); // (a drop-down can't be placed here: it's at the top left)
    vi.advanceTimersByTime(300);
    if (ring() !== "vol") tap(PB.DOWN);
    expect(ring()).toBe("vol");
    let heard = 0;
    document.addEventListener("change", () => heard++);
    tap(PB.RIGHT);
    expect(Number((document.querySelector("#vol") as HTMLInputElement).value)).toBeCloseTo(0.55);
    tap(PB.UP);
    tap(PB.RIGHT);
    tap(PB.RIGHT);
    expect((document.querySelector("#pick") as HTMLSelectElement).value).toBe("y");
    expect(heard).toBe(2);
  });
  it("works the card on top, then the page under it at the button it was on", () => {
    menu(`<div class="screens"><button id="p1" class="plane-card selected"></button><button id="p2" class="plane-card"></button></div>`);
    at("#p1", 0, 0); at("#p2", 200, 0);
    vi.advanceTimersByTime(300);
    tap(PB.RIGHT);
    expect(ring()).toBe("p2");
    document.body.insertAdjacentHTML("beforeend", `<div class="plane-sheet"><button id="prev" class="sheet-page prev"></button><button id="fly" class="btn primary"></button><button id="next" class="sheet-page next"></button></div>`);
    const pressed: string[] = [], sheet = document.querySelector(".plane-sheet")!;
    sheet.addEventListener("click", (e) => { pressed.push((e.target as HTMLElement).id || "backdrop"); if (e.target === sheet) sheet.remove(); });
    vi.advanceTimersByTime(300);
    expect(topLayer()).toBe(sheet);
    expect(ring()).toBe("fly");
    tap(PB.LB);
    tap(PB.RB);
    tap(PB.B);
    expect(pressed).toEqual(["prev", "next", "backdrop"]);
    vi.advanceTimersByTime(300);
    expect(ring()).toBe("p2");
  });
  it("holds a button that needs holding", () => {
    menu(`<div class="screens"><button id="g" data-pad-hold="1"></button></div>`);
    vi.advanceTimersByTime(300);
    const seen: string[] = [];
    for (const t of ["pointerdown", "pointerup"]) document.querySelector("#g")!.addEventListener(t, () => seen.push(t));
    button(PB.A, true);
    vi.advanceTimersByTime(1000);
    expect(seen).toEqual(["pointerdown"]);
    button(PB.A, false);
    expect(seen).toEqual(["pointerdown", "pointerup"]);
  });
  it("the controller guide gets every button, and nothing else does", () => {
    const got: number[] = [];
    controls.guide = (i, down) => { if (down) got.push(i); };
    vi.advanceTimersByTime(40);
    events = [];
    tap(PB.A);
    tap(PB.MENU);
    expect([got, events, controls.padMode]).toEqual([[PB.A, PB.MENU], [], "guide"]);
  });
});

const data = (over: Partial<HudData> = {}): HudData => ({
  speedKt: 120.4, groundKt: 131.6, windText: null, altFt: 3456, heading: 90, bank: 20, pitch: 5, throttle: 0.6, gearDown: true, fixedGear: false, flaps: 0, onGround: false, progress: 0.5, from: "TRI", to: "CLT",
  warp: false, hoopsLeft: null, cruiseAltFt: 41000, aglFt: 1234, aglSure: true, airbrake: false, airbrakeOk: true, padUse: false, flapLimitsKt: [200, 180, 160], ...over,
});

describe("the flying screen", () => {
  let hud: HudType;
  const $ = (sel: string) => hud.root.querySelector<HTMLElement>(sel)!;
  const text = (sel: string) => $(sel).textContent;
  beforeEach(() => {
    hud = new Hud(document.body, controls);
    hud.show("TRI", "CLT");
  });
  it("gauges read the way they should", () => {
    hud.update(data());
    expect([text(".gauge-speed .gauge-v"), text(".gauge-sub"), text(".gauge-alt .gauge-v"), text(".alt-agl")]).toEqual(["120", "ground 132", "3460", "↓ 1,230 ft\nabove ground"]);
    expect($(".gauge-wind").hidden).toBe(true);
    hud.update(data({ altFt: 41000, windText: "wind 15 kt from W", aglFt: null }));
    expect([text(".gauge-alt .gauge-v"), text(".alt-target"), text(".gauge-wind")]).toEqual(["FL410", "cruising!", "wind 15 kt\nfrom W"]);
    expect($(".alt-agl").hidden).toBe(true);
    hud.update(data({ aglFt: 303, aglSure: false }));
    expect(text(".alt-agl")).toBe("↓ about 300 ft\nabove ground");
    const warn = (aglFt: number) => { hud.update(data({ aglFt })); return ["low", "danger"].filter((c) => $(".alt-agl").classList.contains(c)); };
    expect([warn(800), warn(300), warn(97)]).toEqual([[], ["low"], ["danger"]]);
    expect(text(".alt-agl")).toBe("↓ 95 ft\nabove ground");
  });
  it("flap lever: shows which notches are too fast, moves notch by notch", () => {
    hud.update(data({ speedKt: 190 }));
    const hints = [...hud.root.querySelectorAll(".flap-detent em")].map((e) => e.textContent), blocked = [...hud.root.querySelectorAll(".flap-detent")].map((e) => e.classList.contains("blocked"));
    expect(hints.slice(1)).toEqual(["200 kt", "slow to 180", "slow to 160"]);
    expect(blocked).toEqual([false, false, true, true]);
    place($(".flap-track"), 0, 100, 40, 400);
    point($("#hud-flaps"), "pointerdown", 10, 100 + 250);
    expect(events).toEqual(["flaps", "flaps"]);
    hud.update(data({ flaps: 2 }));
    events = [];
    point($("#hud-flaps"), "pointermove", 10, 100 + 50);
    expect(events).toEqual(["flaps-up", "flaps-up"]);
  });
  it("power lever: follows the finger, and the knob says how much", () => {
    place($(".lever-track"), 0, 100, 40, 400);
    point($(".lever"), "pointerdown", 0, 200);
    expect(controls.state.throttle).toBeCloseTo(0.75);
    hud.update(data({ throttle: 0.1 }));
    expect(text(".lever-handle")).toBe("75%");
    point($(".lever"), "pointermove", 0, 20);
    expect(controls.state.throttle).toBe(1);
    point($(".lever"), "pointerup");
    point($(".lever"), "pointermove", 0, 500);
    expect(controls.state.throttle).toBe(1);
    hud.update(data({ throttle: 0.1 }));
    expect(text(".lever-handle")).toBe("10%");
    hud.setHeli(true);
    hud.update(data({ throttle: 0.5 }));
    expect(text(".lever-handle")).toBe("HOVER");
  });
  it("yoke: right turns right, down pulls up, full at the rim, centred when let go, and one finger at a time", () => {
    place($(".yoke"), 0, 0, 200, 200);
    const fly = () => { frames(0.02); return [controls.state.roll, controls.state.pitch]; };
    point($(".yoke"), "pointerdown", 100, 100);
    expect(fly()).toEqual([0, 0]);
    point($(".yoke"), "pointermove", 200, 100);
    expect(fly()[0]).toBe(1);
    point($(".yoke"), "pointermove", 100, 200);
    expect(fly()[1]).toBe(1);
    point($(".yoke"), "pointerdown", 0, 100, 2);
    point($(".yoke"), "pointerup", 0, 100, 2);
    expect(fly()[1]).toBe(1);
    point($(".yoke"), "pointercancel", 0, 0, 1);
    expect(fly()).toEqual([0, 0]);
  });
  it("brakes button: held on the ground, the air brake in the air, gone for a playne without one", () => {
    hud.update(data({ onGround: true }));
    point($("#hud-brake"), "pointerdown");
    expect([hud.brakeHeld, events]).toEqual([true, []]);
    point($("#hud-brake"), "pointerleave");
    expect(hud.brakeHeld).toBe(false);
    hud.update(data({ airbrake: true }));
    expect([text("#hud-brake span"), $("#hud-brake").classList.contains("on")]).toEqual(["Air brake", true]);
    point($("#hud-brake"), "pointerdown");
    expect([hud.brakeHeld, events]).toEqual([false, ["speedbrake"]]);
    hud.update(data({ airbrake: null }));
    expect($("#hud-brake").classList.contains("gone")).toBe(true);
  });
  it("the radio does nothing until it's time", () => {
    hud.setRadioEnabled(false);
    point($("#hud-radio"), "pointerdown");
    expect(events).toEqual([]);
    hud.setRadioEnabled(true);
    point($("#hud-radio"), "pointerdown");
    expect(events).toEqual(["radio"]);
  });
  it("one hint at a time, and none when it's over", () => {
    const pulsing = () => [...hud.root.querySelectorAll(".pulse, .pulse-down")].map((e) => e.id || e.className.split(" ")[0]);
    hud.setPrompt("gear");
    expect(pulsing()).toEqual(["hud-gear"]);
    hud.setPrompt("pull");
    expect([pulsing(), $(".hint-arrow").hidden]).toEqual([["yoke"], false]);
    hud.setPrompt("throttle-back");
    expect([pulsing(), $(".hint-arrow").hidden]).toEqual([["lever"], true]);
    hud.setPrompt(null);
    expect(pulsing()).toEqual([]);
  });
  it("side buttons slide while held", () => {
    const b = $(".slide-btn.right");
    point(b, "pointerdown");
    frames(0.02);
    expect(controls.state.slide).toBe(1);
    point(b, "lostpointercapture");
    frames(0.02);
    expect(controls.state.slide).toBe(0);
    hud.setRudder(true);
    expect(b.textContent).toContain("Rudder");
  });
  it("friends, sharing and getting out: shown only when they mean something", () => {
    const see = () => [".group-hud-btn", ".group-hud-btn.say", ".share-btn", ".getout-btn"].map((s) => !$(s).hidden);
    expect(see()).toEqual([false, false, false, false]);
    hud.setGroup(1);
    expect(see()).toEqual([true, false, false, false]);
    hud.setGroup(3);
    hud.setShare("Let Sam fly");
    hud.setGetOut("Stand up");
    expect(see()).toEqual([true, true, true, true]);
    expect([text(".group-hud-btn span"), text(".share-btn span"), text(".getout-btn span")]).toEqual(["Friends 2", "Let Sam fly", "Stand up"]);
    hud.setGroup(0);
    hud.setShare(null);
    hud.setGetOut(false);
    expect(see()).toEqual([false, false, false, false]);
  });
  it("captions and passing messages", () => {
    hud.setCaption({ text: "Cleared to land", who: "tower" } as never);
    expect([$(".caption").hidden, text(".caption-text"), $(".caption").classList.contains("tower")]).toEqual([false, "Cleared to land", true]);
    hud.setCaption(null);
    expect($(".caption").hidden).toBe(true);
    hud.toast("BUTTER!", "big");
    vi.advanceTimersByTime(100);
    expect([text(".toast"), $(".toast").classList.contains("on")]).toEqual(["BUTTER!", true]);
    vi.advanceTimersByTime(3000);
    expect($(".toast").classList.contains("on")).toBe(false);
  });
  it("the tour: next, back, skipping what isn't on this screen, and done", async () => {
    let done = false;
    const said: string[] = [], step = (target: string | null, t: string, over = {}) => ({ target, line: { text: t } as never, ...over });
    void hud.runTour([step(null, "one"), step(".nothing-here", "no"), step(".group-hud-btn", "hidden"), step(null, "keys", { desktopOnly: true }), step(".lever", "two"), step(".yoke", "three")], (l) => said.push(l.text)).then(() => (done = true));
    const press = (t: string) => document.querySelector<HTMLElement>(`.tour [data-t="${t}"]`)!.click();
    press("next");
    press("next");
    press("back");
    press("next");
    expect(said).toEqual(["one", "two", "three", "two", "three"]);
    press("next");
    await Promise.resolve();
    await Promise.resolve();
    expect([done, document.querySelector(".tour"), hud.root.classList.contains("touring")]).toEqual([true, null, false]);
  });
});

describe("maps", () => {
  let hud: HudType;
  let picks: (string | null)[], closed: number;
  const clt = airportByCode("CLT"), here = { lat: 35.4, lon: -81.2 };
  const state = (over: Partial<MapState> = {}): MapState => ({ pos: here, heading: 90, target: null, ...over });
  const $ = <T extends HTMLElement>(sel: string) => document.querySelector<T>(sel)!;
  const mark = (code: string) => [...document.querySelectorAll<HTMLElement>(".bigmap-airport")].find((e) => e.querySelector(".ap-code")!.textContent === code);
  const spot = (e: HTMLElement) => e.style.transform.match(/-?[\d.]+(?=px)/g)!.map(Number);
  const open = (over: Partial<MapState> = {}) => hud.openBigMap(state(over), (a) => picks.push(a?.code ?? null), () => closed++);
  const settle = () => vi.advanceTimersByTime(60);
  beforeEach(() => {
    picks = [];
    closed = 0;
    hud = new Hud(document.body, controls);
    hud.show("FREE", "-");
    hud.setSandbox(true);
  });
  it("opens round the playne, the big airports showing", () => {
    open();
    expect(hud.bigMapOpen).toBe(true);
    const [x, y] = spot(mark("CLT")!);
    expect(x).toBeGreaterThan(500);
    expect(Math.hypot(x - 500, y - 350)).toBeLessThan(150);
    expect($(".bigmap-go").hidden).toBe(true);
    hud.closeBigMap();
    expect([hud.bigMapOpen, closed]).toEqual([false, 1]);
  });
  it("tap an airport: the way there drawn first, then flown to", () => {
    open();
    mark("CLT")!.click();
    expect($(".bigmap-info-text").textContent).toContain(`${clt.spoken} (CLT): ${Math.round(distance(here, clt) / 1852)} nm`);
    expect($(".bigmap-route").innerHTML).toContain("path");
    expect(picks).toEqual([]);
    $(".bigmap-go").click();
    expect([picks, closed, hud.bigMapOpen]).toEqual([["CLT"], 1, false]);
  });
  it("clears the route", () => {
    open({ target: clt });
    expect($(".bigmap-clear").hidden).toBe(false);
    $(".bigmap-clear").click();
    expect([picks, $(".bigmap-route").innerHTML, $(".bigmap-go").hidden]).toEqual([[null], "", true]);
  });
  it("drags with a finger, zooms with two, and finds the playne again", () => {
    open();
    const stage = $(".bigmap-stage"), [x0, y0] = spot(mark("CLT")!);
    point(stage, "pointerdown", 400, 300);
    point(stage, "pointermove", 460, 280);
    point(stage, "pointerup", 460, 280);
    settle();
    expect(spot(mark("CLT")!)[0]).toBeCloseTo(x0 + 60, 0);
    expect(spot(mark("CLT")!)[1]).toBeCloseTo(y0 - 20, 0);
    $(".bigmap-me").click();
    settle();
    expect(spot(mark("CLT")!)[0]).toBeCloseTo(x0, 0);
    point(stage, "pointerdown", 400, 300, 1);
    point(stage, "pointerdown", 500, 300, 2);
    point(stage, "pointermove", 600, 300, 2);
    settle();
    expect((spot(mark("CLT")!)[0] - 500) / (x0 - 500)).toBeCloseTo(2, 1);
    const few = document.querySelectorAll(".bigmap-airport").length;
    for (let i = 0; i < 6; i++) $(".bigmap-zout").click();
    settle();
    expect(document.querySelectorAll(".bigmap-airport").length).not.toBe(few);
  });
  it("the smaller airports come with zooming in; the one picked stays", () => {
    const small = AIRPORTS.filter((a) => a.size === "medium").sort((a, b) => distance(here, a) - distance(here, b))[0];
    open({ pos: small });
    for (let i = 0; i < 2; i++) $(".bigmap-zout").click();
    settle();
    expect(mark(small.code)).toBeUndefined();
    for (let i = 0; i < 4; i++) $(".bigmap-zin").click();
    settle();
    mark(small.code)!.click();
    for (let i = 0; i < 4; i++) $(".bigmap-zout").click();
    settle();
    expect(mark(small.code)!.classList.contains("picked")).toBe(true);
  });
  it("with a controller: the cross picks, X goes, Y clears, B closes", () => {
    gp.on = true;
    vi.advanceTimersByTime(300);
    controls.mapPad = null;
    hud.useMapPad(null);
    open({ pos: clt });
    vi.advanceTimersByTime(300);
    expect(controls.padMode).toBe("map");
    expect($(".bigmap-cross").hidden).toBe(false);
    tap(PB.A);
    expect(mark("CLT")!.classList.contains("picked")).toBe(true);
    const [x] = spot(mark("CLT")!);
    stick(1, 0);
    vi.advanceTimersByTime(200);
    stick(0, 0);
    expect(spot(mark("CLT")!)[0]).toBeLessThan(x - 50);
    tap(PB.X);
    expect([picks, hud.bigMapOpen]).toEqual([["CLT"], false]);
    open({ target: clt });
    vi.advanceTimersByTime(300);
    tap(PB.Y);
    tap(PB.B);
    expect([picks, hud.bigMapOpen]).toEqual([["CLT", null], false]);
    expect(events).toEqual([]);
  });
  it("the small map: a line to where you're going, friends by name, and a tap opens the big one", () => {
    const line = (s: MapState) => { drawn.length = 0; vi.advanceTimersByTime(200); hud.updateMaps(s); return drawn; };
    const strokes = (d: typeof drawn) => d.filter((x) => x.op === "lineTo").length;
    const none = strokes(line(state())), going = strokes(line(state({ target: clt, route: [here, { lat: 35.3, lon: -81.1 }, clt] })));
    expect(going).toBe(none + 3);
    const names = line(state({ friends: [{ name: "Sam", lat: 35.41, lon: -81.21, heading: 0 }, { name: "Far", lat: 45, lon: -100, heading: 0 }] })).filter((x) => x.op === "fillText").map((x) => x.args[0]);
    expect(names).toContain("Sam");
    expect(names).not.toContain("Far");
    let opened = 0;
    hud.onOpenMap = () => opened++;
    point($(".minimap"), "pointerdown");
    expect(opened).toBe(1);
  });
});
