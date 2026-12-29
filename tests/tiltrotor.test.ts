import { describe, expect, it } from "vitest";
import { NEW_AIRCRAFT } from "../src/data/aircraft.ts";
import { createState, type FlightState } from "../src/sim/physics.ts";
import { highestNacelle, lowestNacelle, nacelleOf, stepTilt, wingPerf, type TiltEvent, type TiltInput } from "../src/sim/tiltrotor.ts";

const KT = 0.514444;
const v22 = NEW_AIRCRAFT.find((a) => a.id === "v22")!;
const env = { groundHeight: 0, cushion: true };
const start = (o: Partial<FlightState> = {}) => createState({ lat: 36, lon: -82, alt: 300, heading: 90, onGround: false, flaps: 3, gearDown: false, ...o });
function fly(s: FlightState, sec: number, inp: Partial<TiltInput> | ((t: number) => Partial<TiltInput>), each?: (t: number) => void): TiltEvent[] {
  const all: TiltEvent[] = [];
  for (let t = 0; t < sec; t += 1 / 60) {
    const i = typeof inp === "function" ? inp(t) : inp;
    all.push(...stepTilt(s, { lever: 0.5, fwd: 0, turn: 0, ...i }, v22, env, 1 / 60));
    each?.(t);
  }
  return all;
}

describe("the Osprey", () => {
  it("lifts straight up, hovers and comes down softly, like a helicopter", () => {
    const s = start({ alt: 0, onGround: true, gearDown: true });
    expect(fly(s, 12, { lever: 0.8 }).some((e) => e.type === "liftoff")).toBe(true);
    expect(s.alt).toBeGreaterThan(30);
    expect(s.speed).toBeLessThan(0.5);
    fly(s, 6, {});
    const h = s.alt;
    fly(s, 10, {});
    expect(Math.abs(s.alt - h)).toBeLessThan(1);
    const down = fly(s, 90, { lever: 0.2 }).find((e) => e.type === "touchdown") as { sinkFpm: number } | undefined;
    expect(down!.sinkFpm).toBeLessThan(250);
  });

  it("turns into a playne in about 16-30 seconds, without losing height or jolting", () => {
    const s = start({ flaps: 0, nacelle: 90 });
    let done = 0, lowest = 1e9, jolt = 0, v = 0, vs = 0, nose = s.pitch;
    fly(s, 60, {}, (t) => {
      if (!done && nacelleOf(s) < 1) done = t;
      lowest = Math.min(lowest, s.alt);
      if (t > 0.1) jolt = Math.max(jolt, Math.abs(s.speed - v) * 60, Math.abs(s.vs - vs) * 60, Math.abs(s.pitch - nose) * 6);
      [v, vs, nose] = [s.speed, s.vs, s.pitch];
    });
    expect(done).toBeGreaterThan(14);
    expect(done).toBeLessThan(32);
    expect(lowest).toBeGreaterThan(285);
    expect(s.alt).toBeLessThan(330);
    expect(jolt).toBeLessThan(6);
    expect(s.speed / KT).toBeGreaterThan(150);
  });

  it("never leaves the corridor of speeds its rotors allow", () => {
    const s = start({ flaps: 0, nacelle: 90 });
    let out = 0;
    const look = () => {
      const n = nacelleOf(s);
      out = Math.max(out, lowestNacelle(s.speed) - n - 1, n - highestNacelle(s.speed) - 6);
    };
    fly(s, 45, { lever: 0.9 }, look);
    s.flaps = 3;
    fly(s, 60, {}, look);
    expect(out).toBeLessThan(4);
    expect(nacelleOf(s)).toBeCloseTo(90, 0);
  });

  it("goes back from 250 knots to a hover, holding its height", () => {
    const s = start({ flaps: 0, nacelle: 0, speed: 128, alt: 500 });
    fly(s, 5, { lever: 0.9 });
    s.flaps = 3;
    let t90 = 0;
    fly(s, 70, {}, (t) => { if (!t90 && nacelleOf(s) > 88) t90 = t; });
    expect(t90).toBeGreaterThan(15);
    expect(t90).toBeLessThan(65);
    fly(s, 40, { fwd: -0.5 });
    fly(s, 10, {});
    expect(s.speed / KT).toBeLessThan(30);
    expect(Math.abs(s.alt - 500)).toBeLessThan(60);
  });

  it("brings the rotors up by itself when a playne gets too slow", () => {
    const s = start({ flaps: 0, nacelle: 0, speed: 65, alt: 900 });
    fly(s, 60, { lever: 0.15, fwd: -0.3 });
    expect(nacelleOf(s)).toBeGreaterThan(20);
    expect(s.alt).toBeGreaterThan(550);
  });

  it("cruises near its book speed, climbs at its book rate and stops at its ceiling", () => {
    const s = start({ flaps: 0, nacelle: 0, speed: 125, alt: 4572 });
    fly(s, 240, { lever: 0.92 });
    expect(s.speed / KT).toBeGreaterThan(255);
    expect(s.speed / KT).toBeLessThan(277);
    const c = start({ flaps: 0, nacelle: 0, speed: 85, alt: 100 });
    fly(c, 40, { lever: 1, climb: 0.65 });
    expect((c.alt - 100) / 40 * 196.85).toBeGreaterThan(2200);
    expect((c.alt - 100) / 40 * 196.85).toBeLessThan(4300);
    const h = start({ flaps: 0, nacelle: 0, speed: 130, alt: 7400 });
    fly(h, 200, { lever: 1, climb: 1 });
    expect(h.alt).toBeLessThan(7650);
  });

  it("keeps its rotors up on the ground (forward, the blades would hit it)", () => {
    const s = start({ alt: 0, onGround: true, flaps: 0, nacelle: 90 });
    fly(s, 20, { lever: 0.4 });
    expect(nacelleOf(s)).toBeGreaterThanOrEqual(74.9);
    expect(s.flaps).toBe(2);
  });

  it("turns with its wings as a playne: banked, the way the stick says", () => {
    const s = start({ flaps: 0, nacelle: 0, speed: 110, alt: 1500 });
    fly(s, 10, { turn: 1, lever: 0.8 });
    expect(s.bank).toBeGreaterThan(50);
    expect(s.heading).toBeGreaterThan(150);
    expect(wingPerf(v22).vmo / KT).toBeCloseTo(280, 0);
  });
});
