// Walking around as your avatar: on foot anywhere on the map (airport or not), in first person
// or with the camera over your shoulder. The ground under your feet is measured a few times a
// second (in Google's 3D world each reading is a small extra render, so it reads just ahead of
// where you are walking, not every frame). Anything more than a step higher than the ground
// you're on (a wall, a building) stops you; a drop makes you fall. The playne parked beside you
// is solid; walk up to its door and press the action button to climb in.

import { Cartesian3, HeadingPitchRoll, Matrix3, Matrix4, Model, type ModelNode, type PerspectiveFrustum } from "cesium";
import type { World } from "../world/world.ts";
import { clamp, DEG, type LatLon } from "../sim/geo.ts";
import { frameMatrix } from "../game/planeView.ts";
import { bodySize, type AvatarLook } from "./look.ts";
import { EYE_HEIGHT, EYE_IN_HEAD, JOINT_NAMES, type JointName } from "./rig.ts";

export interface WalkInput {
  /** -1..1: forward (+) / back, and right (+) / left. */
  fwd: number;
  side: number;
  /** Run (keyboard Shift; on screen, pushing the stick all the way out). */
  run: boolean;
  /** Pressed this frame. */
  jump: boolean;
}

/** The parked playne, as the walker sees it: a solid tube with a door. */
export interface ParkedPlayne {
  lat: number;
  lon: number;
  /** Height of the playne's wheels (its model origin). */
  alt: number;
  heading: number;
  /** Fuselage, along the playne: from the tail (zMin) to the nose (zMax), metres; and its radius. */
  zMin: number;
  zMax: number;
  radius: number;
  /** Where you climb in, in the playne's frame (x left, z forward). */
  door: { x: number; z: number };
}

const WALK = 1.5; // m/s
const RUN = 4.2;
const STEP = 0.55; // highest step you can walk up, m
const GRAVITY = 9.8;
const M_PER_DEG = 111320;

export type WalkView = "first" | "third";

export class Walker {
  lat: number;
  lon: number;
  /** Height of the feet (ellipsoid metres). */
  h: number;
  /** Body facing, degrees. */
  heading: number;
  /** Where the camera looks (first person: where you face). Degrees. */
  yaw: number;
  pitch = 0;
  view: WalkView = "first";
  private model: Model | null = null;
  private nodes: Partial<Record<JointName, ModelNode>> = {};
  private originals: Partial<Record<JointName, Matrix4>> = {};
  private ground: number;
  private groundTarget: number;
  private vy = 0;
  private airborne = false;
  private vel = { e: 0, n: 0 };
  private phase = 0;
  private stride = 0;
  private frame = 0;
  private clock = 0;
  private pending = false;
  private lastAsk: LatLon | null = null;
  private lastAskT = -99;
  private walls: { lat: number; lon: number; t: number }[] = [];
  private readonly scale: number;
  private destroyed = false;
  /** The last ground reading (for tests). */
  lastProbe: number | undefined;
  /** Seconds walking straight into something solid (for a gentle hint). */
  bumped = 0;

  constructor(
    private world: World,
    private look: AvatarLook,
    start: LatLon & { h: number; heading: number },
    private groundAt: (p: LatLon) => number | undefined,
    private playne: ParkedPlayne | null,
    /** Google's 3D world: measured in the background instead (see update). */
    private groundAsync?: (p: LatLon) => Promise<number | undefined>,
  ) {
    this.lat = start.lat;
    this.lon = start.lon;
    this.h = this.ground = this.groundTarget = start.h;
    this.heading = this.yaw = start.heading;
    this.scale = bodySize(look.build).scale;
  }

  async load(): Promise<void> {
    const { avatarGlb } = await import("./build.ts");
    const glb = await avatarGlb(this.look);
    if (this.destroyed) return;
    const url = URL.createObjectURL(new Blob([glb as BlobPart], { type: "model/gltf-binary" }));
    let model: Model;
    try {
      model = await Model.fromGltfAsync({ url });
    } finally {
      // (Cesium has fetched it by the time the model exists; the data lives on in the model.)
      setTimeout(() => URL.revokeObjectURL(url), 30000);
    }
    if (this.destroyed) {
      model.destroy();
      return;
    }
    this.model = model;
    const scene = this.world.widget.scene;
    scene.primitives.add(model);
    this.world.exclude.push(model);
    model.readyEvent.addEventListener(() => {
      for (const j of JOINT_NAMES) {
        const n = model.getNode(j);
        if (!n) continue;
        this.nodes[j] = n;
        this.originals[j] = Matrix4.clone(n.originalMatrix);
      }
      this.pose(0);
    });
    this.place();
  }

