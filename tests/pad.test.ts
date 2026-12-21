import { describe, expect, it } from "vitest";
import { deadzone, HeldStick, Pad, PB } from "../src/input/pad.ts";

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
});
