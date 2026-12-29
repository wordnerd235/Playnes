import { describe, expect, it } from "vitest";
import { PriorityQueue } from "3d-tiles-renderer/core";
import { fetchAtOnce, Leftovers, startInSteps, unpackAtOnce } from "../src/engine/three/loadPace.ts";

describe("loading Google's map on a computer", () => {
  it("unpacks more and fetches less the longer the line", () => {
    for (let n = 1, u = unpackAtOnce(0), f = fetchAtOnce(0); n < 500; n++) {
      expect(unpackAtOnce(n)).toBeGreaterThanOrEqual(u);
      expect(fetchAtOnce(n)).toBeLessThanOrEqual(f);
      [u, f] = [unpackAtOnce(n), fetchAtOnce(n)];
    }
    expect(fetchAtOnce(10_000)).toBeGreaterThan(0);
  });
  it("starts pieces a few a frame, the most wanted first, and all of them in the end", async () => {
    let now = 0, frames: (() => void)[] = [];
    const g = globalThis as unknown as Record<string, unknown>, raf = g.requestAnimationFrame;
    g.requestAnimationFrame = (f: () => void) => frames.push(f);
    try {
      const line = new PriorityQueue(), started: number[] = [];
      line.maxJobs = 12;
      line.priorityCallback = ((a: { n: number }, b: { n: number }) => a.n - b.n) as never;
      startInSteps(line as never, () => now, 3);
      for (let n = 0; n < 60; n++) void line.add({ n } as never, ((t: { n: number }) => (started.push(t.n), (now += 1.4), Promise.resolve())) as never);
      let most = 0;
      for (let f = 0; f < 60; f++) {
        const before = started.length, run = frames;
        frames = [];
        for (const r of run) r();
        most = Math.max(most, started.length - before);
        await new Promise((r) => setTimeout(r));
      }
      expect(most).toBe(3);
      expect(started).toEqual(Array.from({ length: 60 }, (_, i) => 59 - i));
      expect(line.maxJobs).toBe(12);
    } finally {
      g.requestAnimationFrame = raf;
    }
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
