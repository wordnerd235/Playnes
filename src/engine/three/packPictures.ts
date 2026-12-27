// Google's map pictures arrive as photos that take 4 bytes a pixel once unpacked: 92% of the
// map's memory (23 Dec 2026), and over a big city memory, not the detail setting, decided how sharp
// the map was. Here each picture is packed for the graphics chip in the background (etcWorker.ts) before
// the piece is shown: an eighth of the memory, less to send to the chip and less for it to read.

import { ClampToEdgeWrapping, CompressedTexture, LinearFilter, LinearMipmapLinearFilter, MirroredRepeatWrapping, NearestFilter, RepeatWrapping, RGB_ETC2_Format, RGB_S3TC_DXT1_Format, RGBA_ETC2_EAC_Format, RGBA_S3TC_DXT5_Format, SRGBColorSpace, UnsignedByteType, type Wrapping, type Mapping, type Material, type Mesh, type MeshBasicMaterial, type Object3D, type Texture, type WebGLRenderer } from "three";
import type { PackKind } from "./etc.ts";

type Level = { data: Uint8Array; width: number; height: number };
/** A packed picture: itself and its smaller copies. */
export type Packed = Level[] & { seeThrough?: boolean; kind?: PackKind };
/** The parts of three's glTF loader used here (its own types leave them out). */
export interface PictureParser {
  json: { textures: { source?: number; sampler?: number; name?: string; extensions?: { EXT_texture_webp?: { source: number } } }[]; images: { uri?: string; bufferView?: number; mimeType?: string; name?: string }[]; samplers?: { magFilter?: number; wrapS?: number; wrapT?: number }[] };
  textureLoader: unknown;
  options?: { path?: string };
  associations: Map<unknown, unknown>;
  getDependency(type: "bufferView", index: number): Promise<ArrayBuffer>;
  loadTextureImage(texture: number, source: number, loader: unknown): Promise<Texture | null>;
}
interface Job {
  id: number;
  image: ImageBitmap | Blob;
  solid: boolean;
  size?: number;
  kind: PackKind;
}
const NOTHING = new Uint8Array(0);
const WRAP: Record<number, Wrapping> = { 33071: ClampToEdgeWrapping, 33648: MirroredRepeatWrapping, 10497: RepeatWrapping };
function compressed(levels: Packed): CompressedTexture {
  const p = new CompressedTexture(levels as unknown as ConstructorParameters<typeof CompressedTexture>[0], levels[0].width, levels[0].height, levels.kind === "s3tc" ? (levels.seeThrough ? RGBA_S3TC_DXT5_Format : RGB_S3TC_DXT1_Format) : levels.seeThrough ? RGBA_ETC2_EAC_Format : RGB_ETC2_Format, UnsignedByteType);
  p.needsUpdate = true;
  return p;
}
/** Pictures waiting and not one answer in this time: background work doesn't run here; they stay as they come. */
const PATIENCE_MS = 12000;

export class PicturePacker {
  readonly name = "PACK_PICTURES";
  private workers: Worker[] = [];
  private waiting = new Map<number, (l: Packed | null) => void>();
  private next = 0;
  /** Not handed out yet: the ground's photos, and the roofs and walls. They take turns (all the ground first left
   *  a city without buildings for ten seconds). At most two at a time to each worker. */
  private line: Job[] = [];
  private roofs: Job[] = [];
  private roofNext = false;
  private busy = new Map<number, number>();
  private broken = false;
  private lastAnswer = 0;
  private watch: ReturnType<typeof setTimeout> | undefined;
  packed = 0;
  /** Usual milliseconds from asking to having (performance numbers). */
  ms = 0;

  static works(renderer: WebGLRenderer): boolean {
    return typeof Worker !== "undefined" && typeof OffscreenCanvas !== "undefined" && typeof ImageBitmap !== "undefined" && PicturePacker.kindFor(renderer) !== null;
  }

  /** The packed form this graphics chip reads (null: none of ours). */
  static kindFor(renderer: WebGLRenderer): PackKind | null {
    const has = (n: string) => renderer.extensions.has(n);
    return has("WEBGL_compressed_texture_etc") ? "etc2" : has("WEBGL_compressed_texture_s3tc") && has("WEBGL_compressed_texture_s3tc_srgb") ? "s3tc" : null;
  }

  readonly kind: PackKind;

  constructor(count: number, renderer: WebGLRenderer) {
    this.kind = PicturePacker.kindFor(renderer) ?? "etc2";
    for (let i = 0; i < count; i++) {
      const w = new Worker(new URL("./etcWorker.ts", import.meta.url), { type: "module" });
      w.onmessage = (e: MessageEvent<{ id: number; levels?: Packed; seeThrough?: boolean }>) => {
        if (e.data.levels) {
          e.data.levels.seeThrough = e.data.seeThrough;
          e.data.levels.kind = this.kind;
        }
        this.answer(e.data.id, e.data.levels ?? null);
      };
      w.onerror = () => this.giveUp();
      this.workers.push(w);
    }
  }

  get working(): boolean {
    return !this.broken;
  }

  /** Checks while pictures are waiting that they do come back (a long queue is fine). */
  private keepWatch(): void {
    if (this.watch !== undefined) return;
    this.watch = setTimeout(() => {
      this.watch = undefined;
      if (!this.waiting.size) return;
      // (A page in the background gets no answers either, and that is no fault.)
      if (performance.now() - this.lastAnswer > PATIENCE_MS && !document.hidden) this.giveUp();
      else this.keepWatch();
    }, PATIENCE_MS / 4);
  }

