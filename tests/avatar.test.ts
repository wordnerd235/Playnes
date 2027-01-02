import { AIRCRAFT } from "../src/data/aircraft.ts";
import { describe, expect, it } from "vitest";
import { cleanLook, DEFAULT_LOOK, randomLook } from "../src/avatar/look.ts";
import { Walker, type ParkedPlayne } from "../src/avatar/walker.ts";
import type { World } from "../src/world/world.ts";

const M = 111320;
// A world with nothing in it: the walker only needs `kind`, `exclude` and the scene for its model,
// which these tests never load.
const world = { kind: "cartoon", exclude: [] } as unknown as World;
const step = (w: Walker, secs: number, input: Partial<{ fwd: number; side: number; run: boolean; jump: boolean }>) => {
  for (let t = 0; t < secs; t += 1 / 60) w.update(1 / 60, { fwd: 0, side: 0, run: false, jump: false, ...input });
};
const metres = (w: Walker, lat: number, lon: number) => ({ n: (w.lat - lat) * M, e: (w.lon - lon) * M * Math.cos((lat * Math.PI) / 180) });

describe("avatar look", () => {
  it("keeps only known choices and a tidy name", () => {
    const l = cleanLook({ name: "  <b>Ava</b>!!  ", hat: "crown", skin: "#000000", glasses: "yes", hairStyle: "curly" });
    expect(l.name).toBe("bAvab");
    expect(l.hat).toBe(DEFAULT_LOOK.hat);
    expect(l.skin).toBe(DEFAULT_LOOK.skin);
    expect(l.glasses).toBe(false);
    expect(l.hairStyle).toBe("curly");
    expect(cleanLook(null)).toEqual(DEFAULT_LOOK);
    expect(cleanLook({ name: "" }).name).toBe(DEFAULT_LOOK.name);
  });
  it("random looks are always valid", () => {
    let seed = 1;
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 50; i++) {
      const l = randomLook(rand);
      expect(cleanLook(l)).toEqual(l);
    }
  });
});

