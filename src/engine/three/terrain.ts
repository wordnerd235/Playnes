// Quadtree terrain for the three.js engine (Test2). Web Mercator z/x/y tiles, the same scheme
// as our map pictures. Each tile is a small grid of vertices placed in ECEF relative to the
// tile's centre (never raw ECEF numbers in a vertex buffer), with skirts against cracks.
// Heights come from the same function the physics uses, so the drawn ground is the flight
// ground, runway pads included.

import { detailDistance, detailWeight, lookAheadM, offMiddle, SHARE_FOCUS, ViewSpeed } from "./detailShare.ts";
import type { PicturePacker } from "./packPictures.ts";
import {
  BufferAttribute,
  BufferGeometry,
  Group,
  ImageBitmapLoader,
  CanvasTexture,
  type Texture,
  LinearMipmapLinearFilter,
  LinearFilter,
  Mesh,
  MeshLambertMaterial,
  SRGBColorSpace,
  Vector3,
  type PerspectiveCamera,
} from "three";
import { ecefFromLLH, enuAxes } from "../geo.ts";

export interface TerrainSource {
  /** Ground height (m) at lat/lon. */
  height(lat: number, lon: number): number;
  /** False while this tile's exact heights are still coming (it waits, and the bigger tile above it shows). */
  heightReady?(z: number, x: number, y: number): boolean;
  /** Is there a map picture for this tile? */
  imageAvailable(x: number, y: number, z: number): boolean;
  imageUrl(x: number, y: number, z: number): string;
  /** Tiles to start from (they cover the whole area). */
  roots: [number, number, number][];
  /** Deepest terrain level. */
  maxZoom: number;
  /**
   * A second picture layer drawn over the first where it has tiles (the photo map's aerial
   * photos, with see-through faded edges): its z/x/y tile address, or null where there is none.
   */
  overlay?: { url(x: number, y: number, z: number): string | null; maxZoom: number; tileSize?: number };
}

const GRID = 33; // vertices per side

function tileLat(y: number, z: number): number {
  const n = Math.PI * (1 - (2 * y) / 2 ** z);
  return (Math.atan(Math.sinh(n)) * 180) / Math.PI;
}
function tileLon(x: number, z: number): number {
  return (x / 2 ** z) * 360 - 180;
}

/** Shared index buffer for a GRIDxGRID tile plus its four skirts. */
function makeIndex(): BufferAttribute {
  const idx: number[] = [];
  const G = GRID;
  for (let j = 0; j < G - 1; j++) {
    for (let i = 0; i < G - 1; i++) {
      const a = j * G + i;
      idx.push(a, a + G, a + 1, a + 1, a + G, a + G + 1);
    }
  }
  // Skirts: a second ring of vertices hanging below the edge. Edge order: north row, east column,
  // south row, west column; each edge vertex k has its skirt twin at base + k.
  const base = G * G;
  const edge = edgeVertices();
  for (let k = 0; k < edge.length; k++) {
    const k2 = (k + 1) % edge.length;
    const a = edge[k];
    const b = edge[k2];
    const as = base + k;
    const bs = base + k2;
    // Both windings, so the skirt shows from either side (cheap: it's a thin strip).
    idx.push(a, as, b, b, as, bs, a, b, as, b, bs, as);
  }
  return new BufferAttribute(new Uint16Array(idx), 1);
}

let EDGE: number[] | null = null;
function edgeVertices(): number[] {
  if (EDGE) return EDGE;
  const G = GRID;
  const e: number[] = [];
  for (let i = 0; i < G - 1; i++) e.push(i); // north, west to east
  for (let j = 0; j < G - 1; j++) e.push(j * G + G - 1); // east, north to south
  for (let i = G - 1; i > 0; i--) e.push((G - 1) * G + i); // south, east to west
  for (let j = G - 1; j > 0; j--) e.push(j * G); // west, south to north
  EDGE = e;
  return e;
}

class Tile {
  mesh: Mesh | null = null;
  children: Tile[] | null = null;
  /** ECEF centre and bounding radius (for distance and culling). */
  centre = new Vector3();
  radius = 0;
  /** Size in metres (for the detail test). */
  size = 0;
  texture: Texture | null = null;
  /** Which tile the picture comes from (this one or an ancestor). */
  texFrom: Tile | null = null;
  loadingImage = false;
  /** Overlay picture (this tile's or an ancestor's) and where it comes from. */
  ovTexture: Texture | null = null;
  ovFrom: Tile | null = null;
  loadingOverlay = false;
  usedAt = 0;
  drawnAt = 0;
  /** No overlay picture anywhere above this tile (outside the photo areas). */
  ovNone = false;
  /** The piece whose own photo this one should show (`photosByNeed`), and until when not to ask again (ms). */
  ovWant: Tile | null = null;
  ovAgain = 0;
  /** How soon it's needed: smaller is sooner. */
  need = Infinity;
  /** Has it a photo of its own, and can it split past the map's own detail (undefined: not looked up yet). */
  photo?: boolean;
  deeper?: boolean;
  /** The heights its mesh was built from (GRID x GRID, rows north to south). */
  hts: Float32Array | null = null;
  constructor(
    readonly z: number,
    readonly x: number,
    readonly y: number,
    readonly parent: Tile | null,
  ) {
    const n = tileLat(y, z);
    const s = tileLat(y + 1, z);
    const w = tileLon(x, z);
    const e = tileLon(x + 1, z);
    ecefFromLLH((n + s) / 2, (w + e) / 2, 0, this.centre);
    const c = ecefFromLLH(n, w, 0, _v);
    this.radius = c.distanceTo(this.centre) * 1.05;
    this.size = (e - w) * 111_320 * Math.cos((((n + s) / 2) * Math.PI) / 180);
  }
}

