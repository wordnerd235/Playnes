import { describe, expect, it } from "vitest";
import { FreezeLog, note } from "../src/game/freezes.ts";

const at = (over: Partial<Parameters<FreezeLog["frame"]>[0]>) => ({ now: performance.now(), gap: 17, game: 2, draw: 4, ticks: 0, counts: { shaders: 30, pictures: 100 }, ...over });

describe("freezes in the performance numbers", () => {
  it("writes down a stop of two seconds, where the time went and what was new", () => {
    const f = new FreezeLog();
    f.frame(at({}), "0:01");
    note('"Snap roll ★★☆"');
    f.frame(at({ now: performance.now() + 2100, gap: 2090, draw: 2050, counts: { shaders: 31, pictures: 100 } }), "3:41");
    expect(f.lines).toHaveLength(1);
    expect(f.lines[0]).toMatch(/^freeze 2\.1 s at 3:41: drawing .*shaders \+1.*Snap roll/);
    expect(f.lines[0]).not.toContain("pictures");
  });
  it("tells the game, the page and the screen apart", () => {
    const where = (o: object) => {
      const f = new FreezeLog();
      f.frame(at({}), "");
      f.frame(at({ gap: 1000, ...o }), "");
      return /: (\w+) \(/.exec(f.lines[0])?.[1];
    };
    expect(where({ game: 900 })).toBe("game");
    expect(where({ draw: 900 })).toBe("drawing");
    expect(where({ ticks: 9 })).toBe("screen");
    expect(where({ ticks: 0 })).toBe("page");
  });
  it("counts the hitches of the whole flight by cause, and starts afresh with a new one", () => {
    const f = new FreezeLog();
    f.frame(at({}), "");
    f.frame(at({ now: performance.now() - 5000 }), "");
    for (let i = 0; i < 3; i++) f.frame(at({ now: performance.now() - 4000, gap: 90, draw: 80 }), "");
    f.frame(at({ now: performance.now() - 4000, gap: 210, ticks: 3 }), "");
    f.frame(at({ now: performance.now() - 4000, gap: 210, ticks: 3 }), "", true);
    expect(f.summary()).toBe("hitches this flight 4, worst 0.21 s: drawing 3, screen 1");
    f.restart();
    expect(f.summary()).toBe("hitches this flight 0");
  });
  it("leaves out ordinary frames and a hidden page, and keeps the last three", () => {
    const f = new FreezeLog();
    f.frame(at({}), "");
    f.frame(at({ gap: 200 }), "");
    f.frame(at({ gap: 60_000 }), "", true);
    expect(f.lines).toHaveLength(0);
    for (let i = 0; i < 5; i++) f.frame(at({ gap: 400 }), String(i));
    expect(f.lines).toHaveLength(3);
    expect(f.total).toBe(5);
  });
});
