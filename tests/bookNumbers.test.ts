import { describe, expect, it } from "vitest";
import { AIRCRAFT, type AircraftDef } from "../src/data/aircraft.ts";
import { computeCommands, createMemory, type Guidance } from "../src/sim/assist.ts";
import { DEG, KT } from "../src/sim/geo.ts";
import { createState, densityRatio, G, indicated, perfFor, stallSpeed, step, type Commands } from "../src/sim/physics.ts";

// The flight model against the makers' published numbers (owner, 23 Dec 2026: "Fix all the physics issues").
const DT = 1 / 60, FT = 0.3048;
const WINGS = AIRCRAFT.filter((a) => a.kind !== "helicopter");
const cmd = (o: Partial<Commands>): Commands => ({ targetBank: 0, targetVs: 0, throttle: 0, brake: 0, rotate: false, groundHeading: null, ...o });
const mem = createMemory();
const guide = (o: Partial<Guidance>): Guidance => ({ targetHeading: null, targetVs: 0, targetSpeed: null, agl: 1000, runwayAgl: null, landing: false, autoFlare: false, groundHeading: null, wantRotate: false, autoRotate: false, ...o });
const by = (id: string) => AIRCRAFT.find((a) => a.id === id)!;

/** Full power from standing still and the stick back, as the game flies it: the length of the roll and the distance to 50 ft up, feet. */
function takeoff(ac: AircraftDef, elevFt = 0, push?: number) {
  const p = perfFor(ac), h = elevFt * FT;
  if (push) p.takeoffPush = push;
  const s = createState({ lat: 0, lon: 0, alt: h, heading: 0, flaps: 1, throttle: 1 });
  const m = createMemory(), g = guide({ groundHeading: 0, wantRotate: true });
  let d = 0, roll = 0, ias = 0;
  for (let t = 0; t < 150; t += DT) {
    const e = step(s, computeCommands(2, { roll: 0, pitch: 1, throttle: 1, brake: 0 }, g, s, p, m, DT), p, { groundHeight: h }, DT);
    d += s.speed * DT;
    if (e.some((x) => x.type === "liftoff")) { roll = d; ias = indicated(s.speed, s.alt); }
    if (s.alt > h + 50 * FT) break;
  }
  return { roll: roll / FT, over50: d / FT, liftoffKt: ias / KT };
}

/** From 50 ft over the threshold at approach speed: a small flare, then full brakes (and spoilers), no reversers. */
function landing(ac: AircraftDef, brake = 1, reverse = false) {
  const p = perfFor(ac);
  const s = createState({ lat: 0, lon: 0, alt: 50 * FT, heading: 0, onGround: false, flaps: 3, speed: p.vapp, gamma: -3 });
  let d = 0, air = 0;
  for (let t = 0; t < 150 && (!s.onGround || s.speed > 0.5); t += DT) {
    if (s.onGround && !air) air = d;
    step(s, s.onGround ? cmd({ brake, spoilers: 1, reverse }) : cmd({ targetVs: s.alt < 6 ? -1.2 : -p.vapp * Math.sin(3.5 * DEG) }), p, { groundHeight: 0 }, DT);
    d += s.speed * DT;
  }
  return { air: air / FT, roll: (d - air) / FT, total: d / FT };
}

/**
 * Jets' published takeoff distances allow for an engine failing at the worst moment; with all of them running
 * it takes about four fifths. Propeller playnes' are with the engine running.
 */
const allEngines = (ac: AircraftDef) => ac.takeoffFt! * (ac.kind === "jet" ? 0.8 : 1);

