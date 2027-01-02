// Flying with friends: a group of up to 4 players who share a room code (BLUE-TIGER-42).
//
// The relay (worker/, on Cloudflare) only introduces the devices; then each pair of players
// talks directly over WebRTC data channels (on the same Wi-Fi the traffic stays in the house).
// If a direct connection can't be made within a few seconds (some networks block it), that
// pair's messages go through the relay instead. Each device flies its own playne and sends
// where it is 15 times a second; friends' playnes are drawn a little in the past (150 ms) so
// they move smoothly between updates.

import { lerpBody, readBody } from "./body.ts";
import { anglesOf, axesOf, between } from "../sim/axes.ts";
import type { AvatarLook } from "../avatar/look.ts";
import { cleanLook } from "../avatar/look.ts";

/** The relay. A copy saved under this key (tests, a local relay) is used instead. */
const RELAY = "wss://relay.playnes-relay.workers.dev";
/** Bump when the messages change: players on different versions are told to reload. */
export const NET_VERSION = "3";
const SEND_HZ = 15;
const DELAY = 0.15; // seconds friends are drawn in the past
const DIRECT_WAIT = 8000; // ms to try a direct connection before using the relay

function relayUrl(): string {
  try {
    return localStorage.getItem("playnes.relay") || RELAY;
  } catch {
    return RELAY;
  }
}

const COLOURS = ["RED", "BLUE", "GREEN", "GOLD", "PINK", "SKY", "LIME", "TEAL", "PLUM", "RUBY"];
const ANIMALS = ["TIGER", "PANDA", "OTTER", "EAGLE", "KOALA", "ZEBRA", "LLAMA", "WHALE", "FOX", "OWL", "BEAR", "HIPPO"];

/** A new room code, easy to read out and type: COLOUR-ANIMAL-NN. */
export function makeCode(rand: () => number = Math.random): string {
  const pick = <T>(a: T[]) => a[Math.floor(rand() * a.length)];
  return `${pick(COLOURS)}-${pick(ANIMALS)}-${String(10 + Math.floor(rand() * 90))}`;
}

/** Tidy what someone typed into a code ("blue tiger 42", "bluetiger42" -> "BLUE-TIGER-42"), or null. */
export function cleanCode(s: string): string | null {
  const t = s.toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim();
  const m = t.match(/^([A-Z]+) ?([A-Z]+)? ?([0-9]{2})$/);
  if (!m) return null;
  if (m[2]) return `${m[1]}-${m[2]}-${m[3]}`;
  // Typed without gaps: split after a colour we know.
  const c = COLOURS.find((x) => m[1].startsWith(x) && m[1].length > x.length);
  return c ? `${c}-${m[1].slice(c.length)}-${m[3]}` : null;
}

/** Quick messages: a fixed list (no typing), so nothing unkind can be sent. Sent by number. */
export const SAYINGS = [
  "Hi! 👋",
  "Follow me! ✈️",
  "Wait for me! ✋",
  "Let's land here 🛬",
  "Race you! 🏁",
  "Climb in! 🚪",
  "Nice landing! ⭐",
  "Wow! 🤩",
  "Ready? 👍",
  "Bye! 👋",
];

/** Riding in a friend's playne: whose, and where in it (its own frame: x left, y up, z forward). */
export interface NetRide {
  /** The playne owner's id. */
  id: string;
  x: number;
  y: number;
  z: number;
  /** Facing, degrees right of the playne's nose. */
  hd: number;
  /** Seat number in its cabin, or -1 standing. */
  s: number;
  /** Walking speed, m/s. */
  sp: number;
}

/** What a player sends 15 times a second. Short keys: it is sent a lot. */
export interface NetState {
  /** Sender's clock, ms. */
  t: number;
  ac: string;
  lat: number;
  lon: number;
  alt: number;
  hd: number;
  p: number;
  b: number;
  spd: number;
  thr: number;
  fl: number;
  gr: boolean;
  og: boolean;
  /** Control surfaces (roll, pitch, yaw, speedbrake), -1..1. */
  in: [number, number, number, number];
  /** Door open, 0..1. */
  dr: number;
  /** Out of the pilot's seat. */
  away: boolean;
  /** Walking outside: where, which way, how fast. */
  w?: { lat: number; lon: number; h: number; hd: number; sp: number };
  /** Nearest airport (for "fly with me" and the friends list). */
  ap?: string;
  /** Riding along in a friend's playne. */
  rd?: NetRide;
  /** The body as its own player sees it, out of the seat (Test3; see src/net/body.ts). */
  fg?: number[];
  /** The passengers' own door, 0..1 (playnes that have one). */
  dg?: number;
  /** The stunt biplane's smoke: 0 or left out = off, else its colour (src/game/smoke.ts SMOKES, from 1). */
  sm?: number;
}

