// @vitest-environment happy-dom
// The menus, pressed the way a player presses them: home, Flight School, charters, Free Flight, hangar,
// results and grown-up settings, in a pretend page (no pictures or 3D).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AIRCRAFT, carriesPassengers } from "../src/data/aircraft.ts";
import { AIRPORTS, airportByCode, setPlayableArea } from "../src/data/airports.ts";
import { LINES, type Line } from "../src/data/lines.ts";
import type { FlightResult, FreeSnapshot, Mission } from "../src/game/flight.ts";
import { charterPlaneAt, newProgress, type Progress } from "../src/game/progress.ts";
import { runwayFits } from "../src/game/flightPlan.ts";
import { DEFAULT_SETTINGS, type Settings } from "../src/game/settings.ts";
import { distance, NM } from "../src/sim/geo.ts";
import { perfFor } from "../src/sim/physics.ts";
import { LESSONS, Screens, type RejoinInfo, type ScreenHost } from "../src/ui/screens.ts";

vi.mock("../src/ui/planeSpin.ts", () => ({ mountPlaneSpinner: () => {} }));

const texts = (sel: string) => [...document.querySelectorAll(sel)].map((e) => e.textContent ?? "");
const one = (sel: string): HTMLElement => {
  const e = document.querySelector<HTMLElement>(sel);
  if (!e) throw new Error(`nothing on screen matches ${sel}`);
  return e;
};
const button = (words: string): HTMLButtonElement => {
  const e = [...document.querySelectorAll<HTMLButtonElement>("button")].filter((b) => (b.textContent ?? "").includes(words) || b.getAttribute("aria-label")?.includes(words));
  if (!e.length) throw new Error(`no button says "${words}"`);
  return e[e.length - 1];
};
const title = () => one("h1").textContent;
const input = (id: string) => one(`#${id}`) as HTMLInputElement;

function setup(over: { progress?: Partial<Progress>; settings?: Partial<Settings>; save?: FreeSnapshot | null; rejoin?: RejoinInfo | null; worldKind?: string } = {}) {
  document.body.replaceChildren();
  const did = { said: [] as string[], missions: [] as Mission[], sounds: [] as string[], saved: 0, settings: [] as boolean[], lesson1: 0, speedTest: 0, group: 0, back: [] as object[] };
  let rejoin = over.rejoin ?? null;
  const host: ScreenHost = {
    progress: { ...newProgress(), ...over.progress }, settings: { ...DEFAULT_SETTINGS, ...over.settings }, worldKind: over.worldKind ?? "google", worldNote: "",
    say: (l: Line, cut?: boolean) => { if (cut) did.said.length = 0; did.said.push(l.text); },
    useMapPad() {}, leftScreen() {}, sfx: (n) => did.sounds.push(n),
    saveProgress: () => { did.saved++; }, saveSettings: (reload) => { did.settings.push(reload); }, startMission: (m) => { did.missions.push(m); },
    freeSave: over.save ?? null, clearFreeSave() { this.freeSave = null; }, completeLesson1: () => { did.lesson1++; }, runSpeedTest: () => { did.speedTest++; },
    openGroup: () => { did.group++; }, groupLabel: () => "Fly with friends", rejoin: () => rejoin, resumeWithFriends: (h) => { did.back.push(h); },
  };
  const s = new Screens(document.body, host);
  return { s, host, did, p: host.progress, setRejoin: (r: RejoinInfo | null) => { rejoin = r; s.updateRejoin(); } };
}

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  setPlayableArea(null);
});
afterEach(() => {
  vi.useRealTimers();
  setPlayableArea(null);
});

const hold = (e: HTMLElement, ms: number) => {
  e.dispatchEvent(new Event("pointerdown", { bubbles: true, cancelable: true }));
  vi.advanceTimersByTime(ms);
  e.dispatchEvent(new Event("pointerup", { bubbles: true }));
};

