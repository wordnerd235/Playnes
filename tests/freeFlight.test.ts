// Free Flight flown with the game's own FlightSession, without drawing, over made-up flat ground: takeoffs in
// every playne, whole trips, saving and carrying on, crashes, fields, the map's autopilot and the Chinook.
import { describe, expect, it } from "vitest";
import type { FreeSnapshot } from "../src/game/flight.ts";
import { AIRCRAFT, aircraftById, airportByCode, angleDiff, bearing, destination, distance, free, FT, groundAt, isHelicopter, KT, LINES, runwayCoords } from "./freeHarness.ts";

const wings = AIRCRAFT.filter((a) => !isHelicopter(a));

describe("taking off", () => {
  it.each(wings.map((a) => a.id))("%s, from Charlotte", async (id) => {
    const t = await free(id, "CLT");
    expect(t.in.s).toMatchObject({ onGround: true, speed: 0, gearDown: true });
    expect(t.hud.aglFt ?? null).toBeNull();
    await t.takeOff();
    expect(t.agl()).toBeGreaterThan(299);
    expect(t.did.takeoffs).toEqual(["CLT"]);
    expect(t.in.s.gearDown).toBe(!!aircraftById(id).shape.fixedGear);
    expect(Math.abs(angleDiff(t.in.s.heading, t.in.dep.heading))).toBeLessThan(8);
    // The gauges tell the same story.
    expect(t.hud.onGround).toBe(false);
    expect(t.hud.aglFt! * FT).toBeCloseTo(t.agl(), -1);
    expect(t.hud.speedKt * KT).toBeCloseTo(t.ias(), 0);
    expect(t.toasts.some((x) => x.includes("First takeoff from CLT! +10 Wings"))).toBe(true);
    t.f.destroy();
  }, 30_000);

  it("a hot day takes more runway than a cold one", async () => {
    const roll = async (airTemp: "cold" | "hot") => {
      const t = await free("c172", "CLT", { airTemp });
      const from = { ...t.in.s };
      await t.run(120, () => { t.state.throttle = 1; t.state.pitch = t.ias() > t.in.p.vr ? 0.45 : 0; }, () => !t.in.s.onGround);
      t.f.destroy();
      return distance(from, t.in.s);
    };
    const cold = await roll("cold"), hot = await roll("hot");
    expect(hot).toBeGreaterThan(cold * 1.15);
    expect(cold).toBeGreaterThan(80);
  }, 30_000);

  it("says to pull back only once it's fast enough, and once per takeoff", async () => {
    const t = await free("phenom100", "CLT");
    await t.run(60, () => { t.state.throttle = 1; }, () => t.said.includes(LINES.pullToTakeoff.text));
    expect(t.ias()).toBeGreaterThan(t.in.p.vr * 0.99);
    await t.run(5);
    expect(t.said.filter((x) => x === LINES.pullToTakeoff.text)).toHaveLength(1);
    t.f.destroy();
  }, 30_000);
});

