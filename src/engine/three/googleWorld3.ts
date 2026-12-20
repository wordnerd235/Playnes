// Google's Photorealistic 3D map in Test2 (three.js), the full game's version of the spike's
// GoogleTiles (google.ts): detail from the device's budget, eased by the frame-rate governor
// and at jet speed; the ground height read from the loaded tiles (rays, made fast with
// bounds trees built for a tile the first time a ray reaches it); runway heights loaded on
// purpose at flight start (a small camera over each point); Google's credits; and the place
// names and landmark stars.

import { Mesh, PerspectiveCamera, Raycaster, Sphere, Vector3, type BufferGeometry, type Intersection, type Object3D } from "three";
import { acceleratedRaycast, MeshBVH } from "three-mesh-bvh";
import { ALL_AIRPORTS } from "../../data/airports.ts";
import type { LatLon } from "../../sim/geo.ts";
import { cloudPrefs } from "../../world/cloudPrefs.ts";
import { detailBudget } from "../../world/device.ts";
import { DetailGovernor, governorMaxFor, speedDetailStep } from "../../world/governor.ts";
import { LandmarkPins, PlaceNames } from "../../world/placeNames.ts";
import { Scenery } from "../../world/scenery.ts";
import type { CartoonDataCore } from "../../world/cartoonData.ts";
import type { World, WorldOptions } from "../../world/types.ts";
import { ecefFromLLH, enuAxes, llhFromEcef } from "../geo.ts";
import { ThreeEngine } from "./engine3.ts";
import { GoogleTiles } from "./google.ts";

/** Ellipsoid minus sea level, roughly, in the eastern US (only for first guesses). */
const GEOID_GUESS = -32;
/** Rays start this high (ellipsoid metres): above any ground in the playable area. */
const RAY_TOP = 9000;

const _s = new Sphere();
/** Ray test for a Google tile: a bounds tree is built the first time a ray reaches it. */
function tileRaycast(this: Mesh, raycaster: Raycaster, intersects: Intersection[]): void {
  const g = this.geometry as BufferGeometry & { boundsTree?: MeshBVH };
  if (!g.boundsTree) {
    if (!g.boundingSphere) g.computeBoundingSphere();
    _s.copy(g.boundingSphere!).applyMatrix4(this.matrixWorld);
    if (!raycaster.ray.intersectsSphere(_s)) return;
    // `indirect`: the tile's own triangle order is left alone (it's already on the graphics chip).
    g.boundsTree = new MeshBVH(g, { indirect: true, maxLeafSize: 16 });
  }
  acceleratedRaycast.call(this, raycaster, intersects);
}

/** Sea-level height of the nearest airport, as a ground guess (good to a few hundred metres). */
function roughGround(lat: number, lon: number): number {
  let best = Infinity;
  let h = 0;
  const k = Math.cos((lat * Math.PI) / 180);
  for (const a of ALL_AIRPORTS) {
    const d = (a.lat - lat) ** 2 + ((a.lon - lon) * k) ** 2;
    if (d < best) [best, h] = [d, a.elevFt * 0.3048];
  }
  return h;
}

