import { describe, expect, it } from "vitest";
import { agreedOffset } from "../src/game/groundOffset.ts";

describe("runway offset at the start of a Free Flight", () => {
  it("ignores one reading that hit something parked on the runway", () => {
    // Under the wheels: a parked airplane 25 m up; the rest of the runway reads ~0.4 m.
    const r = agreedOffset([25, 0.4, 0.3, 0.5, 0.2, 0.6, 0.4, 0.3, 0.5]);
    expect(r.agreed).toBe(true);
    expect(Math.abs(r.off - 0.4)).toBeLessThan(0.2);
  });
  it("follows a runway drawn well off its measured line when the readings agree", () => {
    const r = agreedOffset([-18.2, -18.0, -17.9, -18.4, 6, -18.1]);
    expect(r.agreed).toBe(true);
    expect(Math.abs(r.off + 18.1)).toBeLessThan(0.3);
  });
  it("keeps the measured line when the readings don't agree", () => {
    const r = agreedOffset([30, 12, 2]);
    expect(r).toEqual({ off: 0, recent: [0, 0], agreed: false });
    expect(agreedOffset([]).off).toBe(0);
  });
  it("primes the smoothing so a later odd reading is outvoted", () => {
    const { recent } = agreedOffset([1, 1.1, 0.9, 1.2, 0.8, 1.05]);
    const next = [...recent, 25].slice(-5).sort((a, b) => a - b);
    expect(next[next.length >> 1]).toBeLessThan(1.5);
  });
});
