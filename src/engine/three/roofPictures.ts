// The photo map's buildings with one drawing order for each block instead of eight. A block of houses comes in parts,
// one for each roof photo and wall picture: over Mobile the 110 blocks in view were 860 drawing orders, more than all
// the rest together. Here all the pictures live in one store on the graphics chip (an array of equal
// layers, packed), each part's corners say which layer is theirs, and a block's parts become one.

import { BufferAttribute, BufferGeometry, LoaderUtils, Matrix4, Mesh, MeshBasicMaterial, Texture, Vector3, type InterleavedBufferAttribute, type Material, type Object3D, type WebGLRenderer } from "three";
import type { PicturePacker, PictureParser, Packed } from "./packPictures.ts";

const SIZE = 512, LEVELS = 10;
/** The packed form as the graphics chip's language calls it. */
const FORMAT = { etc2: 0x9275, s3tc: 0x8c4c };
/** Layers kept for the wall pictures, which repeat (a roof's photo must not). */
const WALLS = 8;
/** "No picture": only the corner's own colour. */
const PLAIN = 65535;
/** Pictures sent to the graphics chip in a sixtieth of a second at most (0.17 MB each). */
const PER_FRAME = 3;

interface Picture {
  layer: number;
  users: number;
  usedAt: number;
  ready: Promise<boolean>;
}

export class RoofPictures {
  private files = new Map<string, Picture>();
  private free: number[] = [];
  private freeWalls: number[] = [];
  private store = new Texture() as Texture & { isExternalTexture?: boolean; sourceTexture?: WebGLTexture | null };
  private queue: { levels: Packed; layer: number; done: (ok: boolean) => void }[] = [];
  private uniform = { value: this.store };
  private clock = 0;
  private lastT = 0;
  private turns: (() => void)[] = [];

  constructor(
    private packer: PicturePacker,
    private renderer: WebGLRenderer,
    private layers: number,
  ) {
    this.store.isExternalTexture = true;
    this.fill();
  }

  private fill(): void {
    this.free = Array.from({ length: this.layers - WALLS }, (_, i) => i + WALLS).reverse();
    this.freeWalls = Array.from({ length: WALLS }, (_, i) => i).reverse();
  }

  /** The loader's part: pictures aren't opened, only noted. (By this name it comes before the loader's own part for WebP.) */
  readonly noting = (parser: PictureParser) => ({
    name: "EXT_texture_webp",
    loadTexture: async (index: number): Promise<Texture> => {
      const def = parser.json.textures[index], uri = parser.json.images[def.extensions?.EXT_texture_webp?.source ?? def.source ?? 0].uri ?? "";
      const t = new Texture();
      t.userData.roof = LoaderUtils.resolveURL(uri, parser.options?.path ?? "");
      parser.associations.set(t, { textures: index });
      return t;
    },
  });

  private take(url: string): Picture | null {
    let f = this.files.get(url);
    if (!f) {
      const free = /\/tex\/[^/]*$/.test(url) ? this.freeWalls : this.free;
      if (!free.length) {
        // The one not used for longest makes room.
        let old: string | null = null;
        for (const [k, p] of this.files) if (!p.users && p.layer >= WALLS === (free === this.free) && (!old || p.usedAt < this.files.get(old)!.usedAt)) old = k;
        if (!old) return null;
        free.push(this.files.get(old)!.layer);
        this.files.delete(old);
      }
      const layer = free.pop()!;
      f = { layer, users: 0, usedAt: 0, ready: Promise.resolve(false) };
      f.ready = this.packer
        .file(url, SIZE)
        .then((levels) => (levels ? new Promise<boolean>((done) => this.queue.push({ levels, layer, done })) : false))
        .catch(() => false)
        .then((ok) => {
          // (Tried again for the next block that wants it.)
          if (!ok && this.files.get(url) === f) {
            this.files.delete(url);
            free.push(layer);
          }
          return ok;
        });
      this.files.set(url, f);
    }
    f.users++;
    f.usedAt = ++this.clock;
    return f;
  }