describe("the book's numbers", () => {
  it("takes off in the published distance", () => {
    const rows = WINGS.filter((a) => a.takeoffFt).map((ac) => {
      const t = takeoff(ac), want = allEngines(ac);
      let lo = 0.3, hi = 2;
      for (let i = 0; i < 18; i++) { const m = (lo + hi) / 2; if (takeoff(ac, 0, m).over50 > want) lo = m; else hi = m; }
      return { id: ac.id, over50: t.over50, roll: t.roll, want, push: lo };
    });
    console.log(rows.map((r) => `${r.id}: roll ${r.roll.toFixed(0)}, over 50 ft ${r.over50.toFixed(0)} (want ${r.want.toFixed(0)}: takeoffPush ${r.push.toFixed(2)})`).join("\n"));
    for (const r of rows) expect(Math.abs(r.over50 / r.want - 1), r.id).toBeLessThan(0.05);
  });

  it("lands in about the published distance", () => {
    const rows = WINGS.map((ac) => ({ ac, l: landing(ac), n: landing(ac, 0.6, true) }));
    console.log(rows.map(({ ac, l, n }) => `${ac.id}: ${l.total.toFixed(0)} ft (air ${l.air.toFixed(0)}, roll ${l.roll.toFixed(0)}), book ${ac.landingFt ?? "-"}; as flown ${n.total.toFixed(0)}`).join("\n"));
    for (const { ac, l } of rows) if (ac.landingFt) expect(Math.abs(l.total / ac.landingFt - 1), ac.id).toBeLessThan(0.35);
    // (The makers' weights and approach speeds differ from the game's: right on average, not one by one.)
    const all = rows.filter((x) => x.ac.landingFt).map((x) => x.l.total / x.ac.landingFt!);
    expect(Math.abs(all.reduce((a, b) => a + b, 0) / all.length - 1)).toBeLessThan(0.08);
  });

  it("lifts off at the same indicated speed at Aspen as at the sea, after a longer roll", () => {
    for (const ac of WINGS) {
      const sea = takeoff(ac), high = takeoff(ac, 7820);
      expect(Math.abs(high.liftoffKt - sea.liftoffKt), ac.id).toBeLessThan(10);
      expect(high.roll / sea.roll, ac.id).toBeGreaterThan(1.3);
      expect(high.over50, ac.id).toBeLessThan(8000);
    }
    console.log("Aspen: " + WINGS.map((a) => `${a.id} ${takeoff(a, 7820).over50.toFixed(0)}`).join(", "));
  });

  it("PC-12 and PC-24 stall at the maker's speeds", () => {
    const kt = (id: string) => [0, 1, 3].map((f) => Math.round(stallSpeed(perfFor(by(id)), f) / KT));
    expect(kt("pc12")).toEqual([92, 78, 67]);
    expect(kt("pc24")).toEqual([104, 91, 83]);
  });

  it("climbs away with the wheels and flaps coming up, and comes in with each flap setting, without sinking", () => {
    for (const ac of WINGS) {
      const p = perfFor(ac), s = createState({ lat: 0, lon: 0, alt: 0, heading: 0, flaps: 1, throttle: 1 });
      let off = -1, top = 0;
      for (let t = 0; t < 120 && (off < 0 || t < off + 40); t += DT) {
        if (off >= 0) { if (t > off + 6) s.gearDown = false; if (t > off + 12) s.flaps = 0; }
        const e = step(s, computeCommands(1, { roll: 0, pitch: 0, throttle: 1, brake: 0 }, guide({ targetVs: p.climbMax * 0.7, targetSpeed: s.onGround ? null : p.vclimb, wantRotate: true, autoRotate: true }), s, p, mem, DT), p, { groundHeight: 0 }, DT);
        if (e.some((x) => x.type === "liftoff")) off = t;
        expect(e.some((x) => x.type === "touchdown"), ac.id).toBe(false);
        expect(s.alt, ac.id).toBeGreaterThan(top - 1);
        top = Math.max(top, s.alt);
      }
      expect(top, ac.id).toBeGreaterThan(60);
      for (const [flaps, kt] of [[1, 12], [2, 12], [3, 0]]) {
        const a = createState({ lat: 0, lon: 0, alt: 500, heading: 0, onGround: false, flaps, speed: (p.vapp + kt * KT) / Math.sqrt(densityRatio(500)), throttle: 0.5 });
        for (let t = 0; t < 30; t += DT) step(a, computeCommands(1, { roll: 0, pitch: 0, throttle: null, brake: 0 }, guide({ targetSpeed: p.vapp + kt * KT }), a, p, mem, DT), p, { groundHeight: 0 }, DT);
        expect(Math.abs(a.alt - 500), `${ac.id} flaps ${flaps}`).toBeLessThan(12);
      }
    }
  });

  /** Power off: height given up for distance at a steady speed. */
  const glide = (id: string, kt: number) => {
    const p = perfFor(by(id)), v = kt * KT;
    const e = (p.dragK + p.windmillK) * v * v + p.inducedK / (v * v);
    return G / e;
  };
  it("the Cessna glides best at 68 knots, 9 to 1", () => {
    const speeds = Array.from({ length: 60 }, (_, i) => 50 + i), best = speeds.reduce((a, b) => (glide("c172", b) > glide("c172", a) ? b : a));
    expect(Math.abs(best - 68)).toBeLessThanOrEqual(2);
    expect(glide("c172", best)).toBeGreaterThan(8.5);
    expect(glide("c172", best)).toBeLessThan(9.5);
  });

  /** The fastest turn it can keep up, level and without slowing, at full power: degrees a second. */
  const sustained = (altFt: number) => {
    const p = perfFor(by("f16")), h = altFt * FT;
    let best = { rate: 0, kt: 0, n: 0 };
    for (let kt = 200; kt < 700; kt += 10) for (let n = 1.5; n <= 9; n += 0.1) {
      const bank = Math.acos(1 / n) / DEG, speed = (kt * KT) / Math.sqrt(densityRatio(h));
      const s = createState({ lat: 0, lon: 0, alt: h, heading: 0, onGround: false, flaps: 0, gearDown: false, speed, bank, throttle: 1 });
      if (kt * KT < stallSpeed(p, 0) * Math.sqrt(n) * 1.2) break;
      s.load = n;
      step(s, cmd({ throttle: 1, targetBank: bank }), p, { groundHeight: -1e5 }, DT);
      const rate = s.heading > 180 ? 0 : s.heading / DT;
      if (s.speed >= speed && rate > best.rate) best = { rate, kt, n };
    }
    return best;
  };
  it("the F-16 holds about 19 degrees a second near the sea and 14 at 15,000 ft", () => {
    const low = sustained(0), high = sustained(15000), p = perfFor(by("f16"));
    console.log("F-16", low, high, "thrust/weight standing", (p.accel * 0.62) / G);
    expect(Math.abs(low.rate - 19.5)).toBeLessThan(1.5);
    expect(Math.abs(high.rate - 14)).toBeLessThan(1.5);
    expect((p.accel * 0.62) / G).toBeGreaterThan(1);
    expect((p.accel * 0.62) / G).toBeLessThan(1.2);
  });
});