  /** Eye position (feet height + eye height). */
  get eyeHeight(): number {
    return EYE_HEIGHT * this.scale;
  }

  /** Metres from the playne's door, or Infinity with no playne. */
  doorDistance(): number {
    const p = this.playne;
    if (!p) return Infinity;
    const d = this.toPlayne(this.lat, this.lon);
    return Math.hypot(d.x - p.door.x, d.z - p.door.z);
  }

  toggleView(): void {
    this.view = this.view === "first" ? "third" : "first";
  }

  addLook(dYaw: number, dPitch: number): void {
    this.yaw = (((this.yaw + dYaw) % 360) + 360) % 360;
    this.pitch = clamp(this.pitch + dPitch, -75, 70);
  }

  update(dt: number, input: WalkInput): void {
    if (dt <= 0) return;
    this.frame++;
    // ---- movement, relative to where the camera looks
    const mag = Math.min(1, Math.hypot(input.fwd, input.side));
    const run = input.run;
    const speed = mag * (run ? RUN : WALK);
    const yr = this.yaw * DEG;
    let we = 0, wn = 0;
    if (mag > 0.05) {
      const f = input.fwd / mag, s = input.side / mag;
      // East/north of "forward" and "right" for this camera yaw.
      we = (Math.sin(yr) * f + Math.cos(yr) * s) * speed;
      wn = (Math.cos(yr) * f - Math.sin(yr) * s) * speed;
    }
    // Quick to start and stop on the ground; little control in mid-air.
    const k = 1 - Math.exp(-dt * (this.airborne ? 1.5 : 12));
    this.vel.e += (we - this.vel.e) * k;
    this.vel.n += (wn - this.vel.n) * k;
    const cosLat = Math.cos(this.lat * DEG);
    let nlat = this.lat + (this.vel.n * dt) / M_PER_DEG;
    let nlon = this.lon + (this.vel.e * dt) / (M_PER_DEG * cosLat);

    // ---- the parked playne is solid
    if (this.playne) {
      const pushed = this.pushOutOfPlayne(nlat, nlon);
      nlat = pushed.lat;
      nlon = pushed.lon;
    }

    // ---- the ground: read just ahead of where you're going. The offline map answers at once
    // (every frame); Google's 3D world is measured in the background a few times a second, at
    // its most detailed (what you see up close), and each answer is used when it arrives.
    const moving = Math.hypot(this.vel.e, this.vel.n);
    const ahead = moving > 0.2 ? Math.max(0.4, moving * (this.groundAsync ? 0.45 : 0.25)) : 0;
    const probe = {
      lat: nlat + (ahead * (this.vel.n / Math.max(moving, 1e-6))) / M_PER_DEG,
      lon: nlon + (ahead * (this.vel.e / Math.max(moving, 1e-6))) / (M_PER_DEG * cosLat),
    };
    if (!this.groundAsync) this.reading(probe, this.groundAt(probe));
    else if (!this.pending) {
      const since = this.lastAsk ? Math.hypot((probe.lat - this.lastAsk.lat) * M_PER_DEG, (probe.lon - this.lastAsk.lon) * M_PER_DEG * cosLat) : Infinity;
      if (since > 0.3 || this.clock - this.lastAskT > 1.5) {
        this.pending = true;
        this.lastAsk = probe;
        this.lastAskT = this.clock;
        void this.groundAsync(probe).then((g) => {
          this.pending = false;
          if (!this.destroyed) this.reading(probe, g);
        });
      }
    }
    this.clock += dt;
    // Something too high to step onto is a wall: don't walk into it.
    const blocked = this.walls.some((w) => {
      const dNew = Math.hypot((nlat - w.lat) * M_PER_DEG, (nlon - w.lon) * M_PER_DEG * cosLat);
      const dOld = Math.hypot((this.lat - w.lat) * M_PER_DEG, (this.lon - w.lon) * M_PER_DEG * cosLat);
      return dNew < 0.5 && dNew < dOld;
    });
    if (blocked && !this.airborne) {
      nlat = this.lat;
      nlon = this.lon;
      this.vel.e = this.vel.n = 0;
      if (mag > 0.05) this.bumped += dt;
    }
    if (mag <= 0.05) this.bumped = 0;
    this.walls = this.walls.filter((w) => this.clock - w.t < 6);
    this.lat = nlat;
    this.lon = nlon;

    // ---- up and down: walk up gentle rises, fall off edges, jump
    if (input.jump && !this.airborne) {
      this.vy = 3.6;
      this.airborne = true;
    }
    if (this.airborne || this.groundTarget < this.h - 0.4) {
      this.airborne = true;
      this.vy -= GRAVITY * dt;
      this.h += this.vy * dt;
      if (this.h <= this.groundTarget) {
        this.h = this.groundTarget;
        this.vy = 0;
        this.airborne = false;
      }
    } else {
      // Smoothly onto the measured ground (readings come a few times a second).
      this.h += (this.groundTarget - this.h) * (1 - Math.exp(-dt * 10));
    }
    this.ground = this.groundTarget;

    // ---- facing
    if (this.view === "first") this.heading = this.yaw;
    else if (moving > 0.3) {
      const want = Math.atan2(this.vel.e, this.vel.n) / DEG;
      const d = ((want - this.heading + 540) % 360) - 180;
      this.heading = (this.heading + d * (1 - Math.exp(-dt * 10)) + 360) % 360;
    }

    // ---- limbs
    this.stride = moving;
    this.phase += (moving * dt) / (0.62 * this.scale) * Math.PI;
    this.pose(dt);
    this.place();
  }