describe("walking", () => {
  const start = { lat: 36.47, lon: -82.4, h: 100, heading: 0 };

  it("walks forward where it looks, faster when running", () => {
    const w = new Walker(world, DEFAULT_LOOK, start, () => 100, null);
    step(w, 2, { fwd: 1 });
    const walk = metres(w, start.lat, start.lon);
    expect(walk.n).toBeGreaterThan(2.5);
    expect(walk.n).toBeLessThan(3.2);
    expect(Math.abs(walk.e)).toBeLessThan(0.01);
    const w2 = new Walker(world, DEFAULT_LOOK, { ...start, heading: 90 }, () => 100, null);
    step(w2, 2, { fwd: 1, run: true });
    expect(metres(w2, start.lat, start.lon).e).toBeGreaterThan(7.5);
  });

  it("follows the ground up a gentle slope and falls off a ledge", () => {
    // Ground rises 10 cm per metre northward.
    const slope = (p: { lat: number }) => 100 + (p.lat - start.lat) * M * 0.1;
    const w = new Walker(world, DEFAULT_LOOK, start, slope, null);
    step(w, 4, { fwd: 1 });
    expect(w.h).toBeGreaterThan(100.4);
    expect(Math.abs(w.h - slope(w))).toBeLessThan(0.15);
    // A 3 m drop just ahead: walk off it and land on the lower ground.
    const ledge = (p: { lat: number }) => ((p.lat - start.lat) * M > 1 ? 97 : 100);
    const w2 = new Walker(world, DEFAULT_LOOK, start, ledge, null);
    step(w2, 3, { fwd: 1 });
    expect(w2.h).toBeCloseTo(97, 1);
  });

  it("stops at a wall too high to step onto", () => {
    const wall = (p: { lat: number }) => ((p.lat - start.lat) * M > 3 ? 104 : 100);
    const w = new Walker(world, DEFAULT_LOOK, start, wall, null);
    step(w, 6, { fwd: 1 });
    const d = metres(w, start.lat, start.lon).n;
    expect(d).toBeLessThan(3);
    expect(d).toBeGreaterThan(2);
    expect(w.h).toBeCloseTo(100, 1);
    expect(w.bumped).toBeGreaterThan(1);
  });

  it("jumps and lands", () => {
    const w = new Walker(world, DEFAULT_LOOK, start, () => 100, null);
    w.update(1 / 60, { fwd: 0, side: 0, run: false, jump: true });
    let top = 0;
    for (let i = 0; i < 120; i++) {
      w.update(1 / 60, { fwd: 0, side: 0, run: false, jump: false });
      top = Math.max(top, w.h - 100);
    }
    expect(top).toBeGreaterThan(0.5);
    expect(top).toBeLessThan(0.9);
    expect(w.h).toBeCloseTo(100, 2);
  });

  it("can't walk through the parked playne, and finds its door", () => {
    // A playne heading east, its fuselage from 6 m behind to 3 m ahead of the wheels.
    const playne: ParkedPlayne = { lat: start.lat, lon: start.lon, alt: 100, heading: 90, zMin: -6, zMax: 3, radius: 0.7, door: { x: 1.4, z: 1 } };
    // Start 4 m north of it (its left side), facing south, and walk straight at it.
    const w = new Walker(world, DEFAULT_LOOK, { ...start, lat: start.lat + 4 / M, heading: 180 }, () => 100, playne);
    step(w, 6, { fwd: 1 });
    const pos = metres(w, start.lat, start.lon);
    expect(pos.n).toBeGreaterThan(0.9);
    // Its door is on the left (north side here), 1 m ahead of the wheels.
    const w2 = new Walker(world, DEFAULT_LOOK, { ...start, lat: start.lat + 1.4 / M, lon: start.lon + 1 / (M * Math.cos((start.lat * Math.PI) / 180)) }, () => 100, playne);
    expect(w2.doorDistance()).toBeLessThan(0.05);
  });

  it("measures Google's ground in the background and uses each answer when it arrives", async () => {
    let asked = 0;
    const later = (h: number) => () => {
      asked++;
      return new Promise<number>((r) => setTimeout(() => r(h), 5));
    };
    const w = new Walker({ ...world, kind: "google" } as unknown as World, DEFAULT_LOOK, start, () => 50, null, later(99.2));
    step(w, 0.1, {});
    expect(asked).toBe(1);
    await new Promise((r) => setTimeout(r, 20));
    step(w, 1, {});
    // Settled on the detailed reading, not the quick one.
    expect(w.h).toBeCloseTo(99.2, 1);
  });
});

