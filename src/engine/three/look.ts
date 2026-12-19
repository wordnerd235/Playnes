// Test2's finishing touches: quality tiers, sky reflections on the playnes, and their shadow.
//
// - Tiers (plan 5.1): low on phones, medium on touch tablets, high on computers; an override
//   from the grown-up settings, and one automatic step down (remembered) when frames stay slow.
// - Sky reflections: the atmosphere's sky drawn into a small cube map, prefiltered (PMREM) and
//   used as the close pass's environment, so paint shines, glass and metal reflect the sky.
//   It replaces the close pass's sky-light probe (the same light, now with direction).
// - Shadow: the sun's shadow map fitted around the player's playne (it shadows itself), and a
//   shadow catcher on the ground under it. Low tier: a soft blob on the ground instead.

import {
  CanvasTexture,
  Color,
  CubeCamera,
  HalfFloatType,
  Mesh,
  MeshBasicMaterial,
  PCFShadowMap,
  PCFSoftShadowMap,
  PlaneGeometry,
  PMREMGenerator,
  Quaternion,
  Scene,
  ShadowMaterial,
  Vector3,
  WebGLCubeRenderTarget,
  type DirectionalLight,
  type Texture,
  type WebGLRenderer,
  type WebGLRenderTarget,
} from "three";
import { SkyMaterial, type PrecomputedTextures } from "@takram/three-atmosphere";
import { ecefFromLLH, enuAxes, llhFromEcef } from "../geo.ts";

export type Tier = "low" | "medium" | "high";
const TIERS: Tier[] = ["low", "medium", "high"];
const TIER_KEY = "playnes.t2.tierCap";

/** A phone (small touch screen), as opposed to a tablet. */
export function isPhone(): boolean {
  return navigator.maxTouchPoints > 1 && Math.min(screen.width, screen.height) < 600;
}

/** Starting tier: the settings' choice, capped for phones and by an earlier automatic step down. */
export function pickTier(quality: Tier): Tier {
  let t: Tier = quality === "medium" && isPhone() ? "low" : quality;
  try {
    const cap = localStorage.getItem(TIER_KEY) as Tier | null;
    if (cap && TIERS.indexOf(cap) >= 0 && TIERS.indexOf(cap) < TIERS.indexOf(t)) t = cap;
  } catch {
    /* no storage */
  }
  return t;
}

/** Remember a step down for this device (until the site's storage is cleared). */
export function rememberTierCap(t: Tier): void {
  try {
    localStorage.setItem(TIER_KEY, t);
  } catch {
    /* no storage */
  }
}

/**
 * Watches frame times and asks for one step down when the game stays slow: average frames
 * over 45 ms (under ~22 fps) for 4 windows of 2 s in a row, while flying (not loading).
 */
export class TierWatch {
  private sum = 0;
  private n = 0;
  private t = 0;
  private slow = 0;
  constructor(private onSlow: () => void) {}
  frame(ms: number): void {
    if (ms > 500) return; // a pause or a hidden tab, not a slow frame
    this.sum += ms;
    this.n++;
    this.t += ms;
    if (this.t < 2000) return;
    const avg = this.sum / this.n;
    this.sum = this.n = this.t = 0;
    this.slow = avg > 45 ? this.slow + 1 : 0;
    if (this.slow >= 4) {
      this.slow = 0;
      this.onSlow();
    }
  }
}

// ---------------------------------------------------------------- sky reflections

export class SkyReflections {
  private scene = new Scene();
  private cube = new WebGLCubeRenderTarget(48, { type: HalfFloatType });
  private cubeCam = new CubeCamera(0.1, 10, this.cube);
  private pmrem: PMREMGenerator;
  private out: WebGLRenderTarget | null = null;
  private mat: SkyMaterial;
  private lastAt = new Vector3(1e12, 0, 0);
  private lastSun = new Vector3();
  private lastTime = -1e9;
  /** Seconds between rebuilds (tier). */
  every = 10;
  texture: Texture | null = null;

  constructor(private renderer: WebGLRenderer) {
    this.pmrem = new PMREMGenerator(renderer);
    // No sun disk: the sun's own light already gives the shine; a disk in a small cube map
    // would flicker and light everything twice.
    this.mat = new SkyMaterial({ sun: false, moon: false, ground: true, groundAlbedo: new Color(0.11, 0.13, 0.09) });
    const quad = new Mesh(new PlaneGeometry(2, 2), this.mat);
    quad.frustumCulled = false;
    this.scene.add(quad);
  }

