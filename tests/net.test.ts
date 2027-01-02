import { describe, expect, it } from "vitest";
import { cleanCode, lerpState, makeCode, NetSession, readCtl, readHud, readInput, readState, SAYINGS, type Friend, type NetState } from "../src/net/session.ts";

const state = (over: Partial<NetState> = {}): NetState => ({
  t: 1000, ac: "c172", lat: 36.4, lon: -82.4, alt: 500, hd: 350, p: 2, b: 0, spd: 50, thr: 0.6, fl: 1, gr: true, og: false, in: [0, 0, 0, 0], dr: 0, away: false, ...over,
});

describe("flying with friends", () => {
  it("makes room codes people can read out and type", () => {
    for (let i = 0; i < 50; i++) expect(makeCode()).toMatch(/^[A-Z]+-[A-Z]+-[0-9]{2}$/);
    expect(cleanCode("blue tiger 42")).toBe("BLUE-TIGER-42");
    expect(cleanCode(" Blue-Tiger-42 ")).toBe("BLUE-TIGER-42");
    expect(cleanCode("bluetiger42")).toBe("BLUE-TIGER-42");
    expect(cleanCode("blue")).toBeNull();
    expect(cleanCode("blue tiger")).toBeNull();
  });

  it("checks what friends send", () => {
    const ok = readState({ ...state() } as unknown as Record<string, unknown>);
    expect(ok?.ac).toBe("c172");
    expect(readState({ ...state(), lat: 999 } as unknown as Record<string, unknown>)).toBeNull();
    expect(readState({ ...state(), ac: "<script>" } as unknown as Record<string, unknown>)).toBeNull();
    expect(readState({ ...state(), lat: "36" } as unknown as Record<string, unknown>)).toBeNull();
    // Odd extras are dropped, not trusted.
    const odd = readState({ ...state(), thr: 7, in: [9, "x"], ap: "<b>" } as unknown as Record<string, unknown>)!;
    expect(odd.thr).toBe(0);
    expect(odd.in).toEqual([0, 0, 0, 0]);
    expect(odd.ap).toBeUndefined();
  });

  it("blends between updates the short way round", () => {
    const m = lerpState(state({ t: 0, hd: 350, lat: 36 }), state({ t: 100, hd: 10, lat: 36.001 }), 0.5);
    expect(m.hd).toBeCloseTo(0, 5);
    expect(m.lat).toBeCloseTo(36.0005, 7);
  });

  it("checks where a friend riding along says they are", () => {
    const ok = readState({ ...state(), rd: { id: "ab12cd34", x: 0.4, y: 1.1, z: 2.5, hd: 10, s: 3, sp: 0 } } as unknown as Record<string, unknown>)!;
    expect(ok.rd).toEqual({ id: "ab12cd34", x: 0.4, y: 1.1, z: 2.5, hd: 10, s: 3, sp: 0 });
    expect(readState({ ...state(), rd: { id: "<b>", x: 0, y: 0, z: 0 } } as unknown as Record<string, unknown>)!.rd).toBeUndefined();
    expect(readState({ ...state(), rd: { id: "ab12cd34", x: 900, y: 0, z: 0 } } as unknown as Record<string, unknown>)!.rd).toBeUndefined();
    const m = lerpState(state({ t: 0, rd: { id: "a", x: 0, y: 1, z: 0, hd: 0, s: -1, sp: 1 } }), state({ t: 100, rd: { id: "a", x: 1, y: 1, z: 2, hd: 0, s: -1, sp: 1 } }), 0.5);
    expect(m.rd?.x).toBeCloseTo(0.5, 5);
    expect(m.rd?.z).toBeCloseTo(1, 5);
  });

  it("quick messages are a short fixed list", () => {
    expect(SAYINGS.length).toBeGreaterThan(5);
    for (const t of SAYINGS) expect(t.length).toBeLessThan(24);
  });

  it("checks the messages for sharing the controls", () => {
    expect(readCtl({ c: "ask" })).toEqual({ c: "ask" });
    expect(readCtl({ c: "steal" })).toBeNull();
    const p = readCtl({ c: "pilot", set: { crashes: true, assistLevel: 9, realism: "yes" } })!;
    expect(p).toEqual({ c: "pilot", set: { crashes: true, assistLevel: 3, autoSpeed: false, freeHelp: false, realControls: false, realStalls: false, realism: false, heavy: false, rotorAir: false, autoGear: false } });
    expect(readInput({ r: 0.5, p: -1, t: 0.8, b: 0, sl: 0 })).toEqual({ r: 0.5, p: -1, t: 0.8, b: 0, sl: 0 });
    expect(readInput({ r: 5, p: 0, t: 0 })).toBeNull();
    expect(readInput({ r: 0, p: 0, t: 0, b: 9, sl: "x" })).toEqual({ r: 0, p: 0, t: 0, b: 0, sl: 0 });
    const h = readHud({ spd: 120, alt: 3000, agl: null, fll: [140, "x"], pl: "<b>", ab: "?" })!;
    expect(h.agl).toBeNull();
    expect(h.fll).toEqual([140, 999, 999]);
    expect(h.pl).toBe("");
    expect(h.ab).toBeNull();
    expect(readHud({ spd: "fast", alt: 0 })).toBeNull();
  });

  it("stops drawing a friend who has gone quiet", () => {
    const net = new NetSession();
    const f: Friend = { id: "a", name: "Ava", look: null, snaps: [state({ t: 0 })], offset: performance.now() - 200, heard: 0, direct: true };
    expect(net.stateOf(f)).not.toBeNull();
    f.offset = performance.now() - 12000; // their last update was ~12 s ago
    expect(net.stateOf(f)).toBeNull();
  });
});
