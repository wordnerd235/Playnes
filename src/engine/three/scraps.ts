// Scraps of ground hanging in the sky in Google's nearer map pieces (looseBits.ts does the far, coarse ones as they
// arrive). Owner's laptop, 28 Dec 2026, over Buffalo Mountain by Johnson City: brown cones in the sky, 35 m and more over the
// hillside. Google keeps such a cone as a map piece of its own (6 or 8 triangles and nothing else), so inside the piece
// there is nothing to compare it with; others are loose parts of a bigger piece.
//
// The question is therefore asked of everything drawn around it: a scrap touches nothing within GAP, and there is ground
// well below it. The top of a tall building, which can be a small piece of its own too, touches the part under it and stays.
//
// All of it is done by a helper beside the game (scrapWorker.ts), which has its own copy of the pieces on the screen; the
// game's side is scrapCleaner.ts. (Until 29 Dec 2026 the game did the looking itself, a third of a millisecond a frame. At
// an F-16's speed on Sharpest far more pieces came in than that could get through: 200 suspects in line, and
// the scraps stayed in the owner's sky although every still picture of the same place was clean.)

/** Nothing may be this near a scrap (metres). */
export const GAP = 12;
/**
 * A loose part this far from the rest of its piece (metres) is asked about wherever it is. (Owner's laptop, 29 Dec 2026, on
 * Sharpest: a strip in the sky was cut over three pieces, two of its shreds only a third over their own piece's ground.
 * Those were never asked about, and so held the third in place.)
 */
