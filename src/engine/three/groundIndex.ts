// The ground under Google's 3D map in Test2: one place that says how high the ground is at a
// spot, and how sure that is.
//
// Before (until 21 Dec) the ground was read with a ray against the map pieces that happened to
// be drawn. Those follow the camera: looking up with free look, or at jet speed, the pieces
// under the playne were coarse ones (a coarse piece can sit tens of metres off the real
// ground), or ones fading out. A coarse piece above a low playne was taken as the ground: the
// game called a landing and held the playne on it (owner, 20 Dec, F-16 near Tri-Cities).
//
// Now:
// - Every map piece that has been loaded is indexed with its own error (the 3D Tiles
//   "geometric error": how far, in metres, the piece's surface may be from the real one), and
//   kept in the index until the map throws it out of memory. Whether a piece is drawn, which
//   way the camera looks, and graphics resets (the shapes stay in ordinary memory) don't
//   matter.
// - A reading comes from the finest piece covering the spot. It is KNOWN when that piece is
//   fine (error at most FINE_ERR) or is the finest the map has there (no finer pieces exist).
//   Otherwise it is an estimate, and the game never lands on, snaps to or starts on it.
// - A small camera looks down at the ground under the playne (and a little ahead at speed),
//   asking for pieces fine enough whatever the map's detail setting is, so the readings there
//   become known within moments wherever the main camera looks.
// - Runway heights far from the playne are measured with small cameras over each point, and
//   only known readings count.

import { BackSide, Box3, FrontSide, Matrix4, Mesh, PerspectiveCamera, Ray, Raycaster, Sphere, Vector3, type BufferAttribute, type BufferGeometry, type Intersection, type Material, type Object3D } from "three";
import { acceleratedRaycast, MeshBVH } from "three-mesh-bvh";
import type { TilesRenderer } from "3d-tiles-renderer";
import { fixKnown } from "../../game/ground.ts";
import type { GroundFix } from "../../world/types.ts";
import { ecefFromLLH, enuAxes, llhFromEcef } from "../geo.ts";

export { fixKnown };
/** Near the ground, the ground camera asks for pieces this fine (inside the game's FINE_ERR, 2 m). */
const TARGET_ERR = 1.5;
/**
 * How fine the ground camera's pieces need to be at a height above the ground (metres): fine
 * near the ground, where a landing or a strike can happen soon; coarser higher up (each piece
 * level halves the error and quadruples the pieces). Asking for 1.5 m pieces under the playne at
 * any height, and far ahead of it at jet speed, crowded the map's loading: the view went blurry
 * and slow to sharpen (owner, 21 Dec).
 */
export function groundTargetErr(agl: number): number {
  return agl < 40 ? TARGET_ERR : Math.min(40, Math.max(TARGET_ERR, agl / 10));
}
/**
 * Above this height over the ground, the ground camera is off: up there the main view's pieces
 * are enough (no coarse piece sits hundreds of metres off), and each extra piece the ground
 * camera asks for waits in the same loading line as the view's (21 Dec side-by-side: flying
 * fast at 150 m over New York, the view drew a third of the pieces it drew without it).
 */
const FOLLOW_MAX_AGL = 300;
/** Below this height the ground camera also looks ahead of the playne (a landing or a strike can come within seconds). */
const LEAD_MAX_AGL = 60;
/** Rays start this high (ellipsoid metres): above any ground in the playable area. */
const RAY_TOP = 9000;
/** The ground camera's height above the ground, and its field of view. */
const CAM_UP = 400;
const CAM_FOV = 40;

interface Piece {
  scene: Object3D;
  tile: { geometricError: number; children?: unknown[] };
  err: number;
  sphere: Sphere;
  /** When it arrived (ms). */
  born: number;
  /** The map let go of it, but it stands in until the same piece is loaded again (keepWhileReloading). */
  old?: boolean;
}

/** A piece the map has held this long (ms) while it stays settled counts as the finest there is. */
const SETTLED_MS = 2500;
/**
 * ...but only a piece this fine (metres of error) or finer. When the map's memory is full it
 * stops asking for finer pieces, so "nothing loading" doesn't mean nothing finer exists: a coarse
 * piece spans so much of the curved Earth that its flat middle sits hundreds of metres under the
 * real ground (owner, 21 Dec: started 1,230 ft under LaGuardia after a long flight at Salt Lake).
 */
export const SETTLED_FINAL_MAX_ERR = 40;

