// Scraps of ground hanging in the sky in Google's nearer map pieces (looseBits.ts does the far, coarse ones as they
// arrive). Owner's laptop, 28 Dec 2026, over Buffalo Mountain by Johnson City: brown cones in the sky, 35 m and more over the
// hillside. Google keeps such a cone as a map piece of its own (6 or 8 triangles and nothing else), so inside the piece
// there is nothing to compare it with; others are loose parts of a bigger piece.
//
// The question is therefore asked of everything drawn around it: a scrap touches nothing within GAP, and there is ground
// well below it. The top of a tall building, which can be a small piece of its own too, touches the part under it and stays.
//
// Finding the loose parts of a piece goes through all its corners, so a worker does it (scrapWorker.ts); what is
// left for the game's own thread is the few suspects, a moment after they are first drawn.

import type { BufferAttribute, BufferGeometry, Matrix4, Mesh, Object3D } from "three";

/** Nothing may be this near a scrap (metres). */
export const GAP = 12;
/** More triangles than this are no scrap. (150 at first: the finest version of the slab over Buffalo Mountain has 450, and stayed. Owner, 29 Dec 2026.) */
export const MAX_SCRAP_TRIS = 1500;
/** A piece with no more than this is asked about as a whole only. */
const FEW = 150;
/** Up to this many of a suspect's triangles are looked at, spread evenly: a scrap of 60 m gets a spot every few metres, well under GAP. */
const LOOK_AT = 120;
/**
 * A piece whose corners lie this near a scrap found before is a finer or coarser version of it (metres; less than GAP,
 * so it can't be the ground). A few may be further off, but none beyond FAR: the finer versions over Buffalo Mountain
 * had 98 and 99% of theirs within 9 m, the others within 12.4.
 */
const SAME = 9, FAR = 18, MOST = 0.93;
/** Pieces in more loose parts than this are woods and towns: left alone. */
const MAX_PARTS = 80;
/** Only on ground at least this high (metres above the ellipsoid), as in looseBits.ts: harbour cranes and long bridges are by the sea. */
const MIN_HEIGHT = 200;

/** Which loose part each corner belongs to (corners at the same place, to `snap`, are one). */
function partsOf(xyz: ArrayLike<number>, n: number, index: ArrayLike<number>, snap: number): Int32Array {
  // (A plain table of numbers: a Map with a text for every corner made the helper work seconds a minute.)
  const root = new Int32Array(n), at = new Int32Array(n * 3), size = 1 << Math.ceil(Math.log2(n * 2 + 2)), table = new Int32Array(size).fill(-1);
  for (let i = 0; i < n * 3; i++) at[i] = Math.round(xyz[i] / snap);
  for (let i = 0; i < n; i++) {
    const a = at[i * 3], b = at[i * 3 + 1], c = at[i * 3 + 2];
    let k = (Math.imul(a, 73856093) ^ Math.imul(b, 19349663) ^ Math.imul(c, 83492791)) & (size - 1);
    while (table[k] >= 0 && (at[table[k] * 3] !== a || at[table[k] * 3 + 1] !== b || at[table[k] * 3 + 2] !== c)) k = (k + 1) & (size - 1);
    if (table[k] < 0) table[k] = i;
    root[i] = table[k];
  }
  const find = (a: number): number => {
    while (root[a] !== a) a = root[a] = root[root[a]];
    return a;
  };
  for (let t = 0; t < index.length; t += 3) {
    const a = find(index[t]);
    root[find(index[t + 1])] = a;
    root[find(index[t + 2])] = a;
  }
  for (let i = 0; i < n; i++) root[i] = find(i);
  return root;
}

/**
 * The small loose parts of a piece that nothing else in it comes near and that hang over the rest of it: their
 * triangles. `xyz` in metres, any axes; `up`: which way is up in them. (Without ground of its own piece below it, a
 * part is left alone: of 2,800 such in a minute's flight over Tri-Cities nearly all stood on the piece next door,
 * and looking at them all kept the game busy in every frame. Owner, 28 Dec 2026: "awfully stuttery".)
 */
