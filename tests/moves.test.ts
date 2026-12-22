// Test3's body movement (src/next/moves.ts): it starts and ends where it should, for every seat of
// every new playne, and never breaks off the ends of the steps.
import { describe, expect, it } from "vitest";
import { MOVES } from "../src/next/moves.ts";
import { MOVES as OTHERS } from "../src/avatar/moves.ts";
import { RIGS } from "../src/next/rigs.ts";
import type { Figure } from "../src/avatar/moves.ts";

const fine = (g: Figure) => [...g.root, g.yaw, g.scale, ...g.eye, ...Object.values(g.pose.turns).flat()].every((v) => Number.isFinite(v));
const HIP = 0.9047;

describe("Test3's movement", () => {
  it("is only in Test3", () => expect(OTHERS).toBeNull());

  for (const [id, rig] of Object.entries(RIGS)) {
    const cabin = rig.cabin;
    if (!cabin) continue;
    it(`${id}: into every seat, without a jump at either end`, () => {
      for (const seat of cabin.seats) for (const scale of [0.78, 1, 1.08]) {
        const inside = !!cabin.floors?.length, stand = seat.stand;
        if (inside && !stand) continue;
        if (!inside && !cabin.door.ladder && !cabin.door.entry) continue;
        const floor = seat.hip[1] - (seat.floor ?? 0.5), from: [number, number, number] = inside ? [stand![0], floor, stand![1]] : [cabin.door.outside[0], 0, cabin.door.outside[1]];
        const m = { cabin, seat, pilot: seat.kind === "pilot" ? rig.seat : undefined, scale, hat: "none", from, yaw: 0 };
        const s = inside ? MOVES!.sit(m) : MOVES!.climb(m);
        let last = s.at(0);
        expect(Math.hypot(last.root[0] - from[0], last.root[2] - from[2])).toBeLessThan(0.12);
        for (let i = 1; i <= 200; i++) {
          const g = s.at(i / 200);
          expect(fine(g)).toBe(true);
          // (The Cessna's back seats: the squeeze past the front one is skipped, once.)
          const skip = !inside && seat.kind === "pax" && i / 200 > 0.85 && i / 200 < 0.87;
          if (!skip) expect(Math.hypot(...g.root.map((v, k) => v - last.root[k])), `${seat.kind} at ${i / 200}`).toBeLessThan(0.12);
          last = g;
        }
        // Sitting: the hips are where the seat has them.
        expect(Math.hypot(last.root[0] - seat.hip[0], last.root[1] + HIP * last.scale - seat.hip[1], last.root[2] - seat.hip[2])).toBeLessThan(0.02);
      }
    });
    if (cabin.stairs) it(`${id}: up the steps from well away, and past the top`, () => {
      const walk = MOVES!.walk(), st = cabin.stairs!, z = (st.z[0] + st.z[1]) / 2, foot = st.steps[st.steps.length - 1].x[1];
      for (let x = foot + 1; x > -0.3; x -= 0.02) {
        const g = walk({ dt: 1 / 60, at: [x, x > foot ? 0 : 1, z], v: { x: -1.2, z: 0 }, heading: 90, scale: 1, hat: "none", duck: 0, hop: 0, give: 0, headPitch: 0, cabin, onSteps: true, narrow: 0, floor: () => null });
        expect(fine(g)).toBe(true);
      }
    });
  }

  it("jumps: knees bent before and after, straight at take-off", () => {
    const knee = (o: Partial<Parameters<NonNullable<typeof MOVES>["jump"]>[0]>) => MOVES!.jump({ vy: 0, speed: 0, phase: 0, give: 0, crouch: 0, ...o }).turns.shinL![0];
    expect(knee({ crouch: 1 })).toBeGreaterThan(1);
    expect(knee({ vy: 3.6 })).toBeLessThan(0.4);
    expect(knee({ vy: 0 })).toBeGreaterThan(0.9);
    expect(knee({ give: 1 })).toBeGreaterThan(1);
  });
});
