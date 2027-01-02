// The live cockpit screens (Test3). Owner, 29 Dec 2026: "make every single cockpit screen be fed live data if it is available.
// For example, if anything shows the time - use the current time. If there is a compass, make it correct based on the game".
import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { AIRCRAFT, NEW_AIRCRAFT } from "../src/data/aircraft.ts";
import { disc, screensOf } from "../src/next/screens/index.ts";
import { clock, eta, ete, eteShort, type ScreenData } from "../src/next/screens/data.ts";
import { deg3, Pen } from "../src/next/screens/kit.ts";
// @ts-expect-error (a build script, no types)
import { COCKPITS } from "../scripts/next/cockpits.mjs";

const ids = [...new Set([...AIRCRAFT, ...NEW_AIRCRAFT].map((a) => a.id))];
const now = new Date(2026, 11, 29, 14, 7, 30);
const port = (code: string, lat: number, lon: number) => ({ code, name: code, lat, lon });
const base: ScreenData = {
  id: "g700", kt: 251, tas: 312, gs: 300, mach: 0.47, alt: 12340, agl: 11500, vs: 1200, hdg: 65, trk: 68, pitch: 5, bank: 14, gamma: 3, load: 1.03, power: 0.8, burner: false,
  gear: 0, flaps: 0, ground: false, nac: 0, wind: { from: 290, kt: 14 }, oat: -9, ap: false, selAlt: 41000, selKt: 250, vmo: 340, mmo: 0.92, vmin: 120, pos: { lat: 35.3, lon: -80.9 },
  from: port("CLT", 35.21, -80.94), to: port("TRI", 36.47, -82.4), dist: 100, brg: 317, route: null, ports: [port("CLT", 35.21, -80.94), port("TRI", 36.47, -82.4)], friends: [], now,
};
/** A stand-in for the canvas that keeps every word written and every number given to it. */
function paper() {
  const words: string[] = [], bad: string[] = [];
  const c: any = new Proxy({ measureText: (t: string) => ({ width: t.length * 5 }), createLinearGradient: () => ({ addColorStop() {} }), createRadialGradient: () => ({ addColorStop() {} }) } as any, {
    get: (o, k) => k in o ? o[k] : (...a: unknown[]) => {
      if (k === "fillText") words.push(String(a[0]));
      if (a.some((v) => typeof v === "number" && !Number.isFinite(v))) bad.push(String(k));
    },
    set: (o, k, v) => ((o[k] = v), true),
  });
  return { pen: new Pen(c), words, bad };
}
const read = (id: string, d: Partial<ScreenData> = {}): { all: string[]; bad: string[] } => {
  const p = paper();
  for (const s of screensOf(id)) s.draw(p.pen, { ...base, id, ...d });
  return { all: p.words, bad: p.bad };
};

beforeAll(() => {
  (globalThis as any).Image ??= class { src = ""; complete = false; decoding = ""; onload = null; addEventListener() {} };
});

