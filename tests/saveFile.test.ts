import { describe, expect, it } from "vitest";
import { DEFAULT_LOOK } from "../src/avatar/look.ts";
import { exportCode, newProgress } from "../src/game/progress.ts";
import { DEFAULT_SETTINGS } from "../src/game/settings.ts";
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

  it("holds the settings but never the map keys", () => {
    const mine = { ...DEFAULT_SETTINGS, googleKey: "secret-1", ionToken: "secret-2", heavy: true, volume: 0.3, leftStick: 7, mapDetail: 4, quality: "high" as const, timeOfDay: "sunset" as const };
    const text = JSON.stringify(makeSave(newProgress(), DEFAULT_LOOK, undefined, new Date(), mine, "tablet"));
    expect(text).not.toMatch(/googleKey|ionToken|secret/);
    const { googleKey: _g, ionToken: _i, ...rest } = mine;
    expect(readSave(text, "tablet")?.settings).toEqual(rest);
    // On another kind of device: its own speed settings stay.
    const phone = readSave(text, "phone")!.settings!;
    expect(phone.heavy).toBe(true);
    expect(phone.quality ?? phone.mapDetail).toBeUndefined();
  });

  it("ignores settings that make no sense, and older files without any", () => {
    const f = { ...makeSave(newProgress(), DEFAULT_LOOK), device: "tablet", settings: { volume: 9, wind: "tornado", heavy: "yes", googleKey: "x", crashes: true } };
    expect(readSave(JSON.stringify(f), "tablet")?.settings).toEqual({ crashes: true });
    expect(readSave(JSON.stringify(makeSave(newProgress(), DEFAULT_LOOK)))?.settings).toBeNull();
  });
});
