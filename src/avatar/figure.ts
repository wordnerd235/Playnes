// The pilot shown on the "My pilot" screen (needs three.js). Test3 has its own (src/next/figure.ts).

import type { Object3D } from "three";
import { buildAvatar } from "./build.ts";
import type { AvatarLook } from "./look.ts";

export async function figureOf(look: AvatarLook): Promise<Object3D> {
  return buildAvatar(look);
}
