// A photo-map area kept in pieces (zoom 11 map squares, about 14-16 km), so that it can be of any size: only
// what is near the playne is loaded. Made by scripts/world/photo_split.py, whose files these are.

import type { LatLon } from "../sim/geo.ts";

export interface PiecesInfo {
  z: number;
  /** First and last piece each way. */
  x: [number, number];
  y: [number, number];
  /** Ground height at the runways' two ends (known before their piece has come). */
  ends: Record<string, [number, number]>;
  /** Folder of the trees, if not "t" (made again since, see scripts/world/photo_roads.py). */
  trees?: string;
}

export interface Tall {
  lon: Float64Array;
  lat: Float64Array;
  r: Float32Array;
  top: Float32Array;
}

/** Ground heights on an even grid of latitude and longitude. */
export class HeightGrid {
  readonly west: number;
  readonly north: number;
  private readonly dLon: number;
  private readonly dLat: number;
  private readonly w: number;
  private readonly h: number;
  private readonly d: Int16Array;

  constructor(buf: ArrayBuffer) {
    const v = new DataView(buf);
    [this.west, this.north, this.dLon, this.dLat] = [0, 8, 16, 24].map((o) => v.getFloat64(o, true));
    this.w = v.getInt32(32, true);
    this.h = v.getInt32(36, true);
    const d = (this.d = new Int16Array(buf, 48, this.w * this.h));
    // Differences along each row.
    for (let r = 0; r < this.h; r++) for (let i = r * this.w + 1, e = (r + 1) * this.w; i < e; i++) d[i] += d[i - 1];
  }

  has(lat: number, lon: number): boolean {
    const x = (lon - this.west) / this.dLon, y = (this.north - lat) / this.dLat;
    return x >= 0 && y >= 0 && x <= this.w - 1.001 && y <= this.h - 1.001;
  }

  /** Between the grid's points; past its edge, the edge's height. */
  at(lat: number, lon: number): number {
    const x = Math.max(0, Math.min(this.w - 1.001, (lon - this.west) / this.dLon));
    const y = Math.max(0, Math.min(this.h - 1.001, (this.north - lat) / this.dLat));
    const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
    const d = this.d, i = y0 * this.w + x0;
    return (d[i] * (1 - fx) + d[i + 1] * fx) * (1 - fy) + (d[i + this.w] * (1 - fx) + d[i + this.w + 1] * fx) * fy;
  }
}

/** Trees and tall buildings of a piece. */
class Standing {
  readonly tall: Tall;
  private readonly west: number;
  private readonly north: number;
  private readonly dLon: number;
  private readonly dLat: number;
  private readonly w: number;
  private readonly h: number;
  private readonly bits: Uint8Array;
  private readonly heights: Uint8Array;
  /** Bits each way in a square: 2 when the trees are known by quarter squares, with the roads clear. */
  private readonly per: 1 | 2;

  constructor(buf: ArrayBuffer) {
    const v = new DataView(buf);
    [this.west, this.north, this.dLon, this.dLat] = [0, 8, 16, 24].map((o) => v.getFloat64(o, true));
    this.w = v.getInt32(32, true);
    this.h = v.getInt32(36, true);
    const n = v.getInt32(40, true), a = new Int32Array(buf, 48, n * 4);
    this.tall = {
      lon: Float64Array.from({ length: n }, (_, i) => a[i * 4] / 1e6),
      lat: Float64Array.from({ length: n }, (_, i) => a[i * 4 + 1] / 1e6),
      r: Float32Array.from({ length: n }, (_, i) => a[i * 4 + 2]),
      top: Float32Array.from({ length: n }, (_, i) => a[i * 4 + 3]),
    };
    const at = 48 + n * 16, size = this.w * this.h;
    this.per = v.getInt32(44, true) === 1 ? 2 : 1;
    const packed = Math.ceil((size * this.per ** 2) / 8);
    this.bits = new Uint8Array(buf, at, packed);
    this.heights = new Uint8Array(buf, at + packed, size);
  }

  /** null: no trees; else their height in metres (0: not known); undefined: not in this piece. */
  tree(lat: number, lon: number): number | null | undefined {
    const fx = (lon - this.west) / this.dLon, fy = (this.north - lat) / this.dLat, x = Math.floor(fx), y = Math.floor(fy), q = this.per;
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return undefined;
    const i = Math.floor(fy * q) * this.w * q + Math.floor(fx * q);
    return (this.bits[i >> 3] >> (7 - (i & 7))) & 1 ? this.heights[y * this.w + x] : null;
  }
}

