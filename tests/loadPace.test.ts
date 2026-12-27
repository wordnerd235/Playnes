import { describe, expect, it } from "vitest";
import { fetchAtOnce, Leftovers, unpackAtOnce } from "../src/engine/three/loadPace.ts";

describe("loading Google's map on a computer", () => {
  it("unpacks more and fetches less the longer the line", () => {
    for (let n = 1, u = unpackAtOnce(0), f = fetchAtOnce(0); n < 500; n++) {
      expect(unpackAtOnce(n)).toBeGreaterThanOrEqual(u);
      expect(fetchAtOnce(n)).toBeLessThanOrEqual(f);
      [u, f] = [unpackAtOnce(n), fetchAtOnce(n)];
    }
    expect(fetchAtOnce(10_000)).toBeGreaterThan(0);
  });
  it("lets go of a piece only when it hasn't been asked for in a while", () => {
    const a = { n: "a" }, b = { n: "b" }, l = new Leftovers<{ n: string }>(), wanted = new Set([a]);
    const ask = (t: number) => l.find(t, [a, b], (p) => wanted.has(p));
    expect(ask(0)).toEqual([]);
    expect(ask(1000)).toEqual([]);
    expect(ask(1500)).toEqual([b]);
  });
  it("starts counting again when a piece is wanted after all", () => {
    const b = { n: "b" }, l = new Leftovers<{ n: string }>();
    l.find(0, [b], () => false);
    l.find(1000, [b], () => true);
    expect(l.find(1600, [b], () => false)).toEqual([]);
    expect(l.find(3100, [b], () => false)).toEqual([b]);
  });
});
