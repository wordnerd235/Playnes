// The avatar's glTF is built in the browser (with three.js, a big download). Keep the last one
// built in local storage, so a flight can seat your avatar without loading three.js again.

import type { AvatarLook } from "./look.ts";

const KEY = "playnes.avatar.glb.v1";

function keyOf(look: AvatarLook): string {
  return JSON.stringify(look);
}

function toB64(b: Uint8Array): string {
  let s = "";
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
}

function fromB64(s: string): Uint8Array {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export async function avatarGlbCached(look: AvatarLook): Promise<Uint8Array> {
  const k = keyOf(look);
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const c = JSON.parse(raw) as { k: string; b: string };
      if (c.k === k) return fromB64(c.b);
    }
  } catch {
    /* no storage: build it */
  }
  const { avatarGlb } = await import("./build.ts");
  const glb = await avatarGlb(look);
  try {
    localStorage.setItem(KEY, JSON.stringify({ k, b: toB64(glb) }));
  } catch {
    /* too big or no storage: fine, it's only a cache */
  }
  return glb;
}
