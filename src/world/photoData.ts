// Public-data map patches (test): real aerial photos (USDA NAIP), terrain (USGS 3DEP) and 3D
// buildings (Overture / OpenStreetMap) for a few areas, built by scripts/world/photo_patches.py
// photo_buildings.py, photo_trees.py and photo_bridges.py, and served from our own map host. No Google, no keys, no per-flight
// charges. Outside the patches the offline cartoon map carries on.

import { ALL_AIRPORTS, type Airport } from "../data/airports.ts";
import type { LatLon } from "../sim/geo.ts";
import { HeightGrid, Pieces, type PiecesInfo, type Tall } from "./photoPieces.ts";
import { RunwayPads } from "./runwayPads.ts";

/** Where the patches live (a Cloudflare Worker serving static files; overridable for testing). */
export const PHOTO_BASE: string =
  new URLSearchParams(location.search).get("photomaps") ?? (import.meta.env.VITE_PHOTO_MAPS_URL as string | undefined) ?? "https://maps.playnes-relay.workers.dev/";

/** Lists of areas to load: Test3 also tries the ones built the way the whole country would be (scripts/world/photo_airport.py). */
export const PHOTO_LISTS: readonly string[] = typeof __TEST3__ !== "undefined" && __TEST3__ ? [PHOTO_BASE, `${PHOTO_BASE}areas/`] : [PHOTO_BASE];

type Box = [number, number, number, number]; // west, south, east, north

interface PatchInfo {
  name: string;
  box: Box;
  fadeM: number;
  /** Photo tile ranges: [zoom, x0, x1, y0, y1] (512-pixel Web Mercator tiles). */
  tiles: [number, number, number, number, number][];
  /** Its files' folder, if not its code. */
  dir?: string;
  /** The whole area's heights in one file... */
  grid?: { west: number; north: number; stepLon: number; stepLat: number; width: number; height: number };
  /** ...or everything in pieces, loaded as you fly (photoPieces.ts). */
  pieces?: PiecesInfo;
  /** `v` changes with every build: added to the address so browsers don't keep old tiles. */
  buildings?: { tileset: string; tall?: string; count: number; v?: number };
  /** Raised bridge decks (scripts/world/photo_bridges.py). */
  bridges?: { tileset: string; count: number; v?: number };
  runways?: Record<string, { ends: [number, number][]; bars: boolean[] }>;
  /** Tree canopy, one bit per square (see scripts/world/photo_trees.py); `quarters`: one per quarter of a square, with the roads clear (photo_roads.py). */
  trees?: { file: string; quarters?: string; west: number; north: number; stepLon: number; stepLat: number; width: number; height: number; heights?: string };
}

/** Buildings by 250 m square (key: column * 100000 + row), for quick lookups. */
type Filed = Tall & { cells: Map<number, number[]> };
const CELL_M = 250;

class Patch {
  private pads: RunwayPads;
  /** Metres per degree of longitude. */
  private kx: number;
  tall: Filed | null = null;
  private filed = new WeakMap<Tall, Filed>();
  /** Tree canopy bits (packed, most significant bit first), once loaded: one a square, or 2 x 2. */
  trees: Uint8Array | null = null;
  treesPer: 1 | 2 = 1;
  /** Tree height per square from laser scans (metres; 0 = not known), once loaded. */
  treeHeights: Uint8Array | null = null;

  constructor(
    readonly code: string,
    readonly info: PatchInfo,
    private dem: Int16Array | Pieces,
    /** Where its files are. */
    readonly base = PHOTO_BASE,
  ) {
    const [w, s, e, n] = info.box;
    this.kx = 111320 * Math.cos((((s + n) / 2) * Math.PI) / 180);
    this.pads = new RunwayPads(
      ALL_AIRPORTS.filter((a) => this.weight(a.lat, a.lon) >= 1 && a.lat > s && a.lat < n && a.lon > w && a.lon < e),
      (lat, lon) => this.terrain(lat, lon),
      info.pieces?.ends,
    );
  }

  get pieces(): Pieces | null {
    return this.dem instanceof Pieces ? this.dem : null;
  }

  get box(): Box {
    return this.info.box;
  }

