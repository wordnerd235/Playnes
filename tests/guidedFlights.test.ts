// Lessons and charters flown from start to finish with the game's own FlightSession, without drawing, over
// made-up ground: runways that slope and dip, hills, players who don't touch anything or wander off
// (docs/MISSIONS-REVIEW.md, 26 Dec 2026). Each flight must end with a proper landing on the runway.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Passenger } from "../src/data/lines.ts";
import type { FlightResult, LessonId, Mission } from "../src/game/flight.ts";

type Loose = Record<string | symbol, unknown>;
// A stand-in for everything drawn or heard: any property, any call.
const any = (over: Loose = {}): never =>
  new Proxy(function () {} as unknown as Loose, {
    get: (_t: unknown, k: string | symbol) => (k in over ? over[k] : k === "then" ? undefined : k === Symbol.iterator ? function* () {} : k === Symbol.toPrimitive ? () => 0 : k === "length" ? 0 : any()),
    set: (_t: unknown, k: string | symbol, v: unknown) => ((over[k] = v), true),
    apply: () => any(),
    construct: () => any(),
  } as never) as never;
vi.mock("../src/ui/cockpit.ts", () => ({ Cockpit: class { el = { remove() {} }; visible = false; show() {} update() {} destroy() {} }, PassengerWindow: class { el = { remove() {} }; visible = false; show() {} update() {} destroy() {} } }));
vi.mock("../src/ui/hudGlass.ts", () => ({ HudGlass: class { el = { remove() {} }; place() {} update() {} destroy() {} } }));
vi.mock("../src/game/planeView.ts", async (orig) => ({
  ...((await orig()) as object),
  PlaneView: class { mode = "chase"; shake = 0; model = null; has3dCockpit = false; hasCabinSeat = false; altimeterFt = 0; async load() {} async loadPilot() {} update() {} updateCamera() { return { lat: 0, lon: 0, height: 99999 }; } resetCameraHeading() {} resetLook() {} destroy() {} addLook() {} },
}));
vi.mock("../src/avatar/look.ts", async (orig) => ({ ...((await orig()) as object), loadLook: () => ({}) }));

const realTimeout = globalThis.setTimeout, realNow = globalThis.performance;
let clock = 0;
beforeAll(async () => {
  const soon = setImmediate;
  (globalThis as unknown as Loose).setTimeout = (fn: () => void) => (soon(fn), 0);
  (globalThis as unknown as Loose).performance = { now: () => clock * 1000, mark() {}, measure() {} };
  (await import("../src/data/airports.ts")).setPlayableArea(null);
  await import("../src/game/flight.ts"); // (before the pretend page: Cesium reads the real one's address)
  (globalThis as unknown as Loose).document ??= any();
  (globalThis as unknown as Loose).window ??= any();
});
afterAll(() => {
  globalThis.setTimeout = realTimeout;
  globalThis.performance = realNow;
});

interface Job {
  mission: Mission;
  plane?: string;
  solo?: boolean;
  /** Extra height of the ground (m) at a place along the arrival runway (0..1 of its length), or null off it. */
  shape?: (along: number) => number;
  pilot?: (f: Loose & { phase: string; approachStarts: number }, stick: { roll: number; pitch: number; throttle: number }, t: number) => void;
  unmeasured?: boolean;
}
interface Flown { result: FlightResult | null; along: number; off: number; length: number; goAround: number; seconds: number; said: string[] }

async function fly(job: Job): Promise<Flown> {
  const { FlightSession } = await import("../src/game/flight.ts");
  const { airportByCode, ALL_AIRPORTS } = await import("../src/data/airports.ts");
  const { aircraftById } = await import("../src/data/aircraft.ts");
  const { runwayCoords } = await import("../src/game/runway.ts");
  const { geoid } = await import("../src/data/geoid.ts");
  const { distance } = await import("../src/sim/geo.ts");
  const m = job.mission;
  const near = [airportByCode(m.kind === "charter" ? m.from : m.airport), airportByCode(m.kind === "charter" ? m.to : (m as { airport: string }).airport)];
  void ALL_AIRPORTS;
  // Ground: each airport's own runway line, carried on flat around it, plus the arrival runway's shape.
  const ground = (p: { lat: number; lon: number }): number => {
    const a = distance(p, near[1]) < distance(p, near[0]) ? near[1] : near[0];
    const [e, o] = a.runway.ends;
    const c = runwayCoords({ end: e, other: o } as never, p);
    const f = Math.max(0, Math.min(1, c.s / distance(e, o)));
    return (e.elevFt + (o.elevFt - e.elevFt) * f) * 0.3048 + geoid(p.lat, p.lon) + (a === near[1] && job.shape ? job.shape(f) : 0);
  };
  clock = 0;
  let free = 0;
  const said: string[] = [], waiting: { at: number; r: () => void }[] = [];
  const say = (l: { text: string }, o?: { interrupt?: boolean }) =>
    new Promise<void>((r) => {
      if (o?.interrupt) { for (const w of waiting.splice(0)) w.r(); free = clock; }
      free = Math.max(clock, free) + 0.35 + l.text.length / 15;
      said.push(l.text);
      waiting.push({ at: free, r });
    });
  const state = { roll: 0, pitch: 0, throttle: 0, brake: 0, throttleTouched: false, slide: 0 };
  const controls = { state, ctx: {}, padLook: { x: 0, y: 0 }, padMode: "game", padYokeOut: { x: 0, y: 0 }, update() {}, reset() { state.roll = state.pitch = state.throttle = state.brake = 0; }, setThrottle(v: number) { state.throttle = v; }, on: () => () => {} };
  const world = any({
    kind: "google", engine: any({ loadModel: async () => any() }), drawnGround: null, groundHeight: ground, groundFix: (p: never) => ({ h: ground(p), err: 0, final: true }), groundReady: () => true,
    sampleHeights: async (ps: never[]) => ps.map((p) => (job.unmeasured ? undefined : ground(p))), obstacleTop: () => null, cartoon: null, exclude: [], placeNames: null, photoCovers: undefined, photoRunway: undefined, runwayGround: undefined,
  });
  const f = new FlightSession(
    { world, audio: any({ say, busy: false }), controls: controls as never, hud: any({ brakeHeld: false, whiteout: () => Promise.resolve(), bigMapOpen: false }), aircraft: aircraftById(job.plane ?? "c172"), assistLevel: 1, crashes: false, autoSpeed: false, solo: !!job.solo } as never,
    m,
  ) as unknown as Loose & { phase: string; approachStarts: number; s: { lat: number; lon: number }; arr: { length: number } | null; onDone: (r: FlightResult) => void; start(): Promise<void>; update(dt: number): void; goAround(): Promise<void>; destroy(): void };
  const out: Flown = { result: null, along: NaN, off: NaN, length: 0, goAround: 0, seconds: 0, said };
  f.onDone = (r) => (out.result = r);
  f.onTakeoff = () => 0;
  const again = f.goAround.bind(f);
  f.goAround = () => (out.goAround++, again());
  await f.start();
  const tick = () => new Promise<void>((r) => setImmediate(() => r()));
  let k = 0;
  while (!out.result && clock < 1400) {
    job.pilot?.(f, state, clock);
    f.update(1 / 30);
    clock += 1 / 30;
    for (let i = waiting.length - 1; i >= 0; i--) if (waiting[i].at <= clock) waiting.splice(i, 1)[0].r();
    if (++k % 6 === 0 || f.phase.startsWith("to")) await tick();
    if (f.phase === "rollout" && Number.isNaN(out.along)) {
      const c = runwayCoords(f.arr as never, f.s);
      out.along = c.s;
      out.off = Math.abs(c.x);
      out.length = f.arr!.length;
    }
  }
  out.seconds = clock;
  f.destroy();
  return out;
}

