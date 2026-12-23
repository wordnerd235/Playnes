// The map's list of pieces, kept small. The owner's iPad, 23 Dec 2026, F-16 at 460 kt over New Jersey:
// the whole picture stood still for 5-6 frames every 8 to 11 seconds, with nothing on the map changing.
// The same flight in Safari's JavaScript engine: about that often the browser goes through everything
// the page keeps in memory to clear out what is no longer used, and the longer that list, the longer the
// stop. The map kept about 2.5 million things: each of some 38,000 known pieces was made of about 40 of
// them, and each loaded piece still held the file it came from. Here:
// - where a piece is, is one thing instead of thirty (LeanBounds), with the same answers;
// - once a piece is loaded, only the copyright line of its file is kept.

import { Box3, type Matrix4, type Plane, Ray, type Sphere, Vector3 } from "three";
import type { TilesRenderer } from "3d-tiles-renderer";

interface FrustumLike {
  planes: Plane[];
  points: Vector3[];
}

/** A box anywhere in space, in 15 numbers: its middle, its three directions and half its size along each. */
export class LeanBounds {
  readonly x: number; readonly y: number; readonly z: number;
  readonly ax: number; readonly ay: number; readonly az: number;
  readonly bx: number; readonly by: number; readonly bz: number;
  readonly cx: number; readonly cy: number; readonly cz: number;
  readonly a: number; readonly b: number; readonly c: number;

  /** From a map file's 12 numbers (middle, then the three half sides), placed by `m`. */
  constructor(d: ArrayLike<number>, m: Matrix4) {
    const p = _p.set(d[0], d[1], d[2]).applyMatrix4(m);
    const u = _u.set(d[3], d[4], d[5]), v = _v.set(d[6], d[7], d[8]), w = _w.set(d[9], d[10], d[11]);
    this.a = u.length();
    this.b = v.length();
    this.c = w.length();
    u.normalize();
    v.normalize();
    w.normalize();
    // (A flat box: its missing direction from the other two.)
    if (this.a === 0) u.crossVectors(v, w);
    if (this.b === 0) v.crossVectors(u, w);
    if (this.c === 0) w.crossVectors(u, v);
    u.transformDirection(m);
    v.transformDirection(m);
    w.transformDirection(m);
    this.x = p.x; this.y = p.y; this.z = p.z;
    this.ax = u.x; this.ay = u.y; this.az = u.z;
    this.bx = v.x; this.by = v.y; this.bz = v.z;
    this.cx = w.x; this.cy = w.y; this.cz = w.z;
  }

  get radius(): number {
    return Math.sqrt(this.a * this.a + this.b * this.b + this.c * this.c);
  }

  /** Metres from a point to the box (0 inside it). */
  distanceToPoint(p: Vector3): number {
    const x = p.x - this.x, y = p.y - this.y, z = p.z - this.z;
    const i = Math.max(0, Math.abs(x * this.ax + y * this.ay + z * this.az) - this.a);
    const j = Math.max(0, Math.abs(x * this.bx + y * this.by + z * this.bz) - this.b);
    const k = Math.max(0, Math.abs(x * this.cx + y * this.cy + z * this.cz) - this.c);
    return Math.sqrt(i * i + j * j + k * k);
  }

  intersectsFrustum(f: FrustumLike): boolean {
    // Wholly outside one side of the view?
    for (let i = 0; i < 6; i++) {
      const n = f.planes[i].normal;
      const middle = n.x * this.x + n.y * this.y + n.z * this.z + f.planes[i].constant;
      const reach = this.a * Math.abs(n.x * this.ax + n.y * this.ay + n.z * this.az) + this.b * Math.abs(n.x * this.bx + n.y * this.by + n.z * this.bz) + this.c * Math.abs(n.x * this.cx + n.y * this.cy + n.z * this.cz);
      if (middle + reach < 0) return false;
    }
    // Or the whole view outside one side of the box?
    return this.reaches(f, this.ax, this.ay, this.az, this.a) && this.reaches(f, this.bx, this.by, this.bz, this.b) && this.reaches(f, this.cx, this.cy, this.cz, this.c);
  }

  private reaches(f: FrustumLike, x: number, y: number, z: number, half: number): boolean {
    const at = x * this.x + y * this.y + z * this.z;
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < 8; i++) {
      const q = f.points[i], d = x * q.x + y * q.y + z * q.z - at;
      if (d < lo) lo = d;
      if (d > hi) hi = d;
    }
    return hi >= -half && lo <= half;
  }

  /** The ray seen from the box, which is then an upright one around 0. */
  private inside(ray: Ray): Ray {
    const o = ray.origin, d = ray.direction, x = o.x - this.x, y = o.y - this.y, z = o.z - this.z;
    _ray.origin.set(x * this.ax + y * this.ay + z * this.az, x * this.bx + y * this.by + z * this.bz, x * this.cx + y * this.cy + z * this.cz);
    _ray.direction.set(d.x * this.ax + d.y * this.ay + d.z * this.az, d.x * this.bx + d.y * this.by + d.z * this.bz, d.x * this.cx + d.y * this.cy + d.z * this.cz);
    _box.max.set(this.a, this.b, this.c);
    _box.min.copy(_box.max).negate();
    return _ray;
  }
  intersectsRay(ray: Ray): boolean {
    return this.inside(ray).intersectsBox(_box);
  }
  /** Where a ray enters the box (its start, if that is inside), or null. */
  intersectRay(ray: Ray, target: Vector3): Vector3 | null {
    const r = this.inside(ray);
    if (_box.containsPoint(r.origin)) return target.copy(ray.origin);
    const hit = r.intersectBox(_box, _p);
    return hit && ray.at(hit.distanceTo(r.origin), target);
  }

  getSphere(s: Sphere): void {
    s.center.set(this.x, this.y, this.z);
    s.radius = this.radius;
  }
}