  /** 1 well inside, fading to 0 at the edge (matching the photo's fade). */
  weight(lat: number, lon: number): number {
    const [w, s, e, n] = this.info.box;
    const d = Math.min((lon - w) * this.kx, (e - lon) * this.kx, (lat - s) * 111320, (n - lat) * 111320);
    if (d <= 0) return 0;
    const t = Math.min(1, d / this.info.fadeM);
    return t * t * (3 - 2 * t);
  }

  /** Where an airport's runway markings are on the photo (photo_runways.py), if they were found. */
  runway(code: string): { ends: [number, number][]; bars: boolean[] } | null {
    return this.info.runways?.[code] ?? null;
  }

  /** Natural ground height (m) from the patch's grid, bilinear. */
  terrain(lat: number, lon: number): number {
    const d = this.dem;
    if (d instanceof Pieces) return d.height(lat, lon);
    const g = this.info.grid!;
    const x = Math.max(0, Math.min(g.width - 1.001, (lon - g.west) / g.stepLon));
    const y = Math.max(0, Math.min(g.height - 1.001, (g.north - lat) / g.stepLat));
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const fx = x - x0;
    const fy = y - y0;
    const i = y0 * g.width + x0;
    return (d[i] * (1 - fx) + d[i + 1] * fx) * (1 - fy) + (d[i + g.width] * (1 - fx) + d[i + g.width + 1] * fx) * fy;
  }

  /** Ground height with the runways flattened, blended into `outside` near the edge. */
  height(lat: number, lon: number, outside: () => number): number {
    const w = this.weight(lat, lon);
    if (w <= 0) return outside();
    const mine = this.pads.apply(lat, lon, this.terrain(lat, lon));
    return w >= 1 ? mine : outside() * (1 - w) + mine * w;
  }

  /** Trees here? null: no; otherwise their height in metres (0: not known). */
  treeAt(lat: number, lon: number): number | null {
    if (this.pieces) return this.pieces.tree(lat, lon);
    const t = this.info.trees;
    const bits = this.trees;
    if (!t || !bits) return null;
    const fx = (lon - t.west) / t.stepLon, fy = (t.north - lat) / t.stepLat, x = Math.floor(fx), y = Math.floor(fy), q = this.treesPer;
    if (x < 0 || y < 0 || x >= t.width || y >= t.height) return null;
    const i = Math.floor(fy * q) * t.width * q + Math.floor(fx * q);
    if (((bits[i >> 3] >> (7 - (i & 7))) & 1) !== 1) return null;
    return this.treeHeights ? this.treeHeights[y * t.width + x] : 0;
  }

  /** The 250 m square a point is in (buildings are filed by their centre). */
  cellOf(lat: number, lon: number): [number, number] {
    return [Math.floor(((lon - this.info.box[0]) * this.kx) / CELL_M), Math.floor(((lat - this.info.box[1]) * 111320) / CELL_M)];
  }

  private file(t: Tall): Filed {
    const had = this.filed.get(t);
    if (had) return had;
    const { lon, lat } = t;
    const cells = new Map<number, number[]>();
    for (let i = 0; i < lon.length; i++) {
      const [c, w] = this.cellOf(lat[i], lon[i]);
      const k = c * 100000 + w;
      const list = cells.get(k);
      if (list) list.push(i);
      else cells.set(k, [i]);
    }
    const f = { ...t, cells };
    this.filed.set(t, f);
    return f;
  }

  setTall(t: Tall): void {
    this.tall = this.file(t);
  }

  tallTop(p: LatLon, radius: number): number | null {
    let best: number | null = null;
    if (this.pieces) {
      for (const t of this.pieces.tall()) best = this.tallIn(this.file(t), p, radius, best);
      return best;
    }
    return this.tall && this.tallIn(this.tall, p, radius, best);
  }

  private tallIn(t: Filed, p: LatLon, radius: number, best: number | null): number | null {
    const kx = this.kx;
    // Footprints are at most 200 m across (radius): look one square further.
    const reach = Math.ceil((radius + 200) / CELL_M);
    const [c0, w0] = this.cellOf(p.lat, p.lon);
    for (let c = c0 - reach; c <= c0 + reach; c++) {
      for (let w = w0 - reach; w <= w0 + reach; w++) {
        const list = t.cells.get(c * 100000 + w);
        if (!list) continue;
        for (const i of list) {
          const dx = (t.lon[i] - p.lon) * kx;
          const dy = (t.lat[i] - p.lat) * 111320;
          if (Math.hypot(dx, dy) > radius + t.r[i]) continue;
          if (best === null || t.top[i] > best) best = t.top[i];
        }
      }
    }
    return best;
  }
}