/** Sharing the controls (see NetSession.onCtl). */
export interface PilotSettings {
  crashes: boolean;
  assistLevel: number;
  autoSpeed: boolean;
  freeHelp: boolean;
  realControls: boolean;
  realStalls: boolean;
  realism: boolean;
  heavy: boolean;
  rotorAir: boolean;
  autoGear: boolean;
}
export type CtlMsg = { c: "ask" | "give" | "take" | "back" } | { c: "pilot"; set: PilotSettings };

/** A co-pilot's controls: roll, pitch (-1..1), throttle lever (0..1), brakes (0..1), rudder or slide (-1..1). */
export interface NetInput {
  r: number;
  p: number;
  t: number;
  b: number;
  sl: number;
}
export const BUTTONS = ["gear", "flaps", "flaps-up", "speedbrake", "throttle-full"] as const;
export type NetButton = (typeof BUTTONS)[number];

/** The owner's instruments, for the friends riding along. */
export interface NetHud {
  /** Indicated airspeed and ground speed, knots. */
  spd: number;
  gs: number;
  /** Height above sea level and above the ground (null = not shown), feet. */
  alt: number;
  agl: number | null;
  hd: number;
  b: number;
  pt: number;
  th: number;
  gr: boolean;
  fg: boolean;
  fl: number;
  og: boolean;
  /** Speedbrakes: null = none, else out or not. */
  ab: boolean | null;
  /** They would come out if asked now (older copies of the game don't say). */
  abk?: boolean;
  cr: number;
  /** Fastest speed for flaps 1, 2, FULL (knots). */
  fll: number[];
  /** Who has the controls: "" = the owner, else that friend's id. */
  pl: string;
}

export interface Friend {
  id: string;
  name: string;
  look: AvatarLook | null;
  /** Newest first is not guaranteed; kept sorted by time. */
  snaps: NetState[];
  /** Smallest (arrival - sent) seen: maps their clock onto ours. */
  offset: number;
  heard: number;
  direct: boolean;
}

type Status = "idle" | "connecting" | "ready" | "error";

interface Peer {
  id: string;
  pc: RTCPeerConnection | null;
  fast: RTCDataChannel | null;
  sure: RTCDataChannel | null;
  direct: boolean;
  started: number;
  pending: RTCIceCandidateInit[];
}

export class NetSession {
  code: string | null = null;
  me: string | null = null;
  host: string | null = null;
  status: Status = "idle";
  /** Why it failed, in plain words, when status is "error". */
  error = "";
  readonly friends = new Map<string, Friend>();
  private listeners = new Set<() => void>();
  /** The host says where they are flying from (guests start there). */
  onWhere: (airport: string, from: string) => void = () => {};
  /** A friend sent a quick message (a number in SAYINGS). */
  onSay: (from: string, i: number) => void = () => {};
  /** A friend at your playne's door asks for it to open (or close). */
  onDoor: (from: string, open: boolean) => void = () => {};
  /**
   * Sharing the controls (see "Flying with a friend's hands" in docs/HANDOFF.md):
   * "ask" = a friend in your co-pilot seat would like to fly; "give" = the owner hands you the
   * controls of their playne; "take" = the owner takes them back; "back" = the co-pilot gives
   * them back; "pilot" = the co-pilot has them (with their own settings, which the playne now uses).
   */
  onCtl: (from: string, c: CtlMsg) => void = () => {};
  /** The co-pilot's stick, lever, brakes and rudder (they're flying your playne). */
  onInput: (from: string, i: NetInput) => void = () => {};
  /** The co-pilot pressed a button (gear, flaps...). */
  onButton: (from: string, b: NetButton) => void = () => {};
  /** The owner's instruments (you're riding in their playne). */
  onHud: (from: string, h: NetHud) => void = () => {};
  private ws: WebSocket | null = null;
  private peers = new Map<string, Peer>();
  private name = "Pilot";
  private look: AvatarLook | null = null;
  private lastSend = 0;
  private ping = 0;
  private where: string | null = null;
  /** The airport the group's leader last started from. */
  private hostWhere: string | null = null;
  private lastSay = new Map<string, number>();

