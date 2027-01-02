// Friends in the world: their playnes (with their own pilot in the seat and the moving parts),
// a name tag above each, their pilot walking about when they've got out, friends riding along
// inside a playne (yours or another friend's), the sound of their engines, and what they say.

import { Cartesian3, Color, Matrix4 } from "cesium";
import type { EngineLabel, LabelSet } from "../engine/types.ts";
import type { World } from "../world/world.ts";
import { AIRCRAFT } from "../data/aircraft.ts";
import { RIGS } from "../data/rigs.ts";
import { PlaneView, frameMatrix } from "../game/planeView.ts";
import { AvatarActor } from "../avatar/actor.ts";
import { standPose, type Pose } from "../avatar/pose.ts";
import { MOVES } from "../avatar/moves.ts";
import { unpackBody } from "./body.ts";
import { bodySize } from "../avatar/look.ts";
import { localMatrix, seatMatrix, seatPose } from "../avatar/cabin.ts";
import { SmokeMaker } from "../game/smoke.ts";
import { createState } from "../sim/physics.ts";
import type { Audio, RemoteEngine } from "../audio/audio.ts";
import type { NetSession, Friend, NetState } from "./session.ts";

interface Shown {
  ac: string;
  view: PlaneView | null;
  loading: boolean;
  label: EngineLabel;
  walker: AvatarActor | null;
  walkerLoading: boolean;
  phase: number;
  lookKey: string;
  engine: RemoteEngine | null;
  engineKind: string;
  /** A stunt biplane's smoke. */
  smoke: SmokeMaker | null;
  /** A quick message showing under the name until then (performance.now ms). */
  said: string;
  saidUntil: number;
}

/** Your own playne, for friends riding in it. */
export interface OwnPlayne {
  ac: string;
  frame: Matrix4 | null;
}

export class FriendsView {
  private shown = new Map<string, Shown>();
  private labels: LabelSet;
  private destroyed = false;

  constructor(private world: World, private net: NetSession, private audio: Audio | null, private own: () => OwnPlayne) {
    this.labels = world.engine.labels();
  }

  /** Where each friend is now (for the maps). Riding along: where that playne is. */
  positions(): { name: string; lat: number; lon: number; heading: number; alt: number; ac: string }[] {
    const out = [];
    for (const f of this.net.friends.values()) {
      const s = this.net.stateOf(f);
      if (!s) continue;
      const host = s.rd ? this.hostState(s.rd.id) : null;
      if (s.rd && host) out.push({ name: f.name, lat: host.lat, lon: host.lon, heading: host.hd, alt: host.alt, ac: host.ac });
      else if (!s.rd) out.push({ name: f.name, lat: s.lat, lon: s.lon, heading: s.hd, alt: s.alt, ac: s.ac });
    }
    return out;
  }

  /** A friend's playne as drawn now: its model matrix (for riding in it or watching it). */
  frameOf(id: string): Matrix4 | null {
    return this.shown.get(id)?.view?.frame ?? null;
  }

  /** A friend's playne as drawn now (door, model), or null. */
  viewOf(id: string): PlaneView | null {
    return this.shown.get(id)?.view ?? null;
  }

  /** Show a quick message from a friend under their name for a few seconds. */
  said(id: string, text: string): void {
    const sh = this.shown.get(id);
    if (!sh) return;
    sh.said = text;
    sh.saidUntil = performance.now() + 5000;
  }

  private hostState(id: string): NetState | null {
    if (id === this.net.me) return null;
    const f = this.net.friends.get(id);
    return f ? this.net.stateOf(f) : null;
  }

