import { expect, it } from "vitest";
import { mapShare } from "../src/engine/three/glCare.ts";

const H = 3600_000, now = 1000 * 24 * H;
it("holds less map for some days after a graphics reset, and all of it where there was none", () => {
  expect(mapShare([], now)).toBe(1);
  expect(mapShare([{ t: now - H, d: "" }], now)).toBe(0.8);
  expect(mapShare([{ t: now - H, d: "" }, { t: now - H + 5000, d: "" }], now)).toBe(0.8); // (twice in one go)
  expect(mapShare([{ t: now - 30 * H, d: "" }, { t: now - H, d: "" }], now)).toBe(0.66);
  expect(mapShare([{ t: now - 6 * 24 * H, d: "" }], now)).toBe(1);
});