const _s = new Sphere();
let quickTrees = false;
/** `steady`: bounds trees that are quicker to build (a new piece under the playne: up to 7 ms in one frame), same answers. */
export function setQuickTrees(on: boolean): void {
  quickTrees = on;
}
/**
 * On a computer: a piece's first rays go through all its triangles, and only one that keeps being asked gets a tree. A jet passes
 * a piece in a second or two, and the tree for each took up to 14 ms in one frame; one ray through 5,000 triangles takes a
 * twentieth of a millisecond. (Owner's laptop, 29 Dec 2026, stutters. iPads and phones, slower at this and smooth as they are, build it at once.)
 */
const RAYS_BEFORE_TREE = 400;
let plainFirst = false;
export function setPlainRaysFirst(on: boolean): void {
  plainFirst = on;
}
const _ray = new Ray(), _inv = new Matrix4(), _pa = new Vector3(), _pb = new Vector3(), _pc = new Vector3(), _hit = new Vector3();
/** The nearest hit of a ray through all triangles of a piece, as the tree gives it. */
function plainRaycast(m: Mesh, g: BufferGeometry, raycaster: Raycaster, intersects: Intersection[]): void {
  _ray.copy(raycaster.ray).applyMatrix4(_inv.copy(m.matrixWorld).invert());
  if (!g.boundingBox) g.computeBoundingBox();
  if (!_ray.intersectsBox(g.boundingBox!)) return;
  const p = g.attributes.position as BufferAttribute, ix = g.index, n = ix ? ix.count : p.count, side = (m.material as Material).side;
  const { x: ox, y: oy, z: oz } = _ray.origin, { x: dx, y: dy, z: dz } = _ray.direction;
  let best = Infinity;
  for (let t = 0; t < n; t += 3) {
    const i = ix ? ix.getX(t) : t, j = ix ? ix.getX(t + 1) : t + 1, k = ix ? ix.getX(t + 2) : t + 2;
    const ax = p.getX(i), ay = p.getY(i), az = p.getZ(i), ux = p.getX(j) - ax, uy = p.getY(j) - ay, uz = p.getZ(j) - az, wx = p.getX(k) - ax, wy = p.getY(k) - ay, wz = p.getZ(k) - az;
    const qx = dy * wz - dz * wy, qy = dz * wx - dx * wz, qz = dx * wy - dy * wx, det = ux * qx + uy * qy + uz * qz;
    if (det === 0) continue;
    const sx = ox - ax, sy = oy - ay, sz = oz - az, a = (sx * qx + sy * qy + sz * qz) / det;
    if (a < -1e-6 || a > 1 + 1e-6) continue;
    const rx = sy * uz - sz * uy, ry = sz * ux - sx * uz, rz = sx * uy - sy * ux, b = (dx * rx + dy * ry + dz * rz) / det;
    if (b < -1e-6 || a + b > 1 + 1e-6 || (side === FrontSide && det < 0) || (side === BackSide && det > 0)) continue;
    const far = (wx * rx + wy * ry + wz * rz) / det;
    if (far >= 0 && far < best) best = far;
  }
  if (best === Infinity) return;
  const point = _hit.copy(_ray.direction).multiplyScalar(best).add(_ray.origin).applyMatrix4(m.matrixWorld).clone(), distance = point.distanceTo(raycaster.ray.origin);
  if (distance >= raycaster.near && distance <= raycaster.far) intersects.push({ distance, point, object: m });
}

/** Ray test for a map piece: a bounds tree is built the first time a ray reaches it (a computer: once many have). */
function pieceRaycast(this: Mesh, raycaster: Raycaster, intersects: Intersection[]): void {
  const g = this.geometry as BufferGeometry & { boundsTree?: MeshBVH; raysSoFar?: number };
  if (!g.boundsTree) {
    if (!g.boundingSphere) g.computeBoundingSphere();
    _s.copy(g.boundingSphere!).applyMatrix4(this.matrixWorld);
    if (!raycaster.ray.intersectsSphere(_s)) return;
    if (plainFirst && (g.raysSoFar = (g.raysSoFar ?? 0) + 1) <= RAYS_BEFORE_TREE) return plainRaycast(this, g, raycaster, intersects);
    // `indirect`: the piece's own triangle order is left alone (it may be on the graphics chip).
    g.boundsTree = new MeshBVH(g, { indirect: true, targetLeafSize: quickTrees ? 40 : 16 });
  }
  acceleratedRaycast.call(this, raycaster, intersects);
}

const _box = new Box3();

