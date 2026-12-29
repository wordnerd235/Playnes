// The Blackbird flies like the real one: speeds, heights, times and distances from NASA's papers and the crews' handbook.
import { describe, expect, it } from "vitest";
import { NEW_AIRCRAFT } from "../src/data/aircraft.ts";
import { computeCommands, createMemory, tightestBank, type Guidance } from "../src/sim/assist.ts";
import { BLACKBIRD_BURNER, spikeSlide } from "../src/sim/blackbird.ts";
import { createState, densityRatio, indicated, perfFor, speedOfSound, step, type FlightState } from "../src/sim/physics.ts";

const KT = 0.514444, FT = 0.3048;
const ac = NEW_AIRCRAFT.find((a) => a.id === "sr71")!;
const p = perfFor(ac);
const machOf = (s: FlightState) => s.speed / speedOfSound(s.alt);
const g = (): Guidance => ({ targetHeading: null, targetVs: 0, targetSpeed: null, agl: 20000, runwayAgl: null, landing: false, autoFlare: false, groundHeading: null, wantRotate: true, autoRotate: false, powerGlide: true });

/** Fly with the stick and the lever, as in Free Flight. */
function fly(s: FlightState, secs: number, stick: (t: number) => { roll?: number; pitch?: number; lever: number }, each?: (t: number) => void) {
  const mem = createMemory(), dt = 1 / 30;
  const log: string[] = [];
  for (let t = 0; t < secs; t += dt) {
    const c = stick(t), gd = g();
    gd.maxBank = tightestBank(s, p, 60, c.pitch ?? 0);
    const cmd = computeCommands(2, { roll: c.roll ?? 0, pitch: c.pitch ?? 0, throttle: c.lever, brake: 0 }, gd, s, p, mem, dt);
    for (const e of step(s, cmd, p, { groundHeight: 0 }, dt)) log.push(e.type);
    each?.(t);
  }
  return log;
}
const airborne = (o: Partial<FlightState>) => createState({ lat: 36, lon: -110, alt: 0, heading: 90, onGround: false, gearDown: false, flaps: 0, throttle: 1, aloft: 99, ...o });

describe("the Blackbird", () => {
  it("takes off like the real one: about 210 knots, 20 to 30 seconds and 4,000 to 6,500 feet", () => {
    const s = createState({ lat: 36, lon: -110, alt: 0, heading: 90, flaps: 0 });
    let off = 0, at = 0, kt = 0;
    fly(s, 40, () => ({ lever: 1, pitch: 0.6 }), (t) => { if (!s.onGround && !off) { off = t; at = (s.lon + 110) * 111320 * Math.cos(36 * Math.PI / 180); kt = s.speed / KT; } });
    expect(kt).toBeGreaterThan(205); expect(kt).toBeLessThan(230);
    expect(off).toBeGreaterThan(17); expect(off).toBeLessThan(32);
    expect(at / FT).toBeGreaterThan(3500); expect(at / FT).toBeLessThan(6500);
  });

  it("gets to Mach 3.2 and 80,000 feet with the lever full, and holds them", () => {
    const s = airborne({ alt: 1500, speed: 200 });
    let t80 = 0, t3 = 0;
    fly(s, 1800, () => {
      const ias = indicated(s.speed, s.alt) / KT, m = machOf(s);
      // (Up to 33,000 ft below the speed of sound, faster there, then up at about 430 knots.)
      const want = m > 3.1 ? 330 : s.alt < 9800 && m < 1.3 ? Math.min(400, 0.93 * speedOfSound(s.alt) * Math.sqrt(densityRatio(s.alt)) / KT) : 430;
      const pitch = s.alt > 24400 ? 0 : s.alt > 9800 && m < 1.3 ? 0 : Math.min(1, Math.max(0, 0.3 + (ias - want) / 40));
      return { lever: 1, pitch };
    }, (t) => { if (!t3 && machOf(s) >= 3) t3 = t; if (!t80 && s.alt > 78000 * FT) t80 = t;
    });
    expect(t3).toBeGreaterThan(600); expect(t3).toBeLessThan(1200);
    expect(t80).toBeGreaterThan(700); expect(t80).toBeLessThan(1500);
    expect(machOf(s)).toBeGreaterThan(3.15); expect(machOf(s)).toBeLessThan(3.4);
  });
  it("needs its afterburners to pass the speed of sound, and to stay at Mach 3.2", () => {
    const gain = (ft: number, mach: number, lever: number) => {
      const s = airborne({ alt: ft * FT, speed: mach * speedOfSound(ft * FT), throttle: lever }), v0 = s.speed;
      fly(s, 5, () => ({ lever }));
      return (s.speed - v0) / 5;
    };
    expect(gain(33000, 1.08, BLACKBIRD_BURNER)).toBeLessThan(0.2);
    expect(gain(33000, 1.08, 1)).toBeGreaterThan(0.5);
    expect(gain(80000, 3.2, BLACKBIRD_BURNER)).toBeLessThan(0);
    expect(gain(80000, 3.15, 0.9)).toBeGreaterThan(0);
  });

  it("turns 180 degrees in about 5 minutes at Mach 3.2, at no more than 45 degrees of bank, without losing height", () => {
    const s = airborne({ alt: 80000 * FT, speed: 3.15 * speedOfSound(80000 * FT) });
    let turned = 0, last = s.heading;
    fly(s, 60, () => ({ lever: 1, roll: 1 }), () => { turned += ((s.heading - last + 540) % 360) - 180; last = s.heading; });
    expect(s.bank).toBeGreaterThan(40); expect(s.bank).toBeLessThan(46);
    expect(180 / (turned / 60)).toBeGreaterThan(240); expect(180 / (turned / 60)).toBeLessThan(400);
    expect(s.alt / FT).toBeGreaterThan(79500);
  });

  it("comes back down: power off, below the speed of sound within 8 minutes", () => {
    const s = airborne({ alt: 80000 * FT, speed: 3.2 * speedOfSound(80000 * FT) });
    let t1 = 0;
    fly(s, 500, () => ({ lever: s.alt > 9000 ? 0 : 0.5 }), (t) => { if (!t1 && machOf(s) < 1) t1 = t; });
    expect(t1).toBeGreaterThan(150); expect(t1).toBeLessThan(480);
  });

  it("stops in 4,000 to 6,000 feet with its parachute, which it lets go of at 55 knots", () => {
    const s = createState({ lat: 36, lon: -110, alt: 0, heading: 90, flaps: 0, speed: 155 * KT, throttle: 0 });
    let d = 0, letGo = 0;
    const out: boolean[] = [];
    for (let t = 0; t < 120 && s.speed > 1; t += 1 / 30) {
      for (const e of step(s, { targetBank: 0, targetVs: 0, throttle: 0, brake: 0.6, rotate: false, groundHeading: null, chute: true }, p, { groundHeight: 0 }, 1 / 30)) if (e.type === "chute") { out.push(e.out); if (!e.out) letGo = s.speed / KT; }
      d += s.speed / 30;
    }
    expect(out).toEqual([true, false]);
    expect(letGo).toBeGreaterThan(50); expect(letGo).toBeLessThan(56);
    expect(d / FT).toBeGreaterThan(3800); expect(d / FT).toBeLessThan(6000);
  });

  it("slides its spikes back from Mach 1.6 to Mach 3.2", () => {
    expect(spikeSlide(1.5)).toBe(0); expect(spikeSlide(2.4)).toBeCloseTo(0.5); expect(spikeSlide(3.3)).toBe(1);
  });
});
