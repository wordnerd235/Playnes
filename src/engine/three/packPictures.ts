// Google's map pictures arrive as photos that take 4 bytes a pixel once unpacked: 92% of the
// map's memory (23 Dec 2026), and over a big city memory, not the detail setting, decided how sharp
// the map was. Here each picture is packed for the graphics chip in the background (etcWorker.ts) before
// the piece is shown: an eighth of the memory, less to send to the chip and less for it to read.

import { CompressedTexture, RGB_ETC2_Format, UnsignedByteType, type Mapping, type Material, type Mesh, type MeshBasicMaterial, type Object3D, type Texture, type WebGLRenderer } from "three";

type Level = { data: Uint8Array; width: number; height: number };
/** Pictures waiting and not one answer in this time: background work doesn't run here; they stay as they come. */
const PATIENCE_MS = 12000;

export class PicturePacker {
  readonly name = "PACK_PICTURES";
  private workers: Worker[] = [];
  private waiting = new Map<number, (l: Level[] | null) => void>();
  private next = 0;
  private broken = false;
  private lastAnswer = 0;
  private watch: ReturnType<typeof setTimeout> | undefined;
  packed = 0;
  /** Usual milliseconds from asking to having (performance numbers). */
  ms = 0;

  static works(renderer: WebGLRenderer): boolean {
    return typeof Worker !== "undefined" && typeof OffscreenCanvas !== "undefined" && typeof ImageBitmap !== "undefined" && renderer.extensions.has("WEBGL_compressed_texture_etc");
  }

  constructor(count: number) {
    for (let i = 0; i < count; i++) {
      const w = new Worker(new URL("./etcWorker.ts", import.meta.url), { type: "module" });
      w.onmessage = (e: MessageEvent<{ id: number; levels?: Level[] }>) => this.answer(e.data.id, e.data.levels ?? null);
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

  private answer(id: number, levels: Level[] | null): void {
    this.lastAnswer = performance.now();
    this.waiting.get(id)?.(levels);
    this.waiting.delete(id);
  }
  private giveUp(): void {
    this.broken = true;
    for (const id of [...this.waiting.keys()]) this.answer(id, null);
  }

  private pack(image: ImageBitmap): Promise<Level[] | null> {
    const id = this.next++;
    return new Promise((ok) => {
      if (!this.waiting.size) this.lastAnswer = performance.now();
      this.waiting.set(id, ok);
      this.keepWatch();
      // (A copy goes over, so the picture is still there if this fails.)
      this.workers[id % this.workers.length].postMessage({ id, image });
    });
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
    let levels: Level[] | null = null;
    try {
      levels = await this.pack(image);
    } catch {
      this.giveUp();
    }
    if (!levels) return;
    const p = new CompressedTexture(levels as unknown as ConstructorParameters<typeof CompressedTexture>[0], levels[0].width, levels[0].height, RGB_ETC2_Format, UnsignedByteType, map.mapping as Mapping, map.wrapS, map.wrapT, map.magFilter, map.minFilter, map.anisotropy, map.colorSpace);
    p.offset.copy(map.offset);
    p.repeat.copy(map.repeat);
    p.rotation = map.rotation;
    p.channel = map.channel;
    p.needsUpdate = true;
    m.map = p;
    map.dispose();
    image.close();
    this.packed++;
    this.ms += (performance.now() - t - this.ms) * 0.1;
  }

  dispose(): void {
    this.giveUp();
    clearTimeout(this.watch);
    for (const w of this.workers) w.terminate();
  }
}
