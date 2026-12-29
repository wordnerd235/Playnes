import { describe, expect, it } from "vitest";
import { AIRCRAFT } from "../src/data/aircraft.ts";
import { squareStick } from "../src/input/pad.ts";
import { computeCommands, createMemory, tightestBank, type Guidance } from "../src/sim/assist.ts";
import { hoopGuidance, sTurnCourse } from "../src/sim/course.ts";
import { angleDiff, bearing, DEG, distance } from "../src/sim/geo.ts";
import { createState, densityRatio, indicated, perfFor, step } from "../src/sim/physics.ts";

const DT = 1 / 60;

/**
 * Fly the flight-school S-turn course like a 5-year-old: hold the stick toward the next hoop
 * when it is off to one side, let go when it is ahead, reacting a little late.
 */
function flyCourse(id: string, slammer = false) {
  const ac = AIRCRAFT.find((a) => a.id === id)!;
  const p = perfFor(ac);
  const alt = 750;
  // As the game flies it: 1.2 x approach speed (indicated), flaps 1, held by the co-pilot.
  const ias = p.vapp * 1.2;
  const speed = ias / Math.sqrt(densityRatio(alt));
  const s = createState({ lat: 36, lon: -82, alt, heading: 40, onGround: false, speed, gearDown: true, flaps: 1 });
  const start = { lat: s.lat, lon: s.lon };
  const hoops = sTurnCourse(start, s.heading, speed, p.rollRate);
  const radius = Math.min(70, Math.max(40, ac.shape.span * 3));
  const mem = createMemory();
  let idx = 0;
  let passed = 0;
  let roll = 0;
  let decideIn = 0;
  for (let t = 0; t < 600 && idx < hoops.length; t += DT) {
    const h = hoops[idx];
    const err = angleDiff(bearing(s, h.pos), s.heading);
    decideIn -= DT;
    if (decideIn <= 0) {
      // Steer harder the further off the hoop is; let go when it's ahead.
      if (slammer) roll = Math.abs(err) > 8 ? Math.sign(err) : 0;
      else roll = Math.abs(err) > 4 ? Math.max(-1, Math.min(1, err / 15)) : 0;
      decideIn = slammer ? 0.3 : 0.2;
    }
    const hg = hoopGuidance(s, s.speed, h, idx > 0 ? hoops[idx - 1] : { pos: start, heading: 40 });
    const g: Guidance = {
      targetHeading: hg.heading, targetVs: 0, targetSpeed: ias, agl: alt, runwayAgl: null, landing: false,
      autoFlare: false, groundHeading: null, wantRotate: false, autoRotate: false, courseBank: hg.bank, maxBank: 30,
    };
    step(s, computeCommands(1, { roll, pitch: 0, throttle: null, brake: 0 }, g, s, p, mem, DT), p, { groundHeight: 0 }, DT);
    const d = distance(h.pos, s);
    const along = d * Math.cos((bearing(h.pos, s) - h.heading) * DEG);
    if (along >= 0) {
      if (Math.hypot(d, s.alt - alt) < radius * 1.2) passed++;
      idx++;
    }
  }
  return { passed, total: hoops.length, iasEnd: indicated(s.speed, s.alt), ias };
}

describe("flight school turning course", () => {
  it("a kid steering toward the hoops gets nearly all of them in every playne", () => {
    const rows: string[] = [];
    for (const ac of AIRCRAFT.filter((a) => !a.tiltrotor)) // (it never flies lessons)
      {
      const r = flyCourse(ac.id);
      rows.push(`${ac.id} ${r.passed}/${r.total}`);
    }
    console.log(rows.join("  "));
    for (const ac of AIRCRAFT.filter((a) => !a.tiltrotor)) // (it never flies lessons)
      { const r = flyCourse(ac.id);
      expect(r.passed, ac.id).toBeGreaterThanOrEqual(r.total - 2);
      // The co-pilot holds the lesson speed (no creeping faster and faster).
      expect(Math.abs(r.iasEnd - r.ias) / r.ias, ac.id).toBeLessThan(0.08);
    }
    console.log(rows.join("  "));
  });

  it("even slamming the stick side to side gets most of the hoops", () => {
    const rows: string[] = [];
    for (const ac of AIRCRAFT.filter((a) => !a.tiltrotor)) // (it never flies lessons)
      {
      const r = flyCourse(ac.id, true);
      rows.push(`${ac.id} ${r.passed}`);
      expect(r.passed, ac.id).toBeGreaterThanOrEqual(10);
    }
    console.log("slammer:", rows.join("  "));
  });
});

