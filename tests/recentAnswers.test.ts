import { describe, expect, it } from "vitest";
import { RecentAnswers } from "../src/engine/three/recentAnswers.ts";

describe("ground heights shared for a moment", () => {
  it("the wheels never get the shadow's answer from a few metres away", () => {
    const m = new RecentAnswers<number>();
    m.add(36.475, -82.407, 430.79, 1000);
    const beside = 36.475 + 4 / 111320;
    expect(m.find(beside, -82.407, 1050, true)).toBeUndefined();
    expect(m.find(beside, -82.407, 1050, false)?.f).toBe(430.79);
    expect(m.find(36.475, -82.407, 1050, true)?.f).toBe(430.79);
    expect(m.find(36.475, -82.407, 1200, true)).toBeUndefined();
  });
  it("keeps the last few only", () => {
    const m = new RecentAnswers<number>(2);
    for (let i = 0; i < 3; i++) m.add(i, 0, i, 0);
    expect(m.find(0, 0, 1, true)).toBeUndefined();
    expect(m.find(2, 0, 1, true)?.f).toBe(2);
  });
});