describe("a trip", () => {
  for (const id of ["c172", "phenom100", "g700"])
    it(`${id}: lands with the co-pilot's help, stops, and can go again`, async () => {
      const t = await free(id, "TRI", { freeHelp: true, crashes: true });
      await t.takeOff();
      t.f.setNavTarget(airportByCode("CLT"));
      expect(t.in.route!.points.length).toBeGreaterThan(5);
      expect(t.routeShown).toBe(true);
      t.onFinal(airportByCode("CLT"), 6000);
      t.state.throttle = 0.2;
      expect(await t.run(400, () => { if (t.did.landed.length) t.state.throttle = 0; }, () => t.did.arrived.length > 0)).toBe(true);
      expect(t.did.crashed).toEqual([]);
      expect(t.did.landed).toHaveLength(1);
      const l = t.did.landed[0];
      expect([l.airport.code, l.from?.code]).toEqual(["CLT", "TRI"]);
      expect(l.distanceNm).toBeCloseTo(distance(airportByCode("TRI"), airportByCode("CLT")) / 1852, 0);
      expect(l.stars).toBeGreaterThanOrEqual(2);
      // Stopped on the runway, the game waiting on the card, and the trip over.
      expect(t.did.arrived).toEqual(["CLT"]);
      expect(t.f.paused).toBe(true);
      expect(t.in.navTarget).toBeNull();
      expect(t.routeShown).toBe(false);
      const heading = t.in.s.heading;
      t.f.flyAgainFromHere();
      expect(t.f.paused).toBe(false);
      expect(t.in.s).toMatchObject({ onGround: true, speed: 0 });
      expect(Math.abs(angleDiff(t.in.s.heading, heading))).toBeLessThan(10);
      expect(runwayCoords(t.in.dep as never, t.in.s).s).toBeLessThan(100);
      t.f.destroy();
    }, 30_000);

  // (Owner, 29 Dec 2026: the Blackbird paid for a first takeoff on landing, and no card came once it had stopped.)
  for (const [id, code, up] of [["sr71", "CLT", 1.5], ["sr71", "CLT", 9], ["g700", "CLT", 1.5], ["c172", "TRI", 9]] as const)
    it.skipIf(id === "sr71" && !__TEST3__)(`${id}: a skip of ${up} s after touchdown is still the landing: no takeoff bonus, and the card comes`, async () => {
      const t = await free(id, code, { freeHelp: true });
      const left: string[] = [];
      t.f.onTakeoff = (c: string) => (left.push(c), 0);
      t.onFinal(airportByCode(code), 6000);
      t.state.throttle = 0.2;
      await t.run(400, () => {}, () => t.did.landed.length > 0);
      expect(t.did.landed).toHaveLength(1);
      t.state.throttle = 0;
      // Up again a little, and held there for a moment.
      const s = t.in.s, alt = s.alt + 1;
      t.in.leftGround(airportByCode(code));
      t.in.liftoffAt = t.in.time;
      await t.run(up, () => { Object.assign(s, { onGround: false, alt, vs: 0, gamma: 0 }); });
      expect(left).toEqual([]);
      s.vs = -1;
      expect(await t.run(200, () => { t.state.pitch = 0; }, () => t.did.arrived.length > 0)).toBe(true);
      expect(t.did.arrived).toEqual([code]);
      expect(t.did.landed).toHaveLength(1);
      t.f.destroy();
    }, 30_000);

  it.skipIf(!__TEST3__)("the Blackbird landing fast with the nose held up, and a touch-and-go", async () => {
    for (const go of [false, true]) {
      const t = await free("sr71", "CLT");
      const left: string[] = [];
      t.f.onTakeoff = (c: string) => (left.push(c), 0);
      t.onFinal(airportByCode("CLT"), 6000);
      const kt = () => t.ias() / KT, down = () => t.did.landed.length > 0;
      await t.run(120, () => { t.state.throttle = kt() > 230 ? 0 : 0.5; t.state.pitch = t.in.s.alt - (t.in.dep as unknown as { h: number }).h < 12 ? -0.05 : -0.3; }, down);
      expect(kt()).toBeGreaterThan(220);
      const at = t.in.time;
      t.state.throttle = go ? 1 : 0;
      await t.run(go ? 25 : 200, () => { t.state.pitch = go || t.in.time - at < 6 ? 0.6 : 0; }, () => t.did.arrived.length > 0);
      expect([left, t.did.landed.length, t.did.arrived]).toEqual(go ? [["CLT"], 1, []] : [[], 1, ["CLT"]]);
      t.f.destroy();
    }
  }, 30_000);

  it("coming back down right after lifting off isn't a landing", async () => {
    const t = await free("phenom100", "CLT");
    await t.run(90, () => { t.state.throttle = 1; t.state.pitch = t.ias() > t.in.p.vr ? 0.45 : 0; }, () => !t.in.s.onGround);
    await t.run(6, () => { t.state.throttle = 0; t.state.pitch = -0.5; }, () => t.in.s.onGround);
    expect(t.in.s.onGround).toBe(true);
    expect(t.did.landed).toEqual([]);
    t.f.destroy();
  }, 30_000);

  it("the pink line clears behind the playne and isn't planned again while it's followed", async () => {
    for (const id of ["c172", "phenom100", "f16"]) {
      const t = await free(id, "TRI");
      await t.takeOff(200);
      // 25 km out and pointing away from it: a turn, a straight, and a turn onto final.
      const avl = airportByCode("AVL");
      t.f.setPose({ ...destination(avl, 60, 25_000), alt: groundAt(avl) + 900, heading: 60, speed: t.in.p.vclimb * 1.2 });
      t.f.setNavTarget(avl);
      const r = t.in.route!, pts = r.points as { lat: number; lon: number }[], drawn = () => (t.in as unknown as { routeIndex: number }).routeIndex;
      // Steer for a point a little ahead on the line.
      let i = 0;
      const ok = await t.run(1100, (s) => {
        while (i < pts.length - 1 && distance(pts[i], s) < s.speed * (id === "c172" ? 4 : 8)) i++;
        t.state.throttle = 0.6;
        t.state.roll = Math.max(-1, Math.min(1, angleDiff(bearing(s, pts[i]), s.heading) / 25));
      }, () => i >= pts.length - 12);
      expect(ok, id).toBe(true);
      expect(t.in.route, id).toBe(r);
      expect(drawn(), id).toBeGreaterThan(i - 25);
      t.f.destroy();
    }
  }, 30_000);

  it("plans the route again after wandering well off it", async () => {
    const t = await free("phenom100", "TRI");
    await t.takeOff();
    t.f.setNavTarget(airportByCode("CLT"));
    const was = t.in.route;
    await t.run(3, () => { t.state.throttle = 0.7; });
    expect(t.in.route).toBe(was);
    const away = destination(t.in.s, bearing(t.in.s, airportByCode("CLT")) - 90, 40_000);
    Object.assign(t.in.s, away);
    await t.run(3, () => { t.state.throttle = 0.7; });
    expect(t.in.route).not.toBe(was);
    t.f.destroy();
  }, 30_000);
});