  /** Call fn when something changes (players, status). Returns a function that stops it. */
  listen(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private changed(): void {
    for (const fn of [...this.listeners]) fn();
  }

  /** Your place in the group when you joined (0 = the one who started it): where you line up. */
  slot = 0;

  get inGroup(): boolean {
    return this.status === "connecting" || this.status === "ready";
  }

  get isHost(): boolean {
    return !!this.me && this.me === this.host;
  }

  /** Start a new group (a fresh code) or join one. Resolves when connected, or rejects with a reason. */
  async open(mode: "host" | "join", code: string, name: string, look: AvatarLook): Promise<void> {
    this.leave();
    this.code = code;
    this.name = name;
    this.look = look;
    this.status = "connecting";
    this.error = "";
    this.changed();
    const url = `${relayUrl()}/room/${encodeURIComponent(code)}?mode=${mode}&name=${encodeURIComponent(name)}&v=${NET_VERSION}`;
    await new Promise<void>((resolve, reject) => {
      const ws = new WebSocket(url);
      this.ws = ws;
      let settled = false;
      const fail = (why: string) => {
        if (this.ws !== ws) return;
        this.status = "error";
        this.error = why;
        this.ws = null;
        try {
          ws.close();
        } catch {
          /* closed */
        }
        this.changed();
        if (!settled) {
          settled = true;
          reject(new Error(why));
        }
      };
      const timer = setTimeout(() => fail("Couldn't reach the friends server. Check the Wi-Fi and try again."), 12000);
      ws.onmessage = (e) => {
        let m: { t: string; [k: string]: unknown };
        try {
          m = JSON.parse(String(e.data));
        } catch {
          return;
        }
        if (m.t === "error") {
          clearTimeout(timer);
          const code = String(m.code);
          fail(code === "taken" ? "That code is in use. Try again for a new one."
            : code === "nobody" ? "Nobody is using that code. Check it with your friend."
            : code === "full" ? "That group is full (4 players)."
            : code === "version" ? "Your friend has a newer Playnes. Close and reopen the app, then try again."
            : "Something went wrong. Try again.");
          return;
        }
        if (m.t === "welcome") {
          clearTimeout(timer);
          this.me = String(m.id);
          this.host = String(m.host);
          this.status = "ready";
          this.slot = (m.peers as unknown[]).length;
          // The newcomer calls everyone already here (so two players never call each other at once).
          for (const p of m.peers as { id: string; name: string }[]) {
            this.addFriend(p.id, p.name);
            this.connect(p.id, true);
          }
          settled = true;
          resolve();
          this.changed();
          return;
        }
        this.onRelayMessage(m);
      };
      ws.onclose = () => {
        if (this.ws !== ws) return;
        clearTimeout(timer);
        if (this.status === "ready") {
          this.status = "error";
          this.error = "Lost the connection to your friends.";
          this.dropAll();
          this.changed();
        } else fail("Couldn't reach the friends server. Check the Wi-Fi and try again.");
      };
    });
    this.ping = window.setInterval(() => this.wsSend({ t: "ping" }), 25000);
  }

  /** Leave the group (and close every connection). */
  leave(): void {
    clearInterval(this.ping);
    this.dropAll();
    if (this.ws) {
      const ws = this.ws;
      this.ws = null;
      try {
        ws.close(1000, "bye");
      } catch {
        /* closed */
      }
    }
    this.code = this.me = this.host = null;
    this.where = this.hostWhere = null;
    if (this.status !== "idle") {
      this.status = "idle";
      this.changed();
    }
  }

  /** Tell the group where you're flying from (the host's choice is where guests start). */
  setWhere(airport: string): void {
    this.where = airport;
    if (this.isHost) this.hostWhere = airport;
    this.event({ k: "where", ap: airport });
  }

  /** Where the group flies from: the airport its leader last picked (null before they have). */
  get groupAirport(): string | null {
    return this.hostWhere ?? this.where;
  }

  /** You left the flight (to the hangar, home...): friends stop drawing your playne straight away. */
  leftFlight(): void {
    if (this.status === "ready") this.event({ k: "off" });
  }

  /** Sharing the controls: a message to one friend. */
  ctl(to: string, c: CtlMsg): void {
    const p = this.peers.get(to);
    if (p) this.sendTo(p, JSON.stringify({ k: "ctl", ...c }), true);
  }

  private lastInput = 0;
  /** Flying a friend's playne: your controls, 20 times a second. */
  sendInput(to: string, i: NetInput): void {
    const now = performance.now();
    if (now - this.lastInput < 50) return;
    this.lastInput = now;
    const p = this.peers.get(to);
    if (p) this.sendTo(p, JSON.stringify({ k: "in", r: r3(i.r), p: r3(i.p), t: r3(i.t), b: r3(i.b), sl: r3(i.sl) }), false);
  }

  /** Flying a friend's playne: a button press. */
  sendButton(to: string, b: NetButton): void {
    const p = this.peers.get(to);
    if (p) this.sendTo(p, JSON.stringify({ k: "btn", b }), true);
  }

  private lastHud = 0;
  /** Your instruments, 10 times a second, to the friends riding in your playne. */
  sendHud(to: string[], h: NetHud): void {
    const now = performance.now();
    if (now - this.lastHud < 100 || !to.length) return;
    this.lastHud = now;
    const msg = JSON.stringify({ k: "hud", ...h, spd: Math.round(h.spd * 10) / 10, gs: Math.round(h.gs * 10) / 10, alt: Math.round(h.alt), agl: h.agl === null ? null : Math.round(h.agl), b: r3(h.b), pt: r3(h.pt), th: r3(h.th) });
    for (const id of to) {
      const p = this.peers.get(id);
      if (p) this.sendTo(p, msg, false);
    }
  }

  /** Send a quick message (a number in SAYINGS) to everyone. */
  say(i: number): void {
    if (i >= 0 && i < SAYINGS.length) this.event({ k: "say", i });
  }

  /** Ask a friend to open (or close) their playne's door. */
  askDoor(to: string, open: boolean): void {
    const p = this.peers.get(to);
    if (p) this.sendTo(p, JSON.stringify({ k: "door", open }), true);
  }

  /** Send your playne's state (call every frame; it goes out 15 times a second). */
  sendState(s: Omit<NetState, "t">): void {
    if (this.status !== "ready" || !this.peers.size) return;
    const now = performance.now();
    if (now - this.lastSend < 1000 / SEND_HZ) return;
    this.lastSend = now;
    const msg = JSON.stringify({ k: "s", ...round(s), t: Math.round(now) });
    for (const p of this.peers.values()) this.sendTo(p, msg, false);
  }

  /** A friend's state now (drawn 150 ms in the past, smoothed between updates), or null. */
  stateOf(f: Friend): NetState | null {
    const s = f.snaps;
    if (!s.length) return null;
    const t = performance.now() - f.offset - DELAY * 1000;
    // Nothing for 10 s: gone quiet (leaving a flight says so straight away, with "off"). Long
    // enough that a Wi-Fi hiccup or a slow moment doesn't drop a passenger out of the playne.
    if (t - s[s.length - 1].t > 10000) return null;
    let i = s.length - 1;
    while (i > 0 && s[i - 1].t > t) i--;
    if (i === 0 || s.length === 1) return s[0].t >= t ? s[0] : extrapolate(s[s.length - 1], t);
    const a = s[i - 1], b = s[i];
    if (t >= b.t) return extrapolate(b, t);
    return lerpState(a, b, (t - a.t) / Math.max(1, b.t - a.t));
  }

  // ------------------------------------------------------------------ inside

  private wsSend(m: unknown): void {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(m));
  }

