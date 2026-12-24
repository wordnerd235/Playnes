// Speed test for Test2 and Test3 (grown-up settings, Google mode): where each frame's time goes.
// Flies the same few hundred metres over New York again and again at Sharper, each time with one
// part of the picture left out, or one of the faster ways to draw it (engine/three/tuning.ts)
// switched back, and shows how many milliseconds each saves against "Test3 now" (or Test2). That one is
// measured at the start, in the middle and at the end, since an iPad slows down as it warms up.
// About five minutes; the results card is meant to be screenshotted.

import type { Parts, Tuning } from "../engine/three/tuning.ts";
import { defaultTuning, TUNE_BEFORE } from "../engine/three/tuning.ts";
import { cloudPrefs } from "../world/cloudPrefs.ts";
import { detailBudget, deviceClass } from "../world/device.ts";
import { poseAt, SPEED_TEST_AIRPORT, TestStopped, waiter, type SpeedTestHost } from "./speedTest.ts";

interface PartTest {
  name: string;
  /** Everything on: what the others are measured against. */
  reference?: boolean;
  clouds?: boolean;
  res?: number;
  parts?: Partial<Parts>;
  /** Changes to how the copy draws. */
  tune?: Partial<Tuning>;
  /** The buttons, dials and gauges (page elements the browser lays over the map). */
  hud?: boolean;
  /** Map pieces allowed on screen, against the usual number. */
  pieces?: number;
  /** Heading on the card. */
  group?: string;
  /** Only on tablets and computers: phones' look has no 3D clouds, glow or edge smoothing. */
  big?: boolean;
}

/** Which copy this is: its name on the card, and how it draws. */
const COPY = typeof __TEST3__ !== "undefined" && __TEST3__ ? "Test3" : "Test2";

const COSTS = "What each part costs";
const OLD = "One thing back to the old way";
const TRY = "To try";

// Version 2 (after the owner's first card, iPad, 22 Dec: 25.6 ms with everything on, 20.4 with all
// the new ways to draw): measured against the copy as it is now. New: the buttons laid over the map,
// more map, and what each new way is worth on its own. (Since 23 Dec the number of pieces, not their
// size, decides how fine the map is: detailShare.ts.)
export const PART_TESTS: readonly PartTest[] = [
  { name: `${COPY} now`, reference: true },
  { group: COSTS, name: "Without 3D clouds", big: true, clouds: false },
  { group: COSTS, name: "Without the clouds' inner shadows", big: true, parts: { cloudShadows: false } },
  { group: COSTS, name: "Without the glow", big: true, parts: { glow: false } },
  { group: COSTS, name: "Without edge smoothing", big: true, parts: { edges: false } },
  { group: COSTS, name: "Without sky and haze", parts: { haze: false } },
  { group: COSTS, name: "Without the map", parts: { map: false } },
  { group: COSTS, name: "Without buttons and dials", hud: false },
  { group: COSTS, name: "Fewer pixels (Normal)", res: 0.8 },
  { name: `${COPY} now, again`, reference: true },
  { group: OLD, name: "Blur behind the buttons", tune: { flatGlass: false } },
  { group: OLD, name: "Map's work in every frame", tune: { steady: false } },
  { group: OLD, name: "Depth copied and kept", tune: { leanDepth: false } },
  { group: OLD, name: "Full-size glow", big: true, tune: { smallGlow: false } },
  { group: OLD, name: "Clouds' inner shadows", big: true, tune: { lightClouds: false } },
  { group: OLD, name: "Three-step edge smoothing", big: true, tune: { edges: "smaa" } },
  { group: OLD, name: "All of it, as before 22 Dec", tune: TUNE_BEFORE },
  { group: TRY, name: "Draw at Normal, sharpen", tune: { sharpen: true } },
  { group: TRY, name: "A third more map pieces", pieces: 1.33 },
  { name: `${COPY} now, at the end`, reference: true },
];

export interface PartResult {
  name: string;
  /** Heading on the card above this row. */
  group?: string;
  reference: boolean;
  /** Average frame (ms), the slowest twentieth left out. */
  ms: number;
  cpuMs: number;
  mpx: number;
  /** Milliseconds saved against "everything on" at that moment (minus: slower). */
  saved: number;
}

/** The usual frame: the average with the slowest twentieth (map pieces arriving) left out. */
export function usualFrame(ms: readonly number[]): number {
  const f = ms.filter((x) => x > 0 && x < 1000).sort((a, b) => a - b);
  const n = Math.ceil(f.length * 0.95);
  let sum = 0;
  for (let i = 0; i < n; i++) sum += f[i];
  return n ? sum / n : 0;
}

