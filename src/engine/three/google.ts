// Google Photorealistic 3D Tiles in the three.js engine (Test2), via 3d-tiles-renderer.
// Tiles fade in instead of popping, hidden tiles give their graphics memory back quickly, and
// the photos are shown unlit (the sun is baked into them) at a brightness that matches the
// atmosphere's sunlight. Attribution (Google's logo and the data credits) is required.

import { deviceClass } from "../../world/device.ts";
import { tryAgain } from "./tryAgain.ts";
import { Material, Matrix4, MeshBasicMaterial, Raycaster, Sphere, Vector3, type Mesh, type Object3D, type PerspectiveCamera, type WebGLRenderer } from "three";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";
import { TilesRenderer } from "3d-tiles-renderer";
import { llhFromEcef } from "../geo.ts";
import { detailDistance, detailWeight, lookAheadM, offMiddle, SHARE_FOCUS, ViewSpeed } from "./detailShare.ts";
import { loadOrder, neededFirst, type Ordered } from "./loadOrder.ts";
import { fetchAtOnce, Leftovers, startInSteps, unpackAtOnce } from "./loadPace.ts";
import { keepListSmall, LeanBounds } from "./mapList.ts";
import { MapPace } from "./mapPace.ts";
import { PicturePacker, type PictureParser } from "./packPictures.ts";
import { dropLooseBits, LOOSE_MIN_ERR } from "./looseBits.ts";
import { ScrapCleaner } from "./scrapCleaner.ts";
import { fadeBothWays, STAY_FINER, SWAP_MS, SWAP_MS_COMPUTER } from "./softSwap.ts";
import { GLTFExtensionsPlugin, GoogleCloudAuthPlugin, TilesFadePlugin, UnloadTilesPlugin } from "3d-tiles-renderer/plugins";

/**
 * Let go of every loaded map piece, so the ones in view load again. Not the lists of pieces
 * (tilesets): they hold no pictures, and asking Google for the first one again starts a new paid
 * session.
 */
export function reloadTiles(tiles: TilesRenderer): void {
  const all: unknown[] = [];
  tiles.forEachLoadedModel((_scene: Object3D, tile: unknown) => void all.push(tile));
  for (const t of all) (tiles.lruCache as unknown as { remove(t: unknown): boolean }).remove(t);
}

type Queue = { priorityCallback: ((a: unknown, b: unknown) => number) | null };
const ownOrder = new Map<Queue, Queue["priorityCallback"]>();

export class GoogleTiles {
  readonly tiles: TilesRenderer;
  private materials = new Set<MeshBasicMaterial>();
  private bright = new Vector3(1, 1, 1);
  private credits: HTMLElement;
  private lastCredits = "";
  private ray = new Raycaster();
  private unload: UnloadTilesPlugin;
  private pace: MapPace;
  private mobile = false;
  /** When the map started loading again after a graphics reset (0: it isn't). */
  private reloading = 0;

  /**
   * Map pieces that went off screen keep their copy on the graphics chip up to this many bytes
   * (they come back without being prepared again). On iPads and phones only 64 MB: it was 60%
   * of the whole map memory (215 MB at Sharper), on top of the pieces on screen and the
   * picture buffers, and iPad Safari takes the graphics chip away from a page that holds too
   * much (owner, 20 Dec: the map blacking out and the sky staying dark). Off screen, a piece
   * still stays in ordinary memory, so it comes back without downloading.
   */
  private gpuKeepBytes(mb: number): number {
    return Math.min(mb * 0.6, navigator.maxTouchPoints > 1 ? 64 * this.share : Infinity) * 1e6;
  }

  /** Takes scraps of ground out of the sky (scrapCleaner.ts). */
  readonly scraps: ScrapCleaner;
  /** Less than 1 after a graphics reset on this device (glCare.ts). */
  share = 1;

