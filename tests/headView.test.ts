import { describe, expect, it } from "vitest";
import { frameVectors, headFrame } from "../src/game/planeView.ts";
import { cornerPin } from "../src/ui/hudGlass.ts";

const at = { lat: 36, lon: -82 };
const dot = (a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }) => a.x * b.x + a.y * b.y + a.z * b.z;

describe("the view from the pilot's seat", () => {
  it("stays put in the cockpit whatever the playne does (it swung about in steep turns)", () => {
    for (const [yaw, pitch] of [[0, -9], [40, -15], [-120, 20], [90, 0]]) {
      let first: number[] | null = null;
      for (const [heading, nose, bank] of [[0, 0, 0], [70, 10, 45], [200, -20, 80], [310, 60, -83]]) {
        const b = frameVectors(at, 1000, heading, nose, bank), f = headFrame(b, yaw, pitch);
        const seen = [f.fwd, f.up, f.right].flatMap((v) => [dot(v, b.fwd), dot(v, b.right), dot(v, b.up)]);
        first ??= seen;
        seen.forEach((v, i) => expect(v).toBeCloseTo(first![i], 6));
      }
    }
  });
  it("with the wings level looks where it did before", () => {
    const f = headFrame(frameVectors(at, 1000, 30, 0, 0), 50, -12), was = frameVectors(at, 1000, 80, -12, 0);
    expect(dot(f.fwd, was.fwd)).toBeCloseTo(1, 6);
    expect(dot(f.up, was.up)).toBeCloseTo(1, 6);
  });
});

describe("the green figures on the glass", () => {
  it("land on the glass's four corners when seen at a slant", () => {
    const c = [{ x: 100, y: 50 }, { x: 260, y: 80 }, { x: 250, y: 260 }, { x: 90, y: 210 }], px = 170;
    const m = cornerPin(px, c).slice(9, -1).split(",").map(Number);
    [[0, 0], [px, 0], [px, px], [0, px]].forEach(([x, y], i) => {
      const w = m[3] * x + m[7] * y + m[15];
      expect((m[0] * x + m[4] * y + m[12]) / w).toBeCloseTo(c[i].x, 1);
      expect((m[1] * x + m[5] * y + m[13]) / w).toBeCloseTo(c[i].y, 1);
    });
  });
});
