// Test3's doors, by hand: opened and closed from inside and outside, and never closing on anyone (owner, 25 Dec
// 2026: "The smallest Phenom struggles hard with that, and the avatar can be stuck in the closing door", "PC12 -
// can't open the door from inside", "Can't close the Cessna door from the outside once open").
// It needs Test3's own modules: PLAYNES_TEST=3 PLAYNES_ENGINE=three npx vitest run tests/doorsTest3.test.ts
import { Matrix4 } from "cesium";
import { describe, expect, it } from "vitest";
import { MOVES } from "../src/avatar/moves.ts";
import { DEFAULT_LOOK } from "../src/avatar/look.ts";
import { Walker } from "../src/avatar/walker.ts";
import { RIGS } from "../src/data/rigs.ts";
import type { CabinDoor } from "../src/data/rigTypes.ts";
import type { World } from "../src/world/world.ts";

const still = { fwd: 0, side: 0, run: false, jump: false }, DT = 1 / 60;
function stage(id: string, open: boolean, scale = 1, guest = false) {
  const rig = RIGS[id], cabin = guest && rig.guestDoor ? { ...rig.cabin!, door: rig.guestDoor as CabinDoor } : rig.cabin!, out = cabin.door.outside;
  const s = { want: open ? 1 : 0, t: open ? 1 : 0, secs: cabin.door.kind === "airstair" ? 4.5 : cabin.door.kind === "ramp" ? 3.2 : 0.9 };
  const link = { frame: () => Matrix4.clone(Matrix4.IDENTITY), cabin, seat: rig.seat, door: () => s.t, doorTarget: () => s.want, flying: () => false, guest, taken: () => (guest ? [0] : []) };
  const world = { kind: "basic", engine: { camera: { setView() {} } } } as unknown as World;
  const w = new Walker(world, DEFAULT_LOOK, { lat: 0, lon: 0, h: 0, heading: 0 }, () => 0, { lat: 0, lon: 0, alt: 0, heading: 0, zMin: -9, zMax: 9, radius: 0.3, door: { x: out[0], z: out[1] } }, undefined, link as never);
  (w as unknown as { scale: number }).scale = scale;
  const step = (secs: number, input = still, each?: () => void) => {
    for (let t = 0; t < secs; t += DT) {
      w.update(DT, input);
      for (let e = w.takeEvent(); e; e = w.takeEvent()) if (e.type === "door") s.want = e.open ? 1 : 0;
      s.t += Math.max(-DT / s.secs, Math.min(DT / s.secs, s.want - s.t));
      each?.();
    }
  };
  const press = (label: string) => { if (w.actionLabel() === label) w.act(); else { expect(w.otherLabel(), `${w.actionLabel()} / ${w.otherLabel()}`).toBe(label); w.act(true); } };
  return { w, s, step, press, cabin };
}
const jets = MOVES ? Object.entries(RIGS).filter(([, r]) => r.cabin?.door.kind === "airstair").map(([id]) => id) : [];

describe.runIf(MOVES)("Test3's doors", () => {
  it.each(jets)("%s: closed from inside and opened again, from anywhere near it", (id) => {
    const { door, stairs } = RIGS[id].cabin!, z = door.inside![1];
    for (const scale of [0.78, 1, 1.08]) for (const x0 of [0, 0.1, door.inside![0], stairs!.sill[0] - 0.05, stairs!.sill[0] + 0.2]) {
      const { w, s, step, press } = stage(id, true, scale), fl = w.floorAt(x0, z) ?? w.floorAt(door.inside![0], z)!;
      w.enterCabin([w.floorAt(x0, z) ? x0 : door.inside![0], fl.y, z], 270);
      step(0.2);
      if (Math.hypot(w.local[0] - door.inside![0], w.local[2] - z) > 0.74) continue; // (too far from it to reach)
      press("Close door");
      const at = `${id} x${scale} from ${x0}`;
      // Clear of the stairs before they come up into the doorway, and all the while after.
      step(7, still, () => { if (s.want === 0 && s.t < 0.75) expect(w.local[0], at).toBeLessThan(door.stowed! - 0.19 * scale); });
      expect(s.t, at).toBe(0);
      expect(w.where, at).toBe("cabin");
      press("Open door");
      step(5);
      expect(s.t, at).toBe(1);
      // And out down the steps.
      w.yaw = 270;
      step(9, { fwd: 1, side: 0, run: false, jump: false });
      expect(w.where, at).toBe("ground");
    }
  });
  it.each(jets)("%s: out of the way when someone else closes it", (id) => {
    const { door, stairs } = RIGS[id].cabin!, z = (stairs!.z[0] + stairs!.z[1]) / 2;
    for (const x of [stairs!.sill[0] - 0.05, stairs!.steps[0].x[1], stairs!.steps.at(-1)!.x[0]]) {
      const { w, s, step } = stage(id, true), fl = w.floorAt(x, z)!;
      w.enterCabin([x, fl.y, z], 270);
      step(0.1);
      s.want = 0;
      step(6);
      expect(w.where === "ground" || w.local[0] < door.stowed! - 0.19, `${id} ${w.where} ${w.local[0]}`).toBe(true);
    }
  });
  it.each([["c172", false], ["c172", true], ["f16", false]] as const)("%s (guest %s): opened, closed and opened again from outside, then in", (id, guest) => {
    const { w, s, step, press, cabin } = stage(id, false, 1, guest), out = cabin.door.outside;
    const ll = (w as unknown as { fromPlayne(x: number, z: number): { lat: number; lon: number } }).fromPlayne(out[0], out[1]);
    w.lat = ll.lat; w.lon = ll.lon;
    step(0.1);
    press("Open door"); step(1.2); expect(s.t).toBe(1);
    expect(w.actionLabel()).toBe("Climb in");
    press("Close door"); step(3); expect(s.t).toBe(0); expect(w.where).toBe("ground");
    press("Open door"); step(1.2); expect(s.t).toBe(1);
    press("Climb in"); expect(w.where).toBe("move");
  });
  // (Owner, 25 Dec 2026: "I propose not allowing the camera to spin around in first person".)
  it.each(Object.keys(RIGS).filter((id) => RIGS[id].cabin))("%s: sitting, you can't turn round to see your own face", (id) => {
    const { w, step, cabin } = stage(id, false), v = w as unknown as { view: string; seat: { facing: number } | null };
    w.enterSeat(cabin.seats[cabin.seats.length - 1]);
    if (!v.seat || w.where !== "seat") throw new Error("not sitting");
    v.view = "first";
    for (const way of [1, -1]) {
      for (let k = 0; k < 60; k++) { w.addLook(way * 12, 0); step(DT); expect(Math.abs(((w.yaw - v.seat.facing + 540) % 360) - 180)).toBeLessThanOrEqual(110.01); }
    }
  });
});
