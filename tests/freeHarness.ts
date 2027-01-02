// For tests: the game's own FlightSession, flown without drawing, over made-up flat ground.
import { afterAll, beforeAll, vi } from "vitest";
import type { ControlEvent } from "../src/input/controls.ts";
import type { FreeLanding, FreeSnapshot } from "../src/game/flight.ts";
import type { FlightState, Perf } from "../src/sim/physics.ts";
import type { HudData } from "../src/ui/hud.ts";
import type { Airport } from "../src/data/airports.ts";

export type Loose = Record<string | symbol, unknown>;
// A stand-in for everything drawn or heard: any property, any call.
export const any = (over: Loose = {}): never =>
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
  PlaneView: class { mode = "chase"; shake = 0; model = null; has3dCockpit = false; hasCabinSeat = false; altimeterFt = 0; async load() {} async loadPilot() {} update() {} updateCamera() { return { lat: 0, lon: 0, height: 0 }; } addLook() {} resetLook() {} resetCameraHeading() {} destroy() {} },
}));
vi.mock("../src/avatar/look.ts", async (orig) => ({ ...((await orig()) as object), loadLook: () => ({}) }));

const { AIRCRAFT, aircraftById, isHelicopter } = await import("../src/data/aircraft.ts");
const { AIRPORTS, airportByCode, setPlayableArea } = await import("../src/data/airports.ts");
const { FlightSession } = await import("../src/game/flight.ts");
const { geoid } = await import("../src/data/geoid.ts");
const { indicated } = await import("../src/sim/physics.ts");
const { angleDiff, bearing, destination, distance, FT, KT } = await import("../src/sim/geo.ts");
const { runwayCoords } = await import("../src/game/runway.ts");
const { LINES } = await import("../src/data/lines.ts");

const realTimeout = globalThis.setTimeout, realNow = globalThis.performance;
let clock = 0;
beforeAll(() => {
  const soon = setImmediate, g = globalThis as unknown as Loose;
  g.setTimeout = (fn: () => void) => (soon(fn), 0);
  g.performance = { now: () => clock * 1000, mark() {}, measure() {} };
  g.document ??= any();
  g.window ??= any();
  setPlayableArea(null);
});
afterAll(() => {
  globalThis.setTimeout = realTimeout;
  globalThis.performance = realNow;
});

export interface Options {
  resume?: FreeSnapshot;
  assistLevel?: number;
  crashes?: boolean;
  freeHelp?: boolean;
  freeTips?: boolean;
  autoGear?: boolean;
  autoSpeed?: boolean;
  realStalls?: boolean;
  realControls?: boolean;
  wind?: "off" | "light" | "strong";
  airTemp?: "cold" | "normal" | "hot";
  /** Top of whatever stands at a place (ellipsoid m). */
  obstacle?: () => number | null;
  /** Leave onCrashed unset, as before the "start again" card. */
  noCard?: boolean;
}
type Inside = { leftGround(from: Airport | null): void; liftoffAt: number; time: number; s: FlightState; p: Perf; phase: string; navTarget: Airport | null; route: { points: unknown[] } | null; allRunways: { airport: Airport; length: number; heading: number }[]; dep: { heading: number; airport: Airport; length: number }; autopilot: object | null; speedbrakeOut: boolean };

export const groundAt = (p: { lat: number; lon: number }): number => {
  let best = AIRPORTS[0];
  for (const a of AIRPORTS) if (Math.abs(a.lat - p.lat) + Math.abs(a.lon - p.lon) < Math.abs(best.lat - p.lat) + Math.abs(best.lon - p.lon)) best = a;
  return best.elevFt * FT + geoid(best.lat, best.lon);
};

