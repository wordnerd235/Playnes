// The game's side of taking scraps of ground out of the sky: tells the helper (scrapWorker.ts) which map pieces are on the
// screen, and takes out what it finds (scraps.ts). Each piece is copied over once, when it is first drawn.

import type { BufferAttribute, Mesh, Object3D } from "three";
import { MIN_HEIGHT, type PieceIn } from "./scraps.ts";
import type { FromFinder, ToFinder } from "./scrapWorker.ts";

type Tile = { geometricError: number };
type Tiles = { visibleTiles: Set<Tile>; addEventListener(n: string, f: (e: never) => void): void };
interface Shape {
  mesh: Mesh;
  id: number;
  /** The helper has it. */
  sent: boolean;
  /** Middle and reach (Earth-centred metres). */
  ball: [number, number, number, number];
}
interface Known {
  tile: Tile;
  shapes: Shape[];
  shown: boolean;
  /** The last look that saw it on the screen. */
  seen: number;
  hidden: number;
}

/** Pieces copied for the helper in one frame, at most. */
const COPIES = 8;
/** Off the screen this long (ms): the helper lets go of its copy. */
const FORGET_MS = 15_000;
/** Lower than this (metres above the ellipsoid) a piece can't matter: under what can be a scrap, and well under. */
const TOO_LOW = MIN_HEIGHT - 150;
/** This near a scrap found before (metres) a piece goes to the helper as soon as it has loaded: it may be a finer version of it. */
const NEAR = 30;

export class ScrapCleaner {
  private known = new Map<Tile, Known>();
  private byId = new Map<number, Mesh>();
  private shown: Known[] = [];
  /** To be copied over: those beside a known scrap first. */
  private line: { k: Known; s: Shape; early?: boolean }[] = [];
  private spots: [number, number, number, number][] = [];
  private news: Required<ToFinder> = { add: [], show: [], hide: [], drop: [] };
  private id = 0;
  private looks = 0;
  private sweepAt = 0;
  private worker: Worker | null = null;
  /** Taken out so far, and how much the helper still has to look at (performance numbers and tests). */
  gone = 0;
  waiting = 0;

  constructor(private readonly tiles: Tiles, makeWorker: () => Worker | null) {
    try {
      this.worker = makeWorker();
    } catch {
      this.worker = null;
    }
    if (!this.worker) return;
    this.worker.onmessage = (e: MessageEvent<FromFinder>) => {
      this.waiting = e.data.waiting;
      for (const { id, tris } of e.data.out) {
        const m = this.byId.get(id);
        if (!m) continue;
        this.spots.push(ballOf(m, tris));
        takeOut(m, tris);
        this.gone++;
        if (this.spots.length > 300) this.spots.shift();
      }
    };
    // (Can't start: the scraps stay.)
    this.worker.onerror = () => this.destroy();
    tiles.addEventListener("load-model", ((e: { scene: Object3D; tile: Tile }) => this.add(e.scene, e.tile)) as never);
    tiles.addEventListener("dispose-model", ((e: { tile: Tile }) => this.remove(e.tile)) as never);
  }

  private add(scene: Object3D, tile: Tile): void {
    if (!this.worker) return;
    const k: Known = { tile, shapes: [], shown: false, seen: 0, hidden: 0 };
    scene.updateMatrixWorld(true);
    scene.traverse((o) => {
      const mesh = o as Mesh, g = mesh.geometry;
      if (!mesh.isMesh || !g?.index || !g.attributes.position?.count) return;
      const ball = ballOf(mesh, null), r = Math.hypot(ball[0], ball[1], ball[2]);
      if (r < 1e6 || r - 6_378_137 * (1 - (ball[2] / r) ** 2 / 298.257) < TOO_LOW - ball[3]) return;
      const s: Shape = { mesh, id: ++this.id, sent: false, ball };
      k.shapes.push(s);
      if (ball[3] < 250 && this.spots.some((f) => Math.hypot(f[0] - ball[0], f[1] - ball[1], f[2] - ball[2]) < f[3] + ball[3] + NEAR)) this.line.unshift({ k, s, early: true });
    });
    if (k.shapes.length) this.known.set(tile, k);
  }

  private remove(tile: Tile): void {
    const k = this.known.get(tile);
    if (!k) return;
    this.known.delete(tile);
    this.forget(k);
    if (k.shown) this.shown = this.shown.filter((q) => q !== k);
  }

  private forget(k: Known): void {
    for (const s of k.shapes) {
      if (s.sent) this.news.drop.push(s.id);
      s.sent = false;
      this.byId.delete(s.id);
    }
    if (this.line.some((l) => l.k === k)) this.line = this.line.filter((l) => l.k !== k);
  }