describe("the tightest turn", () => {
  /** Seconds for a full circle and the height lost, with the stick pushed as far as it goes, `deg` off to the side. */
  const circle = (id: string, kt: number, deg: number) => {
    const ac = AIRCRAFT.find((a) => a.id === id)!, p = perfFor(ac), alt = 900;
    const s = createState({ lat: 40, lon: -75, alt, heading: 0, onGround: false, speed: (kt * 0.514444) / Math.sqrt(densityRatio(alt)), gearDown: ac.shape.fixedGear, flaps: 0, throttle: 1 });
    const stick = squareStick({ x: Math.cos(deg * DEG), y: Math.sin(deg * DEG) }), mem = createMemory();
    let turned = 0, t = 0, load = 0, low = alt, quarter = 0;
    for (; turned < 360 && t < 200; t += DT) {
      const was = s.heading;
      const g: Guidance = { targetHeading: null, targetVs: 0, targetSpeed: null, agl: alt, runwayAgl: null, landing: false, autoFlare: false, groundHeading: null, wantRotate: false, autoRotate: false, powerGlide: true, maxBank: tightestBank(s, p, 60, stick.y) };
      step(s, computeCommands(2, { roll: stick.x, pitch: stick.y, throttle: 1, brake: 0 }, g, s, p, mem, DT), p, { groundHeight: 0 }, DT);
      turned += angleDiff(s.heading, was);
      if (!quarter && turned >= 90) quarter = t;
      load = Math.max(load, s.load ?? 1);
      low = Math.min(low, s.alt);
    }
    return { t, quarter, load, lost: alt - low };
  };
  it("the F-16 uses its 9 g, also with the stick pulled back a little (was 36 and 109 s), then slows to what it can hold", () => {
    for (const deg of [0, 20, 45]) {
      const c = circle("f16", 450, deg);
      // (At 45 degrees it's also pulling up into a steep climb, which costs it its speed.)
      expect(c.t, `${deg}`).toBeLessThan(deg < 45 ? 26 : 36);
      expect(c.quarter, `${deg}`).toBeLessThan(5.2);
      expect(c.load).toBeGreaterThan(8.5);
      expect(c.load).toBeLessThanOrEqual(9.01);
    }
  });
  it("the jets turn as hard as they may at every angle of the stick, and pulling never loses height", () => {
    for (const ac of AIRCRAFT.filter((a) => a.kind !== "helicopter")) {
      const p = perfFor(ac), slow = (p.vclimb / 0.514444) * 1.15, fast = (p.vmo / 0.514444) * 0.8;
      const side = circle(ac.id, fast, 0);
      if (ac.kind === "jet") expect(side.load, ac.id).toBeGreaterThan(2.4);
      for (const deg of [20, 45]) {
        if (ac.kind !== "fighter") expect(circle(ac.id, fast, deg).t, `${ac.id} ${deg}`).toBeLessThan(side.t * 1.1);
        expect(circle(ac.id, slow, deg).lost, `${ac.id} ${deg}`).toBeLessThan(15);
      }
    }
  });
  it("a slow playne doesn't spin round: no turn is harder than the wing can pull (the F-16 made a circle in 6 s)", () => {
    // (degrees a second: the F-16's best is about 26, a Cessna near its stall about 30.)
    for (const [id, most, quickest] of [["f16", 27, 17], ["c172", 30, 14], ["phenom300", 20, 25], ["global8000", 18, 28]] as const) {
      const ac = AIRCRAFT.find((a) => a.id === id)!, p = perfFor(ac);
      for (const f of [1.05, 1.3, 2, 3]) for (const throttle of [1, 0]) for (const gear of [false, true]) {
        const s = createState({ lat: 40, lon: -75, alt: 3000, heading: 0, onGround: false, speed: (p.vstalls[0] * f) / Math.sqrt(densityRatio(3000)), gearDown: gear || ac.shape.fixedGear, flaps: 0, throttle }), mem = createMemory();
        let turned = 0, t = 0, best = 0;
        for (; turned < 360 && t < 60; t += DT) {
          const was = s.heading;
          const g: Guidance = { targetHeading: null, targetVs: 0, targetSpeed: null, agl: s.alt, runwayAgl: null, landing: false, autoFlare: false, groundHeading: null, wantRotate: false, autoRotate: false, powerGlide: true, maxBank: tightestBank(s, p, 60, 0) };
          step(s, computeCommands(2, { roll: 1, pitch: 0, throttle, brake: 0 }, g, s, p, mem, DT), p, { groundHeight: -1e5 }, DT);
          const d = angleDiff(s.heading, was);
          turned += d;
          best = Math.max(best, d / DT);
        }
        expect(best, `${id} ${f} ${throttle}`).toBeLessThan(most);
        expect(t, `${id} ${f} ${throttle}`).toBeGreaterThan(quickest);
      }
    }
  });
});
