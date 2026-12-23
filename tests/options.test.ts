import { afterEach, describe, expect, it } from "vitest";
import { AIRCRAFT, CHINOOK_PERF } from "../src/data/aircraft.ts";
import { computeCommands, createMemory, type Guidance } from "../src/sim/assist.ts";
import { heliVelocity, stepHeli } from "../src/sim/heli.ts";
import { createState, densityRatio, perfFor, setAirTemp, speedOfSound, step, warmAirRatio, type AirTemp, type Commands } from "../src/sim/physics.ts";

// The three options of 24 Dec 2026: weight in the controls, cold and hot days, the Chinook's rotor air.
const DT = 1 / 60, FT = 0.3048;
const WINGS = AIRCRAFT.filter((a) => a.kind !== "helicopter");
const cmd = (o: Partial<Commands>): Commands => ({ targetBank: 0, targetVs: 0, throttle: 0.6, brake: 0, rotate: false, groundHeading: null, ...o });
const by = (id: string) => AIRCRAFT.find((a) => a.id === id)!;
const flying = (id: string) => createState({ lat: 0, lon: 0, alt: 1500, heading: 0, onGround: false, flaps: 0, gearDown: false, speed: perfFor(by(id)).vclimb * 1.15, throttle: 0.6 });
afterEach(() => setAirTemp("normal"));

describe("weight in the controls", () => {
  /** Seconds to 90% of a bank, how far past it swings, and the biggest change of roll speed in a frame. */
  const roll = (id: string, heavy: boolean) => {
    const p = perfFor(by(id)), s = flying(id);
    let t90 = 0, most = 0, last = 0, jerk = 0;
    for (let t = 0; t < 8; t += DT) {
      const b = s.bank;
      step(s, cmd({ targetBank: 40 }), p, { groundHeight: 0, heavy }, DT);
      const v = (s.bank - b) / DT;
      jerk = Math.max(jerk, Math.abs(v - last)); last = v;
      most = Math.max(most, s.bank);
      if (!t90 && s.bank > 36) t90 = t;
    }
    return { t90, past: most - 40, jerk, end: s.bank };
  };
  it("starts and stops gently, a big jet slower than a small playne, and never swings past", () => {
    const rows = WINGS.map((a) => ({ id: a.id, on: roll(a.id, true), off: roll(a.id, false) }));
    for (const r of rows) {
      expect(r.on.past, r.id).toBeLessThan(0.6);
      expect(Math.abs(r.on.end - 40), r.id).toBeLessThan(0.3);
      expect(r.on.t90, r.id).toBeGreaterThan(r.off.t90);
      expect(r.on.t90 - r.off.t90, r.id).toBeLessThan(1);
      expect(r.on.jerk, r.id).toBeLessThan(r.off.jerk * 0.35);
    }
    const late = (id: string) => { const r = rows.find((x) => x.id === id)!; return r.on.t90 - r.off.t90; };
    expect(late("global8000")).toBeGreaterThan(late("c172") * 1.8);
    expect(late("f16")).toBeLessThan(0.2);
  });
  it("the climb angle builds the same way, and level flight and long approaches stay steady", () => {
    for (const a of WINGS) {
      const p = perfFor(a), s = flying(a.id), mem = createMemory();
      const g: Guidance = { heavy: true, targetHeading: 60, targetVs: 0, targetSpeed: p.vclimb * 1.15, agl: 1500, runwayAgl: null, landing: false, autoFlare: false, groundHeading: null, wantRotate: false, autoRotate: false };
      for (let t = 0; t < 150; t += DT) step(s, computeCommands(1, { roll: 0, pitch: 0, throttle: null, brake: 0 }, g, s, p, mem, DT), p, { groundHeight: 0, heavy: true }, DT);
      expect(Math.abs(s.heading - 60), a.id).toBeLessThan(1.5);
      expect(Math.abs(s.bank), a.id).toBeLessThan(1);
      expect(Math.abs(s.vs), a.id).toBeLessThan(0.3);
    }
  });
  it("with real controls the full roll rate is still there, and it stops soon after letting go", () => {
    for (const id of ["c172", "global8000", "f16"]) {
      const p = perfFor(by(id)), s = flying(id), mem = createMemory();
      const g: Guidance = { heavy: true, maxBank: 80, targetHeading: null, targetVs: 0, targetSpeed: null, agl: 1500, runwayAgl: null, landing: false, autoFlare: false, groundHeading: null, wantRotate: false, autoRotate: false };
      let fastest = 0, atRelease = 0;
      const tHold = 45 / Math.min(p.rollRate, 120);
      for (let t = 0; t < tHold + 3; t += DT) {
        if (t < tHold) atRelease = s.bank;
        step(s, computeCommands(3, { roll: t < tHold ? 1 : 0, pitch: 0, throttle: 0.6, brake: 0 }, g, s, p, mem, DT), p, { groundHeight: 0, heavy: true }, DT);
        fastest = Math.max(fastest, s.rollV ?? 0);
      }
      expect(fastest, id).toBeGreaterThan(Math.min(p.rollRate, 120) * 0.85);
      expect(s.bank - atRelease, id).toBeLessThan(20);
      expect(Math.abs(s.rollV ?? 0), id).toBeLessThan(0.5);
    }
  });
});

