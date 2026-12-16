// Golden test for the three.js engine's frame maths: glTF points must land on the same ECEF
// spot as under today's Cesium frame (planeView.ts), within 1 mm.
import { describe, expect, it } from "vitest";
import { Cartesian3, Cartographic, Matrix4 as CMatrix4 } from "cesium";
import { Vector3 } from "three";
import { frameMatrix as cesiumFrame } from "../src/game/planeView.ts";
import { ecefFromLLH, frameMatrix, llhFromEcef } from "../src/engine/geo.ts";

function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
}

describe("engine geo (three) matches Cesium", () => {
  it("positions", () => {
    const r = rng(7);
    for (let i = 0; i < 50; i++) {
      const lat = -80 + 160 * r();
      const lon = -180 + 360 * r();
      const h = -100 + 15000 * r();
      const c = Cartesian3.fromDegrees(lon, lat, h);
      const t = ecefFromLLH(lat, lon, h);
      expect(Math.hypot(c.x - t.x, c.y - t.y, c.z - t.z)).toBeLessThan(0.001);
      const back = llhFromEcef(t);
      const cc = Cartographic.fromCartesian(c);
      expect(Math.abs(back.lat - (cc.latitude * 180) / Math.PI)).toBeLessThan(1e-8);
      expect(Math.abs(back.lon - (cc.longitude * 180) / Math.PI)).toBeLessThan(1e-8);
      expect(Math.abs(back.height - cc.height)).toBeLessThan(0.001);
    }
  });

  it("playne frame: nose, left wingtip and top land on the same spot", () => {
    const r = rng(11);
    const pts: [number, number, number][] = [
      [0, 0, 10],
      [5, 0, 0],
      [0, 3, 0],
      [1.3, -0.7, -4.2],
    ];
    for (let i = 0; i < 50; i++) {
      const lat = 25 + 25 * r();
      const lon = -125 + 60 * r();
      const alt = 12000 * r();
      const hd = 360 * r();
      const pi = -60 + 120 * r();
      const bk = -170 + 340 * r();
      const sc = r() < 0.5 ? 1 : 0.5 + 3 * r();
      const cm = cesiumFrame({ lat, lon }, alt, hd, pi, bk, sc);
      const tm = frameMatrix(lat, lon, alt, hd, pi, bk, sc);
      for (const [x, y, z] of pts) {
        // Cesium converts glTF axes: glTF (x left, y up, z fwd) -> model (z, x, y).
        const c = CMatrix4.multiplyByPoint(cm, new Cartesian3(z, x, y), new Cartesian3());
        const t = new Vector3(x, y, z).applyMatrix4(tm);
        expect(Math.hypot(c.x - t.x, c.y - t.y, c.z - t.z)).toBeLessThan(0.001);
      }
    }
  });
});
