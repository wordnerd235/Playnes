// Google Photorealistic 3D Tiles in the three.js engine (Test2), via 3d-tiles-renderer.
// Tiles fade in instead of popping, hidden tiles give their graphics memory back quickly, and
// the photos are shown unlit (the sun is baked into them) at a brightness that matches the
// atmosphere's sunlight. Attribution (Google's logo and the data credits) is required.

import { Material, MeshBasicMaterial, Raycaster, Vector3, type Mesh, type Object3D, type PerspectiveCamera, type WebGLRenderer } from "three";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";
import { TilesRenderer } from "3d-tiles-renderer";
import { llhFromEcef } from "../geo.ts";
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

export class GoogleTiles {
  readonly tiles: TilesRenderer;
  private materials = new Set<MeshBasicMaterial>();
  private bright = new Vector3(1, 1, 1);
  private credits: HTMLElement;
  private lastCredits = "";
  private ray = new Raycaster();
  private unload: UnloadTilesPlugin;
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
    return Math.min(mb * 0.6, navigator.maxTouchPoints > 1 ? 64 : Infinity) * 1e6;
  }

  /** Change how much of the map may be kept in memory (MB). */
  setCacheMB(mb: number): void {
    this.tiles.lruCache.minBytesSize = mb * 0.75 * 1e6;
    this.tiles.lruCache.maxBytesSize = mb * 1e6;
    (this.unload as unknown as { bytesTarget: number }).bytesTarget = this.gpuKeepBytes(mb);
  }

  constructor(key: string, cacheMB: number, overlayParent: HTMLElement) {
    const tiles = new TilesRenderer();
    tiles.registerPlugin(new GoogleCloudAuthPlugin({ apiToken: key, autoRefreshToken: true, useRecommendedSettings: true }));
    const draco = new DRACOLoader().setDecoderPath("./draco/");
    tiles.registerPlugin(new GLTFExtensionsPlugin({ dracoLoader: draco }));
    tiles.registerPlugin(new TilesFadePlugin({ fadeDuration: 300 }));
    this.unload = new UnloadTilesPlugin({ delay: 2000, bytesTarget: this.gpuKeepBytes(cacheMB) });
    tiles.registerPlugin(this.unload);
    tiles.lruCache.minBytesSize = cacheMB * 0.75 * 1e6;
    tiles.lruCache.maxBytesSize = cacheMB * 1e6;
    // Spread tile work over frames (phones and iPads: 1 parse per frame).
    const mobile = navigator.maxTouchPoints > 1;
    this.mobile = mobile;
    tiles.parseQueue.maxJobs = mobile ? 1 : 3;
    tiles.downloadQueue.maxJobsPerOrigin = mobile ? 6 : 10;
    tiles.addEventListener("load-model", (e: { scene: Object3D }) => {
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
    tiles.addEventListener("dispose-model", (e: { scene: Object3D }) => {
      e.scene.traverse((o) => {
        const m = (o as Mesh).material as MeshBasicMaterial | undefined;
        if (m) this.materials.delete(m);
      });
    });
    this.tiles = tiles;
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

  update(camera: PerspectiveCamera, renderer: WebGLRenderer, cssW: number, cssH: number): void {
    const t = this.tiles;
    // iPads and phones prepare one piece a frame, to keep frames even; with a long line waiting
    // (flying fast and low: 96 waiting when the owner's map emptied, 20 Dec), two.
    if (this.mobile) {
      const st = (t as unknown as { stats?: { parsing?: number; queued?: number } }).stats;
      const waiting = (st?.parsing ?? 0) + (st?.queued ?? 0);
      // (After a graphics reset the map is gone anyway: as fast as it can until most is back.)
      if (this.reloading && performance.now() > this.reloading + 1500 && waiting < 12) this.reloading = 0;
      const jobs = this.reloading ? 8 : waiting > 24 ? 2 : 1;
      if (t.parseQueue.maxJobs !== jobs) t.parseQueue.maxJobs = jobs;
    }
    t.setCamera(camera);
    // Detail in CSS pixels, like Cesium's, so changing the drawing resolution keeps the detail.
    t.setResolution(camera, cssW, cssH);
    t.update();
    void renderer;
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
    this.credits.remove();
  }
}

const _o = new Vector3();
const _d = new Vector3();
