// The helper that looks for scraps of ground hanging in the sky, beside the game (scraps.ts, scrapCleaner.ts).
import { type PieceIn, ScrapFinder } from "./scraps.ts";

/** What the game tells it. */
export interface ToFinder {
  add?: { piece: PieceIn; shown: boolean }[];
  show?: number[];
  hide?: number[];
  drop?: number[];
}
/** What it answers. */
export interface FromFinder {
  out: { id: number; tris: number[] | null }[];
  waiting: number;
}

const post = postMessage as unknown as (m: FromFinder) => void;
let out: FromFinder["out"] = [];
const finder = new ScrapFinder((id, tris) => out.push({ id, tris }));
let timer: ReturnType<typeof setTimeout> | undefined;

const work = (): void => {
  timer = undefined;
  // (In turns of some milliseconds, so news of the map gets in between.)
  const start = performance.now(), wait = finder.work(start, () => performance.now() - start > 8);
  if (out.length || wait > 0) post({ out, waiting: finder.waiting });
  out = [];
  if (wait < Infinity) timer = setTimeout(work, wait);
};
onmessage = (e: MessageEvent<ToFinder>) => {
  const m = e.data;
  for (const id of m.drop ?? []) finder.drop(id);
  for (const a of m.add ?? []) finder.add(a.piece, a.shown);
  for (const id of m.show ?? []) finder.show(id, true);
  for (const id of m.hide ?? []) finder.show(id, false);
  clearTimeout(timer);
  timer = setTimeout(work, 0);
};
