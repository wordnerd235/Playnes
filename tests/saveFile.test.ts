import { describe, expect, it } from "vitest";
import { DEFAULT_LOOK } from "../src/avatar/look.ts";
import { exportCode, newProgress } from "../src/game/progress.ts";
import { makeSave, readSave, saveFileName } from "../src/game/saveFile.ts";

describe("save file", () => {
  it("holds progress and the pilot, and reads back", () => {
    const p = newProgress();
    p.wings = 1134;
    p.planes.push("f16");
    p.flights = 42;
    const pilot = { ...DEFAULT_LOOK, name: "Captain", hairStyle: "long" as const };
    const text = JSON.stringify(makeSave(p, pilot, undefined, new Date(2026, 11, 22)));
    const got = readSave(text)!;
    expect(got.progress.wings).toBe(1134);
    expect(got.progress.planes).toContain("f16");
    expect(got.progress.flights).toBe(42);
    expect(got.pilot?.name).toBe("Captain");
    expect(got.pilot?.hairStyle).toBe("long");
    expect(text).not.toMatch(/googleKey|ionToken/);
    expect(saveFileName(new Date(2026, 11, 22))).toBe("playnes-save-2026-12-22.json");
  });

  it("old backup codes still load (no pilot in them); other files don't", () => {
    const p = newProgress();
    p.wings = 7;
    expect(readSave(exportCode(p))?.progress.wings).toBe(7);
    expect(readSave(exportCode(p))?.pilot).toBeNull();
    expect(readSave("hello")).toBeNull();
    expect(readSave('{"game":"Other","progress":{}}')).toBeNull();
    expect(readSave('{"game":"Playnes","progress":{"wings":-5,"planes":["nope"]}}')?.progress.wings).toBe(0);
  });
});
