import { describe, expect, it, beforeAll } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import { AIRCRAFT, NEW_AIRCRAFT } from "../src/data/aircraft.ts";
import { AIRPORTS, airportByCode } from "../src/data/airports.ts";
import { allLines, lineKey, speakable, LINES } from "../src/data/lines.ts";
import { buy, canBuy, charterRewards, exportCode, freeLandingRewards, importCode, landedBefore, newProgress, recordLanding, ringRewards, takeoffBonus, total } from "../src/game/progress.ts";
import { makeRunway, pickEnd, runwayCoords, runwayPoint } from "../src/game/runway.ts";
import { bearing, distance, NM } from "../src/sim/geo.ts";

beforeAll(() => {
  // progress.ts uses btoa/atob, available in Node 18+.
  expect(typeof btoa).toBe("function");
});

describe("data", () => {
  it("TRI to CLT is about 104 nm", () => {
    expect(distance(airportByCode("TRI"), airportByCode("CLT")) / NM).toBeCloseTo(104, 0);
  });

  it("every aircraft has a unique id and a model file", () => {
    const ids = new Set(AIRCRAFT.map((a) => a.id));
    expect(ids.size).toBe(AIRCRAFT.length);
    for (const a of AIRCRAFT) expect(existsSync(`${NEW_AIRCRAFT.includes(a) ? "public-next" : "public"}/models/${a.id}.glb`), a.id).toBe(true);
  });

  it("unlock prices rise with the hangar order", () => {
    const prices = AIRCRAFT.flatMap((a) => (a.unlock.type === "wings" ? [a.unlock.price] : []));
    expect([...prices].sort((x, y) => x - y)).toEqual(prices);
  });

  it("runway ends are about the published length apart", () => {
    for (const ap of AIRPORTS) {
      const [a, b] = ap.runway.ends;
      const ft = distance(a, b) / 0.3048;
      expect(Math.abs(ft - ap.runway.lengthFt) / ap.runway.lengthFt, ap.code).toBeLessThan(0.05);
    }
  });
});

describe("runways", () => {
  it("picks the runway direction closest to the course", () => {
    const tri = airportByCode("TRI");
    expect(pickEnd(tri, 225).end.id).toBe("23");
    expect(pickEnd(tri, 40).end.id).toBe("5");
  });

  it("round-trips runway coordinates", () => {
    const tri = airportByCode("TRI");
    const { end, other } = pickEnd(tri, 225);
    const r = makeRunway(tri, end, other, 450, 460);
    const p = runwayPoint(r, 1000, 20);
    const c = runwayCoords(r, p);
    expect(c.s).toBeCloseTo(1000, -1);
    expect(c.x).toBeCloseTo(20, 0);
    expect(r.heading).toBeCloseTo(bearing(end, other), 5);
  });
});

describe("progress", () => {
  it("backup codes round-trip and reject tampering", () => {
    const p = newProgress();
    p.wings = 321;
    p.lessonsDone = ["l1", "l2"];
    const code = exportCode(p);
    expect(importCode(code)?.wings).toBe(321);
    expect(importCode(code.replace(/.$/, code.endsWith("A") ? "B" : "A"))).toBeNull();
    expect(importCode("hello")).toBeNull();
  });

  it("buying spends Wings once", () => {
    const p = newProgress();
    const pc12 = AIRCRAFT.find((a) => a.id === "pc12")!;
    expect(canBuy(p, pc12)).toBe(false);
    p.wings = 100;
    expect(buy(p, pc12)).toBe(true);
    expect(p.wings).toBe(25);
    expect(buy(p, pc12)).toBe(false);
  });

  it("charters pay more for longer trips and bigger playnes", () => {
    const trip = (distanceNm: number, seats: number) => total(charterRewards({ from: "CLT", to: "TRI", distanceNm, seats, stars: 0, butter: false, newLanding: false }));
    expect(trip(104, 4)).toBe(31); // Cessna, Charlotte to Tri-Cities
    expect(trip(104, 19)).toBeGreaterThan(trip(104, 10));
    expect(trip(104, 10)).toBeGreaterThan(trip(104, 4));
    expect(trip(300, 6)).toBeGreaterThan(trip(104, 6) * 2.3);
    const full = charterRewards({ from: "CLT", to: "TRI", distanceNm: 104, seats: 4, stars: 3, butter: true, newLanding: true });
    expect(total(full)).toBe(31 + 15 + 5 + 20);
  });

  it("free flight trips pay by distance between airports; circuits pay little", () => {
    const trip = total(freeLandingRewards({ from: "CLT", to: "TRI", distanceNm: 104, stars: 2, butter: false, newLanding: false }));
    const circuit = total(freeLandingRewards({ from: "TRI", to: "TRI", distanceNm: 0, stars: 2, butter: false, newLanding: false }));
    expect(trip).toBe(8 + 4);
    expect(circuit).toBe(2 + 4);
    expect(total(freeLandingRewards({ from: null, to: "TRI", distanceNm: 0, stars: 0, butter: false, newLanding: true }))).toBe(2 + 20);
  });

  it("lesson rings pay per ring, plus a bonus for all of them", () => {
    expect(total(ringRewards(12, 15))).toBe(12);
    expect(total(ringRewards(15, 15))).toBe(15 + 5);
    expect(ringRewards(0, 0)).toEqual([]);
  });

  it("first takeoff from an airport pays once", () => {
    const p = newProgress();
    expect(takeoffBonus(p, "TRI")).toBe(10);
    expect(takeoffBonus(p, "TRI")).toBe(0);
    expect(p.wings).toBe(10);
    expect(p.airportsDeparted).toEqual(["TRI"]);
  });
});