describe("saving and carrying on", () => {
  it("comes back in the same place, with its route", async () => {
    const a = await free("phenom100", "TRI");
    expect(a.f.snapshot()).toMatchObject({ onGround: true, airport: "TRI", navTarget: null });
    await a.takeOff(600);
    a.f.setNavTarget(airportByCode("CLT"));
    const save = JSON.parse(JSON.stringify(a.f.snapshot())) as FreeSnapshot;
    a.f.destroy();
    const b = await free("phenom100", "TRI", { resume: save });
    for (const k of ["lat", "lon", "alt", "heading", "speed", "throttle", "flaps", "gearDown", "onGround"] as const) expect(b.in.s[k], k).toEqual(save[k]);
    expect(b.in.navTarget?.code).toBe("CLT");
    expect(b.in.route!.points.length).toBeGreaterThan(5);
    expect(b.routeShown).toBe(true);
    // It flies on: no drop, no takeoff counted again, and the trip still counts from where it began.
    await b.run(20, () => { b.state.throttle = save.throttle * 0.7; });
    expect(b.in.s.alt).toBeGreaterThan(save.alt - 60);
    expect(b.did.takeoffs).toEqual([]);
    expect(b.f.snapshot()!.from).toBe("TRI");
    b.f.destroy();
  }, 30_000);

  it("another map with another sea level: the same height above the airport", async () => {
    const t = await free("c172", "TRI");
    await t.takeOff(500);
    const agl = t.agl(), save = { ...t.f.snapshot()!, worldKind: "cartoon", refHeight: 100, alt: 100 + 500 };
    t.f.destroy();
    const b = await free("c172", "TRI", { resume: save });
    expect(agl).toBeGreaterThan(499);
    expect(b.agl()).toBeGreaterThan(480);
    expect(b.agl()).toBeLessThan(520);
    b.f.destroy();
  }, 30_000);

  it("a save from under the ground comes back above it", async () => {
    const t = await free("c172", "TRI");
    await t.takeOff(400);
    const save = { ...t.f.snapshot()!, alt: -500 };
    t.f.destroy();
    const b = await free("c172", "TRI", { resume: save });
    expect(b.agl()).toBeGreaterThanOrEqual(29);
    b.f.destroy();
  }, 30_000);

  it("nothing to save while crashed", async () => {
    const t = await free("c172", "TRI", { crashes: true });
    await t.takeOff(200);
    await t.run(60, () => { t.state.throttle = 1; t.state.pitch = -1; }, () => t.in.phase === "crashed");
    expect(t.f.snapshot()).toBeNull();
    t.f.destroy();
  }, 30_000);
});

