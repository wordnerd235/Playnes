// "Start outside your playne": a few steps from the door, facing it, clear of the playne
// (owner, 22 Dec 2026: "places the avatar too close to the playne").
import { expect, it } from "vitest";
import { standOff } from "../src/game/flight.ts";
import { RIGS as MAIN } from "../src/data/rigs.ts";
import { RIGS as NEXT } from "../src/next/rigs.ts";

it("starts you a few steps from every door, looking at it", () => {
  for (const length of [8, 13, 33]) for (const rigs of [MAIN, NEXT]) for (const [id, rig] of Object.entries(rigs)) {
    const door = rig.cabin?.door.outside;
    if (!door) continue;
    const s = standOff(door, length), dx = door[0] - s.x, dz = door[1] - s.z, far = Math.hypot(dx, dz);
    expect(far, id).toBeGreaterThan(3);
    expect(far, id).toBeLessThan(7.1);
    // Further from the playne's middle than the door is.
    expect(Math.hypot(s.x, s.z), id).toBeGreaterThan(Math.hypot(door[0], door[1]));
    // Facing it: 0 is the nose (+z), 90 the right side (-x).
    const a = (s.turn * Math.PI) / 180;
    expect((-Math.sin(a) * dx + Math.cos(a) * dz) / far, id).toBeGreaterThan(0.99);
  }
});
