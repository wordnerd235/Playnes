// Map pieces that didn't arrive are asked for again. The map library never does: one lost answer (a
// moment without Wi-Fi) and that part of the map stayed a blur; when it was one of the lists that everything
// under it hangs on, the whole flight had no map (a test flight from Denver to Eagle, 26 Dec 2026).

interface Tile { internal: { loadingState: number } }
interface Tiles {
  addEventListener(type: "load-error", f: (e: { tile: Tile | null; error: unknown }) => void): void;
  lruCache: { remove(tile: Tile): boolean };
  stats?: { failed: number };
}

const FAILED = -1;
/** Seconds to wait before asking again: soon at first, then every half minute. */
const WAITS = [1, 3, 8, 20, 30];

/** Is it worth asking again? Not when the server said there is no such thing (twice, to be sure). */
export function waitBefore(times: number, error: unknown): number | null {
  const code = Number(/(?:code|status) (\d{3})/.exec(error instanceof Error ? error.message : String(error))?.[1] ?? 0);
  const refused = code >= 400 && code < 500 && code !== 408 && code !== 429;
  if (refused && times >= 2) return null;
  return WAITS[Math.min(times, WAITS.length - 1)];
}

export function tryAgain(tiles: Tiles, later: (f: () => void, ms: number) => void = (f, ms) => void setTimeout(f, ms)): void {
  const times = new WeakMap<Tile, number>();
  tiles.addEventListener("load-error", ({ tile, error }) => {
    if (!tile) return; // (the very first file: googleWorld3.ts)
    const n = times.get(tile) ?? 0, wait = waitBefore(n, error);
    times.set(tile, n + 1);
    if (wait === null) return;
    later(() => {
      if (tile.internal.loadingState !== FAILED) return; // (given up in the meantime, or asked for already)
      // Out of the list of pieces: the map asks for it again the next time it needs it.
      if (tiles.lruCache.remove(tile) && tiles.stats) tiles.stats.failed = Math.max(0, tiles.stats.failed - 1);
    }, wait * 1000);
  });
}
