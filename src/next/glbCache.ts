// Test3: the pilot's model is made from the kit in well under a second, so only the last few are
// kept, in memory (it is too big for local storage, where the plain avatar is kept).

import type { AvatarLook } from "../avatar/look.ts";
import { pilotGlb } from "./pilot.ts";

const KEEP = 4;
const made = new Map<string, Promise<Uint8Array>>();

export function avatarGlbCached(look: AvatarLook): Promise<Uint8Array> {
  const { name: _name, build: _build, ...worn } = look; // (neither changes the model)
  const k = JSON.stringify(worn);
  let p = made.get(k);
  if (p) made.delete(k);
  else {
    p = pilotGlb(look);
    p.catch(() => made.delete(k));
  }
  made.set(k, p);
  for (const old of made.keys()) {
    if (made.size <= KEEP) break;
    made.delete(old);
  }
  return p;
}