  /** Once a frame. */
  look(now: number): void {
    if (!this.worker) return;
    const look = ++this.looks, news = this.news;
    for (const tile of this.tiles.visibleTiles) {
      const k = this.known.get(tile);
      if (!k) continue;
      k.seen = look;
      if (k.shown) continue;
      k.shown = true;
      this.shown.push(k);
      for (const s of k.shapes) if (s.sent) news.show.push(s.id);
      else if (!this.line.some((l) => l.s === s)) this.line.push({ k, s });
    }
    if (this.shown.some((k) => k.seen !== look))
      this.shown = this.shown.filter((k) => {
        if (k.seen === look) return true;
        k.shown = false;
        k.hidden = now;
        for (const s of k.shapes) if (s.sent) news.hide.push(s.id);
        return false;
      });
    for (let n = 0; n < COPIES && this.line.length; n++) {
      const { k, s, early } = this.line.shift()!;
      if (s.sent || !(k.shown || early)) continue;
      s.sent = true;
      if (!k.shown) k.hidden = now;
      this.byId.set(s.id, s.mesh);
      news.add.push({ piece: copyOf(s, k.tile.geometricError), shown: k.shown });
    }
    if (now - this.sweepAt > 2000) {
      this.sweepAt = now;
      for (const k of this.known.values()) if (!k.shown && now - k.hidden > FORGET_MS && k.shapes.some((s) => s.sent)) this.forget(k);
    }
    if (!news.add.length && !news.show.length && !news.hide.length && !news.drop.length) return;
    this.worker.postMessage(news, news.add.flatMap((a) => [(a.piece.xyz as Float32Array).buffer as ArrayBuffer, (a.piece.index as Uint32Array).buffer as ArrayBuffer]));
    this.news = { add: [], show: [], hide: [], drop: [] };
  }

  destroy(): void {
    this.worker?.terminate();
    this.worker = null;
    this.known.clear();
    this.byId.clear();
    this.shown = [];
    this.line = [];
    this.waiting = 0;
  }
}

/** The middle and reach of a piece, or of some of its triangles (Earth-centred metres). */
function ballOf(m: Mesh, tris: number[] | null): Shape["ball"] {
  const g = m.geometry, e = m.matrixWorld.elements;
  let x = 0, y = 0, z = 0, r = 0;
  if (tris) {
    const p = g.attributes.position as BufferAttribute, at = tris.map((t) => g.index!.getX(t)).map((k) => [p.getX(k), p.getY(k), p.getZ(k)]);
    for (const a of at) (x += a[0] / at.length), (y += a[1] / at.length), (z += a[2] / at.length);
    for (const a of at) r = Math.max(r, Math.hypot(a[0] - x, a[1] - y, a[2] - z));
  } else {
    if (!g.boundingSphere) g.computeBoundingSphere();
    ({ x, y, z } = g.boundingSphere!.center);
    r = g.boundingSphere!.radius;
  }
  return [e[0] * x + e[4] * y + e[8] * z + e[12], e[1] * x + e[5] * y + e[9] * z + e[13], e[2] * x + e[6] * y + e[10] * z + e[14], r * m.matrixWorld.getMaxScaleOnAxis()];
}

function copyOf(s: Shape, err: number): PieceIn {
  const g = s.mesh.geometry, p = g.attributes.position as BufferAttribute & { isInterleavedBufferAttribute?: boolean };
  let xyz: ArrayLike<number>, scale = 1;
  if (p.isInterleavedBufferAttribute) {
    const all = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) all.set([p.getX(i), p.getY(i), p.getZ(i)], i * 3);
    xyz = all;
  } else {
    xyz = (p.array as Float32Array).slice(0, p.count * 3);
    if (p.normalized) scale = 1 / ({ Int8Array: 127, Uint8Array: 255, Int16Array: 32767, Uint16Array: 65535 }[p.array.constructor.name] ?? 1);
  }
  return { id: s.id, err, xyz, scale, at: s.mesh.matrixWorld.elements.slice(), index: (g.index!.array as Uint32Array).slice() };
}

/** Leaves triangles out of a piece: they become empty ones, for the drawing and for whatever reads the list (the ground's rays). */
function takeOut(m: Mesh, tris: number[] | null): void {
  const ix = m.geometry.index!, a = ix.array as Uint16Array | Uint32Array;
  if (!tris) a.fill(a[0]);
  else for (const t of tris) a[t] = a[t + 1] = a[t + 2] = a[0];
  ix.needsUpdate = true;
}
