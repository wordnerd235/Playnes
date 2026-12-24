// Walking up a jet's open steps from the ground, from every side (owner, 24 Dec 2026, the Global 8000: "the pilot
// clips through the bottom of the stairs and then suddenly jumps up halfway").
import { describe, expect, it } from "vitest";
import { DEFAULT_LOOK } from "../src/avatar/look.ts";
import { Walker, type ParkedPlayne } from "../src/avatar/walker.ts";
import { RIGS as OLD } from "../src/data/rigs.ts";
import { RIGS as NEW } from "../src/next/rigs.ts";
import type { World } from "../src/world/world.ts";

const M = 111_320, DT = 1 / 60;
const world = { kind: "basic", engine: { camera: {} } } as unknown as World;

// (Metres up in one frame: the other copies' older models have some nearly upright steps.)
describe.each([["Test3", NEW, 0.06], ["the other copies", OLD, 0.25]] as const)("steps, %s", (_, rigs, most) => {
  const jets = Object.entries(rigs).filter(([, r]) => r.cabin?.stairs);
  it("has jets with steps", () => expect(jets.length).toBeGreaterThan(0));
  it.each(jets)("%s: on at the foot, never through them or up in a jump", (_id, r) => {
    const cabin = r.cabin!, st = cabin.stairs!, mid = (st.z[0] + st.z[1]) / 2, last = st.steps[st.steps.length - 1];
    const playne: ParkedPlayne = { lat: 0, lon: 0, alt: 0, heading: 0, zMin: mid - 5, zMax: mid + 5, radius: Math.min(1, st.sill[0] - 0.05), door: { x: cabin.door.outside[0], z: cabin.door.outside[1] } };
    const link = { frame: () => null, cabin, seat: r.seat, door: () => 1, doorTarget: () => 1, flying: () => false };
    const walk = (x0: number, z0: number, aim: [number, number], seconds = 8) => {
      const w = new Walker(world, DEFAULT_LOOK, { lat: z0 / M, lon: -x0 / M, h: 0, heading: 0 }, () => 0, playne, undefined, link as never);
      let y = 0, jump = 0, through = 0;
      for (let t = 0; t < seconds; t += DT) {
        const inside = w.where === "cabin", x = inside ? w.local[0] : -w.lon * M, z = inside ? w.local[2] : w.lat * M;
        const h = inside ? w.local[1] : w.h;
        jump = Math.max(jump, Math.abs(h - y));
        y = h;
        // Among the steps while still down on the ground.
        if (!inside && x < last.x[1] - 0.02 && x > st.sill[0] && Math.abs(z - mid) < 0.25) through++;
        if (inside && x < st.sill[0] + 0.05) return { in: true, jump, through, x, z };
        const yaw = (Math.atan2(-(aim[0] - x), aim[1] - z) * 180) / Math.PI;
        w.yaw = (yaw + 360) % 360;
        w.update(DT, { fwd: 1, side: 0, run: false, jump: false });
      }
      return { in: false, jump, through, x: -w.lon * M, z: w.lat * M };
    };
    // From in front, up to 0.6 m off the middle, and from where you stand after getting out.
    for (const [x, z] of [...[-0.6, -0.4, -0.15, -0.05, 0, 0.05, 0.15, 0.4, 0.6].map((d) => [last.x[1] + 1.5, mid + d]), cabin.door.outside]) {
      const got = walk(x, z, [st.sill[0] - 0.3, mid]);
      expect(got.through, `from ${(z - mid).toFixed(2)} off the middle`).toBe(0);
      expect(got.jump).toBeLessThan(most);
      expect(got.in, `gets in from ${(z - mid).toFixed(2)} off the middle`).toBe(true);
    }
    // Straight ahead without steering, 15 cm off.
    const off = walk(last.x[1] + 1.2, mid + 0.15, [-20, mid + 0.15]);
    expect([off.through, off.in]).toEqual([0, true]);
    expect(off.jump).toBeLessThan(most);
    // In the over-the-shoulder view, holding the stick forward all the way: no turning aside at the foot.
    const w = new Walker(world, DEFAULT_LOOK, { lat: (mid + 0.3) / M, lon: -(last.x[1] + 1.2) / M, h: 0, heading: 90 }, () => 0, playne, undefined, link as never);
    w.view = "third";
    for (let t = 0; t < 8 && !(w.where === "cabin" && w.local[0] < st.sill[0]); t += DT) {
      // (The camera behind you on the steps looks along them, as stepsCamera does; none is reported outside.)
      (w as unknown as { camYaw: number | null }).camYaw = w.where === "cabin" ? 90 : null;
      w.update(DT, { fwd: 1, side: 0, run: false, jump: false });
    }
    expect([w.where, w.local[0] < st.sill[0]], "over the shoulder").toEqual(["cabin", true]);
    // From the side, at the middle of them: solid.
    const hx = (st.sill[0] + last.x[1]) / 2 + 0.3;
    for (const s of [-1, 1]) {
      const side = walk(hx, mid + s * 2, [hx, mid - s * 3], 4);
      expect([side.through, side.in]).toEqual([0, false]);
      expect(side.jump).toBeLessThan(0.02);
    }
  });
});
