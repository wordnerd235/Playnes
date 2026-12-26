// Playne files kept ready for next time, and given back when they aren't needed. Until 24 Dec 2026 every
// playne ever flown stayed on the graphics chip until the page was reloaded: eight flights went from 176 to
// 469 MB, and another 231 MB of opened pictures. (iPads take a page's graphics away when it holds too much.)

import type { Material, Mesh, Object3D, Texture } from "three";

/** Every picture of a model, once each. */
export function picturesOf(o: Object3D): Set<Texture> {
  const out = new Set<Texture>();
  o.traverse((c) => {
    const m = c as Mesh;
    if (!m.isMesh) return;
    for (const mat of (Array.isArray(m.material) ? m.material : [m.material]) as Material[]) for (const v of Object.values(mat)) if ((v as Texture | null)?.isTexture) out.add(v as Texture);
  });
  return out;
}

type Opened = { width?: number; height?: number; close?: () => void } | null;
const opened = (t: Texture): Opened => t.source.data as Opened;

export function letGo(t: Texture): void {
  opened(t)?.close?.();
  t.source.data = null;
}

/**
 * Once a picture is on the graphics chip, its opened copy goes. (After a graphics reset the files are read
 * again: reloadPictures in engine3.ts.) Textures that share a picture wait for each other.
 */
export function sendOnce(o: Object3D): void {
  const waiting = new Map<unknown, Set<Texture>>();
  const all = picturesOf(o);
  for (const t of all) waiting.set(t.source, (waiting.get(t.source) ?? new Set()).add(t));
  for (const t of all) {
    t.onUpdate = () => {
      t.onUpdate = null;
      const left = waiting.get(t.source);
      left?.delete(t);
      if (left && !left.size) letGo(t);
    };
  }
}

/** Small things (the shadow, a ring) stay: only files that take this much of the graphics chip (bytes) or more are given back. */
const BIG = 400_000;

/** About how much a file takes there: its pictures (with their smaller copies) and its shapes. */
function weight(o: Object3D): number {
  let n = 0;
  for (const t of picturesOf(o)) n += ((opened(t)?.width ?? 0) * (opened(t)?.height ?? 0) * 16) / 3;
  const seen = new Set<unknown>();
  o.traverse((c) => {
    const g = (c as Mesh).geometry;
    if (!g || seen.has(g)) return;
    seen.add(g);
    for (const a of Object.values(g.attributes)) n += a.count * a.itemSize * 4;
    n += (g.index?.count ?? 0) * 2;
  });
  return n;
}

export class ModelStore {
  private files = new Map<string, Promise<Object3D>>();
  private size = new Map<string, number>();
  /** The one asked for last: kept even when nothing uses it, to fly it again. */
  private last = "";
  /** Asked for, and not in the scene yet. */
  private coming = new Map<string, number>();

  constructor(
    private read: (url: string) => Promise<Object3D>,
    /** Is anything in the scene made from this file? */
    private used: (url: string) => boolean,
  ) {}

  get(url: string): Promise<Object3D> {
    let src = this.files.get(url);
    if (!src) {
      src = this.read(url).then((o) => {
        if (this.files.get(url) === src) this.size.set(url, weight(o));
        sendOnce(o);
        return o;
      });
      const mine = src;
      this.files.set(url, mine);
      mine.catch(() => {
        if (this.files.get(url) === mine) this.files.delete(url);
      });
    }
    return src;
  }

  /** `get`, for a model about to be put in the scene by `place`. */
  async take<T>(url: string, place: (file: Object3D) => T): Promise<T> {
    this.coming.set(url, (this.coming.get(url) ?? 0) + 1);
    try {
      const file = await this.get(url);
      if ((this.size.get(url) ?? 0) >= BIG) this.last = url;
      return place(file);
    } finally {
      const n = this.coming.get(url)! - 1;
      if (n) this.coming.set(url, n);
      else this.coming.delete(url);
      this.tidy();
    }
  }

  /** Give back the big files nothing uses, but the last one. */
  tidy(): void {
    for (const [url, src] of this.files) {
      if ((this.size.get(url) ?? 0) < BIG || url === this.last || this.coming.has(url) || this.used(url)) continue;
      this.files.delete(url);
      this.size.delete(url);
      void src.then(free);
    }
  }

  /** After a graphics reset: forget every file (they are read again), and say which there were. */
  forget(): string[] {
    const had = [...this.files.keys()];
    this.files.clear();
    this.size.clear();
    return had;
  }

  /** How many files are held (performance numbers and tests). */
  get count(): number {
    return this.files.size;
  }
}

function free(o: Object3D): void {
  for (const t of picturesOf(o)) {
    letGo(t);
    t.dispose();
  }
  o.traverse((c) => (c as Mesh).geometry?.dispose());
}