const _v = new Vector3();
const _v2 = new Vector3();

/** Map-tile coordinates (fractional) of a point at zoom z. */
function tileXY(lat: number, lon: number, z: number): [number, number] {
  const n = 2 ** z;
  const r = (lat * Math.PI) / 180;
  return [((lon + 180) / 360) * n, ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n];
}
function tileHas(t: Tile, lat: number, lon: number): boolean {
  const [x, y] = tileXY(lat, lon, t.z);
  return x >= t.x && x < t.x + 1 && y >= t.y && y < t.y + 1;
}
/** Height on a tile's mesh: its grid is even in longitude and Mercator y, each cell cut into two
 *  triangles along the diagonal from its north-east to its south-west corner. */
function meshHeight(t: Tile, lat: number, lon: number): number {
  const G = GRID;
  const h = t.hts!;
  const [x, y] = tileXY(lat, lon, t.z);
  const fi = Math.min(G - 1 - 1e-9, Math.max(0, (x - t.x) * (G - 1)));
  const fj = Math.min(G - 1 - 1e-9, Math.max(0, (y - t.y) * (G - 1)));
  const i = Math.floor(fi);
  const j = Math.floor(fj);
  const u = fi - i;
  const v = fj - j;
  const h00 = h[j * G + i];
  const h10 = h[j * G + i + 1];
  const h01 = h[(j + 1) * G + i];
  const h11 = h[(j + 1) * G + i + 1];
  return u + v <= 1 ? h00 + u * (h10 - h00) + v * (h01 - h00) : h11 + (1 - u) * (h01 - h11) + (1 - v) * (h10 - h11);
}

export interface TerrainStats {
  drawn: number;
  built: number;
  textures: number;
  buildMs: number;
}

// ---- Water (see QuadTerrain.water) ----

const WATER_PARS = /* glsl */ `
uniform float uWaterOn;
uniform float uRipple;
uniform float uTime;
uniform vec3 uCamFrac;
#ifdef T_OVERLAY
uniform sampler2D ovMap;
uniform float ovOn;
uniform float uPhoto;
uniform float uGrain;
uniform float uPlain;
varying vec2 vOvUv;
#endif
// The cartoon map's two water colours (fill and shoreline, as in src/world/watermask.ts).
float tWaterMask(vec3 lin) {
  vec3 c = pow(max(lin, vec3(0.0)), vec3(1.0 / 2.2));
  float d1 = dot(abs(c - vec3(72.0, 156.0, 222.0) / 255.0), vec3(1.0));
  float d2 = dot(abs(c - vec3(150.0, 205.0, 240.0) / 255.0), vec3(1.0));
  return 1.0 - smoothstep(0.14, 0.24, min(d1, d2));
}
// Soft random dots of a size (m; 1,024 must be a whole number of them).
float tHash(vec3 c) {
  c = fract(c * vec3(0.1031, 0.1030, 0.0973));
  c += dot(c, c.yxz + 33.33);
  return fract((c.x + c.y) * c.z);
}
float tNoise(vec3 p, float size) {
  float n = 1024.0 / size;
  vec3 q = p / size, i = floor(q), f = q - i;
  f = f * f * (3.0 - 2.0 * f);
  vec3 a = mod(i, n), b = mod(i + 1.0, n);
  return mix(mix(mix(tHash(a), tHash(vec3(b.x, a.yz)), f.x), mix(tHash(vec3(a.x, b.y, a.z)), tHash(vec3(b.xy, a.z)), f.x), f.y),
             mix(mix(tHash(vec3(a.xy, b.z)), tHash(vec3(b.x, a.y, b.z)), f.x), mix(tHash(vec3(a.x, b.yz)), tHash(b), f.x), f.y), f.z);
}
// Small waves: a few sines on world axes, with whole numbers of waves per 1,024 m (so they
// line up with uCamFrac's wrap). Returns the slope (world axes).
vec3 tRippleSlope(vec3 p, float t) {
  const float K = 6.2831853 / 1024.0;
  vec3 k1 = vec3(37.0, -21.0, 12.0) * K;
  vec3 k2 = vec3(-64.0, 29.0, 45.0) * K;
  vec3 k3 = vec3(101.0, 77.0, -58.0) * K;
  vec3 k4 = vec3(-150.0, 110.0, 95.0) * K;
  vec3 g = k1 * cos(dot(k1, p) + t * 0.9) * 0.5;
  g += k2 * cos(dot(k2, p) - t * 1.3) * 0.35;
  g += k3 * cos(dot(k3, p) + t * 1.7) * 0.22;
  g += k4 * cos(dot(k4, p) - t * 2.2) * 0.15;
  return g;
}
`;

