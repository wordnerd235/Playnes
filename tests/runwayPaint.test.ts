// Runway markings on the photo map (Test3): the standard layout.
import { describe, expect, it } from "vitest";
import { endPaint, numberShapes } from "../src/game/runwayPaint.ts";

const along = (sh: [number, number][]) => [Math.min(...sh.map((p) => p[0])), Math.max(...sh.map((p) => p[0]))];

describe("runway paint", () => {
  it("150 ft wide: 12 threshold stripes, the same either side, inside the runway", () => {
    const all = endPaint("33", 150, 2600, true);
    const stripes = all.filter((s) => Math.abs(along(s)[0] - 6.1) < 0.1);
    expect(stripes.length).toBe(12);
    for (const s of all) for (const [d, x] of s) {
      expect(Math.abs(x)).toBeLessThanOrEqual(22.9);
      expect(d).toBeGreaterThanOrEqual(0);
      expect(d).toBeLessThanOrEqual(1300.01);
    }
    expect(all.reduce((n, s) => n + s.reduce((m, p) => m + p[1], 0), 0) / all.length).toBeLessThan(1);
  });
  it("numbers: no leading nought, a letter nearer the end, read on approach", () => {
    expect(numberShapes("09", 64).shapes.length).toBe(numberShapes("9", 64).shapes.length);
    const l = numberShapes("9L", 64);
    expect(l.end).toBeCloseTo(64 + 18.29 * 2 + 6.1, 1);
    // An L: its upright on the left, its foot nearest the end.
    const [upright, foot] = l.shapes;
    expect(Math.max(...upright.map((p) => p[1]))).toBeLessThan(0);
    expect(along(foot)[1]).toBeLessThan(67);
    expect(numberShapes("grass", 64)).toEqual({ shapes: [], end: 64 });
  });
  it("a small runway: no bars, aiming points or edge lines", () => {
    const all = endPaint("02", 75, 900, false);
    expect(all.filter((s) => along(s)[0] < 7).length).toBe(6);
    expect(all.some((s) => Math.abs(along(s)[0] - 310.9) < 1 && s[0][1] > 5)).toBe(false);
  });
});