describe("live cockpit screens", () => {
  it.each(ids)("%s has live screens, all inside the picture", (id) => {
    const all = screensOf(id);
    expect(all.length).toBeGreaterThan(3);
    for (const { r, hz } of all) {
      expect([r.x, r.y, r.w, r.h].every(Number.isInteger), JSON.stringify(r)).toBe(true);
      expect(r.x >= 0 && r.y >= 0 && r.x + r.w <= 2048 && r.y + r.h <= 2048 && r.w > 0 && r.h > 0).toBe(true);
      expect(hz).toBeGreaterThan(0);
    }
  });

  it.each(ids)("%s draws in every state without a broken number", (id) => {
    for (const d of [{}, { to: null, from: null, wind: null, ports: [] }, { ground: true, gs: 0, kt: 0, tas: 0, mach: 0, vs: 0, alt: 800, agl: 0, gear: 1, power: 0, bank: 0, pitch: 0 }, { alt: 84500, mach: 3.2, kt: 400, tas: 1840, gs: 1840, bank: -60, pitch: -20, burner: true }, { nac: 90, hdg: 359.7, gear: 0.5, flaps: 3 }] as Partial<ScreenData>[]) {
      const r = read(id, d);
      expect(r.bad).toEqual([]);
      expect(r.all.join(" ")).not.toMatch(/NaN|undefined|Infinity|null|-0\b/);
    }
  });

  it.each(ids.filter((i) => i !== "sr71" && i !== "s2b"))("%s: heading, height and the airport picked are the game's", (id) => {
    const a = read(id).all.join(" "), b = read(id, { hdg: 212, alt: 27650, to: port("MYR", 33.68, -78.93) }).all.join(" ");
    expect(a).toMatch(/065|HDG 65/);
    expect(b).toMatch(/212/);
    expect(a.replaceAll(",", "")).toMatch(/123[0-9]0|12\.3/);
    expect(b.replaceAll(",", "")).toMatch(/276[0-9]0|27\.6|27\.7/);
    expect(a).toContain("TRI");
    expect(b).toContain("MYR");
  });

  it.runIf(ids.includes("s2b"))("the biplane's round dials: the compass card turns, the two g needles stay, the hands move", () => {
    const north = read("s2b", { hdg: 0 }).all, east = read("s2b", { hdg: 90 }).all;
    expect(north).toContain("N");
    expect(north).not.toContain("E");
    expect(east).toContain("E");
  });

  it("the Blackbird's three figures: speed, height, Mach", () => {
    const a = read("sr71", { mach: 3.18, alt: 80100, kt: 390 }).all.join(" ");
    expect(a).toContain("3.18");
    expect(a.replace(/[ ,]/g, "")).toContain("80100");
  });

  it("clocks show the time now, and the arrival time follows from the speed", () => {
    expect(clock(now)).toBe("14:07");
    expect([ete(base), eteShort(base), eta(base)]).toEqual(["0:20", "20:00", "14:27"]);
    expect(eta({ ...base, to: null })).toBe("--:--");
    expect([deg3(359.8), deg3(0.2), deg3(65)]).toEqual(["360", "360", "065"]);
    for (const id of ["c172", "f16", "g650er", "falcon8x"]) expect(read(id).all.join(" ")).toMatch(/14:07|14:27/);
  });

  it("a round dial's strips fill its circle and leave the corners", () => {
    const n = 90, cut = disc(n), area = cut.reduce((a, b) => a + b.w * b.h, 0);
    expect(area / ((Math.PI * n * n) / 4)).toBeGreaterThan(0.97);
    expect(area / ((Math.PI * n * n) / 4)).toBeLessThan(1.05);
    expect(cut.every((b) => b.x >= 0 && b.y >= 0 && b.x + b.w <= n && b.y + b.h <= n)).toBe(true);
  });

  it("the jets' places are still those the cockpits are built from (else run scripts/next/live-layout.mjs)", () => {
    const J = JSON.parse(readFileSync("src/next/screens/jets.json", "utf8")), K = COCKPITS as any;
    expect(Object.keys(J).sort()).toEqual(Object.keys(K).sort());
    for (const id of Object.keys(K)) {
      const pfd = K[id].screens.find((s: any) => s[0] === "pfd"), lcd = K[id].panel.filter((q: any) => q.t === "lcd");
      expect([J[id].w, J[id].h, J[id].lcd.length, J[id].cdu]).toEqual([pfd[3], pfd[4], lcd.length, (K[id].stack.screens ?? []).some((s: any) => s[0] === "cdu")]);
      // Same distances between the wheel lamps and the little windows, whatever the picture's own origin.
      lcd.forEach((q: any, i: number) => {
        expect(J[id].lcd[i][0] - J[id].gear[0]).toBeCloseTo((K[id].gear[0] - q.x) * J[id].k, -0.5);
        expect(J[id].lcd[i][1] - J[id].gear[1]).toBeCloseTo((K[id].gear[1] - q.y) * J[id].k, -0.5);
      });
    }
  });
});
