// Sound: voice lines (pre-generated files, device speech as fallback), simple sound effects
// and a synthesized engine that follows the throttle. Web Audio needs a tap to start on iPad,
// so `unlock()` is called from the "Tap to fly" button.

import { note } from "../game/freezes.ts";
import { findVoiceList } from "./voiceList.ts";
import { lineKey, speakable, type Line } from "../data/lines.ts";
import { deviceClass } from "../world/device.ts";

// A decoded voice line is raw audio (~0.5 MB for a few seconds). Keeping every line ever said
// adds up to 100+ MB over a long session, which on iPhone/iPad can make Safari reload the page.
// Keep only the most recent ones; older lines reload from the (cached) file if needed again.
const MAX_BUFFERS = { phone: 20, tablet: 30, desktop: 60 }[deviceClass()];

type Caption = (line: Line | null) => void;

interface Queued {
  line: Line;
  resolve: () => void;
}

export class Audio {
  ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private voiceGain: GainNode | null = null;
  private manifest: Record<string, string> = {};
  /** Where the recordings are (Test2 has none of its own and uses the test copy's). */
  private voiceBase = "./audio/voice/";
  /** Lines spoken by the device voice instead of a recording, and why (newest last). */
  readonly misses: { text: string; why: "no recording" | "slow" | "failed" }[] = [];
  private buffers = new Map<string, Promise<AudioBuffer | null>>();
  private queue: Queued[] = [];
  private speaking = false;
  private current: AudioBufferSourceNode | null = null;
  private engine: EngineSound | null = null;
  volume = 0.9;
  onCaption: Caption = () => {};
  /** Bumped whenever the voice is cut off; a line still loading then isn't played. */
  private voiceGen = 0;
  /** Ends the line playing now (see next()). */
  private endCurrent: (() => void) | null = null;

  async init(): Promise<void> {
    const list = await findVoiceList();
    if (list) {
      this.manifest = list.files;
      this.voiceBase = list.base;
    }
    /* no recordings: device speech will be used */
  }

