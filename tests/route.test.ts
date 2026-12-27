import { describe, expect, it } from "vitest";
import { airportByCode } from "../src/data/airports.ts";
import { angleDiff, bearing, destination, distance } from "../src/sim/geo.ts";
import { FINAL_M, nearestIndex, offRoute, planRoute, turnsFor } from "../src/sim/route.ts";
import { AIRCRAFT } from "../src/data/aircraft.ts";
import { perfFor } from "../src/sim/physics.ts";

const CLT = airportByCode("CLT");

describe("Free Flight route", () => {
  it("starts at the playne along its heading and ends lined up with the runway", () => {
    const pos = destination(CLT, 0, 60000); // 60 km north, flying east
    const r = planRoute(pos, 90, CLT);
    const pts = r.points;
    expect(distance(pts[0], pos)).toBeLessThan(1);
    expect(Math.abs(angleDiff(bearing(pts[0], pts[1]), 90))).toBeLessThan(20);
    const last = pts[pts.length - 1];
    expect(distance(last, r.end!)).toBeLessThan(5);
    // The last 6 km are a straight line along the runway heading.
    const faf = pts[r.finalIndex];
    expect(Math.abs(distance(faf, last) - FINAL_M)).toBeLessThan(20);
    expect(Math.abs(angleDiff(bearing(faf, last), r.heading!))).toBeLessThan(1);
    expect(Math.abs(angleDiff(bearing(pts[r.finalIndex - 2], faf), r.heading!))).toBeLessThan(10);
  });

  it("picks the runway end facing the way you're coming from", () => {
    const fromNorth = planRoute(destination(CLT, 0, 50000), 180, CLT);
    expect(Math.abs(angleDiff(fromNorth.heading!, 180))).toBeLessThan(30);
    const fromSouth = planRoute(destination(CLT, 180, 50000), 0, CLT);
    expect(Math.abs(angleDiff(fromSouth.heading!, 0))).toBeLessThan(30);
  });

  it("is straight in when already lined up on final", () => {
    const first = planRoute(destination(CLT, 0, 50000), 180, CLT);
    const onFinal = destination(first.end!, first.heading! + 180, 4000);
    const r = planRoute(onFinal, first.heading!, CLT);
    expect(r.points.length).toBe(2);
  });

  it("a helicopter flies direct", () => {
    const from = destination(CLT, 45, 30000), r = planRoute(from, 0, CLT, { direct: true });
    expect(r.points[0]).toEqual(from);
    for (const p of r.points.slice(1)) expect(Math.abs(angleDiff(bearing(from, p), 225))).toBeLessThan(1);
    expect(distance(r.points[r.points.length - 1], CLT)).toBeLessThan(1);
    expect(distance(r.points[r.finalIndex], CLT)).toBeGreaterThan(5000);
    expect(planRoute(destination(CLT, 45, 300), 0, CLT, { direct: true }).points.length).toBe(2);
  });

  it("turns back soon when the destination is behind", () => {
    const pos = destination(CLT, 0, 60000);
    const r = planRoute(pos, 0, CLT).points; // flying away from it
    const farthest = Math.max(...r.map((p) => distance(p, CLT)));
    expect(farthest - 60000).toBeLessThan(3500);
  });

  it("progress along a looping route doesn't jump across the loop", () => {
    const pos = destination(CLT, 0, 60000);
    const r = planRoute(pos, 0, CLT).points;
    expect(nearestIndex(r, pos, 0, 6).index).toBeLessThanOrEqual(6);
  });

  it("nearestIndex only moves forward", () => {
    const r = planRoute(destination(CLT, 0, 60000), 90, CLT).points;
    const mid = r[30];
    expect(nearestIndex(r, mid).index).toBe(30);
    expect(nearestIndex(r, r[5], 30).index).toBeGreaterThanOrEqual(30);
  });

  /** The tightest bend of a path, metres (circle through each three points around at least 2 degrees). */
  const tightest = (pts: { lat: number; lon: number }[]) => {
    let r = Infinity;
    for (let i = 1; i < pts.length - 1; i++) {
      const a = distance(pts[i - 1], pts[i]), b = distance(pts[i], pts[i + 1]);
      const turn = Math.abs(angleDiff(bearing(pts[i], pts[i + 1]), bearing(pts[i - 1], pts[i]))) * (Math.PI / 180);
      if (turn > 0.035) r = Math.min(r, (a + b) / 2 / turn);
    }
    return r;
  };
  const fixed = AIRCRAFT.filter((a) => a.kind !== "helicopter");

  it("never bends tighter than the playne turns: every playne, slow and fast, from every side", () => {
    expect(fixed.length).toBeGreaterThan(10);
    for (const ac of fixed) {
      const p = perfFor(ac);
      for (const speed of [p.vapp * 1.2, p.vclimb, p.vclimb * 1.6])
        for (const km of [4, 9, 20, 60, 400])
          for (let from = 0; from < 360; from += 45)
            for (let hdg = 0; hdg < 360; hdg += 60) {
              const t = turnsFor({ speed, vclimb: p.vclimb, vapp: p.vapp, fighter: ac.kind === "fighter" });
              const pos = destination(CLT, from, km * 1000);
              const r = planRoute(pos, hdg, CLT, { turns: t });
              const bend = tightest(r.points);
              if (r.finalIndex > 0) expect(bend, `${ac.id} ${Math.round(speed)} m/s ${km} km from ${from} heading ${hdg}`).toBeGreaterThan(Math.min(t.first, t.last) * 0.93);
              expect(r.points.every((q) => Number.isFinite(q.lat) && Number.isFinite(q.lon))).toBe(true);
              expect(distance(r.points[r.points.length - 1], r.end!)).toBeLessThan(5);
            }
    }
  });

  it("a fast jet gets wider turns than a Cessna, and a takeoff starts straight ahead", () => {
    const turns = (id: string, speed: number, onGround = false) => {
      const ac = AIRCRAFT.find((a) => a.id === id)!, p = perfFor(ac);
      return turnsFor({ speed, vclimb: p.vclimb, vapp: p.vapp, fighter: ac.kind === "fighter", onGround });
    };
    expect(turns("c172", 55).first).toBeLessThan(700);
    expect(turns("global8000", 150).first).toBeGreaterThan(3000);
    expect(turns("f16", 250).first).toBeGreaterThan(5000);
    const t = turns("global8000", 0, true);
    const pos = destination(CLT, 90, 60000);
    const r = planRoute(pos, 0, CLT, { turns: t }).points;
    for (const q of r.filter((q, i) => i > 0 && distance(q, pos) < t.lead)) expect(Math.abs(angleDiff(bearing(pos, q), 0))).toBeLessThan(1);
  });

  it("knows how far off the line you are between two points far apart", () => {
    const line = [destination(CLT, 270, 20000), destination(CLT, 90, 20000)];
    expect(offRoute(line, destination(CLT, 0, 900), 0)).toBeGreaterThan(800);
    expect(offRoute(line, destination(CLT, 0, 900), 0)).toBeLessThan(1000);
  });
});
