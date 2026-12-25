// The clouds' memory lets go sooner while you look around quickly (owner, 25 Dec 2026: "a short-lingering smear on
// clouds"), and not in a playne's own turns, where their edges would flicker.
import { expect, it } from "vitest";
import { stirFor } from "../src/engine/three/clouds3.ts";

const swing = (degPerSec: number, secs: number, fps: number, from = 0) => {
  let s = from;
  for (let i = 0; i < Math.round(secs * fps); i++) s = stirFor(s, (degPerSec / fps) * (Math.PI / 180), 1 / fps);
  return s;
};
it.each([30, 60, 120])("at %i frames a second", (fps) => {
  expect(swing(22, 5, fps)).toBe(0);
  expect(swing(90, 0.1, fps)).toBe(1);
  expect(swing(0, 0.17, fps, 1)).toBeCloseTo(0.5, 0);
  expect(swing(0, 0.4, fps, 1)).toBe(0);
});
