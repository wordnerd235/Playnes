// Test2, Phase 0: the measuring test for the three.js engine. Flies the Cessna with the real
// physics, controls and cockpit display over the cartoon map (Tri-Cities) or Google's 3D map
// (LaGuardia), under a real atmosphere, and runs the same speed-test loop as the Cesium game so
// the two can be compared on the owner's iPad. Nothing here touches the main game.
//
// URL switches: ?map=cartoon | google | speedtest   ?depth=A | B | C   ?dpr=1.5

import {
  AmbientLight,
  Color,
  DirectionalLight,
  HalfFloatType,
  LightProbe,
  Matrix4,
  NoToneMapping,
  PerspectiveCamera,
  Scene,
  Vector3,
  WebGLRenderer,
  type Object3D,
} from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { EffectComposer, EffectPass, RenderPass, ToneMappingEffect, ToneMappingMode } from "postprocessing";
import { asset } from "../../assets.ts";
import { aircraftById } from "../../data/aircraft.ts";
import { airportByCode } from "../../data/airports.ts";
import { RIGS } from "../../data/rigs.ts";
import { Controls } from "../../input/controls.ts";
import { computeCommands, createMemory, type Guidance } from "../../sim/assist.ts";
import { angleDiff, clamp, DEG, destination } from "../../sim/geo.ts";
import { createState, indicated, perfFor, step, type FlightState } from "../../sim/physics.ts";
import { Hud } from "../../ui/hud.ts";
import { loadSettings, googleKey } from "../../game/settings.ts";
import { makeRunway, pickEnd, runwayHeight, runwayPoint, type RunwayInUse } from "../../game/runway.ts";
import { CartoonDataCore } from "../../world/cartoonData.ts";
import { DetailGovernor } from "../../world/governor.ts";
import { deviceClass, detailBudget } from "../../world/device.ts";
import { poseAt, SPEED_TEST_AIRPORT, type PhaseResult } from "../../game/speedTest.ts";
import { ecefFromLLH, enuAxes, frameMatrix, frameVectors, llhFromEcef, type BodyVectors } from "../geo.ts";
import { QuadTerrain } from "./terrain.ts";
import { Sky } from "./sky.ts";
import { GoogleTiles } from "./google.ts";
import { PerfOverlay } from "./perf.ts";

type MapKind = "cartoon" | "google" | "speedtest";
type Depth = "A" | "B" | "C";

const KT = 0.514444;
const FT = 0.3048;
const STEP = 1 / 60;

