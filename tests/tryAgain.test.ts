// Map pieces that failed to load are asked for again (src/engine/three/tryAgain.ts).
import { expect, it } from "vitest";
import { tryAgain, waitBefore } from "../src/engine/three/tryAgain.ts";

it("asks again soon, then every half minute; gives up only on a plain refusal", () => {
  expect([0, 1, 2, 3, 4, 9].map((n) => waitBefore(n, new TypeError("Load failed")))).toEqual([1, 3, 8, 20, 30, 30]);
  expect(waitBefore(5, new Error("Failed to load model with error code 503"))).toBe(30);
  expect(waitBefore(5, new Error("Failed to load model with error code 429"))).toBe(30);
  expect(waitBefore(1, new Error("Failed to load model with error code 404"))).toBe(3);
  expect(waitBefore(2, new Error("Failed to load model with error code 404"))).toBeNull();
});

it("frees the failed piece, and leaves alone one that is loading again", () => {
  let failed: (e: { tile: never; error: unknown }) => void = () => {};
  const removed: unknown[] = [], waiting: (() => void)[] = [];
  const tiles = { addEventListener: (_: string, f: typeof failed) => (failed = f), lruCache: { remove: (t: unknown) => (removed.push(t), true) }, stats: { failed: 2 } };
  tryAgain(tiles as never, (f) => waiting.push(f));
  const a = { internal: { loadingState: -1 } }, b = { internal: { loadingState: -1 } };
  failed({ tile: a as never, error: new Error("x") });
  failed({ tile: b as never, error: new Error("x") });
  failed({ tile: null as never, error: new Error("x") });
  b.internal.loadingState = 2;
  for (const f of waiting) f();
  expect(removed).toEqual([a]);
  expect(tiles.stats.failed).toBe(1);
});
