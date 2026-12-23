import { describe, expect, it } from "vitest";
import { PART_TESTS, usualFrame, withSavings } from "../src/game/speedParts.ts";
import { defaultTuning, TUNE_BEFORE, TUNE_TEST2, TUNE_TEST3 } from "../src/engine/three/tuning.ts";

const row = (name: string, ms: number, reference = false) => ({ name, ms, reference, cpuMs: 0, mpx: 1 });

describe("speed test by parts", () => {
  it("measures against the everything-on runs around each row", () => {
    // The iPad warms up: 20 ms at the start, 24 at the end; every part really saves 5.
    const out = withSavings([row("ref", 20, true), row("a", 16), row("b", 17), row("c", 18), row("ref", 24, true), row("ref", 24, true)]);
    expect(out.map((r) => Math.round(r.saved * 10) / 10)).toEqual([0, 5, 5, 5, 0, 0]);
  });
  it("copes with rows after the last reference and with empty runs", () => {
    const out = withSavings([row("ref", 20, true), row("a", 15), row("b", 0)]);
    expect(out[1].saved).toBe(5);
    expect(out[2].saved).toBe(0);
  });
  it("leaves the odd slow frame out of the average", () => {
    expect(usualFrame([...Array(95).fill(20), 300, 300, 300, 300, 300])).toBe(20);
    expect(usualFrame([])).toBe(0);
  });
  it("starts and ends with everything on, and takes about three minutes", () => {
    expect(PART_TESTS[0].reference).toBe(true);
    expect(PART_TESTS[PART_TESTS.length - 1].reference).toBe(true);
    expect(PART_TESTS.length * 9.5).toBeLessThan(200);
  });
});

describe("how frames are drawn", () => {
  it("is the same in Test2 and Test3, but for a little more map in Test3", () => {
    expect(defaultTuning("", false)).toEqual(TUNE_TEST2);
    expect(defaultTuning("", true)).toEqual(TUNE_TEST3);
    expect({ ...TUNE_TEST3, pieces: TUNE_TEST2.pieces }).toEqual(TUNE_TEST2);
    expect(TUNE_TEST3.pieces).toBeGreaterThan(TUNE_TEST2.pieces);
    expect(TUNE_BEFORE.focusMap || TUNE_BEFORE.packed || TUNE_BEFORE.steady).toBe(false);
  });
  it("reads ?tune=", () => {
    expect(defaultTuning("?tune=slant:8,merged:0,edges:fxaa,sharpen:1", true)).toEqual({ ...TUNE_TEST3, slant: 8, merged: false, edges: "fxaa", sharpen: true });
    expect(defaultTuning("?tune=pieces:1.6", true).pieces).toBe(1.6);
  });
});