describe("cabin (avatars step 2)", async () => {
  const { RIGS } = await import("../src/data/rigs.ts");
  const { reach, sitPose, standPose } = await import("../src/avatar/pose.ts");
  const { seatFit } = await import("../src/avatar/cabin.ts");
  const start = { lat: 36.47, lon: -82.4, h: 100, heading: 0 };
  const rig = RIGS.phenom300!;
  let open = 0;
  const link = { frame: () => null, cabin: rig.cabin!, seat: rig.seat!, door: () => open, doorTarget: () => open, flying: () => false };
  const parked: ParkedPlayne = { lat: start.lat, lon: start.lon, alt: 100, heading: 0, zMin: -6, zMax: 6, radius: 0.95, door: { x: 1.7, z: 3.8 } };

  it("two-bone reach lands the hand on the target", () => {
    const [a, b] = reach([0, 0, 0], [0, -0.3, 0.35], 0.29, 0.28, true);
    // Forward swing is a negative turn about X.
    expect(a[0]).toBeLessThan(0);
    expect(Math.abs(b[0])).toBeGreaterThan(0.1); // the elbow bends (target nearer than the arm is long)
    const far = reach([0, 0, 0], [0, -5, 0], 0.29, 0.28, true);
    expect(Number.isFinite(far[0][0])).toBe(true);
  });

  it("standing, walking and sitting poses are finite", () => {
    for (const p of [standPose({ speed: 1.5, phase: 1, airborne: false, duck: 0.2 }), sitPose({ rec: 0.2, floor: 0.5 })]) {
      for (const t of Object.values(p.turns)) for (const v of t as number[]) expect(Number.isFinite(v)).toBe(true);
    }
  });

  it("a tall avatar sits a little smaller under the Cessna's roof", () => {
    const seat = RIGS.c172!.cabin!.seats[0];
    expect(seatFit(seat, 1.08)).toBeLessThan(1);
    expect(seatFit(seat, 1.08)).toBeGreaterThanOrEqual(0.6);
  });

  it("walks the aisle but not through the walls", () => {
    const w = new Walker(world, DEFAULT_LOOK, start, () => 100, parked, undefined, link);
    w.enterCabin([0, rig.cabin!.floors![0][4], 2], 0);
    step(w, 3, { side: 1 }); // sideways into the seats
    expect(Math.abs(w.local[0])).toBeLessThan(0.2);
    step(w, 2, { fwd: 1 }); // forward up the aisle
    expect(w.local[2]).toBeGreaterThan(3);
  });

  it("the door opens from inside, and the steps lead down to the ground and back up", () => {
    open = 0;
    const w = new Walker(world, DEFAULT_LOOK, start, () => 100, parked, undefined, link);
    const inside = rig.cabin!.door.inside!;
    w.enterCabin([inside[0], rig.cabin!.floors![1][4], inside[1]], 270);
    expect(w.actionLabel()).toBe("Open door");
    w.act();
    expect(w.takeEvent()).toEqual({ type: "door", open: true });
    step(w, 2, { fwd: 1 }); // door still shut: the doorway is the end of the floor
    expect(w.where).toBe("cabin");
    open = 1;
    step(w, 6, { fwd: 1 });
    expect(w.where).toBe("ground");
    expect(Math.abs(w.h - 100)).toBeLessThan(0.3);
    // Turn round and walk back up.
    w.yaw = 90;
    step(w, 6, { fwd: 1 });
    expect(w.where).toBe("cabin");
  });

  it("sits in a seat and asks for the controls in the pilot's", () => {
    const w = new Walker(world, DEFAULT_LOOK, start, () => 100, parked, undefined, link);
    const pilot = rig.cabin!.seats.find((s) => s.kind === "pilot")!;
    w.enterCabin([pilot.stand![0], rig.cabin!.floors![3][4], pilot.stand![1]], 0);
    expect(w.actionLabel()).toBe("Fly");
    w.act();
    step(w, 2, {});
    expect(w.where).toBe("seat");
    expect(w.takeEvent()).toEqual({ type: "fly" });
  });

  it("a passenger in a friend's playne: never the pilot's seat, nor one that's taken", () => {
    const pilot = rig.cabin!.seats.find((s) => s.kind === "pilot")!;
    const taken = [2, 5]; // both seats in that row
    const guest = { ...link, guest: true, taken: () => taken, parked: () => true };
    const w = new Walker(world, DEFAULT_LOOK, start, () => 100, parked, undefined, guest);
    w.enterCabin([pilot.stand![0], rig.cabin!.floors![3][4], pilot.stand![1]], 0);
    expect(w.actionLabel()).not.toBe("Fly");
    const pax = rig.cabin!.seats[2];
    w.enterCabin([pax.stand![0], rig.cabin!.floors![0][4], pax.stand![1]], 0);
    expect(w.actionLabel()).toBeNull(); // someone's in it
    taken.length = 0;
    expect(w.actionLabel()).toBe("Sit");
    w.act();
    step(w, 2, {});
    expect(w.where).toBe("seat");
    expect(w.seatIndex).toBe(2);
    expect(w.takeEvent()).toBeNull(); // no asking for the controls
  });

  it("a passenger climbs into a Cessna's free seat and asks for the door to get out", () => {
    const c = RIGS.c172!;
    let door = 0;
    const cl = { frame: () => null, cabin: c.cabin!, seat: c.seat!, door: () => door, doorTarget: () => door, flying: () => false, guest: true, taken: () => [], parked: () => true };
    const pk: ParkedPlayne = { lat: start.lat, lon: start.lon, alt: 100, heading: 0, zMin: -4, zMax: 2.5, radius: 0.68, door: { x: 1.4, z: 0.3 } };
    const out = c.cabin!.door.outside;
    // Standing at the door (outside, on the left).
    const at = { lat: start.lat + out[1] / 111320, lon: start.lon - out[0] / (111320 * Math.cos(start.lat * Math.PI / 180)), h: 100, heading: 90 };
    const w = new Walker(world, DEFAULT_LOOK, at, () => 100, pk, undefined, cl);
    expect(w.actionLabel()).toBe("Open door");
    door = 1;
    expect(w.actionLabel()).toBe("Climb in");
    w.act();
    step(w, 4, {});
    expect(w.where).toBe("seat");
    expect(c.cabin!.seats[w.seatIndex].kind).toBe("copilot");
    door = 0;
    expect(w.actionLabel()).toBe("Get out");
    w.act();
    expect(w.takeEvent()).toEqual({ type: "door", open: true });
    door = 1;
    step(w, 5, {});
    expect(w.where).toBe("ground");
  });
});

