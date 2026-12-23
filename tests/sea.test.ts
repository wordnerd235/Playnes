import { expect, it } from "vitest";
import { seaLevelAt, seaTop } from "../src/engine/three/seaBack.ts";

it("the sea's surface lies just under sea level all along the coast, never over a beach", () => {
  // Published heights of sea level on the map's scale (EGM96), m.
  for (const [place, lat, lon, h] of [["Boston", 42.36, -71.0, -28.5], ["New York", 40.64, -73.78, -33], ["Miami", 25.79, -80.13, -27], ["Los Angeles", 33.94, -118.4, -36], ["Mobile Bay", 30.4, -88, -28]] as const) {
    expect(Math.abs(seaLevelAt(lat, lon) - h), place).toBeLessThan(2);
    expect(seaTop(lat, lon), place).toBeLessThan(h - 1.5);
  }
});
