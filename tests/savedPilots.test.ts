import { expect, it } from "vitest";
import { DEFAULT_LOOK } from "../src/avatar/look.ts";
import { activePilot, addPilot, cleanPilots, deletePilot, isKept, MOST_PILOTS, updatePilot, type SavedPilots } from "../src/avatar/savedPilots.ts";
import { makeSave, readSave } from "../src/game/saveFile.ts";
import { newProgress } from "../src/game/progress.ts";

const none: SavedPilots = { list: [], active: null };

it("keeps, changes and deletes pilots without touching the others", () => {
  const a = addPilot(none, { ...DEFAULT_LOOK, name: "Ava" })!, b = addPilot(a, { ...DEFAULT_LOOK, name: "Ben", hat: "beanie" })!;
  expect(b.list.map((p) => p.look.name)).toEqual(["Ava", "Ben"]);
  expect(activePilot(b)!.look.name).toBe("Ben");
  const c = updatePilot(b, { ...DEFAULT_LOOK, name: "Ben", hat: "helmet" });
  expect(c.list[0]).toEqual(a.list[0]);
  expect(c.list[1].look.hat).toBe("helmet");
  expect(isKept(c, { ...DEFAULT_LOOK, name: "Ben", hat: "beanie" })).toBe(false);
  expect(deletePilot(c)).toEqual({ list: a.list, active: null });
});

it("stops at the limit and cleans what it is given", () => {
  let p = none;
  for (let i = 0; i < MOST_PILOTS; i++) p = addPilot(p, DEFAULT_LOOK)!;
  expect(addPilot(p, DEFAULT_LOOK)).toBeNull();
  expect(cleanPilots({ list: [{ id: "p1", look: { hat: "crown" } }, { id: "p1" }, { id: "<b>" }, null], active: "p9" })).toEqual({ list: [{ id: "p1", look: DEFAULT_LOOK }], active: null });
});

it("goes into the save file and back; old files have none", () => {
  const kept = addPilot(none, { ...DEFAULT_LOOK, name: "Ava" })!, save = makeSave(newProgress(), DEFAULT_LOOK, kept);
  expect(readSave(JSON.stringify(save))!.pilots).toEqual(kept);
  delete save.pilots;
  expect(readSave(JSON.stringify(save))!.pilots).toBeNull();
});