const WATER_MASK = /* glsl */ `
float tWater = tWaterMask(diffuseColor.rgb) * uWaterOn;
#ifdef T_OVERLAY
if (uPlain > 0.0) {
  // Round the photos: the cartoon's bright green toned to a satellite photo's average, its water to the sea's.
  float lum = dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1));
  vec3 land = vec3(0.17, 0.22, 0.12) * uPhoto * clamp(lum / 0.42, 0.6, 1.6);
  diffuseColor.rgb = mix(diffuseColor.rgb, mix(land, vec3(0.05, 0.1, 0.13) * uPhoto * 1.6, tWater), uPlain);
}
if (ovOn > 0.5) {
  vec4 ov = texture2D(ovMap, vOvUv);
  vec3 ph = ov.rgb * uPhoto;
  float nearD = length(vViewPosition);
  if (uGrain > 0.0 && nearD < 900.0) {
    // (On world axes; repeats every 1,024 m, like uCamFrac.)
    vec3 gp = uCamFrac + (vec4(-vViewPosition, 0.0) * viewMatrix).xyz;
    float g = 0.0;
    if (nearD < 90.0) g += (tNoise(gp, 0.125) - 0.5) * 0.9 * (1.0 - smoothstep(25.0, 90.0, nearD));
    if (nearD < 300.0) g += (tNoise(gp, 0.5) - 0.5) * 0.7 * (1.0 - smoothstep(90.0, 300.0, nearD));
    g += (tNoise(gp, 2.0) - 0.5) * 0.5 * (1.0 - smoothstep(300.0, 900.0, nearD));
    // Grass and leaves are rougher than tarmac.
    float leafy = clamp((2.0 * ov.g - ov.r - ov.b) * 6.0, 0.0, 1.0);
    ph *= 1.0 + g * uGrain * mix(0.45, 1.0, leafy);
  }
  diffuseColor.rgb = mix(diffuseColor.rgb, ph, ov.a);
  // Real photos already show the water: a lighter touch (and the cartoon shoreline may be off).
  tWater *= 1.0 - 0.45 * ov.a;
}
#endif
`;

const WATER_SHADE = /* glsl */ `
if (tWater > 0.01) {
  vec3 V = normalize(vViewPosition);
  vec3 N = normal;
  float dist = length(vViewPosition);
  if (uRipple > 0.5) {
    vec3 rel = transformNormalByInverseViewMatrix(-vViewPosition, viewMatrix) * dist;
    vec3 nW = transformNormalByInverseViewMatrix(N, viewMatrix);
    vec3 g = tRippleSlope(uCamFrac + rel, uTime);
    g -= dot(g, nW) * nW;
    float s = 0.55 * (1.0 - smoothstep(250.0, 2500.0, dist));
    nW = normalize(nW - g * s);
    N = normalize((viewMatrix * vec4(nW, 0.0)).xyz);
  }
  vec3 R = reflect(-V, N);
  float cosT = clamp(dot(N, V), 0.0, 1.0);
  float F = 0.04 + 0.96 * pow(1.0 - cosT, 5.0);
  vec3 sky = vec3(0.5, 0.65, 0.85) * 0.2;
  #ifdef USE_LIGHT_PROBES
  sky = getLightProbeIrradiance(lightProbe, R) / PI;
  #endif
  vec3 glint = vec3(0.0);
  #if NUM_DIR_LIGHTS > 0
  float rl = max(dot(R, directionalLights[0].direction), 0.0);
  glint = directionalLights[0].color * (pow(rl, 700.0) * 2.5 + pow(rl, 60.0) * 0.06);
  #endif
  // Deeper colour than the cartoon paint, plus the sky by Fresnel, plus the sun's sparkle.
  vec3 wcol = outgoingLight * 0.8 * (1.0 - F) + sky * F * 1.4 + glint;
  outgoingLight = mix(outgoingLight, wcol, tWater);
}
`;

