// Google's map in even steps (Test3, `steady`). Owner, 23 Dec 2026, over New York: "every so often the
// game would stutter - perhaps while loading more tiles?" Measured on the same flight: choosing which
// pieces to draw took a quarter of every frame, sorting the map's whole memory up to 17 ms at
// once, and a group of pieces that came on screen together (up to 45) was sent to the graphics
// chip in that one frame. Here:
// - the pieces are chosen in every second frame, for a slightly wider view, so a turn in between shows
//   no gap at the edge (a fast turn: every frame);
// - the memory is tidied a few times a second instead of after every frame and every hidden piece;
// - new pieces go to the graphics chip as they arrive, one or two a frame, before they are shown.

import { type BufferGeometry, Mesh, MeshBasicMaterial, type Object3D, PerspectiveCamera, Quaternion, Scene, type Texture, Vector3, type WebGLRenderer, WebGLRenderTarget } from "three";
import type { TilesRenderer } from "3d-tiles-renderer";

/** Turning faster than this between two frames (radians), or moving further (m): every frame counts. */
const FAST_TURN = 0.026, FAR_MOVE = 40;
/** The view is taken this much wider on each side (radians), plus twice the turn of the last frame. */
const MARGIN = 0.004;
/** ...and reaches this much further. */
const FURTHER = 1.05;
/** Tidying the map's memory: at most this often (ms); more often while it is full. */
const TIDY_MS = 300, TIDY_FULL_MS = 100;
/** Pieces sent ahead and not shown for this long give their graphics memory back (ms). */
const UNUSED_MS = 12_000;

/** How much narrower a projection factor gets when the view is `m` radians wider on each side. */
export function widen(factor: number, m: number): number {
  return 1 / Math.tan(Math.min(1.5, Math.atan(1 / factor) + m));
}

/** Whether this frame may keep the pieces of the last one: chosen just now, for a view that still holds this one. */
export function mayRest(restedLast: boolean, turn: number, moved: number, margin: number): boolean {
  return !restedLast && turn < Math.min(margin, FAST_TURN) && moved < FAR_MOVE;
}

/** Runs `f` at most every `ms`: at once if it is due, else once when it is. */
export function atMost(f: () => void, ms: () => number, now = () => performance.now()): () => void {
  let last = -Infinity, timer: ReturnType<typeof setTimeout> | null = null;
  const run = () => {
    timer = null;
    last = now();
    f();
  };
  return () => {
    if (timer !== null) return;
    const wait = last + ms() - now();
    if (wait <= 0) run();
    else timer = setTimeout(run, wait);
  };
}

interface Cache {
  scheduleUnload(): void;
  isFull(): boolean;
}
interface Piece {
  scene: Object3D;
  tile: object;
  /** When it was sent ahead (0: waiting). */
  sent: number;
}

export class MapPace {
  readonly name = "MAP_PACE";
  on = false;
  /** The view the map chooses its pieces for. */
  readonly view = new PerspectiveCamera();
  private resting = false;
  private margin = 0;
  private heightK = 1;
  private lastQ = new Quaternion();
  private lastP = new Vector3();
  private waiting: Piece[] = [];
  private sent = new Map<object, Piece>();
  private scene = new Scene();
  private cam = new PerspectiveCamera();
  private material = new MeshBasicMaterial({ colorWrite: false, depthWrite: false, depthTest: false });
  private spot: WebGLRenderTarget | null = null;
  private swept = 0;
  private readonly allAtOnce: number;

  constructor(private tiles: TilesRenderer, gpuCache: Cache) {
    tiles.registerPlugin(this);
    this.scene.matrixWorldAutoUpdate = false;
    const pace = (c: Cache, full: () => boolean) => {
      const own = c.scheduleUnload.bind(c);
      const calm = atMost(own, () => (full() ? TIDY_FULL_MS : TIDY_MS));
      c.scheduleUnload = () => (this.on ? calm() : own());
    };
    const main = tiles.lruCache as unknown as Cache;
    pace(main, () => main.isFull());
    pace(gpuCache, () => false);
    this.allAtOnce = (tiles as unknown as { maxTilesProcessed: number }).maxTilesProcessed;
    tiles.addEventListener("load-model", (e: { scene: Object3D; tile: object }) => {
      if (this.on) this.waiting.push({ scene: e.scene, tile: e.tile, sent: 0 });
    });
    tiles.addEventListener("dispose-model", (e: { tile: object }) => {
      this.waiting = this.waiting.filter((p) => p.tile !== e.tile);
      this.sent.delete(e.tile);
    });
  }