describe("hitting the ground", () => {
  const dive = async (crashes: boolean, noCard = false) => {
    const t = await free("phenom100", "CLT", { crashes, noCard });
    await t.takeOff(400);
    // Away from the airport, wheels up, straight down.
    Object.assign(t.in.s, destination(t.in.s, 90, 12_000));
    await t.run(12, () => { t.state.throttle = 0.6; });
    return t;
  };
  it("crashes on: the crash card, then flying again right there", async () => {
    const t = await dive(true);
    expect(await t.run(90, () => { t.state.pitch = -1; }, () => t.did.crashed.length > 0)).toBe(true);
    expect(t.sounds).toContain("crash");
    expect(t.toasts).toContain("CRASH!");
    expect(t.f.paused).toBe(true);
    const at = { ...t.in.s };
    t.f.startAgainHere();
    t.state.pitch = 0;
    expect(distance(at, t.in.s)).toBeLessThan(5);
    expect(t.agl()).toBeCloseTo(450, -1);
    await t.run(10);
    expect(t.in.phase).toBe("free");
    expect(Math.abs(t.agl() - 450)).toBeLessThan(80);
    expect(t.did.crashed).toHaveLength(1);
    t.f.destroy();
  }, 30_000);
  it("crashes on, no card: back on a runway by itself", async () => {
    const t = await dive(true, true);
    await t.run(90, () => { t.state.pitch = -1; }, () => t.in.phase === "crashed");
    await t.run(6, () => { t.state.pitch = 0; });
    expect(t.in.phase).toBe("free");
    expect(t.in.s).toMatchObject({ onGround: true, speed: 0 });
    t.f.destroy();
  }, 30_000);
  it("crashes off: never crashes, never under the ground", async () => {
    const t = await dive(false);
    let low = Infinity;
    await t.run(60, () => { t.state.pitch = -1; low = Math.min(low, t.agl()); });
    expect(t.did.crashed).toEqual([]);
    expect(t.in.phase).toBe("free");
    expect(low).toBeGreaterThan(-1);
    t.f.destroy();
  }, 30_000);
  it("a building in the way: a crash only with crashes on", async () => {
    for (const crashes of [true, false]) {
      let top: number | null = null;
      const t = await free("c172", "CLT", { crashes, obstacle: () => top });
      await t.takeOff(60);
      top = t.in.s.alt + 20;
      await t.run(2);
      expect(t.in.phase).toBe(crashes ? "crashed" : "free");
      t.f.destroy();
    }
  }, 30_000);
});

describe("landing in a field", () => {
  const field = async () => {
    const t = await free("c172", "CLT", { crashes: true, freeHelp: true });
    await t.takeOff(200);
    Object.assign(t.in.s, destination(airportByCode("CLT"), 100, 5000));
    // Power off, flaps down, and a gentle flare.
    await t.run(8, () => { t.state.throttle = 0; });
    Object.assign(t.in.s, { flaps: 3 });
    const ok = await t.run(200, (s) => { t.state.throttle = 0; t.state.pitch = s.onGround || t.agl() > 12 ? 0 : Math.max(-0.3, Math.min(0.6, (-0.8 - t.agl() * 0.2 - s.vs) * 0.4)); }, () => t.did.field.length > 0);
    expect(ok, `${t.in.phase} ${t.toasts.join(", ")}`).toBe(true);
    return t;
  };
  it("stops, and counts for a reward after a real flight", async () => {
    const t = await field();
    expect(t.did.crashed).toEqual([]);
    expect(t.did.landed).toEqual([]);
    expect(t.did.field[0][1]).toBe(true);
    expect(t.f.paused).toBe(true);
    // Carry on: take off from the field.
    t.f.continueFromField();
    await t.takeOff(150);
    expect(t.agl()).toBeGreaterThan(149);
    expect(t.did.crashed).toEqual([]);
    t.f.destroy();
  }, 30_000);
  it("or start from the nearest airport", async () => {
    const t = await field(), code = t.did.field[0][0];
    t.f.flyFromNearest();
    expect(t.in.dep.airport.code).toBe(code);
    expect(t.in.s).toMatchObject({ onGround: true, speed: 0 });
    expect(t.f.paused).toBe(false);
    t.f.destroy();
  }, 30_000);
});

