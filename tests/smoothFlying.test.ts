import { describe, expect, it } from "vitest";
import { AIRCRAFT } from "../src/data/aircraft.ts";
import { createState, perfFor, step, type Commands } from "../src/sim/physics.ts";

const cmd = (c: Partial<Commands>): Commands => ({ targetBank: 0, targetVs: 0, throttle: 0.6, brake: 0, rotate: false, groundHeading: null, ...c });
const planes = AIRCRAFT.filter((a) => a.kind !== "helicopter");

describe("nothing snaps (owner, 23 Dec 2026)", () => {
  it.each(planes.map((a) => [a.id, a] as const))("%s: moving the flaps in the air turns the nose slowly", (_id, ac) => {
    const p = perfFor(ac);
    const s = createState({ lat: 36, lon: -82, alt: 1500, heading: 0, onGround: false, speed: p.vapp * 1.3, flaps: 0 });
    for (let i = 0; i < 60; i++) step(s, cmd({}), p, { groundHeight: 0 }, 1 / 60);
    let most = 0;
    for (const f of [1, 2, 3, 2, 1, 0]) {
      s.flaps = f;
      for (let i = 0; i < 180; i++) {
        const was = s.pitch;
        step(s, cmd({}), p, { groundHeight: 0 }, 1 / 60);
        most = Math.max(most, Math.abs(s.pitch - was));
      }
    }
    expect(most * 60).toBeLessThan(4); // degrees a second (it was a jump of 0.8 in one frame: 48)
    expect(s.flapsNow).toBe(0);
  });

  it.each(planes.map((a) => [a.id, a] as const))("%s: lifts off without a jump, also up a sloping runway", (_id, ac) => {
    for (const slope of [0, 0.015]) {
      const p = perfFor(ac);
      const s = createState({ lat: 0, lon: 0, alt: 0, heading: 0 });
      let nose = 0, climb = 0, off = 0, down = 0;
      for (let t = 0; t < 60 && (off === 0 || t < off + 6); t += 1 / 60) {
        const ground = s.lat * 111320 * slope, was = { pitch: s.pitch, alt: s.alt, vs: s.onGround ? s.speed * slope : s.vs };
        const ev = step(s, cmd({ throttle: 1, rotate: true, targetVs: p.climbMax * 0.6 }), p, { groundHeight: ground }, 1 / 60);
        if (ev.some((e) => e.type === "liftoff")) off = t;
        if (off && ev.some((e) => e.type === "touchdown")) down++;
        nose = Math.max(nose, Math.abs(s.pitch - was.pitch));
        if (off) climb = Math.max(climb, Math.abs(s.vs - was.vs));
      }
      expect(off).toBeGreaterThan(0);
      expect(down).toBe(0);
      expect(s.alt).toBeGreaterThan(s.lat * 111320 * slope + 5);
      expect(nose * 60).toBeLessThan(ac.kind === "fighter" ? 25 : 12); // degrees a second
      expect(climb).toBeLessThan(ac.kind === "fighter" ? 1.8 : 1.2); // m/s in one frame
    }
  });
});