  private addFriend(id: string, name: string): Friend {
    let f = this.friends.get(id);
    if (!f) {
      f = { id, name: cleanName(name), look: null, snaps: [], offset: Infinity, heard: performance.now(), direct: false };
      this.friends.set(id, f);
    }
    return f;
  }

  private onRelayMessage(m: { t: string; [k: string]: unknown }): void {
    if (m.t === "join") {
      this.addFriend(String(m.id), String(m.name));
      this.connect(String(m.id), false); // they'll call us; until then (or if they can't), the relay
      this.changed();
    } else if (m.t === "leave") {
      this.drop(String(m.id));
      this.changed();
    } else if (m.t === "host") {
      this.host = String(m.id);
      this.changed();
    } else if (m.t === "signal") void this.onSignal(String(m.from), m.data as Signal);
    else if (m.t === "relay") this.onData(String(m.from), m.data, false);
  }

  /** Call a friend (or get ready to be called). */
  private connect(id: string, call: boolean): Peer {
    let p = this.peers.get(id);
    if (p) return p;
    p = { id, pc: null, fast: null, sure: null, direct: false, started: performance.now(), pending: [] };
    this.peers.set(id, p);
    const peer = p;
    try {
      const pc = new RTCPeerConnection({ iceServers: [{ urls: "stun:stun.l.google.com:19302" }] });
      peer.pc = pc;
      // Two channels agreed on both sides in advance: "fast" for positions (late ones are
      // dropped, never resent), "sure" for events (always arrive, in order).
      peer.fast = pc.createDataChannel("fast", { negotiated: true, id: 0, ordered: false, maxRetransmits: 0 });
      peer.sure = pc.createDataChannel("sure", { negotiated: true, id: 1, ordered: true });
      for (const ch of [peer.fast, peer.sure]) {
        ch.onmessage = (e) => {
          let d: unknown;
          try {
            d = JSON.parse(String(e.data));
          } catch {
            return;
          }
          this.onData(id, d, true);
        };
      }
      peer.sure.onopen = () => {
        peer.direct = true;
        const f = this.friends.get(id);
        if (f) f.direct = true;
        this.hello(peer);
        this.changed();
      };
      pc.onicecandidate = (e) => {
        if (e.candidate) this.wsSend({ t: "signal", to: id, data: { c: e.candidate.toJSON() } });
      };
      if (call) {
        void (async () => {
          await pc.setLocalDescription(await pc.createOffer());
          this.wsSend({ t: "signal", to: id, data: { d: pc.localDescription?.toJSON() } });
        })();
      }
    } catch {
      peer.pc = null; // no WebRTC: everything goes through the relay
    }
    // Until (unless) the direct line opens, say hello through the relay.
    setTimeout(() => {
      if (this.peers.get(id) === peer && !peer.direct) this.hello(peer);
    }, call ? 300 : 600);
    return peer;
  }