  /**
   * Pieces nobody needs any more are kept up to this. Phones: half, not three quarters. A flight fills it within minutes
   * with ground long behind the playne, and iOS closes a page that holds too much (owner's iPhone, 30 Dec 2026, a long flight
   * from Tri-Cities to the Biltmore House). What the view needs may still take all of it, so nothing gets less sharp.
   */
  private keepBytes(mb: number): number {
    return mb * (deviceClass() === "phone" ? 0.5 : 0.75) * 1e6;
  }

  /** Change how much of the map may be kept in memory (MB). */
  setCacheMB(mb: number): void {
    this.tiles.lruCache.minBytesSize = this.keepBytes(mb);
    this.tiles.lruCache.maxBytesSize = mb * 1e6;
    (this.unload as unknown as { bytesTarget: number }).bytesTarget = this.gpuKeepBytes(mb);
  }

  constructor(key: string, cacheMB: number, overlayParent: HTMLElement) {
    const tiles = new TilesRenderer();
    keepListSmall(tiles);
    tiles.registerPlugin(new GoogleCloudAuthPlugin({ apiToken: key, autoRefreshToken: true, useRecommendedSettings: true }));
    const draco = new DRACOLoader().setDecoderPath("./draco/");
    tiles.registerPlugin(new GLTFExtensionsPlugin({ dracoLoader: draco, plugins: [(parser: PictureParser) => ({ name: "PLAYNES_PICTURES", loadTexture: (i: number) => (this.pace.on && this.packer?.working ? this.packer.load(parser, i) : null) })] } as never));
    // (By itself the library swaps all at once, without fading, when more than 50 pieces are on their way out.)
    const computer = navigator.maxTouchPoints <= 1;
    tiles.registerPlugin(fadeBothWays(new TilesFadePlugin({ fadeDuration: computer ? SWAP_MS_COMPUTER : SWAP_MS, maximumFadeOutTiles: computer ? 250 : 50 })));
    this.unload = new UnloadTilesPlugin({ delay: 2000, bytesTarget: this.gpuKeepBytes(cacheMB) });
    tiles.registerPlugin(this.unload);
    this.pace = new MapPace(tiles, (this.unload as unknown as { lruCache: ConstructorParameters<typeof MapPace>[1] }).lruCache);
    tiles.lruCache.minBytesSize = this.keepBytes(cacheMB);
    tiles.lruCache.maxBytesSize = cacheMB * 1e6;
    // Spread tile work over frames (phones and iPads: 1 parse per frame).
    const mobile = navigator.maxTouchPoints > 1;
    this.mobile = mobile;
    tiles.parseQueue.maxJobs = mobile ? 1 : 3;
    if (!mobile) startInSteps(tiles.parseQueue as never);
    tiles.downloadQueue.maxJobsPerOrigin = 16;
    // On iPads and phones fewer pieces that aren't in use are kept (some 900 are in use over a city): by
    // memory alone it kept 2,500 packed ones, and the browser goes through them all at each clean-up
    // (mapList.ts). Coming back somewhere, they come from the browser's own store.
    if (mobile) tiles.lruCache.minSize = 1200;
    tiles.addEventListener("load-model", (e: { scene: Object3D; tile: { geometricError: number } }) => {
      // Scraps hanging in the air in far-away pieces (looseBits.ts), before they are drawn or used as ground.
      if (e.tile.geometricError >= LOOSE_MIN_ERR) {
        e.scene.updateMatrixWorld(true);
        e.scene.traverse((o) => {
          if ((o as Mesh).isMesh) dropLooseBits((o as Mesh).geometry, o.matrixWorld, e.tile.geometricError);
        });
      }
      e.scene.traverse((o) => {
        const m = (o as Mesh).material as Material | undefined;
        if (!m) return;
        const mb = m as MeshBasicMaterial;
        if (mb.isMeshBasicMaterial) {
          mb.color.setRGB(this.bright.x, this.bright.y, this.bright.z);
          this.materials.add(mb);
          if (mb.map) mb.map.anisotropy = this.slant;
        }
      });
    });
    this.scraps = new ScrapCleaner(tiles as never, () => new Worker(new URL("./scrapWorker.ts", import.meta.url), { type: "module" }));
    tiles.addEventListener("dispose-model", (e: { scene: Object3D }) => {
      e.scene.traverse((o) => {
        const m = (o as Mesh).material as MeshBasicMaterial | undefined;
        if (m) this.materials.delete(m);
      });
    });
    this.tiles = tiles;
    tryAgain(tiles as never);
    const asked = tiles as unknown as { usedSet: Set<unknown>; downloadQueue: Queue; parseQueue: Queue };
    const needed = (t: unknown) => !(t as { traversal?: object }).traversal || asked.usedSet.has(t);
    for (const q of [asked.downloadQueue, asked.parseQueue]) {
      // (The library shares its queues between maps: its own order is kept, so a second map doesn't pile up on the first.)
      if (!ownOrder.has(q)) ownOrder.set(q, q.priorityCallback);
      q.priorityCallback = neededFirst(ownOrder.get(q)!, needed);
    }
    const own = tiles as unknown as { calculateTileViewError(tile: MapTile, target: ViewError): void };
    const even = own.calculateTileViewError.bind(own);
    own.calculateTileViewError = (tile, target) => (this.focused && this.view ? this.viewError(tile, target) : even(tile, target));
    // The library asks every plugin about every piece, making a list and a function each time: thousands of
    // little objects at each choosing of pieces, to be cleared away by the browser in one go (the
    // slight stutters low over New York, 23 Dec 2026). None of these plugins answers, so: straight to it.
    const direct = tiles as unknown as { plugins: { calculateTileViewError?: unknown }[]; errorFalloff: number; calculateTileViewErrorWithPlugin(tile: MapTile, target: ViewError): void };
    if (!direct.errorFalloff && !direct.plugins.some((p) => p.calculateTileViewError)) {
      direct.calculateTileViewErrorWithPlugin = (tile, target) => own.calculateTileViewError(tile, target);
    }
    (this.ray as unknown as { firstHitOnly: boolean }).firstHitOnly = true;
    // Google's logo (as text for now) and the data credits, bottom left.
    this.credits = document.createElement("div");
    this.credits.className = "t2-credits";
    overlayParent.append(this.credits);
  }

