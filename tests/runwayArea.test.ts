import { describe, expect, it } from "vitest";
import { makeRunway, onPavedRunway, onRunwayArea, runwayPoint } from "../src/game/runway.ts";
import { AIRPORTS } from "../src/data/airports.ts";

describe("runway areas", () => {
  const ap = AIRPORTS.find((a) => a.runway.widthFt > 0)!;
  const r = makeRunway(ap, ap.runway.ends[0], ap.runway.ends[1], 100, 100);
  it("the paved runway is the strip itself, not the ground well past its ends", () => {
    expect(onPavedRunway(r, runwayPoint(r, r.length / 2, 0))).toBe(true);
    expect(onPavedRunway(r, runwayPoint(r, r.length + 40, 0))).toBe(true);
    // 200 m past the end: the offline maps' flattened area, but real ground on the 3D maps.
    expect(onRunwayArea(r, runwayPoint(r, r.length + 200, 0))).toBe(true);
    expect(onPavedRunway(r, runwayPoint(r, r.length + 200, 0))).toBe(false);
    expect(onPavedRunway(r, runwayPoint(r, 100, 80))).toBe(false);
  });
});