export function looseParts(xyz: ArrayLike<number>, index: ArrayLike<number>, up: readonly number[]): number[][] {
  const n = xyz.length / 3, part = partsOf(xyz, n, index, 0.05), tris = new Map<number, number[]>();
  for (let t = 0; t < index.length; t += 3) {
    const r = part[index[t]];
    let l = tris.get(r);
    if (!l) tris.set(r, (l = []));
    l.push(t);
  }
  if (tris.size < 2 || tris.size > MAX_PARTS) return [];
  const out: number[][] = [];
  for (const list of tris.values()) {
    if (list.length > MAX_SCRAP_TRIS) continue;
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (const t of list) for (let c = 0; c < 3; c++) for (let q = 0; q < 3; q++) {
      const v = xyz[index[t + c] * 3 + q];
      lo[q] = Math.min(lo[q], v);
      hi[q] = Math.max(hi[q], v);
    }
    // Most loose parts are trees and roofs standing on the ground: something of the piece is right beside them.
    const own = new Set(list), spots: number[] = [];
    for (const t of some(list)) for (let c = 0; c < 3; c++) spots.push(xyz[index[t + c] * 3], xyz[index[t + c] * 3 + 1], xyz[index[t + c] * 3 + 2]);
    let near = false;
    for (let t = 0; t < index.length && !near; t += 3) {
      const a = index[t] * 3, b = index[t + 1] * 3, c = index[t + 2] * 3;
      let far = a === b && b === c;
      for (let q = 0; q < 3 && !far; q++) far = Math.min(xyz[a + q], xyz[b + q], xyz[c + q]) > hi[q] + GAP || Math.max(xyz[a + q], xyz[b + q], xyz[c + q]) < lo[q] - GAP;
      if (far || own.has(t)) continue;
      for (let k = 0; k < spots.length && !near; k += 3) near = toTriangle2(spots[k], spots[k + 1], spots[k + 2], xyz, a, b, c) < GAP * GAP;
    }
    if (!near && overOwn(xyz, index, own, spots, up)) out.push(list);
  }
  return out;
}

/** At most LOOK_AT of them, evenly. */
function some(list: number[]): number[] {
  const step = Math.ceil(list.length / LOOK_AT);
  return step < 2 ? list : list.filter((_, i) => i % step === 0);
}

/** Whether at least half of these spots have some of the piece (but for the triangles `own`) straight below them. */
function overOwn(v: ArrayLike<number>, index: ArrayLike<number>, own: ReadonlySet<number>, spots: readonly number[], up: readonly number[]): boolean {
  const [ux, uy, uz] = up, l = Math.hypot(uy, ux) > 0.1 ? Math.hypot(ux, uy) : 0;
  // Two directions along the ground.
  const ax = l ? -uy / l : 1, ay = l ? ux / l : 0, az = 0, bx = uy * az - uz * ay, by = uz * ax - ux * az, bz = ux * ay - uy * ax;
  const n = spots.length / 3, p = new Float64Array(n * 3), seen = new Uint8Array(n);
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, count = 0;
  for (let i = 0; i < n; i++) {
    const x = spots[i * 3], y = spots[i * 3 + 1], z = spots[i * 3 + 2];
    p[i * 3] = x * ax + y * ay + z * az;
    p[i * 3 + 1] = x * bx + y * by + z * bz;
    p[i * 3 + 2] = x * ux + y * uy + z * uz;
    x0 = Math.min(x0, p[i * 3]), x1 = Math.max(x1, p[i * 3]), y0 = Math.min(y0, p[i * 3 + 1]), y1 = Math.max(y1, p[i * 3 + 1]);
  }
  const X = [0, 0, 0], Y = [0, 0, 0], Z = [0, 0, 0];
  for (let t = 0; t < index.length; t += 3) {
    for (let c = 0; c < 3; c++) {
      const k = index[t + c] * 3, x = v[k], y = v[k + 1], z = v[k + 2];
      X[c] = x * ax + y * ay + z * az;
      Y[c] = x * bx + y * by + z * bz;
      Z[c] = x * ux + y * uy + z * uz;
    }
    if (Math.min(...X) > x1 || Math.max(...X) < x0 || Math.min(...Y) > y1 || Math.max(...Y) < y0 || own.has(t)) continue;
    const sx = X[1] - X[0], sy = Y[1] - Y[0], wx = X[2] - X[0], wy = Y[2] - Y[0], d = sx * wy - sy * wx;
    if (Math.abs(d) < 1e-6) continue;
    for (let i = 0; i < n; i++) {
      if (seen[i]) continue;
      const px = p[i * 3] - X[0], py = p[i * 3 + 1] - Y[0], a = (px * wy - py * wx) / d, b = (sx * py - sy * px) / d;
      if (a < 0 || b < 0 || a + b > 1 || Z[0] + a * (Z[1] - Z[0]) + b * (Z[2] - Z[0]) >= p[i * 3 + 2]) continue;
      seen[i] = 1;
      if (++count * 2 >= n) return true;
    }
  }
  return false;
}

