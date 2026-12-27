// The co-pilot's voice and the sounds, with a pretend sound system that writes down what it's asked to play.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { lineKey, type Line } from "../src/data/lines.ts";

vi.useFakeTimers();
const line = (text: string, who = "copilot") => ({ text, who }) as unknown as Line;

class Param {
  value = 0;
  log: [string, number][] = [];
  setValueAtTime(v: number) { this.log.push(["set", v]); this.value = v; }
  linearRampToValueAtTime(v: number) { this.log.push(["ramp", v]); this.value = v; }
  exponentialRampToValueAtTime(v: number) { this.log.push(["exp", v]); }
  setTargetAtTime(v: number) { this.log.push(["to", v]); this.value = v; }
  cancelScheduledValues() {}
}
class Node {
  gain = new Param(); frequency = new Param(); playbackRate = new Param(); Q = new Param();
  type = ""; buffer: { name?: string; duration: number } | null = null; loop = false;
  started = false; stopped = false; to: Node[] = [];
  onended: (() => void) | null = null;
  constructor(readonly kind: string, private sys: Ctx) { sys.nodes.push(this); }
  connect(n: Node) { this.to.push(n); return n; }
  disconnect() { this.to = []; }
  start() {
    this.started = true;
    if (this.buffer?.name && !this.sys.silentEnd) setTimeout(() => !this.stopped && this.onended?.(), this.buffer.duration * 1000);
  }
  stop() { if (!this.started) throw new Error("not started"); this.stopped = true; }
}
let sys: Ctx;
class Ctx {
  nodes: Node[] = [];
  currentTime = 0; sampleRate = 8000; state = "running"; silentEnd = false; destination: Node;
  constructor() { sys = this; this.destination = new Node("out", this); }
  resume() { this.state = "running"; return Promise.resolve(); }
  createGain() { return new Node("gain", this); }
  createOscillator() { return new Node("osc", this); }
  createBufferSource() { return new Node("source", this); }
  createBiquadFilter() { return new Node("filter", this); }
  createBuffer(_c: number, len: number, rate: number) { const d = new Float32Array(len); return { duration: len / rate, getChannelData: () => d }; }
  decodeAudioData(b: { name: string }) { return b.name.includes("broken") ? Promise.reject(new Error("bad")) : Promise.resolve({ name: b.name, duration: 2 }); }
  /** Recordings started, by file, in order. */
  get voices() { return this.nodes.filter((n) => n.kind === "source" && n.buffer?.name && n.started); }
}
/** Files on the pretend server; a missing one gives a 404. `hang`: never answers. */
const server = { files: new Set<string>(), manifest: {} as Record<string, string>, asked: [] as string[], hang: false };
const device = { spoken: [] as { text: string }[], cancelled: 0, silent: false };
const g = globalThis as unknown as Record<string, unknown>;
g.window = Object.assign(g.window ?? {}, { AudioContext: Ctx });
g.SpeechSynthesisUtterance = class { constructor(public text: string) {} };
g.speechSynthesis = {
  getVoices: () => [], cancel: () => { device.cancelled++; },
  speak: (u: { text: string; onend?: () => void }) => { if (u.text.trim()) { device.spoken.push(u); if (!device.silent) setTimeout(() => u.onend?.(), 1000); } },
};
g.fetch = async (url: string) => {
  server.asked.push(url);
  if (url.includes("manifest.json")) return { ok: true, json: async () => ({ ...server.manifest }) };
  if (server.hang) return new Promise(() => {});
  const name = url.split("/").pop()!;
  return server.files.has(name) ? { ok: true, arrayBuffer: async () => ({ name }) } : { ok: false, status: 404 };
};
const record = (text: string, file = `${text}.mp3`) => { server.manifest[lineKey(line(text))] = file; server.files.add(file); };

const { Audio } = await import("../src/audio/audio.ts");
const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);
async function setup() {
  const a = new Audio(), shown: (string | null)[] = [];
  a.onCaption = (l) => shown.push(l?.text ?? null);
  await a.init();
  a.unlock();
  return { a, shown, heard: () => sys.voices.map((n) => n.buffer!.name!.replace(".mp3", "")) };
}

beforeEach(async () => {
  await wait(120_000);
  server.files.clear();
  server.manifest = {};
  server.asked = [];
  server.hang = false;
  Object.assign(device, { spoken: [], cancelled: 0, silent: false });
  for (const t of ["one", "two", "three", "urgent"]) record(t);
});

