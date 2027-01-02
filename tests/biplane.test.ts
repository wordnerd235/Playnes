// The stunt biplane flies like a Pitts S-2B (figures and where they come from: docs/HANDOFF.md, "Stunt biplane"), and does what
// people try first: stick held back, all the stunts, a spin let go of, a landing without a flare.
import { describe, expect, it } from "vitest";
import { BIPLANE_G, BIPLANE_VNE, noseOf, SIT, stepBiplane, type StuntEnv, type StuntInput } from "../src/sim/biplane.ts";
import { FIGURES, FigurePilot, type FigureId } from "../src/sim/figures.ts";
import { Airshow, medalFor, SHOW, StuntWatcher } from "../src/game/stunts.ts";
import { createState, type FlightState } from "../src/sim/physics.ts";
import { axesOf, dot } from "../src/sim/axes.ts";
import { lerpState } from "../src/net/session.ts";

const KT = 0.514444, FT = 0.3048, DT = 1 / 60;
const IN: StuntInput = { roll: 0, pitch: 0, rudder: 0, throttle: 1, brake: 0 };
const EASY: StuntEnv = { groundHeight: 0, guard: true }, REAL: StuntEnv = { groundHeight: 0, stays: true, realism: true, realStall: true };
const parked = () => { const s = createState({ lat: 36, lon: -82, alt: 0, heading: 90, flaps: 0 }); s.pitch = 0; return s; };
const up = (ft: number, kt: number) => createState({ lat: 36, lon: -82, alt: ft * FT, heading: 90, pitch: -SIT, speed: kt * KT, onGround: false, flaps: 0, throttle: 1 });
function fly(s: FlightState, secs: number, c: Partial<StuntInput> | ((t: number) => Partial<StuntInput>), env = EASY, each?: (t: number) => boolean | void): string[] {
  const log: string[] = [];
  for (let t = 0; t < secs; t += DT) {
    for (const e of stepBiplane(s, { ...IN, ...(typeof c === "function" ? c(t) : c) }, env, DT)) log.push(e.type);
    if (each?.(t)) break;
  }
  return log;
}

describe("the stunt biplane", () => {
  it("takes off in about 550 feet and climbs at about 2,700 feet a minute", () => {
    const s = parked();
    let roll = 0, off = 0;
    fly(s, 20, { pitch: 0.35 }, EASY, (t) => { if (s.onGround) roll += s.speed * DT; else off ||= t; return !s.onGround && t > off + 1; });
    expect(roll / FT).toBeGreaterThan(280);
    expect(roll / FT).toBeLessThan(900);
    const c = up(500, 90), was = c.alt;
    fly(c, 60, (_) => ({ pitch: 0.4 }));
    expect((c.alt - was) / FT).toBeGreaterThan(2000);
    expect((c.alt - was) / FT).toBeLessThan(3000);
  });

  it("flies level hands off at 140 knots or so, and never past 184", () => {
    const s = up(3000, 120);
    fly(s, 90, { throttle: 0.75 });
    expect(Math.abs(s.alt - 3000 * FT)).toBeLessThan(20);
    expect(s.speed / KT).toBeGreaterThan(125);
    expect(s.speed / KT).toBeLessThan(160);
    const d = up(9000, 160);
    let most = 0;
    fly(d, 25, { pitch: -0.4 }, EASY, () => { most = Math.max(most, d.speed / KT); });
    expect(most).toBeLessThan(BIPLANE_VNE + 3);
  });

  it("stick held back from the start, or partway, for three minutes: it never hangs in the air or falls out of it", () => {
    for (const pitch of [0.15, 0.3, 0.5, 0.75, 1]) {
      const s = parked();
      let slow = 999;
      const log = fly(s, 180, { pitch }, EASY, (t) => { if (!s.onGround && t > 12) slow = Math.min(slow, s.speed / KT); });
      expect(log.filter((e) => e === "crash" || e === "spin"), String(pitch)).toEqual([]);
      expect(slow, String(pitch)).toBeGreaterThan(53);
      expect(s.alt / FT, String(pitch)).toBeGreaterThan(1500);
    }
  });

  it("half stick banks it for a turn and holds height; all the way over rolls it round, 240 degrees a second", () => {
    const s = up(3000, 130);
    fly(s, 15, { roll: 0.5 });
    expect(Math.abs(noseOf(s).bank)).toBeGreaterThan(35);
    expect(Math.abs(noseOf(s).bank)).toBeLessThan(60);
    expect(Math.abs(s.alt - 3000 * FT)).toBeLessThan(25);
    const r = up(3000, 150);
    let t360 = 0, was = 0, sum = 0;
    fly(r, 6, { roll: 1 }, REAL, (t) => { const b = noseOf(r).bank; sum += Math.abs(((b - was + 540) % 360) - 180); was = b; if (sum >= 360) { t360 = t; return true; } });
    expect(t360).toBeGreaterThan(1.2);
    expect(t360).toBeLessThan(2.6);
  });

  it("the right rudder pedal and the stick to the right both go right", () => {
    const a = up(3000, 120), b = up(3000, 120);
    fly(a, 6, { roll: 0.4 });
    fly(b, 1.2, { rudder: 1 });
    expect(noseOf(a).heading).toBeGreaterThan(95);
    expect(noseOf(b).heading).toBeGreaterThan(91);
  });

  it.each(FIGURES.map((f) => f.id))("%s: flown by the co-pilot, it is that stunt and nothing else, with three stars, inside what the playne can take", (id: FigureId) => {
    for (const env of [EASY, REAL]) {
      const s = up(4000, 120), w = new StuntWatcher(), pilot = new FigurePilot(id, s), got: string[] = [];
      let most = 0, least = 0, k = 0;
      for (let t = 0; t < 60; t += DT) {
        const c = k ? null : pilot.next(DT);
        if (!k && !c) k = t;
        const ev = stepBiplane(s, c ?? IN, { ...env, stays: true }, DT), d = w.update(s, ev, DT);
        if (d) got.push(`${d.id} ${d.stars}`);
        most = Math.max(most, s.air!.g);
        least = Math.min(least, s.air!.g);
        if (k && t > k + 4) break;
      }
      expect(got).toEqual([`${id} 3`]);
      expect(most).toBeLessThan(BIPLANE_G.up + 0.2);
      expect(least).toBeGreaterThan(-BIPLANE_G.down - 0.2);
      expect(s.alt / FT).toBeGreaterThan(2000);
    }
  });

  it("a spin: let go of everything and it flies again by itself", () => {
    const s = up(6000, 60);
    let turns = 0;
    fly(s, 10, { pitch: 1, rudder: 1, throttle: 0 }, EASY, () => { turns = Math.max(turns, s.air!.turns); });
    expect(turns).toBeGreaterThan(1.5);
    const was = s.alt;
    fly(s, 12, { throttle: 0.5 });
    expect(Math.abs(noseOf(s).bank)).toBeLessThan(10);
    expect(Math.abs(s.vs)).toBeLessThan(6);
    expect((was - s.alt) / FT).toBeLessThan(1500);
  });

  it("easy controls pull it out of a dive at the ground", () => {
    for (const nose of [-30, -60, -85]) {
      const s = up(3500, 130);
      s.pitch = nose - SIT;
      s.gamma = nose;
      const log = fly(s, 30, { pitch: -1 });
      expect(log.includes("crash"), String(nose)).toBe(false);
      expect(s.onGround, String(nose)).toBe(false);
    }
  });

  it("easy controls: the stick and pedals jammed in any corner never fly it into the ground", () => {
    for (const roll of [-1, 0, 0.5]) for (const pitch of [-1, 0.6, 1]) for (const rudder of [0, 1]) for (const ft of [1000, 3000]) {
      const s = up(ft, 110);
      let hard = 0;
      for (let t = 0; t < 45; t += 1 / 30) for (const e of stepBiplane(s, { ...IN, roll, pitch, rudder }, EASY, 1 / 30)) if (e.type === "touchdown") hard = Math.max(hard, e.sinkFpm);
      expect(hard, [roll, pitch, rudder, ft].join()).toBeLessThan(1000);
    }
  });

  it("lands on its three wheels: gently with a little back stick, and without a flare at all it still isn't a crash", () => {
    for (const [pitch, hardest] of [[0.35, 420], [0, 700]] as const) {
      const s = up(250, 85);
      s.gamma = -5;
      let sink = 0;
      const log = fly(s, 60, () => ({ throttle: 0, pitch: s.alt < 12 ? pitch : 0, brake: s.onGround ? 0.6 : 0 }), EASY, () => { if (!s.onGround) sink = -s.vs; return s.onGround && s.speed < 1; });
      expect(log).not.toContain("crash");
      expect(s.onGround).toBe(true);
      expect((sink / FT) * 60).toBeLessThan(hardest);
    }
  });
});

