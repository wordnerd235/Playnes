// Offline "cartoon world" data: bundled terrain heights, land cover and map tiles for the
// playable region (built by scripts/world/build_world.py). Works with no internet.
// Engine-free (no Cesium), so the three.js copy (Test2) can use it too; cartoon.ts adds the
// Cesium terrain and imagery providers on top.

import { ALL_AIRPORTS } from "../data/airports.ts";
import { RunwayPads } from "./runwayPads.ts";

export interface WorldMeta {
  bounds: { south: number; north: number; west: number; east: number };
  grid: {
    step: number;
    width: number;
    height: number;
    west: number;
    north: number;
  };
  baseZoom: [number, number];
  patches: {
    z: number;
    x0: number;
    x1: number;
    y0: number;
    y1: number;
    code: string;
  }[];
  attribution: string;
}

export const LAND = { land: 0, water: 1, town: 2, airport: 3 } as const;

export class CartoonDataCore {
  private pads: RunwayPads;

  constructor(
    readonly meta: WorldMeta,
    private dem: Int16Array,
    private land: Uint8Array,
  ) {
    this.pads = new RunwayPads(
      ALL_AIRPORTS.filter((a) => this.inside(a.lat, a.lon)),
      (lat, lon) => this.terrainHeight(lat, lon),
    );
  }

  static async load(base = "./world/"): Promise<CartoonDataCore> {
    const p = await loadCartoonParts(base);
    return new CartoonDataCore(p.meta, p.dem, p.land);
  }

  inside(lat: number, lon: number): boolean {
    const b = this.meta.bounds;
    return lat >= b.south && lat <= b.north && lon >= b.west && lon <= b.east;
  }

  /** Ground height (meters above sea level): the terrain, flattened under runways. */
  height(lat: number, lon: number): number {
    return this.pads.apply(lat, lon, this.terrainHeight(lat, lon));
  }

  /** Raw terrain height from the grid (meters above sea level), bilinear. 0 outside the region. */
  terrainHeight(lat: number, lon: number): number {
    const g = this.meta.grid;
    const x = (lon - g.west) / g.step;
    const y = (g.north - lat) / g.step;
    if (x < 0 || y < 0 || x > g.width - 1 || y > g.height - 1) return 0;
    const x0 = Math.min(Math.floor(x), g.width - 2);
    const y0 = Math.min(Math.floor(y), g.height - 2);
    const fx = x - x0;
    const fy = y - y0;
    const d = this.dem;
    const i = y0 * g.width + x0;
    return (
      (d[i] * (1 - fx) + d[i + 1] * fx) * (1 - fy) +
      (d[i + g.width] * (1 - fx) + d[i + g.width + 1] * fx) * fy
    );
  }

  landAt(lat: number, lon: number): number {
    const g = this.meta.grid;
    const x = Math.round((lon - g.west) / g.step);
    const y = Math.round((g.north - lat) / g.step);
    if (x < 0 || y < 0 || x >= g.width || y >= g.height) return LAND.water;
    return this.land[y * g.width + x];
  }

  private tileRanges: Map<
    number,
    { x0: number; x1: number; y0: number; y1: number }
  > | null = null;

  /** Is there a map tile for (x, y) at zoom z? (Full coverage up to the base zoom, patches above.) */
  tileAvailable(x: number, y: number, z: number): boolean {
    const m = this.meta;
    const [zMin, zMax] = m.baseZoom;
    if (!this.tileRanges) {
      this.tileRanges = new Map();
      for (let k = zMin; k <= zMax; k++) {
        const n = 2 ** k;
        const ty = (lat: number) => {
          const r = (lat * Math.PI) / 180;
          return Math.floor(
            ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n,
          );
        };
        this.tileRanges.set(k, {
          x0: Math.floor(((m.bounds.west + 180) / 360) * n),
          x1: Math.floor(((m.bounds.east + 180) / 360) * n),
          y0: ty(m.bounds.north),
          y1: ty(m.bounds.south),
        });
      }
    }
    if (z < zMin) return false;
    if (z <= zMax) {
      const r = this.tileRanges.get(z);
      return !!r && x >= r.x0 && x <= r.x1 && y >= r.y0 && y <= r.y1;
    }
    return m.patches.some(
      (p) => p.z === z && x >= p.x0 && x <= p.x1 && y >= p.y0 && y <= p.y1,
    );
  }
}

/** Download and unpack the cartoon world's grids. */
export async function loadCartoonParts(
  base = "./world/",
): Promise<{ meta: WorldMeta; dem: Int16Array; land: Uint8Array }> {
  const meta = (await (await fetch(`${base}world.json`)).json()) as WorldMeta;
  const [demBuf, landBuf] = await Promise.all([
    gunzip(`${base}dem.bin.gz`),
    gunzip(`${base}landcover.bin.gz`),
  ]);
  const { width: W, height: H } = meta.grid;
  const delta = new Int16Array(demBuf);
  const dem = new Int16Array(W * H);
  for (let r = 0; r < H; r++) {
    let v = 0;
    for (let c = 0; c < W; c++) {
      v = c === 0 ? delta[r * W] : v + delta[r * W + c];
      dem[r * W + c] = v;
    }
  }
  return { meta, dem, land: new Uint8Array(landBuf) };
}

async function gunzip(url: string): Promise<ArrayBuffer> {
  const res = await fetch(url);
  if (!res.ok || !res.body) throw new Error(`${url}: ${res.status}`);
  // Some servers decompress .gz transparently; check the gzip magic number.
  const buf = await res.arrayBuffer();
  const head = new Uint8Array(buf, 0, 2);
  if (head[0] !== 0x1f || head[1] !== 0x8b) return buf;
  const stream = new Blob([buf])
    .stream()
    .pipeThrough(new DecompressionStream("gzip"));
  return new Response(stream).arrayBuffer();
}
