// Google's Photorealistic 3D map in Test2 (three.js), the full game's version of the spike's
// GoogleTiles (google.ts): detail from the device's budget, eased by the frame-rate governor
// and at jet speed; the ground height with how sure it is, from every loaded map piece
// (groundIndex.ts, the one place the ground is read); runway heights measured on purpose
// (a small camera over each point); Google's credits; and the place names and landmark stars.

import { geoid } from "../../data/geoid.ts";
import { landmarkTop } from "../../data/landmarks.ts";
import { Vector3 } from "three";
import { ALL_AIRPORTS } from "../../data/airports.ts";
import type { LatLon } from "../../sim/geo.ts";
import { cloudPrefs } from "../../world/cloudPrefs.ts";
import { detailBudget } from "../../world/device.ts";
import { glide, RoomFit } from "./detailShare.ts";
import { mapShare, readGlLost } from "./glCare.ts";
import { deviceClass } from "../../world/device.ts";
import { DetailGovernor, governorMaxFor, speedDetailStep } from "../../world/governor.ts";
import { LandmarkPins, PlaceNames } from "../../world/placeNames.ts";
import { Scenery } from "../../world/scenery.ts";
import type { CartoonDataCore } from "../../world/cartoonData.ts";
import type { GroundFix, World, WorldOptions } from "../../world/types.ts";
import { enuAxes, llhFromEcef } from "../geo.ts";
import { ThreeEngine } from "./engine3.ts";
import { GoogleTiles } from "./google.ts";
import { SeaBack, seaTop } from "./seaBack.ts";
import { fixKnown, setPlainRaysFirst, setQuickTrees, TileGround } from "./groundIndex.ts";

/** Ellipsoid minus sea level, roughly, in the eastern US (only for first guesses). */
const GEOID_GUESS = -32;
/** No sea's surface is higher than this on the map's scale (spares looking it up over land). */
const seaLevelMost = -26;

/** Is this near the coast, or out at sea: is the nearest airport a low one? (Not over Death Valley, which
 *  lies below the sea.) */