  /** Called by the map library for each new block, before it is shown and counted: its parts become one. (A new one for each list of blocks.) */
  plugin = () => ({
    name: "ROOF_PICTURES",
    processTileModel: async (scene: Object3D): Promise<void> => {
      const parts: Mesh<BufferGeometry, Material>[] = [];
      scene.traverse((o) => void ((o as Mesh).isMesh && parts.push(o as Mesh<BufferGeometry, Material>)));
      if (!parts.length) return;
      const pictures = parts.map((m) => {
        const url = (m.material as MeshBasicMaterial).map?.userData.roof as string | undefined;
        return url ? this.take(url) : null;
      });
      const here = await Promise.all(pictures.map((p) => p?.ready ?? false));
      // (One block at a time: a big one is a few milliseconds of copying.)
      await new Promise<void>((go) => this.turns.push(go));
      const geo = joinParts(scene, parts, pictures.map((p, i) => (p && here[i] ? p.layer : PLAIN)));
      geo.addEventListener("dispose", () => {
        for (const p of pictures) if (p) p.users--;
      });
      const mesh = new Mesh(geo, this.material());
      for (const m of parts) {
        m.removeFromParent();
        m.geometry.dispose();
        m.material.dispose();
      }
      scene.add(mesh);
    },
  });

  private material(): MeshBasicMaterial {
    const m = new MeshBasicMaterial();
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uRoofs = this.uniform;
      sh.vertexShader = sh.vertexShader
        .replace("#include <common>", "#include <common>\nattribute vec4 tint;\nattribute float layer;\nattribute vec2 roofUv;\nvarying vec3 vTint;\nvarying vec2 vRoofUv;\nflat varying float vLayer;")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nvTint = tint.rgb;\nvLayer = layer;\nvRoofUv = roofUv;");
      sh.fragmentShader = sh.fragmentShader
        .replace("#include <common>", "#include <common>\nuniform sampler2DArray uRoofs;\nvarying vec3 vTint;\nvarying vec2 vRoofUv;\nflat varying float vLayer;")
        .replace(
          "#include <map_fragment>",
          `vec2 roofDx = dFdx(vRoofUv), roofDy = dFdy(vRoofUv);
          diffuseColor.rgb *= vTint;
          if (vLayer < 65534.0) {
            // (A roof's photo stops at its edge; the walls' bricks and windows repeat.)
            vec2 at = vLayer > ${WALLS - 1}.5 ? clamp(vRoofUv, 0.5 / ${SIZE}.0, 1.0 - 0.5 / ${SIZE}.0) : vRoofUv;
            diffuseColor.rgb *= textureGrad(uRoofs, vec3(at, vLayer), roofDx, roofDy).rgb;
          }`,
        );
    };
    m.customProgramCacheKey = () => "roof-pictures";
    return m;
  }

  /** Every frame: send a few waiting pictures to the graphics chip. */
  update(): void {
    // (By the time, not the frame: a slow device doesn't wait longer for its buildings.)
    const now = performance.now(), frames = Math.min(12, Math.max(1, Math.round((now - this.lastT) / 16.7)));
    this.lastT = now;
    for (const go of this.turns.splice(0, frames)) go();
    if (!this.queue.length) return;
    const gl = this.renderer.getContext() as WebGL2RenderingContext, state = this.renderer.state;
    if (gl.isContextLost()) return;
    if (!this.store.sourceTexture) {
      const t = (this.store.sourceTexture = gl.createTexture());
      state.bindTexture(gl.TEXTURE_2D_ARRAY, t as never);
      gl.texStorage3D(gl.TEXTURE_2D_ARRAY, LEVELS, FORMAT[this.packer.kind], SIZE, SIZE, this.layers);
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      const ext = gl.getExtension("EXT_texture_filter_anisotropic");
      if (ext) gl.texParameterf(gl.TEXTURE_2D_ARRAY, ext.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(2, this.renderer.capabilities.getMaxAnisotropy()));
    }
    state.bindTexture(gl.TEXTURE_2D_ARRAY, this.store.sourceTexture as never);
    for (const q of this.queue.splice(0, PER_FRAME * frames)) {
      q.levels.forEach((l, i) => i < LEVELS && gl.compressedTexSubImage3D(gl.TEXTURE_2D_ARRAY, i, 0, 0, q.layer, l.width, l.height, 1, FORMAT[this.packer.kind], l.data));
      q.done(true);
    }
    state.unbindTexture();
  }

  /** What was on the graphics chip is gone (a graphics reset): start again. */
  reset(): void {
    this.store.sourceTexture = null;
    for (const q of this.queue.splice(0)) q.done(false);
    for (const go of this.turns.splice(0)) go();
    this.files.clear();
    this.fill();
  }

  /** For the performance numbers: pictures on the chip, and those in use. */
  text(): string {
    let used = 0;
    for (const p of this.files.values()) if (p.users > 0) used++;
    return `${used}/${this.files.size} roof and wall pictures`;
  }

  dispose(): void {
    if (this.store.sourceTexture) (this.renderer.getContext() as WebGL2RenderingContext).deleteTexture(this.store.sourceTexture);
    this.reset();
  }
}

