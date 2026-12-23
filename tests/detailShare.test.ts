import { Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { detailDistance, detailWeight, glide, lookAheadM, RoomFit, offMiddle, SHARE_EVEN, SHARE_FOCUS, ViewSpeed } from "../src/engine/three/detailShare.ts";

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

  it("keeps a steady idea of the speed through uneven frames, and none after a jump", () => {
    const v = new ViewSpeed(), p = new Vector3(4e6, -4e6, 4e6);
    let now = 10, seed = 5, lowest = Infinity, highest = 0;
    for (let i = 0; i < 3000; i++) {
      seed = (seed * 16807) % 2147483647;
      const clock = [0.0167, 0.0167, 0.0167, 0.004, 0.033][seed % 5]; // (the game's step: always a 60th)
      now += clock;
      p.x += 248 * 0.0167;
      const s = v.update(p, now).length();
      if (i > 600) ((lowest = Math.min(lowest, s)), (highest = Math.max(highest, s)));
    }
    expect(highest / lowest).toBeLessThan(1.25);
    expect(lowest).toBeGreaterThan(200);
    p.x += 5000;
    expect(v.update(p, now + 0.016).length()).toBe(0);
    p.x += 4;
    expect(v.update(p, now + 5).length()).toBe(0);
  });

  it("in a fast jet, spends no more on the ground right below than on what's ahead", () => {
    // A jet: everything within 400 m counts the same; loading ahead never makes a piece count much nearer.
    expect(detailDistance(150, 0, 240)).toBe(400);
    expect(detailDistance(0, 0, 240)).toBe(400);
    expect(detailDistance(2000, 1300, 240)).toBe(1400);
    expect(detailDistance(2000, 1900, 240)).toBe(1900);
    expect(detailDistance(2000, 2600, 240)).toBe(2000);
    // Slow (taking off, landing, taxiing): as near as it is.
    expect(detailDistance(5, 0, 50)).toBe(3.5);
    // A piece inside a bigger one is never nearer than it, so detail still grows step by step.
    for (let v = 0; v < 300; v += 20) for (let d = 0; d < 4000; d += 100) expect(detailDistance(d + 50, Math.abs(d - 600) + 50, v)).toBeGreaterThanOrEqual(detailDistance(d, Math.abs(d - 600), v));
  });

  it("looks ahead by speed, up to 750 m", () => {
    expect(lookAheadM(60)).toBe(180);
    expect(lookAheadM(400)).toBe(750);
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
  it("comes back in a fast jet too, where pieces never stop arriving", () => {
    const fit = new RoomFit();
    fit.k = 3.6;
    for (let t = 0; t < 30_000; t += 500) fit.update(t, 0, 0.3, (100 / 294) * (3.6 / fit.k) ** 1.3, 3);
    expect(fit.k).toBeLessThan(2.2);
    // (Lists still coming: it isn't known yet what will be asked for.)
    const wait = new RoomFit();
    wait.k = 2;
    for (let t = 0; t < 10_000; t += 500) wait.update(t, 0, 0.1, 0.1, 9);
    expect(wait.k).toBe(2);
  });
  it("keeps the pieces on screen to what the device can draw", () => {
    const fit = new RoomFit();
    const pieces = () => 420 / fit.k ** 1.3 / 200;
    for (let t = 0; t < 60_000; t += 500) fit.update(t, 0, 0.2, pieces(), 0);
    expect(pieces()).toBeLessThanOrEqual(1);
    expect(pieces()).toBeGreaterThan(0.75);
  });
  it("right at the limit, doesn't go back and forth (1,500 ft over New York)", () => {
    const fit = new RoomFit();
    let seed = 9, changes = 0, flips = 0, dir = 0;
    for (let t = 0; t < 120_000; t += 500) {
      seed = (seed * 16807) % 2147483647;
      // What is asked for drifts with the ground below (0.85 to 1.15 of the limit) and jumps about by 12%.
      const ask = (1 + 0.15 * Math.sin(t / 9000)) * (0.88 + 0.24 * (seed / 2147483647));
      const was = fit.k;
      if (fit.update(t, 0, 0.3, ask / fit.k ** 1.3, 2)) {
        changes++;
        const d = Math.sign(fit.k - was);
        if (dir && d !== dir) flips++;
        dir = d;
      }
    }
    expect(changes).toBeLessThan(6);
    expect(flips).toBeLessThan(3);
  });
  it("glides to a new detail over seconds, the same at any frame rate", () => {
    const after = (fps: number) => { let v = 16; for (let i = 0; i < 2 * fps; i++) v = glide(v, 24, 1 / fps); return v; };
    expect(after(60)).toBeCloseTo(after(20), 6);
    expect(after(60)).toBeGreaterThan(18);
    expect(after(60)).toBeLessThan(20);
    let v = 24;
    for (let i = 0; i < 60 * 12; i++) v = glide(v, 16, 1 / 60);
    expect(v).toBe(16);
  });
});