describe("title and home", () => {
  it("starts on a tap, and home leads to every part of the game and back", () => {
    const t = setup({ progress: { wings: 123, selectedPlane: "c172" } });
    let started = 0;
    t.s.title(() => started++);
    button("Tap to fly").click();
    expect(started).toBe(1);
    t.s.home();
    expect(title()).toBe(`At ${airportByCode("TRI").spoken}`);
    expect(one(".wings-pill b").textContent).toBe("123");
    expect(texts(".home-card .home-label")).toEqual(["Flight School", "Charter Flights", "Free Flight", "Hangar"]);
    expect(one(".home-card.school").textContent).toContain(`Next: ${LESSONS[0].title}`);
    for (const [card, name] of [["school", "Flight School"], ["charter", "Charter Flights"], ["free", "Free Flight"], ["hangar", "Hangar"]]) {
      one(`.home-card.${card}`).click();
      expect(title()).toBe(name);
      button("Back").click();
      expect(title()).toContain("At ");
    }
  });
  it("grown-up settings need a long press", () => {
    const t = setup();
    let opened = 0;
    t.s.onParent = () => opened++;
    t.s.home();
    hold(one(".parent-btn"), 900);
    vi.advanceTimersByTime(3000);
    expect(opened).toBe(0);
    hold(one(".parent-btn"), 1600);
    expect(opened).toBe(1);
  });
  it("in a group: the way back to friends, following who's flying", () => {
    const t = setup();
    t.s.home();
    expect(one(".rejoin-box").hidden).toBe(true);
    t.setRejoin({ airport: { code: "CLT", name: "Charlotte" }, friends: [{ id: "a", name: "Sam", flying: true }] });
    expect(one(".rejoin-box").hidden).toBe(false);
    button("Next to Sam").click();
    button("Start at Charlotte").click();
    expect(t.did.back).toEqual([{ friend: "a" }, { airport: "CLT" }]);
    t.setRejoin(null);
    expect(one(".rejoin-box").hidden).toBe(true);
  });
});

describe("Flight School", () => {
  it("opens lessons in order", () => {
    const t = setup({ progress: { lessonsDone: ["l1", "l2"] } });
    t.s.school();
    const tiles = [...document.querySelectorAll<HTMLElement>(".lesson")];
    expect(tiles).toHaveLength(LESSONS.length);
    expect(tiles.map((e) => (e.classList.contains("done") ? "done" : e.classList.contains("next") ? "next" : "locked"))).toEqual(["done", "done", "next", ...LESSONS.slice(3).map(() => "locked")]);
    tiles[3].click();
    expect(t.did.missions).toEqual([]);
    expect(t.did.said).toEqual([LINES.schoolLocked.text]);
    tiles[2].click();
    tiles[1].click();
    expect(t.did.missions).toEqual([{ kind: "lesson", lesson: "l3", airport: "TRI" }, { kind: "lesson", lesson: "l2", airport: "TRI" }]);
  });
  const spots = () => [...document.querySelectorAll<HTMLElement>(".meet-spot")];
  const press = (e: HTMLElement) => e.dispatchEvent(new Event("pointerdown", { bubbles: true, cancelable: true }));
  it("meeting the playne: done once every part is found, by finger or keyboard", () => {
    const t = setup();
    t.s.startLesson("l1");
    expect(spots()).toHaveLength(5);
    press(spots()[0]);
    press(spots()[0]);
    expect(t.did.said).toEqual([LINES.l1Wings.text]);
    expect(document.querySelectorAll(".meet-chip.found")).toHaveLength(1);
    for (const e of spots().slice(1)) e.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 0 }));
    expect(t.did.lesson1).toBe(0);
    vi.advanceTimersByTime(3000);
    expect(t.did.lesson1).toBe(1);
  });
  it("left before the end: no result over the menu", () => {
    const t = setup();
    t.s.lessonMeet();
    spots().forEach(press);
    button("Back").click();
    vi.advanceTimersByTime(5000);
    expect(t.did.lesson1).toBe(0);
  });
});

