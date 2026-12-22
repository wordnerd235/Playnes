// Speed test for Test2 and Test3 (grown-up settings, Google mode): where each frame's time goes.
// Flies the same few hundred metres over New York again and again at Sharper, each time with one
// part of the picture left out, or one of the faster ways to draw it (engine/three/tuning.ts)
// switched on, and shows how many milliseconds each saves against "everything on". That one is
// measured at the start, in the middle and at the end, since an iPad slows down as it warms up.
// About three and a half minutes; the results card is meant to be screenshotted.

import type { Parts, Tuning } from "../engine/three/tuning.ts";
import { TUNE_BEFORE } from "../engine/three/tuning.ts";
import { cloudPrefs } from "../world/cloudPrefs.ts";
import { detailBudget, deviceClass } from "../world/device.ts";
import { poseAt, SPEED_TEST_AIRPORT, type SpeedTestHost } from "./speedTest.ts";

interface PartTest {
  name: string;
  /** Everything on, drawn the old way: what the others are measured against. */
  reference?: boolean;
  clouds?: boolean;
  res?: number;
  parts?: Partial<Parts>;
  tune?: Partial<Tuning>;
  /** Only on tablets and computers: phones' look has no 3D clouds, glow or edge smoothing. */
  big?: boolean;
}

/** The new ways to draw, all together (the card's bottom line). */
const ALL_NEW: Partial<Tuning> = { merged: true, smallColour: true, lightClouds: true, edges: "fxaa", slant: 4 };

export const PART_TESTS: readonly PartTest[] = [
  { name: "Everything on", reference: true },
  { name: "Without 3D clouds", big: true, clouds: false },
  { name: "Without the clouds' inner shadows", big: true, parts: { cloudShadows: false } },
  { name: "Without the glow", big: true, parts: { glow: false } },
  { name: "Without edge smoothing", big: true, parts: { edges: false } },
  { name: "Without sky and haze", parts: { haze: false } },
  { name: "Without playne and pilot", parts: { playne: false } },
  { name: "Without the map", parts: { map: false } },
  { name: "Fewer pixels (Normal)", res: 0.8 },
  { name: "Everything on, again", reference: true },
  { name: "Fewer full-screen steps", big: true, tune: { merged: true } },
  { name: "Smaller colour format", tune: { smallColour: true } },
  { name: "Lighter clouds", big: true, tune: { lightClouds: true } },
  { name: "One-step edge smoothing", big: true, tune: { edges: "fxaa" } },
  { name: "Crisper ground (slant filter)", tune: { slant: 4 } },
  { name: "Draw at Normal, sharpen", tune: { sharpen: true } },
  { name: "All new together", tune: ALL_NEW },
  { name: "All new, and sharpen", tune: { ...ALL_NEW, sharpen: true } },
  { name: "Everything on, at the end", reference: true },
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
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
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
    w.tune(TUNE_BEFORE, {});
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
      if (!host.stillFlying()) return null;
      const p = tests[i];
      progress(`Test ${i + 1} of ${tests.length}: ${p.name}`);
      w.setClouds(p.clouds ?? true);
      w.benchmark({ sse, res: p.res ?? 1, fxaa: false });
      w.tune({ ...TUNE_BEFORE, ...p.tune }, { ...p.parts });
      t = FROM_S;
      await wait(SETTLE_MS);
      frames = [];
      cpu = [];
      await wait(MEASURE_MS);
      const c = cpu.slice().sort((a, b) => a - b), size = w.engine.drawingSize();
      const kind = p.reference ? "" : p.tune ? "New ways to draw" : "What each part costs";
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
  } finally {
    offPre();
    offPost();
    host.onFrame(null);
    w.tune(null, null);
    w.benchmark(null);
    w.setMapDetail?.(host.mapDetail);
  }
  const info = `${deviceClass()} · screen ${screen.width}x${screen.height} @${window.devicePixelRatio || 1}x · window ${innerWidth}x${innerHeight} · Sharper, map detail ${sse} · look ${look}`;
  return { results: withSavings(rows), info };
}
