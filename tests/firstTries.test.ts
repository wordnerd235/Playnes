// What a newcomer does first, in every playne, flown with the game's own code: never pulls back, pulls back all the
// time, holds the stick in a corner, lands with the power off and the stick back, goes again. (Owner, 29 Dec 2026: the
// Blackbird hung in the air and every F-16 landing crashed: "seems like a pretty easy thing to think to check".)
import { describe, expect, it } from "vitest";
import { stallSpeed } from "../src/sim/physics.ts";
import { AIRCRAFT, airportByCode, free, FT, isHelicopter } from "./freeHarness.ts";

const wings = AIRCRAFT.filter((a) => !isHelicopter(a) && (a.id !== "sr71" || __TEST3__));
const MODES = [["easy", { assistLevel: 2 }], ["real controls", { assistLevel: 2, realControls: true, realStalls: true }]] as const;
type T = Awaited<ReturnType<typeof free>>;

for (const [mode, o] of MODES)
  describe(mode, () => {
    const at = async (id: string, up: number): Promise<T> => {
      const t = await free(id, "CLT", { ...o, crashes: true }), s = t.in.s;
      t.f.setPose({ lat: s.lat, lon: s.lon, alt: s.alt + up, heading: 90, speed: t.in.p.vclimb });
      Object.assign(s, { speed: t.in.p.vclimb, onGround: false, gearDown: s.gearDown && !!AIRCRAFT.find((a) => a.id === id)!.shape.fixedGear, flaps: 0, vs: 0, gamma: 0 });
      return t;
    };
    it.each(wings.map((a) => a.id))("%s: full power and nothing else, or the stick held back from the start: it flies", async (id) => {
      for (const pitch of [0, 1]) {
        const t = await free(id, "CLT", { ...o, crashes: true });
        let slowest = 9;
        await t.run(110, (s) => {
          t.state.throttle = 1;
          t.state.pitch = pitch;
          if (!s.onGround) slowest = Math.min(slowest, t.ias() / stallSpeed(t.in.p, s.flapsNow ?? s.flaps));
        });
        expect([pitch, t.did.crashed, t.in.s.onGround]).toEqual([pitch, [], false]);
        expect(t.agl()).toBeGreaterThan(75);
        // (The biplane with real controls: held right back from the start it zooms up steeply, slows down and mushes on, as a real one would.)
        expect(slowest).toBeGreaterThan(id === "s2b" && mode !== "easy" ? 0.65 : 1);
        t.f.destroy();
      }
    }, 40_000);

    it.each(wings.map((a) => a.id))("%s: lands with the power off and the stick back, the card comes, and it goes again", async (id) => {
      const t = await free(id, "CLT", { ...o, crashes: true });
      t.onFinal(airportByCode("CLT"), 4000);
      let sink = 0;
      await t.run(240, (s) => {
        const near = t.agl() < 12, want = near ? -0.9 : -s.speed * 0.052;
        if (!s.onGround) sink = -s.vs;
        t.state.throttle = s.onGround || near ? 0 : Math.max(0, Math.min(1, 0.35 + (1 - t.ias() / (t.in.p.vapp * 1.05)) * 4));
        t.state.pitch = s.onGround ? 0 : Math.max(-0.6, Math.min(0.6, (want - s.vs) * 0.25));
        t.state.brake = s.onGround ? 1 : 0;
      }, () => t.did.arrived.length + t.did.crashed.length > 0);
      expect([t.did.crashed, t.did.arrived]).toEqual([[], ["CLT"]]);
      expect((sink / FT) * 60).toBeLessThan(400);
      t.f.flyAgainFromHere();
      await t.takeOff(200);
      expect(t.agl()).toBeGreaterThan(199);
      t.f.destroy();
    }, 40_000);

    // (The stunt biplane rolls and loops with the stick there, and with real controls the ground is its pilot's own job: biplane.test.ts.)
    it.each(wings.map((a) => a.id).filter((id) => id !== "s2b" || mode === "easy"))("%s: the stick held hard over and back: no crazy dive, and it flies on when let go", async (id) => {
      const t = await at(id, 1500);
      let nose = 0;
      await t.run(45, (s) => { t.state.throttle = 1; t.state.roll = -1; t.state.pitch = 1; nose = Math.min(nose, s.pitch); });
      expect(t.did.crashed).toEqual([]);
      if (id !== "s2b") expect(nose).toBeGreaterThan(-25);
      await t.run(25, () => { t.state.roll = t.state.pitch = 0; t.state.throttle = 0.7; if (mode !== "easy") { t.state.roll = Math.max(-1, Math.min(1, -t.in.s.bank / 20)); t.state.pitch = 0.5; } });
      expect(t.did.crashed).toEqual([]);
      expect(t.ias()).toBeGreaterThan(stallSpeed(t.in.p, 0) * 0.99);
      if (mode === "easy") expect(Math.abs(t.in.s.vs)).toBeLessThan(3);
      t.f.destroy();
    }, 40_000);
  });