  private answer(id: number, levels: Packed | null): void {
    this.lastAnswer = performance.now();
    this.waiting.get(id)?.(levels);
    this.waiting.delete(id);
    if (this.busy.delete(id) && !this.broken) this.handOut();
  }
  private giveUp(): void {
    this.broken = true;
    this.line.length = this.roofs.length = 0;
    for (const id of [...this.waiting.keys()]) this.answer(id, null);
  }

  private pack(image: ImageBitmap | Blob, solid = false, size?: number, first = true): Promise<Packed | null> {
    const id = this.next++;
    return new Promise((ok) => {
      if (!this.waiting.size) this.lastAnswer = performance.now();
      this.waiting.set(id, ok);
      this.keepWatch();
      const job = { id, image, solid, size, kind: this.kind };
      (first ? this.line : this.roofs).push(job);
      this.handOut();
    });
  }

  private handOut(): void {
    while (this.line.length || this.roofs.length) {
      const load = this.workers.map(() => 0);
      for (const w of this.busy.values()) load[w]++;
      const w = load.indexOf(Math.min(...load));
      if (load[w] >= 2) return;
      this.roofNext = !this.roofNext;
      const job = ((this.roofNext && this.roofs.length) || !this.line.length ? this.roofs : this.line).shift()!;
      this.busy.set(job.id, w);
      // (A copy goes over, so the picture is still there if this fails.)
      this.workers[w].postMessage(job);
    }
  }

  /**
   * A piece's picture straight from the file to the background worker (`steady`): opening the photo there
   * too, since Safari opens it on the game's own thread. Null: let the loader do it as usual.
   */
  load(parser: PictureParser, index: number): Promise<Texture | null> | null {
    const json = parser.json, def = json.textures[index], source = json.images[def.source ?? -1];
    if (!source || source.uri || source.bufferView === undefined) return null;
    const usual = () => parser.loadTextureImage(index, def.source!, parser.textureLoader), t = performance.now();
    return parser.getDependency("bufferView", source.bufferView).then(async (bytes) => {
      const levels = this.broken ? null : await this.pack(new Blob([bytes], { type: source.mimeType })).catch(() => null);
      if (!levels) return usual();
      const s = json.samplers?.[def.sampler ?? -1] ?? {}, p = compressed(levels);
      p.name = def.name || source.name || "";
      p.wrapS = WRAP[s.wrapS ?? 10497];
      p.wrapT = WRAP[s.wrapT ?? 10497];
      p.magFilter = s.magFilter === 9728 ? NearestFilter : LinearFilter;
      p.minFilter = LinearMipmapLinearFilter;
      parser.associations.set(p, { textures: index });
      this.count(t);
      return p;
    });
  }

  /** A picture file by itself, `size` pixels square (roofPictures.ts); null where it can't be packed. */
  async file(url: string, size: number): Promise<Packed | null> {
    if (this.broken) return null;
    const t = performance.now(), r = await fetch(url);
    if (!r.ok) throw new Error(`${r.status}`);
    const levels = await this.pack(await r.blob(), false, size, false);
    if (levels) this.count(t);
    return levels;
  }

  private count(t: number): void {
    this.packed++;
    this.ms += (performance.now() - t - this.ms) * 0.1;
  }

  /** The photo map's pictures: packed, or null for one with see-through edges (or where packing doesn't work). */
  async photo(url: string): Promise<{ texture: CompressedTexture; bytes: number } | null> {
    if (this.broken) return null;
    const t = performance.now(), r = await fetch(url);
    if (!r.ok) throw new Error(`${r.status}`);
    const levels = await this.pack(await r.blob(), true).catch(() => null);
    if (!levels) return null;
    const p = compressed(levels);
    p.magFilter = LinearFilter;
    p.minFilter = LinearMipmapLinearFilter;
    p.colorSpace = SRGBColorSpace;
    // The graphics chip keeps it; the copy here isn't needed after it's sent.
    const bytes = levels.reduce((n, l) => n + l.data.byteLength, 0);
    p.onUpdate = () => {
      for (const l of levels) l.data = NOTHING;
    };
    this.count(t);
    return { texture: p, bytes };
  }

  /** Called by the map library for each new piece, before it is shown and counted. */
  async processTileModel(scene: Object3D): Promise<void> {
    const jobs: Promise<void>[] = [];
    scene.traverse((o) => {
      const m = (o as Mesh).material as Material | undefined;
      const map = (m as MeshBasicMaterial | undefined)?.map;
      if (!m || !map || this.broken || !(map.image instanceof ImageBitmap)) return;
      jobs.push(this.swap(m as MeshBasicMaterial, map));
    });
    await Promise.all(jobs);
  }

  private async swap(m: MeshBasicMaterial, map: Texture): Promise<void> {
    const image = map.image as ImageBitmap, t = performance.now();
    let levels: Packed | null = null;
    try {
      levels = await this.pack(image);
    } catch {
      this.giveUp();
    }
    if (!levels) return;
    const p = compressed(levels);
    p.mapping = map.mapping as Mapping;
    p.wrapS = map.wrapS;
    p.wrapT = map.wrapT;
    p.magFilter = map.magFilter;
    p.minFilter = map.minFilter;
    p.anisotropy = map.anisotropy;
    p.colorSpace = map.colorSpace;
    p.offset.copy(map.offset);
    p.repeat.copy(map.repeat);
    p.rotation = map.rotation;
    p.channel = map.channel;
    m.map = p;
    map.dispose();
    image.close();
    this.count(t);
  }

  dispose(): void {
    this.giveUp();
    clearTimeout(this.watch);
    for (const w of this.workers) w.terminate();
  }
}
