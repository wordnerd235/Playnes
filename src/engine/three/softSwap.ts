// Quiet swaps between Google's map pieces. Owner's laptop, 28 Dec 2026, low over Kingsport: "distracting loading of
// tiles about midway into the distance, and the far away mountains kind of had a flicker occasionally". Counted
// on the same flight, weaving gently: 1,460 pieces swapped in 40 s, two thirds of them 1.5-5 km ahead, and
// - every swap back to a coarser piece (108 of 108) was sudden: the map library only fades a piece in when a coarser
//   one was there before. The coarser piece stood there whole at once, among the finer ones still
//   fading out: two versions of a hill in the same place for a third of a second, the flicker;
// - 153 swaps undid one of a few seconds before: the edge between fine and coarse lay right on them, and every
//   small turn moved it.

import type { TilesFadePlugin } from "3d-tiles-renderer/plugins";

/** What the map library knows of a piece. */
export interface SwapTile {
  children?: SwapTile[];
  traversal?: { active: boolean; wasSetActive: boolean; inFrustum: boolean; wasInFrustum: boolean };
}

/** Whether finer pieces of this one were on screen just now (a list of pieces between them counts as a step). */
export function finerShown(tile: SwapTile, steps = 4): boolean {
  if (!steps || !tile.children) return false;
  for (const c of tile.children) {
    const t = c.traversal;
    if (t && (t.active || t.wasSetActive) && (t.inFrustum || t.wasInFrustum)) return true;
    if (finerShown(c, steps - 1)) return true;
  }
  return false;
}

/** Fade a coarser piece in too, when it takes the place of finer ones: the two then share the dots between them. */
export function fadeBothWays(plugin: TilesFadePlugin): TilesFadePlugin {
  const p = plugin as unknown as { setTileVisible(tile: SwapTile, visible: boolean): boolean };
  const own = p.setTileVisible;
  p.setTileVisible = function (tile, visible) {
    const t = tile.traversal;
    if (!visible || !t || t.wasSetActive || !finerShown(tile)) return own.call(this, tile, visible);
    // (The library asks whether the piece itself, or a coarser one, was on screen.)
    const was = t.wasInFrustum;
    t.wasSetActive = t.wasInFrustum = true;
    try {
      return own.call(this, tile, visible);
    } finally {
      t.wasSetActive = false;
      t.wasInFrustum = was;
    }
  };
  return plugin;
}

/** How long a swap takes (ms). On a computer's big screen a third of a second still caught the eye. */
export const SWAP_MS = 300, SWAP_MS_COMPUTER = 1000;

/** A piece shown finer stays so until its error is this much smaller than what made it finer (1.4 left 73 swaps undone, 1.7 left 42, 2 left 23 and the map 7% blurrier). */
export const STAY_FINER = 1.7;