const WELL_CLEAR = 30;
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
export const MIN_HEIGHT = 200;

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
    const within = (gap: number): boolean => {
      for (let t = 0; t < index.length; t += 3) {
        const a = index[t] * 3, b = index[t + 1] * 3, c = index[t + 2] * 3;
        let far = a === b && b === c;
        for (let q = 0; q < 3 && !far; q++) far = Math.min(xyz[a + q], xyz[b + q], xyz[c + q]) > hi[q] + gap || Math.max(xyz[a + q], xyz[b + q], xyz[c + q]) < lo[q] - gap;
        if (far || own.has(t)) continue;
        for (let k = 0; k < spots.length; k += 3) if (toTriangle2(spots[k], spots[k + 1], spots[k + 2], xyz, a, b, c) < gap * gap) return true;
      }
      return false;
    };
    if (!within(GAP) && (overOwn(xyz, index, own, spots, up) || !within(WELL_CLEAR))) out.push(list);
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
  touches(v: ArrayLike<number>, index: ArrayLike<number>, skip?: ReadonlySet<number>, only?: readonly number[]): boolean {
    const { lo, hi, spots, ground, gap } = this, n = ground.length, count = only ? only.length : index.length / 3;
    for (let k = 0; k < count; k++) {
      const t = only ? only[k] : k * 3, a = index[t] * 3, b = index[t + 1] * 3, c = index[t + 2] * 3;
      if (a === b && b === c) continue;
      if (Math.min(v[a], v[b], v[c]) > hi[0] + gap || Math.max(v[a], v[b], v[c]) < lo[0] - gap) continue;
      if (Math.min(v[a + 1], v[b + 1], v[c + 1]) > hi[1] + gap || Math.max(v[a + 1], v[b + 1], v[c + 1]) < lo[1] - gap) continue;
      if (skip?.has(t)) continue;
      const beside = Math.min(v[a + 2], v[b + 2], v[c + 2]) < hi[2] + gap && Math.max(v[a + 2], v[b + 2], v[c + 2]) > lo[2] - gap;
      const ux = v[b] - v[a], uy = v[b + 1] - v[a + 1], wx = v[c] - v[a], wy = v[c + 1] - v[a + 1], d = ux * wy - uy * wx;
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

/** A map piece as the helper gets it. */
export interface PieceIn {
  id: number;
  /** How far off the real ground it may be (metres). */
  err: number;
  /** Corners in the piece's own axes, to be multiplied by `scale`, and where they go (a 4 by 4 matrix, columns first): Earth-centred metres. */
  xyz: ArrayLike<number>;
  scale: number;
  at: readonly number[];
  index: ArrayLike<number>;
}
interface Piece {
  id: number;
  err: number;
  /** Corners: metres east, north and up of the frame's middle. */
  v: Float32Array;
  index: Uint32Array;
  lo: number[];
  hi: number[];
  shown: boolean;
  /** Every suspect of it, also those looked at. */
  known: Suspect[];
}
interface Suspect {
  p: Piece;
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
const MAX_TOGETHER = 6;
/**
 * When a suspect is looked at after it is first drawn (ms); the map around it may still be on its way, so more than
 * once. At once the first time: pieces fade in, so nothing is seen of it yet.
 */
const WHEN = [0, 400, 1500, 4000, 9000];
/** Scraps remembered. */
const MAX_FOUND = 300;
/** The flat axes are good this far around (metres). */
const FRAME_REACH = 50_000;

/** A piece of its own with more triangles than most scraps: nearly always ground, so it waits for the others and gets two looks. */
const big = (s: Suspect): boolean => !s.tris && !s.near && s.p.index.length / 3 > FEW;

/**
 * How clear of everything it must be (metres). A big piece of its own could be a hilltop that the coarser map beside it
 * has lower down, so it must be clear by as much as the map may be wrong there. (The slab's own parts: 30 m and more.)
 */
const clear = (s: Suspect): number => (!s.tris && (s.wide || s.p.index.length / 3 > FEW) ? Math.max(GAP, s.p.err) : GAP);
/** Reach of a piece (metres) that counts as wide, and one no scrap has (the first pieces of all are whole continents). */
const WIDE = 60, FAR_TOO_WIDE = 250;

const reach = (p: { lo: number[]; hi: number[] }): number => Math.hypot(p.hi[0] - p.lo[0], p.hi[1] - p.lo[1], p.hi[2] - p.lo[2]) / 2;
const boxOf = (v: ArrayLike<number>): { lo: number[]; hi: number[] } => {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < v.length; i++) (lo[i % 3] = Math.min(lo[i % 3], v[i])), (hi[i % 3] = Math.max(hi[i % 3], v[i]));
  return { lo, hi };
};
const apart = (a: { lo: number[]; hi: number[] }, b: { lo: number[]; hi: number[] }, gap: number, axes = 3): boolean => {
  for (let q = 0; q < axes; q++) if (a.lo[q] > b.hi[q] + gap || a.hi[q] < b.lo[q] - gap) return true;
  return false;
};

/** Flat axes at a spot on the Earth: its place, and east, north and up. */
type Axes = { o: number[]; m: number[] };
function axesAt(x: number, y: number, z: number): Axes {
  const r = Math.hypot(x, y, z), f = Math.hypot(x, y) || 1, ux = x / r, uy = y / r, uz = z / r, ex = -y / f, ey = x / f;
  return { o: [x, y, z], m: [ex, ey, 0, -uz * ey, uz * ex, ux * ey - uy * ex, ux, uy, uz] };
}

/** Finds the scraps among the pieces it is told of. `out` is called for each: take these triangles (or all) out of that piece. */
export class ScrapFinder {
  private pieces = new Map<number, Piece>();
  /** Not gone through yet. */
  private fresh: Piece[] = [];
  /** Still to be looked at. */
  private suspects: Suspect[] = [];
  /** Where scraps were found: how far they reach, and spots all over them. */
  private found: { lo: number[]; hi: number[]; spots: number[] }[] = [];
  private axes: Axes | null = null;

  constructor(private readonly out: (id: number, tris: number[] | null) => void) {}

  get waiting(): number {
    return this.fresh.length + this.suspects.length;
  }

  add(q: PieceIn, shown = true): void {
    this.drop(q.id);
    const n = q.xyz.length / 3, e = q.at, s = q.scale;
    if (!n) return;
    const place = (i: number, k: number) => (e[k] * q.xyz[i * 3] + e[k + 4] * q.xyz[i * 3 + 1] + e[k + 8] * q.xyz[i * 3 + 2]) * s + e[k + 12];
    const x0 = place(0, 0), y0 = place(0, 1), z0 = place(0, 2);
    if (!this.axes || Math.hypot(x0 - this.axes.o[0], y0 - this.axes.o[1], z0 - this.axes.o[2]) > FRAME_REACH) this.move(axesAt(x0, y0, z0));
    const { o, m } = this.axes!, v = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const x = place(i, 0) - o[0], y = place(i, 1) - o[1], z = place(i, 2) - o[2];
      for (let k = 0; k < 3; k++) v[i * 3 + k] = m[k * 3] * x + m[k * 3 + 1] * y + m[k * 3 + 2] * z;
    }
    const p: Piece = { id: q.id, err: q.err, v, index: Uint32Array.from(q.index), ...boxOf(v), shown, known: [] };
    this.pieces.set(p.id, p);
    // Height above the ellipsoid, to within metres.
    const r = Math.hypot(x0, y0, z0);
    if (r > 1e6 && r - 6_378_137 * (1 - (z0 / r) ** 2 / 298.257) >= MIN_HEIGHT) this.fresh.push(p);
  }

  show(id: number, on: boolean): void {
    const p = this.pieces.get(id);
    if (!p) return;
    p.shown = on;
    if (!on) for (const s of p.known) s.due = 0;
  }

  drop(id: number): void {
    const p = this.pieces.get(id);
    if (!p) return;
    this.pieces.delete(id);
    this.fresh = this.fresh.filter((q) => q !== p);
    if (p.known.length) this.suspects = this.suspects.filter((s) => s.p !== p);
  }

  /** Far from where it began: all to new axes, or forgotten where nothing is left to compare. */
  private move(to: Axes): void {
    const from = this.axes;
    this.axes = to;
    if (!from) return;
    const turn = (v: { [i: number]: number; length: number }) => {
      const f = from.m, t = to.m;
      for (let i = 0; i < v.length; i += 3) {
        const [a, b, c] = [v[i], v[i + 1], v[i + 2]];
        const x = f[0] * a + f[3] * b + f[6] * c + from.o[0] - to.o[0], y = f[1] * a + f[4] * b + f[7] * c + from.o[1] - to.o[1], z = f[2] * a + f[5] * b + f[8] * c + from.o[2] - to.o[2];
        for (let k = 0; k < 3; k++) v[i + k] = t[k * 3] * x + t[k * 3 + 1] * y + t[k * 3 + 2] * z;
      }
    };
    for (const p of this.pieces.values()) turn(p.v), Object.assign(p, boxOf(p.v));
    for (const f of this.found) turn(f.spots), Object.assign(f, boxOf(f.spots));
  }

  /** Works until `stop` says so. Returns how long there is nothing to do (ms): 0 when it isn't through, Infinity when it is. */
  work(now: number, stop: () => boolean = () => false): number {
    for (;;) {
      let s: Suspect | null = null;
      // New pieces first: the ones beside a scrap found before, then as they came. Then the suspects.
      if (this.fresh.length) {
        const k = Math.max(0, this.fresh.findIndex((p) => this.beside(p)));
        this.open(this.fresh.splice(k, 1)[0]);
      } else if ((s = this.next(now))) this.look(s, now);
      else break;
      if (stop()) return 0;
    }
    let wait = Infinity;
    for (const s of this.suspects) if (s.p.shown) wait = Math.min(wait, Math.max(0, s.due - now));
    return wait;
  }

  private beside(b: { lo: number[]; hi: number[] }): boolean {
    return this.found.some((f) => !apart(f, b, GAP));
  }

  /** A new piece: is it, or is there in it, something to look at? */
  private open(p: Piece): void {
    const n = p.index.length / 3, r = reach(p);
    const suspect = (tris: number[] | null, box: { lo: number[]; hi: number[] }) => {
      const s: Suspect = { p, tris, tries: 0, due: 0, near: r < 250 && this.beside(box), wide: !tris && r > WIDE };
      p.known.push(s);
      this.suspects.push(s);
    };
    if (n <= MAX_SCRAP_TRIS && r < FAR_TOO_WIDE) {
      if (this.again(p, null)) return;
      suspect(null, p);
    }
    // (A middling one may be a scrap itself or have one in it.)
    if (n > FEW)
      for (const tris of looseParts(p.v, p.index, [0, 0, 1])) {
        if (this.again(p, tris)) continue;
        suspect(tris, boxOf(tris.flatMap((t) => [0, 1, 2].flatMap((c) => [0, 1, 2].map((q) => p.v[p.index[t + c] * 3 + q])))));
      }
  }

  private next(now: number): Suspect | null {
    // The rest of a scrap found before goes first, then small ones just drawn, then all others.
    let small: Suspect | null = null, later: Suspect | null = null;
    for (const s of this.suspects) {
      if (!s.p.shown) continue;
      if (!s.due) s.due = now + WHEN[s.tries];
      if (now < s.due) continue;
      if (!s.tries && s.near) return s;
      if (!s.tries && !big(s)) small ??= s;
      else later ??= s;
    }
    return small ?? later;
  }

  private look(s: Suspect, now: number): void {
    const all = this.check(s);
    for (const x of all ?? []) {
      this.remember(x);
      this.takeOut(x.p, x.tris);
      x.out = true;
    }
    if (all) {
      this.suspects = this.suspects.filter((x) => !x.out);
      // What is beside it is likely the rest of it.
      for (const x of this.suspects) if (!x.near && reach(x.p) < 250 && this.beside(x.p)) (x.near = true), (x.tries = 0), (x.due = 0);
    } else if (++s.tries >= (big(s) ? 2 : WHEN.length)) this.suspects = this.suspects.filter((x) => x !== s);
    else s.due = now + WHEN[s.tries];
  }

  private takeOut(p: Piece, tris: number[] | null): void {
    if (tris) for (const t of tris) p.index[t] = p.index[t + 1] = p.index[t + 2] = p.index[0];
    else p.index.fill(p.index[0]);
    this.out(p.id, tris);
  }

  /** Another version of a scrap found before? Then it is out at once. */
  private again(p: Piece, tris: number[] | null): boolean {
    const close = this.found.filter((f) => !apart(f, p, FAR));
    if (!close.length) return false;
    let real = 0, off = 0;
    for (const t of some(tris ?? Array.from({ length: Math.floor(p.index.length / 3) }, (_, k) => k * 3))) {
      const i = [p.index[t] * 3, p.index[t + 1] * 3, p.index[t + 2] * 3];
      if (i[0] === i[1] && i[1] === i[2]) continue;
      real++;
      for (const k of i) {
        let d2 = Infinity;
        for (const f of close) for (let q = 0; q < f.spots.length && d2 >= SAME * SAME; q += 3) d2 = Math.min(d2, (f.spots[q] - p.v[k]) ** 2 + (f.spots[q + 1] - p.v[k + 1]) ** 2 + (f.spots[q + 2] - p.v[k + 2]) ** 2);
        if (d2 >= FAR * FAR) return false;
        if (d2 >= SAME * SAME) off++;
      }
    }
    if (!real || off > real * 3 * (1 - MOST)) return false;
    this.takeOut(p, tris);
    return true;
  }

  /** Remembers a scrap's shape: spots at most a few metres apart all over it. */
  private remember(s: Suspect): void {
    const { v, index } = s.p, spots: number[] = [];
    for (const t of some(s.tris ?? Array.from({ length: Math.floor(index.length / 3) }, (_, q) => q * 3))) {
      const [a, b, c] = [0, 1, 2].map((k) => [0, 1, 2].map((q) => v[index[t + k] * 3 + q]));
      const n = Math.min(6, Math.max(1, Math.ceil(Math.max(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), Math.hypot(a[0] - c[0], a[1] - c[1], a[2] - c[2]), Math.hypot(b[0] - c[0], b[1] - c[1], b[2] - c[2])) / 5)));
      for (let i = 0; i <= n; i++) for (let j = 0; i + j <= n; j++) for (let q = 0; q < 3; q++) spots.push(a[q] + ((b[q] - a[q]) * i + (c[q] - a[q]) * j) / n);
    }
    this.found.push({ ...boxOf(spots), spots });
    if (this.found.length > MAX_FOUND) this.found.shift();
  }

  /** The suspect and whatever hangs with it, or null when it stays. */
  private check(first: Suspect): Suspect[] | null {
    const all = [first], lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    let tris = 0, over = false;
    for (let k = 0; k < all.length; k++) {
      const s = all[k], { v: own, index: ix } = s.p;
      const list = s.tris ?? Array.from({ length: Math.floor(ix.length / 3) }, (_, t) => t * 3);
      const spots: number[] = [];
      for (const t of some(list)) {
        const a = ix[t] * 3, b = ix[t + 1] * 3, c = ix[t + 2] * 3;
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
      for (const p of [...(s.tris ? [s.p] : []), ...this.around(s, hang)]) {
        const whole = p.known.find((o) => !o.tris && !o.out), parts = p.known.filter((o) => o.tris);
        // What it touches is ground, unless it is a suspect too.
        if ((!whole || !all.includes(whole)) && hang.touches(p.v, p.index, parts.length ? new Set(parts.flatMap((o) => o.tris!)) : undefined)) {
          if (!whole) return null;
          all.push(whole);
        }
        for (const o of parts) {
          if (o.out || all.includes(o) || (whole && all.includes(whole))) continue;
          if (hang.touches(p.v, p.index, undefined, o.tris!)) all.push(o);
        }
        if (all.length > MAX_TOGETHER) return null;
      }
      over ||= hang.overGround;
    }
    return over ? all : null;
  }

  /** The drawn pieces near a suspect, or under it. */
  private around(s: Suspect, hang: Hanging): Piece[] {
    const gap = clear(s), mid = hang.lo.map((v, q) => (v + hang.hi[q]) / 2), out: { p: Piece; d: number }[] = [];
    for (const p of this.pieces.values()) {
      // (Not much coarser ones: those are far off the real ground.)
      if (!p.shown || p === s.p || p.err > Math.max(64, s.p.err * 4) || apart(p, hang, gap, 2) || p.lo[2] > hang.hi[2] + gap) continue;
      out.push({ p, d: Math.hypot(...mid.map((v, q) => Math.max(p.lo[q] - v, 0, v - p.hi[q]))) });
    }
    // The nearest first: most suspects touch one of those, and that is that.
    return out.sort((a, b) => a.d - b.d).map((o) => o.p);
  }
}