  update(dt: number): void {
    if (this.destroyed) return;
    // Friends who left: gone from the world.
    for (const [id, sh] of this.shown) if (!this.net.friends.has(id)) this.remove(id, sh);
    const cam = this.world.engine.camera.position;
    const now = performance.now();
    for (const f of this.net.friends.values()) {
      const s = this.net.stateOf(f);
      if (!s || !AIRCRAFT.some((a) => a.id === s.ac)) {
        // Left the flight (or gone quiet): their playne goes until they're back.
        const gone = this.shown.get(f.id);
        if (gone && !s) this.remove(f.id, gone);
        continue;
      }
      let sh = this.shown.get(f.id);
      if (!sh) {
        sh = {
          ac: "",
          view: null,
          loading: false,
          walker: null,
          walkerLoading: false,
          phase: 0,
          lookKey: "",
          engine: null,
          engineKind: "",
          smoke: null,
          said: "",
          saidUntil: 0,
          label: this.labels.add({
            position: Cartesian3.fromDegrees(s.lon, s.lat, s.alt + 4),
            text: f.name,
            font: "800 22px system-ui, sans-serif",
            fill: Color.WHITE,
            outline: Color.fromCssColorString("#10233a"),
            outlineWidth: 5,
            liftPx: 28,
            scaleNear: 1.1,
            scaleFar: 0.6,
            maxDistance: 60000,
          }),
        };
        this.shown.set(f.id, sh);
      }
      const text = sh.saidUntil > now ? `${f.name}\n${sh.said}` : f.name;
      if (sh.label.text !== text) sh.label.text = text;
      // A different playne (or the first one): load its model.
      if (sh.ac !== s.ac && !sh.loading) void this.load(f, sh, s.ac);
      const v = sh.view;
      const pos = Cartesian3.fromDegrees(s.lon, s.lat, s.alt);
      if (v?.model) {
        const st = createState({ lat: s.lat, lon: s.lon, alt: s.alt, heading: s.hd, flaps: s.fl, gearDown: s.gr, onGround: s.og });
        st.pitch = s.p;
        st.bank = s.b;
        st.speed = s.spd;
        st.throttle = s.thr;
        v.setDoor(s.dr > 0.5);
        v.setGuestDoor((s.dg ?? 0) > 0.5);
        v.setPilotAway(s.away);
        v.update(st, dt, { roll: s.in[0], pitch: s.in[1], yaw: s.in[2], brake: s.in[3] }, s.og ? s.alt : null);
        if (s.sm && !sh.smoke) sh.smoke = new SmokeMaker(this.world.engine, RIGS[s.ac]?.smoke ?? [[0, 1, 0]]);
        sh.smoke?.update(v.frame, s.sm ? s.sm - 1 : -1, null, dt);
        // Their pilot: their own look, once we know it.
        const key = f.look ? JSON.stringify(f.look) : "";
        if (key && key !== sh.lookKey) {
          sh.lookKey = key;
          void v.loadPilot(f.look!);
        }
      }
      this.updateEngine(sh, s, Cartesian3.distance(cam, pos));
      // The name tag: above the pilot walking about, riding along, or above the playne.
      const rideAt = s.rd ? this.updateRider(f, sh, s, dt) : null;
      if (rideAt) sh.label.position = rideAt;
      else {
        const tag = s.w ?? { lat: s.lat, lon: s.lon, h: s.alt };
        sh.label.position = Cartesian3.fromDegrees(tag.lon, tag.lat, tag.h + (s.w ? 2.2 : 4));
      }
      if (!s.rd) this.updateWalker(f, sh, s, dt);
    }
  }

  private async load(f: Friend, sh: Shown, ac: string): Promise<void> {
    sh.loading = true;
    try {
      const view = new PlaneView(this.world, AIRCRAFT.find((a) => a.id === ac)!);
      await view.load();
      if (this.destroyed || this.shown.get(f.id) !== sh) {
        view.destroy(false);
        return;
      }
      sh.view?.destroy(false);
      sh.view = view;
      sh.ac = ac;
      sh.lookKey = ""; // seat their pilot in the new playne
    } catch {
      sh.ac = ac; // couldn't load: don't keep trying every frame
    } finally {
      sh.loading = false;
    }
  }

  /** Their engine, heard from where you are: louder close by, gone a few kilometres away. */
  private updateEngine(sh: Shown, s: NetState, dist: number): void {
    const ac = AIRCRAFT.find((a) => a.id === s.ac), kind = ac?.blackbird ? "blackbird" : ac?.biplane ? "stunt" : ac?.kind ?? "";
    const on = !s.away && dist < 4000 && !!this.audio;
    if (sh.engine && (!on || sh.engineKind !== kind)) {
      sh.engine.stop();
      sh.engine = null;
    }
    if (!on) return;
    if (!sh.engine) {
      sh.engine = this.audio!.remoteEngine(kind as Parameters<Audio["remoteEngine"]>[0]);
      sh.engineKind = kind;
    }
    const level = 0.9 / (1 + (dist / 70) ** 2);
    sh.engine?.update(s.thr, level);
  }