export async function startSpike(root: HTMLElement): Promise<void> {
  const q = new URLSearchParams(location.search);
  const map = (["cartoon", "google", "speedtest"].includes(q.get("map") ?? "") ? q.get("map") : "cartoon") as MapKind;
  let depth = (["A", "B", "C"].includes((q.get("depth") ?? "").toUpperCase()) ? q.get("depth")!.toUpperCase() : "B") as Depth;
  const settings = loadSettings();
  const touch = navigator.maxTouchPoints > 1;
  const quality: "high" | "medium" | "low" = settings.quality === "high" ? "high" : settings.quality === "low" ? "low" : touch ? "medium" : "high";
  const budget = detailBudget(quality);

  const status = document.createElement("div");
  status.className = "t2-status";
  root.append(status);
  const say = (m: string) => {
    status.textContent = m;
    status.hidden = !m;
  };
  say("Starting the three.js engine…");

  // ---- Renderer ----
  const canvas = document.createElement("canvas");
  canvas.className = "t2-canvas";
  root.prepend(canvas);
  let renderer = new WebGLRenderer({ canvas, antialias: false, stencil: false, powerPreference: "high-performance", reversedDepthBuffer: depth === "A", logarithmicDepthBuffer: depth === "C" });
  if (depth === "A" && !renderer.capabilities.reversedDepthBuffer) {
    // This device can't do reversed depth: fall back to two passes.
    renderer.dispose();
    depth = "B";
    renderer = new WebGLRenderer({ canvas, antialias: false, stencil: false, powerPreference: "high-performance" });
  }
  // Same drawing resolution as the Cesium game for a fair comparison (iPads draw at 1x there).
  const dprCap = Number(q.get("dpr")) || (quality === "high" ? Math.min(2, devicePixelRatio || 1) : 1);
  let pixelRatio = Math.min(dprCap, devicePixelRatio || 1);
  renderer.setPixelRatio(pixelRatio);
  renderer.toneMapping = NoToneMapping;
  renderer.toneMappingExposure = Number(q.get("exp")) || 10;
  renderer.info.autoReset = false;

  const scene = new Scene();
  const camera = new PerspectiveCamera(60, 1, depth === "B" ? 1 : 0.05, 400_000);
  // Depth option B: the playne in its own pass with a close near plane.
  const planeScene = depth === "B" ? new Scene() : scene;
  const planeCam = new PerspectiveCamera(60, 1, 0.05, 500);

  const sky = new Sky(renderer, camera, scene);
  // Light bounced up off the ground (lights cabin ceilings and the playne's underside).
  const bounce = new AmbientLight(0xffffff, 1);
  scene.add(bounce);
  const composer = new EffectComposer(renderer, { frameBufferType: HalfFloatType, multisampling: 0 });
  composer.addPass(new RenderPass(scene, camera));
  let planeLight: DirectionalLight | null = null;
  let planeProbe: LightProbe | null = null;
  const planeBounce = new AmbientLight(0xffffff, 1);
  const tone = new ToneMappingEffect({ mode: ToneMappingMode.AGX });
  if (depth === "B") {
    // Haze first (it reads the world's depth), then the playne on top with fresh depth, then
    // the tone mapping for both.
    composer.addPass(new EffectPass(camera, sky.aerial));
    const rp = new RenderPass(planeScene, planeCam);
    rp.clearPass.color = false;
    rp.clearPass.depth = true;
    rp.ignoreBackground = true;
    composer.addPass(rp);
    composer.addPass(new EffectPass(camera, tone));
    planeLight = new DirectionalLight();
    planeProbe = new LightProbe();
    planeScene.add(planeLight, planeLight.target, planeProbe, planeBounce);
  } else {
    composer.addPass(new EffectPass(camera, sky.aerial, tone));
  }

  const resize = () => {
    const w = root.clientWidth || innerWidth;
    const h = root.clientHeight || innerHeight;
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(w, h, false);
    composer.setSize(w, h, false);
    camera.aspect = planeCam.aspect = w / h;
    camera.updateProjectionMatrix();
    planeCam.updateProjectionMatrix();
  };
  addEventListener("resize", resize);
  resize();

  // ---- Sky ----
  say("Making the sky…");
  await sky.init(q.get("sky") === "gen");

  // ---- The playne ----
  const ac = aircraftById("c172")!;
  const p = perfFor(ac);
  const rig = RIGS[ac.id];
  const gltf = await new GLTFLoader().loadAsync(asset(`models/${ac.id}.glb`));
  const model: Object3D = gltf.scene;
  model.matrixAutoUpdate = false;
  const prop = model.getObjectByName("prop");
  const propDisc = model.getObjectByName("propDisc");
  planeScene.add(model);

  // ---- The map ----
  const overlay = document.createElement("div");
  overlay.className = "t2-overlay";
  root.append(overlay);
  let terrain: QuadTerrain | null = null;
  let cartoon: CartoonDataCore | null = null;
  let google: GoogleTiles | null = null;
  const airport = airportByCode(map === "cartoon" ? "TRI" : SPEED_TEST_AIRPORT)!;
  if (map === "cartoon") {
    say("Loading the cartoon map…");
    cartoon = await CartoonDataCore.load("./world/");
    const b = cartoon.meta.bounds;
    const z0 = 6;
    const tx = (lon: number) => Math.floor(((lon + 180) / 360) * 2 ** z0);
    const ty = (lat: number) => {
      const r = (lat * Math.PI) / 180;
      return Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** z0);
    };
    const roots: [number, number, number][] = [];
    for (let x = tx(b.west); x <= tx(b.east); x++) for (let y = ty(b.north); y <= ty(b.south); y++) roots.push([z0, x, y]);
    const data = cartoon;
    terrain = new QuadTerrain(
      {
        height: (lat, lon) => data.height(lat, lon),
        imageAvailable: (x, y, z) => data.tileAvailable(x, y, z),
        imageUrl: (x, y, z) => `./world/tiles/${z}/${x}/${y}.webp`,
        roots,
        maxZoom: 15,
      },
      Math.min(8, renderer.capabilities.getMaxAnisotropy()),
    );
    terrain.sseTarget = quality === "high" ? 1.5 : 2;
    terrain.buildPerFrame = touch ? 2 : 4;
    scene.add(terrain.group);
  } else {
    const key = googleKey(settings);
    if (!key) {
      say("Google mode needs a Google key (grown-up settings in the game).");
      return;
    }
    say("Connecting to Google's 3D map…");
    google = new GoogleTiles(key, budget.tilesCacheMB, overlay);
    google.tiles.errorTarget = budget.tilesSse;
    scene.add(google.tiles.group);
  }

  // ---- Flight ----
  const ends = pickEnd(airport, 0);
  const end = airport.runway.ends.find((e) => e.id === airport.runway.preferred) ?? ends.end;
  const other = airport.runway.ends.find((e) => e !== end)!;
  let runway: RunwayInUse;
  let groundCache = 0;
  let groundAt: (lat: number, lon: number) => number;
  if (cartoon) {
    const data = cartoon;
    runway = makeRunway(airport, end, other, data.height(end.lat, end.lon), data.height(other.lat, other.lon));
    groundAt = (lat, lon) => data.height(lat, lon);
  } else {
    // Google: the runway height comes from the tiles once they've loaded.
    const g = google!;
    const t0 = performance.now();
    let hEnd: number | null = null;
    let hOther: number | null = null;
    const startPos = destination(end, 0, 0);
    // Load around the airport first.
    while (performance.now() - t0 < 60_000) {
      placeCameraAbove(camera, startPos.lat, startPos.lon, end.elevFt * FT + 300);
      g.update(camera, renderer, root.clientWidth, root.clientHeight);
      composer.render();
      await new Promise((r) => requestAnimationFrame(r));
      const up = enuAxes(end.lat, end.lon).u;
      hEnd = g.groundBelow(ecefFromLLH(end.lat, end.lon, end.elevFt * FT + 50), up, 400);
      hOther = g.groundBelow(ecefFromLLH(other.lat, other.lon, other.elevFt * FT + 50), enuAxes(other.lat, other.lon).u, 400);
      say(`Loading LaGuardia… ${g.stats().drawn} tiles`);
      // Start once the runway's height is known (the far tiles keep loading in flight).
      if (hEnd !== null && hOther !== null && performance.now() - t0 > 4000) break;
    }
    // Early hits can come from coarse tiles floating above the ground: only trust readings close
    // to the published elevation (the ellipsoid is ~33 m below sea level around New York).
    const guess = end.elevFt * FT - 33;
    if (hEnd === null || Math.abs(hEnd - guess) > 25) hEnd = guess;
    if (hOther === null || Math.abs(hOther - guess) > 25) hOther = guess;
    runway = makeRunway(airport, end, other, hEnd, hOther);
    groundCache = Math.min(hEnd, hOther);
    groundAt = () => groundCache;
  }
  const start = runwayPoint(runway, 60);
  let s: FlightState = createState({ lat: start.lat, lon: start.lon, alt: runwayHeight(runway, 60), heading: runway.heading, flaps: 1, gearDown: true, onGround: true });
  const mem = createMemory();
  const controls = new Controls();
  const hud = new Hud(root, controls);
  hud.show(airport.code, map === "cartoon" ? "FREE" : "NYC");
  let view: "chase" | "cockpit" = "chase";
  controls.on((e) => {
    if (e === "camera") view = view === "chase" ? "cockpit" : "chase";
    if (e === "flaps") s.flaps = Math.min(3, s.flaps + 1);
    if (e === "flaps-up") s.flaps = Math.max(0, s.flaps - 1);
    if (e === "throttle-full") controls.setThrottle(1);
  });

  // ---- Perf overlay and the detail governor ----
  // Test2 is a measuring test: the overlay is on unless ?noperf.
  const perf = new PerfOverlay(root, !q.has("noperf"));
  const governor = new DetailGovernor({ max: 2.6, min: 0.85, window: 1.5 });
  let auto = q.get("auto") !== "0";
  let fixedScale = 1;
  const applyScale = (scale: number) => {
    if (google) google.tiles.errorTarget = budget.tilesSse * scale;
    if (terrain) terrain.sseTarget = (quality === "high" ? 1.5 : 2) * scale;
    // Past 1.6 the picture also drops resolution a little (iPads first lose sharpness, not smoothness).
    const pr = Math.max(0.6, Math.min(dprCap, devicePixelRatio || 1) * (scale > 1.6 ? 1.6 / scale : 1));
    if (Math.abs(pr - pixelRatio) > 0.05) {
      pixelRatio = pr;
      resize();
    }
  };

  const bright = new Vector3();
  const up = new Vector3();
  const bv: BodyVectors = { pos: new Vector3(), fwd: new Vector3(), right: new Vector3(), up: new Vector3() };
  let camHeading = s.heading;

  // ---- Shader warm-up: compile everything before the first frame ----
  say("Preparing the graphics…");
  const tw = performance.now();
  placeCamera();
  await renderer.compileAsync(scene, camera);
  if (planeScene !== scene) await renderer.compileAsync(planeScene, planeCam);
  composer.render();
  const warmMs = performance.now() - tw;
  say("");

  // ---- Frame loop ----
  let acc = 0;
  let last = performance.now();
  let lastGround = 0;
  let mslFixed = !google;
  const date = new Date();
  date.setUTCHours(17, 0, 0, 0); // same sun as the Cesium game
  const startedAt = performance.now();
  let frameNo = 0;
  let onFrame: ((dt: number) => void) | null = null;
  let posed: { lat: number; lon: number; alt: number; heading: number; speed: number } | null = null;

  function placeCamera(dt = 0): void {
    const L = ac.shape.length;
    if (view === "cockpit" && rig?.eye) {
      const f = frameVectors(s.lat, s.lon, s.alt, s.heading, s.pitch - (rig.eyePitch ?? 0), s.bank, bv);
      const base = frameMatrix(s.lat, s.lon, s.alt, s.heading, s.pitch, s.bank, 1, _m);
      const eye = _eye.set(rig.eye[0], rig.eye[1], rig.eye[2]).applyMatrix4(base);
      camera.position.copy(eye);
      camera.up.copy(f.up);
      camera.lookAt(_t.copy(eye).add(f.fwd));
      camera.fov = rig.fov ?? 60;
    } else {
      const k = dt === 0 ? 1 : 1 - Math.exp(-dt * 2.5);
      camHeading += angleDiff(s.heading, camHeading) * k;
      const dist = Math.max(18, L * 2.4);
      const elev = 11 * DEG;
      const g = destination(s, camHeading + 180, dist * Math.cos(elev));
      const camAlt = Math.max(s.alt + L * 0.15 + dist * Math.sin(elev), groundAt(g.lat, g.lon) + 2);
      ecefFromLLH(g.lat, g.lon, camAlt, camera.position);
      const target = ecefFromLLH(s.lat, s.lon, s.alt + L * 0.12 + dist * 0.15 * Math.cos(elev), _t);
      camera.up.copy(camera.position).normalize();
      camera.lookAt(target);
      camera.fov = 60;
    }
    // Near/far for this height (options A and C draw everything in one pass from 5 cm).
    const agl = Math.max(1, s.alt - groundAt(s.lat, s.lon));
    camera.far = Math.max(60_000, Math.sqrt(2 * 6_371_000 * (agl + 500)) * 1.6);
    if (depth === "B") camera.near = clamp(agl * 0.02, 0.5, 30);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    if (depth === "B") {
      planeCam.position.copy(camera.position);
      planeCam.quaternion.copy(camera.quaternion);
      planeCam.fov = camera.fov;
      planeCam.updateProjectionMatrix();
      planeCam.updateMatrixWorld();
    }
  }

  function physics(dt: number): void {
    const c = controls.state;
    const ground = groundAt(s.lat, s.lon);
    const agl = s.alt - ground;
    const g: Guidance = {
      targetHeading: null,
      targetVs: 0,
      targetSpeed: null,
      agl,
      runwayAgl: null,
      landing: false,
      autoFlare: true,
      groundHeading: s.onGround ? runway.heading : null,
      wantRotate: true,
      autoRotate: false,
      powerGlide: true,
      maxBank: 60,
    };
    const level = Math.max(2, settings.assistLevel);
    const cmd = computeCommands(level, { roll: c.roll, pitch: c.pitch, throttle: c.throttle, brake: c.brake }, g, s, p, mem, dt);
    step(s, cmd, p, { groundHeight: ground, surface: "runway" }, dt);
  }

  const frame = () => {
    const now = performance.now();
    const dtMs = now - last;
    last = now;
    const dt = Math.min(0.1, dtMs / 1000);
    frameNo++;
    const tCpu = performance.now();
    controls.update(dt);
    // Physics in fixed steps.
    const tp = performance.now();
    onFrame?.(dt);
    if (posed) {
      s = createState({ lat: posed.lat, lon: posed.lon, alt: posed.alt, heading: posed.heading, onGround: false, speed: posed.speed, gearDown: true, flaps: 0, throttle: 0.7 });
    } else {
      acc += dt;
      while (acc >= STEP) {
        physics(STEP);
        acc -= STEP;
      }
    }
    const physMs = performance.now() - tp;
    // Google: until take-off, the altimeter's sea-level correction follows the ground under the
    // playne (the airport's published elevation minus the measured height).
    if (google && !mslFixed && s.onGround) runway.mslOffset = airport.elevFt * FT - groundCache;
    if (!s.onGround) mslFixed = true;
    // Google: ground height from the tiles under the playne, a few times a second.
    if (google && now - lastGround > 250) {
      lastGround = now;
      enuAxes(s.lat, s.lon, _e, _n, up);
      const h = google.groundBelow(ecefFromLLH(s.lat, s.lon, s.alt + 30, _p), up, 5000);
      if (h !== null) groundCache = h;
    }
    // Playne.
    frameMatrix(s.lat, s.lon, s.alt, s.heading, s.pitch, s.bank, 1, model.matrix);
    model.matrixWorldNeedsUpdate = true;
    if (prop) prop.rotation.z += dt * 40 * s.throttle;
    if (propDisc) propDisc.visible = s.throttle > 0.3;
    placeCamera(dt);
    // Sky and light at the playne.
    const at = ecefFromLLH(s.lat, s.lon, s.alt, _p);
    sky.update(date, at);
    if (planeLight && planeProbe) {
      planeLight.color.copy(sky.sun.color);
      planeLight.intensity = sky.sun.intensity;
      planeLight.position.copy(sky.sun.position);
      planeLight.target.position.copy(sky.sun.target.position);
      planeLight.target.updateMatrixWorld();
      planeProbe.sh.copy(sky.skyLight.sh);
      planeProbe.intensity = sky.skyLight.intensity;
    }
    enuAxes(s.lat, s.lon, _e, _n, up);
    // Ground bounce: about 15% of the light falling on the ground comes back up.
    sky.groundRadiance(up, bright);
    bounce.color.setRGB(bright.x, bright.y, bright.z).multiplyScalar(Math.PI * 0.15);
    planeBounce.color.copy(bounce.color);
    // Map.
    const tt = performance.now();
    const cssW = root.clientWidth || innerWidth;
    const cssH = root.clientHeight || innerHeight;
    if (terrain) terrain.update(camera, cssH);
    if (google) {
      google.setBrightness(bright);
      google.update(camera, renderer, cssW, cssH);
      if (frameNo % 60 === 0) google.updateCredits();
    }
    const tilesMs = performance.now() - tt;
    // HUD.
    const ias = indicated(s.speed, s.alt);
    if (frameNo % 2 === 0) {
      hud.update({
        speedKt: ias / KT,
        groundKt: s.speed / KT,
        altFt: (s.alt + runway.mslOffset) / FT,
        heading: s.heading,
        bank: s.bank,
        pitch: s.pitch,
        throttle: s.throttle,
        gearDown: s.gearDown,
        fixedGear: ac.shape.fixedGear,
        flaps: s.flaps,
        onGround: s.onGround,
        progress: null,
        from: airport.code,
        to: "",
        warp: false,
        hoopsLeft: null,
        cruiseAltFt: ac.cruiseAltFt,
        aglFt: s.onGround ? null : (s.alt - groundAt(s.lat, s.lon)) / FT,
        airbrake: null,
        airbrakeOk: false,
        padUse: false,
        flapLimitsKt: [1.7, 1.5, 1.33].map((f) => (p.vapp * f) / KT),
      });
    }
    // Draw.
    const td = performance.now();
    renderer.info.reset();
    composer.render(dt);
    const drawMs = performance.now() - td;
    const cpuMs = performance.now() - tCpu;
    // Automatic detail (never in the first 5 s after loading).
    if (auto && now - startedAt > 5000) {
      const sc = governor.frame(now, dtMs);
      if (sc !== null) applyScale(sc);
    }
    perf.frame(dtMs, cpuMs, {
      depth,
      pr: pixelRatio,
      warmMs,
      skyMs: sky.generateMs,
      physMs,
      tilesMs,
      drawMs,
      tiles: google ? google.stats() : null,
      terrain: terrain ? terrain.stats : null,
      scale: auto ? governor.scale : fixedScale,
      calls: renderer.info.render.calls,
      tris: renderer.info.render.triangles,
      gpuMB: Math.round((renderer.info.memory.textures * 0.25 + renderer.info.memory.geometries * 0.05) * 10) / 10,
    });
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);

  // ---- Test hooks (container checks) ----
  (window as unknown as { playnes: unknown }).playnes = {
    engine: "three",
    state: () => s,
    debugHeights: () => ({ hEnd: runway.hEnd, hOther: runway.hOther, msl: runway.mslOffset, ground: groundAt(s.lat, s.lon), alt: s.alt }),
    world: {
      debug: {
        tilesLoaded: () => (terrain ? terrain.ready() : google ? google.settled() : true),
        camera: () => llhFromEcef(camera.position),
        pendingTiles: () => (google ? google.stats().parsing + google.stats().downloading : 0),
      },
    },
    setView: (v: "chase" | "cockpit") => (view = v),
    /** Test tools: hold the playne here (null lets it fly again). */
    pose: (o: { lat: number; lon: number; alt: number; heading: number; speed: number } | null) => (posed = o),
    perf: () => perf.snapshot(),
  };

  // ---- Speed test ----
  if (map === "speedtest" && google) {
    const g = google;
    const results = await runSpeedTest3({
      progress: say,
      ground: () => {
        posed = null;
        auto = false;
      },
      fly: (on) => {
        if (!on) return;
        let t = 0;
        onFrame = (dt) => {
          t += dt;
          posed = poseAt(t);
        };
      },
      set: (mode) => {
        // "auto" lets the governor work; a number fixes the detail scale.
        if (mode === "auto") {
          auto = true;
          governor.scale = 1;
          applyScale(1);
        } else {
          auto = false;
          fixedScale = mode;
          applyScale(mode);
        }
      },
      settled: () => g.settled(),
      memUsed: () => {
        const st = g.stats();
        return st.mb / Math.max(1, st.cacheMB);
      },
      perf,
      stats: () => g.stats(),
    });
    onFrame = null;
    const info = `three.js (Test2) · depth ${depth} · ${deviceClass()} · screen ${screen.width}x${screen.height} @${devicePixelRatio || 1}x · drawing ${renderer.domElement.width}x${renderer.domElement.height} · detail ${budget.tilesSse} · no clouds · ${navigator.userAgent.match(/(iPad|iPhone|Mac OS X [\d_]+|Windows NT [\d.]+|Android [\d.]+|CrOS)/)?.[0] ?? ""}`;
    showResults(root, results, info);
  }
}