export async function free(plane: string, code: string, o: Options = {}) {
  clock = 0;
  const said: string[] = [], toasts: string[] = [], sounds: string[] = [], flashed: string[] = [], prompts: string[] = [];
  const did = { landed: [] as FreeLanding[], arrived: [] as string[], crashed: [] as string[], why: [] as string[], field: [] as [string, boolean][], takeoffs: [] as string[] };
  const state = { roll: 0, pitch: 0, throttle: 0, brake: 0, throttleTouched: false, slide: 0 };
  let press: (e: ControlEvent) => void = () => {}, map: { pick(a: Airport | null): void; close(): void } | null = null, shown = {} as HudData, routeShown = true;
  const controls = {
    state, ctx: {}, padLook: { x: 0, y: 0 }, padMode: "game", padYokeOut: { x: 0, y: 0 }, update() {},
    reset() { state.roll = state.pitch = state.throttle = state.brake = 0; },
    setThrottle(v: number) { state.throttle = v; },
    on: (fn: typeof press) => ((press = fn), () => (press = () => {})),
  };
  const hud = any({
    brakeHeld: false, whiteout: () => Promise.resolve(), minimapShown: true, get bigMapOpen() { return map !== null; },
    toast: (t: string) => toasts.push(t), setPrompt: (p: string | null) => { if (p && prompts.at(-1) !== p) prompts.push(p); }, flash: (id: string) => flashed.push(id), update: (d: HudData) => (shown = d), setRouteShown: (v: boolean) => (routeShown = v),
    openBigMap: (_s: unknown, pick: (a: Airport | null) => void, close: () => void) => (map = { pick, close: () => { map = null; close(); } }),
  });
  const world = any({
    kind: "google", engine: any({ loadModel: async () => any() }), drawnGround: null, groundHeight: groundAt, groundFix: (p: never) => ({ h: groundAt(p), err: 0, final: true }), groundReady: () => true,
    sampleHeights: async (ps: never[]) => ps.map(groundAt), obstacleTop: () => o.obstacle?.() ?? null, cartoon: null, exclude: [], placeNames: null, photoCovers: undefined, photoRunway: undefined, afterTeleport: undefined, setMotion: undefined,
  });
  const f = new FlightSession(
    {
      world, audio: any({ say: (l: { text: string }) => (said.push(l.text), Promise.resolve()), sfx: (n: string) => sounds.push(n), busy: false }), controls: controls as never, hud,
      aircraft: aircraftById(plane), assistLevel: o.assistLevel ?? 1, crashes: !!o.crashes, autoSpeed: !!o.autoSpeed, freeHelp: !!o.freeHelp, freeTips: o.freeTips, autoGear: !!o.autoGear, realStalls: !!o.realStalls, realControls: !!o.realControls, wind: o.wind ?? "off", airTemp: o.airTemp,
    } as never,
    { kind: "sandbox", airport: code, resume: o.resume },
  );
  f.onLanded = (l) => did.landed.push(l);
  f.onArrived = (a) => did.arrived.push(a.code);
  f.onFieldStop = (a, earned) => did.field.push([a.code, earned]);
  f.onTakeoff = (c) => (did.takeoffs.push(c), did.takeoffs.length === 1 ? 10 : 0);
  if (!o.noCard) f.onCrashed = (a, why) => (did.crashed.push(a.code), did.why.push(why));
  await f.start();
  const inside = f as unknown as Inside;
  /** Fly on for a while (or until `until`), with this pilot. */
  const run = async (seconds: number, pilot?: (s: FlightState, t: number) => void, until?: () => boolean): Promise<boolean> => {
    const end = clock + seconds;
    for (let k = 0; clock < end; k++) {
      if (until?.()) return true;
      pilot?.(inside.s, clock);
      f.update(1 / 30);
      clock += 1 / 30;
      if (k % 30 === 0) await new Promise<void>((r) => setImmediate(() => r()));
    }
    return !!until?.();
  };
  const ias = () => indicated(inside.s.speed, inside.s.alt);
  /** Full power, pull at the right speed, wheels and flaps up. */
  const takeOff = async (climbM = 300): Promise<void> => {
    const from = inside.s.alt;
    await run(280, (s) => {
      state.throttle = 1;
      state.pitch = ias() > inside.p.vr ? 0.45 : 0;
      if (!s.onGround && s.gearDown && s.alt > from + 20) press("gear");
      if (!s.onGround && s.flaps && s.alt > from + 120 && k++ % 60 === 0) press("flaps-up");
    }, () => inside.s.alt > from + climbM);
    state.pitch = 0;
  };
  let k = 0;
  /** On final for this airport's runway, `m` metres out, wheels and flaps down, on a 3 degree path. */
  const onFinal = (a: Airport, m: number, over: Partial<FlightState> = {}): void => {
    const [e, x] = a.runway.ends, hdg = bearing(e, x), at = destination(e, hdg + 180, m);
    f.setPose({ ...at, alt: groundAt(a) + (m + 300) * Math.tan((3 * Math.PI) / 180), heading: hdg, speed: inside.p.vapp * 1.05 });
    Object.assign(inside.s, { gearDown: true, flaps: 3, ...over });
  };
  return { f, in: inside, state, run, takeOff, onFinal, ias, did, said, toasts, sounds, flashed, prompts, press: (e: ControlEvent) => press(e), agl: () => inside.s.alt - groundAt(inside.s), get map() { return map; }, get hud() { return shown; }, get routeShown() { return routeShown; } };
}

export { AIRCRAFT, aircraftById, isHelicopter, AIRPORTS, airportByCode, setPlayableArea, FlightSession, geoid, indicated, angleDiff, bearing, destination, distance, FT, KT, runwayCoords, LINES };