  setTables(tx: PrecomputedTextures): void {
    Object.assign(this.mat, tx);
  }

  /** Rebuild when due, when the sun moved over 2°, or the camera moved over 3 km. */
  update(at: Vector3, sun: Vector3, nowS: number): boolean {
    const due = nowS - this.lastTime > this.every || at.distanceTo(this.lastAt) > 3000 || sun.angleTo(this.lastSun) > 0.035;
    if (!due) return false;
    this.lastTime = nowS;
    this.lastAt.copy(at);
    this.lastSun.copy(sun);
    this.mat.sunDirection.copy(sun);
    this.cubeCam.position.copy(at);
    this.cubeCam.updateMatrixWorld();
    const r = this.renderer;
    const prevTarget = r.getRenderTarget();
    this.cubeCam.update(r, this.scene);
    this.out = this.pmrem.fromCubemap(this.cube.texture, this.out ?? undefined);
    r.setRenderTarget(prevTarget);
    this.texture = this.out.texture;
    return true;
  }

  dispose(): void {
    this.cube.dispose();
    this.out?.dispose();
    this.pmrem.dispose();
    this.mat.dispose();
  }
}

// ---------------------------------------------------------------- shadow

const _llh = { lat: 0, lon: 0, height: 0 };
const _e = new Vector3();
const _n = new Vector3();
const _u = new Vector3();
const _p = new Vector3();
const _q = new Quaternion();
const Z = new Vector3(0, 0, 1);

function blobTexture(): CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d")!;
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, "rgba(255,255,255,1)");
  grad.addColorStop(0.55, "rgba(255,255,255,0.75)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  return new CanvasTexture(c);
}

/**
 * The player's playne's shadow: the sun's shadow map around it (medium and high), caught on
 * the ground by a flat catcher under it; low tier, a soft blob there instead.
 */
export class PlayneShadow {
  private catcher: Mesh;
  private blob: Mesh;
  private catcherMat = new ShadowMaterial({ opacity: 0.55, depthWrite: false });
  private blobMat: MeshBasicMaterial;
  private mode: "map" | "blob" | "off" = "off";
  private at = { lat: 0, lon: 0 };
  private readAt = -1e9;
  private lastT = 0;
  private groundTarget = NaN;
  private groundNow = NaN;

  constructor(
    private renderer: WebGLRenderer,
    private sun: DirectionalLight,
    scene: Scene,
    private ground: (lat: number, lon: number) => number,
  ) {
    this.catcher = new Mesh(new PlaneGeometry(1, 1), this.catcherMat);
    this.catcher.receiveShadow = true;
    this.catcher.matrixAutoUpdate = false;
    this.catcher.frustumCulled = false;
    this.catcher.renderOrder = -1;
    this.blobMat = new MeshBasicMaterial({ color: 0x000000, alphaMap: blobTexture(), transparent: true, opacity: 0.35, depthWrite: false });
    this.blob = new Mesh(new PlaneGeometry(1, 1), this.blobMat);
    this.blob.matrixAutoUpdate = false;
    this.blob.frustumCulled = false;
    this.blob.renderOrder = -1;
    scene.add(this.catcher, this.blob);
    this.catcher.visible = this.blob.visible = false;
  }

  setTier(t: Tier): void {
    this.mode = t === "low" ? "blob" : "map";
    const r = this.renderer;
    r.shadowMap.enabled = this.mode === "map";
    r.shadowMap.type = t === "high" ? PCFSoftShadowMap : PCFShadowMap;
    const s = this.sun.shadow;
    const size = t === "high" ? 2048 : 1024;
    if (s.mapSize.x !== size) {
      s.mapSize.set(size, size);
      s.map?.dispose();
      s.map = null;
    }
    this.sun.castShadow = this.mode === "map";
    s.bias = -0.0004;
    s.normalBias = 0.03;
    r.shadowMap.needsUpdate = true;
  }