function placeCameraAbove(camera: PerspectiveCamera, lat: number, lon: number, h: number): void {
  ecefFromLLH(lat, lon, h, camera.position);
  const { n, u } = enuAxes(lat, lon);
  camera.up.copy(n);
  camera.lookAt(_t.copy(camera.position).sub(u));
  camera.near = 1;
  camera.far = 100_000;
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
}

interface SpeedHost {
  progress(m: string): void;
  ground(): void;
  fly(on: boolean): void;
  set(mode: "auto" | number): void;
  settled(): boolean;
  memUsed(): number;
  perf: PerfOverlay;
  stats(): { drawn: number; mb: number };
}

/** The Cesium game's speed-test phases (src/game/speedTest.ts), without the clouds. */
async function runSpeedTest3(h: SpeedHost): Promise<PhaseResult[]> {
  const phases: { name: string; set: "auto" | number; ground?: boolean; full?: boolean }[] = [
    { name: "LGA runway: fixed detail", set: 1, ground: true },
    { name: "LGA runway: automatic", set: "auto", ground: true },
    { name: "Over New York: fixed detail", set: 1 },
    { name: "Over New York: automatic", set: "auto" },
    { name: "FULL: fixed detail", set: 1, full: true },
    { name: "FULL: automatic", set: "auto", full: true },
    { name: "FULL: less detail everywhere (x1.5)", set: 1.5, full: true },
  ];
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const results: PhaseResult[] = [];
  h.ground();
  h.set(1);
  h.progress("Loading the city…");
  const t0 = performance.now();
  while (!h.settled() && performance.now() - t0 < 40_000) await wait(500);
  await wait(4000);
  let flying = false;
  for (let i = 0; i < phases.length; i++) {
    const ph = phases[i];
    if (!ph.ground && !flying) {
      flying = true;
      h.progress("Taking off over New York…");
      h.fly(true);
      const t2 = performance.now();
      await wait(3000);
      while (!h.settled() && performance.now() - t2 < 30_000) await wait(500);
    }
    if (ph.full && !phases[i - 1]?.full) {
      h.set(1);
      const t1 = performance.now();
      while (h.memUsed() < 0.95 && performance.now() - t1 < 180_000) {
        h.progress(`Filling the map memory… ${Math.round(h.memUsed() * 100)}%`);
        await wait(1000);
      }
    }
    h.progress(`Test ${i + 1} of ${phases.length}: ${ph.name}`);
    h.set(ph.set);
    await wait(4000);
    h.perf.startWindow();
    await wait(16_000);
    const w = h.perf.endWindow();
    const st = h.stats();
    results.push({ name: ph.name, fps: w.fps, low: w.low, hitches: w.hitches, frameMs: w.frameMs, cpuMs: w.cpuMs, tiles: st.drawn, tileMB: st.mb });
  }
  h.progress("");
  return results;
}

