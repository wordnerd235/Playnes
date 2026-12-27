// Test2's worlds, drawn with three.js (engine3.ts). The build swaps this file in for
// src/world/world.ts (see vite.config.ts), so the game itself is the same in both copies.
//
// Phase 1: the cartoon map (offline terrain and pictures, trees, houses, puffy clouds, airport
// buildings) and the photo map (aerial photos over it, real buildings, bridges and trees).
// Google's 3D map: googleWorld3.ts. Every map has landmark stars and place names (a HUD button).

import type { LatLon } from "../../sim/geo.ts";
import { CartoonDataCore } from "../../world/cartoonData.ts";
import { DetailGovernor, governorMaxFor } from "../../world/governor.ts";
import { Scenery } from "../../world/scenery.ts";
import { AirportBuildings } from "../../world/buildings.ts";
import { cloudPrefs } from "../../world/cloudPrefs.ts";
import { qualityLevel, type World, type WorldKind, type WorldOptions } from "../../world/types.ts";
import { RoomFit } from "./detailShare.ts";
import { PicturePacker } from "./packPictures.ts";
import { RoofPictures } from "./roofPictures.ts";
import { PhotoPatches } from "../../world/photoData.ts";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";
import { Vector3, type Mesh, type MeshBasicMaterial, type Object3D } from "three";
import { TilesRenderer } from "3d-tiles-renderer";
import { GLTFExtensionsPlugin, TilesFadePlugin } from "3d-tiles-renderer/plugins";
import { reloadTiles } from "./google.ts";
import { QuadTerrain } from "./terrain.ts";
import { enuAxes, llhFromEcef } from "../geo.ts";
import { ThreeEngine } from "./engine3.ts";
import { createGoogleWorld3 } from "./googleWorld3.ts";
import { LandmarkPins, PlaceNames } from "../../world/placeNames.ts";
import "./t3.css";

export { qualityLevel, setGraphicsRecoveredHandler, type BenchSettings, type World, type WorldKind, type WorldOptions } from "../../world/types.ts";

let cartoonCache: Promise<CartoonDataCore | null> | null = null;
export function loadCartoon(): Promise<CartoonDataCore | null> {
  cartoonCache ??= CartoonDataCore.load("./world/").catch((e) => {
    console.warn("offline world data unavailable", e);
    return null;
  });
  return cartoonCache;
}

/** Web Mercator tile column/row containing a point. */
function tileX(lon: number, z: number): number {
  return Math.floor(((lon + 180) / 360) * 2 ** z);
}
function tileY(lat: number, z: number): number {
  const r = (lat * Math.PI) / 180;
  return Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** z);
}

/**
 * How bright the photo map's photos and roofs are shown. The sun is already in the photos, so lighting
 * them again washed towns out to near white: about twice as bright as Google's map of the same place
 * (measured over Mobile, 24 Dec 2026). Test2 keeps its look.
 */
const PHOTO_GAIN = typeof __TEST3__ !== "undefined" && __TEST3__ ? 0.5 : 1;
/** The New York photos are darker themselves. */
const DARK_GAIN = 0.85;

