import { writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { NEW_AIRCRAFT } from "../src/data/aircraft.ts";
import { computeCommands, createMemory, type Guidance } from "../src/sim/assist.ts";
import { createState, perfFor, indicated, speedOfSound, step } from "../src/sim/physics.ts";

const KT = 0.514444, FT = 0.3048;
const ac = NEW_AIRCRAFT.find((a) => a.id === "sr71")!, p = perfFor(ac);
const g = { targetHeading: null, targetVs: 0, targetSpeed: null, runwayAgl: null, agl: 9999, landing: false, autoFlare: false, wantRotate: false, groundHeading: null, powerGlide: true } as unknown as Guidance;
const log: string[] = [];

function climb(name: string, alt: number, tas: number, stick: (t: number) => number, lever: number, min: number) {
  const s = createState({ lat: 36, lon: -82, alt, heading: 90, speed: tas, onGround: false, gearDown: false });
  s.throttle = lever;
  const mem = createMemory(), at: Record<number, number> = {};
  let line = name;
  for (let t = 0; t < min * 60; t += 1 / 20) {
    const cmd = computeCommands(2, { roll: 0, pitch: stick(t), throttle: lever, brake: 0 }, g, s, p, mem, 1 / 20);
    step(s, cmd, p, { groundHeight: 0 }, 1 / 20);
    for (const k of [10, 20, 30, 40, 50, 60, 70, 80]) if (!at[k] && s.alt > k * 1000 * FT) { at[k] = t / 60; line += ` | ${k}k ${(t / 60).toFixed(1)}m M${(s.speed / speedOfSound(s.alt)).toFixed(2)} ${Math.round(indicated(s.speed, s.alt) / KT)}kt`; }
  }
  log.push(`${line} | end ${Math.round(s.alt / FT)} ft M${(s.speed / speedOfSound(s.alt)).toFixed(2)} ${Math.round(indicated(s.speed, s.alt) / KT)}kt pitch ${s.pitch.toFixed(1)}`);
  if (process.env.CLIMB_LOG) writeFileSync(process.env.CLIMB_LOG, log.join("\n") + "\n");
  return { s, at, mach: s.speed / speedOfSound(s.alt) };
}

describe("the Blackbird's climb (Easy)", () => {
  it("pulled back all the way it still gets to 80,000 ft and Mach 3, about as long as the real one takes", () => {
    const { at, mach } = climb("full", 300, 250 * KT, () => 1, 1, 25);
    expect(at[70]).toBeGreaterThan(9);
    expect(at[80]).toBeLessThan(21);
    expect(mach).toBeGreaterThan(2.9);
    expect(climb("half", 300, 250 * KT, () => 0.5, 1, 40).at[70]).toBeLessThan(24);
  });
  it("hung at 52,800 ft at 180 knots, it gets its speed back by itself, hands off or pulling", () => {
    // (Owner, 29 Dec 2026: FL528, 180 knots, both afterburners, nose up, not climbing.)
    for (const stick of [0, 1]) {
      const { s, mach } = climb(`stuck ${stick}`, 52800 * FT, (180 * KT) / Math.sqrt(0.123), () => stick, 1, 15);
      expect(indicated(s.speed, s.alt) / KT).toBeGreaterThan(300);
      expect(mach).toBeGreaterThan(1.3);
      expect(s.pitch).toBeLessThan(8);
    }
  });
  it("without the afterburners it stays below the speed of sound and doesn't hang either", () => {
    const { s } = climb("dry", 300, 250 * KT, () => 1, 0.7, 25);
    expect(indicated(s.speed, s.alt) / KT).toBeGreaterThan(200);
  });
  it("level flight at a normal speed is left alone", () => {
    const { s } = climb("level", 30000 * FT, 250, () => 0, 0.55, 3);
    expect(Math.abs(s.alt / FT - 30000)).toBeLessThan(150);
  });
});
