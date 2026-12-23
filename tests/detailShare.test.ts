import { describe, expect, it } from "vitest";
import { detailWeight, lookAheadM, RoomFit, offMiddle, SHARE_EVEN, SHARE_FOCUS } from "../src/engine/three/detailShare.ts";

describe("where the map's detail goes", () => {
  it("changes nothing when shared evenly", () => {
    for (const off of [0, 20, 60]) for (const d of [10, 3000, 30000]) expect(detailWeight(SHARE_EVEN, off, d)).toBe(1);
  });
  it("favours the middle and close by, and only ever falls off", () => {
    expect(detailWeight(SHARE_FOCUS, 0, 500)).toBeCloseTo(1.5);
    expect(detailWeight(SHARE_FOCUS, 60, 500)).toBeLessThan(1);
    let last = Infinity;
    for (let d = 0; d < 20000; d += 250) {
      const w = detailWeight(SHARE_FOCUS, 15, d);
      expect(w).toBeLessThanOrEqual(last);
      last = w;
    }
  });
  it("keeps the ground under the wheels in full, wherever the view points", () => {
    expect(detailWeight(SHARE_FOCUS, 90, 100)).toBe(1);
  });
  it("never puts a big piece further from the middle than a smaller one inside it", () => {
    // A ball of 100 at 1000 away, 45 degrees off; and one of 40 inside it.
    const big = offMiddle(707, 1000, 100), small = offMiddle(707 - 40, Math.hypot(667, 707), 40);
    expect(big).toBeLessThanOrEqual(small);
    expect(offMiddle(0, 50, 100)).toBe(0);
  });
  it("at jet speed spends less on the sides, the same on what's ahead", () => {
    for (const d of [100, 800, 4000]) expect(detailWeight(SHARE_FOCUS, 0, d, 240)).toBe(detailWeight(SHARE_FOCUS, 0, d, 0));
    expect(detailWeight(SHARE_FOCUS, 30, 800, 240)).toBeCloseTo(0.3);
    expect(detailWeight(SHARE_FOCUS, 30, 800, 60)).toBe(detailWeight(SHARE_FOCUS, 30, 800));
    let last = Infinity;
    for (let v = 0; v < 300; v += 10) {
      const w = detailWeight(SHARE_FOCUS, 25, 800, v);
      expect(w).toBeLessThanOrEqual(last);
      last = w;
    }
    // Something close still counts in full (the wheels stand on it).
    expect(detailWeight(SHARE_FOCUS, 60, 100, 240)).toBe(1);
  });

  it("looks ahead by speed, up to a kilometre", () => {
    expect(lookAheadM(60)).toBe(240);
    expect(lookAheadM(400)).toBe(1000);
    expect(lookAheadM(-5)).toBe(0);
  });
});

describe("no more map than there is room for", () => {
  it("eases while pieces are refused, stops when they fit, and doesn't swing back and forth", () => {
    const fit = new RoomFit();
    // Pieces needed fall with the square of the blur allowed; 2 times too many at first.
    const need = () => 2 / fit.k ** 2;
    let changes = 0, lateChanges = 0;
    for (let t = 0; t < 120_000; t += 500) if (fit.update(t, need() > 1 ? Math.round((need() - 1) * 400) : 0, Math.min(1, need()), 0, 0)) (changes++, t > 20_000 && lateChanges++);
    expect(need()).toBeLessThanOrEqual(1);
    expect(need()).toBeGreaterThan(0.65);
    expect(changes).toBeLessThan(12);
    expect(lateChanges).toBe(0);
  });
  it("comes back once there is room", () => {
    const fit = new RoomFit();
    for (let t = 0; t < 10_000; t += 500) fit.update(t, 500, 1, 0, 0);
    expect(fit.k).toBeGreaterThan(2);
    for (let t = 10_000; t < 120_000; t += 500) fit.update(t, 0, 0.3, 0.4, 0);
    expect(fit.k).toBe(1);
  });
  it("keeps the pieces on screen to what the device can draw", () => {
    const fit = new RoomFit();
    const pieces = () => 420 / fit.k ** 1.3 / 200;
    for (let t = 0; t < 60_000; t += 500) fit.update(t, 0, 0.2, pieces(), 0);
    expect(pieces()).toBeLessThanOrEqual(1);
    expect(pieces()).toBeGreaterThan(0.75);
  });
});