/** What a list of map pieces (a tileset file) says about one, and what the map library adds to it. */
export interface ListedTile {
  parent?: ListedTile | null;
  children: ListedTile[];
  geometricError: number;
  refine?: string;
  transform?: number[];
  boundingVolume: { box?: number[] };
  content?: { uri?: string; url?: string; boundingVolume?: object };
  contents?: unknown;
  implicitTiling?: unknown;
  internal?: Record<string, unknown> & { depth: number; depthFromRenderedParent: number };
  traversal?: object;
  engineData?: { scene: unknown; metadata: { asset?: unknown } | null; boundingVolume: unknown; transform: Matrix4; transformInverse: Matrix4 };
  toJSON?: () => unknown;
}

const NOTHING = Object.freeze({});
const noJSON = () => null;

/** Only pieces like Google's: a box, on their parent's place, in the present file format. */
function plain(t: ListedTile, parent: ListedTile | null | undefined): boolean {
  return !!parent?.engineData && !!t.boundingVolume.box && !("sphere" in t.boundingVolume) && !("region" in t.boundingVolume) && !t.transform && !t.internal && !t.contents && !t.implicitTiling && !(t.content && (t.content.url !== undefined || t.content.boundingVolume));
}

interface Library {
  processedTiles: Set<object>;
  stats: { tilesProcessed: number };
  plugins: { preprocessNode?: (t: ListedTile, dir: string, parent: ListedTile | null) => void }[];
  preprocessNode(t: ListedTile, dir: string, parent?: ListedTile | null): void;
}

/** Make the map library `tiles` keep its list small. Before anything is loaded. */
export function keepListSmall(tiles: TilesRenderer): void {
  const lib = tiles as unknown as Library;
  const usual = lib.preprocessNode;
  lib.preprocessNode = function (t, dir, parent = null) {
    if (!plain(t, parent)) return usual.call(this, t, dir, parent);
    // What the library's own preprocessNode does (3d-tiles-renderer 0.5.5; tests/mapList.test.ts
    // compares the two), with the place shared with the parent.
    this.processedTiles.add(t);
    this.stats.tilesProcessed++;
    const above = parent!.internal!, uri = t.content?.uri;
    const list = !!uri && /\.json$/i.test(uri.split(/[?#]/)[0]), drawn = !!uri && !list;
    t.parent = parent;
    t.children ??= [];
    t.internal = {
      hasContent: !!uri, hasRenderableContent: drawn, hasUnrenderableContent: list, loadingState: 0, basePath: dir,
      depth: above.depth + 1, depthFromRenderedParent: above.depthFromRenderedParent + (drawn ? 1 : 0),
      isVirtual: false, virtualChildCount: 0, renderer: this, bytesUsed: 0, tileset: null,
    };
    t.traversal = {
      distanceFromCamera: Infinity, error: Infinity, inFrustum: false, wasInFrustum: false, isLeaf: false, used: false, usedLastFrame: false,
      visible: false, wasSetVisible: false, active: false, wasSetActive: false, allChildrenReady: false, allChildrenLoaded: false,
      kicked: false, allUsedChildrenProcessed: false, lastFrameVisited: -1, unconditionallyRefine: false,
    };
    t.refine ||= parent!.refine;
    const place = parent!.engineData!;
    t.engineData = { scene: null, metadata: null, boundingVolume: null, transform: place.transform, transformInverse: place.transformInverse };
    for (const p of this.plugins) if ((p as unknown) !== this) p.preprocessNode?.(t, dir, parent);
    t.engineData.boundingVolume = new LeanBounds(t.boundingVolume.box!, place.transform);
    t.boundingVolume = NOTHING;
    t.toJSON = noJSON;
  };
  tiles.addEventListener("load-model", (e: { tile: object }) => {
    // Google's copyright lines (shown bottom left) come from here; the rest is the opened file.
    const d = (e.tile as ListedTile).engineData;
    if (d?.metadata) d.metadata = { asset: d.metadata.asset };
  });
}

const _ray = new Ray();
const _box = new Box3();
const _p = new Vector3();
const _u = new Vector3();
const _v = new Vector3();
const _w = new Vector3();