describe("the co-pilot's voice", () => {
  it("says one line at a time, in order, with its words shown", async () => {
    const t = await setup();
    let done = 0;
    for (const x of ["one", "two", "three"]) void t.a.say(line(x)).then(() => done++);
    await wait(500);
    expect([t.heard(), t.shown, t.a.busy]).toEqual([["one"], ["one"], true]);
    await wait(2000);
    expect([t.heard(), done]).toEqual([["one", "two"], 1]);
    await wait(5000);
    expect([t.heard(), done, t.a.busy]).toEqual([["one", "two", "three"], 3, false]);
    expect(t.shown).toEqual(["one", "two", "three", null]);
    expect(device.spoken).toEqual([]);
  });
  it("something urgent cuts in, and nobody is left waiting for the lines dropped", async () => {
    const t = await setup();
    let done = 0;
    for (const x of ["one", "two"]) void t.a.say(line(x)).then(() => done++);
    await wait(500);
    void t.a.say(line("urgent"), { interrupt: true });
    await wait(100);
    expect(t.heard()).toEqual(["one", "urgent"]);
    expect(sys.voices[0].stopped).toBe(true);
    expect(done).toBe(2);
    await wait(3000);
    expect([t.heard(), t.shown.at(-1)]).toEqual([["one", "urgent"], null]);
  });
  it("cut off while its recording was still loading: never heard late", async () => {
    const t = await setup();
    void t.a.say(line("one"));
    t.a.stopVoice();
    await wait(5000);
    expect([t.heard(), device.spoken, t.a.busy]).toEqual([[], [], false]);
  });
  it("leaving a page stops its line, but not the new page's own", async () => {
    const t = await setup();
    void t.a.say(line("one"));
    await wait(100);
    void t.a.say(line("two"), { interrupt: true });
    t.a.leftScreen(); // (the new page: speaks, then appears)
    await wait(100);
    expect(t.heard()).toEqual(["one", "two"]);
    expect(t.a.busy).toBe(true);
    t.a.leftScreen();
    await wait(100);
    expect(t.a.busy).toBe(false);
  });
  it("a sound that never says it ended (an iPad after a call) doesn't stop the co-pilot", async () => {
    const t = await setup();
    sys.silentEnd = true;
    void t.a.say(line("one"));
    void t.a.say(line("two"));
    await wait(3700);
    expect(t.heard()).toEqual(["one", "two"]);
    await wait(4000);
    expect(t.a.busy).toBe(false);
  });
  it("no recording: the device's voice, noted; a recording added since is picked up", async () => {
    const t = await setup();
    void t.a.say(line("brand new"));
    await wait(100);
    expect(device.spoken.map((u) => u.text)).toEqual(["brand new"]);
    expect(t.a.misses).toEqual([{ text: "brand new", why: "no recording" }]);
    await wait(61_000);
    record("brand new");
    void t.a.say(line("brand new"));
    await wait(100);
    expect(t.heard()).toEqual(["brand new"]);
  });
  it("a download that failed is tried again next time", async () => {
    const t = await setup();
    server.files.delete("one.mp3");
    void t.a.say(line("one"));
    await wait(5000);
    expect([device.spoken.length, t.a.misses[0].why]).toEqual([1, "failed"]);
    server.files.add("one.mp3");
    void t.a.say(line("one"));
    await wait(100);
    expect(t.heard()).toEqual(["one"]);
  });
  it("a recording that never arrives, and a device voice that never ends, only hold it up for a while", async () => {
    const t = await setup();
    server.hang = device.silent = true;
    void t.a.say(line("one"));
    await wait(9000);
    expect(device.spoken).toEqual([]);
    await wait(2000);
    expect([device.spoken.length, t.a.misses[0].why]).toEqual([1, "slow"]);
    await wait(5000);
    expect(t.a.busy).toBe(false);
  });
  it("asks the device's voice to be quiet only if it was talking (it holds an iPad up)", async () => {
    const t = await setup();
    void t.a.say(line("one"));
    await wait(100);
    t.a.stopVoice();
    expect(device.cancelled).toBe(0);
    void t.a.say(line("no recording of this"));
    await wait(4000);
    t.a.stopVoice();
    t.a.stopVoice();
    expect(device.cancelled).toBe(1);
  });
  it("loads each recording once, and forgets the oldest ones (memory on an iPad)", async () => {
    const t = await setup();
    const asked = (f: string) => server.asked.filter((u) => u.endsWith(`/${f}.mp3`)).length;
    t.a.preload([line("one"), line("one"), line("two")]);
    await wait(10);
    expect([asked("one"), asked("two")]).toEqual([1, 1]);
    const many = Array.from({ length: 70 }, (_, i) => `line ${i}`);
    many.forEach((x) => record(x));
    await wait(61_000);
    void t.a.say(line("not on the list")); // (reads the list again)
    await wait(10_000);
    t.a.preload(many.map((x) => line(x)));
    await wait(10);
    t.a.preload([line("line 69"), line("one")]);
    await wait(10);
    expect([asked("line 69"), asked("one")]).toEqual([1, 2]);
  });
});