  /** Brightness the unlit photos should have (from the sky's sunlight), applied to every tile. */
  setBrightness(v: Vector3): void {
    // A bad number would paint every map piece black (and stay until the next good one).
    if (!Number.isFinite(v.x) || !Number.isFinite(v.y) || !Number.isFinite(v.z)) return;
    if (v.distanceTo(this.bright) < this.bright.length() * 0.01) return;
    this.bright.copy(v);
    for (const m of this.materials) m.color.setRGB(v.x, v.y, v.z);
  }

  /** How much the slant filter does (1 = off, 4 is plenty): see setSlant. */
  private slant = 1;
  /**
   * The slant filter: the ground seen at a low angle keeps its detail instead of going soft (each
   * spot reads the picture a few times along the slant). Also on pictures already on the
   * graphics chip, without sending them again.
   */
  setSlant(n: number, renderer: WebGLRenderer): void {
    n = Math.min(n, renderer.capabilities.getMaxAnisotropy());
    if (n === this.slant) return;
    this.slant = n;
    const gl = renderer.getContext();
    const ext = gl.getExtension("EXT_texture_filter_anisotropic");
    for (const m of this.materials) {
      if (!m.map) continue;
      m.map.anisotropy = n;
      const tex = (renderer.properties.get(m.map) as { __webglTexture?: WebGLTexture }).__webglTexture;
      if (!ext || !tex) continue;
      renderer.state.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameterf(gl.TEXTURE_2D, ext.TEXTURE_MAX_ANISOTROPY_EXT, n);
    }
    renderer.state.unbindTexture();
  }