/** Shortest distance (squared) from a point to a triangle, all given as x, y, z in lists. */
function toTriangle2(x: number, y: number, z: number, v: ArrayLike<number>, a: number, b: number, c: number): number {
  const ax = v[a], ay = v[a + 1], az = v[a + 2], ux = v[b] - ax, uy = v[b + 1] - ay, uz = v[b + 2] - az, wx = v[c] - ax, wy = v[c + 1] - ay, wz = v[c + 2] - az;
  const px = x - ax, py = y - ay, pz = z - az;
  const uu = ux * ux + uy * uy + uz * uz, uw = ux * wx + uy * wy + uz * wz, ww = wx * wx + wy * wy + wz * wz, pu = px * ux + py * uy + pz * uz, pw = px * wx + py * wy + pz * wz;
  const d = uu * ww - uw * uw;
  const at = (s: number, t: number) => (px - s * ux - t * wx) ** 2 + (py - s * uy - t * wy) ** 2 + (pz - s * uz - t * wz) ** 2;
  if (d > 1e-9) {
    const s = (ww * pu - uw * pw) / d, t = (uu * pw - uw * pu) / d;
    if (s >= 0 && t >= 0 && s + t <= 1) return at(s, t);
  }
  const cut = (v: number) => Math.min(1, Math.max(0, v));
  const s = uu > 0 ? cut(pu / uu) : 0, t = ww > 0 ? cut(pw / ww) : 0, vv = uu + ww - 2 * uw, q = vv > 0 ? cut((uu - pu - uw + pw) / vv) : 0;
  return Math.min(at(s, 0), at(0, t), at(1 - q, q));
}

/** Long and flat: a bridge. */
const flat = (lo: number[], hi: number[]) => {
  const across = Math.hypot(hi[0] - lo[0], hi[1] - lo[1]);
  return across > 60 && hi[2] - lo[2] < across * 0.1;
};

/** Does it hang in the air? Shown the shapes around it one at a time. `spots`: points all over the suspect (x, y, z, ...), z up. */
export class Hanging {
  readonly lo = [Infinity, Infinity, Infinity];
  readonly hi = [-Infinity, -Infinity, -Infinity];
  private ground: Uint8Array;
  private readonly spots: readonly number[];

  constructor(spots: readonly number[], private readonly gap = GAP) {
    this.spots = spots;
    for (let i = 0; i < spots.length; i++) {
      this.lo[i % 3] = Math.min(this.lo[i % 3], spots[i]);
      this.hi[i % 3] = Math.max(this.hi[i % 3], spots[i]);
    }
    this.ground = new Uint8Array(spots.length / 3);
  }

  get bridge(): boolean {
    return flat(this.lo, this.hi);
  }

  /** Does this shape touch it? If not, it may be ground below it. `skip`: triangles to pass over; `only`: just these. */
  *touches(v: ArrayLike<number>, index: ArrayLike<number>, skip?: ReadonlySet<number>, only?: readonly number[]): Generator<void, boolean> {
    let work = 0;
    const { lo, hi, spots, ground, gap } = this, n = ground.length, count = only ? only.length : index.length / 3;
    for (let k = 0; k < count; k++) {
      // (A rest now and then: one big piece took 13 ms in a go.)
      if (++work > 6000) {
        work = 0;
        yield;
      }
      const t = only ? only[k] : k * 3, a = index[t] * 3, b = index[t + 1] * 3, c = index[t + 2] * 3;
      if (a === b && b === c) continue;
      if (Math.min(v[a], v[b], v[c]) > hi[0] + gap || Math.max(v[a], v[b], v[c]) < lo[0] - gap) continue;
      if (Math.min(v[a + 1], v[b + 1], v[c + 1]) > hi[1] + gap || Math.max(v[a + 1], v[b + 1], v[c + 1]) < lo[1] - gap) continue;
      if (skip?.has(t)) continue;
      const beside = Math.min(v[a + 2], v[b + 2], v[c + 2]) < hi[2] + gap && Math.max(v[a + 2], v[b + 2], v[c + 2]) > lo[2] - gap;
      const ux = v[b] - v[a], uy = v[b + 1] - v[a + 1], wx = v[c] - v[a], wy = v[c + 1] - v[a + 1], d = ux * wy - uy * wx;
      work += n;
      for (let i = 0; i < n; i++) {
        const x = spots[i * 3], y = spots[i * 3 + 1], z = spots[i * 3 + 2];
        if (beside && toTriangle2(x, y, z, v, a, b, c) < gap * gap) return true;
        if (ground[i] || Math.abs(d) < 1e-6) continue;
        const px = x - v[a], py = y - v[a + 1], s = (px * wy - py * wx) / d, q = (ux * py - uy * px) / d;
        if (s >= 0 && q >= 0 && s + q <= 1 && v[a + 2] + s * (v[b + 2] - v[a + 2]) + q * (v[c + 2] - v[a + 2]) < z) ground[i] = 1;
      }
    }
    return false;
  }