describe("sounds and engines", () => {
  const kinds = ["piston", "turboprop", "jet", "fighter", "helicopter"] as const;
  it("every sound makes some noise, and none before the first tap", async () => {
    const { Audio: A } = await import("../src/audio/audio.ts");
    const quiet = new A();
    const all = ["ding", "hoop", "thunk", "chirp", "star", "click", "cash", "whoosh", "crash", "boom"] as const;
    for (const s of all) expect(() => quiet.sfx(s)).not.toThrow();
    quiet.startEngine("jet");
    quiet.updateEngine(1, 100);
    const t = await setup();
    for (const s of all) {
      const n = sys.nodes.length;
      t.a.sfx(s);
      expect(sys.nodes.slice(n).filter((x) => x.started).length, s).toBeGreaterThan(0);
    }
  });
  /** The nodes a new engine made, once `t.a` has started one. */
  const engine = (t: Awaited<ReturnType<typeof setup>>, kind: (typeof kinds)[number]) => {
    const n = sys.nodes.length;
    t.a.startEngine(kind);
    return sys.nodes.slice(n);
  };
  const loud = (nodes: Node[]) => nodes.filter((n) => n.kind === "gain").reduce((s, n) => s + n.gain.value, 0);
  it("each kind of engine: louder with power, and all of it stops", async () => {
    for (const kind of kinds) {
      const t = await setup(), nodes = engine(t, kind);
      sys.currentTime = 1;
      t.a.updateEngine(0.1, 30);
      const idle = loud(nodes);
      sys.currentTime = 2;
      t.a.updateEngine(1, 30);
      expect(loud(nodes), kind).toBeGreaterThan(idle * 1.05);
      t.a.stopEngine();
      await wait(2000);
      const playing = nodes.filter((n) => n.started);
      expect(playing.length, kind).toBeGreaterThan(2);
      expect(playing.every((n) => n.stopped), kind).toBe(true);
    }
  });
  it("the PC-12's propeller drones low; it isn't a jet", async () => {
    const t = await setup(), pitch = (kind: (typeof kinds)[number]) => { const nodes = engine(t, kind); sys.currentTime += 1; t.a.updateEngine(1, 80); return nodes.find((n) => n.kind === "osc")!.frequency.value; };
    expect(pitch("turboprop")).toBeLessThan(200);
    expect(pitch("jet")).toBeGreaterThan(2000);
  });
  it("starting another engine stops the last one", async () => {
    const t = await setup(), first = engine(t, "jet");
    engine(t, "piston");
    await wait(2000);
    expect(first.filter((n) => n.started).every((n) => n.stopped)).toBe(true);
  });
  it("steady flight doesn't pile up changes (the iPad slowed down)", async () => {
    const t = await setup(), nodes = engine(t, "jet"), count = () => nodes.reduce((s, n) => s + n.gain.log.length + n.frequency.log.length, 0);
    sys.currentTime = 10;
    t.a.updateEngine(0.7, 100);
    const was = count();
    for (let i = 0; i < 60; i++) { sys.currentTime += 1 / 60; t.a.updateEngine(0.7, 100); }
    expect(count()).toBe(was);
    for (let i = 0; i < 60; i++) { sys.currentTime += 1 / 60; t.a.updateEngine(0.7 + i / 300, 100); }
    expect((count() - was) / 10).toBeLessThanOrEqual(12);
  });
  it("a pause silences engines and voice; carrying on brings the engines back; a new flight is never silent", async () => {
    const t = await setup(), nodes = engine(t, "jet"), bus = () => nodes[0].gain.value; // (the first engine also makes the channel all engines go through)
    void t.a.say(line("one"));
    await wait(100);
    t.a.setGamePaused(true);
    await wait(10);
    expect([bus(), t.a.busy]).toEqual([0, false]);
    t.a.setGamePaused(false);
    expect(bus()).toBe(1);
    // After a landing: engines quiet, the co-pilot still talking.
    void t.a.say(line("two"));
    await wait(100);
    t.a.hushEngines(true);
    expect([bus(), t.a.busy]).toEqual([0, true]);
    engine(t, "piston");
    expect(bus()).toBe(1);
  });
  it("a friend's engine: as loud as they are near, paused with the game, gone when they leave", async () => {
    const t = await setup(), n = sys.nodes.length, e = t.a.remoteEngine("jet")!, level = sys.nodes.slice(n).find((x) => x.kind === "gain")!;
    e.update(0.5, 0.3);
    expect(level.gain.value).toBeCloseTo(0.3);
    e.update(0.5, 7);
    expect(level.gain.value).toBe(1);
    t.a.setGamePaused(true);
    expect(level.to[0].gain.value).toBe(0);
    e.stop();
    await wait(3000);
    expect(level.to).toEqual([]);
  });
  it("the volume setting", async () => {
    const t = await setup();
    t.a.setVolume(0.2);
    expect(sys.nodes.find((n) => n.to.includes(sys.destination))!.gain.value).toBe(0.2);
  });
});