function nearSea(lat: number, lon: number): boolean {
  const h = roughGround(lat, lon);
  return h > -5 && h < 60;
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

  // ---- Ground heights: one index of every loaded map piece (groundIndex.ts) ----
  let ground: TileGround | null = null;
  // The physics, the camera and the shadow ask about nearly the same spots many times a
  // second: answers are shared for a moment.
  const memo: { lat: number; lon: number; f: GroundFix | undefined; t: number }[] = Array.from({ length: 6 }, () => ({ lat: 0, lon: 0, f: undefined, t: -1e9 }));
  let memoNext = 0;
  const fixAt = (lat: number, lon: number, precise = false): GroundFix | undefined => {
    if (!ground) return undefined;
    const near = precise ? 3e-6 : 6e-5;
    const now = performance.now();
    for (const m of memo) if (now - m.t < 150 && Math.abs(m.lat - lat) < near && Math.abs(m.lon - lon) < near) return m.f;
    let f = ground.fix(lat, lon);
    // Out at sea the map is the sea bed: the ground is the water's surface (seaBack.ts).
    if (f && f.h < seaLevelMost && nearSea(lat, lon)) {
      const top = seaTop(lat, lon);
      if (f.h < top) f = { ...f, h: top };
    }
    memo[memoNext] = { lat, lon, f, t: now };
    memoNext = (memoNext + 1) % memo.length;
    return f;
  };
  let lastGood = 0;
  /** Always a number (camera planes, shadow): the map's ground (known or not), else a guess. */
  const groundOrGuess = (lat: number, lon: number): number => {
    const f = fixAt(lat, lon);
    if (f) return (lastGood = f.h);
    return lastGood || roughGround(lat, lon) + GEOID_GUESS;
  };

  const engine = new ThreeEngine(container, { quality: q, ground: groundOrGuess });
  const google = new GoogleTiles(key, b.tilesCacheMB, container);
  const g = google;
  g.tiles.errorTarget = b.tilesSse;
  ground = new TileGround(g.tiles);
  const gi = ground;
  engine.scene.add(g.tiles.group);
  g.setSlant(engine.tune.slant, engine.renderer);
  g.setFocus(engine.tune.focusMap);
  g.setSteady(engine.tune.steady);
  setQuickTrees(engine.tune.steady);
  setPlainRaysFirst(deviceClass() === "desktop");
  if (engine.tune.packed) g.packPictures(engine.renderer);

  // ---- Clouds, landmark stars and place names (no cartoon trees or houses here) ----
  const scenery = new Scenery(engine, null, q === "high" ? 1 : q === "medium" ? 0.75 : 0.4);
  const labelGround = (lat: number, lon: number) => (cartoon?.inside(lat, lon) ? cartoon.height(lat, lon) : roughGround(lat, lon));
  const pins = new LandmarkPins(engine, (l) => landmarkTop(l) + geoid(l.lat, l.lon));
  const places = new PlaceNames(engine, labelGround);

  // ---- Detail: base x frame-rate governor x speed ----
  // On iPads and phones a frame counts as slow over 40 ms (under 25 fps), and it never goes
  // sharper than the owner's setting by itself. The owner's speed test (20 Dec, iPad, Sharper):
  // the graphics chip is the limit, and fewer map pieces barely help (177 pieces 28 ms a frame,
  // 282 pieces 29 ms), but every change of detail swaps pieces on screen: "automatic" had 33
  // hitches against fixed detail's 5. With the old 24 ms mark, 40 fps already counted as
  // struggling, so it eased and swapped all the time for nothing.
  // (Computers the same since 28 Dec: the owner's laptop runs at 49 fps with 360 pieces and with 440. With the old marks the
  // detail went up and down by a fifth all through the flight, on top of the limit below: "loading of tiles
  // about midway into the distance". The drawing resolution looks after the frame rate down to 30 fps.)
  const governor = new DetailGovernor({ max: 2.6, min: 1, window: 1.5, slowMs: touch ? 40 : 34 });
  let govK = 1;
  let speedK = 1;
  let benchSse: number | null = null;
  let mapLeftOut = false;
  // No more map than there is room for (detailShare.ts).
  const fit = new RoomFit();
  let fitT = 0;
  // (device.ts counts for the Cesium engine, whose pieces cost far more. The owner's iPad, 23 Dec, at
  // Sharper: 1.5 times cost 3 ms a frame before `steady`; with it, 1.6 times still ran at 60 fps.)
  // (A computer had no limit at all. Low over Kingsport the owner's laptop asked for more than 1,000 pieces, 27 Dec: its
  // chip drew them at 45 fps, and loading them kept it busy all the time.)
  const most = (touch ? b.maxTiles : { low: 150, medium: 220, high: 300 }[q]) * engine.tune.pieces;
  let maxPieces = most;
  let benchPieces = 1;
  // The owner's map detail setting: sharper loads finer map pieces (and keeps more in memory).
  let userK = 1;
  const applyDetail = () => {
    const t = Math.min(72, (benchSse ?? b.tilesSse * userK * govK * speedK) * (engine.tune.focusMap ? fit.k : 1));
    goal = t;
    // At once: a setting changed, a big change (a teleport, no room at all), the speed test.
    if (!glides || benchSse !== null || !engine.tune.steady || t > g.tiles.errorTarget * 1.6) g.tiles.errorTarget = t;
  };
  /** The map detail setting, 1-5. */
  let detailLevel = 3;
  /** How many pieces to draw and how much to keep: by the setting, less after a graphics reset (glCare.ts). */
  const holdMap = () => {
    const share = mapShare(readGlLost(), Date.now());
    // (Until 28 Dec the setting never got here, a mix-up of two names. Computers now get what was meant; iPads
    // and phones keep what they have really been flying with, which is known to fit their graphics memory.)
    const l = touch ? 2 : detailLevel - 1;
    maxPieces = most * [0.7, 0.85, 1, 1.2, 1.5][l] * share;
    g.share = share;
    g.setCacheMB(b.tilesCacheMB * [1, 1, 1, 1.4, 1.8][l] * share);
  };
  let goal = b.tilesSse;
  let glideT = 0;
  /** Room and speed change the detail while flying: smoothly (detailShare.ts). */
  let glides = false;
  const smoothly = () => {
    glides = true;
    applyDetail();
    glides = false;
  };
  holdMap();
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
    // (On a computer gently: a step swapped a hundred pieces in one frame.)
    if (touch || now) applyDetail();
    else smoothly();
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
  const sea = new SeaBack(engine.scene, nearSea);
  engine.onBeforeDraw(() => {
    sea.update(engine.cam.position, engine.bright, g.tiles.group.visible);
    if (!g.tiles.group.visible) {
      tilesAvg = 0;
      return;
    }
    const now = performance.now();
    if (g.tiles.errorTarget !== goal) g.tiles.errorTarget = glide(g.tiles.errorTarget, goal, (now - glideT) / 1000);
    glideT = now;
    g.setBrightness(engine.bright);
    g.update(engine.cam, engine.renderer, engine.realSize.w, engine.realSize.h);
    if (++frameNo % 60 === 0) g.updateCredits();
    if (engine.tune.focusMap && performance.now() - fitT > 500) {
      fitT = performance.now();
      if (fit.update(fitT, g.refused(), g.memoryNeeded(), maxPieces ? g.piecesWanted() / (maxPieces * benchPieces) : 0, g.listsComing())) smoothly();
    }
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
    g.update(engine.cam, engine.renderer, engine.realSize.w, engine.realSize.h);
    await rootLoaded;
  } catch (e) {
    g.dispose();
    engine.destroy();
    throw e;
  }
  await engine.warmUp();

  /**
   * Known ground heights at points far from the camera (runway ends at flight start and as the
   * playne comes near an airport): see TileGround.measure. Undefined where the ground there
   * didn't become known in time (the game then uses the published height until it does).
   */
  const sampleHeights = async (points: LatLon[]): Promise<(number | undefined)[]> => {
    // At most 24 at once (each loads a few map pieces) at the start of a flight, behind the
    // loading screen; 2 at once while flying, so the measuring doesn't crowd out the map on
    // screen.
    const perBatch = engine.rendering ? 2 : 24;
    probesActive += 1;
    try {
      const fixes = await gi.measure(points, {
        perBatch,
        // (While flying: behind the player's view in the line, so a bit longer to get there.)
        canWait: engine.rendering,
        maxMs: engine.rendering ? 25_000 : 15_000,
        // The game may be behind the menus (not drawing): ask the map to load anyway.
        pump: () => {
          if (!engine.rendering) g.tiles.update();
        },
        guess: (lat, lon) => roughGround(lat, lon) + GEOID_GUESS,
      });
      return fixes.map((f) => f?.h);
    } finally {
      probesActive -= 1;
    }
  };

  // ---- The ground under the playne, loaded fine enough for its height ----
  // A small camera looks down at the ground under the playne (and ahead at speed, low down), so
  // the pieces there load whatever the main camera looks at, finer the lower the playne is
  // (groundIndex.ts). Its speed comes from how far the playne moved since the last frame.
  let follow: { lat: number; lon: number; t: number; e: number; n: number } | null = null;
  const followGround = (lat: number, lon: number, agl: number) => {
    const t = performance.now();
    let e = 0, n = 0;
    if (follow) {
      const dt = (t - follow.t) / 1000;
      const de = (lon - follow.lon) * 111320 * Math.cos((lat * Math.PI) / 180);
      const dn = (lat - follow.lat) * 111320;
      // (A jump of more than 2 km is a teleport, not speed.)
      if (dt > 0.001 && Math.hypot(de, dn) < 2000) {
        const k = Math.min(1, dt * 4);
        e = follow.e + (de / dt - follow.e) * k;
        n = follow.n + (dn / dt - follow.n) * k;
      }
    }
    follow = { lat, lon, t, e, n };
    gi.follow(lat, lon, e, n, Math.max(0, agl));
  };

  // The graphics chip's memory came back blank: the map's pictures have to be loaded again. And less
  // of them from now on (glCare.ts).
  engine.onGraphicsReset(() => {
    holdMap();
    gi.keepWhileReloading();
    g.reload();
  });

  // What the map held when the graphics chip's memory was taken away (kept with the reset log).
  engine.glLostDetail = () => {
    const st = g.stats();
    return `${st.drawn} tiles, ${st.mb}/${st.cacheMB} MB, detail ${g.tiles.errorTarget.toFixed(1)}, res ${engine.resolution.toFixed(2)}x, look ${engine.tier}`;
  };

  // The ground under the playne for the performance readout: "known" (piece error) or "about".
  const groundText = () => {
    if (!follow) return "-";
    const f = fixAt(follow.lat, follow.lon);
    if (!f) return "none yet";
    return `${fixKnown(f) ? "known" : "about"} ±${f.err < 10 ? f.err.toFixed(1) : Math.round(f.err)} m${f.final ? " finest" : ""}`;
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
      scraps: () => g.scraps,
      mapNow: () => ({ ...g.stats(), detail: g.tiles.errorTarget, goal, fit: fit.k, refused: g.refused(), lists: g.listsComing(), probes: probesActive, blanks, ...(g.tiles as unknown as { stats: object }).stats }),
    },
    drawnGround: null,
    groundHeight: (p, precise) => (groundShown ? fixAt(p.lat, p.lon, precise)?.h : undefined),
    groundFix: (p) => (groundShown ? fixAt(p.lat, p.lon) : undefined),
    groundHeightDetailed: async (p) => (groundShown ? fixAt(p.lat, p.lon, true)?.h : undefined),
    sampleHeights,
    setGroundVisible(v: boolean) {
      groundShown = v;
      g.tiles.group.visible = v;
      if (!v) {
        gi.stopFollowing();
        follow = null;
      }
      scenery.setVisible(v);
      pins.setVisible(v);
      places.setGroundShown(v);
    },
    groundReady: () => g.settled(),
    exclude: [],
    cartoon,
    updateScenery(p, alt, agl) {
      if (groundShown) followGround(p.lat, p.lon, agl);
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
      // (Not up to 500 kt where the number of pieces is limited: that already keeps the detail to what
      // can be drawn, and easing on top made the ground ahead blurrier than it had to be, 23 Dec.)
      const eased = engine.tune.focusMap && maxPieces > 0 ? 0 : 0.6 * Math.min(1, Math.max(0, (speed - 90) / 160));
      const raw = 1 + eased + 0.6 * Math.min(1, Math.max(0, (speed - 250) / 150));
      const k = speedDetailStep(speedK, raw);
      if (k === speedK) return;
      speedK = k;
      smoothly();
    },
    setMapDetail(level: number) {
      const l = Math.max(1, Math.min(5, Math.round(level)));
      fit.reset();
      detailLevel = l;
      userK = [1.5, 1.2, 1, 0.75, 0.55][l - 1];
      // (Sharper and Sharpest keep extra map memory for coming back to places, on computers.)
      holdMap();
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
      return `three.js · Google ${st.drawn} tiles, ${st.mb}/${st.cacheMB} MB, loading ${st.downloading}+${st.parsing} · detail ${g.tiles.errorTarget.toFixed(1)}${fit.k > 1 ? ` (room ${fit.k.toFixed(2)}x)` : ""} · ${info.render.calls} draws, ${Math.round(info.render.triangles / 1000)}k triangles · resolution ${engine.resolution.toFixed(2)}x (changed ${engine.resChanges})${engine.gpuClock.ms ? ` · chip ${engine.gpuClock.ms.toFixed(0)} ms (${engine.gpuClock.name})` : ""} · ground ${groundText()} (${gi.size} pieces, ${gi.rays} rays) · look ${engine.tier}${g.packText()}${gl}${blank}`;
    },
    benchmark(o) {
      // sse 0 is the speed test's "automatic": the game's own detail (base x governor x speed).
      // It used to be taken literally, a detail target of 0 (load the finest pieces everywhere),
      // and the frame rate fell through the floor on the iPad (owner, 20 Dec).
      benchSse = o && o.sse > 0 ? o.sse : null;
      benchPieces = o?.pieces ?? 1;
      engine.setResolutionScale(o ? o.res : govK > 1.6 ? 1.6 / govK : 1);
      engine.setAutoResolution(benchSse === null); // (the fixed rows keep every pixel)
      applyDetail();
    },
    tune(t, parts) {
      // How the map is loaded stays as this flight began: switching it would load the map again.
      engine.setTune({ ...t, focusMap: engine.tune.focusMap, packed: engine.tune.packed, pieces: engine.tune.pieces });
      engine.setParts(parts);
      g.setSlant(engine.tune.slant, engine.renderer);
      g.setSteady(engine.tune.steady);
      if (parts) mapLeftOut = parts.map === false;
      if (parts || mapLeftOut) g.tiles.group.visible = !mapLeftOut || !parts;
      if (!parts) mapLeftOut = false;
    },
    placeNames: places,
    destroy() {
      scenery.destroy();
      pins.destroy();
      places.destroy();
      gi.dispose();
      sea.dispose();
      g.dispose();
      engine.destroy();
    },
  };
  void touch;
  return world;
}