  /** Fetch the recordings list again (a line wasn't on it), at most once a minute. */
  private refreshManifest(): Promise<void> {
    const now = performance.now();
    if (now - this.manifestAt < 60_000) return this.manifestLoading ?? Promise.resolve();
    this.manifestAt = now;
    this.manifestLoading = fetch(`${this.voiceBase}manifest.json?fresh=${Date.now()}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((m: Record<string, string> | null) => {
        if (m && typeof m === "object") this.manifest = m;
      })
      .catch(() => {})
      .finally(() => (this.manifestLoading = null));
    return this.manifestLoading;
  }
  private manifestAt = -1e9;
  private manifestLoading: Promise<void> | null = null;

  /** Call from a user tap. */
  unlock(): void {
    if (!this.ctx) {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new Ctx();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.volume;
      this.master.connect(this.ctx.destination);
      this.voiceGain = this.ctx.createGain();
      this.voiceGain.gain.value = 1.0;
      this.voiceGain.connect(this.master);
    }
    void this.ctx.resume();
    // iOS also needs speech "warmed up" from a gesture.
    try {
      const u = new SpeechSynthesisUtterance(" ");
      u.volume = 0;
      speechSynthesis.speak(u);
    } catch {
      /* no speech synthesis */
    }
  }

  setVolume(v: number): void {
    this.volume = v;
    if (this.master) this.master.gain.value = v;
  }

  private load(id: string): Promise<AudioBuffer | null> {
    let p = this.buffers.get(id);
    if (p) {
      // Most recently used goes to the end.
      this.buffers.delete(id);
      this.buffers.set(id, p);
    } else {
      const file = this.manifest[id];
      // Asked for before the first tap (no sound system yet) or with no recording: don't remember
      // the miss, or the line would stay on the device voice for the rest of the session.
      if (!file || !this.ctx) return Promise.resolve(null);
      const ctx = this.ctx;
      p = fetch(`${this.voiceBase}${file}`)
        .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
        .then((b) => ctx.decodeAudioData(b))
        .catch(() => null);
      this.buffers.set(id, p);
      this.trimBuffers();
    }
    return p;
  }

  private trimBuffers(): void {
    if (this.buffers.size <= MAX_BUFFERS) return;
    const keep = new Set(this.queue.map((q) => lineKey(q.line)));
    for (const id of this.buffers.keys()) {
      if (this.buffers.size <= MAX_BUFFERS) break;
      if (!keep.has(id)) this.buffers.delete(id);
    }
  }

  /** Warm the cache for lines that will be needed soon. */
  preload(lines: Line[]): void {
    for (const l of lines) void this.load(lineKey(l));
  }

  /** Queue a line. `interrupt` clears the queue and cuts off the current line. */
  say(line: Line, opts: { interrupt?: boolean } = {}): Promise<void> {
    if (opts.interrupt) this.stopVoice();
    // Remember that a line was asked for in this turn of the page's work: a screen that says
    // its own line just before it appears mustn't have that line cut off (see leftScreen()).
    if (!this.saidThisTurn) {
      this.saidThisTurn = true;
      queueMicrotask(() => (this.saidThisTurn = false));
    }
    return new Promise((resolve) => {
      this.queue.push({ line, resolve });
      if (!this.speaking) void this.next();
    });
  }

  private saidThisTurn = false;

  /**
   * A menu screen was left for another one: the line the old screen was saying (a playne's
   * description in the hangar, a charter card...) stops. A line the new screen asked for in
   * the same moment keeps playing.
   */
  leftScreen(): void {
    if (!this.saidThisTurn) this.stopVoice();
  }

  stopVoice(): void {
    this.voiceGen++;
    for (const q of this.queue) q.resolve();
    this.queue = [];
    try {
      this.current?.stop();
    } catch {
      /* already stopped */
    }
    this.current = null;
    // Safari doesn't always report a stopped line as ended: finish it here.
    this.endCurrent?.();
    // Only when the device voice was used: asking it anything holds an iPad up for a moment, and it
    // was asked at every new co-pilot line (owner, 23 Dec: "copilot messages ... might cause a stutter").
    if (this.deviceSpoke) {
      this.deviceSpoke = false;
      try {
        speechSynthesis.cancel();
      } catch {
        /* none */
      }
    }
  }

  private deviceSpoke = false;

  get busy(): boolean {
    return this.speaking || this.queue.length > 0;
  }

  private async next(): Promise<void> {
    const item = this.queue.shift();
    if (!item) {
      this.speaking = false;
      this.onCaption(null);
      return;
    }
    this.speaking = true;
    note("voice");
    this.onCaption(item.line);
    const gen = this.voiceGen;
    // A voice file that never arrives (or never decodes) mustn't hold up the co-pilot.
    const key = lineKey(item.line);
    // Not on the list: the list may be older than the game (fetch it again, once).
    if (!this.manifest[key]) await Promise.race([this.refreshManifest(), new Promise((r) => setTimeout(r, 3000))]);
    let slow = false;
    const buf = await Promise.race([
      this.load(key),
      new Promise<null>((r) =>
        setTimeout(() => {
          slow = true;
          r(null);
        }, 10_000),
      ),
    ]);
    if (!buf && gen === this.voiceGen) {
      this.misses.push({ text: item.line.text, why: !this.manifest[key] ? "no recording" : slow ? "slow" : "failed" });
      if (this.misses.length > 50) this.misses.shift();
      // A failed download or decode isn't kept: the next time, try the file again.
      if (!slow) this.buffers.delete(key);
    }
    if (gen !== this.voiceGen) {
      // Cut off (a newer line interrupted) while its voice file was loading: skip it.
    } else if (buf && this.ctx && this.voiceGain) {
      await new Promise<void>((done) => {
        // The line ends when the sound does, or a moment after its length at the latest: on an
        // iPad the sound sometimes never reports that it ended (audio paused by the system, a
        // call, another app), which left the caption on screen and the co-pilot stuck.
        let finished = false;
        const finish = () => {
          if (finished) return;
          finished = true;
          clearTimeout(timer);
          if (this.endCurrent === finish) this.endCurrent = null;
          done();
        };
        const timer = setTimeout(finish, buf.duration * 1000 + 1500);
        const src = this.ctx!.createBufferSource();
        src.buffer = buf;
        src.connect(this.voiceGain!);
        src.onended = finish;
        this.current = src;
        this.endCurrent = finish;
        if (this.ctx!.state !== "running") void this.ctx!.resume().catch(() => {});
        src.start();
      });
    } else {
      await this.speakDevice(item.line);
    }
    this.current = null;
    item.resolve();
    void this.next();
  }

  private speakDevice(line: Line): Promise<void> {
    this.deviceSpoke = true;
    note("device voice");
    return new Promise((resolve) => {
      try {
        const u = new SpeechSynthesisUtterance(speakable(line.text));
        u.rate = line.who === "tower" ? 1.05 : 0.95;
        u.pitch = line.who === "tower" ? 0.9 : 1.1;
        u.volume = this.volume;
        const voices = speechSynthesis.getVoices().filter((v) => v.lang.startsWith("en"));
        const pick = line.who === "tower" ? voices.find((v) => /Daniel|Fred|Alex|Male|Guy/i.test(v.name)) : voices.find((v) => /Samantha|Karen|Female|Aria|Jenny/i.test(v.name));
        if (pick) u.voice = pick;
        const timer = setTimeout(resolve, 2500 + line.text.length * 90);
        u.onend = () => {
          clearTimeout(timer);
          resolve();
        };
        u.onerror = () => {
          clearTimeout(timer);
          resolve();
        };
        speechSynthesis.speak(u);
      } catch {
        setTimeout(resolve, 1200 + line.text.length * 50);
      }
    });
  }

  // ----- Sound effects -----

  private tone(freq: number, start: number, dur: number, type: OscillatorType = "sine", gain = 0.2): void {
    if (!this.ctx || !this.master) return;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.value = freq;
    const t0 = this.ctx.currentTime + start;
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(gain, t0 + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g).connect(this.master);
    o.start(t0);
    o.stop(t0 + dur + 0.05);
  }

  private noiseBurst(dur: number, filterFreq: number, gain: number, type: BiquadFilterType = "lowpass"): void {
    if (!this.ctx || !this.master) return;
    const len = Math.floor(this.ctx.sampleRate * dur);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 2;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = filterFreq;
    const g = this.ctx.createGain();
    g.gain.value = gain;
    src.connect(f).connect(g).connect(this.master);
    src.start();
  }

  /**
   * Sonic boom: the double "crack-crack" of the nose and tail shock waves (two N-shaped
   * pressure jumps ~0.13 s apart), then a rolling rumble with a couple of echoes off the
   * ground. Kept mostly above ~120 Hz, so iPad and phone speakers can actually play it
   * (a deep thump alone is inaudible on them).
   */
  private sonicBoom(): void {
    if (!this.ctx || !this.master) return;
    const rate = this.ctx.sampleRate;
    const len = Math.floor(rate * 2.6);
    const buf = this.ctx.createBuffer(1, len, rate);
    const d = buf.getChannelData(0);
    const nWave = (t0: number, dur: number, amp: number) => {
      const a = Math.floor(t0 * rate);
      const n = Math.floor(dur * rate);
      for (let i = 0; i < n && a + i < len; i++) {
        // Sudden jump up, straight ramp down past zero, sudden jump back.
        d[a + i] += amp * (1 - (2 * i) / n);
      }
    };
    const crack = (t0: number, amp: number) => {
      nWave(t0, 0.085, amp);
      nWave(t0 + 0.13, 0.085, amp * 0.9);
    };
    crack(0.02, 0.9);
    crack(0.42, 0.22); // echo off the ground
    crack(0.95, 0.08); // farther echo
    // Rumble: low-passed noise that swells after the crack and dies away.
    let lp = 0;
    let lp2 = 0;
    const k = 1 - Math.exp((-2 * Math.PI * 380) / rate);
    for (let i = Math.floor(0.03 * rate); i < len; i++) {
      const t = i / rate;
      lp += k * (Math.random() * 2 - 1 - lp);
      lp2 += k * (lp - lp2);
      const env = Math.min(1, (t - 0.03) / 0.08) * Math.exp(-(t - 0.03) / 0.55);
      d[i] += lp2 * 2.6 * env;
    }
    let peak = 0;
    for (let i = 0; i < len; i++) peak = Math.max(peak, Math.abs(d[i]));
    if (peak > 0) for (let i = 0; i < len; i++) d[i] /= peak;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    // Round off the very top so the crack is punchy, not a harsh click.
    const f = this.ctx.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.value = 2400;
    // A little extra body where small speakers still respond.
    const body = this.ctx.createBiquadFilter();
    body.type = "peaking";
    body.frequency.value = 160;
    body.Q.value = 0.8;
    body.gain.value = 6;
    const g = this.ctx.createGain();
    g.gain.value = 0.95;
    src.connect(f).connect(body).connect(g).connect(this.master);
    src.start();
  }

  sfx(name: "ding" | "hoop" | "thunk" | "chirp" | "star" | "click" | "cash" | "whoosh" | "crash" | "boom"): void {
    note(`sound ${name}`);
    switch (name) {
      case "ding":
        this.tone(880, 0, 0.6, "sine", 0.18);
        this.tone(660, 0.18, 0.8, "sine", 0.15);
        break;
      case "hoop":
        [660, 880, 1320].forEach((f, i) => this.tone(f, i * 0.06, 0.3, "triangle", 0.12));
        break;
      case "thunk":
        // Gear motor hum, then a soft clunk as the wheels lock.
        this.tone(160, 0, 0.5, "triangle", 0.05);
        this.tone(110, 0.45, 0.18, "sine", 0.16);
        this.noiseBurst(0.08, 260, 0.18);
        break;
      case "chirp":
        this.noiseBurst(0.18, 2500, 0.5, "bandpass");
        break;
      case "star":
        [1046, 1318, 1568, 2093].forEach((f, i) => this.tone(f, i * 0.08, 0.4, "sine", 0.1));
        break;
      case "click":
        this.tone(1200, 0, 0.05, "square", 0.05);
        break;
      case "cash":
        [1568, 2093].forEach((f, i) => this.tone(f, i * 0.09, 0.3, "triangle", 0.1));
        break;
      case "crash":
        this.noiseBurst(1.6, 500, 1.2);
        this.noiseBurst(0.5, 2200, 0.5, "bandpass");
        this.tone(60, 0, 0.8, "sine", 0.4);
        break;
      case "boom":
        this.sonicBoom();
        break;
      case "whoosh":
        this.noiseBurst(1.2, 900, 0.35);
        break;
    }
  }

  // ----- Engine -----

  /**
   * Engines, wind and friends' engines go through this, so a pause silences them all at once
   * (owner, 22 Dec 2026: no engine whine while paused); the menu clicks still play.
   */
  private engineBus: GainNode | null = null;
  private bus(): GainNode | null {
    if (!this.ctx || !this.master) return null;
    if (!this.engineBus) {
      this.engineBus = this.ctx.createGain();
      this.engineBus.connect(this.master);
    }
    return this.engineBus;
  }

  /** Paused (true): fade the engines and wind out, and stop the co-pilot; false: back on. */
  setGamePaused(p: boolean): void {
    const b = this.bus();
    if (b && this.ctx) glide(b.gain, p ? 0 : 1, this.ctx.currentTime, 0.05);
    if (p) this.stopVoice();
  }

  /** Engines and wind fade out (true) or come back; the co-pilot keeps talking. For the cards after a landing. */
  hushEngines(quiet: boolean): void {
    const b = this.bus();
    if (b && this.ctx) glide(b.gain, quiet ? 0 : 1, this.ctx.currentTime, quiet ? 0.4 : 0.15);
  }

  startEngine(kind: "piston" | "turboprop" | "jet" | "fighter" | "helicopter" | "tiltrotor" | "blackbird" | "stunt"): void {
    if (!this.ctx || !this.master) return;
    this.stopEngine();
    const b = this.bus()!;
    glide(b.gain, 1, this.ctx.currentTime, 0.05);
    // (Through its own level: heard from outside, it fades with distance.)
    const level = this.ctx.createGain();
    level.connect(b);
    this.engineLevel = level;
    this.levelWas = 1;
    this.engine = new EngineSound(this.ctx, level, kind === "fighter" ? "jet" : kind === "blackbird" ? "ramjet" : kind === "helicopter" || kind === "tiltrotor" ? "heli" : kind);
  }

  /** `up`: the Osprey's rotors, 1 = straight up (helicopter), 0 = forward (big propellers). */
  updateEngine(throttle: number, speed: number, up?: number): void {
    this.engine?.update(throttle, speed, up);
  }

  stopEngine(): void {
    this.engine?.stop();
    this.engine = null;
    const level = this.engineLevel;
    this.engineLevel = null;
    if (level) setTimeout(() => level.disconnect(), 2000);
  }

  get engineRunning(): boolean {
    return !!this.engine;
  }

  private engineLevel: GainNode | null = null;
  private levelAt = -1;
  private levelWas = 1;
  /** How loud your own engine is where you are: 1 in the seat, less as you walk away from the playne. */
  setEngineLevel(v: number): void {
    if (!this.engineLevel || !this.ctx) return;
    const t = this.ctx.currentTime;
    if (Math.abs(v - this.levelWas) < 0.01 || (v !== 1 && t - this.levelAt < 0.1)) return;
    this.levelAt = t;
    this.levelWas = v;
    glide(this.engineLevel.gain, v, t, 0.2);
  }

  /** A friend's engine, heard from a distance: update(throttle, level 0..1), then stop(). */
  remoteEngine(kind: "piston" | "turboprop" | "jet" | "fighter" | "helicopter" | "tiltrotor" | "blackbird" | "stunt"): RemoteEngine | null {
    const ctx = this.ctx;
    if (!ctx || !this.master) return null;
    const level = ctx.createGain();
    level.gain.value = 0;
    level.connect(this.bus() ?? this.master);
    const e = new EngineSound(ctx, level, kind === "fighter" ? "jet" : kind === "blackbird" ? "ramjet" : kind === "helicopter" || kind === "tiltrotor" ? "heli" : kind);
    return {
      update: (throttle, lvl) => {
        e.update(throttle, 0);
        glide(level.gain, Math.max(0, Math.min(1, lvl)), ctx.currentTime, 0.25);
      },
      stop: () => {
        e.stop();
        setTimeout(() => level.disconnect(), 2000);
      },
    };
  }
}

export interface RemoteEngine {
  update(throttle: number, level: number): void;
  stop(): void;
}

/**
 * Glide a sound setting to a new value, clearing what was scheduled before: the browser keeps a
 * list of scheduled changes per setting, and Safari doesn't drop old ones by itself.
 */
function glide(p: AudioParam | undefined, v: number, t: number, k: number): void {
  if (!p) return;
  const cur = p.value;
  p.cancelScheduledValues(0);
  p.setValueAtTime(cur, t);
  p.setTargetAtTime(v, t, k);
}

class EngineSound {
  private nodes: AudioScheduledSourceNode[] = [];
  private toneOsc: OscillatorNode;
  private toneGain: GainNode;
  private noiseFilter: BiquadFilterNode;
  private noiseGain: GainNode;
  private windGain: GainNode;
  private out: GainNode;

  private thump: GainNode | null = null;
  private thumpOsc: OscillatorNode | null = null;
  private whine: OscillatorNode | null = null;
  private whineGain: GainNode | null = null;

  constructor(private ctx: AudioContext, dest: AudioNode, private kind: "piston" | "stunt" | "turboprop" | "jet" | "ramjet" | "heli") {
    this.out = ctx.createGain();
    this.out.gain.value = 0;
    this.out.gain.linearRampToValueAtTime(0.5, ctx.currentTime + 1.5);
    this.out.connect(dest);

    // Tonal part: piston = low buzzy pulse, turboprop = the propeller's hum, jet = high whine.
    const buzz = kind === "piston" || kind === "stunt" || kind === "turboprop";
    this.toneOsc = ctx.createOscillator();
    this.toneOsc.type = buzz ? "sawtooth" : "triangle";
    this.toneGain = ctx.createGain();
    const toneFilter = ctx.createBiquadFilter();
    toneFilter.type = "lowpass";
    toneFilter.frequency.value = kind === "piston" ? 700 : kind === "stunt" ? 1100 : kind === "turboprop" ? 520 : 5000;
    this.toneOsc.connect(toneFilter).connect(this.toneGain).connect(this.out);
    this.toneOsc.start();
    this.nodes.push(this.toneOsc);

    if (kind === "turboprop") {
      // The turbine behind the propeller: a thin, quiet whine over the hum.
      this.whine = ctx.createOscillator();
      this.whine.type = "triangle";
      this.whineGain = ctx.createGain();
      this.whine.connect(this.whineGain).connect(this.out);
      this.whine.start();
      this.nodes.push(this.whine);
    }

    // Noise part: rumble / jet roar.
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      last = last * 0.97 + (Math.random() * 2 - 1) * 0.03;
      d[i] = last * 6;
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buf;
    noise.loop = true;
    this.noiseFilter = ctx.createBiquadFilter();
    this.noiseFilter.type = "lowpass";
    this.noiseGain = ctx.createGain();
    if (kind === "heli" || kind === "turboprop") {
      // Rotor "whop-whop": the rumble pulses with the blades going by. (A propeller's: so fast it's a drone.)
      this.thump = ctx.createGain();
      this.thump.gain.value = 0.55;
      this.thumpOsc = ctx.createOscillator();
      this.thumpOsc.type = "sine";
      this.thumpOsc.frequency.value = 5.5;
      const depth = ctx.createGain();
      depth.gain.value = 0.45;
      this.thumpOsc.connect(depth).connect(this.thump.gain);
      this.thumpOsc.start();
      this.nodes.push(this.thumpOsc);
      noise.connect(this.noiseFilter).connect(this.noiseGain).connect(this.thump).connect(this.out);
    } else noise.connect(this.noiseFilter).connect(this.noiseGain).connect(this.out);
    noise.start();
    this.nodes.push(noise);

    // Wind that grows with speed.
    const wind = ctx.createBufferSource();
    wind.buffer = buf;
    wind.loop = true;
    wind.playbackRate.value = 1.7;
    const wf = ctx.createBiquadFilter();
    wf.type = "bandpass";
    wf.frequency.value = 1200;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0;
    wind.connect(wf).connect(this.windGain).connect(this.out);
    wind.start();
    this.nodes.push(wind);
    this.update(0, 0);
  }

  private lastAt = -1;
  private lastThrottle = -1;
  private lastSpeed = -1;
  private lastUp = 1;

  update(throttle: number, speed: number, up?: number): void {
    const t = this.ctx.currentTime;
    // Ten times a second at most, and only when something changed: each change is a scheduled
    // glide, and Safari keeps every one it's given (the game slowed down more and more on iPad).
    if (this.lastAt >= 0 && Math.abs(throttle - this.lastThrottle) < 0.005 && Math.abs(speed - this.lastSpeed) < 1 && Math.abs((up ?? 1) - this.lastUp) < 0.02 && t - this.lastAt < 2) return;
    if (this.lastAt >= 0 && t - this.lastAt < 0.1) return;
    this.lastAt = t;
    this.lastThrottle = throttle;
    this.lastSpeed = speed;
    this.lastUp = up ?? 1;
    const k = 0.15;
    if (this.kind === "heli" && up !== undefined) {
      // The Osprey: three blades at 412 turns a minute pass 20 times a second, a hard fast chop with the rotors up.
      // Forward, they turn slower (333) and bite the air more smoothly: a deep hum under the turbines.
      const beat = 16.6 + up * 4;
      glide(this.toneOsc.frequency, 1500 + throttle * 700, t, k * 3);
      glide(this.toneGain.gain, 0.01 + throttle * 0.008, t, k);
      glide(this.noiseFilter.frequency, 190 + up * 160 + throttle * 220, t, k * 2);
      glide(this.noiseGain.gain, 0.2 + up * 0.18 + throttle * 0.16, t, k * 2);
      glide(this.thumpOsc?.frequency, beat, t, 0.6);
      glide(this.thump?.gain, 0.62 - up * 0.07, t, 0.6);
    } else if (this.kind === "heli") {
      // Turbine whine plus a deep rotor rumble that beats faster with more lift.
      glide(this.toneOsc.frequency, 1800 + throttle * 900, t, k * 3);
      glide(this.toneGain.gain, 0.01 + throttle * 0.01, t, k);
      glide(this.noiseFilter.frequency, 260 + throttle * 220, t, k * 2);
      glide(this.noiseGain.gain, 0.32 + throttle * 0.2, t, k * 2);
      glide(this.thumpOsc?.frequency, 4.8 + throttle * 1.6, t, 0.5);
    } else if (this.kind === "turboprop") {
      // Five blades at a steady 1,700 turns a minute pass 142 times a second; slower only at idle
      // on the ground. More power is a fuller, deeper drone, not a higher note (it sounded like a jet, 25 Dec).
      const blades = 96 + Math.min(1, throttle * 3.5) * 46;
      glide(this.toneOsc.frequency, blades, t, k * 4);
      glide(this.toneGain.gain, 0.07 + throttle * 0.08, t, k * 2);
      glide(this.thumpOsc?.frequency, blades / 5, t, k * 4);
      glide(this.noiseFilter.frequency, 240 + throttle * 460, t, k * 2);
      glide(this.noiseGain.gain, 0.16 + throttle * 0.2, t, k * 2);
      glide(this.whine?.frequency, 2600 + throttle * 900, t, k * 4);
      glide(this.whineGain?.gain, 0.006 + throttle * 0.003, t, k);
    } else if (this.kind === "piston") {
      glide(this.toneOsc.frequency, 55 + throttle * 55, t, k);
      glide(this.toneGain.gain, 0.05 + throttle * 0.07, t, k);
      glide(this.noiseFilter.frequency, 300 + throttle * 500, t, k);
      glide(this.noiseGain.gain, 0.12 + throttle * 0.15, t, k);
    } else if (this.kind === "stunt") {
      // Six big cylinders with hardly a muffler, at a steady 2,700 turns a minute with the power on: a hard, deep snarl (135 beats a second).
      const beat = 48 + Math.min(1, throttle * 2.2) * 87;
      glide(this.toneOsc.frequency, beat, t, k * 2);
      glide(this.toneGain.gain, 0.06 + throttle * 0.11, t, k);
      glide(this.noiseFilter.frequency, 380 + throttle * 900, t, k);
      glide(this.noiseGain.gain, 0.13 + throttle * 0.22, t, k);
    } else if (this.kind === "ramjet") {
      // The Blackbird: two huge engines, a low whistle and a deep roar; with the afterburners lit it rumbles.
      const lit = Math.max(0, Math.min(1, (throttle - 0.7) / 0.06));
      glide(this.toneOsc.frequency, 1300 + throttle * 1500, t, k * 3);
      glide(this.toneGain.gain, 0.012 + throttle * 0.012, t, k);
      glide(this.noiseFilter.frequency, 320 + throttle * 1100 + lit * 500, t, k * 2);
      glide(this.noiseGain.gain, 0.12 + throttle * 0.26 + lit * 0.2, t, k * 2);
    } else {
      glide(this.toneOsc.frequency, 2200 + throttle * 2600, t, k * 3);
      glide(this.toneGain.gain, 0.012 + throttle * 0.02, t, k);
      glide(this.noiseFilter.frequency, 500 + throttle * 2200, t, k * 2);
      glide(this.noiseGain.gain, 0.08 + throttle * 0.28, t, k * 2);
    }
    glide(this.windGain.gain, Math.min(0.25, speed / (this.kind === "stunt" ? 250 : 400)), t, 0.3);
  }

  stop(): void {
    const t = this.ctx.currentTime;
    this.out.gain.setTargetAtTime(0, t, 0.3);
    const nodes = this.nodes;
    setTimeout(() => nodes.forEach((n) => { try { n.stop(); } catch { /* stopped */ } }), 1500);
  }
}