  /** A measured ground height ahead: walk onto it, or remember it as a wall if it's too high. */
  private reading(at: LatLon, g: number | undefined): void {
    this.lastProbe = g;
    if (g === undefined || !Number.isFinite(g)) return;
    if (g - this.ground > STEP && !this.airborne) {
      if (!this.walls.some((w) => Math.abs(w.lat - at.lat) < 2e-6 && Math.abs(w.lon - at.lon) < 2e-6)) this.walls.push({ lat: at.lat, lon: at.lon, t: this.clock });
      if (this.walls.length > 12) this.walls.shift();
      return;
    }
    this.groundTarget = g;
  }

  /** Put the camera at the eyes (first person) or over the shoulder (third). */
  updateCamera(): void {
    const scene = this.world.widget.scene;
    const frustum = scene.camera.frustum as PerspectiveFrustum;
    const fov = (this.view === "first" ? 72 : 62) * DEG;
    if (frustum.fov !== undefined && Math.abs(frustum.fov - fov) > 1e-6) frustum.fov = fov;
    if (frustum.near !== undefined && frustum.near > 0.05) frustum.near = 0.05;
    const head = this.nodes.head;
    if (this.view === "first") {
      if (head) head.show = false;
      const hr = this.heading * DEG;
      const fwd = EYE_IN_HEAD[2] * this.scale;
      const eye = this.offset(Math.sin(hr) * fwd, Math.cos(hr) * fwd, this.h + this.eyeHeight + this.bob());
      scene.camera.setView({ destination: eye, orientation: new HeadingPitchRoll(this.yaw * DEG, this.pitch * DEG, 0) });
      return;
    }
    if (head) head.show = true;
    const back = 3.4 * this.scale + 0.6;
    const el = clamp(this.pitch, -60, 50);
    const yr = this.yaw * DEG;
    const horiz = back * Math.cos(-el * DEG * 0.8 + 0.25);
    const up = this.eyeHeight * 0.95 + back * Math.sin(-el * DEG * 0.8 + 0.25);
    const camH = Math.max(this.ground + 0.35, this.h + up);
    const eye = this.offset(-Math.sin(yr) * horiz, -Math.cos(yr) * horiz, camH);
    const target = this.offset(0, 0, this.h + this.eyeHeight * 0.92);
    const dir = Cartesian3.normalize(Cartesian3.subtract(target, eye, new Cartesian3()), new Cartesian3());
    const upGeo = Cartesian3.normalize(eye, new Cartesian3());
    const right = Cartesian3.normalize(Cartesian3.cross(dir, upGeo, new Cartesian3()), new Cartesian3());
    const camUp = Cartesian3.cross(right, dir, new Cartesian3());
    scene.camera.setView({ destination: eye, orientation: { direction: dir, up: camUp } });
  }

  /** Where the camera is (for scenery and clouds). */
  get position(): LatLon & { height: number } {
    return { lat: this.lat, lon: this.lon, height: this.h + this.eyeHeight };
  }

  destroy(): void {
    this.destroyed = true;
    const scene = this.world.widget.scene;
    if (this.model) {
      const i = this.world.exclude.indexOf(this.model);
      if (i >= 0) this.world.exclude.splice(i, 1);
      scene.primitives.remove(this.model);
      this.model = null;
    }
  }

  // ------------------------------------------------------------------ helpers

  private bob(): number {
    if (this.airborne || this.stride < 0.2) return 0;
    return Math.abs(Math.sin(this.phase)) * 0.025 * Math.min(1, this.stride / WALK);
  }