  /** `focusMap`: the detail goes where you look, and is loaded a little ahead (detailShare.ts). */
  setFocus(on: boolean): void {
    this.focused = on;
  }
  private focused = false;
  private viewDir = new Vector3();
  private viewSpeed = new ViewSpeed();
  private velocity = this.viewSpeed.velocity;
  private ahead = new Vector3();
  private isAhead = false;
  private speed = 0;
  private lastT = 0;
  private toMap = new Matrix4();

  /** Where the view points and moves, evened out so shakes and quick glances don't swap pieces. */
  private followView(camera: PerspectiveCamera): void {
    const now = performance.now(), dt = Math.min(0.25, (now - this.lastT) / 1000);
    const fresh = now - this.lastT > 1000;
    this.lastT = now;
    this.toMap.copy(this.tiles.group.matrixWorld).invert();
    camera.getWorldDirection(_d).transformDirection(this.toMap);
    if (fresh) this.viewDir.copy(_d);
    else this.viewDir.lerp(_d, 1 - Math.exp(-dt / 0.35)).normalize();
    _o.copy(camera.position).applyMatrix4(this.toMap);
    this.velocity = this.viewSpeed.update(_o, now / 1000);
    const speed = (this.speed = this.velocity.length());
    this.isAhead = speed > 15;
    if (this.isAhead) this.ahead.copy(_o).addScaledVector(this.velocity, lookAheadM(speed) / speed);
  }

  /**
   * How far off a piece would look at its present detail, as the library works it out for all its cameras
   * together, but with the look-ahead and the share of detail for the player's own view. (The library's
   * numbers were changed afterwards before, and only while there was one camera: under 1,000 ft
   * above the ground, where a second one keeps the ground under the playne loaded, all of
   * this was off, and it came and went with that camera; found 23 Dec in the owner's low F-16 flight.)
   */
  private viewError(tile: MapTile, target: ViewError): void {
    const { cameras, cameraInfo } = this.tiles as unknown as { cameras: PerspectiveCamera[]; cameraInfo: { position: Vector3; sseDenominator: number; frustum: never }[] };
    const bv = tile.engineData.boundingVolume;
    let inView = false, error = 0, near = Infinity, anyError = 0, anyNear = Infinity, wanted = false, finer = false;
    for (let i = 0; i < cameras.length; i++) {
      const info = cameraInfo[i], mine = cameras[i] === this.view, seen = bv.intersectsFrustum(info.frustum);
      let d = bv.distanceToPoint(info.position);
      if (mine && seen && this.isAhead) d = detailDistance(d, bv.distanceToPoint(this.ahead), this.speed);
      let e = d === 0 ? Infinity : tile.geometricError / (d * info.sseDenominator);
      if (mine && e !== Infinity) e *= this.weight(bv, info.position, d) * (tile.finer ? STAY_FINER : 1);
      if (mine) finer = e > this.tiles.errorTarget;
      if (seen) {
        inView = true;
        error = Math.max(error, e);
        near = Math.min(near, d);
        if (!cameras[i].userData.canWait && (e > this.tiles.errorTarget || !tile.internal.hasRenderableContent)) wanted = true;
      }
      anyError = Math.max(anyError, e);
      anyNear = Math.min(anyNear, d);
    }
    tile.finer = finer;
    target.inView = inView;
    target.error = inView ? error : anyError;
    target.distanceFromCamera = inView ? near : anyNear;
    loadOrder(tile, target.error, wanted);
  }

  /** What a piece's error counts for in the player's view (detailShare.ts). */
  private weight(bv: Bounds, from: Vector3, d: number): number {
    let r: number;
    if (bv instanceof LeanBounds) {
      _v.set(bv.x, bv.y, bv.z);
      r = bv.radius;
    } else {
      bv.getSphere(_ball);
      _v.copy(_ball.center);
      r = _ball.radius;
    }
    _v.sub(from);
    return detailWeight(SHARE_FOCUS, offMiddle(_v.dot(this.viewDir), _v.length(), r), d, this.speed);
  }