  /** Once everything around was shown: ground under at least half of it (holes are common). None at all: the map around it isn't there yet, or this IS the ground. */
  get overGround(): boolean {
    let seen = 0;
    for (const g of this.ground) seen += g;
    return this.ground.length > 0 && seen * 2 >= this.ground.length;
  }
}

type Tile = { geometricError: number };
type Tiles = { visibleTiles: Set<Tile>; addEventListener(n: string, f: (e: never) => void): void; forEachLoadedModel(f: (scene: Object3D, tile: Tile) => void): void };
interface Suspect {
  tile: Tile;
  mesh: Mesh;
  /** Its triangles (first numbers in the piece's list), or null: the whole piece. */
  tris: number[] | null;
  /** Taken out. */
  out?: boolean;
  tries: number;
  due: number;
  /** Next to a scrap found before: likely the rest of it. */
  near?: boolean;
  /** Reaches far for a scrap. */
  wide?: boolean;
}

/** A scrap may be cut up by the edges between pieces, into this many at most: more suspects in a row are a tower, a bridge or the ground. */
const MAX_TOGETHER = 4;
/**
 * When a suspect is looked at after it is first seen drawn (ms); the map around it may still be on its way, so more
 * than once. At once the first time: pieces fade in, so nothing is seen of it yet. (After 0.4 s at first: every finer
 * version of a scrap showed for a second or more on the way in. Owner, 29 Dec 2026.)
 */
const WHEN = [0, 400, 1500, 4000, 9000];
/** Scraps remembered. */
const MAX_FOUND = 300;

/** A piece of its own with more triangles than most scraps: nearly always ground, so it waits for the others and gets two looks. */
const big = (s: Suspect): boolean => !s.tris && !s.near && s.mesh.geometry.index!.count / 3 > FEW;

/**
 * How clear of everything it must be (metres). A big piece of its own could be a hilltop that the coarser map beside it
 * has lower down, so it must be clear by as much as the map may be wrong there. (The slab's own parts: 30 m and more.)
 */
const clear = (s: Suspect): number => (!s.tris && (s.wide || s.mesh.geometry.index!.count / 3 > FEW) ? Math.max(GAP, s.tile.geometricError) : GAP);
/** The rest of a scrap found before: up to this much of a frame (ms), a few frames long. */
const NEAR_MS = 3;
/** Reach of a piece (metres) that counts as wide, and one no scrap has (the first pieces of all are whole continents). */
const WIDE = 60, FAR_TOO_WIDE = 250;

/** Takes the scraps out of a map. `look` once a frame: nearly always nothing to do. */
export class ScrapCleaner {
  private meshes = new Map<Tile, Mesh[]>();
  /** Still to be looked at. */
  private suspects: Suspect[] = [];
  /** Every suspect of each piece, also those looked at. */
  private known = new Map<Mesh, Suspect[]>();
  private asked = new Map<number, { tile: Tile; mesh: Mesh }>();
  /** Pieces the worker hasn't had yet: one a frame, once they are drawn. */
  private toAsk = new Map<Mesh, Tile>();
  private id = 0;
  /** The suspect being looked at, a few pieces around it per frame. */
  private now: { s: Suspect; steps: Generator<void, Suspect[] | null> } | null = null;
  private worker: Worker | null = null;
  /** Where scraps were found: a middle, how far they reach, and spots all over them (Earth-centred metres). */
  private found: { x: number; y: number; z: number; r: number; spots: Float64Array }[] = [];
  /** Taken out so far. */
  gone = 0;

