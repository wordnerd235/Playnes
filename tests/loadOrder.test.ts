import { describe, expect, it } from "vitest";
import { loadOrder, type Ordered } from "../src/engine/three/loadOrder.ts";
import * as library from "../node_modules/3d-tiles-renderer/src/core/renderer/tiles/TilesRendererBase.js";

const renderer = { loadAncestors: true };
const piece = (parent: Ordered | null, error: number, wanted: boolean, list = false) => {
  const t = { parent, internal: { hasRenderableContent: !list, renderer, depthFromRenderedParent: 1 }, traversal: { used: true, error, distanceFromCamera: 1 } } as Ordered & { traversal: { error: number } };
  loadOrder(t, error, wanted);
  return t;
};
/** The order the library takes them in (it sorts, then takes the last). */
const order = <T>(a: T[]): T[] => [...a].sort((library as unknown as { unifiedPriorityCallback: (x: T, y: T) => number }).unifiedPriorityCallback).reverse();

describe("what loads first", () => {
  const root = piece(null, 5000, true);
  const under = piece(root, 3900, true), beside = piece(root, 300, true);
  it("loads the far corner of the piece you're over before finer pieces elsewhere", () => {
    const corner = piece(piece(under, 28, true, true), 28, true); // (through a list, as Google's are)
    const near = piece(under, 1900, true), fine = piece(beside, 200, true);
    expect(order([fine, corner, near])).toEqual([near, corner, fine]);
  });
  it("loads the part outside the view that the piece under you waits for", () => {
    // (Its list is outside the view, so nothing in it is "too coarse"; the piece above can't be swapped without it.)
    const outside = piece(piece(under, 28, false, true), 28, false), fine = piece(beside, 200, true);
    expect(outside.forView).toBe(true);
    expect(order([fine, outside])).toEqual([outside, fine]);
    // Not what hangs under a piece that is fine enough as it is.
    expect(piece(piece(piece(root, 5, false), 4, false, true), 4, false).forView).toBe(false);
  });
  it("keeps the pieces for measuring runways until last, however fine they're asked for", () => {
    const probeOnly = piece(root, 90000, false);
    const forProbe = piece(probeOnly, 80000, false), forView = piece(beside, 12, false);
    expect(forProbe.forView).toBe(false);
    expect(order([forProbe, forView])).toEqual([forView, forProbe]);
    // ...and what hangs under them.
    expect(piece(forProbe, 70000, true).forView).toBe(false);
  });
  it("takes a coarse piece before its own parts", () => {
    const part = piece(beside, 100, true), partOfPart = piece(part, 50, false);
    expect(order([partOfPart, part])).toEqual([part, partOfPart]);
  });
});

it("pieces nobody asks for any more wait for the ones that are, whatever their urgency was", async () => {
  const { neededFirst } = await import("../src/engine/three/loadOrder.ts");
  const items = [{ n: "old", p: 900, now: false }, { n: "new far", p: 2, now: true }, { n: "older", p: 1, now: false }, { n: "new near", p: 50, now: true }];
  const own = (a: { p: number }, b: { p: number }) => a.p - b.p;
  // (The queue takes from the end.)
  expect(items.sort(neededFirst<(typeof items)[number]>(own, (t) => t.now)).map((t) => t.n).reverse()).toEqual(["new near", "new far", "old", "older"]);
});