describe("charters", () => {
  const board = () => [...document.querySelectorAll<HTMLElement>(".charter-card")];
  it("three trips the playne can make, from any airport and in any playne", () => {
    const from = AIRPORTS.filter((_, i) => i % 9 === 0).map((a) => a.code);
    for (const ac of AIRCRAFT)
      for (const [i, code] of from.entries()) {
        if ((i + AIRCRAFT.indexOf(ac)) % 4) continue;
        const t = setup({ progress: { planes: AIRCRAFT.map((a) => a.id), selectedPlane: ac.id, currentAirport: code, flights: i } });
        t.s.charters();
        const cards = board(), plane = charterPlaneAt(t.p, airportByCode(code)), what = `${ac.id} from ${code}`;
        expect(cards.length, what).toBe(3);
        expect(carriesPassengers(plane), what).toBe(true);
        for (const c of cards) { c.click(); c.click(); }
        expect(t.did.missions, what).toHaveLength(3);
        for (const m of t.did.missions) {
          if (m.kind !== "charter") throw new Error("not a charter");
          const a = airportByCode(m.to);
          expect(m.from, what).toBe(code);
          expect(distance(airportByCode(code), a) / NM, `${what} to ${m.to}`).toBeLessThanOrEqual(plane.rangeNm);
          expect(runwayFits(a, plane.id, perfFor(plane)), `${what} to ${m.to}`).toBe(true);
          expect(m.passenger.count, what).toBeLessThanOrEqual(plane.seats);
        }
        expect(new Set(t.did.missions.map((m) => (m as { to: string }).to)).size, what).toBe(3);
      }
  });
  it("one tap picks, the second goes, and picking another un-picks the first", () => {
    const t = setup();
    t.s.charters();
    const [a, b] = board();
    a.click();
    expect(a.classList.contains("armed")).toBe(true);
    b.click();
    expect([a, b].map((c) => c.classList.contains("armed"))).toEqual([false, true]);
    a.click();
    expect(t.did.missions).toEqual([]);
    a.click();
    expect(t.did.missions).toHaveLength(1);
  });
  it("shows a solo flight only where you've landed, and only if solo flights are on", () => {
    for (const soloCharters of [true, false]) {
      const t = setup({ settings: { soloCharters }, progress: { landedAt: AIRPORTS.map((a) => a.code) } });
      t.s.charters();
      expect(document.querySelectorAll(".charter-solo")).toHaveLength(soloCharters ? 3 : 0);
    }
    setup().s.charters();
    expect(document.querySelectorAll(".charter-solo")).toHaveLength(0);
  });
  it("says why it's another playne than the one picked", () => {
    for (const [id, line] of [["ch47", LINES.heliFreeOnly], ["f16", LINES.fighterFreeOnly]] as const) {
      const t = setup({ progress: { planes: ["c172", id], selectedPlane: id } });
      t.s.charters();
      expect(t.did.said[0]).toBe(line.text);
    }
  });
  it("last landed where this map doesn't reach: from home, not an empty board", () => {
    const far = AIRPORTS.find((a) => a.state === "WA")!;
    const t = setup({ progress: { currentAirport: far.code } });
    setPlayableArea({ south: 33, north: 38, west: -86, east: -78 });
    t.s.charters();
    expect(board().length).toBeGreaterThan(0);
    board()[0].click();
    board()[0].click();
    expect(t.did.missions[0]).toMatchObject({ from: "TRI" });
  });
});