export class TileGround {
  private pieces: Piece[] = [];
  private sorted = true;
  private ray = new Raycaster();
  private top = new Vector3();
  private up = new Vector3();
  private down = new Vector3();
  private hits: Intersection[] = [];
  /** Rays cast so far (shown in the performance numbers). */
  rays = 0;
  private cam = new PerspectiveCamera(CAM_FOV, 1, 5, 20000);
  private camOn = false;
  private camE = new Vector3();
  private camN = new Vector3();
  private camU = new Vector3();
  private camAt = new Vector3();
  private lastGround = NaN;
  /** Since when the map has had nothing loading (ms), or null. */
  private settledSince: number | null = null;
  /** Spots a ground camera looks at (the playne's, the runway ends being measured). */
  private watched: { lat: number; lon: number; r: number }[] = [];
  private followSpot = { lat: 0, lon: 0, r: 0 };
  private readonly onLoad = (e: { scene: Object3D; tile: Piece["tile"] }) => this.add(e.scene, e.tile);
  private readonly onDispose = (e: { scene: Object3D }) => this.remove(e.scene);

  /** `now`: the clock in ms (tests run their own). */
  constructor(readonly tiles: TilesRenderer, private readonly now: () => number = () => performance.now()) {
    (this.ray as unknown as { firstHitOnly: boolean }).firstHitOnly = true;
    tiles.addEventListener("load-model", this.onLoad as never);
    tiles.addEventListener("dispose-model", this.onDispose as never);
    tiles.forEachLoadedModel((scene: Object3D, tile: Piece["tile"]) => this.add(scene, tile));
  }

  private keepUntil = -Infinity;
  /**
   * The map is about to load all its pieces again (after a graphics reset): the ground from the
   * old ones stays until their replacements arrive, or for half a minute, so a playne standing
   * or flying low meanwhile keeps its ground.
   */
  keepWhileReloading(): void {
    this.keepUntil = this.now() + 30_000;
  }
  private dropOld(tile?: Piece["tile"]): void {
    for (const p of this.pieces.filter((q) => q.old && (!tile || q.tile === tile))) this.forget(p);
  }

  private add(scene: Object3D, tile: Piece["tile"]): void {
    if (this.pieces.some((p) => p.scene === scene)) return;
    this.dropOld(tile);
    // The piece may not be in the drawn scene yet (or ever): its place in the world is its own
    // matrix (the map's group sits at the world's origin, unmoved).
    if (!scene.parent) scene.updateMatrixWorld(true);
    let any = false;
    scene.traverse((o) => {
      if ((o as Mesh).isMesh) {
        (o as Mesh).raycast = pieceRaycast;
        any = true;
      }
    });
    if (!any) return;
    _box.setFromObject(scene);
    const sphere = _box.getBoundingSphere(new Sphere());
    const err = Number.isFinite(tile.geometricError) ? tile.geometricError : Infinity;
    this.pieces.push({ scene, tile, err, sphere, born: this.now() });
    this.sorted = false;
  }

  private remove(scene: Object3D): void {
    const p = this.pieces.find((q) => q.scene === scene);
    if (!p) return;
    if (this.now() < this.keepUntil) p.old = true;
    else this.forget(p);
  }

  private forget(p: Piece): void {
    this.pieces.splice(this.pieces.indexOf(p), 1);
    p.scene.traverse((o) => {
      const g = (o as Mesh).geometry as (BufferGeometry & { boundsTree?: MeshBVH }) | undefined;
      if (g?.boundsTree) g.boundsTree = undefined;
    });
  }

  /** How many map pieces the ground index holds. */
  get size(): number {
    return this.pieces.length;
  }

  /**
   * The ground at a spot (ellipsoid metres) from the finest map piece that covers it, with that
   * piece's error and whether it is the finest the map has there; undefined if no loaded piece
   * covers it.
   */
  fix(lat: number, lon: number): GroundFix | undefined {
    if (!this.sorted) {
      // Finest first: the first piece a ray hits is the finest covering the spot.
      this.pieces.sort((a, b) => a.err - b.err);
      this.sorted = true;
    }
    this.rays++;
    enuAxes(lat, lon, undefined, undefined, this.up);
    ecefFromLLH(lat, lon, RAY_TOP, this.top);
    this.ray.set(this.top, this.down.copy(this.up).negate());
    this.ray.far = RAY_TOP + 1000;
    for (const p of this.pieces) {
      if (!this.ray.ray.intersectsSphere(p.sphere)) continue;
      this.hits.length = 0;
      this.ray.intersectObject(p.scene, true, this.hits);
      if (!this.hits.length) continue;
      let best = this.hits[0];
      for (const h of this.hits) if (h.distance < best.distance) best = h;
      // The finest the map has here: a piece with no finer pieces below it, or (a map that
      // offers nothing finer, e.g. finer pieces that fail to load) one held a while under a
      // ground camera with the map settled, which means nothing finer is coming.
      const now = this.now();
      const final =
        !p.tile.children ||
        p.tile.children.length === 0 ||
        (p.err <= SETTLED_FINAL_MAX_ERR && this.settledSince !== null && now - this.settledSince > SETTLED_MS && now - p.born > SETTLED_MS && this.isWatched(lat, lon));
      return { h: llhFromEcef(best.point).height, err: p.err, final };
    }
    return undefined;
  }

