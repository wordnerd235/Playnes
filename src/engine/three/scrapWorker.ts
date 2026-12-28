// Looks for loose parts in map pieces away from the game's own thread (scraps.ts).
import { looseParts } from "./scraps.ts";

const post = postMessage as unknown as (m: unknown) => void;
onmessage = (e: MessageEvent<{ id: number; xyz: ArrayLike<number>; index: ArrayLike<number>; up: number[]; scale: number }>) => {
  const { id, xyz, index, up, scale } = e.data;
  const m = new Float32Array(xyz.length);
  for (let i = 0; i < m.length; i++) m[i] = xyz[i] * scale;
  post({ id, parts: looseParts(m, index, up) });
};
