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
  // (A list of pieces shows nothing itself: its parts hold up the piece above it. So also when the list is for
  // ground outside the view: the piece above isn't swapped until every part is there. Those parts were put last, and the
  // ground right under the playne stayed a blur for 40 s with all the rest of it ready; owner's laptop, 27 Dec 2026.)
  tile.wanted = wanted || (!tile.internal.hasRenderableContent && tile.forView);
  tile.gate = tile.internal.hasRenderableContent ? error : holdsUp;
  tile.priority = tile.forView ? 1 + holdsUp : Math.min(0.9, holdsUp * 1e-6);
}

/**
 * Pieces the map has stopped asking for go to the back of the queue. They kept the urgency they had when they were
 * last looked at: after a jump (a charter's approach, a landmark, the next flight) the hundreds still in line for
 * the old place were unpacked first, and the new place stayed a blur for as long as that took (26 Dec 2026).
 * Sorted as the library's queues are: the one to load first goes last.
 */
export function neededFirst<T>(own: ((a: T, b: T) => number) | null, needed: (t: T) => boolean): (a: T, b: T) => number {
  return (a, b) => {
    const x = needed(a), y = needed(b);
    return x !== y ? (x ? 1 : -1) : own ? own(a, b) : 0;
  };
}