  constructor(private readonly tiles: Tiles, makeWorker: () => Worker | null) {
    try {
      this.worker = makeWorker();
    } catch {
      this.worker = null;
    }
    if (this.worker) {
      this.worker.onmessage = (e: MessageEvent<{ id: number; parts: number[][] }>) => {
        const a = this.asked.get(e.data.id);
        this.asked.delete(e.data.id);
        if (a && this.meshes.has(a.tile)) for (const tris of e.data.parts) if (!this.again(a.mesh, tris)) this.suspect({ ...a, tris, tries: 0, due: 0 });
      };
      // (Can't start: only the pieces that are scraps as a whole are found then.)
      this.worker.onerror = () => {
        this.worker = null;
        this.asked.clear();
        this.toAsk.clear();
      };
    }
    tiles.addEventListener("load-model", ((e: { scene: Object3D; tile: Tile }) => this.add(e.scene, e.tile)) as never);
    tiles.addEventListener("dispose-model", ((e: { tile: Tile }) => this.remove(e.tile)) as never);
  }

  private suspect(s: Suspect): void {
    if (s.tris || big(s)) this.suspects.push(s);
    else this.suspects.unshift(s);
    const l = this.known.get(s.mesh);
    if (l) l.push(s);
    else this.known.set(s.mesh, [s]);
  }

  private add(scene: Object3D, tile: Tile): void {
    const all: Mesh[] = [];
    this.meshes.set(tile, all);
    scene.updateMatrixWorld(true);
    scene.traverse((o) => {
      const m = o as Mesh, g = m.geometry as BufferGeometry | undefined, p = g?.attributes.position as BufferAttribute | undefined, ix = g?.index;
      if (!m.isMesh || !p || !ix) return;
      all.push(m);
      if (heightOf(m) < MIN_HEIGHT) return;
      // (The small ones first in the line: these are the ones the owner saw, and there are few.)
      const [x, y, z, r] = this.ball(m);
      if (ix.count / 3 <= MAX_SCRAP_TRIS && r < FAR_TOO_WIDE) {
        if (this.again(m, null)) return;
        const near = r < 100 && this.found.some((f) => Math.hypot(f.x - x, f.y - y, f.z - z) < f.r + r + GAP);
        this.suspect({ tile, mesh: m, tris: null, tries: 0, due: 0, near, wide: r > WIDE });
      }
      // (A middling one may be a scrap itself or have one in it.)
      if (ix.count / 3 > FEW && this.worker && !(p as unknown as { isInterleavedBufferAttribute?: boolean }).isInterleavedBufferAttribute) this.toAsk.set(m, tile);
    });
  }

  /** The middle and reach of a piece (Earth-centred metres). */
  private ball(m: Mesh): [number, number, number, number] {
    const g = m.geometry, e = m.matrixWorld.elements;
    if (!g.boundingSphere) g.computeBoundingSphere();
    const c = g.boundingSphere!.center;
    return [e[0] * c.x + e[4] * c.y + e[8] * c.z + e[12], e[1] * c.x + e[5] * c.y + e[9] * c.z + e[13], e[2] * c.x + e[6] * c.y + e[10] * c.z + e[14], g.boundingSphere!.radius * m.matrixWorld.getMaxScaleOnAxis()];
  }

  /** Another version of a scrap found before? Then it is out before it is ever drawn. */
  private again(m: Mesh, tris: number[] | null): boolean {
    if (!this.found.length) return false;
    const g = m.geometry, p = g.attributes.position as BufferAttribute, ix = g.index!, e = m.matrixWorld.elements;
    const [x, y, z, r] = this.ball(m);
    const close = this.found.filter((f) => Math.hypot(f.x - x, f.y - y, f.z - z) < f.r + r + FAR);
    if (!close.length) return false;
    const list = some(tris ?? Array.from({ length: Math.floor(ix.count / 3) }, (_, t) => t * 3));
    let real = 0, off = 0;
    for (const t of list) {
      const i0 = ix.getX(t), i1 = ix.getX(t + 1), i2 = ix.getX(t + 2);
      if (i0 === i1 && i1 === i2) continue;
      real++;
      for (const i of [i0, i1, i2]) {
        const a = p.getX(i), b = p.getY(i), d = p.getZ(i);
        const vx = e[0] * a + e[4] * b + e[8] * d + e[12], vy = e[1] * a + e[5] * b + e[9] * d + e[13], vz = e[2] * a + e[6] * b + e[10] * d + e[14];
        let d2 = Infinity;
        for (const f of close) for (let k = 0; k < f.spots.length && d2 >= SAME * SAME; k += 3) d2 = Math.min(d2, (f.spots[k] - vx) ** 2 + (f.spots[k + 1] - vy) ** 2 + (f.spots[k + 2] - vz) ** 2);
        if (d2 >= FAR * FAR) return false;
        if (d2 >= SAME * SAME) off++;
      }
    }
    if (!real || off > real * 3 * (1 - MOST)) return false;
    takeOut(m, tris);
    this.gone++;
    return true;
  }

