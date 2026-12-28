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
/** More triangles than this are no scrap. */
export const MAX_SCRAP_TRIS = 150;
/** Pieces in more loose parts than this are woods and towns: left alone. */
const MAX_PARTS = 80;
/** Only on ground at least this high (metres above the ellipsoid), as in looseBits.ts: harbour cranes and long bridges are by the sea. */
const MIN_HEIGHT = 200;

/** Which loose part each corner belongs to (corners at the same place, to `snap`, are one). */
function partsOf(xyz: ArrayLike<number>, n: number, index: ArrayLike<number>, snap: number): Int32Array {
  const root = new Int32Array(n), at = new Map<string, number>();
  for (let i = 0; i < n; i++) {
    const k = `${Math.round(xyz[i * 3] / snap)},${Math.round(xyz[i * 3 + 1] / snap)},${Math.round(xyz[i * 3 + 2] / snap)}`;
    const j = at.get(k);
    if (j === undefined) at.set(k, i);
    root[i] = j ?? i;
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

/** The small loose parts of a piece that nothing else in it comes near: their triangles. `xyz` in metres, any axes. */
export function looseParts(xyz: ArrayLike<number>, index: ArrayLike<number>): number[][] {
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
    for (const t of list) for (let c = 0; c < 3; c++) spots.push(xyz[index[t + c] * 3], xyz[index[t + c] * 3 + 1], xyz[index[t + c] * 3 + 2]);
    let near = false;
    for (let t = 0; t < index.length && !near; t += 3) {
      const a = index[t] * 3, b = index[t + 1] * 3, c = index[t + 2] * 3;
      let far = a === b && b === c;
      for (let q = 0; q < 3 && !far; q++) far = Math.min(xyz[a + q], xyz[b + q], xyz[c + q]) > hi[q] + GAP || Math.max(xyz[a + q], xyz[b + q], xyz[c + q]) < lo[q] - GAP;
      if (far || own.has(t)) continue;
      for (let k = 0; k < spots.length && !near; k += 3) near = toTriangle2(spots[k], spots[k + 1], spots[k + 2], xyz, a, b, c) < GAP * GAP;
    }
    if (!near) out.push(list);
  }
  return out;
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

  constructor(spots: readonly number[]) {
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
    const { lo, hi, spots, ground } = this, n = ground.length, count = only ? only.length : index.length / 3;
    for (let k = 0; k < count; k++) {
      const t = only ? only[k] : k * 3, a = index[t] * 3, b = index[t + 1] * 3, c = index[t + 2] * 3;
      if (a === b && b === c) continue;
      if (Math.min(v[a], v[b], v[c]) > hi[0] + GAP || Math.max(v[a], v[b], v[c]) < lo[0] - GAP) continue;
      if (Math.min(v[a + 1], v[b + 1], v[c + 1]) > hi[1] + GAP || Math.max(v[a + 1], v[b + 1], v[c + 1]) < lo[1] - GAP) continue;
      if (skip?.has(t)) continue;
      const beside = Math.min(v[a + 2], v[b + 2], v[c + 2]) < hi[2] + GAP && Math.max(v[a + 2], v[b + 2], v[c + 2]) > lo[2] - GAP;
      const ux = v[b] - v[a], uy = v[b + 1] - v[a + 1], wx = v[c] - v[a], wy = v[c + 1] - v[a + 1], d = ux * wy - uy * wx;
      for (let i = 0; i < n; i++) {
        const x = spots[i * 3], y = spots[i * 3 + 1], z = spots[i * 3 + 2];
        if (beside && toTriangle2(x, y, z, v, a, b, c) < GAP * GAP) return true;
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
}

/** A scrap may be cut up by the edges between pieces, into this many at most: more suspects in a row are a tower, a bridge or the ground. */
const MAX_TOGETHER = 4;
/** When a suspect is looked at after it is first seen drawn (ms); the map around it may still be on its way, so more than once. */
const WHEN = [400, 1500, 4000, 9000];

/** Takes the scraps out of a map. `look` once a frame: nearly always nothing to do. */
export class ScrapCleaner {
  private meshes = new Map<Tile, Mesh[]>();
  /** Still to be looked at. */
  private suspects: Suspect[] = [];
  /** Every suspect of each piece, also those looked at. */
  private known = new Map<Mesh, Suspect[]>();
  private asked = new Map<number, { tile: Tile; mesh: Mesh }>();
  private id = 0;
  /** The suspect being looked at, a few pieces around it per frame. */
  private now: { s: Suspect; steps: Generator<void, Suspect[] | null> } | null = null;
  private worker: Worker | null = null;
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
        if (a && this.meshes.has(a.tile)) for (const tris of e.data.parts) this.suspect({ ...a, tris, tries: 0, due: 0 });
      };
      // (Can't start: only the pieces that are scraps as a whole are found then.)
      this.worker.onerror = () => {
        this.worker = null;
        this.asked.clear();
      };
    }
    tiles.addEventListener("load-model", ((e: { scene: Object3D; tile: Tile }) => this.add(e.scene, e.tile)) as never);
    tiles.addEventListener("dispose-model", ((e: { tile: Tile }) => this.remove(e.tile)) as never);
  }

  private suspect(s: Suspect): void {
    if (s.tris) this.suspects.push(s);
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
      // (First in the line: these are the ones the owner saw, and there are few.)
      if (ix.count / 3 <= MAX_SCRAP_TRIS) this.suspect({ tile, mesh: m, tris: null, tries: 0, due: 0 });
      else if (this.worker && !(p as unknown as { isInterleavedBufferAttribute?: boolean }).isInterleavedBufferAttribute) {
        const id = ++this.id, xyz = p.array.slice(), index = ix.array.slice(), s = m.matrixWorld.getMaxScaleOnAxis();
        this.asked.set(id, { tile, mesh: m });
        this.worker.postMessage({ id, xyz, index, scale: p.normalized ? s / (p.array instanceof Int16Array ? 32767 : p.array instanceof Uint16Array ? 65535 : 1) : s }, [xyz.buffer, index.buffer]);
      }
    });
  }

  private remove(tile: Tile): void {
    for (const m of this.meshes.get(tile) ?? []) this.known.delete(m);
    this.meshes.delete(tile);
    if (this.now?.s.tile === tile) this.now = null;
    if (this.suspects.some((s) => s.tile === tile)) this.suspects = this.suspects.filter((s) => s.tile !== tile);
  }

  /** For up to `ms` of a frame. */
  look(now: number, ms = 0.7): void {
    if (!this.suspects.length) return;
    const end = performance.now() + ms;
    do {
      this.now ??= this.next(now);
      if (!this.now) return;
      const { s, steps } = this.now, step = steps.next();
      if (!step.done) continue;
      this.now = null;
      for (const x of step.value ?? []) {
        takeOut(x.mesh, x.tris);
        x.out = true;
        this.gone++;
      }
      if (step.value || ++s.tries >= WHEN.length) this.suspects = this.suspects.filter((x) => !x.out && x !== s);
      else s.due = now + WHEN[s.tries];
    } while (performance.now() < end);
  }

  private next(now: number): ScrapCleaner["now"] {
    for (const s of this.suspects) {
      if (!this.tiles.visibleTiles.has(s.tile)) s.due = 0;
      else if (!s.due) s.due = now + WHEN[s.tries];
      else if (now >= s.due) return { s, steps: this.check(s) };
    }
    return null;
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
      for (const t of list) {
        const a = ix.getX(t) * 3, b = ix.getX(t + 1) * 3, c = ix.getX(t + 2) * 3;
        if (a === b && b === c) continue;
        spots.push(own[a], own[a + 1], own[a + 2], own[b], own[b + 1], own[b + 2], own[c], own[c + 1], own[c + 2]);
        spots.push((own[a] + own[b] + own[c]) / 3, (own[a + 1] + own[b + 1] + own[c + 1]) / 3, (own[a + 2] + own[b + 2] + own[c + 2]) / 3);
      }
      tris += list.length;
      const hang = new Hanging(spots);
      for (let q = 0; q < 3; q++) {
        lo[q] = Math.min(lo[q], hang.lo[q]);
        hi[q] = Math.max(hi[q], hang.hi[q]);
      }
      if (!spots.length || tris > MAX_SCRAP_TRIS || hang.bridge || flat(lo, hi)) return null;
      for (const m of [s.mesh, ...this.around(s, at, hang)]) {
        const v = m === s.mesh ? own : cornersIn(at, m), index = m.geometry.index!.array, others = this.known.get(m) ?? [];
        const whole = others.length === 1 && !others[0].tris;
        if (!whole && hang.touches(v, index, others.length ? new Set(others.flatMap((o) => o.tris!)) : undefined)) return null;
        for (const o of others) {
          if (o.out || all.includes(o)) continue;
          if (hang.touches(v, index, undefined, o.tris ?? undefined)) all.push(o);
        }
        if (all.length > MAX_TOGETHER) return null;
        yield;
      }
      over ||= hang.overGround;
    }
    return over ? all : null;
  }

  /** The drawn pieces near a suspect. */
  private around(s: Suspect, at: Frame, hang: Hanging): Mesh[] {
    const cx = (hang.lo[0] + hang.hi[0]) / 2, cy = (hang.lo[1] + hang.hi[1]) / 2, r = Math.hypot(hang.hi[0] - cx, hang.hi[1] - cy) + GAP, out: Mesh[] = [];
    const nx = -at.uz * at.ey, ny = at.uz * at.ex, nz = at.ux * at.ey - at.uy * at.ex;
    for (const tile of this.tiles.visibleTiles) {
      // (Not much coarser ones: those are far off the real ground.)
      if (tile.geometricError > Math.max(64, s.tile.geometricError * 4)) continue;
      for (const m of this.meshes.get(tile) ?? []) {
        if (m === s.mesh) continue;
        const g = m.geometry;
        if (!g.boundingSphere) g.computeBoundingSphere();
        const c = g.boundingSphere!.center, w = m.matrixWorld.elements;
        const x = w[0] * c.x + w[4] * c.y + w[8] * c.z + w[12] - at.x, y = w[1] * c.x + w[5] * c.y + w[9] * c.z + w[13] - at.y, z = w[2] * c.x + w[6] * c.y + w[10] * c.z + w[14] - at.z;
        if (Math.hypot(x * at.ex + y * at.ey - cx, x * nx + y * ny + z * nz - cy) < g.boundingSphere!.radius * m.matrixWorld.getMaxScaleOnAxis() + r) out.push(m);
      }
    }
    return out;
  }

  destroy(): void {
    this.worker?.terminate();
    this.worker = null;
    this.asked.clear();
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