  /** The share of the map's memory that the pieces in use now take (0-1 and over). */
  memoryNeeded(): number {
    const c = this.tiles.lruCache as unknown as { usedSet: Set<unknown>; maxBytesSize: number; resourceTracker: { getBytes(t: unknown): number } };
    let b = 0;
    for (const t of c.usedSet) b += c.resourceTracker.getBytes(t);
    return b / c.maxBytesSize;
  }

  /** Pieces the view asks for at the present detail, loaded or not (not the lists of pieces still being fetched). */
  piecesWanted(): number {
    let n = 0;
    for (const t of (this.tiles as unknown as { usedSet: Set<MapTile> }).usedSet) if (t.traversal.isLeaf && t.traversal.inFrustum && t.internal.hasRenderableContent && t.forView !== false) n++;
    return n;
  }

  /** Lists of pieces still being fetched. */
  listsComing(): number {
    let n = 0;
    for (const t of (this.tiles as unknown as { loadingTiles: Set<MapTile> }).loadingTiles) if (!t.internal.hasRenderableContent) n++;
    return n;
  }

  update(camera: PerspectiveCamera, renderer: WebGLRenderer, cssW: number, cssH: number): void {
    const t = this.tiles;
    // iPads and phones prepare one piece a frame, to keep frames even; with a long line waiting
    // (flying fast and low: 96 waiting when the owner's map emptied, 20 Dec), two.
    if (this.mobile) {
      const st = (t as unknown as { stats?: { parsing?: number; queued?: number } }).stats;
      const waiting = (st?.parsing ?? 0) + (st?.queued ?? 0);
      // (After a graphics reset the map is gone anyway: as fast as it can until most is back.)
      if (this.reloading && performance.now() > this.reloading + 1500 && waiting < 12) this.reloading = 0;
      // (Packed pictures spend most of their time in the background: more at once, or the queue waits.)
      const jobs = this.reloading ? 8 : (waiting > 24 ? 2 : 1) * (this.packer?.working ? 2 : 1);
      if (t.parseQueue.maxJobs !== jobs) t.parseQueue.maxJobs = jobs;
    } else this.paceLoading();
    if (this.focused) this.followView(camera);
    // Detail in CSS pixels, like Cesium's, so changing the drawing resolution keeps the detail.
    const view = this.pace.on ? this.pace.view : camera, k = this.pace.on ? this.pace.look(camera) : 1;
    if (this.view !== view) {
      if (this.view) t.deleteCamera(this.view);
      this.view = view;
    }
    t.setCamera(view);
    t.setResolution(view, cssW * k, cssH * k);
    t.update();
    this.scraps.look(performance.now());
    if (this.pace.on) {
      this.pace.done();
      this.pace.send(renderer);
    }
  }

  private leftovers = new Leftovers<MapTile>();
  private leftAt = 0;
  /** On a computer: see loadPace.ts. */
  private paceLoading(): void {
    const t = this.tiles as unknown as { stats: { parsing: number }; loadingTiles: Set<MapTile>; usedSet: Set<MapTile>; parseQueue: { maxJobs: number; has(t: MapTile): boolean }; downloadQueue: { maxJobsPerOrigin: number }; lruCache: { remove(t: MapTile): boolean } };
    const waiting = t.stats.parsing, now = performance.now();
    t.parseQueue.maxJobs = unpackAtOnce(waiting);
    t.downloadQueue.maxJobsPerOrigin = fetchAtOnce(waiting);
    if (now - this.leftAt < 500) return;
    this.leftAt = now;
    // (Not the lists of pieces: they are small, and hold what comes next.)
    const inLine = [...t.loadingTiles].filter((p) => p.internal.hasRenderableContent && t.parseQueue.has(p));
    for (const p of this.leftovers.find(now, inLine, (p) => t.usedSet.has(p))) t.lruCache.remove(p);
  }

  private view: PerspectiveCamera | null = null;
  /** `steady`: the map's work spread over the frames (mapPace.ts). */
  setSteady(on: boolean): void {
    if (on !== this.pace.on) this.pace.set(on);
  }