/** Fills in `saved`: against the "everything on" runs before and after, weighted by how near. */
export function withSavings(rows: Omit<PartResult, "saved">[]): PartResult[] {
  const refs = rows.map((r, i) => (r.reference && r.ms > 0 ? i : -1)).filter((i) => i >= 0);
  return rows.map((r, i) => {
    const before = refs.filter((k) => k <= i).pop(), after = refs.find((k) => k >= i);
    if (r.reference || !(r.ms > 0) || (before === undefined && after === undefined)) return { ...r, saved: 0 };
    const a = before ?? after!, b = after ?? before!;
    const t = b > a ? (i - a) / (b - a) : 0;
    return { ...r, saved: rows[a].ms * (1 - t) + rows[b].ms * t - r.ms };
  });
}

const SETTLE_MS = 2500;
const MEASURE_MS = 7000;
/** Where on the loop every run starts (seconds from its beginning: Queens, towards Manhattan). */
const FROM_S = 330;

export async function runPartsTest(host: SpeedTestHost, progress: (msg: string) => void): Promise<{ results: PartResult[]; info: string } | null> {
  const w = host.world;
  if (w.kind !== "google" || !w.benchmark || !w.tune) return null;
  const sse = detailBudget(host.quality).tilesSse * 0.75; // (Sharper's)
  const wait = waiter(host);
  progress("Getting to New York...");
  if (!(await host.startFlight(SPEED_TEST_AIRPORT))) return null;
  let t = FROM_S;
  host.onFrame((dt) => {
    t += dt;
    host.setPose(poseAt(t));
  });
  let frames: number[] = [], cpu: number[] = [];
  let cpuStart = 0, last = performance.now();
  const offPre = w.engine.onPreUpdate(() => {
    cpuStart = performance.now();
  });
  const offPost = w.engine.onPostRender(() => {
    const now = performance.now();
    frames.push(now - last);
    last = now;
    cpu.push(now - cpuStart);
  });
  const rows: Omit<PartResult, "saved">[] = [];
  let look = "?";
  try {
    w.setMapDetail?.(4);
    w.benchmark({ sse, res: 1, fxaa: false });
    cloudPrefs.style = "light"; // (the default look; main.ts puts the owner's back afterwards)
    w.setClouds(true);
    w.tune(defaultTuning(), {});
    // Fly the stretch once so its map pieces are in memory, then wait for the rest.
    progress("Loading the city...");
    await wait(SETTLE_MS + MEASURE_MS);
    t = FROM_S;
    const t0 = performance.now();
    while (!w.groundReady() && performance.now() - t0 < 40_000) await wait(500);
    await wait(6000);
    look = w.perfStats?.().match(/look (\w+)/)?.[1] ?? "?";
    const tests = PART_TESTS.filter((p) => !p.big || look !== "low");
    let part = "";
    for (let i = 0; i < tests.length; i++) {
      const p = tests[i];
      progress(`Test ${i + 1} of ${tests.length}: ${p.name}`);
      w.setClouds(p.clouds ?? true);
      w.benchmark({ sse, pieces: p.pieces, res: p.res ?? 1, fxaa: false });
      w.tune({ ...defaultTuning(), ...p.tune }, { ...p.parts });
      document.documentElement.classList.toggle("no-hud", p.hud === false);
      if (p.pieces) {
        // The finer pieces have to arrive first (up to 20 s, round the same stretch).
        const t1 = performance.now();
        for (let done = false; !done && performance.now() - t1 < 20_000; done = performance.now() - t1 > 8000 && w.groundReady()) {
          t = FROM_S;
          await wait(SETTLE_MS + MEASURE_MS);
        }
      }
      t = FROM_S;
      await wait(SETTLE_MS);
      frames = [];
      cpu = [];
      await wait(MEASURE_MS);
      const c = cpu.slice().sort((a, b) => a - b), size = w.engine.drawingSize();
      const kind = p.group ?? "";
      rows.push({
        name: p.name,
        group: kind === part ? undefined : kind,
        reference: !!p.reference,
        ms: usualFrame(frames),
        cpuMs: c.length ? c[c.length >> 1] : 0,
        mpx: (size.width * size.height) / 1e6,
      });
      part = kind;
    }
  } catch (e) {
    if (e instanceof TestStopped) return null;
    throw e;
  } finally {
    offPre();
    offPost();
    host.onFrame(null);
    document.documentElement.classList.remove("no-hud");
    w.tune(null, null);
    w.benchmark(null);
    w.setMapDetail?.(host.mapDetail);
  }
  const info = `${deviceClass()} · screen ${screen.width}x${screen.height} @${window.devicePixelRatio || 1}x · window ${innerWidth}x${innerHeight} · Sharper, map detail ${sse} · look ${look}`;
  return { results: withSavings(rows), info };
}