  /** Remembers a scrap's shape: spots at most a few metres apart all over it. */
  private remember(s: Suspect): void {
    const g = s.mesh.geometry, p = g.attributes.position as BufferAttribute, ix = g.index!, e = s.mesh.matrixWorld.elements, spots: number[] = [];
    const at = (i: number) => {
      const a = p.getX(i), b = p.getY(i), c = p.getZ(i);
      return [e[0] * a + e[4] * b + e[8] * c + e[12], e[1] * a + e[5] * b + e[9] * c + e[13], e[2] * a + e[6] * b + e[10] * c + e[14]];
    };
    for (const t of some(s.tris ?? Array.from({ length: Math.floor(ix.count / 3) }, (_, q) => q * 3))) {
      const a = at(ix.getX(t)), b = at(ix.getX(t + 1)), c = at(ix.getX(t + 2));
      const n = Math.min(6, Math.max(1, Math.ceil(Math.max(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), Math.hypot(a[0] - c[0], a[1] - c[1], a[2] - c[2]), Math.hypot(b[0] - c[0], b[1] - c[1], b[2] - c[2])) / 5)));
      for (let i = 0; i <= n; i++) for (let j = 0; i + j <= n; j++) for (let q = 0; q < 3; q++) spots.push(a[q] + ((b[q] - a[q]) * i + (c[q] - a[q]) * j) / n);
    }
    let x = 0, y = 0, z = 0, r = 0;
    const n = spots.length / 3;
    for (let k = 0; k < spots.length; k += 3) (x += spots[k] / n), (y += spots[k + 1] / n), (z += spots[k + 2] / n);
    for (let k = 0; k < spots.length; k += 3) r = Math.max(r, Math.hypot(spots[k] - x, spots[k + 1] - y, spots[k + 2] - z));
    this.found.push({ x, y, z, r, spots: Float64Array.from(spots) });
    if (this.found.length > MAX_FOUND) this.found.shift();
  }

  /** Sends the worker the next piece that is on the screen. */
  private ask(): void {
    if (this.asked.size > 1) return;
    let n = 0;
    for (const [mesh, tile] of this.toAsk) {
      if (++n > 40) return;
      this.toAsk.delete(mesh);
      if (!this.tiles.visibleTiles.has(tile)) {
        this.toAsk.set(mesh, tile); // (to the end of the line)
        continue;
      }
      const g = mesh.geometry, p = g.attributes.position as BufferAttribute, e = mesh.matrixWorld.elements, s = mesh.matrixWorld.getMaxScaleOnAxis(), id = ++this.id;
      const xyz = p.array.slice(), index = g.index!.array.slice();
      const a = p.getX(0), b = p.getY(0), c = p.getZ(0), w = [0, 1, 2].map((k) => e[k] * a + e[k + 4] * b + e[k + 8] * c + e[k + 12]), r = Math.hypot(w[0], w[1], w[2]);
      const up = [0, 4, 8].map((k) => (e[k] * w[0] + e[k + 1] * w[1] + e[k + 2] * w[2]) / (r * s));
      this.asked.set(id, { tile, mesh });
      this.worker!.postMessage({ id, xyz, index, up, scale: p.normalized ? s / (p.array instanceof Int16Array ? 32767 : p.array instanceof Uint16Array ? 65535 : 1) : s }, [xyz.buffer, index.buffer]);
      return;
    }
  }

  private remove(tile: Tile): void {
    for (const m of this.meshes.get(tile) ?? []) {
      this.known.delete(m);
      this.toAsk.delete(m);
    }
    this.meshes.delete(tile);
    if (this.now?.s.tile === tile) this.now = null;
    if (this.suspects.some((s) => s.tile === tile)) this.suspects = this.suspects.filter((s) => s.tile !== tile);
  }

  /** For up to `ms` of a frame; `soon` for a small piece just fading in (10 ms of work for a big slab: gone in a fifth of a second instead of one or more). */
  look(now: number, ms = 0.3, soon = Math.max(ms, 1.2)): void {
    if (this.worker && this.toAsk.size) this.ask();
    if (!this.suspects.length) return;
    const start = performance.now();
    do {
      this.now ??= this.next(now);
      if (!this.now) return;
      const { s, steps } = this.now, step = steps.next();
      if (!step.done) continue;
      this.now = null;
      for (const x of step.value ?? []) {
        this.remember(x);
        takeOut(x.mesh, x.tris);
        x.out = true;
        this.gone++;
      }
      if (step.value || ++s.tries >= (big(s) ? 2 : WHEN.length)) this.suspects = this.suspects.filter((x) => !x.out && x !== s);
      else s.due = now + WHEN[s.tries];
    } while (performance.now() - start < this.share(ms, soon));
  }

  private share(ms: number, soon: number): number {
    const s = this.now?.s;
    return !s || s.tries || s.tris || big(s) ? ms : s.near ? Math.max(soon, NEAR_MS) : soon;
  }

  private next(now: number): ScrapCleaner["now"] {
    // The rest of a scrap found before goes first, then small pieces just fading in, then all others.
    let small: Suspect | null = null, later: Suspect | null = null;
    for (const s of this.suspects) {
      if (!this.tiles.visibleTiles.has(s.tile)) {
        s.due = 0;
        continue;
      }
      if (!s.due) s.due = now + WHEN[s.tries];
      if (now < s.due) continue;
      if (!s.tries && s.near) return { s, steps: this.check(s) };
      if (!s.tries && !big(s)) small ??= s;
      else later ??= s;
    }
    const s = small ?? later;
    return s && { s, steps: this.check(s) };
  }

  /** The suspect and whatever hangs with it, or null when it stays. */
  private *check(first: Suspect): Generator<void, Suspect[] | null> {
    const g0 = first.mesh.geometry, at = frameOf(first.mesh.matrixWorld.elements, g0.attributes.position as BufferAttribute, g0.index!.getX(first.tris?.[0] ?? 0));
    const all = [first], lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    let tris = 0, over = false;
    for (let k = 0; k < all.length; k++) {
      const s = all[k], ix = s.mesh.geometry.index!, own = cornersIn(at, s.mesh);
      const list = s.tris ?? Array.from({ length: Math.floor(ix.count / 3) }, (_, t) => t * 3);
      const spots: number[] = [];
      for (const t of some(list)) {
        const a = ix.getX(t) * 3, b = ix.getX(t + 1) * 3, c = ix.getX(t + 2) * 3;
        if (a === b && b === c) continue;
        spots.push(own[a], own[a + 1], own[a + 2], own[b], own[b + 1], own[b + 2], own[c], own[c + 1], own[c + 2]);
        spots.push((own[a] + own[b] + own[c]) / 3, (own[a + 1] + own[b + 1] + own[c + 1]) / 3, (own[a + 2] + own[b + 2] + own[c + 2]) / 3);
      }
      tris += list.length;
      const hang = new Hanging(spots, clear(s));
      for (let q = 0; q < 3; q++) {
        lo[q] = Math.min(lo[q], hang.lo[q]);
        hi[q] = Math.max(hi[q], hang.hi[q]);
      }
      if (!spots.length || tris > MAX_SCRAP_TRIS || hang.bridge || flat(lo, hi)) return null;
      // (A whole piece has nothing beside it in its own.)
      for (const m of [...(s.tris ? [s.mesh] : []), ...(yield* this.around(s, at, hang))]) {
        const v = m === s.mesh ? own : cornersIn(at, m), index = m.geometry.index!.array, others = this.known.get(m) ?? [];
        const whole = others.find((o) => !o.tris && !o.out), parts = others.filter((o) => o.tris);
        // What it touches is ground, unless it is a suspect too.
        if ((!whole || !all.includes(whole)) && (yield* hang.touches(v, index, parts.length ? new Set(parts.flatMap((o) => o.tris!)) : undefined))) {
          if (!whole) return null;
          all.push(whole);
        }
        for (const o of parts) {
          if (o.out || all.includes(o) || (whole && all.includes(whole))) continue;
          if (yield* hang.touches(v, index, undefined, o.tris!)) all.push(o);
        }
        if (all.length > MAX_TOGETHER) return null;
        yield;
      }
      over ||= hang.overGround;
    }
    return over ? all : null;
  }

  /** The drawn pieces near a suspect. */
  private *around(s: Suspect, at: Frame, hang: Hanging): Generator<void, Mesh[]> {
    const cx = (hang.lo[0] + hang.hi[0]) / 2, cy = (hang.lo[1] + hang.hi[1]) / 2, cz = (hang.lo[2] + hang.hi[2]) / 2, r = Math.hypot(hang.hi[0] - cx, hang.hi[1] - cy) + clear(s), out: { m: Mesh; d: number }[] = [];
    const nx = -at.uz * at.ey, ny = at.uz * at.ex, nz = at.ux * at.ey - at.uy * at.ex;
    for (const tile of this.tiles.visibleTiles) {
      // (Not much coarser ones: those are far off the real ground.)
      if (tile.geometricError > Math.max(64, s.tile.geometricError * 4)) continue;
      for (const m of this.meshes.get(tile) ?? []) {
        if (m === s.mesh) continue;
        const g = m.geometry;
        if (!g.boundingSphere) {
          g.computeBoundingSphere();
          yield;
        }
        const c = g.boundingSphere!.center, w = m.matrixWorld.elements;
        const x = w[0] * c.x + w[4] * c.y + w[8] * c.z + w[12] - at.x, y = w[1] * c.x + w[5] * c.y + w[9] * c.z + w[13] - at.y, z = w[2] * c.x + w[6] * c.y + w[10] * c.z + w[14] - at.z;
        const e = x * at.ex + y * at.ey - cx, n = x * nx + y * ny + z * nz - cy, size = g.boundingSphere!.radius * m.matrixWorld.getMaxScaleOnAxis();
        if (Math.hypot(e, n) < size + r) out.push({ m, d: Math.hypot(e, n, x * at.ux + y * at.uy + z * at.uz - cz) - size });
      }
    }
    // The nearest first: most suspects touch one of those, and that is that.
    return out.sort((a, b) => a.d - b.d).map((o) => o.m);
  }

  destroy(): void {
    this.worker?.terminate();
    this.worker = null;
    this.asked.clear();
    this.toAsk.clear();
    this.suspects = [];
    this.meshes.clear();
    this.known.clear();
    this.now = null;
  }
}