export async function createWorld(container: HTMLElement, kind: WorldKind, opts: WorldOptions): Promise<World> {
  if (kind === "ion") throw new Error("Test2 doesn't show Cesium ion's map");
  const q = qualityLevel(opts.quality);
  const touch = navigator.maxTouchPoints > 1;
  const cartoon = await loadCartoon();
  if (kind === "google") return createGoogleWorld3(container, opts, q, cartoon);
  let treesArrived = (_what: "trees" | "heights"): void => undefined;
  const photo = kind === "photo" ? await PhotoPatches.loadAll((what) => treesArrived(what)).catch((e) => (console.warn("photo map unavailable", e), null)) : null;
  const cartoonGround = (lat: number, lon: number): number => (cartoon ? cartoon.height(lat, lon) : 0);
  const ground = photo ? (lat: number, lon: number) => photo.height(lat, lon, () => cartoonGround(lat, lon)) : cartoonGround;
  const engine = new ThreeEngine(container, { quality: q, ground });

  // ---- Terrain ----
  let terrain: QuadTerrain | null = null;
  /** Test3's photo map: detail ahead first, every picture packed, frames that count as slow as on Google's map. */
  const next = !!photo && PHOTO_GAIN !== 1;
  const sseBase = q === "high" || next ? 1.5 : 2;
  if (cartoon) {
    const b = cartoon.meta.bounds;
    const z0 = 6;
    const roots: [number, number, number][] = [];
    const seen = new Set<string>();
    const addRoots = (bx: { west: number; east: number; south: number; north: number }) => {
      for (let x = tileX(bx.west, z0); x <= tileX(bx.east, z0); x++)
        for (let y = tileY(bx.north, z0); y <= tileY(bx.south, z0); y++) {
          const k = `${x}/${y}`;
          if (seen.has(k)) continue;
          seen.add(k);
          roots.push([z0, x, y]);
        }
    };
    addRoots(b);
    if (photo) for (const bx of photo.boxes()) addRoots(bx);
    const data = cartoon;
    terrain = new QuadTerrain(
      {
        height: ground,
        heightReady: photo ? (z, x, y) => photo.heightReady(z, x, y) : undefined,
        imageAvailable: (x, y, z) => data.tileAvailable(x, y, z),
        imageUrl: (x, y, z) => `./world/tiles/${z}/${x}/${y}.webp`,
        roots,
        maxZoom: 15,
        overlay: photo ? { url: (x, y, z) => photo.tileUrl(x, y, z), maxZoom: photo.maxZoom, tileSize: 512 } : undefined,
      },
      Math.min(8, engine.renderer.capabilities.getMaxAnisotropy()),
    );
    terrain.sseTarget = sseBase;
    // Phones: map pictures in at most ~110 MB of graphics memory (about 75 photos).
    // (Packed, 110 MB is over 600.)
    terrain.pictureBudgetMB = touch ? 110 : 400;
    terrain.focus = next;
    terrain.buildPerFrame = touch ? 2 : 4;
    engine.scene.add(terrain.group);
  }

  // ---- Trees, houses, clouds and airport buildings (shared with the Cesium game) ----
  const scenery = new Scenery(engine, cartoon, q === "high" ? 1 : q === "medium" ? 0.75 : 0.4);
  const buildings = cartoon ? new AirportBuildings(engine, cartoon) : null;
  const onPhoto = (lat: number, lon: number) => (photo ? photo.covers(lat, lon) : false);
  // Landmark stars and (a HUD button) town and city names, on every map in Test2.
  const pins = new LandmarkPins(engine, (l) => ground(l.lat, l.lon) + (l.tall ?? 0) * 0.3048);
  const places = new PlaceNames(engine, ground);
  if (photo) {
    scenery.realTrees = PHOTO_GAIN !== 1;
    scenery.photo = { covers: onPhoto, tree: (lat, lon) => photo.treeAt(lat, lon), ground };
    treesArrived = (what) => (what === "heights" ? scenery.forgetProps() : scenery.refreshProps());
  }
  if (buildings) {
    // Cartoon houses and trees never grow through the airport buildings, nor over the photos
    // (which have the real ones).
    if (photo) buildings.skip = onPhoto;
    scenery.blocked = (lat, lon, r) => onPhoto(lat, lon) || buildings.occupied(lat, lon, r);
    buildings.onLoaded = () => scenery.refreshProps();
  }

  // How bright the photos here are shown (by the nearest area: areas are far apart).
  let gain = PHOTO_GAIN;
  // Whose photos and data these are (shown on the map, as their licences ask).
  let credits: HTMLElement | null = null;
  let packer: PicturePacker | null = null;
  if (photo && terrain) {
    terrain.water.uPhoto.value = gain;
    if (PHOTO_GAIN !== 1) terrain.water.uPlain.value = 1;
    if (PHOTO_GAIN !== 1) {
      if (engine.tier !== "low") terrain.water.uGrain.value = 0.55;
      if (PicturePacker.works(engine.renderer)) packer = terrain.packer = new PicturePacker(Math.min(4, Math.max(2, (navigator.hardwareConcurrency || 4) - 4)), engine.renderer);
    }
    credits = document.createElement("div");
    credits.className = "t2-credits";
    credits.textContent = photo.attribution;
    container.append(credits);
  }

  // ---- The photo map's real buildings and bridges (3D Tiles) ----
  const towers: TilesRenderer[] = [];
  let roofs: RoofPictures | null = null;
  /** Which area a list of blocks is of: one far from here isn't gone through in every frame. */
  const areaOf = new Map<TilesRenderer, { west: number; south: number; east: number; north: number }>();
  const farFrom = (t: TilesRenderer, at: { lat: number; lon: number }) => {
    const b = areaOf.get(t);
    return !!b && t.visibleTiles.size === 0 && (at.lat < b.south - 0.5 || at.lat > b.north + 0.5 || at.lon < b.west - 0.6 || at.lon > b.east + 0.6);
  };
  const unlit = new Set<MeshBasicMaterial>();
  const litAt = new Vector3(-1, -1, -1);
  if (photo) {
    // One decoder helper on phones (each holds its own memory).
    const draco = new DRACOLoader().setDecoderPath("./draco/").setWorkerLimit(touch ? 1 : 2);
    roofs = packer ? new RoofPictures(packer, engine.renderer, touch ? 320 : 512) : null;
    for (const { url, box } of photo.tilesets()) {
      const t = new TilesRenderer(url);
      t.registerPlugin(new GLTFExtensionsPlugin({ dracoLoader: draco, plugins: roofs ? [roofs.noting] : [] } as never));
      if (roofs) t.registerPlugin(roofs.plugin());
      t.registerPlugin(new TilesFadePlugin({ fadeDuration: 300 }));
      t.errorTarget = 16;
      // Unpacked, 40 MB held a seventh of the buildings in view over Mobile: the rest was turned away again
      // and again, and hardly one stood (owner's iPad, 25 Dec). Packed and in one store (roofPictures.ts), their shapes are all that counts here.
      t.lruCache.maxBytesSize = (touch ? (roofs ? 60 : 40) : 150) * 1e6;
      t.lruCache.minBytesSize = t.lruCache.maxBytesSize * 0.7;
      // (With packed pictures a block mostly waits for work done in the background.)
      t.parseQueue.maxJobs = roofs ? 6 : touch ? 1 : 3;
      // The buildings' photos are unlit (the sun is in them): shown at the sunlit ground's
      // brightness, like the Google map's.
      t.addEventListener("load-model", (e: { scene: Object3D }) => {
        e.scene.traverse((o) => {
          // The graphics chip keeps the shape; the copy here isn't needed after it's sent.
          const g = (o as Mesh).geometry;
          if (g) {
            g.computeBoundingSphere();
            for (const a of Object.values(g.attributes)) if ("onUpload" in a) a.onUpload(freeArray);
            g.index?.onUpload(freeArray);
          }
          const m = (o as Mesh).material as MeshBasicMaterial | undefined;
          if (m?.isMeshBasicMaterial) {
            m.color.setRGB(engine.bright.x, engine.bright.y, engine.bright.z).multiplyScalar(gain);
            unlit.add(m);
          }
        });
      });
      t.addEventListener("dispose-model", (e: { scene: Object3D }) => {
        e.scene.traverse((o) => unlit.delete((o as Mesh).material as MeshBasicMaterial));
      });
      if (next) {
        // (The library asks every plugin about every block, making little objects each time; none answers: see google.ts.)
        const direct = t as unknown as Record<"calculateTileViewError" | "calculateTileViewErrorWithPlugin", (tile: unknown, target: unknown) => void>;
        direct.calculateTileViewErrorWithPlugin = (tile, target) => direct.calculateTileViewError(tile, target);
        areaOf.set(t, box);
      }
      engine.scene.add(t.group);
      towers.push(t);
    }
  }

  // ---- Detail governor: eases map detail, then resolution, while frames are slow ----
  // (On iPads and phones, as on Google's map: slow is over 40 ms, and never sharper than the setting by itself.)
  const governor = new DetailGovernor(next && touch ? { max: 2.6, min: 1, window: 1.5, slowMs: 40 } : { max: 2.6, min: 0.85, window: 1.5 });
  // No more buildings than there is room for (detailShare.ts).
  const fit = new RoomFit(4);
  let fitT = 0;
  const startedAt = performance.now();
  engine.onFrameTime = (ms) => {
    const now = performance.now();
    if (now - startedAt < 5000) return;
    const sc = governor.frame(now, ms);
    if (sc === null) return;
    applyGov(sc);
  };
  const towersDetail = () => {
    for (const t of towers) t.errorTarget = 16 * Math.min(governor.scale, 2) * fit.k;
  };
  const applyGov = (sc: number, now = false) => {
    if (terrain) terrain.sseTarget = sseBase * sc;
    towersDetail();
    engine.setResolutionScale(sc > 1.6 ? 1.6 / sc : 1, now);
  };
  engine.onBeforeDraw(() => {
    if (terrain && terrain.group.visible) {
      terrain.update(engine.cam, engine.realSize.h);
      // Water: ripples on the medium and high looks; their position from the camera's, wrapped.
      const w = terrain.water;
      w.uRipple.value = engine.tier === "low" ? 0 : 1;
      w.uTime.value = performance.now() / 1000;
      const c = engine.cam.position;
      const P = 1024;
      w.uCamFrac.value.set(((c.x % P) + P) % P, ((c.y % P) + P) % P, ((c.z % P) + P) % P);
    }
    if (unlit.size && litAt.distanceTo(engine.bright) > engine.bright.length() * 0.01) {
      litAt.copy(engine.bright);
      for (const m of unlit) m.color.setRGB(litAt.x, litAt.y, litAt.z).multiplyScalar(gain);
    }
    if (next && towers.length && performance.now() - fitT > 500) {
      fitT = performance.now();
      const c = towers[0].lruCache as unknown as { usedSet: Set<unknown>; maxBytesSize: number; cachedBytes: number };
      let refused = 0;
      for (const t of towers) refused += (t as unknown as { stats: { refused: number } }).stats.refused;
      if (fit.update(fitT, refused, c.cachedBytes / c.maxBytesSize - 0.1, 0, 0)) towersDetail();
    }
    roofs?.update();
    const here = llhFromEcef(engine.cam.position);
    for (const t of towers) {
      if (!t.group.visible || farFrom(t, here)) continue;
      t.setCamera(engine.cam);
      t.setResolution(engine.cam, engine.realSize.w, engine.realSize.h);
      t.update();
    }
  });

  // A world asleep behind the menus (or the flying map while the menus show the other one)
  // lets go of its detailed map pictures and buildings after a few seconds.
  let asleepSince = 0;
  const sleepCheck = setInterval(() => {
    if (engine.rendering) {
      asleepSince = 0;
      return;
    }
    asleepSince ||= performance.now();
    if (performance.now() - asleepSince < 4000) return;
    terrain?.trim();
    for (const t of towers) t.lruCache.unloadUnusedContent?.();
  }, 2000);

  // The graphics chip's memory came back blank: the ground's and buildings' shapes and pictures
  // were let go of once sent, so they are made again.
  engine.onGraphicsReset(() => {
    terrain?.rebuild();
    roofs?.reset();
    for (const t of towers) reloadTiles(t);
  });

  await engine.start();
  await engine.warmUp();

  let groundShown = true;
  const world: World = {
    kind: photo ? "photo" : cartoon ? "cartoon" : "basic",
    ...(photo
      ? {
          photoCovers: onPhoto,
          runwayGround: (p: LatLon) => ground(p.lat, p.lon),
          photoRunway: (code: string) => {
            const r = PHOTO_GAIN !== 1 ? photo.runway(code) : null;
            return r && { ...r, ground };
          },
          photoAreas: photo.boxes(),
          photoTallTop: (p: LatLon, r: number) => photo.tallTop(p, r),
          photoTree: (lat: number, lon: number) => photo.treeAt(lat, lon),
        }
      : {}),
    engine,
    debug: {
      camera() {
        const at = llhFromEcef(engine.cam.position);
        const e = new Vector3(), n = new Vector3(), u = new Vector3();
        enuAxes(at.lat, at.lon, e, n, u);
        const d = engine.cam.getWorldDirection(new Vector3());
        const deg = 180 / Math.PI;
        return { ...at, heading: (Math.atan2(d.dot(e), d.dot(n)) * deg + 360) % 360, pitch: Math.asin(Math.max(-1, Math.min(1, d.dot(u)))) * deg };
      },
      shown: () => engine.rendering && (container.closest(".world-layer") as HTMLElement | null)?.style.display !== "none",
      tilesLoaded: () => !terrain || terrain.ready(),
      terrainZoom: (lat: number, lon: number) => (terrain ? terrain.drawnZoom(lat, lon) : -1),
    },
    // The ground as drawn (the terrain's mesh where it shows; distant pieces are coarse and can
    // be tens of metres off the real ground on hills): the playne sits on, and only hits, what
    // is on screen. The exact ground where nothing is drawn yet.
    drawnGround: (lat, lon) => (groundShown ? (terrain ? terrain.drawnHeight(lat, lon) : ground(lat, lon)) : undefined),
    groundHeight: (p: LatLon) => (terrain && groundShown ? terrain.drawnHeight(p.lat, p.lon) ?? ground(p.lat, p.lon) : ground(p.lat, p.lon)),
    groundHeightDetailed: async (p: LatLon) => ground(p.lat, p.lon),
    sampleHeights: async (points: LatLon[]) => points.map((p) => ground(p.lat, p.lon)),
    setGroundVisible(v: boolean) {
      groundShown = v;
      if (terrain) terrain.group.visible = v;
      scenery.setVisible(v);
      buildings?.setVisible(v);
      pins.setVisible(v);
      places.setGroundShown(v);
      for (const t of towers) t.group.visible = v;
    },
    groundReady: () => !terrain || terrain.ready(),
    exclude: [],
    cartoon,
    updateScenery(p, alt, agl) {
      photo?.near(p);
      if (photo && PHOTO_GAIN !== 1 && terrain) {
        const g = photo.darkNear(p.lat, p.lon) ? DARK_GAIN : PHOTO_GAIN;
        if (g !== gain) {
          gain = terrain.water.uPhoto.value = g;
          litAt.set(-1, -1, -1); // (the buildings follow)
        }
      }
      scenery.setPaintedClouds(!engine.volumetricClouds);
      scenery.update(p, alt, agl);
      buildings?.update(p);
      places.update(p);
    },
    obstacleTop(p, radius) {
      let best: number | null = null;
      for (const t of [scenery.obstacleTop(p, radius), buildings ? buildings.obstacleTop(p, radius) : null, photo ? photo.tallTop(p, radius) : null]) {
        if (t !== null && (best === null || t > best)) best = t;
      }
      return best;
    },
    setClouds(on: boolean) {
      cloudPrefs.on = on;
      scenery.setClouds(on);
    },
    setMapDetail(level: number) {
      const l = Math.max(1, Math.min(5, Math.round(level)));
      engine.setSharpness(l);
      // Sharper and Sharpest: the governor may only ease off a little (see googleWorld3).
      const sc = governor.setMax(governorMaxFor(l));
      if (sc !== null) applyGov(sc, true);
    },
    perfStats() {
      const t = terrain?.stats;
      const info = engine.renderer.info;
      return `three.js · terrain ${t ? `${t.drawn} drawn, ${t.built} built, ${t.textures} pictures (${Math.round((terrain?.pictureBytes ?? 0) / 1e6)} MB${terrain && terrain.memScale > 1.01 ? `, eased ${terrain.memScale.toFixed(1)}x` : ""})` : "none"} · ${info.render.calls} draws, ${Math.round(info.render.triangles / 1000)}k triangles · resolution ${engine.resolution.toFixed(2)}x (changed ${engine.resChanges}) · detail ${governor.scale.toFixed(2)}${roofs ? ` · ${roofs.text()}${fit.k > 1 ? `, buildings eased ${fit.k.toFixed(1)}x` : ""}` : ""}`;
    },
    placeNames: places,
    destroy() {
      scenery.destroy();
      pins.destroy();
      places.destroy();
      buildings?.destroy();
      clearInterval(sleepCheck);
      for (const t of towers) t.dispose();
      roofs?.dispose();
      credits?.remove();
      packer?.dispose();
      engine.destroy();
    },
  };
  return world;
}

function freeArray(this: { array: ArrayLike<number> | null }): void {
  this.array = null;
}
