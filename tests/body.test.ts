import { describe, expect, it } from "vitest";
import { BODY_LEN, lerpBody, packBody, readBody, unpackBody } from "../src/net/body.ts";
import { JOINT_NAMES } from "../src/avatar/rig.ts";
import { JOINT_NAMES as NEXT } from "../src/next/rig.ts";
import { MOVES } from "../src/next/moves.ts";
import { C172 } from "../src/next/rig-c172.ts";
import { lerpState, readState, type NetState } from "../src/net/session.ts";

const cabin = { ...C172.cabin!, door: C172.guestDoor! };
const climb = (seat: number, right = true) => MOVES!.climb({ cabin: right ? cabin : C172.cabin!, seat: cabin.seats[seat], scale: 1, hat: "none", from: [right ? -1.3 : 1.3, 0, 0.6], yaw: right ? -90 : 90 });

describe("friends see each other move", () => {
  it("both kinds of pilot have the same joints, in the same order", () => expect(NEXT).toEqual(JOINT_NAMES));

  it("a pose arrives as it was sent", () => {
    const g = climb(1).at(0.5), b = { inside: true, root: g.root, yaw: g.yaw, scale: g.scale, pose: g.pose }, sent = JSON.parse(JSON.stringify(packBody(b)));
    expect(readBody(sent)).toEqual(sent); // (with the wrists and upper arms when they turn: 9 numbers more)
    expect(JSON.stringify(sent).length).toBeLessThan(260);
    const got = unpackBody(readBody(sent)!);
    expect(got.inside).toBe(true);
    got.root.forEach((v, i) => expect(v).toBeCloseTo(g.root[i], 2));
    for (const [j, t] of Object.entries(g.pose.turns)) t.forEach((v, i) => expect(got.pose.turns[j as keyof typeof got.pose.turns]![i]).toBeCloseTo(v, 1));
  });

  it("nonsense is dropped", () => {
    const ok = packBody({ inside: false, root: [0, 0, 0], yaw: 0, scale: 1, pose: { turns: {}, drop: 0 } });
    expect(readBody(ok)).toEqual(ok);
    expect(readBody(ok.slice(1))).toBeUndefined();
    expect(readBody(ok.map((v, i) => (i === 12 ? NaN : v)))).toBeUndefined();
    expect(readBody(ok.map((v, i) => (i === 1 ? 5000 : v)))).toBeUndefined();
    expect(readBody(ok.map((v, i) => (i === 5 ? 0 : v)))).toBeUndefined();
    expect(readBody("x")).toBeUndefined();
  });

  it("blends between updates, and jumps when the place jumps", () => {
    const at = (x: number, yaw: number) => packBody({ inside: true, root: [x, 0, 0], yaw, scale: 1, pose: { turns: { legL: [x, 0] }, drop: 0 } });
    const m = unpackBody(lerpBody(at(0, 350), at(1, 10), 0.5));
    expect(m.root[0]).toBeCloseTo(0.5, 5);
    expect(((m.yaw % 360) + 360) % 360).toBeCloseTo(0, 5);
    expect(m.pose.turns.legL![0]).toBeCloseTo(0.5, 5);
    expect(lerpBody(at(0, 0), at(9, 0), 0.4)[1]).toBe(0);
  });

  it("carries turned wrists only while there are any, and blends in and out of them", () => {
    const body = (hands?: [[number, number, number], [number, number, number]]) => packBody({ inside: true, root: [0, 0, 0], yaw: 0, scale: 1, pose: { turns: {}, drop: 0, hands } });
    const flat = body([[0, 0, 0], [0, 0, 0]]), held = body([[0.4, 0, -0.2], [0, 0.6, 0]]);
    expect(flat.length).toBe(BODY_LEN);
    expect(readBody(held)).toEqual(held);
    expect(unpackBody(held).pose.hands).toEqual([[0.4, 0, -0.2], [0, 0.6, 0]]);
    expect(unpackBody(lerpBody(flat, held, 0.5)).pose.hands![1][1]).toBeCloseTo(0.3);
    expect(readBody(held.slice(0, -1))).toBeUndefined();
  });

  it("travels with the rest of a friend's state; older games that don't send it are fine", () => {
    const s = { t: 0, ac: "c172", lat: 1, lon: 1, alt: 0, hd: 0, p: 0, b: 0, spd: 0, thr: 0, fl: 0, gr: true, og: true, in: [0, 0, 0, 0], dr: 0, away: true, dg: 0.5, fg: packBody({ inside: true, root: [1, 0, 0], yaw: 0, scale: 1, pose: { turns: {}, drop: 0 } }) };
    const got = readState(s as unknown as Record<string, unknown>)!;
    expect(got.fg).toEqual(s.fg);
    expect(got.dg).toBe(0.5);
    const old = readState({ ...s, fg: undefined, dg: undefined } as unknown as Record<string, unknown>)!;
    expect(old.fg).toBeUndefined();
    expect(lerpState(old, got as NetState, 0.9).fg).toEqual(s.fg);
  });
});

describe("the Cessna's right door", () => {
  it("is the left one's mirror image", () => {
    const l = climb(0, false), r = climb(1);
    for (const u of [0, 0.3, 0.6, 0.8]) {
      const a = l.at(u), b = r.at(u);
      expect(b.root[0]).toBeCloseTo(-a.root[0], 1);
      expect(b.root[1]).toBeCloseTo(a.root[1], 1);
    }
  });
  it("never takes a passenger through the pilot's seat", () => {
    for (const n of [1, 2]) for (let u = 0; u < (n === 1 ? 1 : 0.85); u += 0.02) expect(climb(n).at(u).root[0]).toBeLessThan(0);
  });
  it("ends in the seat", () => {
    for (const n of [1, 2, 3]) expect(Math.abs(climb(n).at(1).root[0] - cabin.seats[n].hip[0])).toBeLessThan(0.05);
  });
});