describe("levers and buttons", () => {
  it("wheels: never up on the ground, up and down in the air; the Cessna's stay out", async () => {
    const t = await free("phenom100", "CLT");
    t.press("gear");
    expect(t.in.s.gearDown).toBe(true);
    await t.takeOff();
    expect(t.in.s.gearDown).toBe(false);
    t.press("gear");
    expect(t.in.s.gearDown).toBe(true);
    t.f.destroy();
    const c = await free("c172", "CLT");
    await c.takeOff(100);
    c.press("gear");
    expect(c.in.s.gearDown).toBe(true);
    expect(c.said).toContain(LINES.fixedGear.text);
    c.f.destroy();
  }, 30_000);

  it("flaps: refused when too fast, one notch at a time when not, and brought up when overspeeding", async () => {
    const t = await free("phenom100", "CLT");
    await t.takeOff(1000);
    const limit = (n: number) => t.hud.flapLimitsKt[n - 1] * KT;
    Object.assign(t.in.s, { flaps: 0, speed: limit(1) * 1.3 });
    t.press("flaps");
    expect(t.in.s.flaps).toBe(0);
    expect(t.flashed).toContain("flaps");
    t.in.s.speed = limit(3) * 0.9;
    for (const n of [1, 2, 3, 3]) { t.press("flaps"); expect(t.in.s.flaps).toBe(n); }
    t.in.s.speed = limit(1) * 1.5;
    await t.run(1);
    expect(t.in.s.flaps).toBe(0);
    t.f.destroy();
  }, 30_000);

  it("speed brakes: only with the power back, and put away when it goes up", async () => {
    const t = await free("latitude", "CLT");
    await t.takeOff(1500);
    await t.run(1);
    t.press("speedbrake");
    expect(t.in.speedbrakeOut).toBe(false);
    expect(t.said).not.toContain(LINES.speedbrakesOut.text);
    expect(t.toasts.at(-1)).toContain("less power");
    await t.run(1, () => { t.state.throttle = 0.2; });
    t.press("speedbrake");
    expect(t.in.speedbrakeOut).toBe(true);
    await t.run(1);
    expect(t.hud.airbrake).toBe(true);
    await t.run(1, () => { t.state.throttle = 1; });
    expect(t.in.speedbrakeOut).toBe(false);
    t.f.destroy();
  }, 30_000);

  it("nothing works while paused, and nothing after the flight is left", async () => {
    const t = await free("phenom100", "CLT");
    await t.takeOff();
    t.f.setPaused(true);
    const was = { ...t.in.s };
    t.press("gear");
    await t.run(3);
    expect(t.in.s).toEqual(was);
    t.f.setPaused(false);
    await t.run(1);
    expect(distance(was, t.in.s)).toBeGreaterThan(20);
    t.f.destroy();
    const left = { ...t.in.s };
    t.press("gear");
    t.f.update(1 / 30);
    expect(t.in.s).toEqual(left);
  }, 30_000);

  it("the F-16 works its own flaps, and booms once going through the speed of sound", async () => {
    const t = await free("f16", "CLT");
    await t.takeOff(3000);
    expect(t.in.s.flaps).toBe(0);
    t.press("flaps");
    expect(t.in.s.flaps).toBe(0);
    t.f.setPose({ ...t.in.s, alt: 9000, speed: 290 });
    t.sounds.length = 0;
    await t.run(60, () => { t.state.throttle = 1; });
    expect(t.in.s.speed).toBeGreaterThan(310);
    expect(t.sounds.filter((x) => x === "boom")).toHaveLength(1);
    t.f.destroy();
  }, 30_000);
});

describe("the co-pilot holds the playne", () => {
  it("while the big map is open, and hands it back", async () => {
    const t = await free("phenom100", "TRI");
    await t.takeOff(1200);
    await t.run(15, () => { t.state.throttle = 0.7; });
    const was = { ...t.in.s };
    t.press("map");
    expect(t.map).not.toBeNull();
    await t.run(60, () => { t.state.roll = 1; t.state.pitch = -1; t.state.throttle = 0; });
    expect(Math.abs(angleDiff(t.in.s.heading, was.heading))).toBeLessThan(5);
    expect(Math.abs(t.in.s.alt - was.alt)).toBeLessThan(120);
    t.map!.pick(airportByCode("AVL"));
    expect(t.in.navTarget?.code).toBe("AVL");
    t.map!.pick(null);
    expect([t.in.navTarget, t.in.route]).toEqual([null, null]);
    t.map!.close();
    expect(t.in.autopilot).toBeNull();
    await t.run(6, () => { t.state.pitch = 0; t.state.throttle = 0.7; });
    expect(Math.abs(angleDiff(t.in.s.heading, was.heading))).toBeGreaterThan(8);
    t.f.destroy();
  }, 30_000);

  it("at the edge of the map: turned back inside, whatever the stick does", async () => {
    for (const id of ["c172", "f16"]) {
      const t = await free(id, "CLT");
      await t.takeOff();
      t.f.setPose({ lat: 35, lon: -64.02, alt: 3000, heading: 90, speed: id === "f16" ? 250 : 55 });
      expect(await t.run(200, () => { t.state.throttle = 0.8; t.state.roll = 0.5; }, () => Math.abs(angleDiff(290, t.in.s.heading)) < 60), id).toBe(true);
      expect(t.in.s.lon).toBeLessThan(-63.95);
      expect(t.said).toContain(LINES.edge.text);
      const lon = t.in.s.lon;
      await t.run(60, () => { t.state.roll = 0.5; });
      expect(t.in.s.lon).toBeLessThan(lon);
      t.f.destroy();
    }
  }, 30_000);

  it("the lever as a speed: it settles on the speed asked for", async () => {
    const t = await free("phenom100", "CLT", { autoSpeed: true });
    await t.takeOff(1200);
    const at = async (lever: number) => { await t.run(150, () => { t.state.throttle = lever; }); const v = t.ias(); await t.run(10); expect(Math.abs(t.ias() - v)).toBeLessThan(3); return v; };
    const slow = await at(0.1), fast = await at(0.8);
    expect(fast).toBeGreaterThan(slow + 25);
    expect(slow).toBeGreaterThan(t.in.p.vapp * 0.9);
    t.f.destroy();
  }, 30_000);
});

