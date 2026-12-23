import { describe, expect, it } from "vitest";
import { atMost, mayRest, widen } from "../src/engine/three/mapPace.ts";

describe("the map's work spread over the frames", () => {
  it("takes the view a little wider on each side", () => {
    const f = 1 / Math.tan(0.5);
    expect(Math.atan(1 / widen(f, 0.02))).toBeCloseTo(0.52, 6);
    expect(widen(f, 0)).toBeCloseTo(f, 9);
  });
  it("rests every second frame, and never in a fast turn or after a jump", () => {
    expect(mayRest(false, 0.005, 2, 0.014)).toBe(true);
    expect(mayRest(true, 0.005, 2, 0.014)).toBe(false);
    expect(mayRest(false, 0.05, 2, 0.1)).toBe(false);
    // (a turn that just began goes past the margin)
    expect(mayRest(false, 0.01, 2, 0.004)).toBe(false);
    expect(mayRest(false, 0, 500, 0.004)).toBe(false);
  });
  it("tidies at once, then no more often than asked, and never forgets the last request", async () => {
    let n = 0;
    const f = atMost(() => n++, () => 30);
    f();
    f();
    f();
    expect(n).toBe(1);
    await new Promise((r) => setTimeout(r, 60));
    expect(n).toBe(2);
  });
});