const SAME = new Matrix4();
type Attr = BufferAttribute | InterleavedBufferAttribute;
/** Several parts as one shape; each corner keeps its colour and gets its part's layer. */
export function joinParts(root: Object3D, parts: Mesh<BufferGeometry, Material>[], layers: number[]): BufferGeometry {
  let corners = 0, count = 0;
  for (const m of parts) {
    corners += m.geometry.getAttribute("position").count;
    count += m.geometry.index?.count ?? m.geometry.getAttribute("position").count;
  }
  const pos = new Float32Array(corners * 3), tint = new Uint8Array(corners * 4).fill(255), layer = new Uint16Array(corners), uv = new Float32Array(corners * 2);
  const index = corners > 65535 ? new Uint32Array(count) : new Uint16Array(count);
  const to = new Matrix4(), v = new Vector3();
  let c = 0, i = 0;
  parts.forEach((m, k) => {
    to.identity();
    for (let o: Object3D | null = m; o && o !== root; o = o.parent) {
      o.updateMatrix();
      to.premultiply(o.matrix);
    }
    const g = m.geometry, p = g.getAttribute("position") as Attr, col = g.getAttribute("color") as Attr | undefined, t = g.getAttribute("uv") as Attr | undefined, idx = g.index;
    layer.fill(layers[k], c, c + p.count);
    // (As the files have them: copied whole, not number by number.)
    const plain = (a: Attr | undefined, size: number): a is BufferAttribute => !!a && (a as BufferAttribute).isBufferAttribute && a.itemSize === size;
    if (plain(p, 3) && to.equals(SAME)) pos.set(p.array as Float32Array, c * 3);
    else for (let n = 0; n < p.count; n++) v.fromBufferAttribute(p, n).applyMatrix4(to).toArray(pos, (c + n) * 3);
    if (plain(col, 3) && col.array instanceof Uint8Array) {
      const a = col.array;
      for (let n = 0, o = c * 4; n < a.length; n += 3, o += 4) (tint[o] = a[n]), (tint[o + 1] = a[n + 1]), (tint[o + 2] = a[n + 2]);
    } else if (col) {
      for (let n = 0, o = c * 4; n < p.count; n++, o += 4) (tint[o] = Math.round(col.getX(n) * 255)), (tint[o + 1] = Math.round(col.getY(n) * 255)), (tint[o + 2] = Math.round(col.getZ(n) * 255));
    }
    if (plain(t, 2) && t.array instanceof Float32Array) uv.set(t.array, c * 2);
    else if (t) for (let n = 0; n < p.count; n++) (uv[(c + n) * 2] = t.getX(n)), (uv[(c + n) * 2 + 1] = t.getY(n));
    if (idx) for (let n = 0, a = idx.array; n < a.length; n++) index[i++] = c + a[n];
    else for (let n = 0; n < p.count; n++) index[i++] = c + n;
    c += p.count;
  });
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(pos, 3));
  g.setAttribute("tint", new BufferAttribute(tint, 4, true));
  g.setAttribute("layer", new BufferAttribute(layer, 1));
  g.setAttribute("roofUv", new BufferAttribute(uv, 2));
  g.setIndex(new BufferAttribute(index, 1));
  return g;
}