  /** Note whether the map has anything loading (each frame the ground camera moves). */
  private tick(): void {
    if (this.keepUntil > 0 && this.now() >= this.keepUntil) {
      this.keepUntil = -Infinity;
      this.dropOld();
    }
    const st = (this.tiles as unknown as { stats?: { downloading?: number; parsing?: number; queued?: number } }).stats;
    const busy = !this.tiles.root || (st?.downloading ?? 0) + (st?.parsing ?? 0) + (st?.queued ?? 0) > 0;
    if (busy) this.settledSince = null;
    else this.settledSince ??= this.now();
  }

  private isWatched(lat: number, lon: number): boolean {
    const k = Math.cos((lat * Math.PI) / 180);
    for (const w of this.watched) if (Math.hypot((lat - w.lat) * 111320, (lon - w.lon) * 111320 * k) < w.r) return true;
    return false;
  }

  /**
   * Keep fine enough map pieces loading under the playne (and, low down, ahead of it at speed),
   * whatever the main camera looks at: a small camera looks straight down at the ground.
   * `east` and `north` are the playne's ground speed (m/s), `agl` its height above the ground
   * (metres): the pieces asked for are finer the lower it is (groundTargetErr), and the camera
   * is off high up. `errorTarget` is the map's current detail target (pixels): the camera's
   * pretend screen size follows it, so the pieces it asks for stay that many metres fine at any
   * detail setting.
   */
  follow(lat: number, lon: number, east = 0, north = 0, agl = 0, errorTarget = this.tiles.errorTarget): void {
    this.tick();
    if (agl > FOLLOW_MAX_AGL) {
      this.stopFollowing();
      return;
    }
    const speed = Math.hypot(east, north);
    // Very low: up to two seconds ahead at speed (at most 600 m), so the pieces there start
    // loading before the playne arrives. The piece directly under the playne stays in the index
    // after the camera moves on, so the reading there doesn't depend on this camera seeing it.
    const lead = agl < LEAD_MAX_AGL ? Math.min(600, speed * 2) : 0;
    this.followSpot.lat = lat;
    this.followSpot.lon = lon;
    this.followSpot.r = 150;
    if (!this.watched.includes(this.followSpot)) this.watched.push(this.followSpot);
    const k = speed > 1 ? lead / speed / 2 : 0;
    const la = lat + (north * k) / 111320;
    const lo = lon + (east * k) / (111320 * Math.cos((lat * Math.PI) / 180));
    const f = this.fix(la, lo);
    let g = f?.h;
    // Nothing loaded there yet: the last ground seen, or (nothing ever) from high above any
    // ground, so the camera can't sit under the ground seeing nothing.
    if (g === undefined || !Number.isFinite(g)) g = Number.isFinite(this.lastGround) ? this.lastGround : RAY_TOP - CAM_UP;
    else this.lastGround = g;
    // A strip along the way the playne goes: from 150 m behind it to 150 m past the lead,
    // 300 m wide.
    const along = lead + 300;
    const across = 300;
    // (At least as high as the playne: a camera low down sits inside the tall boxes of coarse
    // pieces, and the map then loads every level under it to the finest.)
    const up = Math.max(CAM_UP, agl, along / 2 / Math.tan(((CAM_FOV / 2) * Math.PI) / 180));
    const cam = this.cam;
    enuAxes(la, lo, this.camE, this.camN, this.camU);
    ecefFromLLH(la, lo, g + up, cam.position);
    // The picture's height runs along the track (north when hardly moving).
    if (speed > 1) cam.up.copy(this.camN).multiplyScalar(north / speed).addScaledVector(this.camE, east / speed);
    else cam.up.copy(this.camN);
    cam.lookAt(ecefFromLLH(la, lo, g, this.camAt));
    cam.aspect = Math.min(1, across / along);
    cam.updateMatrixWorld();
    cam.updateProjectionMatrix();
    if (!this.camOn) {
      this.tiles.setCamera(cam);
      this.camOn = true;
    }
    const [, h] = probeResolution(up, errorTarget, groundTargetErr(agl));
    this.tiles.setResolution(cam, Math.max(64, Math.round(h * cam.aspect)), h);
  }