const passenger: Passenger = { id: "x", icon: "", spoken: "x", count: 1 };
const trip = (from: string, to: string): Mission => ({ kind: "charter", from, to, passenger });
const lesson = (l: LessonId, airport = "TRI"): Mission => ({ kind: "lesson", lesson: l, airport });
const goodLanding = (r: Flown): void => {
  expect(r.result, r.said.slice(-4).join(" / ")).not.toBeNull();
  expect(r.along).toBeGreaterThan(0);
  expect(r.along).toBeLessThan(r.length * 0.75);
  expect(r.off).toBeLessThan(15);
  expect(r.result!.sinkFpm!).toBeLessThan(450);
};

describe("charters with nobody at the controls end on the runway", () => {
  for (const [name, job] of Object.entries<Job>({
    "Cessna, two runways that slope": { mission: trip("TRI", "AVL") },
    "a runway falling 25 m": { mission: trip("TRI", "CLT"), plane: "phenom100", shape: (f) => -25 * f },
    "a runway climbing 25 m": { mission: trip("TRI", "CLT"), plane: "phenom100", shape: (f) => 25 * f },
    "a runway that dips 6 m in the middle": { mission: trip("CLT", "TRI"), shape: (f) => -6 * Math.sin(Math.PI * f) },
    "the longest jet": { mission: trip("CLT", "ATL"), plane: "g700" },
    "out West, the runway never measured": { mission: trip("PVU", "LAS"), plane: "phenom100", unmeasured: true },
  }))
    it(name, async () => {
      const r = await fly(job);
      goodLanding(r);
      expect(r.goAround).toBe(0);
    }, 30_000);
});

describe("players who wander off are brought back", () => {
  it("turning left all the way", async () => {
    const r = await fly({ mission: trip("TRI", "CLT"), pilot: (_f, c) => (c.roll = -1) });
    goodLanding(r);
    expect(r.said.some((x) => x.startsWith("I'll fly this landing"))).toBe(true);
  }, 30_000);
  it("solo, and never touching anything", async () => goodLanding(await fly({ mission: trip("TRI", "CLT"), solo: true })), 30_000);
  it("the turning lesson", async () => {
    const r = await fly({ mission: lesson("l4"), pilot: (_f, c) => (c.roll = -1) });
    expect(r.result?.completed).toBe(true);
    expect(r.seconds).toBeLessThan(400);
  }, 30_000);
});

describe("lessons", () => {
  for (const l of ["l3", "l4", "l5", "l6"] as const)
    it(l, async () => {
      const r = await fly({ mission: lesson(l) });
      expect(r.result?.completed).toBe(true);
      if (l === "l5") goodLanding(r);
      if (l !== "l6") expect(r.result!.hoopsPassed).toBe(r.result!.hoopsTotal);
    }, 30_000);
  it("l7: sent around, then lands", async () => {
    const r = await fly({ mission: lesson("l7") });
    goodLanding(r);
    expect(r.said.findIndex((x) => x.includes("go around!"))).toBeGreaterThan(0);
    expect(r.result!.landing).not.toBeNull();
  }, 30_000);
  it("a touch beside the runway, or without wheels, is no landing", async () => {
    let once = true;
    const r = await fly({
      mission: trip("CLT", "TRI"),
      plane: "phenom100",
      pilot: (f) => {
        const s = f.s as { alt: number; gearDown: boolean };
        if (f.phase === "approach" && once && f.approachStarts === 1 && (f.phaseTime as number) > 30) {
          once = false;
          s.alt = -30; // onto the fields, miles out
        }
      },
    });
    expect(once).toBe(false);
    expect(r.goAround).toBe(1);
    goodLanding(r);
  }, 30_000);
});