export async function createGoogleWorld3(container: HTMLElement, opts: WorldOptions, q: "high" | "medium" | "low", cartoon: CartoonDataCore | null): Promise<World> {
  const key = opts.googleKey ?? "";
  if (!key) throw new Error("no Google key");
  const b = detailBudget(q);
  const touch = navigator.maxTouchPoints > 1;

  // ---- Ground heights from the tiles ----
  let google: GoogleTiles | null = null;
  const ray = new Raycaster();
  (ray as unknown as { firstHitOnly: boolean }).firstHitOnly = true;
  const up = new Vector3();
  const top = new Vector3();
  const down = new Vector3();
  let rays = 0;
  /** The tiles' ground straight below a point (ellipsoid metres), or undefined. */
  const rayGround = (lat: number, lon: number): number | undefined => {
    if (!google) return undefined;
    rays++;
    enuAxes(lat, lon, undefined, undefined, up);
    ecefFromLLH(lat, lon, RAY_TOP, top);
    ray.set(top, down.copy(up).negate());
    ray.far = RAY_TOP + 200;
    const hit = ray.intersectObject(google.tiles.group, true)[0];
    return hit ? llhFromEcef(hit.point).height : undefined;
  };
  // The physics, the camera and the shadow ask about nearly the same spots many times a
  // second: answers are shared for a moment (like the Cesium game's).
  const memo: { lat: number; lon: number; h: number | undefined; t: number }[] = Array.from({ length: 6 }, () => ({ lat: 0, lon: 0, h: undefined, t: -1e9 }));
  let memoNext = 0;
  const groundAt = (lat: number, lon: number, precise = false): number | undefined => {
    const near = precise ? 3e-6 : 6e-5;
    const now = performance.now();
    for (const m of memo) if (now - m.t < 150 && Math.abs(m.lat - lat) < near && Math.abs(m.lon - lon) < near) return m.h;
    const h = rayGround(lat, lon);
    memo[memoNext] = { lat, lon, h, t: now };
    memoNext = (memoNext + 1) % memo.length;
    return h;
  };
  let lastGood = 0;
  /** Always a number (camera planes, shadow): the tiles' ground, else a guess. */
  const groundOrGuess = (lat: number, lon: number): number => {
    const h = groundAt(lat, lon);
    if (h !== undefined) return (lastGood = h);
    return lastGood || roughGround(lat, lon) + GEOID_GUESS;
  };

  const engine = new ThreeEngine(container, { quality: q, ground: groundOrGuess });
  google = new GoogleTiles(key, b.tilesCacheMB, container);
  const g = google;
  g.tiles.errorTarget = b.tilesSse;
  g.tiles.addEventListener("load-model", (e: { scene: Object3D }) => {
    e.scene.traverse((o) => {
      if ((o as Mesh).isMesh) (o as Mesh).raycast = tileRaycast;
    });
  });
  engine.scene.add(g.tiles.group);

  // ---- Clouds, landmark stars and place names (no cartoon trees or houses here) ----
  const scenery = new Scenery(engine, null, q === "high" ? 1 : q === "medium" ? 0.75 : 0.4);
  const labelGround = (lat: number, lon: number) => (cartoon?.inside(lat, lon) ? cartoon.height(lat, lon) : roughGround(lat, lon));
  const pins = new LandmarkPins(engine, labelGround);
  const places = new PlaceNames(engine, labelGround);

  // ---- Detail: base x frame-rate governor x speed ----
  // On iPads and phones a frame counts as slow over 40 ms (under 25 fps), and it never goes
  // sharper than the owner's setting by itself. The owner's speed test (20 Dec, iPad, Sharper):
  // the graphics chip is the limit, and fewer map pieces barely help (177 pieces 28 ms a frame,
  // 282 pieces 29 ms), but every change of detail swaps pieces on screen: "automatic" had 33
  // hitches against fixed detail's 5. With the old 24 ms mark, 40 fps already counted as
  // struggling, so it eased and swapped all the time for nothing.
  const governor = new DetailGovernor({ max: 2.6, min: touch ? 1 : 0.85, window: 1.5, slowMs: touch ? 40 : 24 });
  let govK = 1;
  let speedK = 1;
  let benchSse: number | null = null;
  // The owner's map detail setting: sharper loads finer map pieces (and keeps more in memory).
  let userK = 1;
  const applyDetail = () => {
    const t = benchSse ?? Math.min(72, b.tilesSse * userK * govK * speedK);
    g.tiles.errorTarget = t;
  };
  const startedAt = performance.now();
  engine.onFrameTime = (ms) => {
    const now = performance.now();
    if (now - startedAt < 5000 || benchSse !== null) return;
    const sc = governor.frame(now, ms);
    if (sc === null) return;
    applyGov(sc);
  };
  const applyGov = (sc: number, now = false) => {
    govK = sc;
    applyDetail();
    engine.setResolutionScale(sc > 1.6 ? 1.6 / sc : 1, now);
  };

  let frameNo = 0;
  // Watch for the map emptying while flying (owner, 20 Dec: "the Google tiles all go black and
  // slowly reload"): the pieces on screen falling to under a fifth of what was there a moment
  // before, without the camera jumping. Each time is counted and described in the performance
  // numbers, so a screenshot shows what the map was doing then.
  let tilesAvg = 0;
  const blankCam = new Vector3();
  let blanks = 0;
  let blankLast = "";
  let blankHeld = false;
  let probesActive = 0;
  engine.onBeforeDraw(() => {
    if (!g.tiles.group.visible) {
      tilesAvg = 0;
      return;
    }
    g.setBrightness(engine.bright);
    g.update(engine.cam, engine.renderer, container.clientWidth || innerWidth, container.clientHeight || innerHeight);
    if (++frameNo % 60 === 0) g.updateCredits();
    const n = g.tiles.visibleTiles.size;
    const jumped = blankCam.distanceToSquared(engine.cam.position) > 2000 * 2000;
    blankCam.copy(engine.cam.position);
    if (jumped) tilesAvg = n;
    else if (tilesAvg > 40 && n < tilesAvg * 0.2) {
      if (!blankHeld) {
        blankHeld = true;
        blanks++;
        const st = g.stats();
        blankLast = `${Math.round(tilesAvg)}->${n} tiles, ${st.mb}/${st.cacheMB} MB, loading ${st.downloading}+${st.parsing}, refused ${g.refused()}, probes ${probesActive}, detail ${g.tiles.errorTarget.toFixed(1)}, GL lost ${engine.contextLost}`;
        console.warn("Google map emptied:", blankLast);
      }
    } else if (n > tilesAvg * 0.5) blankHeld = false;
    if (!jumped) tilesAvg += (n - tilesAvg) * 0.05;
  });

  // The 3D map must answer: wait for its first file (a refused key fails here, and the game
  // falls back to the offline map).
  const rootLoaded = new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Google's 3D map didn't answer in 25 s")), 25_000);
    g.tiles.addEventListener("load-root-tileset", () => {
      clearTimeout(timer);
      resolve();
    });
    g.tiles.addEventListener("load-error", (e: { tile: unknown; error: unknown }) => {
      if (e.tile !== null) return;
      clearTimeout(timer);
      reject(e.error instanceof Error ? e.error : new Error(String(e.error)));
    });
  });
  await engine.start();
  try {
    // The tiles only load while asked to update: the frame loop does that once drawing starts.
    g.update(engine.cam, engine.renderer, container.clientWidth || innerWidth, container.clientHeight || innerHeight);
    await rootLoaded;
  } catch (e) {
    g.dispose();
    engine.destroy();
    throw e;
  }
  await engine.warmUp();

  /**
   * Heights at points far from the camera (runway ends at flight start): a small camera looks
   * down on each from 500 m, so the detailed tiles there load, then a ray reads the ground.
   */
  const sampleHeights = async (points: LatLon[]): Promise<(number | undefined)[]> => {
    const out: (number | undefined)[] = points.map(() => undefined);
    const probes: { cam: PerspectiveCamera; p: LatLon; guess: number }[] = [];
    const want = new Map<string, number[]>();
    points.forEach((p, i) => {
      const k = `${p.lat.toFixed(5)},${p.lon.toFixed(5)}`;
      const list = want.get(k);
      if (list) list.push(i);
      else want.set(k, [i]);
    });
    for (const [k, idx] of want) {
      const p = points[idx[0]];
      const guess = roughGround(p.lat, p.lon) + GEOID_GUESS;
      const cam = new PerspectiveCamera(25, 1, 5, 4000);
      const e = new Vector3(), n = new Vector3(), u = new Vector3();
      enuAxes(p.lat, p.lon, e, n, u);
      ecefFromLLH(p.lat, p.lon, guess + 500, cam.position);
      cam.up.copy(n);
      cam.lookAt(ecefFromLLH(p.lat, p.lon, guess));
      cam.updateMatrixWorld();
      cam.updateProjectionMatrix();
      probes.push({ cam, p, guess });
      void k;
    }
    // Fine tiles for the measurements: each little camera says it has a big screen (the map's
    // detail setting is shared by every camera, and lowering it for measuring flooded the main
    // view with fine pieces to load: on a phone nothing was drawn for many seconds).
    const probeRes = Math.min(2048, Math.round(256 * Math.max(1, g.tiles.errorTarget / 2)));
    // At most 24 at once (each loads a few tiles) at the start of a flight, behind the loading
    // screen; 2 at once while flying, so the measuring doesn't crowd out the map on screen.
    const perBatch = engine.rendering ? 2 : 24;
    for (let at = 0; at < probes.length; at += perBatch) {
      const batch = probes.slice(at, at + perBatch);
      probesActive += batch.length;
      for (const pr of batch) {
        g.tiles.setCamera(pr.cam);
        g.tiles.setResolution(pr.cam, probeRes, probeRes);
      }
      const t0 = performance.now();
      const done = new Set<number>();
      // A reading counts once loading has settled, or once it has held still (within 0.3 m)
      // for 1.5 s (coarse tiles give way to finer ones while loading).
      const last = batch.map(() => ({ h: NaN, since: 0 }));
      const take = (j: number, h: number) => {
        done.add(j);
        const pr = batch[j];
        for (const i of want.get(`${pr.p.lat.toFixed(5)},${pr.p.lon.toFixed(5)}`) ?? []) out[i] = h;
      };
      while (performance.now() - t0 < 15_000 && done.size < batch.length) {
        await new Promise((r) => setTimeout(r, 120));
        // The game may be behind the menus (not drawing): ask the tiles to load anyway.
        if (!engine.rendering) g.tiles.update();
        const settled = g.settled() && performance.now() - t0 > 1500;
        const now = performance.now();
        batch.forEach((pr, j) => {
          if (done.has(j)) return;
          const h = rayGround(pr.p.lat, pr.p.lon);
          if (h === undefined) return;
          const l = last[j];
          if (!(Math.abs(h - l.h) < 0.3)) {
            l.h = h;
            l.since = now;
          }
          if (settled || now - l.since > 1500) take(j, h);
        });
        if (settled) break;
      }
      // Out of time: the latest reading, if any.
      batch.forEach((_, j) => {
        if (!done.has(j) && Number.isFinite(last[j].h)) take(j, last[j].h);
      });
      for (const pr of batch) g.tiles.deleteCamera(pr.cam);
      probesActive -= batch.length;
    }
    return out;
  };

  // ---- The ground under the playne, always loaded in detail ----
  // The ground the playne flies over is read from the map pieces on screen. Those follow the
  // camera: looking up (free look) or away, the pieces under the playne left the view, and the
  // ones that stayed were coarse (their surface can sit tens of metres off the real one). Flying
  // low past an airport, the ground then read above the playne: it was put down on it, "Butter!"
  // (owner, 20 Dec). A small second camera looks straight down from 300 m above the ground under
  // the playne, so the pieces there stay loaded and fine whatever the main camera looks at.
  const groundCam = new PerspectiveCamera(40, 1, 5, 4000);
  const gcE = new Vector3(), gcN = new Vector3(), gcU = new Vector3(), gcAt = new Vector3();
  let groundCamOn = false;
  const followGround = (lat: number, lon: number) => {
    const h = groundOrGuess(lat, lon);
    enuAxes(lat, lon, gcE, gcN, gcU);
    ecefFromLLH(lat, lon, h + 300, groundCam.position);
    groundCam.up.copy(gcN);
    groundCam.lookAt(ecefFromLLH(lat, lon, h, gcAt));
    groundCam.updateMatrixWorld();
    groundCam.updateProjectionMatrix();
    if (!groundCamOn) {
      g.tiles.setCamera(groundCam);
      // About a third of a metre per pixel over the 220 m it sees: the fine pieces.
      g.tiles.setResolution(groundCam, 768, 768);
      groundCamOn = true;
    }
  };

  // What the map held when the graphics chip's memory was taken away (kept with the reset log).
  engine.glLostDetail = () => {
    const st = g.stats();
    return `${st.drawn} tiles, ${st.mb}/${st.cacheMB} MB, detail ${g.tiles.errorTarget.toFixed(1)}, res ${engine.resolution.toFixed(2)}x, look ${engine.tier}`;
  };

  let groundShown = true;
  const world: World = {
    kind: "google",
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
      tilesLoaded: () => g.settled(),
    },
    drawnGround: null,
    groundHeight: (p, precise) => (groundShown ? groundAt(p.lat, p.lon, precise) : undefined),
    groundHeightDetailed: async (p) => (groundShown ? groundAt(p.lat, p.lon, true) : undefined),
    sampleHeights,
    setGroundVisible(v: boolean) {
      groundShown = v;
      g.tiles.group.visible = v;
      scenery.setVisible(v);
      pins.setVisible(v);
      places.setGroundShown(v);
    },
    groundReady: () => g.settled(),
    exclude: [],
    cartoon,
    updateScenery(p, alt, agl) {
      if (groundShown) followGround(p.lat, p.lon);
      scenery.setPaintedClouds(!engine.volumetricClouds);
      scenery.update(p, alt, agl);
      places.update(p);
    },
    obstacleTop: (p, radius) => scenery.obstacleTop(p, radius),
    setMotion(speed: number) {
      // At jet speed the ground flashes past too fast for fine detail: ease it (up to 1.6x),
      // in three steps with a margin (it used to change with every 5% of speed, and each change
      // swaps map pieces on screen: hitches while speeding up or slowing down).
      // Past about 500 kt it eases further, to 2.2x by about 780 kt: low and that fast the map
      // can't load pieces as quickly as they pass (owner, 20 Dec: 773 kt at 800 ft, the map
      // emptied with 96 pieces waiting to be prepared).
      const raw = 1 + 0.6 * Math.min(1, Math.max(0, (speed - 90) / 160)) + 0.6 * Math.min(1, Math.max(0, (speed - 250) / 150));
      const k = speedDetailStep(speedK, raw);
      if (k === speedK) return;
      speedK = k;
      applyDetail();
    },
    setMapDetail(level: number) {
      const l = Math.max(1, Math.min(5, Math.round(level)));
      userK = [1.5, 1.2, 1, 0.75, 0.55][l - 1];
      // (Sharper and Sharpest keep extra map memory for coming back to places: on iPads and
      // phones a little, since that memory is where the graphics chip ran out, 20 Dec.)
      g.setCacheMB(b.tilesCacheMB * (touch ? [1, 1, 1, 1.15, 1.3] : [1, 1, 1, 1.4, 1.8])[l - 1]);
      engine.setSharpness(l);
      // Sharper and Sharpest: the frame-rate governor may only ease off a little, so the slow
      // frames that finer detail brings don't take the setting straight back (owner, 18 Dec:
      // the slider barely sharpened). A clamped scale applies at once.
      const sc = governor.setMax(governorMaxFor(l));
      if (sc !== null) applyGov(sc, true);
      else applyDetail();
    },
    setClouds(on: boolean) {
      cloudPrefs.on = on;
      scenery.setClouds(on);
    },
    perfStats() {
      const st = g.stats();
      const info = engine.renderer.info;
      // (On a line of its own: the overlay wraps long lines, and this one is long.)
      const blank = blanks ? `\nmap emptied ${blanks}x (last: ${blankLast})` : "";
      const gl = engine.glLostText();
      return `three.js · Google ${st.drawn} tiles, ${st.mb}/${st.cacheMB} MB, loading ${st.downloading}+${st.parsing} · detail ${g.tiles.errorTarget.toFixed(1)} · ${info.render.calls} draws, ${Math.round(info.render.triangles / 1000)}k triangles · resolution ${engine.resolution.toFixed(2)}x (changed ${engine.resChanges}) · ground rays ${rays} · look ${engine.tier}${gl}${blank}`;
    },
    benchmark(o) {
      // sse 0 is the speed test's "automatic": the game's own detail (base x governor x speed).
      // It used to be taken literally, a detail target of 0 (load the finest pieces everywhere),
      // and the frame rate fell through the floor on the iPad (owner, 20 Dec).
      benchSse = o && o.sse > 0 ? o.sse : null;
      if (o) engine.setResolutionScale(o.res);
      applyDetail();
    },
    placeNames: places,
    destroy() {
      scenery.destroy();
      pins.destroy();
      places.destroy();
      g.dispose();
      engine.destroy();
    },
  };
  void touch;
  return world;
}