export class PhotoPatches {
  private constructor(
    readonly patches: Patch[],
    readonly attribution: string,
    readonly base: string,
  ) {}

  /** Every list of areas; one that can't be had is left out (all missing: an error). */
  static async loadAll(onTrees?: (what: "trees" | "heights") => void, bases: readonly string[] = PHOTO_LISTS): Promise<PhotoPatches> {
    const got = await Promise.allSettled(bases.map((b) => PhotoPatches.load(b, onTrees)));
    const ok = got.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));
    if (!ok.length) throw (got[0] as PromiseRejectedResult).reason;
    const credits = [...new Set(ok.flatMap((p) => p.attribution.match(/[^.]+?: .+?\.(?= |$)/g) ?? [p.attribution]).map((c) => c.trim()))];
    return new PhotoPatches(ok.flatMap((p) => p.patches), credits.join(" "), ok[0].base);
  }

  static async load(base = PHOTO_BASE, onTrees?: (what: "trees" | "heights") => void): Promise<PhotoPatches> {
    const res = await fetch(`${base}patches.json`, { cache: "no-cache" });
    if (!res.ok) throw new Error(`map patches: ${res.status}`);
    const index = (await res.json()) as { attribution: string; patches: Record<string, PatchInfo> };
    const patches = await Promise.all(
      Object.entries(index.patches).map(async ([code, info]) => {
        if (info.pieces) {
          const at = `${base}${info.dir ?? code}/`;
          return new Patch(code, info, new Pieces(info.pieces, new HeightGrid(await gunzip(`${at}ground.gz`)), (f) => gunzip(at + f), onTrees), base);
        }
        const raw = new Int16Array(await gunzip(`${base}${code}/dem.bin.gz`));
        const { width: W, height: H } = info.grid!;
        const dem = new Int16Array(W * H);
        for (let r = 0; r < H; r++) {
          let v = 0;
          for (let c = 0; c < W; c++) {
            v = c === 0 ? raw[r * W] : v + raw[r * W + c];
            dem[r * W + c] = v;
          }
        }
        const patch = new Patch(code, info, dem, base);
        if (info.buildings?.tall) {
          void gunzip(`${base}${info.buildings.tall}`)
            .then((buf) => {
              const a = new Int32Array(buf);
              const n = a.length / 4;
              const lon = new Float64Array(n), lat = new Float64Array(n), r = new Float32Array(n), top = new Float32Array(n);
              for (let i = 0; i < n; i++) {
                lon[i] = a[i * 4] / 1e6;
                lat[i] = a[i * 4 + 1] / 1e6;
                r[i] = a[i * 4 + 2];
                top[i] = a[i * 4 + 3];
              }
              patch.setTall({ lon, lat, r, top });
            })
            .catch(() => undefined);
        }
        if (info.trees) {
          const { file, quarters } = info.trees;
          void gunzip(`${base}${quarters ?? file}`)
            .then((buf) => {
              patch.treesPer = quarters ? 2 : 1;
              patch.trees = new Uint8Array(buf);
              onTrees?.("trees");
              if (info.trees?.heights) {
                void gunzip(`${base}${info.trees.heights}`)
                  .then((h) => {
                    patch.treeHeights = new Uint8Array(h);
                    onTrees?.("trees");
                  })
                  .catch(() => undefined);
              }
            })
            .catch(() => undefined);
        }
        return patch;
      }),
    );
    return new PhotoPatches(patches, index.attribution, base);
  }

  /** Is this point on the photo map (well inside a patch, past its faded edge)? */
  covers(lat: number, lon: number): boolean {
    return this.patches.some((p) => p.weight(lat, lon) >= 1);
  }

  /** Airports on the photo map. */
  airports(): Airport[] {
    return ALL_AIRPORTS.filter((a) => this.covers(a.lat, a.lon));
  }

  boxes(): { south: number; north: number; west: number; east: number }[] {
    return this.patches.map((p) => ({ west: p.box[0], south: p.box[1], east: p.box[2], north: p.box[3] }));
  }

  /** Ground height: the patch's terrain where it reaches, else `outside`. */
  height(lat: number, lon: number, outside: () => number): number {
    for (const p of this.patches) {
      const [w, s, e, n] = p.box;
      if (lat > s && lat < n && lon > w && lon < e) return p.height(lat, lon, outside);
    }
    return outside();
  }

  /** Whether the ground's exact height is here for this map square (areas in pieces: it is asked for). */
  heightReady(z: number, x: number, y: number): boolean {
    return this.patches.every((p) => !p.pieces || p.pieces.ready(z, x, y));
  }

  /** The playne is here: areas in pieces get what stands near it. */
  near(at: LatLon): void {
    for (const p of this.patches) if (p.pieces && p.weight(at.lat, at.lon) > 0) p.pieces.near(at);
  }

  /** Whether the nearest area's photos are dark ones (New York's). */
  darkNear(lat: number, lon: number): boolean {
    let best: Patch | null = null, d = Infinity;
    for (const p of this.patches) {
      const [w, s, e, n] = p.info.box, q = (lat - (s + n) / 2) ** 2 + (lon - (w + e) / 2) ** 2;
      if (q < d) (best = p), (d = q);
    }
    return best?.code === "NYC";
  }

  /** An airport's runway markings on the photo here (the airport list's order of ends), or null. */
  runway(code: string): { ends: [number, number][]; bars: boolean[] } | null {
    for (const p of this.patches) {
      const r = p.runway(code);
      if (r) return r;
    }
    return null;
  }

  /** Trees here (well inside a patch only)? null: no; else their height in metres (0: not known). */
  treeAt(lat: number, lon: number): number | null {
    for (const p of this.patches) {
      if (p.weight(lat, lon) >= 1) return p.treeAt(lat, lon);
    }
    return null;
  }

  /** Does a rectangle (degrees) touch any patch? */
  touches(west: number, south: number, east: number, north: number): boolean {
    return this.patches.some((p) => !(east < p.box[0] || west > p.box[2] || north < p.box[1] || south > p.box[3]));
  }

  tallTop(p: LatLon, radius: number): number | null {
    let best: number | null = null;
    for (const patch of this.patches) {
      const [w, s, e, n] = patch.box;
      if (p.lat < s || p.lat > n || p.lon < w || p.lon > e) continue;
      const t = patch.tallTop(p, radius);
      if (t !== null && (best === null || t > best)) best = t;
    }
    return best;
  }

  /** The patches' photo tile address, or null where there is none (z/x/y, 512-pixel Web Mercator tiles). */
  tileUrl(x: number, y: number, z: number): string | null {
    for (const p of this.patches) {
      if (p.info.tiles.some(([rz, x0, x1, y0, y1]) => rz === z && x >= x0 && x <= x1 && y >= y0 && y <= y1)) return `${p.base}${p.info.dir ?? p.code}/img/${z}/${x}/${y}.webp`;
    }
    return null;
  }

  /** Deepest photo tile level. */
  get maxZoom(): number {
    return Math.max(...this.patches.flatMap((p) => p.info.tiles.map((r) => r[0])));
  }

  tilesetUrls(): string[] {
    return this.tilesets().map((t) => t.url);
  }

  /** 3D Tiles of the patches' buildings and bridges (address with its version), and the area each is of. */
  tilesets(): { url: string; box: { south: number; north: number; west: number; east: number } }[] {
    const out: { url: string; box: { south: number; north: number; west: number; east: number } }[] = [];
    for (const p of this.patches) for (const set of [p.info.buildings, p.info.bridges]) if (set) out.push({ url: `${p.base}${set.tileset}${set.v ? `?v=${set.v}` : ""}`, box: { west: p.box[0], south: p.box[1], east: p.box[2], north: p.box[3] } });
    return out;
  }
}

async function gunzip(url: string): Promise<ArrayBuffer> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  const buf = await res.arrayBuffer();
  const head = new Uint8Array(buf, 0, 2);
  if (head[0] !== 0x1f || head[1] !== 0x8b) return buf;
  const stream = new Blob([buf]).stream().pipeThrough(new DecompressionStream("gzip"));
  return new Response(stream).arrayBuffer();
}
