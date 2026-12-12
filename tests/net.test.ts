import { describe, expect, it } from "vitest";
import { cleanCode, lerpState, makeCode, readState, type NetState } from "../src/net/session.ts";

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
});