  private offset(de: number, dn: number, h: number): Cartesian3 {
    return Cartesian3.fromDegrees(this.lon + de / (M_PER_DEG * Math.cos(this.lat * DEG)), this.lat + dn / M_PER_DEG, h);
  }

  private place(): void {
    if (!this.model) return;
    this.model.modelMatrix = frameMatrix({ lat: this.lat, lon: this.lon }, this.h + (this.airborne ? 0 : this.bob() * 0.6), this.heading, 0, 0, 1);
  }

  /** Position relative to the playne: x to its left, z toward its nose (metres). */
  private toPlayne(lat: number, lon: number): { x: number; z: number } {
    const p = this.playne!;
    const dn = (lat - p.lat) * M_PER_DEG;
    const de = (lon - p.lon) * M_PER_DEG * Math.cos(p.lat * DEG);
    const hr = p.heading * DEG;
    const z = de * Math.sin(hr) + dn * Math.cos(hr);
    const right = de * Math.cos(hr) - dn * Math.sin(hr);
    return { x: -right, z };
  }

  private fromPlayne(x: number, z: number): LatLon {
    const p = this.playne!;
    const hr = p.heading * DEG;
    const right = -x;
    const de = z * Math.sin(hr) + right * Math.cos(hr);
    const dn = z * Math.cos(hr) - right * Math.sin(hr);
    return { lat: p.lat + dn / M_PER_DEG, lon: p.lon + de / (M_PER_DEG * Math.cos(p.lat * DEG)) };
  }

  /** Keep out of the fuselage (a rounded tube along the playne, plus your own size). */
  private pushOutOfPlayne(lat: number, lon: number): LatLon {
    const p = this.playne!;
    // High above it (on a roof, a hill) or well below: no contact.
    if (this.h > p.alt + p.radius * 2 + 1.5 || this.h + this.eyeHeight < p.alt - 0.5) return { lat, lon };
    const q = this.toPlayne(lat, lon);
    const z = clamp(q.z, p.zMin, p.zMax);
    const r = p.radius + 0.28 * this.scale;
    const d = Math.hypot(q.x, q.z - z);
    if (d >= r) return { lat, lon };
    const nx = d > 1e-3 ? q.x / d : 1;
    const nz = d > 1e-3 ? (q.z - z) / d : 0;
    return this.fromPlayne(nx * r, z + nz * r);
  }

  /** Arms and legs: walking / running swing, a jump, standing still. */
  private pose(dt: number): void {
    const n = this.nodes, o = this.originals;
    const set = (j: JointName, ax: number, az = 0) => {
      const node = n[j], orig = o[j];
      if (!node || !orig) return;
      const r = Matrix3.multiply(Matrix3.fromRotationZ(az), Matrix3.fromRotationX(ax), new Matrix3());
      node.matrix = Matrix4.multiply(orig, Matrix4.fromRotation(r), new Matrix4());
    };
    void dt;
    const v = this.stride;
    const runK = clamp((v - WALK) / (RUN - WALK), 0, 1);
    const walkK = clamp(v / WALK, 0, 1);
    const swing = (28 + 14 * runK) * DEG * walkK;
    const s = Math.sin(this.phase), c = Math.cos(this.phase);
    if (this.airborne) {
      set("legL", -25 * DEG);
      set("shinL", 40 * DEG);
      set("legR", 10 * DEG);
      set("shinR", 20 * DEG);
      set("armL", -20 * DEG, 50 * DEG);
      set("armR", -20 * DEG, -50 * DEG);
      set("foreL", -20 * DEG);
      set("foreR", -20 * DEG);
      set("torso", 0);
      return;
    }
    // Legs: forward swing is a negative turn about X; the knee bends as the leg comes through.
    set("legL", -swing * s);
    set("legR", swing * s);
    set("shinL", (Math.max(0, c) * (25 + 40 * runK) + 4) * DEG * walkK);
    set("shinR", (Math.max(0, -c) * (25 + 40 * runK) + 4) * DEG * walkK);
    // Arms swing opposite the legs, elbows bend more when running.
    const arm = (18 + 30 * runK) * DEG * walkK;
    set("armL", arm * s, 4 * DEG);
    set("armR", -arm * s, -4 * DEG);
    set("foreL", -(10 + 70 * runK) * DEG * walkK - 6 * DEG);
    set("foreR", -(10 + 70 * runK) * DEG * walkK - 6 * DEG);
    set("torso", -8 * DEG * runK);
    set("head", 6 * DEG * runK + (this.view === "third" ? -this.pitch * 0.25 * DEG : 0));
  }
}
