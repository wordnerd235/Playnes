// "Save for offline play": fetches every map tile, plane model and voice line once, to keep. Afterwards the
// cartoon world works with no internet at all. In the main game the service worker (public/sw.js) keeps whatever
// goes through it; on the test copies this puts the files by itself, and scripts/sw-test-copy.js uses them only
// when there is no internet.

import { asset, MENU_PICTURE } from "../assets.ts";
import { findVoiceList } from "../audio/voiceList.ts";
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

/** Names of the game's own code and style files in a piece of its code. */
export function codeFiles(text: string): string[] {
  return Array.from(new Set(Array.from(text.matchAll(/["'`/]([\w.]+-[\w-]{8}\.(?:js|css|wasm))\b/g), (m) => m[1])));
}

/** Cesium starts these by name when it first draws such a shape or a piece of ground. */
const CESIUM_HELPERS = [
  "combineGeometry", "createCircleGeometry", "createCorridorGeometry", "createEllipseGeometry", "createGeometry", "createGroundPolylineGeometry", "createPolygonGeometry",
  "createPolylineGeometry", "createRectangleGeometry", "createVerticesFromHeightmap", "createVerticesFromQuantizedTerrainMesh", "upsampleQuantizedTerrainMesh",
];

/** All code of this copy: what the page has loaded, and what that can still load (a flight's own code, the hangar's). */
async function allCode(): Promise<string[]> {
  const folder = new URL("./assets/", location.href).href;
  const todo = Array.from(document.querySelectorAll<HTMLElement>("script[src], link[href]"), (e) => (e as HTMLScriptElement).src || (e as HTMLLinkElement).href).filter((u) => u.startsWith(folder));
  if (__ENGINE__ !== "three") todo.push(...CESIUM_HELPERS.map((n) => new URL(`./cesium/Workers/${n}.js`, location.href).href));
  const found = new Set(todo);
  for (let u = todo.pop(); u; u = todo.pop()) {
    if (!u.endsWith(".js")) continue;
    const r = await fetch(u).catch(() => null);
    if (!r?.ok) continue;
    // (Each names the files next to it.)
    for (const n of codeFiles(await r.text())) {
      const f = new URL(`./${n}`, u).href;
      if (!found.has(f)) found.add(f), todo.push(f);
    }
  }
  // (And the rest of this copy that is already on the page: what it has used, it will want again.)
  const here = new URL("./", location.href).href;
  for (const e of performance.getEntriesByType("resource")) if (e.name.startsWith(here) && !/[?]|sw\.js|manifest\.json/.test(e.name)) found.add(e.name);
  return [...found];
}

/** What the three.js engine reads besides the map: the sky, the clouds, the packed models' reader. */
const THREE_FILES = [
  ...["transmittance", "scattering", "irradiance", "higher_order_scattering"].map((n) => `./atmosphere/${n}.bin.gz`),
  ...["local_weather.png", "shape.bin", "shape_detail.bin", "turbulence.png", "stbn.bin"].map((n) => `./clouds/${n}`),
];

/** The part that keeps files (public/sw.js) is running. Without it nothing saved would be there offline. */
async function keeperReady(): Promise<boolean> {
  if (!("serviceWorker" in navigator)) return false;
  // (This copy's own: the main game's reaches into the test copies' folders until they have theirs.)
  const own = new URL("./sw.js", location.href).href, there = () => navigator.serviceWorker.controller?.scriptURL === own;
  for (let i = 0; i < 100 && !there(); i++) await new Promise((ok) => setTimeout(ok, 100));
  return there();
}

/** Throws when this browser can't keep the game. */
export async function saveForOffline(onProgress: (done: number, total: number) => void): Promise<{ ok: number; failed: number }> {
  if (!(await keeperReady())) throw new Error("the browser keeps no files for this page");
  const meta = (await (await fetch("./world/world.json")).json()) as WorldMeta;
  // (Without recordings the co-pilot uses the device's own voice; the rest is still worth saving.)
  const voices = await findVoiceList();
  const list = [
    "./",
    "./world/world.json",
    "./world/dem.bin.gz",
    "./world/landcover.bin.gz",
    "./world/buildings.json",
    "./world/places.json",
    ...(await allCode()),
    ...(__ENGINE__ === "three" ? THREE_FILES : []),
    ...(__TEST3__ ? [asset("models/pilot-kit.glb"), asset(MENU_PICTURE)] : []),
    asset("models/thumbs/meet-c172.webp"),
    ...AIRCRAFT.map((a) => asset(`models/thumbs/${a.id}.webp`)),
    ...tileUrls(meta),
    ...AIRCRAFT.map((a) => asset(`models/${a.id}.glb`)),
    asset("models/ring.glb"),
    asset("models/shadow.glb"),
    asset("models/vaporcone.glb"),
    ...(voices ? [`${voices.base}manifest.json`] : []),
    ...(voices ? voiceFiles(voices.files, meta).map((f) => voices.base + f) : []),
  ];
  // The hangar's 3D viewer is loaded on demand: fetch it now so it's kept for offline too.
  await import("../ui/planeSpin.ts").catch(() => {});
  const urls = Array.from(new Set(list.map((u) => new URL(u, location.href).href)));
  const box = __SAVED__ ? await caches.open(__SAVED__) : null;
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
        if (box && r.ok) await box.put(u, r);
        else await r.arrayBuffer();
      } catch {
        failed++;
      }
      onProgress(++done, urls.length);
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));
  // Are they really there? (No room left: a file arrives but isn't kept.)
  await new Promise((r) => setTimeout(r, 500));
  const there = await Promise.all(urls.map((u) => (box ?? caches).match(u, { ignoreVary: true })));
  if (box) {
    // What an older save left and this version doesn't use.
    const now = new Set(urls);
    for (const q of await box.keys()) if (!now.has(q.url)) await box.delete(q);
    navigator.serviceWorker.controller?.postMessage("saved");
  }
  const kept = there.filter(Boolean).length;
  failed = Math.max(failed, urls.length - kept);
  ok = Math.min(ok, kept);
  return { ok, failed };
}
