// Which of Google's map pieces load first. Owner, 23 Dec 2026, about flying a jet low: "you only see good
// detail pretty close to the jet". Measured there: 300 pieces asked for, and every few seconds only
// 11-15 drawn, very coarse ones, with hundreds waiting in line. Two reasons, both the order:
// - A piece can only be swapped for its (usually four) finer parts once all of them are there. The library
//   loads whatever has the biggest error first, each part by its own: the part at the far corner of
//   a big piece waited behind 600 others, and the ground right under the jet waited for that corner. So a
//   part is as urgent as the piece it holds up.
// - The small cameras that measure runways ask for the finest pieces there are (biggest errors): with a dozen
//   airports around New York, half of all the pieces asked for were theirs, ahead of the view's. They wait.

export interface Ordered {
  parent: Ordered | null;
  internal: { hasRenderableContent: boolean };
  /** The library loads the highest first. */
  priority?: number;
  /** Needed for what the player sees (or the ground under the playne), not only to measure a runway. */
  forView?: boolean;
  /** The player's view needs it finer. */
  wanted?: boolean;
  /** How far off the piece looks that is on screen until this one's parts are there. */
  gate?: number;
}

/** For every piece the map looks at, parents first. `error`: how far off it looks; `wanted`: too far for the player's view. */
export function loadOrder(tile: Ordered, error: number, wanted: boolean): void {
  const up = tile.parent, holdsUp = up?.gate ?? Infinity;
  tile.forView = !up || (up.forView !== false && up.wanted === true);
  tile.wanted = wanted;
  // (A list of pieces shows nothing itself: its parts hold up the piece above it.)
  tile.gate = tile.internal.hasRenderableContent ? error : holdsUp;
  tile.priority = tile.forView ? 1 + holdsUp : Math.min(0.9, holdsUp * 1e-6);
}