describe("cold and hot days", () => {
  const takeoff = (id: string, t: AirTemp, elevFt = 0) => {
    setAirTemp(t);
    const p = perfFor(by(id)), h = elevFt * FT, s = createState({ lat: 0, lon: 0, alt: h, heading: 0, flaps: 1, throttle: 1 });
    const mem = createMemory(), g: Guidance = { targetHeading: null, targetVs: 0, targetSpeed: null, agl: 1000, runwayAgl: null, landing: false, autoFlare: false, groundHeading: 0, wantRotate: true, autoRotate: false };
    let d = 0;
    for (let k = 0; k < 200 && s.alt < h + 50 * FT; k += DT) { step(s, computeCommands(2, { roll: 0, pitch: 1, throttle: 1, brake: 0 }, g, s, p, mem, DT), p, { groundHeight: h }, DT); d += s.speed * DT; }
    return d / FT;
  };
  it("hot air is thinner and carries sound faster; the standard day is as it was", () => {
    setAirTemp("hot");
    expect(warmAirRatio(0)).toBeCloseTo(0.935, 2);
    expect(speedOfSound(0)).toBeGreaterThan(350);
    setAirTemp("normal");
    expect(densityRatio(0)).toBe(1);
    expect(speedOfSound(0)).toBeCloseTo(340.3, 0);
  });
  it("the Cessna's takeoff at 95 F is about 15% longer (its handbook: 1,630 to 1,880 ft), shorter in the cold", () => {
    const n = takeoff("c172", "normal"), hot = takeoff("c172", "hot"), cold = takeoff("c172", "cold");
    expect(hot / n).toBeGreaterThan(1.1);
    expect(hot / n).toBeLessThan(1.25);
    expect(cold / n).toBeLessThan(0.92);
    for (const a of WINGS) {
      expect(takeoff(a.id, "hot") / takeoff(a.id, "normal"), a.id).toBeGreaterThan(1.05);
      expect(takeoff(a.id, "hot", 5434), `${a.id} at Denver`).toBeLessThan(12000);
    }
  });
  it("the book's calibration doesn't change with the weather", () => {
    const n = perfFor(by("g650er"));
    setAirTemp("hot");
    expect(perfFor(by("g650er"))).toEqual(n);
  });
});

describe("the Chinook's rotor air", () => {
  const fly = (o: { alt: number; vs?: number; fwd?: number }, inp: (t: number) => { collective: number; fwd: number }, seconds: number, env: { air: boolean; cushion?: boolean; thin?: number }) => {
    const s = createState({ lat: 0, lon: 0, alt: o.alt, heading: 0, onGround: false, vs: o.vs ?? 0, speed: o.fwd ?? 0 });
    heliVelocity(s).fwd = o.fwd ?? 0;
    const ev: { type: string; sinkFpm?: number }[] = [];
    let lowest = 0;
    for (let t = 0; t < seconds; t += 0.02) { ev.push(...stepHeli(s, { turn: 0, ...inp(t) }, CHINOOK_PERF, { groundHeight: 0, cushion: env.cushion ?? false, air: env.air, thin: env.thin }, 0.02)); lowest = Math.min(lowest, s.vs); }
    return { s, ev, lowest };
  };
  it("floats up from a low hover, and not from a high one", () => {
    expect(fly({ alt: 3 }, () => ({ collective: 0.5, fwd: 0 }), 10, { air: true }).s.alt).toBeGreaterThan(7);
    expect(fly({ alt: 100 }, () => ({ collective: 0.5, fwd: 0 }), 10, { air: true }).s.alt).toBeCloseTo(100, 0);
    expect(fly({ alt: 3 }, () => ({ collective: 0.5, fwd: 0 }), 10, { air: false }).s.alt).toBeCloseTo(3, 1);
  });
  it("climbs by itself once it moves, and still lands", () => {
    expect(fly({ alt: 100, fwd: 28 }, () => ({ collective: 0.5, fwd: 0 }), 10, { air: true }).s.alt).toBeGreaterThan(110);
    const l = fly({ alt: 20 }, () => ({ collective: 0.25, fwd: 0 }), 40, { air: true, cushion: true });
    expect(l.s.onGround).toBe(true);
  });
  it("sinks into its own downwash straight down and fast; full lever doesn't stop it, flying forward does", () => {
    const down = (t: number) => ({ collective: t < 6 ? 0 : 1, fwd: 0 });
    const stuck = fly({ alt: 600 }, down, 14, { air: true });
    expect(stuck.ev.filter((e) => e.type === "settling").length).toBe(1);
    expect(stuck.s.vs).toBeLessThan(-6);
    expect(fly({ alt: 600 }, down, 14, { air: false }).s.vs).toBeGreaterThan(5);
    expect(fly({ alt: 600 }, (t) => ({ ...down(t), fwd: t < 6 ? 0 : 1 }), 16, { air: true }).s.vs).toBeGreaterThan(3);
    // A slow descent, or one with speed, is safe.
    expect(fly({ alt: 600 }, () => ({ collective: 0.3, fwd: 0 }), 20, { air: true }).ev.length).toBe(0);
    expect(fly({ alt: 600, fwd: 25 }, () => ({ collective: 0, fwd: 0 }), 20, { air: true }).ev.length).toBe(0);
  });
  it("with crashes off the co-pilot still catches it before the ground", () => {
    const l = fly({ alt: 300 }, () => ({ collective: 0, fwd: 0 }), 60, { air: true, cushion: true });
    const touch = l.ev.find((e) => e.type === "touchdown")!;
    expect(touch.sinkFpm).toBeLessThan(400);
  });
  it("climbs less on a hot day", () => {
    const up = (thin: number) => fly({ alt: 100 }, () => ({ collective: 1, fwd: 0 }), 15, { air: false, thin }).s.vs;
    expect(up(0.935)).toBeLessThan(up(1) * 0.9);
  });
});
