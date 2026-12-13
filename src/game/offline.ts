// "Save for offline play": fetches every map tile, plane model and voice line once so the
// service worker keeps them. Afterwards the cartoon world works with no internet at all.

import { asset } from "../assets.ts";
import { AIRCRAFT } from "../data/aircraft.ts";
import { ALL_AIRPORTS } from "../data/airports.ts";
import type { WorldMeta } from "../world/cartoon.ts";

function tileUrls(meta: WorldMeta): string[] {
  const urls: string[] = [];
  const [z0, z1] = meta.baseZoom;
  const b = meta.bounds;
  for (let z = z0; z <= z1; z++) {
    const n = 2 ** z;
    const tx = (lon: number) => Math.floor(((lon + 180) / 360) * n);
    const ty = (lat: number) => {
      const r = (lat * Math.PI) / 180;
      return Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n);
    };
    for (let x = tx(b.west); x <= tx(b.east); x++) for (let y = ty(b.north); y <= ty(b.south); y++) urls.push(`./world/tiles/${z}/${x}/${y}.webp`);
  }
  for (const p of meta.patches) for (let x = p.x0; x <= p.x1; x++) for (let y = p.y0; y <= p.y1; y++) urls.push(`./world/tiles/${p.z}/${x}/${y}.webp`);
  return Array.from(new Set(urls));
}

/**
 * The voice lines the offline world can use: the game's own, plus the airport lines (in a folder
 * per airport, "ABE/1234abcd.mp3") of the airports inside the offline map only.
 */
export function voiceFiles(manifest: Record<string, string>, meta: Pick<WorldMeta, "bounds">): string[] {
  const b = meta.bounds;
  const inside = new Set(ALL_AIRPORTS.filter((a) => a.lat >= b.south && a.lat <= b.north && a.lon >= b.west && a.lon <= b.east).map((a) => a.code));
  return Object.values(manifest).filter((f) => {
    const slash = f.indexOf("/");
    return slash < 0 || inside.has(f.slice(0, slash));
  });
}

export async function saveForOffline(onProgress: (done: number, total: number) => void): Promise<{ ok: number; failed: number }> {
  const meta = (await (await fetch("./world/world.json")).json()) as WorldMeta;
  const manifest = (await (await fetch("./audio/voice/manifest.json")).json()) as Record<string, string>;
  const urls = [
    "./",
    "./world/world.json",
    "./world/dem.bin.gz",
    "./world/landcover.bin.gz",
    "./world/buildings.json",
    asset("models/thumbs/meet-c172.webp"),
    ...AIRCRAFT.map((a) => asset(`models/thumbs/${a.id}.webp`)),
    ...tileUrls(meta),
    ...AIRCRAFT.map((a) => asset(`models/${a.id}.glb`)),
    asset("models/ring.glb"),
    asset("models/shadow.glb"),
    asset("models/vaporcone.glb"),
    ...voiceFiles(manifest, meta).map((f) => `./audio/voice/${f}`),
  ];
  // The hangar's 3D viewer is loaded on demand: fetch it now so it's kept for offline too.
  await import("../ui/planeSpin.ts").catch(() => {});
  let done = 0;
  let ok = 0;
  let failed = 0;
  const queue = [...urls];
  const worker = async () => {
    for (let u = queue.shift(); u; u = queue.shift()) {
      try {
        const r = await fetch(u, { cache: "no-cache" });
        if (r.ok) ok++;
        else failed++;
        await r.arrayBuffer();
      } catch {
        failed++;
      }
      onProgress(++done, urls.length);
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));
  return { ok, failed };
}
