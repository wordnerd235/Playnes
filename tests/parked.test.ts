// A parked playne stands still. Owner, 2 Jan 2027: "Just sitting on the runway while starting free flight, the playne does a
// short, small bounce every few seconds." Google's scan of a runway is lumpy by a few centimetres.
import { describe, expect, it } from "vitest";
import { free, groundAt } from "./freeHarness.ts";

describe("parked at the start of a free flight", () => {
  it("does not move on a lumpy scan of the runway", async () => {
    const t = await free("hondajet", "TRI");
    (t.f as unknown as { d: { world: { groundFix: unknown } } }).d.world.groundFix = (p: { lat: number; lon: number }) =>
      ({ h: groundAt(p) + 0.05 * Math.sin(p.lat * 7e5) + 0.04 * Math.cos(p.lon * 9e5), err: 0, final: true });
    // (Settling onto the new ground once is fine.)
    await t.run(8);
    let least = Infinity, most = -Infinity;
    await t.run(40, (s) => ((least = Math.min(least, s.alt)), (most = Math.max(most, s.alt))));
    expect(t.in.s.onGround).toBe(true);
    expect(most - least).toBeLessThan(0.005);
    t.f.destroy();
  }, 60_000);
});
