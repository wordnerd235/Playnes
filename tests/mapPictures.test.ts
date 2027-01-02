import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ALL_AIRPORTS } from "../src/data/airports.ts";
import { mapPictureUrl } from "../src/ui/maps.ts";

const at = (lat: number, lon: number, z: number) => {
  const r = (lat * Math.PI) / 180, n = 2 ** z;
  return [Math.floor(((lon + 180) / 360) * n), Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n)] as const;
};

// "Map and minimap has blur??? Shouldn't." (owner at Beckley, 2 Jan 2027: the sharp pictures ended just south of there)
describe("the drawn map's pictures", () => {
  it("has a sharp one round every airport in the lower 48 states", () => {
    const without = ALL_AIRPORTS.filter((a) => a.lat > 24.3 && a.lat < 49.6 && a.lon > -125 && a.lon < -66.8).filter((a) => {
      const u = mapPictureUrl(9, ...at(a.lat, a.lon, 9), "/");
      return !u || !existsSync(`public/${u}`);
    });
    expect(without.map((a) => a.code)).toEqual([]);
  });
  it("never asks for the sharpest outside the Southeast, where there are none", () => {
    expect(mapPictureUrl(10, ...at(37.787, -81.124, 10), "/")).toBeNull();
    expect(mapPictureUrl(10, ...at(36.475, -82.407, 10), "/")).toMatch(/^\.\/world\/tiles\/10\//);
    expect(existsSync(`public/${mapPictureUrl(9, ...at(36.475, -82.407, 9), "/")}`)).toBe(true);
  });
  it("Test2 and Test3 borrow /test/'s on the website", () => {
    expect(mapPictureUrl(9, ...at(37.787, -81.124, 9), "/Playnes/test3/")).toMatch(/^\.\.\/test\/world\/us9\//);
    expect(mapPictureUrl(9, ...at(37.787, -81.124, 9), "/Playnes/test/")).toMatch(/^\.\/world\/us9\//);
  });
});