describe("voice lines", () => {
  it("keys are stable and unique", () => {
    expect(lineKey(LINES.welcome)).toBe(lineKey({ ...LINES.welcome }));
    const lines = allLines();
    expect(new Set(lines.map(lineKey)).size).toBe(lines.length);
  });

  it("every line has a generated audio file", () => {
    const manifest = JSON.parse(readFileSync("public/audio/voice/manifest.json", "utf8")) as Record<string, string>;
    // (The stunt biplane's lines wait for the owner's word on the map key's use; until then the device's own voice says them.)
    const waiting = new Set<string>(Object.entries(LINES).filter(([k]) => k.startsWith("stunt")).map(([, l]) => (l as { text: string }).text));
    const missing = allLines().filter((l) => !manifest[lineKey(l)] && !waiting.has(l.text) && !/stunt biplane/i.test(l.text));
    expect(missing.map((l) => l.text)).toEqual([]);
  });

  it("makes the callsign pronounceable", () => {
    expect(speakable("Playnes one two three")).toBe("Planes one two three");
    expect(speakable("Next stop, St. Louis! St George Tower.")).toBe("Next stop, Saint Louis! Saint George Tower.");
  });

  it("every airport's own lines are in its folder, and the offline download takes only those inside the offline map", async () => {
    const { voiceLines } = await import("../src/data/lines.ts");
    const { voiceFiles } = await import("../src/game/offline.ts");
    const groups = new Set(voiceLines().map((x) => x.group).filter(Boolean));
    expect(groups.size).toBe(412); // every airport but the 12 hand-made ones
    expect(groups.has("TRI")).toBe(false);
    const manifest = { a: "0001.mp3", b: "AGS/0002.mp3", c: "ABE/0003.mp3", d: "LAX/0004.mp3" };
    const meta = JSON.parse(readFileSync("public/world/world.json", "utf8"));
    expect(voiceFiles(manifest, meta)).toEqual(["0001.mp3", "AGS/0002.mp3"]); // Augusta is on the offline map
  });
});

describe("landing records (solo charters and the sky guide)", () => {
  it("a charter landing makes the next charter there solo but keeps the Free Flight sky guide", () => {
    const p = newProgress();
    expect(landedBefore(p, "TRI")).toBe(false); // home base is stamped, but not landed at
    recordLanding(p, "CLT", false);
    expect(landedBefore(p, "CLT")).toBe(true);
    expect(p.freeLandedAt.includes("CLT")).toBe(false);
    recordLanding(p, "AVL", true);
    expect(landedBefore(p, "AVL")).toBe(true);
    expect(p.freeLandedAt).toEqual(["AVL"]);
  });

  it("older saves carry charter destinations and passport stamps over (not the home stamp)", () => {
    const old = { ...newProgress(), airportsVisited: ["TRI", "AVL"], chartersDone: ["AVL-TRI"] } as Record<string, unknown>;
    delete old.landedAt;
    delete old.freeLandedAt;
    const p = importCode(exportCode(old as never))!;
    expect(p.landedAt.sort()).toEqual(["AVL", "TRI"]);
    expect(p.freeLandedAt).toEqual([]);
    const fresh = { ...newProgress(), airportsVisited: ["TRI"] } as Record<string, unknown>;
    delete fresh.landedAt;
    expect(importCode(exportCode(fresh as never))!.landedAt).toEqual([]);
  });
});