/** Loads files of one kind as they are asked for, and lets go of the longest unused. */
export class PieceShelf<T> {
  private got = new Map<string, T>();
  private asked = new Map<string, { tries: number; after: number }>();
  private loading = 0;

  constructor(
    private load: (key: string) => Promise<T>,
    private keep: number,
    private arrived?: () => void,
    private now: () => number = () => performance.now(),
  ) {}

  /** The piece, if it is here (now the last one to be let go). */
  get(key: string): T | undefined {
    const t = this.got.get(key);
    if (t !== undefined) {
      this.got.delete(key);
      this.got.set(key, t);
    }
    return t;
  }

  /** Those here, without counting it as use. */
  values(): IterableIterator<T> {
    return this.got.values();
  }

  /** Ask for a piece. `failed`: three tries came to nothing (it is tried again every half minute). */
  want(key: string): "here" | "coming" | "failed" {
    if (this.get(key) !== undefined) return "here";
    const a = this.asked.get(key) ?? { tries: 0, after: 0 };
    if (this.loading < 6 && this.now() >= a.after) {
      a.after = Infinity;
      this.asked.set(key, a);
      this.loading++;
      this.load(key).then(
        (t) => {
          this.loading--;
          this.asked.delete(key);
          this.got.set(key, t);
          for (const k of this.got.keys()) {
            if (this.got.size <= this.keep) break;
            this.got.delete(k);
          }
          this.arrived?.();
        },
        () => {
          this.loading--;
          a.tries++;
          a.after = this.now() + (a.tries < 3 ? 1000 * a.tries : 30_000);
        },
      );
    }
    return a.tries >= 3 ? "failed" : "coming";
  }
}

/** Trees and buildings are wanted this near the playne (m); the trees shown reach 2.3 km. */
const NEAR_M = 5000;

export class Pieces {
  private heights: PieceShelf<HeightGrid>;
  private standing: PieceShelf<Standing>;
  private last: HeightGrid | null = null;

  constructor(
    readonly info: PiecesInfo,
    private coarse: HeightGrid,
    fetchPiece: (path: string) => Promise<ArrayBuffer>,
    onTrees?: (what: "trees" | "heights") => void,
  ) {
    // (0.7 MB a piece of heights, 1 to 3 MB of trees.)
    this.heights = new PieceShelf(async (k) => new HeightGrid(await fetchPiece(`h/${k}.gz`)), 40, () => ((this.last = null), onTrees?.("heights")));
    this.standing = new PieceShelf(async (k) => new Standing(await fetchPiece(`${info.trees ?? "t"}/${k}.gz`)), 6, () => onTrees?.("trees"));
  }

  private key(x: number, y: number): string | null {
    const { x: xs, y: ys } = this.info;
    return x < xs[0] || x > xs[1] || y < ys[0] || y > ys[1] ? null : `${x}_${y}`;
  }

  /** The best height known here now. */
  height(lat: number, lon: number): number {
    if (this.last?.has(lat, lon)) return this.last.at(lat, lon);
    for (const g of this.heights.values()) {
      if (!g.has(lat, lon)) continue;
      this.last = g;
      return g.at(lat, lon);
    }
    return this.coarse.at(lat, lon);
  }

  /** Whether a map square can be built now: small ones wait for the exact heights (big ones are far away). */
  ready(z: number, x: number, y: number): boolean {
    const f = 2 ** (z - this.info.z);
    if (f < 1) return true;
    const k = this.key(Math.floor(x / f), Math.floor(y / f));
    return !k || this.heights.want(k) !== "coming";
  }

  /** The playne is here: get the trees and tall buildings round it. */
  near(p: LatLon): void {
    const n = 2 ** this.info.z, dLat = NEAR_M / 111320, dLon = dLat / Math.cos((p.lat * Math.PI) / 180);
    const tx = (lon: number) => Math.floor(((lon + 180) / 360) * n);
    const ty = (lat: number) => Math.floor(((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * n);
    // (Its own square first.)
    for (const [a, b] of [[0, 0], [-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const k = this.key(tx(p.lon + a * dLon), ty(p.lat + b * dLat));
      if (k) this.standing.want(k);
    }
  }

  tree(lat: number, lon: number): number | null {
    for (const s of this.standing.values()) {
      const t = s.tree(lat, lon);
      if (t !== undefined && t !== null) return t;
    }
    return null;
  }

  *tall(): IterableIterator<Tall> {
    for (const s of this.standing.values()) yield s.tall;
  }
}
