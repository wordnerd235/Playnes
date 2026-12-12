// Friends in the world: their playnes (with their own pilot in the seat and the moving parts),
// a name tag above each, and their pilot walking about when they've got out.

import { Cartesian2, Cartesian3, Color, LabelCollection, LabelStyle, NearFarScalar, VerticalOrigin, DistanceDisplayCondition, type Label } from "cesium";
import type { World } from "../world/world.ts";
import { AIRCRAFT } from "../data/aircraft.ts";
import { PlaneView, frameMatrix } from "../game/planeView.ts";
import { AvatarActor } from "../avatar/actor.ts";
import { standPose } from "../avatar/pose.ts";
import { createState } from "../sim/physics.ts";
import type { NetSession, Friend, NetState } from "./session.ts";

interface Shown {
  ac: string;
  view: PlaneView | null;
  loading: boolean;
  label: Label;
  walker: AvatarActor | null;
  walkerLoading: boolean;
  phase: number;
  lookKey: string;
}

export class FriendsView {
  private shown = new Map<string, Shown>();
  private labels: LabelCollection;
  private destroyed = false;

  constructor(private world: World, private net: NetSession) {
    this.labels = new LabelCollection({ scene: world.widget.scene });
    world.widget.scene.primitives.add(this.labels);
  }

  /** Where each friend is now (for the maps). */
  positions(): { name: string; lat: number; lon: number; heading: number; ac: string }[] {
    const out = [];
    for (const f of this.net.friends.values()) {
      const s = this.net.stateOf(f);
      if (s) out.push({ name: f.name, lat: s.lat, lon: s.lon, heading: s.hd, ac: s.ac });
    }
    return out;
  }

  update(dt: number): void {
    if (this.destroyed) return;
    // Friends who left: gone from the world.
    for (const [id, sh] of this.shown) if (!this.net.friends.has(id)) this.remove(id, sh);
    for (const f of this.net.friends.values()) {
      const s = this.net.stateOf(f);
      if (!s || !AIRCRAFT.some((a) => a.id === s.ac)) continue;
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
          label: this.labels.add({
            position: Cartesian3.fromDegrees(s.lon, s.lat, s.alt + 4),
            text: f.name,
            font: "800 22px system-ui, sans-serif",
            fillColor: Color.WHITE,
            outlineColor: Color.fromCssColorString("#10233a"),
            outlineWidth: 5,
            style: LabelStyle.FILL_AND_OUTLINE,
            verticalOrigin: VerticalOrigin.BOTTOM,
            pixelOffset: new Cartesian2(0, -28),
            scaleByDistance: new NearFarScalar(200, 1.1, 40000, 0.6),
            distanceDisplayCondition: new DistanceDisplayCondition(0, 60000),
            disableDepthTestDistance: Number.POSITIVE_INFINITY,
          }),
        };
        this.shown.set(f.id, sh);
      }
      sh.label.text = f.name;
      // A different playne (or the first one): load its model.
      if (sh.ac !== s.ac && !sh.loading) void this.load(f, sh, s.ac);
      const v = sh.view;
      if (v?.model) {
        const st = createState({ lat: s.lat, lon: s.lon, alt: s.alt, heading: s.hd, flaps: s.fl, gearDown: s.gr, onGround: s.og });
        st.pitch = s.p;
        st.bank = s.b;
        st.speed = s.spd;
        st.throttle = s.thr;
        v.setDoor(s.dr > 0.5);
        v.setPilotAway(s.away);
        v.update(st, dt, { roll: s.in[0], pitch: s.in[1], yaw: s.in[2], brake: s.in[3] }, s.og ? s.alt : null);
        // Their pilot: their own look, once we know it.
        const key = f.look ? JSON.stringify(f.look) : "";
        if (key && key !== sh.lookKey) {
          sh.lookKey = key;
          void v.loadPilot(f.look!);
        }
      }
      // The name tag: above the pilot walking about, or above the playne.
      const tag = s.w ?? { lat: s.lat, lon: s.lon, h: s.alt };
      sh.label.position = Cartesian3.fromDegrees(tag.lon, tag.lat, tag.h + (s.w ? 2.2 : 4));
      this.updateWalker(f, sh, s, dt);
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

  private updateWalker(f: Friend, sh: Shown, s: NetState, dt: number): void {
    if (!s.w || !f.look) {
      if (sh.walker) sh.walker.show = false;
      return;
    }
    if (!sh.walker && !sh.walkerLoading) {
      sh.walkerLoading = true;
      const a = new AvatarActor(this.world, f.look);
      void a.load().then(() => {
        sh.walkerLoading = false;
        if (this.destroyed || this.shown.get(f.id) !== sh) a.destroy();
        else sh.walker = a;
      }, () => (sh.walkerLoading = false));
      return;
    }
    const a = sh.walker;
    if (!a) return;
    a.show = true;
    sh.phase += (s.w.sp * dt) / 0.62 * Math.PI;
    a.setPose(standPose({ speed: s.w.sp, phase: sh.phase, airborne: false }));
    a.setMatrix(frameMatrix({ lat: s.w.lat, lon: s.w.lon }, s.w.h, s.w.hd, 0, 0, 1));
  }

  private remove(id: string, sh: Shown): void {
    sh.view?.destroy(false);
    sh.walker?.destroy();
    this.labels.remove(sh.label);
    this.shown.delete(id);
  }

  destroy(): void {
    this.destroyed = true;
    for (const [id, sh] of this.shown) this.remove(id, sh);
    this.world.widget.scene.primitives.remove(this.labels);
  }
}