/** Metres above the ellipsoid (to within metres) of a piece's first corner; -Infinity if it isn't on the Earth. */
function heightOf(m: Mesh): number {
  const p = m.geometry.attributes.position as BufferAttribute, e = m.matrixWorld.elements, a = p.getX(0), b = p.getY(0), c = p.getZ(0);
  const x = e[0] * a + e[4] * b + e[8] * c + e[12], y = e[1] * a + e[5] * b + e[9] * c + e[13], z = e[2] * a + e[6] * b + e[10] * c + e[14], r = Math.hypot(x, y, z);
  return r > 1e6 ? r - 6_378_137 * (1 - (z / r) ** 2 / 298.257) : -Infinity;
}

interface Frame { x: number; y: number; z: number; ux: number; uy: number; uz: number; ex: number; ey: number }
/** East, north and up at one corner of a piece. */
function frameOf(e: Matrix4["elements"], p: BufferAttribute, i: number): Frame {
  const a = p.getX(i), b = p.getY(i), c = p.getZ(i);
  const x = e[0] * a + e[4] * b + e[8] * c + e[12], y = e[1] * a + e[5] * b + e[9] * c + e[13], z = e[2] * a + e[6] * b + e[10] * c + e[14], r = Math.hypot(x, y, z), f = Math.hypot(x, y) || 1;
  return { x, y, z, ux: x / r, uy: y / r, uz: z / r, ex: -y / f, ey: x / f };
}
/** A piece's corners as metres east, north and up of there. */
function cornersIn(at: Frame, m: Mesh): Float32Array {
  const p = m.geometry.attributes.position as BufferAttribute, e = m.matrixWorld.elements, out = new Float32Array(p.count * 3);
  const { ux, uy, uz, ex, ey } = at, nx = -uz * ey, ny = uz * ex, nz = ux * ey - uy * ex;
  for (let i = 0; i < p.count; i++) {
    const a = p.getX(i), b = p.getY(i), c = p.getZ(i);
    const x = e[0] * a + e[4] * b + e[8] * c + e[12] - at.x, y = e[1] * a + e[5] * b + e[9] * c + e[13] - at.y, z = e[2] * a + e[6] * b + e[10] * c + e[14] - at.z;
    out[i * 3] = x * ex + y * ey;
    out[i * 3 + 1] = x * nx + y * ny + z * nz;
    out[i * 3 + 2] = x * ux + y * uy + z * uz;
  }
  return out;
}

/** Leaves triangles out of a piece: they become empty ones, for the drawing and for whatever reads the list (the ground's rays). */
function takeOut(m: Mesh, tris: number[] | null): void {
  const ix = m.geometry.index!, a = ix.array as Uint16Array | Uint32Array;
  if (!tris) a.fill(a[0]);
  else for (const t of tris) a[t] = a[t + 1] = a[t + 2] = a[0];
  ix.needsUpdate = true;
}