  private async onSignal(from: string, data: Signal): Promise<void> {
    if (!this.friends.has(from)) this.addFriend(from, "Pilot");
    const p = this.connect(from, false);
    const pc = p.pc;
    if (!pc || !data) return;
    try {
      if (data.d) {
        await pc.setRemoteDescription(data.d);
        for (const c of p.pending.splice(0)) await pc.addIceCandidate(c).catch(() => {});
        if (data.d.type === "offer") {
          await pc.setLocalDescription(await pc.createAnswer());
          this.wsSend({ t: "signal", to: from, data: { d: pc.localDescription?.toJSON() } });
        }
      } else if (data.c) {
        if (pc.remoteDescription) await pc.addIceCandidate(data.c).catch(() => {});
        else p.pending.push(data.c);
      }
    } catch {
      /* the relay carries on for this friend */
    }
  }

  private hello(p: Peer): void {
    this.sendTo(p, JSON.stringify({ k: "hello", name: this.name, look: this.look }), true);
    if (this.where) this.sendTo(p, JSON.stringify({ k: "where", ap: this.where }), true);
  }

  private event(e: Record<string, unknown>): void {
    const msg = JSON.stringify(e);
    for (const p of this.peers.values()) this.sendTo(p, msg, true);
  }

  private sendTo(p: Peer, msg: string, sure: boolean): void {
    const ch = sure ? p.sure : p.fast;
    if (ch && ch.readyState === "open") {
      try {
        ch.send(msg);
        return;
      } catch {
        /* fall back */
      }
    }
    // No direct line (yet, or ever): through the relay. Positions only after the wait, so a
    // connection that's about to open doesn't double up.
    if (!sure && performance.now() - p.started < DIRECT_WAIT) return;
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(`{"t":"relay","to":${JSON.stringify(p.id)},"data":${msg}}`);
  }