  /**
   * Place the sun and the catcher for this frame. `focus` is the playne's centre (ECEF) and
   * `radius` its size; `sunDir` points at the sun (ECEF). null: nothing to shadow.
   */
  update(focus: Vector3 | null, radius: number, sunDir: Vector3): void {
    this.catcher.visible = this.blob.visible = false;
    if (!focus || this.mode === "off") return;
    const g = llhFromEcef(focus, _llh);
    // Height above the ground from the steadied ground height below (once there is one), not a
    // fresh reading each frame: with the sun low, every half metre a lumpy reading hopped moved
    // the shadow's spot (and the catcher with it) a metre or more along the ground, so the
    // shadow wandered while the playne sat still.
    const near = Number.isFinite(this.groundNow) && Math.abs(g.lat - this.at.lat) * 111320 + Math.abs(g.lon - this.at.lon) * 85000 < 400;
    const gh = near ? this.groundNow : this.ground(g.lat, g.lon);
    const agl = g.height - gh;
    enuAxes(g.lat, g.lon, _e, _n, _u);
    const sunUp = sunDir.dot(_u);
    if (sunUp < 0.05) return; // sun down: no shadow
    // Fade out with height: gone by 120 m (or 8 playne sizes) above the ground.
    const fadeTop = Math.max(120, radius * 8);
    const fade = 1 - Math.min(1, Math.max(0, (agl - radius) / (fadeTop - radius)));
    if (fade <= 0) return;
    // Where the shadow falls: along the sun's ray from the playne down to the ground.
    const along = Math.max(0, agl) / sunUp;
    _p.copy(focus).addScaledVector(sunDir, -along);
    // The ground point under that, so the catcher sits on the ground. Google's 3D map is lumpy
    // (cars, trees, kerbs), and a single reading made the shadow hop up and down: read five
    // spots across the shadow every quarter second, take the middle one, and glide to it.
    const gp = llhFromEcef(_p, _llh);
    const now = performance.now();
    const moved = Math.abs(gp.lat - this.at.lat) * 111320 + Math.abs(gp.lon - this.at.lon) * 85000;
    if (now - this.readAt > 250 || moved > radius * 2) {
      this.readAt = now;
      const dLat = (radius * 0.7) / 111320;
      const dLon = dLat / Math.max(0.2, Math.cos(gp.lat * (Math.PI / 180)));
      const hs = [this.ground(gp.lat, gp.lon), this.ground(gp.lat + dLat, gp.lon), this.ground(gp.lat - dLat, gp.lon), this.ground(gp.lat, gp.lon + dLon), this.ground(gp.lat, gp.lon - dLon)].sort((x, y) => x - y);
      // Jumped somewhere else (a new flight, a respawn): no gliding.
      const jumped = moved > 300 || !Number.isFinite(this.groundNow);
      // Small changes (the map's lumps, scanning noise) are ignored: the shadow stays put
      // until the ground really is higher or lower.
      if (jumped || !Number.isFinite(this.groundTarget) || Math.abs(hs[2] - this.groundTarget) > 0.3) this.groundTarget = hs[2];
      if (jumped) this.groundNow = this.groundTarget;
      this.at = { lat: gp.lat, lon: gp.lon };
    }
    const dt = Math.min(0.1, (now - this.lastT) / 1000);
    this.lastT = now;
    this.groundNow += (this.groundTarget - this.groundNow) * (1 - Math.exp(-dt * 3));
    ecefFromLLH(gp.lat, gp.lon, this.groundNow + 0.08, _p);
    _q.setFromUnitVectors(Z, _u);
    const mesh = this.mode === "map" ? this.catcher : this.blob;
    const size = this.mode === "map" ? radius * 3.2 : radius * 1.5;
    mesh.matrix.compose(_p, _q, _v1.set(size, size, 1));
    mesh.matrixWorldNeedsUpdate = true;
    mesh.visible = true;
    if (this.mode === "map") {
      this.catcherMat.opacity = 0.55 * fade;
      // The shadow camera: looking down the sun's rays at the playne, just big enough for it,
      // and deep enough to reach the ground under it.
      const s = this.sun.shadow;
      const cam = s.camera;
      const half = radius * 1.15;
      const dist = radius * 3 + 20;
      this.sun.target.position.copy(focus);
      this.sun.target.updateMatrixWorld();
      this.sun.position.copy(focus).addScaledVector(sunDir, dist);
      this.sun.updateMatrixWorld();
      cam.left = -half;
      cam.right = half;
      cam.top = half;
      cam.bottom = -half;
      cam.near = 1;
      cam.far = dist + along + radius * 2;
      cam.updateProjectionMatrix();
    } else {
      this.blobMat.opacity = 0.35 * fade;
    }
  }

  dispose(): void {
    this.catcherMat.dispose();
    this.blobMat.alphaMap?.dispose();
    this.blobMat.dispose();
  }
}

const _v1 = new Vector3();