describe("stalls and wind", () => {
  it("real stalls: the Cessna stalls and flies again; a protected jet never does", async () => {
    for (const [id, stalls] of [["c172", true], ["g700", false]] as const) {
      const t = await free(id, "CLT", { realStalls: true, realControls: true });
      await t.takeOff(400);
      Object.assign(t.in.s, { alt: t.in.s.alt + 2500, pitch: 0, gamma: 0, vs: 0 });
      await t.run(120, () => { t.state.throttle = 0; t.state.pitch = 0.6; }, () => t.toasts.includes("STALL!"));
      expect(t.toasts.includes("STALL!"), id).toBe(stalls);
      if (stalls) {
        await t.run(25, () => { t.state.throttle = 1; t.state.pitch = -0.3; }, () => t.said.includes(LINES.stallRecovered.text));
        expect(t.said).toContain(LINES.stallRecovered.text);
      }
      t.f.destroy();
    }
  }, 30_000);
  it("wind: carried sideways, and shown on the gauge", async () => {
    const t = await free("c172", "CLT", { wind: "strong" });
    await t.takeOff(600);
    expect(t.hud.windText).toMatch(/^wind \d+ kt from (N|NE|E|SE|S|SW|W|NW)$/);
    const kt = Number(t.hud.windText!.match(/\d+/)![0]);
    expect(kt).toBeGreaterThan(12);
    const calm = await free("c172", "CLT");
    await calm.takeOff(100);
    expect(calm.hud.windText).toBeNull();
    expect(calm.hud.groundKt).toBeCloseTo(calm.in.s.speed / KT, -1);
    t.f.destroy();
    calm.f.destroy();
  }, 30_000);
});

describe("the Chinook", () => {
  it("lifts straight up, hovers, flies off, and sets down at an airport", async () => {
    const t = await free("ch47", "TRI", { crashes: true });
    const at = { ...t.in.s };
    await t.run(60, () => { t.state.throttle = 0.8; }, () => t.agl() > 40);
    expect(distance(at, t.in.s)).toBeLessThan(15);
    expect(t.did.takeoffs).toEqual(["TRI"]);
    await t.run(20, () => { t.state.throttle = 0.5; });
    const hover = { ...t.in.s };
    await t.run(10);
    expect(Math.abs(t.in.s.alt - hover.alt)).toBeLessThan(3);
    expect(distance(hover, t.in.s)).toBeLessThan(10);
    await t.run(20, () => { t.state.pitch = -1; });
    expect(t.in.s.speed / KT).toBeGreaterThan(60);
    // Over to Asheville's runway, and straight down on it.
    const avl = airportByCode("AVL"), [e, x] = avl.runway.ends;
    Object.assign(t.in.s, destination(e, bearing(e, x), 900), { alt: groundAt(avl) + 60 });
    await t.run(40, () => { t.state.pitch = 0.6; }, () => t.in.s.speed < 2);
    expect(await t.run(120, () => { t.state.pitch = 0; t.state.throttle = t.agl() < 12 ? 0.42 : 0.3; }, () => t.did.arrived.length > 0), `${t.in.phase} ${t.agl()}`).toBe(true);
    expect(t.did.landed[0]).toMatchObject({ stars: 3 });
    expect(t.did.landed[0].airport.code).toBe("AVL");
    expect(t.did.crashed).toEqual([]);
    // "Go again" lifts off from right there.
    const spot = { ...t.in.s };
    t.f.flyAgainFromHere();
    expect(t.f.paused).toBe(false);
    expect(distance(spot, t.in.s)).toBeLessThan(1);
    t.f.destroy();
  }, 30_000);
  it("lands on a big roof, and flying into the side of one is a crash", async () => {
    let top: number | null = null;
    const t = await free("ch47", "TRI", { crashes: true, obstacle: () => top });
    await t.run(60, () => { t.state.throttle = 0.8; }, () => t.agl() > 60);
    Object.assign(t.in.s, destination(t.in.s, 90, 9000));
    top = groundAt(t.in.s) + 40;
    await t.run(120, () => { t.state.throttle = 0.42; }, () => t.did.field.length > 0);
    expect(t.in.s.alt).toBeCloseTo(top, 0);
    expect(t.did.crashed).toEqual([]);
    t.f.destroy();
    top = null;
    const b = await free("ch47", "TRI", { crashes: true, obstacle: () => top });
    await b.run(60, () => { b.state.throttle = 0.8; }, () => b.agl() > 30);
    await b.run(15, () => { b.state.throttle = 0.5; b.state.pitch = -1; });
    top = b.in.s.alt + 50;
    await b.run(1);
    expect(b.in.phase).toBe("crashed");
    b.f.destroy();
  }, 30_000);
});