  private packer: PicturePacker | null = null;
  /** `packed`: map pictures at an eighth of the memory, where the device can (packPictures.ts). */
  packPictures(renderer: WebGLRenderer): void {
    if (this.packer || !PicturePacker.works(renderer)) return;
    // (A computer unpacks more pieces at once, and has more helpers to spare.)
    this.packer = new PicturePacker(this.mobile ? 2 : Math.min(5, Math.max(2, (navigator.hardwareConcurrency || 4) - 3)), renderer);
    this.tiles.registerPlugin(this.packer);
  }
  packText(): string {
    const p = this.packer;
    return p ? ` · pictures packed ${p.packed}${p.working ? ` (${Math.round(p.ms)} ms)` : ", then stopped"}` : "";
  }

  /** Load every map piece again (after a graphics reset: their pictures are gone). */
  reload(): void {
    this.reloading = performance.now();
    reloadTiles(this.tiles);
  }

  /** Refresh the credits line (once a second is plenty). */
  updateCredits(): void {
    const parts: string[] = [];
    for (const a of this.tiles.getAttributions()) if (a.type === "string") parts.push(String(a.value));
    const text = parts.join("; ");
    if (text === this.lastCredits) return;
    this.lastCredits = text;
    this.credits.innerHTML = `<span class="t2-google">Google</span> <span class="t2-data"></span>`;
    (this.credits.querySelector(".t2-data") as HTMLElement).textContent = text;
  }

  /** Ground height (ellipsoid metres) straight below an ECEF point, from the loaded tiles. */
  groundBelow(at: Vector3, up: Vector3, maxDrop = 4000): number | null {
    this.ray.set(_o.copy(at).addScaledVector(up, 500), _d.copy(up).negate());
    this.ray.far = maxDrop + 500;
    const hit = this.ray.intersectObject(this.tiles.group, true)[0];
    if (!hit) return null;
    return llhFromEcef(hit.point).height;
  }

  stats(): { drawn: number; mb: number; cacheMB: number; downloading: number; parsing: number } {
    const t = this.tiles as unknown as {
      visibleTiles: Set<unknown>;
      lruCache: { cachedBytes: number; maxBytesSize: number };
      stats: { downloading: number; parsing: number; queued: number };
    };
    return {
      drawn: t.visibleTiles.size,
      mb: Math.round(t.lruCache.cachedBytes / 1e6),
      cacheMB: Math.round(t.lruCache.maxBytesSize / 1e6),
      downloading: t.stats?.downloading ?? 0,
      parsing: (t.stats?.parsing ?? 0) + (t.stats?.queued ?? 0),
    };
  }

  /** Map pieces turned away so far because the memory for the map was full. */
  refused(): number {
    return (this.tiles as unknown as { stats?: { refused?: number } }).stats?.refused ?? 0;
  }

  /** True when nothing is downloading or waiting to be processed. */
  settled(): boolean {
    const s = this.stats();
    return this.tiles.root !== null && s.downloading === 0 && s.parsing === 0;
  }

  dispose(): void {
    this.tiles.dispose();
    this.packer?.dispose();
    this.scraps.destroy();
    this.pace.dispose();
    this.credits.remove();
  }
}

const _ball = new Sphere();
const _o = new Vector3();
const _d = new Vector3();
const _v = new Vector3();

/** What the map library knows of a piece (its own types leave these out). */
interface MapTile extends Ordered {
  /** The player's view asked for finer pieces here the last time it looked. */
  finer?: boolean;
  geometricError: number;
  traversal: { isLeaf: boolean; inFrustum: boolean };
  internal: { hasRenderableContent: boolean };
  engineData: { boundingVolume: Bounds };
}
type Bounds = LeanBounds | { distanceToPoint(p: Vector3): number; intersectsFrustum(f: never): boolean; getSphere(s: Sphere): void };
interface ViewError {
  inView: boolean;
  error: number;
  distanceFromCamera: number;
}
