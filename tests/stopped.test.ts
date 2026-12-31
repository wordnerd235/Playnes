import { beforeEach, expect, it, vi } from "vitest";
import { flightOver, noteFlying, stoppedFlight, stoppedText } from "../src/game/stopped.ts";

const kept = new Map<string, string>();
beforeEach(() => {
  kept.clear();
  vi.stubGlobal("localStorage", { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) });
});
const MIN = 60_000, now = 1e12;

it("a flight the device stopped is told once, one that ended is not", () => {
  noteFlying({ from: now - 24 * MIN, t: now, d: "f16, 120 tiles" });
  const n = stoppedFlight(now + MIN);
  expect(n && stoppedText(n)).toBe("stopped after 24 min: f16, 120 tiles");
  expect(stoppedFlight(now + MIN)).toBeNull();
  noteFlying({ from: now, t: now, d: "" });
  flightOver();
  expect(stoppedFlight(now)).toBeNull();
});
it("old or broken notes mean nothing", () => {
  noteFlying({ from: now, t: now, d: "" });
  expect(stoppedFlight(now + 8 * 24 * 60 * MIN)).toBeNull();
  kept.set("playnes.flying", "{oops");
  expect(stoppedFlight(now)).toBeNull();
});
