import { describe, expect, it } from "vitest";
import { fadeBothWays, finerShown, type SwapTile } from "../src/engine/three/softSwap.ts";

const tile = (shown: boolean, children: SwapTile[] = []): SwapTile => ({ children, traversal: { active: shown, wasSetActive: shown, inFrustum: shown, wasInFrustum: shown } });

/** The library's own rule: a piece fades only if it, or a coarser one, was on screen. */
const library = () => {
  const seen: [boolean, boolean][] = [];
  const p = { setTileVisible: (t: SwapTile, _v: boolean) => (seen.push([t.traversal!.wasSetActive, t.traversal!.wasInFrustum]), t.traversal!.wasSetActive) };
  return { p: fadeBothWays(p as never) as unknown as typeof p, seen };
};

describe("quiet swaps between map pieces", () => {
  it("finds finer pieces on screen, also through a list of pieces", () => {
    expect(finerShown(tile(false, [tile(false), tile(true)]))).toBe(true);
    expect(finerShown(tile(false, [tile(false, [tile(false, [tile(true)])])]))).toBe(true);
    expect(finerShown(tile(false, [tile(false)]))).toBe(false);
    expect(finerShown({ children: undefined })).toBe(false);
  });
  it("fades a coarser piece in when it takes the place of finer ones, and leaves the piece's state alone", () => {
    const { p, seen } = library(), t = tile(false, [tile(true)]);
    expect(p.setTileVisible(t, true)).toBe(true);
    expect(seen).toEqual([[true, true]]);
    expect(t.traversal).toEqual({ active: false, wasSetActive: false, inFrustum: false, wasInFrustum: false });
  });
  it("changes nothing for a piece that comes into view, or goes", () => {
    const { p, seen } = library();
    p.setTileVisible(tile(false, [tile(false)]), true);
    p.setTileVisible(tile(false, [tile(true)]), false);
    expect(seen).toEqual([[false, false], [false, false]]);
  });
});
