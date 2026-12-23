import { describe, expect, it } from "vitest";
import { deadzone, HeldStick, lookScale, Pad, PB, shapeYoke, squareStick } from "../src/input/pad.ts";

describe("game controller (pad.ts)", () => {
  it("the yoke stays where the stick was let go, and comes back when brought back slowly", () => {
    const y = new HeldStick();
    let t = 0;
    // Pushed to the right and held, then let go: it springs to the middle in ~2 frames.
    for (const x of [0.2, 0.5, 0.8, 0.8, 0.8]) y.update(x, 0, (t += 16));
    y.update(0.35, 0, (t += 16));
    expect(y.update(0, 0, (t += 16)).x).toBeCloseTo(0.8);
    // Stays there.
    expect(y.update(0, 0, (t += 500)).x).toBeCloseTo(0.8);
    // Moved again, then brought back by hand over half a second: about the middle.
    for (let i = 0; i <= 30; i++) y.update(0.6 * (1 - i / 30) + 0.01, 0, (t += 16));
    expect(Math.abs(y.update(0, 0, (t += 16)).x)).toBeLessThan(0.05);
    // Clicking the stick: straight.
    for (const v of [0.4, 0.9]) y.update(0, v, (t += 16));
    y.update(0, 0, (t += 16));
    expect(y.y).toBeCloseTo(0.9);
    y.centre();
    expect(y.x).toBe(0);
    expect(y.y).toBe(0);
  });

  it("dead zone: a resting stick reads zero; full travel still reaches 1", () => {
    expect(deadzone(0.1, -0.05)).toEqual({ x: 0, y: 0 });
    expect(Math.hypot(deadzone(1, 0).x, deadzone(1, 0).y)).toBeCloseTo(1);
  });

  it("a press is seen once, with how long it was held when let go", () => {
    const buttons = Array.from({ length: 17 }, () => ({ pressed: false, value: 0, touched: false }));
    const gp = { connected: true, buttons, axes: [0, 0, 0, 0] } as unknown as Gamepad;
    const p = new Pad(() => [gp]);
    const seen: string[] = [];
    p.onButton((i, down, held) => seen.push(`${i}${down ? "+" : "-"}${down ? "" : Math.round(held)}`));
    p.poll(0);
    buttons[PB.A].pressed = true;
    p.poll(16);
    p.poll(32);
    buttons[PB.A].pressed = false;
    p.poll(316);
    // Triggers count past half way.
    buttons[PB.RT].value = 0.3;
    p.poll(332);
    buttons[PB.RT].value = 0.9;
    p.poll(348);
    expect(seen).toEqual(["0+", "0-300", "7+"]);
    expect(p.connected).toBe(true);
  });

  it("iPad took the focus (a bumper press it kept): nothing stays held, and the press that brings it back doesn't count", () => {
    const buttons = Array.from({ length: 17 }, () => ({ pressed: false, value: 0, touched: false }));
    const gp = { connected: true, buttons, axes: [0, 0, 0, 0] } as unknown as Gamepad;
    let focus = true;
    const p = new Pad(() => [gp], () => focus);
    const seen: string[] = [];
    p.onButton((i, down) => seen.push(`${i}${down ? "+" : "-"}`));
    p.poll(0);
    // RB pressed; the iPad takes the focus and the page sees RB frozen "held".
    buttons[PB.RB].pressed = true;
    p.poll(16);
    focus = false;
    p.poll(32);
    p.poll(2000);
    expect(p.pressed[PB.RB]).toBe(false);
    expect(p.heldMs(PB.RB, 2000)).toBe(0);
    // Pressed again: the focus comes back with RB down. That press is ignored until let go.
    focus = true;
    p.poll(2016);
    p.poll(2032);
    expect(p.pressed[PB.RB]).toBe(false);
    buttons[PB.RB].pressed = false;
    p.poll(2048);
    // A normal press after that works.
    buttons[PB.RB].pressed = true;
    p.poll(2064);
    expect(seen).toEqual(["5+", "5-", "5+"]);
  });

  it("stick sensitivity: 10 is straight through; 5 (normal) is gentle near the middle, still strong at full push", () => {
    expect(shapeYoke({ x: 0.5, y: 0 }, 10).x).toBeCloseTo(0.5 / 0.95);
    const half = shapeYoke({ x: 0.5, y: 0 }, 5).x;
    expect(half).toBeLessThan(0.4);
    expect(half).toBeGreaterThan(0.25);
    // A full push is full control at every setting (the tightest turn).
    for (const l of [1, 5, 10]) expect(shapeYoke({ x: 0.96, y: 0 }, l).x).toBeCloseTo(1);
    expect(shapeYoke({ x: 0.3, y: 0 }, 1).x).toBeLessThan(shapeYoke({ x: 0.3, y: 0 }, 5).x);
    expect(shapeYoke({ x: 0, y: 0 }, 5)).toEqual({ x: 0, y: 0 });
    expect(lookScale(1)).toBeCloseTo(0.4);
    expect(lookScale(10)).toBeCloseTo(1.6);
  });

  it("pushed over and pulled back at once still gives full bank (a stick's circle, stretched to a square)", () => {
    const at = (deg: number, m = 1) => squareStick({ x: m * Math.cos((deg * Math.PI) / 180), y: m * Math.sin((deg * Math.PI) / 180) });
    expect(at(0)).toEqual({ x: 1, y: 0 });
    for (const d of [15, 30, 45]) expect(at(d).x).toBeCloseTo(1, 6);
    expect(at(45).y).toBeCloseTo(1, 6);
    expect(at(90).y).toBeCloseTo(1, 6);
    expect(Math.abs(at(90).x)).toBeLessThan(1e-9);
    expect(at(225).x).toBeCloseTo(-1, 6);
    // Half a push stays gentle, and the middle stays the middle.
    expect(at(0, 0.5).x).toBeCloseTo(0.5, 6);
    expect(at(45, 0.5).x).toBeCloseTo(0.5, 6);
    expect(squareStick({ x: 0, y: 0 })).toEqual({ x: 0, y: 0 });
  });
});