  /** Stop the ground camera (the map hidden, or the world closing). */
  stopFollowing(): void {
    this.watched = this.watched.filter((w) => w !== this.followSpot);
    if (!this.camOn) return;
    this.tiles.deleteCamera(this.cam);
    this.camOn = false;
  }

  /**
   * Known ground heights at points that may be far from the camera (runway ends): a small camera
   * looks down on each so its fine pieces load, then the reading is taken once it is known.
   * Undefined where it didn't become known in time. `pump` runs the map's loading when the
   * game isn't drawing; `perBatch` cameras work at once. `canWait`: what the player sees loads first.
   */
  async measure(points: { lat: number; lon: number }[], o: { perBatch: number; maxMs?: number; pump?: () => void; guess?: (lat: number, lon: number) => number; wait?: (ms: number) => Promise<void>; canWait?: boolean }): Promise<(GroundFix | undefined)[]> {
    const out: (GroundFix | undefined)[] = points.map(() => undefined);
    const maxMs = o.maxMs ?? 15_000;
    const wait = o.wait ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
    const groups = new Map<string, number[]>();
    points.forEach((p, i) => {
      const k = `${p.lat.toFixed(5)},${p.lon.toFixed(5)}`;
      const list = groups.get(k);
      if (list) list.push(i);
      else groups.set(k, [i]);
    });
    const spots = [...groups.values()];
    for (let at = 0; at < spots.length; at += o.perBatch) {
      const batch = spots.slice(at, at + o.perBatch);
      // Each camera 400 m above the ground there as known so far (a guess at first; re-aimed as
      // coarser pieces arrive, so a bad guess can't leave it under the ground seeing nothing).
      const aimAt = (cam: PerspectiveCamera, p: { lat: number; lon: number }) => {
        const f = this.fix(p.lat, p.lon)?.h;
        const g = f ?? o.guess?.(p.lat, p.lon) ?? 0;
        const n = new Vector3();
        enuAxes(p.lat, p.lon, undefined, n);
        // (Nothing loaded there and no guess: from high above any ground, until a piece arrives.)
        ecefFromLLH(p.lat, p.lon, f === undefined && !o.guess ? RAY_TOP : g + CAM_UP, cam.position);
        cam.up.copy(n);
        cam.lookAt(ecefFromLLH(p.lat, p.lon, g));
        cam.updateMatrixWorld();
        cam.updateProjectionMatrix();
        this.tiles.setResolution(cam, ...probeResolution(CAM_UP, this.tiles.errorTarget));
      };
      const spotsHere = batch.map((idx) => ({ lat: points[idx[0]].lat, lon: points[idx[0]].lon, r: 100 }));
      this.watched.push(...spotsHere);
      const cams = batch.map((idx) => {
        const cam = new PerspectiveCamera(CAM_FOV, 1, 5, 20000);
        cam.userData.canWait = o.canWait === true;
        this.tiles.setCamera(cam);
        aimAt(cam, points[idx[0]]);
        return cam;
      });
      const t0 = performance.now();
      const done = new Set<number>();
      while (done.size < batch.length && performance.now() - t0 < maxMs) {
        batch.forEach((idx, j) => {
          if (!done.has(j)) aimAt(cams[j], points[idx[0]]);
        });
        o.pump?.();
        this.tick();
        batch.forEach((idx, j) => {
          if (done.has(j)) return;
          const p = points[idx[0]];
          const f = this.fix(p.lat, p.lon);
          if (!fixKnown(f)) return;
          done.add(j);
          for (const i of idx) out[i] = f;
        });
        if (done.size < batch.length) await wait(100);
      }
      for (const c of cams) this.tiles.deleteCamera(c);
      this.watched = this.watched.filter((w) => !spotsHere.includes(w));
    }
    return out;
  }

  dispose(): void {
    this.stopFollowing();
    this.tiles.removeEventListener("load-model", this.onLoad as never);
    this.tiles.removeEventListener("dispose-model", this.onDispose as never);
    this.pieces.length = 0;
  }
}

/**
 * The pretend screen size for a camera `up` metres above the ground, so that the map (which
 * refines a piece while its error, in pixels, is over `errorTarget`) loads pieces about
 * `targetErr` metres fine under it. Nothing is drawn with it: it only chooses pieces.
 */
export function probeResolution(up: number, errorTarget: number, targetErr = TARGET_ERR): [number, number] {
  const px = Math.round((Math.max(1, errorTarget) * up * 2 * Math.tan(((CAM_FOV / 2) * Math.PI) / 180)) / targetErr);
  const r = Math.max(64, Math.min(16384, px));
  return [r, r];
}
