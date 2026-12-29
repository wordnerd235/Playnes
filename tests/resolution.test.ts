import { describe, expect, it } from "vitest";
import { computerFloor, pageZoom, ResolutionGovernor, resolutionFloorFor } from "../src/engine/three/resolution.ts";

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
  describe("on a computer", () => {
    const pc = (level: number, full: number) => {
      const g = new ResolutionGovernor(true);
      g.setFloor(computerFloor(level, full));
      return g;
    };
    /** A 60 Hz screen: a frame that takes longer waits for the next turn, so the usual time is a mix. */
    const laptop = (full: number) => (k: number) => Math.max(16.7, 2 + (full - 2) * k * k);
    it("gets the owner's laptop (Sharper, 1.5 points, 49 a second) to 60 in one step", () => {
      const g = pc(4, 1.5), { changes } = fly(g, 0, 28, laptop(20.4));
      expect(changes).toEqual([0.8]);
      expect(laptop(20.4)(g.scale)).toBeLessThan(17);
    });
    it("does so at Normal too, and stops at the screen's own points", () => {
      const g = pc(3, 1.5);
      fly(g, 0, 40, laptop(35));
      expect(g.scale).toBe(0.7);
      expect(fly(pc(3, 1), 0, 60, laptop(30)).changes).toEqual([]);
    });
    it("tries more sharpness only now and then when there is no room for it", () => {
      expect(fly(pc(4, 1.5), 0, 1200, laptop(20.4)).changes.length).toBeLessThan(14);
    });
    it("goes back up when a heavy city is behind", () => {
      const g = pc(4, 1.5), { t } = fly(g, 0, 30, laptop(24));
      expect(g.scale).toBeLessThan(0.85);
      fly(g, t, 200, laptop(15));
      expect(g.scale).toBe(1);
    });
    describe("that tells its graphics chip's own time (owner's laptop, 29 Dec 2026)", () => {
      /** `full`: the chip's time at full resolution, a fifth of it for the shapes, whatever the pixels. */
      const flyChip = (g: ResolutionGovernor, s: number, full: number, frame: (chip: number) => number, from = 0) => {
        const changes: number[] = [];
        let t = from;
        while (t < from + s * 1000) {
          const chip = full * (0.2 + 0.8 * g.scale ** 2), dt = frame(chip);
          t += dt;
          if (g.frame(t, dt, chip)) changes.push(g.scale);
        }
        return { changes, t };
      };
      const at60 = (chip: number) => Math.max(16.7, chip * 1.2);
      it("built-in chip: room to spare, not just in time", () => {
        // 15 ms at 1.2 points is 21 at 1.5; it stood at 56 a second, with stutters.
        const g = pc(5, 1.5), { changes } = flyChip(g, 40, 21, at60);
        expect(changes.length).toBeLessThanOrEqual(2);
        expect(21 * (0.2 + 0.8 * g.scale ** 2)).toBeLessThan(13);
      });
      it("fast chip: stays sharp, also when frames are late for another reason", () => {
        expect(flyChip(pc(5, 1.5), 120, 9, () => 16.7).changes).toEqual([]);
        expect(flyChip(pc(5, 1.5), 120, 9, () => 25).changes).toEqual([]);
      });
      it("comes back when there is room, and doesn't swing", () => {
        const g = pc(5, 1.5), { t } = flyChip(g, 40, 21, at60);
        flyChip(g, 200, 9, at60, t);
        expect(g.scale).toBe(1);
        expect(flyChip(pc(5, 1.5), 1200, 16, at60).changes.length).toBeLessThan(6);
      });
    });
    it("gives the sharpness back when pixels aren't what it waits for", () => {
      const g = pc(4, 1.5);
      fly(g, 0, 40, () => 25);
      expect(g.scale).toBe(1);
    });
  });
  it("ignores loading", () => {
    const g = at(4);
    g.hold(0, 10_000);
    expect(fly(g, 0, 9, () => 60).changes).toEqual([]);
  });
});