describe("touching down away from a runway, crashes on (owner, 29 Dec 2026: every F-16 landing was a crash)", () => {
  let why = "", told = 0;
  /** Down onto open ground near Myrtle Beach like a person does it: some power still on, a gentle descent held with the stick. */
  const down = async (id: string, power: number, o: { pop?: number; behind?: boolean; gear?: boolean; over?: number; vs?: number } = {}) => {
    const t = await free(id, "TRI", { crashes: true }), a = airportByCode("MYR");
    t.onFinal(a, 1500);
    Object.assign(t.in.s, destination(t.in.s, 200, 9000));
    Object.assign(t.in.s, { alt: groundAt(t.in.s) + 15, gearDown: o.gear ?? true, ...(o.over ? { speed: t.in.p.vapp * o.over } : {}) });
    let popped: { lat: number; lon: number } | null = null, touched = false;
    // (A map piece loading in higher under the playne; or, `behind` false, something standing just ahead.)
    (t.f as unknown as { d: { world: { groundFix: unknown } } }).d.world.groundFix = (p: { lat: number; lon: number }) =>
      ({ h: groundAt(p) + (popped && (o.behind || distance(p, popped) < 30) ? o.pop! : 0), err: 0, final: true });
    await t.run(60, (s) => {
      if (s.onGround) touched = true;
      if (o.pop && !popped && t.agl() < 5) popped = { lat: s.lat, lon: s.lon };
      t.state.throttle = touched ? 0 : power;
      t.state.pitch = touched ? 0 : Math.max(-1, Math.min(1, ((o.vs ?? -1.4) - s.vs) * 0.15));
    }, () => t.in.phase === "crashed" || (touched && t.in.s.speed < 5));
    const r = { crashed: t.in.phase === "crashed", touched };
    if (r.crashed) await t.run(6, undefined, () => t.did.why.length > 0);
    why = t.did.why[0] ?? "";
    told = t.toasts.filter((x) => x.startsWith("Too fast to land")).length;
    t.f.destroy();
    return r;
  };
  it.each(wings.map((a) => a.id))("%s: gently down with power still on is a landing", async (id) => {
    for (const power of [0.15, 0.3, 0.4]) expect({ power, ...(await down(id, power)) }).toEqual({ power, crashed: false, touched: true });
  }, 60_000);
  it("the ground loading in higher under the wheels isn't the pilot's crash; flying into something is", async () => {
    expect((await down("f16", 0.3, { pop: 9, behind: true })).crashed).toBe(false);
    expect((await down("f16", 0.3, { pop: 9 })).crashed).toBe(true);
  }, 60_000);
  it("wheels up, or coming down hard, is still a crash, and the card says why", async () => {
    expect((await down("f16", 0.3, { gear: false })).crashed).toBe(true);
    expect(why).toBe("The wheels were still up.");
    expect((await down("f16", 0.9, { over: 2.2, vs: -12 })).crashed).toBe(true);
    expect(why).toMatch(/^Too fast to land: 3\d\d knots\. Slow to about 150 first\.$/);
    expect((await down("f16", 0.2, { vs: -9 })).crashed).toBe(true);
    expect(why).toMatch(/^Too hard: coming down at /);
  }, 60_000);
  // Owner, 2 Jan 2027: "wheels up landings should count as crashes" (the F-16 on its belly at Myrtle Beach: "You landed safely").
  const folding = wings.filter((a) => !a.shape.fixedGear).map((a) => a.id);
  const onRunway = async (id: string, o: { crashes?: boolean; autoGear?: boolean; late?: boolean; tips?: boolean } = {}) => {
    const t = await free(id, "TRI", { crashes: o.crashes ?? true, autoGear: o.autoGear, freeTips: !!o.tips });
    t.onFinal(airportByCode("MYR"), 2500, { gearDown: false });
    let touched = false, warned = -1;
    await t.run(120, (s) => {
      if (s.onGround) touched = true;
      if (warned < 0 && t.toasts.includes("The wheels are still up!")) warned = t.agl();
      if (o.late && !s.gearDown && warned > 0 && t.agl() < 30) t.press("gear");
      t.state.throttle = touched ? 0 : Math.max(0, Math.min(1, 0.35 + (t.in.p.vapp - t.ias()) * 0.05));
      t.state.pitch = touched ? 0 : Math.max(-1, Math.min(1, ((t.agl() < 12 ? -1.2 : -3.5) - s.vs) * 0.15));
    }, () => t.in.phase === "crashed" || (touched && t.in.s.speed < 3));
    const crashed = t.in.phase === "crashed", down = t.in.s.gearDown;
    if (crashed) await t.run(6, undefined, () => t.did.why.length > 0);
    const r = { crashed, touched: touched || crashed, down, why: t.did.why[0] ?? "", landed: t.did.landed.length };
    t.f.destroy();
    return { r, warned, lit: t.prompts.includes("gear"), said: t.said.filter((x) => x === LINES.gearDownPrompt.text).length, shown: t.toasts.filter((x) => x === "The wheels are still up!").length };
  };
  it.each(folding)("%s: wheels up on a runway: a crash, with a warning first if the co-pilot's tips are on; down in time it lands; with automatic gear they come down by themselves", async (id) => {
    // (The co-pilot's tips off, as the game starts: nothing said or shown. On: warned twice.)
    const crash = { crashed: true, touched: true, down: false, why: "The wheels were still up.", landed: 0 };
    const quiet = await onRunway(id), told = await onRunway(id, { tips: true });
    for (const x of [quiet, told]) expect(x.r).toEqual(crash);
    expect([quiet.shown, quiet.said, quiet.lit]).toEqual([0, 0, false]);
    expect([told.shown, told.said, told.lit]).toEqual([2, 2, true]);
    expect(told.warned).toBeGreaterThan(60);
    const late = await onRunway(id, { late: true, tips: true }), easy = await onRunway(id, { autoGear: true });
    for (const x of [late, easy]) expect(x.r).toEqual({ crashed: false, touched: true, down: true, why: "", landed: 1 });
    expect((await onRunway(id, { crashes: false })).r).toMatchObject({ crashed: false, touched: true, landed: 1 });
  }, 60_000);
  it.runIf(AIRCRAFT.some((a) => a.id === "v22"))("the Osprey the same: wheels up is a crash, automatic gear has them down", async () => {
    for (const autoGear of [false, true]) {
      const t = await free("v22", "TRI", { crashes: true, autoGear });
      Object.assign(t.in.s, { alt: t.in.s.alt + 60, onGround: false, gearDown: false, vs: 0, speed: 0 });
      t.in.liftoffAt = -99;
      await t.run(90, () => (t.state.throttle = t.agl() > 15 ? 0.3 : 0.42), () => t.in.phase === "crashed" || t.in.s.onGround);
      expect({ autoGear, crashed: t.in.phase === "crashed", down: t.in.s.gearDown }).toEqual({ autoGear, crashed: !autoGear, down: autoGear });
      if (!autoGear) {
        await t.run(6, undefined, () => t.did.why.length > 0);
        expect(t.did.why[0]).toBe("The wheels were still up.");
      }
      t.f.destroy();
    }
  }, 60_000);
  it("no wheels warning after takeoff, on a fast low pass, or with the wheels down", async () => {
    const t = await free("f16", "TRI", { crashes: true, freeTips: true });
    await t.takeOff(400);
    await t.run(30);
    t.onFinal(airportByCode("MYR"), 3000, { gearDown: false, flaps: 0, speed: t.in.p.vapp * 2.2 });
    await t.run(20, (s) => { t.state.throttle = 0.9; t.state.pitch = Math.max(-1, Math.min(1, ((t.agl() < 60 ? 0 : -5) - s.vs) * 0.15)); });
    t.onFinal(airportByCode("MYR"), 2500);
    await t.run(15);
    expect(t.toasts).not.toContain("The wheels are still up!");
    t.f.destroy();
  }, 60_000);
  // Owner, 29 Dec 2026: "Not sure why this was a crash" (on a highway, 294 feet a minute; the crash itself hides the speed).
  it.each(["f16", "g700", "pc12"])("%s: gently down but far too fast: it skips off and says so, no crash", async (id) => {
    const r = await down(id, 0.6, { over: 1.75 });
    expect(r.crashed).toBe(false);
    expect(told).toBeGreaterThan(0);
  }, 60_000);
});