function showResults(root: HTMLElement, results: PhaseResult[], info: string): void {
  const el = document.createElement("div");
  el.className = "pause-overlay speed-results";
  const rows = results.map((r) => `<tr><td>${r.name}</td><td>${r.fps.toFixed(0)}</td><td>${r.low.toFixed(0)}</td><td>${r.hitches}</td><td>${r.frameMs.toFixed(0)}</td><td>${r.cpuMs.toFixed(0)}</td><td>${r.tiles}</td><td>${r.tileMB}</td></tr>`).join("");
  el.innerHTML = `<div class="pause-card"><h1>Speed test results (Test2)</h1><table class="speed-table"><thead><tr><th>Setting</th><th>fps</th><th>low</th><th>hitches</th><th>frame ms</th><th>cpu ms</th><th>tiles</th><th>MB</th></tr></thead><tbody>${rows}</tbody></table><p class="pause-note speed-info">${info}<br>version ${typeof __BUILD__ === "string" ? __BUILD__.split(" ")[0] : "?"}</p><div class="pause-actions"><button type="button" class="btn primary" data-a="ok">Done</button></div></div>`;
  (el.querySelector("[data-a=ok]") as HTMLElement).onclick = () => el.remove();
  root.append(el);
  void Color;
}

const _m = new Matrix4();
const _eye = new Vector3();
const _t = new Vector3();
const _p = new Vector3();
const _e = new Vector3();
const _n = new Vector3();