  /** A friend riding in a playne (yours or another friend's): drawn in its seat or cabin. */
  private updateRider(f: Friend, sh: Shown, s: NetState, dt: number): Cartesian3 | null {
    const rd = s.rd!;
    if (sh.walker) sh.walker.show = false;
    let frame: Matrix4 | null, ac: string;
    if (rd.id === this.net.me) {
      const o = this.own();
      frame = o.frame;
      ac = o.ac;
    } else {
      frame = this.frameOf(rd.id);
      ac = this.shown.get(rd.id)?.ac ?? "";
    }
    const cabin = RIGS[ac]?.cabin;
    if (!frame || !cabin || !f.look) return null;
    if (!sh.walker) {
      this.loadWalker(f, sh);
      return null;
    }
    const a = sh.walker;
    a.show = true;
    const scale = bodySize(f.look.build).scale;
    const seat = rd.s >= 0 ? cabin.seats[rd.s] : undefined;
    let local: Matrix4;
    if (!seat && MOVES && s.fg && s.fg[0] === 1) return this.drawBody(a, frame, s.fg, scale);
    if (seat) {
      a.setPose(seatPose(seat, scale, undefined, 0, f.look.hat));
      local = seatMatrix(seat, scale, f.look.hat);
    } else {
      a.setPose(this.strideOf(sh, rd.sp, dt));
      local = localMatrix([rd.x, rd.y, rd.z], rd.hd);
    }
    const m = Matrix4.multiply(frame, local, new Matrix4());
    a.setMatrix(m);
    return Matrix4.multiplyByPoint(frame, new Cartesian3(rd.z, rd.x, rd.y + 2.3), new Cartesian3());
  }

  /** Walking along, when only the speed is known. */
  private strideOf(sh: Shown, speed: number, dt: number): Pose {
    sh.phase += ((speed * dt) / (MOVES?.step(speed) ?? 0.62)) * Math.PI;
    return MOVES?.gait({ speed, phase: sh.phase }) ?? standPose({ speed, phase: sh.phase, airborne: false });
  }

  private loadWalker(f: Friend, sh: Shown): void {
    if (sh.walkerLoading || !f.look) return;
    sh.walkerLoading = true;
    const a = new AvatarActor(this.world, f.look);
    void a.load().then(() => {
      sh.walkerLoading = false;
      if (this.destroyed || this.shown.get(f.id) !== sh) a.destroy();
      else {
        a.show = false;
        sh.walker = a;
      }
    }, () => (sh.walkerLoading = false));
  }

  /** A friend up and about inside a playne, just as their own game draws them. Returns where the name goes. */
  private drawBody(a: AvatarActor, frame: Matrix4, fg: number[], size: number): Cartesian3 {
    const b = unpackBody(fg), m = localMatrix(b.root, b.yaw), k = b.scale / size;
    if (Math.abs(k - 1) > 1e-3) Matrix4.multiplyByUniformScale(m, k, m);
    a.setPose(b.pose);
    a.setMatrix(Matrix4.multiply(frame, m, new Matrix4()));
    return Matrix4.multiplyByPoint(frame, new Cartesian3(b.root[2], b.root[0], b.root[1] + 2.2), new Cartesian3());
  }

  private updateWalker(f: Friend, sh: Shown, s: NetState, dt: number): void {
    // Up and about in (or climbing in and out of) their own playne.
    const own = MOVES && !s.w && s.fg && s.fg[0] === 1 && f.look ? sh.view?.frame : null;
    if (own) {
      if (!sh.walker) return this.loadWalker(f, sh);
      sh.walker.show = true;
      sh.label.position = this.drawBody(sh.walker, own, s.fg!, bodySize(f.look!.build).scale);
      return;
    }
    if (!s.w || !f.look) {
      if (sh.walker) sh.walker.show = false;
      // Stopped on the ground, they may get up any moment: have their body ready, so the first
      // part of the climb out isn't missed.
      else if (MOVES && f.look && !s.w && s.og && s.spd < 1) this.loadWalker(f, sh);
      return;
    }
    if (!sh.walker) {
      this.loadWalker(f, sh);
      return;
    }
    const a = sh.walker;
    a.show = true;
    if (MOVES && s.fg && s.fg[0] === 0) {
      const b = unpackBody(s.fg);
      a.setPose(b.pose);
      a.setMatrix(frameMatrix({ lat: s.w.lat, lon: s.w.lon }, s.w.h + b.root[1], s.w.hd, 0, 0, 1));
      return;
    }
    a.setPose(this.strideOf(sh, s.w.sp, dt));
    a.setMatrix(frameMatrix({ lat: s.w.lat, lon: s.w.lon }, s.w.h, s.w.hd, 0, 0, 1));
  }

  private remove(id: string, sh: Shown): void {
    sh.view?.destroy(false);
    sh.walker?.destroy();
    sh.engine?.stop();
    sh.smoke?.destroy();
    this.labels.remove(sh.label);
    this.shown.delete(id);
  }

  destroy(): void {
    this.destroyed = true;
    for (const [id, sh] of this.shown) this.remove(id, sh);
    this.labels.destroy();
  }
}
