// Slow, wheels down, at 70% power: little moves of the stick must not eat the speed. (Owner, 29 Dec 2026, F-16: "maneuvering
// makes me drop speed very fast, even little turns". The drag was charged for more g than the wing can give at that speed.)
import { describe, expect, it } from "vitest";
import { AIRCRAFT } from "../src/data/aircraft.ts";
import { computeCommands, createMemory, tightestBank, type Guidance } from "../src/sim/assist.ts";
import { createState, indicated, perfFor, stallSpeed, step } from "../src/sim/physics.ts";

const KT = 0.514444, dt = 1 / 60;
const moves: Record<string, (t: number) => [number, number]> = {
  "little turns": (t) => [0.5 * Math.sign(Math.sin(t * 1.5)), 0],
  "jabs up and down": (t) => [0, 0.4 * Math.sign(Math.sin(t * 4))],
  "both at once": (t) => [0.4 * Math.sign(Math.sin(t * 2)), 0.4 * Math.sign(Math.sin(t * 3))],
};

describe("small moves with the wheels down", () => {
  for (const id of ["f16", "g700", "phenom100", "c172"]) for (const level of [2, 3]) for (const [name, stick] of Object.entries(moves)) it(`${id}, ${level === 2 ? "Easy" : "Real controls"}: ${name}`, () => {
    const p = perfFor(AIRCRAFT.find((a) => a.id === id)!), start = p.vapp * 1.15;
    const s = createState({ lat: 36, lon: -82, alt: 900, heading: 0, speed: start, onGround: false, gearDown: true, flaps: 2, throttle: 0.7 }), mem = createMemory();
    s.flapsNow = 2;
    const g = { targetHeading: null, targetVs: 0, targetSpeed: null, agl: 900, runwayAgl: null, landing: false, autoFlare: false, groundHeading: null, wantRotate: false, autoRotate: false, powerGlide: true } as Guidance;
    const at = [0, 0];
    let slowest = 999, most = 0;
    for (let t = 0; t < 14; t += dt) {
      const want = t < 10 ? stick(t) : [0, 0];
      for (const i of [0, 1]) at[i] += (want[i] - at[i]) * Math.min(1, dt * 10);
      g.maxBank = level === 2 ? tightestBank(s, p, 60, at[1]) : undefined;
      step(s, computeCommands(level, { roll: at[0], pitch: at[1], throttle: 0.7, brake: 0 }, g, s, p, mem, dt), p, { groundHeight: 0, heavy: level === 3, realism: level === 3 }, dt);
      const ias = indicated(s.speed, s.alt);
      slowest = Math.min(slowest, ias / KT);
      most = Math.max(most, (s.load ?? 1) / Math.max(1, (ias / stallSpeed(p, s.flapsNow ?? 2)) ** 2));
    }
    expect(slowest).toBeGreaterThan((start / KT) * 0.85);
    // Never more g than the wing can give (eased over a quarter of a second, so a touch over while slowing).
    expect(most).toBeLessThan(1.1);
    expect(indicated(s.speed, s.alt) / KT).toBeGreaterThan((start / KT) * 0.9);
  });
});

// A thumb never holds a stick perfectly still. (The F-16 counted every tremble as a pull: 2.4 g flying straight, 5 knots a second.)
describe("a trembling stick costs no speed", () => {
  for (const id of ["f16", "sr71", "g700", "phenom100", "c172"]) for (const level of [2, 3]) it.skipIf(id === "sr71" && !__TEST3__)(`${id}, ${level === 2 ? "Easy" : "Real controls"}`, () => {
    const p = perfFor(AIRCRAFT.find((a) => a.id === id)!);
    const fly = (tremble: number) => {
      const s = createState({ lat: 36, lon: -82, alt: 900, heading: 0, speed: p.vapp * 1.15, onGround: false, gearDown: true, flaps: 2, throttle: 0.4 }), mem = createMemory();
      s.flapsNow = 2;
      const g = { targetHeading: null, targetVs: 0, targetSpeed: null, agl: 900, runwayAgl: null, landing: false, autoFlare: false, groundHeading: null, wantRotate: false, autoRotate: false, powerGlide: false } as unknown as Guidance;
      let load = 0, n = 0;
      for (let k = 0; k < 900; k++) {
        step(s, computeCommands(level, { roll: 0, pitch: k % 4 < 2 ? tremble : -tremble, throttle: 0.4, brake: 0 }, g, s, p, mem, dt), p, { groundHeight: 0, heavy: level === 3, realism: level === 3 }, dt);
        load += s.load ?? 1;
        n++;
      }
      return { kt: indicated(s.speed, s.alt) / KT, load: load / n };
    };
    const still = fly(0), shaky = fly(0.08);
    expect(shaky.load).toBeLessThan(1.15);
    expect(shaky.kt).toBeGreaterThan(still.kt - 6);
  });
});