describe("Free Flight", () => {
  const codes = () => texts(".airport-card .airport-code");
  const type = (v: string) => { const e = one(".airport-search") as HTMLInputElement; e.value = v; e.dispatchEvent(new Event("input")); };
  const snap = (over: Partial<FreeSnapshot> = {}): FreeSnapshot => ({ v: 1, aircraft: "phenom100", airport: "CLT", worldKind: "google", refHeight: 200, lat: 35.2, lon: -80.9, alt: 1524, heading: 90, pitch: 0, bank: 0, gamma: 0, speed: 120, vs: 0, throttle: 0.6, flaps: 0, gearDown: false, onGround: false, navTarget: null, landedAt: null, from: null, savedAt: 0, ...over } as FreeSnapshot);
  it("nearest airports first; search by code, city or name; one state; nothing found", () => {
    const t = setup();
    t.s.freeFlight();
    expect(codes()[0]).toBe("TRI");
    expect(codes()).toHaveLength(15);
    type("clt");
    expect(codes()[0]).toBe("CLT");
    type("  seattle ");
    expect(codes()).toContain("SEA");
    type("zzzz");
    expect(codes()).toEqual([]);
    expect(one(".airport-grid").textContent).toContain("No airports found");
    const state = one(".airport-state") as HTMLSelectElement;
    state.value = "TN";
    state.dispatchEvent(new Event("change"));
    expect((one(".airport-search") as HTMLInputElement).value).toBe("");
    expect(codes().sort()).toEqual(AIRPORTS.filter((a) => a.state === "TN").map((a) => a.code).sort());
    one(".airport-card").click();
    expect(t.did.missions).toHaveLength(1);
    expect(t.did.missions[0]).toMatchObject({ kind: "sandbox" });
  });
  it("carries on with a saved flight, or in the playne picked since, or starts over", () => {
    const t = setup({ save: snap(), progress: { planes: ["c172", "phenom100", "g700"], selectedPlane: "g700" } });
    t.s.freeFlight();
    expect(one(".free-resume").textContent).toContain("5000 ft");
    button("Keep flying").click();
    button("Switch to your").click();
    const [a, b] = t.did.missions as { airport: string; resume: FreeSnapshot }[];
    expect(a).toMatchObject({ kind: "sandbox", airport: "CLT", resume: snap() });
    expect(b.resume).toMatchObject({ aircraft: "g700", lat: 35.2, lon: -80.9 });
    button("Start over").click();
    expect(document.querySelector(".free-resume")).toBeNull();
    expect(t.host.freeSave).toBeNull();
    // The same playne still picked: nothing to switch to.
    setup({ save: snap(), progress: { planes: ["c172", "phenom100"], selectedPlane: "phenom100" } }).s.freeFlight();
    expect(texts("button").some((x) => x.includes("Switch to your"))).toBe(false);
  });
  it("keeps the choices: starting outside, the air, and (with the newer picture) the time of day", () => {
    const t = setup();
    t.s.freeFlight();
    button("Start outside").click();
    expect([t.host.settings.walkStart, one(".walk-start").getAttribute("aria-pressed"), one(".walk-start b").textContent]).toEqual([true, "true", "On"]);
    button("Start outside").click();
    expect(t.host.settings.walkStart).toBe(false);
    button("Hot").click();
    expect(t.host.settings.airTemp).toBe("hot");
    expect(button("Hot").classList.contains("on")).toBe(true);
    expect(button("Normal").classList.contains("on")).toBe(false);
    if (__ENGINE__ === "three") {
      button("Night").click();
      expect(t.host.settings.timeOfDay).toBe("night");
    } else expect(document.body.textContent).not.toContain("Time of day");
    expect(t.did.settings.every((reload) => !reload)).toBe(true);
    button("Fly with friends").click();
    expect(t.did.group).toBe(1);
  });
});

describe("the hangar", () => {
  const card = (id: string) => [...document.querySelectorAll<HTMLElement>(".plane-card")][AIRCRAFT.findIndex((a) => a.id === id)];
  const sheet = () => document.querySelector(".plane-sheet");
  const jet = AIRCRAFT.find((a) => a.unlock.type === "wings" && !a.unlock.afterAllOthers)!;
  const price = jet.unlock.type === "wings" ? jet.unlock.price : 0;
  it("buying: only with enough Wings, paid once, then flown if you like", () => {
    const t = setup({ progress: { wings: price - 1 } });
    t.s.hangar();
    expect(document.querySelectorAll(".plane-card")).toHaveLength(AIRCRAFT.length);
    card(jet.id).click();
    expect(sheet()!.textContent).toContain("You need 1 more Wings");
    button(`${price} Wings`).click();
    expect(t.p.planes).toEqual(["c172"]);
    t.p.wings = price + 5;
    t.s.hangar();
    card(jet.id).click();
    const buy = button("Buy for");
    buy.click();
    buy.click();
    expect([t.p.wings, t.p.planes]).toEqual([5, ["c172", jet.id]]);
    expect(one(".wings-pill b").textContent).toBe("5");
    expect(t.p.selectedPlane).toBe("c172");
    button("Fly it now").click();
    expect(t.p.selectedPlane).toBe(jet.id);
    expect(sheet()).toBeNull();
    expect(card(jet.id).textContent).toContain("Flying this one");
  });
  it("the Chinook waits for all the others", () => {
    const t = setup({ progress: { wings: 1e6, planes: AIRCRAFT.map((a) => a.id).filter((x) => x !== "ch47" && x !== jet.id) } });
    t.s.hangar();
    card("ch47").click();
    expect(sheet()!.textContent).toContain("1 to go");
    expect(button("🔒").disabled).toBe(true);
    t.p.planes.push(jet.id);
    t.s.hangar();
    card("ch47").click();
    button("Buy for").click();
    expect(t.p.planes).toContain("ch47");
  });
  it("the school's jet: finish the lessons first", () => {
    const t = setup({ progress: { wings: 1e6 } }), first = AIRCRAFT.find((a) => a.unlock.type === "graduation")!;
    t.s.hangar();
    card(first.id).click();
    expect(sheet()!.textContent).toContain("Finish all of Flight School");
    expect(texts(".plane-sheet button").some((x) => x.includes("Buy"))).toBe(false);
  });
  it("pages with the arrows, the keys and a swipe, round both ends, one card at a time", () => {
    const t = setup();
    t.s.hangar();
    card(AIRCRAFT[0].id).click();
    const shown = () => { expect(document.querySelectorAll(".plane-sheet")).toHaveLength(1); return one(".plane-sheet-title").textContent; };
    one(".sheet-page.prev").click();
    expect(shown()).toBe(AIRCRAFT[AIRCRAFT.length - 1].model);
    one(".sheet-page.next").click();
    expect(shown()).toBe(AIRCRAFT[0].model);
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight" }));
    expect(shown()).toBe(AIRCRAFT[1].model);
    const swipe = (dx: number, dy = 0) => {
      const c = one(".plane-sheet-card"), at = (type: string, x: number, y: number) => c.dispatchEvent(Object.assign(new Event(type, { bubbles: true }), { clientX: x, clientY: y, pointerId: 1 }));
      at("pointerdown", 300, 300);
      at("pointerup", 300 + dx, 300 + dy);
    };
    swipe(-30);
    swipe(-90, 200);
    expect(shown()).toBe(AIRCRAFT[1].model);
    swipe(-120, 20);
    expect(shown()).toBe(AIRCRAFT[2].model);
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(sheet()).toBeNull();
    // The keys do nothing once it's closed.
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight" }));
    expect(sheet()).toBeNull();
  });
});