export class QuadTerrain {
  readonly group = new Group();
  /** Allowed blur in screen pixels (lower = sharper, more tiles). */
  sseTarget = 2;
  /**
   * Graphics memory the map pictures may use (MB). Over it, the map eases its detail until it
   * fits again (phones have little memory, and Safari reloads a page that uses too much).
   */
  pictureBudgetMB = Infinity;
  /** Detail easing for memory: 1 = full detail. */
  memScale = 1;
  /** Packs the photo map's pictures to an eighth of the memory (null: they stay as they come). */
  packer: PicturePacker | null = null;
  /** Graphics memory the map pictures use now (bytes). */
  pictureBytes = 0;
  /**
   * Detail where you look and fly to, as on Google's map (detailShare.ts), and photos fetched by how soon they
   * are needed. Without it (Test2) every direction gets the same: over Mobile in a fast jet more than
   * half of the pieces and photos were behind the playne, the memory for them ran out, and the
   * whole map went twice as coarse (owner, 25 Dec: "only doesn't load enough detail far enough away").
   */
  focus = false;
  private viewSpeed = new ViewSpeed();
  private ahead = new Vector3();
  private viewDir = new Vector3();
  private lastT = 0;
  private updatedAt = 0;
  private photoQueue = new Set<Tile>();
  private photosComing = 0;
  /** Pieces within 3 km of the camera are split down to at least this zoom. */
  nearZoom = 14;
  /** Most new tiles built per frame (spreads the work so frames stay even). */
  buildPerFrame = 2;
  stats: TerrainStats = { drawn: 0, built: 0, textures: 0, buildMs: 0 };
  private roots: Tile[];
  private index = makeIndex();
  private loader = new ImageBitmapLoader();
  private all = new Set<Tile>();
  private frame = 0;
  private pending = 0;
  private maxAniso = 4;
  /**
   * Water, shared by every tile: where the cartoon map paints water (also under the photo map),
   * the ground reflects the sky, glints in the sun and (medium and high looks) ripples.
   * `camFrac` is the camera's position modulo 1,024 m (computed in double precision), so the
   * ripples stay steady far from the Earth's centre.
   */
  readonly water = {
    uWaterOn: { value: 1 },
    uRipple: { value: 0 },
    uTime: { value: 0 },
    uCamFrac: { value: new Vector3() },
    /** How bright the photo map's photos are shown (1 = as they are). */
    uPhoto: { value: 1 },
    /** Fine grain on the photos close to the eye, where a photo's own dots are as big as plates (0 = none). */
    uGrain: { value: 0 },
    /** Photo map in Test3: the cartoon ground round the photos in natural colours (0 to 1). */
    uPlain: { value: 0 },
  };

