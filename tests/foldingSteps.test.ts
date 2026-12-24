// The jets' stairs fold into the door as solid pieces (owner, 24 Dec 2026: "They seem to grow and shrink from
// nowhere during the animation. Pretty unrealistic."). Test3's playnes only.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DEFAULT_LOOK } from "../src/avatar/look.ts";
import { Walker, type ParkedPlayne } from "../src/avatar/walker.ts";
import { RIGS } from "../src/next/rigs.ts";
import type { World } from "../src/world/world.ts";

const nodesOf = (id: string): Set<string> => {
  const b = readFileSync(new URL(`../public-next/models/${id}.glb`, import.meta.url));
  const json = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString()) as { nodes: { name?: string }[] };
  return new Set(json.nodes.map((n) => n.name ?? ""));
};

describe.each(Object.entries(RIGS).filter(([, r]) => r.cabin?.door.kind === "airstair"))("folding stairs: %s", (id, r) => {
  const { door, stairs } = r.cabin!;
  it("no piece grows out of nothing, and every one is in the model", () => {
    const have = nodesOf(id);
    for (const p of door.parts) {
      expect(p.grow, p.node).toBeUndefined();
      expect(have.has(p.node), p.node).toBe(true);
      if (p.when) expect(p.when[0] >= 0 && p.when[0] < p.when[1] && p.when[1] <= 1, p.node).toBe(true);
    }
  });
  it("has a tread for each step, and two handrails", () => {
    expect(door.parts.filter((p) => p.node.startsWith("doorTread")).length).toBe(stairs!.steps.length);
    expect(door.parts.filter((p) => p.node.startsWith("doorRail")).length).toBe(2);
  });
  it("folds away clear of the left pilot, or beside their seat's arm", () => {
    const pilot = r.cabin!.seats.find((s) => s.kind === "pilot")!;
    expect(door.stowed).toBeGreaterThan(0.2);
    expect(stairs!.rail!.z[1]).toBeLessThan(pilot.hip[2] - 0.24);
  });
  it("someone inside keeps clear of the folded stairs, and can still open the door", () => {
    const cabin = r.cabin!, inside = door.inside!;
    const playne: ParkedPlayne = { lat: 0, lon: 0, alt: 0, heading: 0, zMin: -5, zMax: 5, radius: 1, door: { x: door.outside[0], z: door.outside[1] } };
    const link = { frame: () => null, cabin, seat: r.seat, door: () => 0, doorTarget: () => 0, flying: () => false };
    const w = new Walker({ kind: "basic", engine: { camera: {} } } as unknown as World, DEFAULT_LOOK, { lat: 0, lon: 0, h: 0, heading: 0 }, () => 0, playne, undefined, link as never);
    const floor = cabin.floors!.find((f) => inside[0] >= f[0] - 0.05 && inside[0] <= f[1] + 0.05 && inside[1] >= f[2] - 0.05 && inside[1] <= f[3] + 0.05) ?? cabin.floors![0];
    w.enterCabin([Math.min(inside[0], 0.05), floor[4], inside[1]], 270);
    w.yaw = 270; // toward the door
    for (let t = 0; t < 3; t += 1 / 60) w.update(1 / 60, { fwd: 1, side: 0, run: false, jump: false });
    expect(w.local[0]).toBeLessThan(Math.max(door.stowed! - 0.15, Math.min(inside[0], 0.1) + 0.02));
    expect(w.actionLabel()).toBe("Open door");
  });
});