  private onData(from: string, d: unknown, direct: boolean): void {
    if (!d || typeof d !== "object") return;
    const m = d as Record<string, unknown>;
    const f = this.friends.get(from) ?? this.addFriend(from, "Pilot");
    f.heard = performance.now();
    if (m.k === "s") {
      const s = readState(m);
      if (!s) return;
      if (!direct && this.peers.get(from)?.direct) return; // a late copy through the relay
      f.offset = Math.min(f.offset, performance.now() - s.t);
      // Keep about 1.5 s of history, in time order.
      if (f.snaps.length && s.t <= f.snaps[f.snaps.length - 1].t) return;
      f.snaps.push(s);
      while (f.snaps.length > 2 && f.snaps[0].t < s.t - 1500) f.snaps.shift();
    } else if (m.k === "hello") {
      f.name = cleanName(String(m.name ?? f.name));
      f.look = m.look ? cleanLook(m.look) : null;
      this.changed();
    } else if (m.k === "where" && typeof m.ap === "string" && /^[A-Z0-9]{3,4}$/.test(m.ap)) {
      if (from === this.host) {
        this.hostWhere = m.ap;
        this.onWhere(m.ap, from);
        this.changed();
      }
    } else if (m.k === "off") {
      f.snaps.length = 0; // left the flight: their playne goes
    } else if (m.k === "ctl") {
      const c = readCtl(m);
      if (c) this.onCtl(from, c);
    } else if (m.k === "in") {
      const i = readInput(m);
      if (i) this.onInput(from, i);
    } else if (m.k === "btn" && typeof m.b === "string" && (BUTTONS as readonly string[]).includes(m.b)) {
      this.onButton(from, m.b as NetButton);
    } else if (m.k === "hud") {
      const h = readHud(m);
      if (h) this.onHud(from, h);
    } else if (m.k === "say" && typeof m.i === "number" && Number.isInteger(m.i) && m.i >= 0 && m.i < SAYINGS.length) {
      // (At most one every second from each friend.)
      const now = performance.now();
      if (now - (this.lastSay.get(from) ?? -1e9) < 1000) return;
      this.lastSay.set(from, now);
      this.onSay(from, m.i);
    } else if (m.k === "door" && typeof m.open === "boolean") this.onDoor(from, m.open);
  }

  private drop(id: string): void {
    const p = this.peers.get(id);
    if (p) {
      try {
        p.pc?.close();
      } catch {
        /* closed */
      }
      this.peers.delete(id);
    }
    this.friends.delete(id);
  }

  private dropAll(): void {
    for (const id of [...this.peers.keys(), ...this.friends.keys()]) this.drop(id);
  }
}

interface Signal {
  d?: RTCSessionDescriptionInit;
  c?: RTCIceCandidateInit;
}

