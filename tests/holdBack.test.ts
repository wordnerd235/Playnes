// The first thing anyone tries: full power, stick held back, and wait. Then let go. (Owner, 29 Dec 2026: the
// Blackbird hung at 52,800 ft for good. No playne may do that.)
import { writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { AIRCRAFT, NEW_AIRCRAFT, isHelicopter } from "../src/data/aircraft.ts";
import { computeCommands, createMemory, type Guidance } from "../src/sim/assist.ts";
import { createState, indicated, perfFor, speedOfSound, stallSpeed, step } from "../src/sim/physics.ts";

const KT = 0.514444, FT = 0.3048, dt = 1 / 20, lines: string[] = [];
const g = { targetHeading: null, targetVs: 0, targetSpeed: null, agl: 9999, runwayAgl: null, landing: false, autoFlare: false, groundHeading: null, wantRotate: false, autoRotate: false, powerGlide: true } as Guidance;
const all = [...new Map([...AIRCRAFT, ...NEW_AIRCRAFT].map((a) => [a.id, a])).values()].filter((a) => !isHelicopter(a) && !a.tiltrotor);

describe("full power, stick held back", () => {
  for (const ac of all) it(`${ac.id} climbs to near its ceiling, keeps its speed, and lowers its nose when let go`, () => {
    const p = perfFor(ac), s = createState({ lat: 36, lon: -82, alt: 600, heading: 90, speed: p.vclimb, onGround: false, gearDown: false }), mem = createMemory();
    s.throttle = 1;
    let slowest = 9e9, top = 0, topAt = 0;
    const run = (secs: number, pitch: number, from: number) => {
      for (let t = 0; t < secs; t += dt) {
        step(s, computeCommands(2, { roll: 0, pitch, throttle: 1, brake: 0 }, g, s, p, mem, dt), p, { groundHeight: 0 }, dt);
        if (from + t > 60) slowest = Math.min(slowest, indicated(s.speed, s.alt) / stallSpeed(p, 0));
        if (s.alt > top + 30) { top = s.alt; topAt = from + t; }
      }
    };
    run(3600, 1, 0);
    const held = `${Math.round(top / FT)} ft of ${ac.ceilingFt} in ${(topAt / 60).toFixed(0)} min, M${(s.speed / speedOfSound(s.alt)).toFixed(2)} ${Math.round(indicated(s.speed, s.alt) / KT)} kt (climb ${ac.vclimb}), slowest ${slowest.toFixed(2)} x stall`;
    run(120, 0, 3600);
    lines.push(`${ac.id.padEnd(15)} ${held} | let go: vs ${Math.round((s.vs / FT) * 60)} ft/min nose ${s.pitch.toFixed(1)} ${Math.round(indicated(s.speed, s.alt) / KT)} kt`);
    if (process.env.CLIMB_LOG) writeFileSync(process.env.CLIMB_LOG, lines.join("\n") + "\n");
    expect(top / FT).toBeGreaterThan(ac.ceilingFt * 0.88);
    expect(slowest).toBeGreaterThan(1.25);
    expect(Math.abs(s.vs)).toBeLessThan(2);
  });
});
