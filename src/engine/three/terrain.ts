// Quadtree terrain for the three.js engine (Test2). Web Mercator z/x/y tiles, the same scheme
// as our map pictures. Each tile is a small grid of vertices placed in ECEF relative to the
// tile's centre (never raw ECEF numbers in a vertex buffer), with skirts against cracks.
// Heights come from the same function the physics uses, so the drawn ground is the flight
// ground, runway pads included.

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

export interface TerrainStats {
  drawn: number;
  built: number;
  textures: number;
  buildMs: number;
}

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
  /** Graphics memory the map pictures use now (bytes). */
  pictureBytes = 0;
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
  material(tex: Texture | null): MeshLambertMaterial {
    const m = new MeshLambertMaterial({ map: tex, color: tex ? 0xffffff : 0x6f8f55 });
    if (!this.src.overlay) return m;
    // The overlay: sampled with the tile's own UVs (uv1) mapped into its picture's tile, and
    // laid over the map picture by its own transparency.
    const u = { ovMap: { value: null as Texture | null }, ovOn: { value: 0 }, ovXform: { value: new Vector3(0, 0, 1) } };
    m.userData.ov = u;
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, u);
      sh.vertexShader = sh.vertexShader
        .replace("#include <common>", "#include <common>\nattribute vec2 uv1;\nuniform vec3 ovXform;\nvarying vec2 vOvUv;")
        .replace("#include <uv_vertex>", "#include <uv_vertex>\nvOvUv = (ovXform.xy + uv1) / ovXform.z;");
      sh.fragmentShader = sh.fragmentShader
        .replace("#include <common>", "#include <common>\nuniform sampler2D ovMap;\nuniform float ovOn;\nvarying vec2 vOvUv;")
        .replace("#include <map_fragment>", "#include <map_fragment>\nif (ovOn > 0.5) { vec4 ov = texture2D(ovMap, vOvUv); diffuseColor.rgb = mix(diffuseColor.rgb, ov.rgb, ov.a); }");
    };
    m.customProgramCacheKey = () => "terrain-overlay";
    return m;
  }

  /** Can this tile split further (the overlay can be sharper than the base map)? */
  private canSplit(t: Tile): boolean {
    if (t.z < this.src.maxZoom) return true;
    const ov = this.src.overlay;
    if (!ov || t.z >= ov.maxZoom) return false;
    return ov.url(t.x * 2, t.y * 2, t.z + 1) !== null || ov.url(t.x * 2 + 1, t.y * 2 + 1, t.z + 1) !== null;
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
      const px = ov && ov.tileSize && t.z <= ov.maxZoom && ov.url(t.x, t.y, t.z) !== null ? Math.max(256, ov.tileSize) : 256;
      const sse = ((t.size / px) * k) / d;
      const split = sse > this.sseTarget * this.memScale && this.canSplit(t);
      if (split) {
        if (!t.children) t.children = [0, 1, 2, 3].map((i) => new Tile(t.z + 1, t.x * 2 + (i & 1), t.y * 2 + (i >> 1), t));
        // Children not ready yet: keep drawing this tile meanwhile (no holes).
        let allReady = true;
        for (const c of t.children) {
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
        if (!t.ovTexture) this.overlayFor(t);
      }
      drawn++;
      return true;
    };
    for (const r of this.roots) visit(r);
    // Build the nearest missing tiles first (the ground under the playne before far hills).
    if (want.length) {
      want.sort((a, b) => cam.distanceToSquared(a.centre) - cam.distanceToSquared(b.centre));
      for (let i = 0; i < Math.min(this.buildPerFrame, want.length); i++) if (!want[i].mesh) this.build(want[i]);
    }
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
    if (img) this.pictureBytes += sign * img.w * img.h * 4 * (4 / 3);
  }

  /** Let go of everything but the coarsest tiles (a sleeping world keeps little memory). */
  trim(): void {
    for (const r of this.roots) if (r.children) for (const c of r.children) this.drop(c);
    for (const r of this.roots) r.children = null;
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
    if (anc !== from) this.loadOverlay(t, from);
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
    this.loader.load(
      url,
      (bmp) => {
        from.loadingOverlay = false;
        if (!t.mesh) {
          bmp.close?.();
          return;
        }
        const tex = uploadOnce(bmp);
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
      },
      undefined,
      () => {
        from.loadingOverlay = false;
      },
    );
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