describe("after a flight", () => {
  const result = (over: Partial<FlightResult> = {}) => ({ mission: { kind: "charter", from: "TRI", to: "CLT" }, completed: true, stars: 2, landing: "smooth", sinkFpm: 210, centerline: true, zone: false, ...over }) as unknown as FlightResult;
  it("stars, what went well, and the Wings adding up", () => {
    const t = setup();
    let home = 0, next = 0, again = 0;
    t.s.debrief(result(), [{ label: "Charter", wings: 22 }, { label: "Stars", wings: 10 }], true, { label: "Next flight", go: () => next++ }, () => again++, () => home++);
    expect(title()).toBe("Smooth landing!");
    expect(document.querySelectorAll(".star.lit")).toHaveLength(2);
    expect([...document.querySelectorAll(".landing-checks li")].map((e) => e.classList.contains("ok"))).toEqual([true, true, false]);
    expect(one(".debrief-total").textContent).toContain("+32 Wings");
    expect(one(".stamp").textContent).toContain("CLT");
    vi.advanceTimersByTime(3000);
    expect(t.did.sounds.filter((x) => x === "star")).toHaveLength(2);
    button("Home").click();
    button("Fly again").click();
    button("Next flight").click();
    expect([home, again, next]).toEqual([1, 1, 1]);
  });
  it("a lesson with no landing: no stars, no stamp, no Fly again", () => {
    const t = setup();
    t.s.debrief(result({ landing: null, sinkFpm: null, stars: 0 }), [], false, { label: "OK", go() {} }, null, () => {});
    expect(title()).toBe("Great job!");
    expect(document.querySelectorAll(".star, .stamp, .landing-checks")).toHaveLength(0);
    expect(texts("button").some((x) => x.includes("Fly again"))).toBe(false);
  });
  it("break time ends only with a grown-up's long press", () => {
    const t = setup();
    let on = 0;
    t.s.breakTime(() => on++);
    hold(button("Grown-ups"), 500);
    expect(on).toBe(0);
    hold(button("Grown-ups"), 1600);
    expect(on).toBe(1);
  });
});

