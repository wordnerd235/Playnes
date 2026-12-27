// Flying with friends, end to end: several copies of the game joined through a pretend relay (the messages
// worker/ passes on), with or without a direct line between the devices.
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NetState, NetSession as Session, CtlMsg } from "../src/net/session.ts";

vi.useFakeTimers();
const g = globalThis as unknown as Record<string, unknown>;
g.window = globalThis;
g.localStorage = { getItem: () => null };

/** The relay: one room; `full`, `version`... make it refuse; `down` never answers. */
const relay = { room: [] as Sock[], next: 1, refuse: "", down: false, passed: 0 };
class Sock {
  static OPEN = 1;
  readyState = 0;
  id = ""; name = "";
  onmessage: ((e: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;
  constructor(readonly url: string) {
    if (!relay.down) setTimeout(() => this.join(), 5);
  }
  private join() {
    this.readyState = 1;
    const q = new URL(this.url).searchParams;
    this.name = q.get("name")!;
    const why = relay.refuse || (q.get("mode") === "join" && !relay.room.length ? "nobody" : "");
    if (why) return this.tell({ t: "error", code: why });
    this.id = `p${relay.next++}`;
    this.tell({ t: "welcome", id: this.id, host: relay.room[0]?.id ?? this.id, peers: relay.room.map((s) => ({ id: s.id, name: s.name })) });
    for (const s of relay.room) s.tell({ t: "join", id: this.id, name: this.name });
    relay.room.push(this);
  }
  tell(m: unknown) { this.onmessage?.({ data: JSON.stringify(m) }); }
  send(raw: string) {
    const m = JSON.parse(raw);
    if (m.t === "ping") return;
    const to = relay.room.find((s) => s.id === m.to);
    if (m.t === "relay") relay.passed++;
    setTimeout(() => to?.tell(m.t === "signal" ? { t: "signal", from: this.id, data: m.data } : { t: "relay", from: this.id, data: m.data }), 5);
  }
  close() { this.gone(); }
  gone() {
    if (this.readyState === 3) return;
    this.readyState = 3;
    const was = relay.room[0] === this;
    relay.room = relay.room.filter((s) => s !== this);
    for (const s of relay.room) { s.tell({ t: "leave", id: this.id }); if (was) s.tell({ t: "host", id: relay.room[0].id }); }
    this.onclose?.();
  }
}
/** Direct lines: `ok` = the network lets them through. */
const direct = { ok: false };
const calls: Rtc[] = [];
class Chan {
  readyState = "connecting";
  other: Chan | null = null;
  onopen: (() => void) | null = null;
  onmessage: ((e: { data: string }) => void) | null = null;
  send(d: string) { const o = this.other; if (this.readyState !== "open") throw new Error("shut"); setTimeout(() => o?.onmessage?.({ data: d }), 2); }
}
class Rtc {
  chans: Chan[] = [];
  n = calls.push(this) - 1;
  localDescription: unknown = null;
  remoteDescription: unknown = null;
  onicecandidate: ((e: { candidate: { toJSON(): unknown } }) => void) | null = null;
  closed = false;
  createDataChannel() { const c = new Chan(); this.chans.push(c); return c; }
  async createOffer() { return { type: "offer", n: this.n }; }
  async createAnswer() { return { type: "answer", n: this.n }; }
  async setLocalDescription(d: object) { this.localDescription = { ...d, toJSON: () => d }; this.onicecandidate?.({ candidate: { toJSON: () => ({ candidate: "x" }) } }); }
  async setRemoteDescription(d: { type: string; n: number }) {
    this.remoteDescription = d;
    if (d.type !== "answer" || !direct.ok) return;
    const o = calls[d.n];
    this.chans.forEach((c, i) => { c.other = o.chans[i]; o.chans[i].other = c; c.readyState = o.chans[i].readyState = "open"; });
    for (const p of [this, o]) for (const c of p.chans) c.onopen?.();
  }
  async addIceCandidate() {}
  close() { this.closed = true; for (const c of this.chans) c.readyState = "closed"; }
}
g.WebSocket = Sock;
g.RTCPeerConnection = Rtc;

const { NetSession } = await import("../src/net/session.ts");
const { randomLook } = (await import("../src/avatar/look.ts")) as unknown as { randomLook?: () => never };
const { cleanLook } = await import("../src/avatar/look.ts");
const look = randomLook?.() ?? cleanLook({});
const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);
const CODE = "BLUE-TIGER-42";
async function group(...names: string[]): Promise<Session[]> {
  const out: Session[] = [];
  for (const [i, n] of names.entries()) {
    const s = new NetSession(), p = s.open(i ? "join" : "host", CODE, n, look);
    await wait(20);
    await p;
    out.push(s);
  }
  await wait(1000);
  return out;
}
const at = (over: Partial<NetState> = {}): Omit<NetState, "t"> => ({ ac: "c172", lat: 35.2, lon: -80.9, alt: 1000, hd: 90, p: 2, b: 0, spd: 60, thr: 0.7, fl: 1, gr: true, og: false, in: [0, 0, 0, 0], dr: 0, away: false, ...over });
/** Fly for a while, sending every frame as the game does. */
async function fly(s: Session, seconds: number, where: (t: number) => Omit<NetState, "t"> = () => at()) {
  for (let t = 0; t < seconds; t += 1 / 60) { s.sendState(where(t)); await wait(1000 / 60); }
}
const only = (s: Session) => [...s.friends.values()][0];

beforeEach(async () => {
  relay.room = [];
  Object.assign(relay, { refuse: "", down: false, passed: 0 });
  direct.ok = false;
  await wait(1000);
});

describe("joining", () => {
  it("everyone sees everyone, by name and look; the first is the leader; they line up in order", async () => {
    const all = await group("Ann", "Ben", "Cat");
    expect(all.map((s) => [...s.friends.values()].map((f) => f.name).sort())).toEqual([["Ben", "Cat"], ["Ann", "Cat"], ["Ann", "Ben"]]);
    expect(all.map((s) => [s.isHost, s.slot, s.status])).toEqual([[true, 0, "ready"], [false, 1, "ready"], [false, 2, "ready"]]);
    expect(only(all[0]).look).toEqual(cleanLook(look));
  });
  it("says why it couldn't, in plain words", async () => {
    const why = async (set: Partial<typeof relay>, ms = 50) => {
      Object.assign(relay, { refuse: "", down: false }, set);
      const s = new NetSession(), p = s.open("join", CODE, "Ann", look).catch((e: Error) => e.message);
      await wait(ms);
      expect([s.status, s.inGroup]).toEqual(["error", false]);
      return p;
    };
    expect(await why({})).toMatch(/Nobody is using that code/);
    expect(await why({ refuse: "full" })).toMatch(/full/);
    expect(await why({ refuse: "version" })).toMatch(/newer Playnes/);
    expect(await why({ down: true }, 13_000)).toMatch(/Couldn't reach/);
  });
  it("the leader's airport is where the group starts, also for someone who joins later", async () => {
    const [ann, ben] = await group("Ann", "Ben"), told: string[] = [];
    ben.onWhere = (ap) => told.push(ap);
    ann.setWhere("TRI");
    ben.setWhere("CLT"); // (not the leader: changes nothing for Ann)
    await wait(50);
    expect([told, ben.groupAirport, ann.groupAirport]).toEqual([["TRI"], "TRI", "TRI"]);
    const cat = new NetSession(), p = cat.open("join", CODE, "Cat", look);
    await wait(1000);
    await p;
    expect(cat.groupAirport).toBe("TRI");
  });
  it("someone leaves: gone for the others; the leader leaves: the next one leads", async () => {
    const [ann, ben, cat] = await group("Ann", "Ben", "Cat");
    ann.leave();
    await wait(50);
    expect([ann.status, ann.friends.size, ann.code]).toEqual(["idle", 0, null]);
    expect([ben.isHost, [...ben.friends.values()].map((f) => f.name), cat.isHost]).toEqual([true, ["Cat"], false]);
  });
  it("the connection drops: says so, and friends' playnes go", async () => {
    const [, ben] = await group("Ann", "Ben");
    relay.room[1].gone();
    expect([ben.status, ben.error, ben.friends.size]).toEqual(["error", "Lost the connection to your friends.", 0]);
  });
});

for (const ok of [true, false])
  describe(ok ? "with a direct line" : "through the relay (direct lines blocked)", () => {
    beforeEach(() => { direct.ok = ok; });
    it("a friend's playne moves smoothly between updates, and about 15 go out a second", async () => {
      const [ann, ben] = await group("Ann", "Ben"), f = only(ben);
      if (!ok) await wait(9000); // (the wait for a direct line)
      const before = relay.passed;
      expect(f.direct).toBe(ok);
      await fly(ann, 1, (t) => at({ alt: 1000 + t * 60 }));
      expect(relay.passed - before).toBeLessThanOrEqual(ok ? 0 : 16);
      const seen: number[] = [];
      for (let t = 1; t < 3; t += 1 / 60) { ann.sendState(at({ alt: 1000 + t * 60 })); await wait(1000 / 60); seen.push(ben.stateOf(f)!.alt); }
      const steps = seen.slice(1).map((v, i) => v - seen[i]);
      expect(Math.min(...steps)).toBeGreaterThan(0.6);
      expect(Math.max(...steps)).toBeLessThan(1.5); // (1 m a frame, even: never still, never a jump)
      expect(ben.stateOf(f)).toMatchObject({ ac: "c172", fl: 1, gr: true });
    });
    it("leaving the flight takes the playne away at once; a hiccup doesn't", async () => {
      const [ann, ben] = await group("Ann", "Ben"), f = only(ben);
      if (!ok) await wait(9000);
      await fly(ann, 1);
      await wait(6000);
      expect(ben.stateOf(f)).not.toBeNull();
      await wait(5000);
      expect(ben.stateOf(f)).toBeNull();
      await fly(ann, 1);
      expect(ben.stateOf(f)).not.toBeNull();
      ann.leftFlight();
      await wait(50);
      expect(ben.stateOf(f)).toBeNull();
    });
    it("messages, doors, and handing over the controls", async () => {
      const [ann, ben] = await group("Ann", "Ben"), got: unknown[] = [];
      if (!ok) await wait(9000);
      ben.onSay = (_f, i) => got.push(["say", i]);
      ben.onDoor = (_f, open) => got.push(["door", open]);
      ben.onCtl = (_f, c: CtlMsg) => got.push(c);
      ben.onInput = (_f, i) => got.push(i);
      ben.onButton = (_f, b) => got.push(b);
      ben.onHud = (_f, h) => got.push(["hud", h.spd, h.agl, h.pl]);
      ann.say(2);
      ann.say(3); // (one a second at most)
      ann.say(99);
      ann.askDoor(ben.me!, true);
      ann.ctl(ben.me!, { c: "ask" });
      await wait(100);
      ann.sendInput(ben.me!, { r: 0.12345, p: -1, t: 0.5, b: 0, sl: 0 });
      ann.sendInput(ben.me!, { r: 1, p: 1, t: 1, b: 1, sl: 1 }); // (too soon after the last)
      ann.sendButton(ben.me!, "flaps");
      ann.sendHud([ben.me!], { spd: 120.44, gs: 130, alt: 3000, agl: null, hd: 90, b: 0, pt: 0, th: 0.5, gr: false, fg: false, fl: 0, og: false, ab: null, cr: 8000, fll: [200, 180, 160], pl: "" });
      await wait(100);
      expect(got).toEqual([["say", 2], ["door", true], { c: "ask" }, { r: 0.123, p: -1, t: 0.5, b: 0, sl: 0 }, "flaps", ["hud", 120.4, null, ""]]);
    });
  });

describe("trouble", () => {
  it("a direct line that breaks: the relay carries on", async () => {
    direct.ok = true;
    const [ann, ben] = await group("Ann", "Ben");
    await wait(9000);
    let heard = 0;
    ben.onSay = () => heard++;
    for (const c of calls.slice(-2)) for (const ch of c.chans) ch.readyState = "closed";
    ann.say(0);
    await wait(50);
    expect(heard).toBe(1);
    // Breaks just as something is sent.
    for (const c of calls.slice(-2)) for (const ch of c.chans) { ch.readyState = "open"; ch.send = () => { throw new Error("gone"); }; }
    await wait(1100);
    ann.say(1);
    await wait(50);
    expect(heard).toBe(2);
  });
  it("a device with no direct lines at all still joins", async () => {
    g.RTCPeerConnection = class { constructor() { throw new Error("none"); } };
    try {
      const [ann, ben] = await group("Ann", "Ben");
      await wait(9000);
      await fly(ann, 1);
      expect(ben.stateOf(only(ben))).not.toBeNull();
      expect(only(ben).look).not.toBeNull();
    } finally { g.RTCPeerConnection = Rtc; }
  });
  it("odd or broken messages from a friend change nothing", async () => {
    const [, ben] = await group("Ann", "Ben"), f = only(ben), sock = relay.room[1], from = relay.room[0].id;
    const got: unknown[] = [];
    ben.onWhere = ben.onSay = ben.onDoor = ben.onCtl = ben.onInput = ben.onButton = ben.onHud = (...a: unknown[]) => void got.push(a);
    for (const data of [null, 7, "x", {}, { k: "s", lat: 900 }, { k: "where", ap: "<b>" }, { k: "say", i: 99 }, { k: "say", i: 1.5 }, { k: "door", open: "yes" }, { k: "ctl", c: "eject" }, { k: "in", r: 5 }, { k: "btn", b: "crash" }, { k: "hud" }]) sock.tell({ t: "relay", from, data });
    sock.onmessage!({ data: "not even json" });
    expect([got, ben.stateOf(f), f.name]).toEqual([[], null, "Ann"]);
    sock.tell({ t: "relay", from, data: { k: "hello", name: "<img src=x>" + "y".repeat(50) } });
    expect(f.name).toMatch(/^[A-Za-z0-9 _.'-]{1,16}$/);
  });
  it("leaves cleanly: every line closed, and a new group starts fresh", async () => {
    direct.ok = true;
    const [ann, ben] = await group("Ann", "Ben"), mine = calls.slice(-2);
    ann.leave();
    ben.leave();
    expect(mine.every((c) => c.closed)).toBe(true);
    const [again] = await group("Ann");
    expect([again.isHost, again.friends.size]).toEqual([true, 0]);
  });
});