  material(tex: Texture | null): MeshLambertMaterial {
    const m = new MeshLambertMaterial({ map: tex, color: tex ? 0xffffff : 0x6f8f55 });
    const overlay = !!this.src.overlay;
    // The overlay: sampled with the tile's own UVs (uv1) mapped into its picture's tile, and
    // laid over the map picture by its own transparency.
    const u = { ovMap: { value: null as Texture | null }, ovOn: { value: 0 }, ovXform: { value: new Vector3(0, 0, 1) } };
    m.userData.ov = u;
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, u, this.water);
      sh.defines = { ...(sh.defines ?? {}), T_WATER: 1, ...(overlay ? { T_OVERLAY: 1 } : {}) };
      sh.vertexShader = sh.vertexShader
        .replace("#include <common>", "#include <common>\n#ifdef T_OVERLAY\nattribute vec2 uv1;\nuniform vec3 ovXform;\nvarying vec2 vOvUv;\n#endif")
        .replace("#include <uv_vertex>", "#include <uv_vertex>\n#ifdef T_OVERLAY\nvOvUv = (ovXform.xy + uv1) / ovXform.z;\n#endif");
      sh.fragmentShader = sh.fragmentShader
        .replace("#include <common>", "#include <common>\n" + WATER_PARS)
        .replace("#include <map_fragment>", "#include <map_fragment>\n" + WATER_MASK)
        .replace("#include <envmap_fragment>", "#include <envmap_fragment>\n" + WATER_SHADE);
    };
    m.customProgramCacheKey = () => (overlay ? "terrain-water-overlay" : "terrain-water");
    return m;
  }

  /** Can this tile split further (the overlay can be sharper than the base map)? */
  /**
   * The height of the ground as drawn now at lat/lon (the mesh of the tile showing there, between
   * its grid points the way its triangles run), or undefined where nothing is drawn. Far tiles are
   * coarse: the drawn ground can be tens of metres from the real one on hills, and the playne
   * must sit on, and hit, what's on screen.
   */
  drawnHeight(lat: number, lon: number): number | undefined {
    for (const r of this.roots) {
      let t: Tile | null = r;
      if (!tileHas(t, lat, lon)) continue;
      while (t) {
        if (t.mesh?.visible && t.hts) return meshHeight(t, lat, lon);
        if (!t.children) return undefined;
        t = t.children.find((c) => tileHas(c, lat, lon)) ?? null;
      }
      return undefined;
    }
    return undefined;
  }

  /** Zoom of the piece drawn at lat/lon (for the test tools), or -1. */
  drawnZoom(lat: number, lon: number): number {
    for (const r of this.roots) {
      let t: Tile | null = r;
      if (!tileHas(t, lat, lon)) continue;
      while (t) {
        if (t.mesh?.visible && t.hts) return t.z;
        if (!t.children) return -1;
        t = t.children.find((c) => tileHas(c, lat, lon)) ?? null;
      }
    }
    return -1;
  }

  private canSplit(t: Tile): boolean {
    if (t.z < this.src.maxZoom) return true;
    const ov = this.src.overlay;
    if (!ov || t.z >= ov.maxZoom) return false;
    return (t.deeper ??= ov.url(t.x * 2, t.y * 2, t.z + 1) !== null || ov.url(t.x * 2 + 1, t.y * 2 + 1, t.z + 1) !== null);
  }

  constructor(
    private src: TerrainSource,
    maxAniso = 4,
  ) {
    this.maxAniso = maxAniso;
    this.loader.setOptions({ imageOrientation: "none", premultiplyAlpha: "none" });
    this.roots = src.roots.map(([z, x, y]) => new Tile(z, x, y, null));
    this.group.name = "terrain";
  }

  /** True when the tiles near the camera are all built (for the loading screen). */
  ready(): boolean {
    return this.pending === 0 && this.frame > 2;
  }

  /** Pick tiles for this camera, build a few missing ones, and show the chosen set. */
  update(camera: PerspectiveCamera, screenH: number): void {
    this.frame++;
    const t0 = performance.now();
    const k = screenH / (2 * Math.tan((camera.fov * Math.PI) / 360));
    const cam = camera.position;
    const want: Tile[] = [];
    /** Times a sixtieth of a second since the last frame: what may be done in this one. */
    const frames = this.focus ? Math.min(12, Math.max(1, (t0 - this.updatedAt) / 16.7)) : 1;
    this.updatedAt = t0;
    let speed = 0;
    if (this.focus) {
      const dt = Math.min(0.25, (t0 - this.lastT) / 1000);
      camera.getWorldDirection(_v);
      if (t0 - this.lastT > 1000) this.viewDir.copy(_v);
      else this.viewDir.lerp(_v, 1 - Math.exp(-dt / 0.35)).normalize();
      this.lastT = t0;
      const v = this.viewSpeed.update(cam, t0 / 1000);
      speed = v.length();
      this.ahead.copy(cam);
      if (speed > 15) this.ahead.addScaledVector(v, lookAheadM(speed) / speed);
    }
    let drawn = 0;
    this.pending = 0;
    for (const t of this.all) if (t.mesh) t.mesh.visible = false;
    const visit = (t: Tile): boolean => {
      // Returns true when this tile (or its children) is drawn.
      t.usedAt = this.frame;
      const d = Math.max(1, cam.distanceTo(t.centre) - t.radius);
      // Texel size on screen: a 256-pixel picture across the tile (the overlay's photos can be
      // bigger, so a tile with its own photo is that much sharper and splits later).
      const ov = this.src.overlay;
      const px = ov && ov.tileSize && t.z <= ov.maxZoom && (t.photo ??= ov.url(t.x, t.y, t.z) !== null) ? Math.max(256, ov.tileSize) : 256;
      let sse = ((t.size / px) * k) / d;
      if (this.focus) {
        const L = _v.copy(t.centre).sub(cam).length(), off = offMiddle(_v.dot(this.viewDir), L, t.radius);
        // (Behind you: enough to turn round to, no more.)
        const w = detailWeight(SHARE_FOCUS, off, d, speed) * (off > 60 ? 0.6 : 1);
        const at = detailDistance(d, Math.max(1, this.ahead.distanceTo(t.centre) - t.radius), speed);
        t.need = at / w;
        sse = (((t.size / px) * k) / at) * w;
      }
      // Close to the camera, always fine pieces (zoom 14 and up, about 70 m between grid points):
      // coarser ones bridge over valleys and runways, and at an airport the drawn ground covered
      // part of the runway (the playne looked underground on its takeoff roll).
      const split = (sse > this.sseTarget * this.memScale || (t.z < this.nearZoom && d < 3000)) && this.canSplit(t);
      if (split) {
        if (!t.children) t.children = [0, 1, 2, 3].map((i) => new Tile(t.z + 1, t.x * 2 + (i & 1), t.y * 2 + (i >> 1), t));
        // Children not ready yet: keep drawing this tile meanwhile (no holes).
        let allReady = true;
        for (const c of t.children) {
          // Wanted: not to be forgotten while its brothers are still being built (they were
          // dropped after 10 s, so the four were never ready together on a phone, and the
          // coarse piece above stayed for good).
          c.usedAt = this.frame;
          if (!c.mesh) {
            allReady = false;
            this.pending++;
            want.push(c);
          }
        }
        if (allReady) {
          for (const c of t.children) visit(c);
          return true;
        }
      }
      if (!t.mesh) {
        this.pending++;
        want.push(t);
        return false;
      }
      t.mesh.visible = true;
      t.drawnAt = this.frame;
      if (this.src.overlay && !t.ovNone) {
        // Its photo was let go (see below): find it again.
        if (t.ovTexture?.userData.gone) this.clearOverlay(t);
        const w = t.ovWant, asked = w && (w.loadingOverlay || this.photoQueue.has(w));
        if (!asked && (!t.ovTexture || (w && t.ovFrom !== w && t0 > w.ovAgain))) this.overlayFor(t);
      }
      drawn++;
      return true;
    };
    for (const r of this.roots) visit(r);
    // Build the nearest missing tiles first (the ground under the playne before far hills).
    if (want.length) {
      // (By the distance to the piece's edge, not its middle: a big piece the camera is over
      // has its middle far away, and was built last.)
      // A piece only gives way to its four smaller ones once all four are built: they share
      // their parent's place in the queue.
      const gap = (t: Tile) => Math.max(0, Math.min(cam.distanceTo(t.centre) - t.radius, t.parent ? cam.distanceTo(t.parent.centre) - t.parent.radius : Infinity));
      want.sort((a, b) => gap(a) - gap(b) || a.z - b.z);
      // Pieces right under the camera don't wait their turn (up to 8 a frame): a coarse piece
      // there shows the ground metres off, and the playne looked sunk into it.
      let n = 0;
      for (const t of want) {
        if (n >= 8 * frames || (n >= this.buildPerFrame * frames && gap(t) > 0)) break;
        // (Even work in every frame: about 1 ms a piece on an iPad.)
        if (this.focus && n > 0 && performance.now() - t0 > (gap(t) > 0 ? 3 : 7) * frames) break;
        if (!t.mesh && (this.src.heightReady?.(t.z, t.x, t.y) ?? true)) {
          this.build(t);
          n++;
        }
      }
    }
    this.fetchPhotos();
    // Forget tiles not used for a while (about 10 s at 60 fps).
    if (this.frame % 60 === 0) {
      for (const t of this.all) {
        if (this.frame - t.usedAt > 600 && t.parent) this.drop(t);
      }
      // Let go of photos nothing on screen uses for 2 s (a coarse photo once its sharper
      // children's have arrived): photos are big, and phones have little memory.
      if (this.src.overlay) {
        const used = new Set<Tile>();
        for (const t of this.all) if (t.mesh?.visible && t.ovFrom) used.add(t.ovFrom);
        for (const t of this.all) {
          if (t.ovTexture && t.ovFrom === t && !used.has(t) && this.frame - t.drawnAt > 120) {
            t.ovTexture.userData.gone = true;
            t.ovTexture.dispose();
            this.counted(t.ovTexture, -1);
            this.clearOverlay(t);
          }
        }
      }
    }
    // Memory: ease the detail while the pictures are over budget, sharpen again with room.
    const budget = this.pictureBudgetMB * 1e6;
    if (this.pictureBytes > budget) this.memScale = Math.min(6, this.memScale * 1.02);
    else if (this.pictureBytes < budget * 0.8 && this.memScale > 1) this.memScale = Math.max(1, this.memScale / 1.005);
    this.stats.drawn = drawn;
    this.stats.built = this.all.size;
    this.stats.buildMs = performance.now() - t0;
  }

  private counted(tex: Texture, sign: 1 | -1): void {
    this.stats.textures += sign;
    // Picture plus its smaller copies (mipmaps): about 4/3 of the picture.
    const img = tex.userData.size as { w: number; h: number } | undefined;
    const packed = tex.userData.bytes as number | undefined;
    if (packed) this.pictureBytes += sign * packed;
    else if (img) this.pictureBytes += sign * img.w * img.h * 4 * (4 / 3);
  }

  /** Let go of everything but the coarsest tiles (a sleeping world keeps little memory). */
  trim(): void {
    for (const r of this.roots) if (r.children) for (const c of r.children) this.drop(c);
    for (const r of this.roots) r.children = null;
  }

  /** Start again from nothing (after a graphics reset: what was sent to the chip is gone). */
  rebuild(): void {
    for (const r of this.roots) this.drop(r);
  }

  private drop(t: Tile): void {
    if (t.children) for (const c of t.children) this.drop(c);
    t.children = null;
    if (t.mesh) {
      this.group.remove(t.mesh);
      t.mesh.geometry.dispose();
      (t.mesh.material as MeshLambertMaterial).dispose();
      t.mesh = null;
    }
    if (t.texture && t.texFrom === t) {
      t.texture.dispose();
      this.counted(t.texture, -1);
    }
    t.texture = null;
    if (t.ovTexture && t.ovFrom === t && !t.ovTexture.userData.gone) {
      t.ovTexture.dispose();
      this.counted(t.ovTexture, -1);
    }
    t.ovTexture = null;
    this.all.delete(t);
    if (t.parent?.children) t.parent.children = t.parent.children; // keep siblings
  }

  private build(t: Tile): void {
    const G = GRID;
    const n = tileLat(t.y, t.z);
    const s = tileLat(t.y + 1, t.z);
    const w = tileLon(t.x, t.z);
    const e = tileLon(t.x + 1, t.z);
    const count = G * G + edgeVertices().length;
    const pos = new Float32Array(count * 3);
    const nor = new Float32Array(count * 3);
    const uv = new Float32Array(count * 2);
    const uv1 = new Float32Array(count * 2);
    const hts = new Float32Array(G * G);
    const c = t.centre;
    // Heights first (also gives the normals).
    const ys = new Float64Array(G);
    for (let j = 0; j < G; j++) {
      // Even steps in Mercator y, so the picture isn't stretched.
      const ty = t.y + j / (G - 1);
      ys[j] = tileLat(ty, t.z);
    }
    for (let j = 0; j < G; j++) {
      for (let i = 0; i < G; i++) {
        const lon = w + ((e - w) * i) / (G - 1);
        hts[j * G + i] = this.src.height(ys[j], lon);
      }
    }
    const dx = (t.size / (G - 1)) * 2;
    const dy = (((n - s) * 111_320) / (G - 1)) * 2;
    const { e: E, n: N, u: U } = enuAxes((n + s) / 2, (w + e) / 2);
    for (let j = 0; j < G; j++) {
      for (let i = 0; i < G; i++) {
        const k = j * G + i;
        const lon = w + ((e - w) * i) / (G - 1);
        ecefFromLLH(ys[j], lon, hts[k], _v).sub(c);
        pos[k * 3] = _v.x;
        pos[k * 3 + 1] = _v.y;
        pos[k * 3 + 2] = _v.z;
        const hl = hts[j * G + Math.max(0, i - 1)];
        const hr = hts[j * G + Math.min(G - 1, i + 1)];
        const hu = hts[Math.max(0, j - 1) * G + i];
        const hd = hts[Math.min(G - 1, j + 1) * G + i];
        // Slope east and north (j grows southward).
        const gx = (hr - hl) / dx;
        const gy = (hu - hd) / dy;
        _v2.copy(U).addScaledVector(E, -gx).addScaledVector(N, -gy).normalize();
        nor[k * 3] = _v2.x;
        nor[k * 3 + 1] = _v2.y;
        nor[k * 3 + 2] = _v2.z;
        uv[k * 2] = uv1[k * 2] = i / (G - 1);
        uv[k * 2 + 1] = uv1[k * 2 + 1] = j / (G - 1);
      }
    }
    // Skirts: copies of the edge vertices, dropped by a few percent of the tile size.
    const drop = Math.max(5, t.size * 0.02);
    const edge = edgeVertices();
    for (let q = 0; q < edge.length; q++) {
      const k = edge[q];
      const o = G * G + q;
      _v.set(pos[k * 3], pos[k * 3 + 1], pos[k * 3 + 2]).addScaledVector(U, -drop);
      pos[o * 3] = _v.x;
      pos[o * 3 + 1] = _v.y;
      pos[o * 3 + 2] = _v.z;
      nor[o * 3] = nor[k * 3];
      nor[o * 3 + 1] = nor[k * 3 + 1];
      nor[o * 3 + 2] = nor[k * 3 + 2];
      uv[o * 2] = uv1[o * 2] = uv[k * 2];
      uv[o * 2 + 1] = uv1[o * 2 + 1] = uv[k * 2 + 1];
    }
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(pos, 3));
    g.setAttribute("normal", new BufferAttribute(nor, 3));
    g.setAttribute("uv", new BufferAttribute(uv, 2));
    if (this.src.overlay) g.setAttribute("uv1", new BufferAttribute(uv1, 2));
    g.setIndex(this.index);
    g.boundingSphere = null;
    g.computeBoundingSphere();
    // The graphics chip keeps the shape; the copy here isn't needed after it's sent.
    for (const attr of Object.values(g.attributes)) (attr as BufferAttribute).onUpload(freeArray);
    // The picture: this tile's own, or the nearest ancestor's (with UVs mapped into it).
    let from: Tile | null = t;
    while (from && !this.src.imageAvailable(from.x, from.y, from.z)) from = from.parent;
    const mesh = new Mesh(g, this.material(null));
    mesh.position.copy(c);
    mesh.updateMatrix();
    mesh.matrixAutoUpdate = false;
    mesh.receiveShadow = false;
    this.group.add(mesh);
    t.mesh = mesh;
    t.hts = hts;
    this.all.add(t);
    // Use a loaded ancestor picture until this tile's own arrives.
    let anc: Tile | null = t.parent;
    while (anc && !(anc.texture && anc.texFrom === anc)) anc = anc.parent;
    if (anc) this.useTexture(t, anc);
    if (from === t) this.loadImage(t);
    else if (from && from !== anc) {
      // A nearer ancestor has a picture that isn't loaded (it was dropped): load it for this one.
      this.loadImage(t, from);
    }
    if (this.src.overlay) this.overlayFor(t);
  }

  /** The overlay picture for a new tile: a loaded ancestor's meanwhile, its own (or its nearest
   *  ancestor's with one) loading. */
  private overlayFor(t: Tile): void {
    const ov = this.src.overlay!;
    let from: Tile | null = t;
    while (from && from.z > ov.maxZoom) from = from.parent;
    while (from && ov.url(from.x, from.y, from.z) === null) from = from.parent;
    if (!from) {
      t.ovNone = true;
      return;
    }
    let anc: Tile | null = t;
    while (anc && !(anc.ovTexture && anc.ovFrom === anc && !anc.ovTexture.userData.gone)) anc = anc.parent;
    if (anc) this.useOverlay(t, anc);
    if (anc === from) t.ovWant = null;
    else if (!this.focus) this.loadOverlay(t, from);
    else {
      t.ovWant = from;
      if (!from.loadingOverlay && performance.now() > from.ovAgain) this.photoQueue.add(from);
    }
  }

  /** `focus`: the photos asked for, the soonest needed first; not those of ground already left behind. */
  private fetchPhotos(): void {
    while (this.photosComing < 12 && this.photoQueue.size) {
      let best: Tile | null = null;
      for (const t of this.photoQueue) {
        if (this.frame - t.usedAt > 30 || (t.ovTexture && t.ovFrom === t && !t.ovTexture.userData.gone)) this.photoQueue.delete(t);
        else if (!best || t.need < best.need) best = t;
      }
      if (!best) return;
      this.photoQueue.delete(best);
      if (best.mesh) this.loadOverlay(best, best);
      else best.ovAgain = performance.now() + 500;
    }
  }

  private clearOverlay(t: Tile): void {
    t.ovTexture = null;
    t.ovFrom = null;
    const u = t.mesh ? ((t.mesh.material as MeshLambertMaterial).userData.ov as { ovMap: { value: Texture | null }; ovOn: { value: number } } | undefined) : undefined;
    if (u) {
      u.ovMap.value = null;
      u.ovOn.value = 0;
    }
  }

  private useOverlay(t: Tile, from: Tile): void {
    if (!t.mesh || !from.ovTexture) return;
    const u = (t.mesh.material as MeshLambertMaterial).userData.ov as { ovMap: { value: Texture | null }; ovOn: { value: number }; ovXform: { value: Vector3 } };
    const f = 2 ** (t.z - from.z);
    u.ovMap.value = from.ovTexture;
    u.ovOn.value = 1;
    u.ovXform.value.set(t.x - from.x * f, t.y - from.y * f, f);
    t.ovTexture = from.ovTexture;
    t.ovFrom = from;
  }

  private loadOverlay(t: Tile, from: Tile): void {
    if (from.loadingOverlay) return;
    const url = this.src.overlay!.url(from.x, from.y, from.z);
    if (!url) return;
    from.loadingOverlay = true;
    this.photosComing++;
    // (Asked for again after a while if it can't be had, not in every frame.)
    const over = (failed: boolean) => {
      from.loadingOverlay = false;
      this.photosComing--;
      if (failed) from.ovAgain = performance.now() + 5000;
    };
    const have = (tex: Texture) => {
        over(false);
        if (!t.mesh) {
          tex.dispose();
          return;
        }
        tex.anisotropy = this.maxAniso;
        from.ovTexture = tex;
        from.ovFrom = from;
        this.counted(tex, 1);
        this.useOverlay(t, from);
        // Tiles below still showing a coarser overlay get this sharper one.
        const fix = (p: Tile) => {
          if (!p.children) return;
          for (const ch of p.children) {
            if (ch.mesh && ch.ovFrom !== ch && (!ch.ovFrom || ch.ovFrom.z < from.z)) this.useOverlay(ch, from);
            fix(ch);
          }
        };
        fix(from);
    };
    const usual = () => this.loader.load(url, (bmp) => (t.mesh ? have(uploadOnce(bmp)) : (over(false), bmp.close?.())), undefined, () => over(true));
    if (!this.packer?.working) return void usual();
    this.packer.photo(url).then((p) => {
      if (!p) return usual();
      p.texture.userData.bytes = p.bytes;
      have(p.texture);
    }, usual);
  }

  private useTexture(t: Tile, from: Tile): void {
    if (!t.mesh || !from.texture) return;
    const m = t.mesh.material as MeshLambertMaterial;
    m.map = from.texture;
    m.color.setHex(0xffffff);
    m.needsUpdate = true;
    t.texture = from.texture;
    t.texFrom = from;
    // Map this tile's UVs into the ancestor's picture.
    const dz = t.z - from.z;
    const f = 2 ** dz;
    const ox = t.x - from.x * f;
    const oy = t.y - from.y * f;
    const uv = t.mesh.geometry.getAttribute("uv") as BufferAttribute;
    const G = GRID;
    for (let k = 0; k < uv.count; k++) {
      const i = k < G * G ? k % G : edgeVertices()[k - G * G] % G;
      const j = k < G * G ? Math.floor(k / G) : Math.floor(edgeVertices()[k - G * G] / G);
      uv.setXY(k, (ox + i / (G - 1)) / f, (oy + j / (G - 1)) / f);
    }
    uv.needsUpdate = true;
  }

  private loadImage(t: Tile, from: Tile = t): void {
    if (from.loadingImage) return;
    from.loadingImage = true;
    this.loader.load(
      this.src.imageUrl(from.x, from.y, from.z),
      (bmp) => {
        from.loadingImage = false;
        if (!t.mesh && from === t) {
          bmp.close?.();
          return;
        }
        const tex = uploadOnce(bmp);
        tex.anisotropy = this.maxAniso;
        from.texture = tex;
        from.texFrom = from;
        this.counted(tex, 1);
        if (from === t) this.useTexture(t, t);
        else {
          // Not part of the tree as a mesh owner; give it to t only.
          this.useTexture(t, from);
        }
        // Children still drawing an older ancestor's picture get this sharper one.
        const fix = (p: Tile) => {
          if (!p.children) return;
          for (const ch of p.children) {
            if (ch.mesh && ch.texFrom !== ch && (!ch.texFrom || ch.texFrom.z < from.z)) this.useTexture(ch, from);
            fix(ch);
          }
        };
        fix(from);
      },
      undefined,
      () => {
        from.loadingImage = false;
      },
    );
  }
}

/**
 * A map picture as a texture that is sent to the graphics chip once; the decoded picture in
 * ordinary memory is freed right after (a phone would otherwise hold every picture twice).
 */
function uploadOnce(bmp: ImageBitmap): CanvasTexture {
  const tex = new CanvasTexture(bmp as unknown as HTMLCanvasElement);
  tex.userData.size = { w: bmp.width, h: bmp.height };
  tex.flipY = false;
  tex.colorSpace = SRGBColorSpace;
  tex.minFilter = LinearMipmapLinearFilter;
  tex.magFilter = LinearFilter;
  tex.generateMipmaps = true;
  tex.onUpdate = () => {
    bmp.close?.();
    tex.onUpdate = null;
  };
  return tex;
}

function freeArray(this: { array: ArrayLike<number> | null }): void {
  this.array = null;
}