describe("grown-up settings", () => {
  it("the sum at the door: one right answer, and no choice shown twice", () => {
    for (let i = 0; i < 60; i++) {
      const t = setup();
      let pass = 0, back = 0;
      t.s.parentGate(() => pass++, () => back++);
      const [a, b] = one("p").textContent!.match(/\d+/g)!.map(Number), all = [...document.querySelectorAll<HTMLElement>(".gate-options button")];
      expect(new Set(all.map((e) => e.textContent)).size, `${a} x ${b}`).toBe(4);
      all.forEach((e) => e.click());
      expect([pass, back]).toEqual([1, 3]);
      expect(all.filter((e) => Number(e.textContent) === a * b)).toHaveLength(1);
    }
  });
  it("saves every setting on the page", () => {
    const t = setup();
    let closed = 0;
    t.s.parentCorner(() => closed++);
    const was = { ...t.host.settings } as unknown as Record<string, unknown>;
    for (const e of document.querySelectorAll<HTMLInputElement>(".parent input[type=checkbox]")) e.checked = !e.checked;
    for (const e of document.querySelectorAll<HTMLInputElement>(".parent input[type=range]")) e.value = e.id === "set-volume" ? "0.4" : e.id === "set-detail" ? "5" : "8";
    for (const e of document.querySelectorAll<HTMLSelectElement>(".parent select")) e.value = [...e.options].find((o) => o.value !== e.value)!.value;
    const shown = document.querySelectorAll(".parent input[type=checkbox], .parent input[type=range], .parent select").length;
    // (Test3 has a picture behind its menus: the two switches for the map there are gone.)
    expect([document.querySelector("#set-home-cartoon"), document.querySelector("#set-menu-still")].filter(Boolean).length).toBe(__TEST3__ ? 0 : 2);
    [...document.querySelectorAll<HTMLButtonElement>(".parent-actions button")][0].click();
    const now = t.host.settings as unknown as Record<string, unknown>;
    const changed = Object.keys({ ...was, ...now }).filter((k) => !(__TEST3__ && (k === "homeCartoon" || k === "menuStill")) && JSON.stringify(now[k]) !== JSON.stringify(was[k]));
    // Every control on the page changed something (one of them is "unlock all", kept with the progress).
    expect(changed.length, changed.join(" ")).toBe(shown - 1);
    expect(t.p.unlockAll).toBe(true);
    expect([closed, t.did.settings]).toEqual([1, [true]]);
  });
  it("loads the map again only when something about the map changed", () => {
    for (const [change, reload] of [[() => (input("set-crashes").checked = true), false], [() => (input("set-quality").value = "low"), true], [() => (input("set-gkey").value = " a-key "), true]] as const) {
      const t = setup();
      t.s.parentCorner(() => {});
      change();
      one(".parent-actions button").click();
      expect(t.did.settings).toEqual([reload]);
      if (t.host.settings.googleKey) expect(t.host.settings.googleKey).toBe("a-key");
    }
  });
  it("Back asks about unsaved changes, and only then", () => {
    let t = setup(), closed = 0;
    t.s.parentCorner(() => closed++);
    button("Close").click();
    expect([closed, t.did.settings]).toEqual([1, []]);
    const open = () => { t = setup(); closed = 0; t.s.parentCorner(() => closed++); input("set-crashes").checked = true; button("Close").click(); expect(closed).toBe(0); expect(document.activeElement?.textContent).toBe("Yes"); };
    open();
    button("Keep editing").click();
    expect([closed, document.querySelector(".ask-save"), input("set-crashes").checked]).toEqual([0, null, true]);
    open();
    button("No").click();
    expect([closed, t.host.settings.crashes]).toEqual([1, false]);
    open();
    button("Yes").click();
    expect([closed, t.host.settings.crashes]).toEqual([1, true]);
  });
  it("erases progress only on the second tap, and completely", () => {
    const t = setup({ progress: { ...newProgress(), wings: 900, planes: ["c172", "g700"], selectedPlane: "g700", lessonsDone: ["l1"], graduated: true, airportsVisited: ["TRI", "CLT"], airportsDeparted: ["TRI"], currentAirport: "CLT", flights: 9, butterLandings: 3, unlockAll: true, chartersDone: ["TRI-CLT"], landedAt: ["CLT"], freeLandedAt: ["CLT"] } });
    t.s.parentCorner(() => {});
    button("Reset all progress").click();
    expect(t.p.wings).toBe(900);
    button("Tap again").click();
    expect(t.p).toMatchObject(newProgress());
    expect(t.did.saved).toBe(1);
  });
  it("the speed test is offered with Google's map only, and saves first", () => {
    setup({ worldKind: "cartoon" }).s.parentCorner(() => {});
    expect(texts("button").some((x) => x.includes("speed test"))).toBe(false);
    const t = setup();
    t.s.parentCorner(() => {});
    input("set-crashes").checked = true;
    button("Run speed test").click();
    expect([t.did.speedTest, t.host.settings.crashes]).toEqual([1, true]);
  });
});