function cleanName(s: string): string {
  return s.replace(/[^A-Za-z0-9 _.'-]/g, "").trim().slice(0, 16) || "Pilot";
}

const num = (v: unknown, lo: number, hi: number): number | null => (typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi ? v : null);

/** A state from a friend, checked (anything odd is dropped). */
export function readState(m: Record<string, unknown>): NetState | null {
  const t = num(m.t, 0, 1e13), lat = num(m.lat, -90, 90), lon = num(m.lon, -180, 180), alt = num(m.alt, -1000, 30000);
  const hd = num(m.hd, -720, 720), p = num(m.p, -180, 180), b = num(m.b, -180, 180);
  if (t === null || lat === null || lon === null || alt === null || hd === null || p === null || b === null) return null;
  if (typeof m.ac !== "string" || !/^[a-z0-9]{2,12}$/.test(m.ac)) return null;
  const inp = Array.isArray(m.in) ? (m.in as unknown[]).slice(0, 4).map((v) => num(v, -2, 2) ?? 0) : [0, 0, 0, 0];
  while (inp.length < 4) inp.push(0);
  let w: NetState["w"];
  if (m.w && typeof m.w === "object") {
    const x = m.w as Record<string, unknown>;
    const wl = num(x.lat, -90, 90), wo = num(x.lon, -180, 180), wh = num(x.h, -1000, 30000);
    if (wl !== null && wo !== null && wh !== null) w = { lat: wl, lon: wo, h: wh, hd: num(x.hd, -720, 720) ?? 0, sp: num(x.sp, 0, 20) ?? 0 };
  }
  return {
    t, ac: m.ac, lat, lon, alt, hd, p, b,
    spd: num(m.spd, 0, 1000) ?? 0,
    thr: num(m.thr, 0, 1) ?? 0,
    fl: Math.round(num(m.fl, 0, 3) ?? 0),
    gr: m.gr === true,
    og: m.og === true,
    in: inp as NetState["in"],
    dr: num(m.dr, 0, 1) ?? 0,
    away: m.away === true,
    w,
    ap: typeof m.ap === "string" && /^[A-Z0-9]{3,4}$/.test(m.ap) ? m.ap : undefined,
    rd: readRide(m.rd),
    fg: readBody(m.fg),
    dg: num(m.dg, 0, 1) ?? undefined,
    sm: Math.round(num(m.sm, 0, 20) ?? 0) || undefined,
  };
}

function readRide(v: unknown): NetRide | undefined {
  if (!v || typeof v !== "object") return undefined;
  const r = v as Record<string, unknown>;
  if (typeof r.id !== "string" || !/^[A-Za-z0-9-]{1,40}$/.test(r.id)) return undefined;
  const x = num(r.x, -40, 40), y = num(r.y, -10, 20), z = num(r.z, -40, 40);
  if (x === null || y === null || z === null) return undefined;
  const s = num(r.s, -1, 40);
  return { id: r.id, x, y, z, hd: num(r.hd, -720, 720) ?? 0, s: s === null ? -1 : Math.round(s), sp: num(r.sp, 0, 20) ?? 0 };
}

const r3 = (v: number) => Math.round(v * 1000) / 1000;

export function readCtl(m: Record<string, unknown>): CtlMsg | null {
  if (m.c === "ask" || m.c === "give" || m.c === "take" || m.c === "back") return { c: m.c };
  if (m.c !== "pilot" || !m.set || typeof m.set !== "object") return null;
  const x = m.set as Record<string, unknown>;
  return {
    c: "pilot",
    set: {
      crashes: x.crashes === true,
      assistLevel: Math.round(num(x.assistLevel, 0, 4) ?? 3),
      autoSpeed: x.autoSpeed === true,
      freeHelp: x.freeHelp === true,
      realControls: x.realControls === true,
      realStalls: x.realStalls === true,
      realism: x.realism === true,
      heavy: x.heavy === true,
      rotorAir: x.rotorAir === true,
      autoGear: x.autoGear === true,
    },
  };
}

export function readInput(m: Record<string, unknown>): NetInput | null {
  const r = num(m.r, -1, 1), p = num(m.p, -1, 1), t = num(m.t, 0, 1);
  if (r === null || p === null || t === null) return null;
  return { r, p, t, b: num(m.b, 0, 1) ?? 0, sl: num(m.sl, -1, 1) ?? 0 };
}

export function readHud(m: Record<string, unknown>): NetHud | null {
  const spd = num(m.spd, -50, 2000), alt = num(m.alt, -2000, 80000);
  if (spd === null || alt === null) return null;
  const fll = Array.isArray(m.fll) ? (m.fll as unknown[]).slice(0, 3).map((v) => num(v, 0, 2000) ?? 999) : [999, 999, 999];
  while (fll.length < 3) fll.push(999);
  return {
    spd, alt,
    gs: num(m.gs, -50, 2000) ?? spd,
    agl: m.agl === null ? null : num(m.agl, -100, 80000),
    hd: num(m.hd, -720, 720) ?? 0,
    b: num(m.b, -180, 180) ?? 0,
    pt: num(m.pt, -180, 180) ?? 0,
    th: num(m.th, 0, 1) ?? 0,
    gr: m.gr === true,
    fg: m.fg === true,
    fl: Math.round(num(m.fl, 0, 3) ?? 0),
    og: m.og === true,
    ab: m.ab === true ? true : m.ab === false ? false : null,
    abk: m.abk !== false,
    cr: num(m.cr, 0, 80000) ?? 10000,
    fll,
    pl: typeof m.pl === "string" && /^[A-Za-z0-9-]{0,40}$/.test(m.pl) ? m.pl : "",
  };
}

/** Fewer digits on the wire (about a centimetre, a tenth of a degree). */
function round(s: Omit<NetState, "t">): Omit<NetState, "t"> {
  const r = (v: number, d: number) => Math.round(v * d) / d;
  return {
    ...s,
    lat: r(s.lat, 1e7), lon: r(s.lon, 1e7), alt: r(s.alt, 100), hd: r(s.hd, 10), p: r(s.p, 10), b: r(s.b, 10), spd: r(s.spd, 10), thr: r(s.thr, 100), dr: r(s.dr, 100),
    in: s.in.map((v) => r(v, 100)) as NetState["in"],
    w: s.w ? { lat: r(s.w.lat, 1e7), lon: r(s.w.lon, 1e7), h: r(s.w.h, 100), hd: r(s.w.hd, 10), sp: r(s.w.sp, 10) } : undefined,
    rd: s.rd ? { ...s.rd, x: r(s.rd.x, 1000), y: r(s.rd.y, 1000), z: r(s.rd.z, 1000), hd: r(s.rd.hd, 10), sp: r(s.rd.sp, 10) } : undefined,
    dg: s.dg ? r(s.dg, 100) : undefined,
  };
}

const angLerp = (a: number, b: number, t: number) => a + ((((b - a) % 360) + 540) % 360 - 180) * t;

/** Between two attitudes. Near straight up or down (the stunt biplane's loops) the three angles jump about: there the nose and the wings are turned instead. */
function lerpAngles(a: NetState, b: NetState, t: number): { hd: number; p: number; b: number } {
  const flat = Math.abs(a.p) < 50 && Math.abs(b.p) < 50 && Math.abs(angLerp(a.hd, b.hd, 1) - a.hd) < 100;
  if (flat) return { hd: ((angLerp(a.hd, b.hd, t) % 360) + 360) % 360, p: angLerp(a.p, b.p, t), b: angLerp(a.b, b.b, t) };
  const q = between(axesOf(a.hd, a.p, a.b), axesOf(b.hd, b.p, b.b), t), e = anglesOf(q);
  return { hd: e.heading, p: e.pitch, b: e.bank };
}

export function lerpState(a: NetState, b: NetState, t: number): NetState {
  const l = (x: number, y: number) => x + (y - x) * t;
  const near = t < 0.5 ? a : b;
  return {
    ...near,
    t: l(a.t, b.t),
    lat: l(a.lat, b.lat), lon: l(a.lon, b.lon), alt: l(a.alt, b.alt),
    ...lerpAngles(a, b, t),
    spd: l(a.spd, b.spd), thr: l(a.thr, b.thr), dr: l(a.dr, b.dr),
    in: a.in.map((v, i) => l(v, b.in[i])) as NetState["in"],
    w: a.w && b.w ? { lat: l(a.w.lat, b.w.lat), lon: l(a.w.lon, b.w.lon), h: l(a.w.h, b.w.h), hd: ((angLerp(a.w.hd, b.w.hd, t) % 360) + 360) % 360, sp: l(a.w.sp, b.w.sp) } : near.w,
    rd: a.rd && b.rd && a.rd.id === b.rd.id && a.rd.s === b.rd.s ? { ...near.rd!, x: l(a.rd.x, b.rd.x), y: l(a.rd.y, b.rd.y), z: l(a.rd.z, b.rd.z), hd: ((angLerp(a.rd.hd, b.rd.hd, t) % 360) + 360) % 360 } : near.rd,
    fg: a.fg && b.fg ? lerpBody(a.fg, b.fg, t) : near.fg,
    dg: a.dg !== undefined && b.dg !== undefined ? l(a.dg, b.dg) : near.dg,
  };
}

/** Carry on along the same line for up to half a second when updates are late. */
function extrapolate(s: NetState, t: number): NetState {
  const dt = Math.min(0.5, Math.max(0, (t - s.t) / 1000));
  if (dt <= 0 || s.og) return s;
  const hr = (s.hd * Math.PI) / 180, gamma = (s.p * Math.PI) / 180;
  const d = s.spd * dt * Math.cos(gamma);
  return {
    ...s,
    lat: s.lat + (d * Math.cos(hr)) / 111320,
    lon: s.lon + (d * Math.sin(hr)) / (111320 * Math.cos((s.lat * Math.PI) / 180)),
  };
}
