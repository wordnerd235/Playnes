import { describe, expect, it } from "vitest";
import { pageZoom, ResolutionGovernor, resolutionFloorFor } from "../src/engine/three/resolution.ts";

/** Fly for `seconds` with frames that take ms(scale). Returns the time and the scale's changes. */
function fly(g: ResolutionGovernor, t0: number, seconds: number, ms: (scale: number) => number): { t: number; changes: number[] } {
  let t = t0;
  const changes: number[] = [];
  while (t - t0 < seconds * 1000) {
    const d = ms(g.scale);
    t += d;
    if (g.frame(t, d)) changes.push(g.scale);
  }
  return { t, changes };
}
/** A graphics chip that needs `full` ms at full resolution, mostly for pixels, at most 60 a second. */
const chip = (full: number) => (k: number) => Math.max(16.7, 3 + (full - 3) * k * k);

describe("page zoom", () => {
  it("is 1 on a normal page, whichever way the screen is reported", () => {
    expect(pageZoom(874, 377, 402, 874)).toBe(1); // iPhone lying down
    expect(pageZoom(1180, 820, 820, 1180)).toBe(1); // iPad
    expect(pageZoom(900, 700, 1920, 1080)).toBe(1); // a small window
  });
  it("sees Safari's page zoom at 50%", () => {
    expect(pageZoom(1748, 754, 402, 874)).toBeCloseTo(0.5);
  });
});

describe("resolution governor", () => {
  const at = (level: number) => {
    const g = new ResolutionGovernor();
    g.setFloor(resolutionFloorFor(level));
    return g;
  };
  it("lowers Sharper to at most Normal's sharpness, then stays put", () => {
    const g = at(4);
    const { changes } = fly(g, 0, 120, chip(27)); // 37 a second, as over New York
    expect(changes).toEqual([0.9, 0.8]);
  });
  it("leaves smooth flights and the softer settings alone", () => {
    expect(fly(at(4), 0, 60, () => 20).changes).toEqual([]);
    expect(fly(at(3), 0, 60, () => 40).changes).toEqual([]);
  });
  it("brings the sharpness back when there's room", () => {
    const g = at(4);
    const { t } = fly(g, 0, 40, chip(27));
    fly(g, t, 40, chip(17));
    expect(g.scale).toBe(1);
  });
  it("gives the sharpness back when fewer pixels don't help (Low Power Mode)", () => {
    const { changes } = fly(at(4), 0, 60, () => 33.3);
    expect(changes).toEqual([0.9, 0.8, 1]);
  });
  it("waits longer each time going back up fails", () => {
    const g = at(4);
    // Smooth enough at 0.9 to try full resolution, which is then too slow.
    const { changes } = fly(g, 0, 300, (k) => (k === 1 ? 25 : 17));
    expect(changes.length).toBeLessThan(14);
  });
  it("ignores loading", () => {
    const g = at(4);
    g.hold(0, 10_000);
    expect(fly(g, 0, 9, () => 60).changes).toEqual([]);
  });
});
