import { describe, expect, it } from "vitest";
import { ALL_AIRPORTS, airportByCode, nearestAirport } from "../src/data/airports.ts";

describe("where you are after a Free Flight", () => {
  it("is the airport nearest the playne", () => {
    const lga = airportByCode("LGA");
    // A little east of LaGuardia's field.
    expect(nearestAirport({ lat: lga.lat, lon: lga.lon + 0.01 }, ALL_AIRPORTS)?.code).toBe("LGA");
    const tri = airportByCode("TRI");
    expect(nearestAirport({ lat: tri.lat + 0.005, lon: tri.lon }, ALL_AIRPORTS)?.code).toBe("TRI");
  });

  it("is nothing for an empty list", () => {
    expect(nearestAirport({ lat: 40, lon: -105 }, [])).toBeNull();
  });
});
