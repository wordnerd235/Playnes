// The plans of guided flights: clear of the hills, on runways long enough (src/game/flightPlan.ts).
import { describe, expect, it } from "vitest";
import { aircraftById } from "../src/data/aircraft.ts";
import { ALL_AIRPORTS, airportByCode, LANDMARKS } from "../src/data/airports.ts";
import { geoid } from "../src/data/geoid.ts";
import { landmarkHeight } from "../src/data/landmarks.ts";
import { PASSENGERS } from "../src/data/lines.ts";
import { cruiseHeight, FIRST_TURN, glideNeeded, hillsAround, NO_HILLS, planApproach, planDeparture, runwayFits, runwayNeeded } from "../src/game/flightPlan.ts";
import { perfFor } from "../src/sim/physics.ts";

const perf = (id: string) => perfFor(aircraftById(id));

describe("approaches and climbs", () => {
  it("every approach the Cessna or the G700 can be sent on clears the hills, at 5.5 degrees or less", async () => {
    for (const id of ["c172", "g700"]) {
      const p = perf(id);
      for (const a of ALL_AIRPORTS) {
        const hills = await hillsAround(a);
        if (hills === NO_HILLS || !runwayFits(a, id, p)) continue;
        for (const course of [10, 100, 190, 280]) {
          const r = planApproach(a, course, p, hills);
          expect(r.glide, `${a.code} ${course}`).toBeLessThanOrEqual(5.5);
          expect(glideNeeded(a, r.end, r.other, r.from, hills), `${a.code} ${course}`).toBeLessThanOrEqual(r.glide + 0.01);
        }
      }
    }
  }, 60_000);
  it("Eagle, Colorado used to start inside a mountain: now steeper or from the other side", async () => {
    const a = airportByCode("EGE"), hills = await hillsAround(a);
    const need = a.runway.ends.map((e, i) => glideNeeded(a, e, a.runway.ends[1 - i], 5500, hills));
    expect(Math.max(...need)).toBeGreaterThan(3.2);
  });
  it("flat country keeps the usual 3 degrees and the usual end", async () => {
    const r = planApproach(airportByCode("MYR"), 180, perf("c172"), await hillsAround(airportByCode("MYR")));
    expect(r.glide).toBe(3);
  });
  it("no turn below 400 ft", () => {
    const d = planDeparture(airportByCode("CLT"), 90, perf("c172"), NO_HILLS, 60);
    const out = d.path[0].heading;
    for (const q of d.path) if (q.h < FIRST_TURN - 5) expect(Math.abs(q.heading - out)).toBeLessThan(1);
    expect(d.path.at(-1)!.h).toBeGreaterThan(FIRST_TURN);
  });
});

describe("runway length", () => {
  it("bigger and higher needs more", () => {
    expect(runwayNeeded("g700", perf("g700"), 0)).toBeGreaterThan(runwayNeeded("phenom100", perf("phenom100"), 0));
    expect(runwayNeeded("g700", perf("g700"), 2000)).toBeGreaterThan(runwayNeeded("g700", perf("g700"), 0));
  });
  it("the Cessna can use every airport", () => {
    for (const a of ALL_AIRPORTS) expect(runwayFits(a, "c172", perf("c172")), a.code).toBe(true);
  });
});

it("short trips cruise low, long ones as high as the playne goes", () => {
  expect(cruiseHeight(60, 45000, 1500)).toBeLessThan(13000);
  expect(cruiseHeight(900, 45000, 1500)).toBe(45000);
  expect(cruiseHeight(60, 8500, 7800)).toBeLessThanOrEqual(8500);
});

it("sea level on the streamed maps: East about -32 m, West about half that", () => {
  expect(geoid(36.47, -82.4)).toBeCloseTo(-32, 0);
  expect(geoid(39.86, -104.67)).toBeGreaterThan(-20);
});

it("every landmark has a height to fly past it, and nobody is listed twice", () => {
  for (const l of LANDMARKS) expect(landmarkHeight(l.id), l.id).not.toBe(2500);
  expect(new Set(LANDMARKS.map((l) => l.id)).size).toBe(LANDMARKS.length);
  expect(new Set(PASSENGERS.map((l) => l.id)).size).toBe(PASSENGERS.length);
});
