import { describe, expect, it } from "vitest";
import { withoutLooseBits } from "../src/engine/three/looseBits.ts";

/** A 1 km ground sheet of 10 x 10 squares, and extra triangles above it. */
function piece(...extra: number[][][]) {
  const xyz: number[] = [], index: number[] = [];
  for (let y = 0; y <= 10; y++) for (let x = 0; x <= 10; x++) xyz.push(x * 100, y * 100, Math.sin(x) * 10);
  for (let y = 0; y < 10; y++)
    for (let x = 0; x < 10; x++) {
      const a = y * 11 + x;
      index.push(a, a + 1, a + 11, a + 1, a + 12, a + 11);
    }
  for (const tri of extra) for (const c of tri) index.push(xyz.push(...c) / 3 - 1);
  return { xyz: Float64Array.from(xyz), index };
}
const ground = piece().index;

describe("loose scraps in far map pieces", () => {
  it("leaves plain ground alone", () => {
    const p = piece();
    expect(withoutLooseBits(p.xyz, p.index, 514)).toBeNull();
  });
  it("takes out a sheet hanging over the ground", () => {
    const p = piece([[400, 400, 90], [600, 450, 120], [500, 600, 200]]);
    expect(Array.from(withoutLooseBits(p.xyz, p.index, 514)!)).toEqual(ground);
  });
  it("keeps something standing on or near the ground", () => {
    const p = piece([[400, 400, 12], [450, 400, 12], [420, 420, 150]]);
    expect(withoutLooseBits(p.xyz, p.index, 514)).toBeNull();
  });
  it("takes out a sheet beside a cliff higher than it", () => {
    const p = piece([[400, 400, 90], [450, 450, 120], [430, 480, 140]], [[900, 0, 0], [900, 1000, 0], [900, 500, 400]]);
    expect(withoutLooseBits(p.xyz, p.index, 128)!.length).toBe(ground.length + 3);
  });
  it("keeps a bridge span: long and flat", () => {
    const p = piece([[300, 500, 90], [700, 500, 91], [700, 520, 90]]);
    expect(withoutLooseBits(p.xyz, p.index, 257)).toBeNull();
  });
  it("keeps a part with nothing below to compare with", () => {
    const p = piece([[3000, 3000, 90], [3100, 3000, 120], [3000, 3100, 200]]);
    expect(withoutLooseBits(p.xyz, p.index, 257)).toBeNull();
  });
});