  set(on: boolean): void {
    this.on = on;
    this.resting = false;
    // Lists of pieces are read in small helpings too.
    (this.tiles as unknown as { maxTilesProcessed: number }).maxTilesProcessed = on ? 24 : this.allAtOnce;
    if (!on) this.waiting.length = 0;
  }

  /** Asked by the map library at every update. */
  doTilesNeedUpdate(): boolean {
    return !this.resting;
  }

  /** Before the map's update for a frame: the view to use, and what its height counts for (so the detail stays). */
  look(camera: PerspectiveCamera): number {
    camera.updateMatrixWorld();
    camera.getWorldQuaternion(_q);
    _p.setFromMatrixPosition(camera.matrixWorld);
    const turn = this.lastQ.angleTo(_q), moved = this.lastP.distanceTo(_p);
    this.lastQ.copy(_q);
    this.lastP.copy(_p);
    this.resting = mayRest(this.rested, turn, moved, this.margin);
    if (this.resting) return this.heightK;
    const v = this.view, m = MARGIN + 2 * Math.min(turn, FAST_TURN);
    this.margin = m;
    v.matrixAutoUpdate = false;
    v.matrixWorldAutoUpdate = false;
    v.matrixWorld.copy(camera.matrixWorld);
    v.matrixWorldInverse.copy(camera.matrixWorldInverse);
    v.matrixWorld.decompose(v.position, v.quaternion, v.scale);
    v.near = camera.near;
    v.far = camera.far * FURTHER;
    v.projectionMatrix.copy(camera.projectionMatrix);
    const e = v.projectionMatrix.elements, was = e[5];
    e[0] = widen(e[0], m);
    e[5] = widen(e[5], m);
    // (And a little further: on the horizon, pieces come in over the far edge.)
    const near = camera.near, far = camera.far * FURTHER;
    e[10] = -(far + near) / (far - near);
    e[14] = (-2 * far * near) / (far - near);
    v.projectionMatrixInverse.copy(v.projectionMatrix).invert();
    return (this.heightK = was / e[5]);
  }

  /** After the frame's update: one asked for elsewhere (measuring runways) always counts. */
  done(): void {
    this.rested = this.resting;
    this.resting = false;
  }
  private rested = false;

  /** Once a frame: send waiting pieces to the graphics chip. */
  send(renderer: WebGLRenderer): void {
    const visible = this.tiles.visibleTiles as unknown as Set<object>, now = performance.now();
    let left = this.waiting.length > 24 ? 3 : this.waiting.length > 8 ? 2 : 1;
    while (left > 0 && this.waiting.length) {
      const p = this.waiting.shift()!;
      if (visible.has(p.tile)) continue; // (on screen already: it went with that frame)
      this.upload(renderer, p.scene);
      p.sent = now;
      this.sent.set(p.tile, p);
      left--;
    }
    if (now - this.swept < 1000) return;
    this.swept = now;
    for (const [t, p] of this.sent) {
      if (visible.has(t)) this.sent.delete(t); // (the unload plugin looks after it from here)
      else if (now - p.sent > UNUSED_MS) {
        this.sent.delete(t);
        p.scene.traverse((o) => {
          const m = o as Mesh;
          m.geometry?.dispose();
          (m.material as MeshBasicMaterial | undefined)?.map?.dispose();
        });
      }
    }
  }

  private upload(renderer: WebGLRenderer, piece: Object3D): void {
    piece.traverse((o) => {
      const m = o as Mesh;
      if (!m.isMesh) return;
      const map = (m.material as MeshBasicMaterial).map as Texture | null;
      if (map) renderer.initTexture(map);
      const stand = new Mesh(m.geometry as BufferGeometry, this.material);
      stand.frustumCulled = false;
      this.scene.add(stand);
    });
    if (!this.scene.children.length) return;
    // Shapes go over when they are drawn: once, into one unseen dot.
    this.spot ??= new WebGLRenderTarget(1, 1, { depthBuffer: false });
    const was = renderer.getRenderTarget();
    renderer.setRenderTarget(this.spot);
    renderer.render(this.scene, this.cam);
    renderer.setRenderTarget(was);
    this.scene.clear();
  }

  dispose(): void {
    this.waiting.length = 0;
    this.sent.clear();
    this.spot?.dispose();
    this.material.dispose();
  }
}

const _q = new Quaternion();
const _p = new Vector3();