describe("doors for every playne (avatars step 3)", async () => {
  const { RIGS } = await import("../src/data/rigs.ts");
  const start = { lat: 36.47, lon: -82.4, h: 100, heading: 0 };
  // A spot in the playne's frame (x to its left, z to its nose) as a place on the ground.
  const at = (x: number, z: number, heading: number) => ({
    lat: start.lat + z / M,
    lon: start.lon - x / (M * Math.cos((start.lat * Math.PI) / 180)),
    h: 100,
    heading,
  });
  const linkFor = (id: string, door: { v: number }) => ({
    frame: () => null, cabin: RIGS[id]!.cabin!, seat: RIGS[id]!.seat!, door: () => door.v, doorTarget: () => door.v, flying: () => false,
  });
  const parkedFor = (zMin: number, zMax: number, radius: number): ParkedPlayne =>
    ({ lat: start.lat, lon: start.lon, alt: 100, heading: 0, zMin, zMax, radius, door: { x: 1.5, z: 0 } });

  it("every playne has a door, and every seat and the inside of the door stand on a floor", () => {
    const ids = Object.keys(RIGS).filter((id) => RIGS[id]?.seat);
    expect(ids.length).toBe(AIRCRAFT.length);
    for (const id of ids) {
      const cabin = RIGS[id]!.cabin;
      expect(cabin, id).toBeTruthy();
      expect(cabin!.seats.some((s) => s.kind === "pilot"), id).toBe(true);
      const w = new Walker(world, DEFAULT_LOOK, start, () => 100, parkedFor(-8, 8, 1), undefined, linkFor(id, { v: 1 }));
      for (const s of cabin!.seats) if (s.stand) expect(w.floorAt(s.stand[0], s.stand[1]), `${id} ${s.kind} seat`).not.toBeNull();
      if (cabin!.door.inside) expect(w.floorAt(cabin!.door.inside[0], cabin!.door.inside[1]), `${id} door`).not.toBeNull();
    }
  });

  it("walks every cabin from the cockpit to each seat, head under the ceiling all the way", async () => {
    const { HEAD_TOP } = await import("../src/avatar/pose.ts");
    const ids = Object.keys(RIGS).filter((id) => RIGS[id]?.cabin?.floors?.length && !RIGS[id]!.cabin!.ramp);
    expect(ids.length).toBeGreaterThanOrEqual(12);
    for (const id of ids) {
      const cabin = RIGS[id]!.cabin!;
      const pilot = cabin.seats.find((s) => s.kind === "pilot")!;
      for (const seat of cabin.seats.filter((s) => s.kind === "pax")) {
        const w = new Walker(world, DEFAULT_LOOK, start, () => 100, parkedFor(-9, 9, 1.1), undefined, linkFor(id, { v: 1 }));
        w.enterCabin([pilot.stand![0], w.floorAt(pilot.stand![0], pilot.stand![1])!.y, pilot.stand![1]], 180);
        const p = w as unknown as { scale: number; duck: number };
        let worst = -Infinity;
        for (const [tx, tz] of [[0, pilot.stand![1] - 0.3], [0, seat.stand![1]], seat.stand!]) {
          for (let t = 0; t < 30; t += 1 / 60) {
            const dx = tx - w.local[0], dz = tz - w.local[2];
            if (Math.hypot(dx, dz) < 0.06) break;
            w.yaw = (Math.atan2(-dx, dz) * 180) / Math.PI;
            w.update(1 / 60, { fwd: Math.min(1, Math.hypot(dx, dz) * 3), side: 0, run: false, jump: false });
            const f = w.floorAt(w.local[0], w.local[2]);
            if (f && Number.isFinite(f.ceil)) worst = Math.max(worst, w.local[1] + HEAD_TOP * p.scale - p.duck - f.ceil);
          }
        }
        expect(Math.hypot(w.local[0] - seat.stand![0], w.local[2] - seat.stand![1]), `${id}: reach the seat at z ${seat.stand![1]}`).toBeLessThan(0.15);
        expect(worst, `${id}: head through the ceiling on the way to z ${seat.stand![1]}`).toBeLessThan(0.01);
      }
    }
  });

  it("every seat in a jet knows its headroom, and a seated head (any hat, any size) stays under it", async () => {
    const { seatFit } = await import("../src/avatar/cabin.ts");
    const { headTop } = await import("../src/avatar/pose.ts");
    const { JOINTS } = await import("../src/avatar/rig.ts");
    const neck = JOINTS.hips[1] + JOINTS.torso[1] + JOINTS.head[1];
    for (const [id, rig] of Object.entries(RIGS)) {
      if (!rig?.seat || id === "f16" || id === "sr71" || id === "ch47" || id === "v22" || id === "s2b") continue; // (s2b: open cockpits)
      for (const seat of [rig.seat, ...(rig.cabin?.seats ?? [])]) {
        expect(seat.headroom, `${id} seat headroom`).toBeGreaterThan(seat.hip[1]);
        for (const hat of ["pilotCap", "beanie", "none"]) for (const scale of [0.78, 1, 1.08]) {
          const k = seatFit(seat, scale, hat);
          const crown = ((JOINTS.torso[1] + JOINTS.head[1]) * Math.cos(seat.rec) + headTop(hat) - neck) * scale * k;
          // (seatFit stops shrinking at 0.6: nothing should need that much)
          expect(k, `${id} ${hat} ${scale}`).toBeGreaterThan(0.6);
          expect(seat.hip[1] + crown, `${id} ${hat} ${scale}`).toBeLessThanOrEqual(seat.headroom! + 1e-6);
        }
      }
    }
  });

  it("ducking lowers the top of the head by the full amount asked (knees, then a forward lean)", async () => {
    const { standPose, leanDrop } = await import("../src/avatar/pose.ts");
    for (const d of [0.1, 0.3, 0.45, 0.6, 0.74]) {
      const p = standPose({ speed: 0, phase: 0, airborne: false, duck: d });
      expect(p.drop + leanDrop(p.turns.torso![0]), `duck ${d}`).toBeCloseTo(d, 2);
    }
  });

  it("ducks under the door frame on the airstair", async () => {
    const { HEAD_TOP } = await import("../src/avatar/pose.ts");
    for (const id of ["phenom300", "phenom100", "latitude", "pc12", "hondajet", "pc24"]) {
      const cabin = RIGS[id]!.cabin!;
      const out = cabin.door.outside;
      const w = new Walker(world, DEFAULT_LOOK, at(out[0], out[1], 90), () => 100, parkedFor(-9, 9, 1.1), undefined, linkFor(id, { v: 1 }));
      const p = w as unknown as { scale: number; duck: number };
      let worst = -Infinity;
      for (let t = 0; t < 10 && w.where !== "cabin"; t += 1 / 60) w.update(1 / 60, { fwd: 1, side: 0, run: false, jump: false });
      for (let t = 0; t < 1.5; t += 1 / 60) {
        w.update(1 / 60, { fwd: 1, side: 0, run: false, jump: false });
        const f = w.floorAt(w.local[0], w.local[2]);
        if (f && Number.isFinite(f.ceil)) worst = Math.max(worst, w.local[1] + HEAD_TOP * p.scale - p.duck - f.ceil);
      }
      expect(w.where, id).toBe("cabin");
      expect(worst, `${id}: head through the door frame`).toBeLessThan(0.01);
    }
  });

  it("walks up a business jet's airstair into the cabin (Latitude)", () => {
    const door = { v: 0 };
    const cabin = RIGS.latitude!.cabin!;
    const out = cabin.door.outside;
    const w = new Walker(world, DEFAULT_LOOK, at(out[0], out[1], 90), () => 100, parkedFor(-9, 9, 1.1), undefined, linkFor("latitude", door));
    expect(cabin.door.kind).toBe("airstair");
    expect(w.actionLabel()).toBe("Open door");
    w.act();
    expect(w.takeEvent()).toEqual({ type: "door", open: true });
    door.v = 1;
    step(w, 10, { fwd: 1 });
    expect(w.where).toBe("cabin");
    expect(w.local[1]).toBeGreaterThan(0.6); // up on the cabin floor
    // And back down again.
    w.yaw = 270;
    step(w, 10, { fwd: 1 });
    expect(w.where).toBe("ground");
  });

  it("walks up the Chinook's ramp and sits sideways on a troop seat", () => {
    const door = { v: 1 };
    const cabin = RIGS.ch47!.cabin!;
    expect(cabin.door.kind).toBe("ramp");
    const out = cabin.door.outside;
    const w = new Walker(world, DEFAULT_LOOK, at(out[0], out[1], 0), () => 100, parkedFor(-6.7, 7.9, 1.3), undefined, linkFor("ch47", door));
    step(w, 10, { fwd: 1 });
    expect(w.where).toBe("cabin");
    expect(Math.abs(w.local[1] - cabin.ramp!.top[1])).toBeLessThan(0.15); // up in the hold
    // At the ramp's control (the last troop seats are close by): the ramp, not a seat.
    w.enterCabin([cabin.door.inside![0], cabin.ramp!.top[1], cabin.door.inside![1]], 180);
    expect(w.actionLabel()).toBe("Close door");
    const troop = cabin.seats.find((s) => s.kind !== "pilot" && s.kind !== "copilot" && s.facing === 90)!;
    w.enterCabin([troop.stand![0], cabin.ramp!.top[1], troop.stand![1]], 0);
    expect(w.actionLabel()).toBe("Sit");
    w.act();
    step(w, 2, {});
    expect(w.where).toBe("seat");
    w.standUp();
    step(w, 2, {});
    expect(w.where).toBe("cabin");
    // Back out down the ramp.
    w.yaw = 180;
    w.local = [0, cabin.ramp!.top[1], cabin.ramp!.top[0] + 0.3];
    // At a slow frame rate too (big steps mustn't jump the gap between the ramp and the ground).
    for (let t = 0; t < 12; t += 0.1) w.update(0.1, { fwd: 1, side: 0, run: false, jump: false });
    expect(w.where).toBe("ground");
  });

  it("climbs the F-16's ladder into the cockpit once the canopy is up", () => {
    const door = { v: 0 };
    const cabin = RIGS.f16!.cabin!;
    expect(cabin.door.kind).toBe("car");
    expect(cabin.door.parts.some((p) => p.node === "ladder" && p.grow)).toBe(true);
    const out = cabin.door.outside;
    const w = new Walker(world, DEFAULT_LOOK, at(out[0], out[1], 90), () => 100, parkedFor(-8, 8, 0.9), undefined, linkFor("f16", door));
    expect(w.actionLabel()).toBe("Open door");
    w.act();
    expect(w.takeEvent()).toEqual({ type: "door", open: true });
    door.v = 1;
    expect(w.actionLabel()).toBe("Climb in");
    w.act();
    step(w, 4, {});
    expect(w.where).toBe("seat");
    expect(w.takeEvent()).toEqual({ type: "fly" });
  });
});
