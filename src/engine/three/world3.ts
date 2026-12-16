// Test2's worlds, drawn with three.js (engine3.ts). The build swaps this file in for
// src/world/world.ts (see vite.config.ts), so the game itself is the same in both copies.
//
// Phase 1: the cartoon map (offline terrain and pictures, trees, houses, puffy clouds, airport
// buildings). The photo map, Google's 3D map, place names and landmark pins follow.

import type { LatLon } from "../../sim/geo.ts";
import { CartoonDataCore } from "../../world/cartoonData.ts";
import { DetailGovernor } from "../../world/governor.ts";
import { Scenery } from "../../world/scenery.ts";
import { AirportBuildings } from "../../world/buildings.ts";
import { cloudPrefs } from "../../world/cloudPrefs.ts";
import { qualityLevel, type World, type WorldKind, type WorldOptions } from "../../world/types.ts";
import { QuadTerrain } from "./terrain.ts";
import { ThreeEngine } from "./engine3.ts";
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

export async function createWorld(container: HTMLElement, kind: WorldKind, opts: WorldOptions): Promise<World> {
  if (kind === "google" || kind === "ion") throw new Error("Test2 shows Google's 3D map from its next phase on");
  const q = qualityLevel(opts.quality);
  const touch = navigator.maxTouchPoints > 1;
  const cartoon = await loadCartoon();
  const ground = (lat: number, lon: number): number => (cartoon ? cartoon.height(lat, lon) : 0);
  const engine = new ThreeEngine(container, { quality: q, ground });

  // ---- Terrain ----
  let terrain: QuadTerrain | null = null;
  const sseBase = q === "high" ? 1.5 : 2;
  if (cartoon) {
    const b = cartoon.meta.bounds;
    const z0 = 6;
    const roots: [number, number, number][] = [];
    for (let x = tileX(b.west, z0); x <= tileX(b.east, z0); x++) for (let y = tileY(b.north, z0); y <= tileY(b.south, z0); y++) roots.push([z0, x, y]);
    const data = cartoon;
    terrain = new QuadTerrain(
      {
        height: (lat, lon) => data.height(lat, lon),
        imageAvailable: (x, y, z) => data.tileAvailable(x, y, z),
        imageUrl: (x, y, z) => `./world/tiles/${z}/${x}/${y}.webp`,
        roots,
        maxZoom: 15,
      },
      Math.min(8, engine.renderer.capabilities.getMaxAnisotropy()),
    );
    terrain.sseTarget = sseBase;
    terrain.buildPerFrame = touch ? 2 : 4;
    engine.scene.add(terrain.group);
  }

  // ---- Trees, houses, clouds and airport buildings (shared with the Cesium game) ----
  const scenery = new Scenery(engine, cartoon, q === "high" ? 1 : q === "medium" ? 0.75 : 0.4);
  const buildings = cartoon ? new AirportBuildings(engine, cartoon) : null;
  if (buildings) {
    scenery.blocked = (lat, lon, r) => buildings.occupied(lat, lon, r);
    buildings.onLoaded = () => scenery.refreshProps();
  }

  // ---- Detail governor: eases map detail, then resolution, while frames are slow ----
  const governor = new DetailGovernor({ max: 2.6, min: 0.85, window: 1.5 });
  const startedAt = performance.now();
  engine.onFrameTime = (ms) => {
    const now = performance.now();
    if (now - startedAt < 5000) return;
    const sc = governor.frame(now, ms);
    if (sc === null) return;
    if (terrain) terrain.sseTarget = sseBase * sc;
    engine.setResolutionScale(sc > 1.6 ? 1.6 / sc : 1);
  };
  engine.onBeforeDraw(() => {
    if (terrain && terrain.group.visible) terrain.update(engine.cam, container.clientHeight || innerHeight);
  });

  await engine.start();
  await engine.warmUp();

  let groundShown = true;
  const world: World = {
    kind: cartoon ? "cartoon" : "basic",
    engine,
    drawnGround: (lat, lon) => (groundShown ? ground(lat, lon) : undefined),
    groundHeight: (p: LatLon) => ground(p.lat, p.lon),
    groundHeightDetailed: async (p: LatLon) => ground(p.lat, p.lon),
    sampleHeights: async (points: LatLon[]) => points.map((p) => ground(p.lat, p.lon)),
    setGroundVisible(v: boolean) {
      groundShown = v;
      if (terrain) terrain.group.visible = v;
      scenery.setVisible(v);
      buildings?.setVisible(v);
    },
    groundReady: () => !terrain || terrain.ready(),
    exclude: [],
    cartoon,
    updateScenery(p, alt, agl) {
      scenery.update(p, alt, agl);
      buildings?.update(p);
    },
    obstacleTop(p, radius) {
      const a = scenery.obstacleTop(p, radius);
      const b = buildings ? buildings.obstacleTop(p, radius) : null;
      return a === null ? b : b === null ? a : Math.max(a, b);
    },
    setClouds(on: boolean) {
      cloudPrefs.on = on;
      scenery.setClouds(on);
    },
    perfStats() {
      const t = terrain?.stats;
      const info = engine.renderer.info;
      return `three.js · terrain ${t ? `${t.drawn} drawn, ${t.built} built, ${t.textures} pictures` : "none"} · ${info.render.calls} draws, ${Math.round(info.render.triangles / 1000)}k triangles · resolution ${engine.resolution.toFixed(2)}x · detail ${governor.scale.toFixed(2)}`;
    },
    placeNames: null,
    destroy() {
      scenery.destroy();
      buildings?.destroy();
      engine.destroy();
    },
  };
  return world;
}