describe("an airshow", () => {
  it("is scored: different stunts for more, the same one again for half, smoke for a little extra", () => {
    const a = new Airshow();
    const first = a.add({ id: "loop", stars: 3 }, false)!.points, again = a.add({ id: "loop", stars: 3 }, false)!.points, smoke = a.add({ id: "roll", stars: 3 }, true)!.points;
    expect(first).toBeGreaterThan(0);
    expect(again).toBeCloseTo(first / 2, -1);
    expect(smoke).toBeGreaterThan(FIGURES.find((f) => f.id === "roll")!.points);
  });
  it("one good run of every stunt wins gold; a couple of stunts don't", () => {
    const a = new Airshow();
    for (const f of FIGURES) a.add({ id: f.id, stars: 3 }, true);
    expect(medalFor(a.score)).toBe("gold");
    expect(medalFor(150)).toBe(null);
    expect(SHOW.seconds).toBe(180);
  });

  it("a friend sees a loop and a fast roll turn smoothly, with no jump past straight up", () => {
    for (const stick of [{ pitch: 0.9, roll: 0 }, { pitch: 0, roll: 1 }]) {
      const s = up(5000, 140), sent: any[] = [];
      for (let i = 0; i <= 60 * 8; i++) {
        if (i % 6 === 0) sent.push({ hd: s.heading, p: s.pitch, b: s.bank, in: [0, 0, 0], t: i / 60 });
        stepBiplane(s, { ...IN, ...stick }, EASY, 1 / 60);
      }
      let most = 0, last: ReturnType<typeof axesOf> | null = null;
      for (let k = 0; k + 1 < sent.length; k++) for (let j = 0; j < 6; j++) {
        const q = lerpState(sent[k], sent[k + 1], j / 6), a = axesOf(q.hd, q.p, q.b);
        if (last) most = Math.max(most, Math.acos(Math.min(1, dot(a.f, last.f))) * 57.3, Math.acos(Math.min(1, dot(a.u, last.u))) * 57.3);
        last = a;
      }
      expect(most).toBeLessThan(9); // (degrees in a sixtieth of a second; a roll is 240 a second: 4)
    }
  });
});
