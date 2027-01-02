// "Keep flying" in another playne than the one the flight was saved in.
import { describe, expect, it } from "vitest";
import { AIRCRAFT, CHINOOK_PERF, isHelicopter } from "../src/data/aircraft.ts";
import type { FreeSnapshot } from "../src/game/flight.ts";
import { inPlayne } from "../src/game/otherPlayne.ts";
import { computeCommands, createMemory } from "../src/sim/assist.ts";
import { FT, KT } from "../src/sim/geo.ts";
import { stepBiplane } from "../src/sim/biplane.ts";
import { createState, indicated, perfFor, speedOfSound, stallSpeed, step } from "../src/sim/physics.ts";

const save = (o: Partial<FreeSnapshot>): FreeSnapshot => ({ v: 1, aircraft: "g700", airport: "CLT", worldKind: "google", refHeight: 200, lat: 35.2, lon: -80.9, alt: 12000, heading: 77, pitch: 4, bank: 25, gamma: 3, speed: 240, vs: 9, throttle: 0.8, flaps: 0, gearDown: false, onGround: false, navTarget: "MYR", landedAt: null, savedAt: 1, ...o });
const cases: [string, FreeSnapshot][] = [
  ["a jet at 45,000 ft", save({ alt: 13700 })],
  ["the F-16 fast and low", save({ aircraft: "f16", alt: 900, speed: 330 })],
  ["a Cessna at 2,000 ft", save({ aircraft: "c172", alt: 600, speed: 55, gearDown: true })],
  ["coming in to land", save({ alt: 500, speed: 68, gearDown: true, flaps: 3, gamma: -3 })],
  ["a hovering Chinook", save({ aircraft: "ch47", alt: 400, speed: 0, gearDown: true })],
];
describe("keep flying in another playne", () => {
  it("the same playne is left exactly as it was", () => { const s = save({}); expect(inPlayne(s, AIRCRAFT.find((a) => a.id === "g700")!)).toBe(s); });
  it.each(AIRCRAFT.map((a) => [a.id, a] as const))("%s takes over any flight and flies on level", (id, ac) => {
    for (const [name, from] of cases) {
      if (from.aircraft === id) continue;
      const r = inPlayne(from, ac), at = `${id} from ${name}`;
      expect([r.aircraft, r.lat, r.lon, r.heading, r.navTarget, r.onGround], at).toEqual([id, from.lat, from.lon, from.heading, "MYR", false]);
      expect(r.alt, at).toBeLessThanOrEqual(Math.min(from.alt, ac.ceilingFt * FT));
      if (ac.tiltrotor) { // the Osprey: on its wings at a speed they carry, or hovering with the rotors up
        expect(r.speed, at).toBeLessThan(130);
        expect(r.speed > 60, at).toBe(r.flaps === 0);
        continue;
      }
      if (isHelicopter(ac)) { expect(r.speed, at).toBeLessThan(CHINOOK_PERF.maxSpeed); continue; }
      const p = perfFor(ac), ias = indicated(r.speed, r.alt);
      expect(ias, at).toBeGreaterThan(stallSpeed(p, r.flaps) * 1.15);
      expect(ias, at).toBeLessThan(ac.vmo * KT);
      expect(r.speed / speedOfSound(r.alt), at).toBeLessThan(ac.mmo);
      if (ac.shape.fixedGear) expect(r.gearDown, at).toBe(true);
      // Hands off for 20 seconds: still there, no stall, no dive.
      const s = createState({ ...r }), m = createMemory();
      for (let t = 0; t < 20; t += 1 / 30) if (ac.biplane) stepBiplane(s, { roll: 0, pitch: 0, rudder: 0, throttle: r.throttle, brake: 0 }, { groundHeight: 0 }, 1 / 30); else step(s, computeCommands(1, { roll: 0, pitch: 0, throttle: r.throttle, brake: 0 }, { targetHeading: r.heading, targetVs: 0, targetSpeed: null, agl: r.alt, runwayAgl: null, landing: false, autoFlare: false, groundHeading: null, wantRotate: false, autoRotate: false }, s, p, m, 1 / 30), p, { groundHeight: 0 } as never, 1 / 30);
      expect(Math.abs(s.alt - r.alt), at).toBeLessThan(60);
      if (ac.biplane) expect(s.speed / KT, at).toBeGreaterThan(75); // (so light that it soon has its own cruise speed)
      else expect(Math.abs(s.speed / r.speed - 1), at).toBeLessThan(0.12);
    }
  });
  it("parked stays parked", () => {
    for (const ac of AIRCRAFT) if (ac.id !== "g700") expect(inPlayne(save({ onGround: true, speed: 40, throttle: 1 }), ac)).toMatchObject({ aircraft: ac.id, onGround: true, speed: 0, throttle: 0, gearDown: true });
  });
});
