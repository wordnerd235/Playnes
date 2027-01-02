// The player's plane on screen: model, moving control surfaces, blinking lights, ground
// shadow, and the camera (chase / cockpit, with drag-to-look offsets).

import { noseOf, trackOf } from "../sim/biplane.ts";
import { BLACKBIRD_BURNER, spikeSlide } from "../sim/blackbird.ts";
import { nacelleOf } from "../sim/tiltrotor.ts";
import { asset } from "../assets.ts";
import { Cartesian3, Cartesian4, Cartographic, Color, Matrix3, Matrix4, Transforms } from "cesium";
import type { EngineModel, EngineNode } from "../engine/types.ts";
import type { DoorPart } from "../data/rigTypes.ts";
import { RIGS } from "../data/rigs.ts";
import type { AircraftDef } from "../data/aircraft.ts";
import { angleDiff, clamp, DEG, destination, type LatLon } from "../sim/geo.ts";
import { BURNER_LEVER, indicated, speedOfSound, type FlightState } from "../sim/physics.ts";
import type { World } from "../world/world.ts";
import { MOVES } from "../avatar/moves.ts";
import { AvatarActor } from "../avatar/actor.ts";
import type { AvatarLook } from "../avatar/look.ts";
import { seatMatrix, seatPose, seatedEye, toModel } from "../avatar/cabin.ts";

export type CameraMode = "chase" | "cockpit" | "window";

export interface SurfaceInputs {
  /** -1..1: roll command (positive = rolling right). */
  roll: number;
  /** -1..1: pitch command (positive = nose up). */
  pitch: number;
  /** -1..1: rudder (positive = yaw right). */
  yaw: number;
  /** 0..1: speedbrakes out (models that have them). */
  brake?: number;
}

const FLAP_DEG = [0, 10, 20, 35];
/** How far round you see over your shoulder in the cockpit (degrees). */
const NECK = 120;

/** The stunt biplane's middle, as a place: where it is upright, whichever way up it flies. */
function bodyMiddle(s: FlightState): { lat: number; lon: number; alt: number } {
  const UP = 1.25, p = s.pitch * DEG, b = s.bank * DEG, h = s.heading * DEG, side = UP * Math.sin(b), lean = -UP * Math.sin(p) * Math.cos(b);
  return {
    lat: s.lat + (lean * Math.cos(h) - side * Math.sin(h)) / 111320,
    lon: s.lon + (lean * Math.sin(h) + side * Math.cos(h)) / (111320 * Math.cos(s.lat * DEG)),
    alt: s.alt + UP * (Math.cos(p) * Math.cos(b) - 1),
  };
}

export class PlaneView {
  model: EngineModel | null = null;
  private shadow: EngineModel | null = null;
  private vapor: EngineModel | null = null;
  private nodes: Record<string, EngineNode | null> = {};
  private originals: Record<string, Matrix4> = {};
  private propT = new Cartesian3();
  private propAngle = 0;
  private rotorT: Partial<Record<"rotorF" | "rotorR", Cartesian3>> = {};
  private rotorAngle = 0;
  private flapDeg = 0;
  /** Detailed models: gear position (1 = down, 0 = folded away), wheel spin, speedbrakes. */
  private gearT = 1;
  /** Shock absorbers: how far the body sits above (+) or below (-) its rest height on the gear, and how fast it is moving. */
  private susY = 0;
  private susV = 0;
  private lastAlt: number | null = null;
  private wasOnGround = true;
  private wheelSpeed = 0;
  private wheelAngle = 0;
  private brakeT = 0;
  private ail = 0;
  private elev = 0;
  private rud = 0;
  private time = 0;
  private camHeading = 0;
  private camPitchSmooth = 0;
  lookYaw = 0;
  lookPitch = 0;
  mode: CameraMode = "chase";
  /** The pilot has got out (walking around): no figure in the seat. */
  pilotAway = false;
  /** The cockpit's screens are drawn live (Test3): their horizons are painted moving, so the pieces behind the windows hold still. */
  liveScreens = false;
  /** What the panel altimeter reads (feet above the sea), set by the flight each frame. */
  altimeterFt: number | null = null;
  /** Camera shake amount (meters), decays (crash effect). */
  shake = 0;

  constructor(private world: World, private ac: AircraftDef) {}

  async load(): Promise<void> {
    const engine = this.world.engine;
    this.model = await engine.loadModel(asset(`models/${this.ac.id}.glb`), { minimumPixelSize: 48, maximumScale: 20000, ignoreForGround: true });
    this.model.onReady(() => {
      for (const n of ["braceL", "braceR", "braceN", "braceRodL", "braceRodR", "braceRodN", "gear", "prop", "flapL", "flapR", "ailL", "ailR", "elevL", "elevR", "rudder", "ailLU", "ailRU", "slaveL", "slaveR", "pedalL", "pedalR", "stick", "throttle", "beacon", "strobe", "rotorF", "rotorR", "nacelleL", "nacelleR", "proprotorL", "proprotorR", "bladeL0", "bladeL1", "bladeL2", "bladeR0", "bladeR1", "bladeR2", "rudderL", "rudderR", "gearL", "gearR", "gearN", "wheelL", "wheelR", "wheelN", "gearDoors", "brakeLU", "brakeLD", "brakeRU", "brakeRD", "spoilerL", "spoilerR", "slatL", "slatR", "burner", "burnerL", "burnerR", "spikeL", "spikeR", "chute", "pilot", "canopy", "needleIas", "needleAlt", "attBall", "attBall2", "attBall3", "attBall4", "propDisc", "door", "doorGlass", ...(RIGS[this.ac.id]?.cabin?.door.parts.map((p) => p.node) ?? []), ...(RIGS[this.ac.id]?.guestDoor?.parts.map((p) => p.node) ?? [])]) {
        const node = this.model!.getNode(n) ?? null;
        this.nodes[n] = node;
        if (node) this.originals[n] = Matrix4.clone(node.originalMatrix);
      }
      if (this.originals.prop) Matrix4.getTranslation(this.originals.prop, this.propT);
      for (const r of ["rotorF", "rotorR"] as const) if (this.originals[r]) this.rotorT[r] = Matrix4.getTranslation(this.originals[r], new Cartesian3());
    });
    this.shadow = await engine.loadModel(asset("models/shadow.glb"), { color: Color.WHITE.withAlpha(0.8), ignoreForGround: true });
    // Only playnes that can get close to the speed of sound need the vapor cone.
    if (this.ac.mmo >= 0.95) {
      this.vapor = await engine.loadModel(asset("models/vaporcone.glb"), { color: Color.WHITE.withAlpha(0), ignoreForGround: true });
      this.vapor.show = false;
    }
  }

  /**
   * Vapor cone: near Mach 1 the air around the playne squeezes so hard that water vapor
   * condenses into a white cone (like the famous photos of fighters at the sound barrier).
   */
  private updateVapor(s: FlightState): void {
    const v = this.vapor;
    if (!v || !this.model) return;
    const mach = s.speed / speedOfSound(s.alt);
    const strength = clamp(1 - Math.abs(mach - 0.995) / 0.06, 0, 1);
    v.show = strength > 0.02 && this.model.show && !s.onGround;
    if (!v.show) return;
    const flicker = 0.8 + 0.2 * Math.random();
    v.color = Color.WHITE.withAlpha(Math.min(1, strength * 1.3) * flicker);
    const D = this.ac.shape.fuselageDiameter;
    const L = this.ac.shape.length;
    const f = frameVectors(s, s.alt, s.heading, s.pitch, s.bank);
    const left = Cartesian3.negate(f.right, new Cartesian3());
    const centre = Cartesian3.add(
      f.pos,
      Cartesian3.add(Cartesian3.multiplyByScalar(f.fwd, L * 0.04, new Cartesian3()), Cartesian3.multiplyByScalar(f.up, Math.max(0.6, D * 0.42) + D / 2, new Cartesian3()), new Cartesian3()),
      new Cartesian3(),
    );
    const k = Math.max(this.ac.shape.span * 0.42, D * 2.2) * (0.97 + 0.06 * Math.random());
    // prettier-ignore
    v.modelMatrix = new Matrix4(
      f.fwd.x * k, left.x * k, f.up.x * k, centre.x,
      f.fwd.y * k, left.y * k, f.up.y * k, centre.y,
      f.fwd.z * k, left.z * k, f.up.z * k, centre.z,
      0, 0, 0, 1,
    );
  }

  /** Show or hide the pilot figure right away (getting out and back in). */
  setPilotAway(away: boolean): void {
    this.pilotAway = away;
    if (this.nodes.pilot) this.nodes.pilot.show = !away && this.mode !== "cockpit" && !this.seatActor?.loaded;
    if (this.seatActor) this.seatActor.show = !away && this.actorSeen() && !!this.model?.show;
  }

  // ---- your avatar in the pilot's seat (instead of the built-in pilot figure)
  private seatActor: AvatarActor | null = null;
  private seatLocal: Matrix4 | null = null;
  private bodyBelowEye: [number, number, number] = [0, 0, 0];

  /** Put your own avatar in the pilot's seat (playnes whose models say where the seat is). */
  async loadPilot(look: AvatarLook): Promise<void> {
    const seat = RIGS[this.ac.id]?.seat;
    if (!seat || this.seatActor) return;
    const actor = new AvatarActor(this.world, look);
    this.seatActor = actor;
    try {
      await actor.load();
    } catch {
      this.seatActor = null;
      actor.destroy();
      return;
    }
    if (this.seatActor !== actor) return;
    this.seatLocal = seatMatrix(seat, actor.scale, look.hat);
    // The cockpit camera has one height for everyone: a tall pilot's body goes down by what it is
    // taller, or its collar is round the camera.
    const usual = seatedEye(seat, 1), own = seatedEye(seat, actor.scale, look.hat);
    this.bodyBelowEye = [0, Math.min(0, usual[1] - own[1]), Math.min(0, usual[2] - own[2])];
    actor.setPose(seatPose(seat, actor.scale, seat, 0, look.hat));
    actor.show = false; // placed (and shown) with the next frame
  }

  // ---- doors (playnes with a cabin you can get into)
  private doorT = 0;
  private doorWant = 0;
  private doorPlaced = -1;

  /** Open or close the door (it swings over a second or two). */
  setDoor(open: boolean): void {
    this.doorWant = open ? 1 : 0;
  }

  /** How far open the door is (0 shut .. 1 open). */
  get door(): number {
    return this.doorT;
  }

  get doorTarget(): number {
    return this.doorWant;
  }

  /** The passengers' own door (playnes that have one: the Cessna's right one, in Test3). */
  private guest = { t: 0, want: 0, placed: -1 };
  setGuestDoor(open: boolean): void {
    this.guest.want = open && RIGS[this.ac.id]?.guestDoor ? 1 : 0;
  }
  get guestDoor(): number {
    return this.guest.t;
  }
  get guestDoorTarget(): number {
    return this.guest.want;
  }
  private updateGuestDoor(dt: number): void {
    const door = RIGS[this.ac.id]?.guestDoor, g = this.guest;
    if (!door) return;
    const step = dt > 0 ? dt / 0.9 : 1;
    g.t = g.want > g.t ? Math.min(g.want, g.t + step) : Math.max(g.want, g.t - step);
    if (g.t === g.placed) return;
    g.placed = g.t;
    this.placeDoor(door.parts, g.t);
  }

  private updateDoor(dt: number): void {
    this.updateGuestDoor(dt);
    const door = RIGS[this.ac.id]?.cabin?.door;
    if (!door) return;
    // (Test3's stairs unfold as the door comes down: real ones take their time, this is a brisk one.)
    const dur = door.kind === "airstair" ? (door.stowed === undefined ? 2.4 : 4.5) : door.kind === "ramp" ? 3.2 : 0.9;
    const step = dt > 0 ? dt / dur : 1;
    this.doorT = this.doorWant > this.doorT ? Math.min(this.doorWant, this.doorT + step) : Math.max(this.doorWant, this.doorT - step);
    if (door.stowed !== undefined) {
      // Folded away inside the shut door, the stairs only need drawing for someone in there (you, or a friend's guest).
      const show = this.doorT > 0 || Cartesian3.distance(this.world.engine.camera.position, Matrix4.getTranslation(this.model!.modelMatrix, new Cartesian3())) < this.ac.shape.length * 0.6;
      for (const p of door.parts) if (p.stow && this.nodes[p.node]) this.nodes[p.node]!.show = show;
    }
    if (this.doorT === this.doorPlaced) return;
    this.doorPlaced = this.doorT;
    this.placeDoor(door.parts, this.doorT);
  }

  private placeDoor(parts: DoorPart[], t: number): void {
    const e = t * t * (3 - 2 * t);
    for (const p of parts) {
      const node = this.nodes[p.node], orig = this.originals[p.node];
      if (!node || !orig) continue;
      if (p.grow) {
        // Grows out of its origin as the door opens (hidden while shut).
        node.show = e > 0.02;
        node.matrix = Matrix4.multiplyByUniformScale(orig, Math.max(0.02, e), new Matrix4());
        continue;
      }
      const [from, to] = p.when ?? [0, 1], k = p.when ? clamp((t - from) / (to - from), 0, 1) : 0;
      const own = p.when ? k * k * (3 - 2 * k) : e, a = p.deg * own * DEG;
      const r = p.axis === "x" ? Matrix3.fromRotationX(a) : p.axis === "y" ? Matrix3.fromRotationY(a) : Matrix3.fromRotationZ(a);
      node.matrix = Matrix4.multiply(orig, Matrix4.fromRotationTranslation(r, new Cartesian3((p.slide ?? 0) * own, 0, 0), new Matrix4()), new Matrix4());
    }
  }

  /** Your avatar is drawn from outside, and in Test3 from the cockpit too: look down and there is your
   *  own body (its head hidden, as the camera is in it). */
  private actorSeen(): boolean {
    return this.mode !== "cockpit" || !!MOVES;
  }

  private placeSeatActor(): void {
    const a = this.seatActor;
    if (!a?.model || !this.seatLocal || !this.model) return;
    const show = this.model.show && !this.pilotAway && this.actorSeen();
    a.show = show;
    a.headShown = this.mode !== "cockpit";
    if (!show) return;
    const m = Matrix4.multiply(this.model.modelMatrix, this.seatLocal, new Matrix4());
    a.setMatrix(this.mode === "cockpit" ? Matrix4.multiply(Matrix4.multiply(this.model.modelMatrix, Matrix4.fromTranslation(toModel(this.bodyBelowEye)), new Matrix4()), this.seatLocal, m) : m);
  }

  resetCameraHeading(h: number): void {
    this.camHeading = h;
  }

  /**
   * Point the view ahead again. `smooth` swings it back over about half a second instead of
   * jumping: a jump makes the world load a whole new view of tiles in one frame (a visible
   * stutter), a swing spreads that over many frames and reads as a camera pan.
   */
  resetLook(smooth = false): void {
    const a = Math.max(Math.abs(this.lookYaw), Math.abs(this.lookPitch));
    if (smooth && a > 2) {
      this.lookEase = { yaw: this.lookYaw, pitch: this.lookPitch, t: 0, dur: 0.3 + 0.35 * Math.min(1, a / 180) };
      return;
    }
    this.lookEase = null;
    this.lookYaw = 0;
    this.lookPitch = 0;
  }
  private lookEase: { yaw: number; pitch: number; t: number; dur: number } | null = null;

  /** In your seat you look round as far as a person turns, not at your own face (Test3; owner, 25 Dec 2026). */
  private neck(way = 0): void {
    if (!MOVES || this.mode !== "cockpit" || Math.abs(this.lookYaw) <= NECK) return;
    // (Past the back it comes round with the other sign: stay on the side you were turning to.)
    this.lookYaw = (Math.abs(this.lookYaw) - NECK < Math.abs(way) + 5 || !way ? Math.sign(this.lookYaw) : Math.sign(way)) * NECK;
  }

  addLook(dYaw: number, dPitch: number): void {
    this.lookEase = null;
    this.lookYaw = ((this.lookYaw + dYaw + 540) % 360) - 180;
    this.neck(dYaw);
    this.lookPitch = clamp(this.lookPitch + dPitch, this.mode === "cockpit" ? -60 : -25, this.mode === "cockpit" ? 45 : 70);
  }

  /** Update the model pose, control surfaces, lights and shadow. groundHeight null = hide shadow. */
  update(s: FlightState, dt: number, input: SurfaceInputs, groundHeight: number | null): void {
    if (!this.model) return;
    this.time += dt;
    // Shock absorbers: on the ground a sudden step under the wheels is taken up by the legs (the
    // body keeps its height for a moment and settles on a damped spring), up to the legs' stroke.
    if (dt > 0) {
      if (s.onGround && this.lastAlt !== null) {
        const step = s.alt - this.lastAlt;
        if (Math.abs(step) >= 2) this.susY = this.susV = 0; // a jump (respawn, line-up), not a bump
        else if (!this.wasOnGround) this.susV = Math.min(0, step / dt); // touchdown: the legs take the sink rate
        else this.susY -= step;
      }
      this.wasOnGround = s.onGround;
      // Damped spring, stepped implicitly so it settles at any frame rate (a slow frame on an
      // iPad, or a headless test at one frame a second, must not make it ring forever).
      const w = 13, zeta = 0.6;
      this.susV = (this.susV - w * w * this.susY * dt) / (1 + 2 * zeta * w * dt + w * w * dt * dt);
      this.susY = clamp(this.susY + this.susV * dt, -0.08, 0.08);
      if (Math.abs(this.susY) < 1e-4 && Math.abs(this.susV) < 1e-3) this.susY = this.susV = 0;
    }
    this.lastAlt = s.alt;
    this.model.modelMatrix = frameMatrix(s, s.alt + this.susY, s.heading, s.pitch, s.bank, 1);
    this.updateVapor(s);
    this.updateDoor(dt);
    this.placeSeatActor();
    const k = 1 - Math.exp(-dt * 8);
    const tilt = this.ac.tiltrotor ? this.updateNacelles(s, dt) : 0;
    this.flapDeg += ((this.ac.tiltrotor ? 0 : FLAP_DEG[s.flaps]) - this.flapDeg) * (1 - Math.exp(-dt * 1.5));
    this.ail += (clamp(input.roll, -1, 1) * 18 - this.ail) * k;
    this.elev += (clamp(input.pitch, -1, 1) * 16 - this.elev) * k;
    this.rud += (clamp(input.yaw, -1, 1) * 20 - this.rud) * k;
    const n = this.nodes;
    this.hinge("flapL", -this.flapDeg);
    // Leading-edge slats (Falcon 8X, Global 8000) droop with the flaps.
    this.hinge("slatL", this.flapDeg * 0.6);
    this.hinge("slatR", this.flapDeg * 0.6);
    this.hinge("flapR", -this.flapDeg);
    // Flaperons (no separate flaps, e.g. the F-16): the ailerons droop together as flaps.
    // (The Osprey's hang right down while its rotors point up, out of their wash.)
    const droop = this.ac.tiltrotor ? tilt : n.flapL ? 0 : this.flapDeg * 0.55;
    if (this.ac.tiltrotor) {
      this.hinge("flapL", -droop);
      this.hinge("flapR", -droop);
    }
    this.hinge("ailL", -this.ail - droop);
    this.hinge("ailR", this.ail - droop);
    // A fighter's tailplanes also twist opposite ways to help it roll.
    const twist = this.ac.kind === "fighter" ? this.ail * 0.35 : 0;
    this.hinge("elevL", this.elev - twist);
    this.hinge("elevR", this.elev + twist);
    if (this.ac.blackbird) {
      // A delta: all four flaps behind the wing move together to climb and dive, and opposite ways to roll.
      for (const side of ["L", "R"]) {
        const roll = (side === "L" ? -1 : 1) * this.ail * 0.6, both = clamp(this.elev * 0.8 + roll, -20, 20);
        this.hinge(`elev${side}`, both);
        this.hinge(`ail${side}`, both);
      }
    }
    this.hinge("rudder", this.rud);
    this.hinge("rudderL", this.rud);
    this.hinge("rudderR", this.rud);
    if (n.gear) n.gear.show = s.gearDown;
    this.updateRig(s, dt, input);
    if (n.prop) {
      this.propAngle += dt * (10 + s.throttle * 55);
      // (The biplane's leans back with its nose as it stands: it turns about its own shaft.)
      const shaft = RIGS[this.ac.id]?.sit ? this.originals.prop! : Matrix4.fromTranslation(this.propT);
      n.prop.matrix = Matrix4.multiply(shaft, Matrix4.fromRotation(Matrix3.fromRotationZ(this.propAngle)), new Matrix4());
      // Once it's turning fast, show the blur disc; from the pilot's seat the blades vanish into it
      // (a single still frame of a 2,400 rpm propeller would otherwise look like a frozen blade).
      if (n.propDisc) {
        const fast = s.throttle > 0.15 || !s.onGround;
        n.propDisc.show = fast;
        n.prop.show = !(fast && this.mode === "cockpit");
      }
    }
    // Chinook: the two rotors turn opposite ways (a blur of blades, faster with more lift).
    if (n.rotorF && n.rotorR && this.rotorT.rotorF && this.rotorT.rotorR) {
      this.rotorAngle += dt * (7 + s.throttle * 4);
      n.rotorF.matrix = Matrix4.multiply(Matrix4.fromTranslation(this.rotorT.rotorF), Matrix4.fromRotation(Matrix3.fromRotationY(this.rotorAngle)), new Matrix4());
      n.rotorR.matrix = Matrix4.multiply(Matrix4.fromTranslation(this.rotorT.rotorR), Matrix4.fromRotation(Matrix3.fromRotationY(-this.rotorAngle)), new Matrix4());
    }
    if (n.beacon) n.beacon.show = this.time % 1.3 < 0.18;
    if (n.strobe) n.strobe.show = (this.time + 0.4) % 1.1 < 0.07;

    if (this.shadow) {
      const agl = groundHeight === null ? Infinity : s.alt - groundHeight;
      const show = agl < 150;
      this.shadow.show = show;
      if (show && groundHeight !== null) {
        const a = clamp(1 - agl / 150, 0, 1) * 0.85;
        this.shadow.color = Color.WHITE.withAlpha(a);
        const f = frameVectors(s, groundHeight + 0.25, s.heading, 0, 0);
        const sx = this.ac.shape.length * 0.5;
        const sy = this.ac.shape.span * 0.48;
        // prettier-ignore
        this.shadow.modelMatrix = new Matrix4(
          f.fwd.x * sx, -f.right.x * sy, f.up.x, f.pos.x,
          f.fwd.y * sx, -f.right.y * sy, f.up.y, f.pos.y,
          f.fwd.z * sx, -f.right.z * sy, f.up.z, f.pos.z,
          0, 0, 0, 1,
        );
      }
    }
  }

  /** This playne has a modelled cockpit to sit in (the cockpit view shows the model itself). */
  get has3dCockpit(): boolean {
    return !!RIGS[this.ac.id]?.eye;
  }

  /** This playne has a modelled cabin seat for the passenger's window view. */
  get hasCabinSeat(): boolean {
    return !!RIGS[this.ac.id]?.windowEye;
  }

  /** How far the wheels are out: 1 = down and locked, 0 = away. */
  get gearOut(): number {
    return this.gearT;
  }

  /** Where the HUD glass is on screen right now (null if it isn't in view). */
  hudOnScreen(): { x: number; y: number; half: number; degHalf: number; corners?: { x: number; y: number }[] } | null {
    const rig = RIGS[this.ac.id];
    if (!rig?.hud || !rig.eye || !this.model) return null;
    const cam = this.world.engine.camera;
    // Model coordinates (x left, y up, z forward) -> the model frame (x forward, y left, z up).
    const toScreen = (p: number[]) => cam.toScreen(Matrix4.multiplyByPoint(this.model!.modelMatrix, new Cartesian3(p[2], p[0], p[1]), new Cartesian3()));
    const c = rig.hud.centre;
    const a = toScreen(c);
    const b = toScreen([c[0], c[1] + rig.hud.halfHeight, c[2]]);
    if (!a || !b) return null;
    // Looking aside: the glass is seen at a slant, so its four corners say where it is; and well off to the side it is
    // out of view. (It was drawn as an upright square whose size grew without end towards 90 degrees: the "zoomed"
    // green figures, owner, 26 Dec 2026.)
    let corners: { x: number; y: number }[] | undefined;
    const pitch = this.lookPitch - (rig.eyePitch ?? 0);
    if (Math.abs(this.lookYaw) > 0.05 || Math.abs(pitch) > 0.05) {
      if (Math.cos(this.lookYaw * DEG) * Math.cos(pitch * DEG) < 0.35) return null;
      const h = rig.hud.halfHeight, four = [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([x, y]) => toScreen([c[0] + x * h, c[1] + y * h, c[2]]));
      if (four.some((p) => !p)) return null;
      corners = four as { x: number; y: number }[];
    }
    const dist = Math.hypot(c[0] - rig.eye[0], c[1] - rig.eye[1], c[2] - rig.eye[2]);
    return { x: a.x, y: a.y, half: Math.hypot(b.x - a.x, b.y - a.y), degHalf: Math.atan(rig.hud.halfHeight / dist) / DEG, corners };
  }

  /** Detailed models: legs that fold away, wheels that turn, speedbrakes, afterburner. */
  private updateRig(s: FlightState, dt: number, input: SurfaceInputs): void {
    const rig = RIGS[this.ac.id];
    if (!rig) return;
    const n = this.nodes;
    // Looking out through the pilot's eyes: no pilot in the way, and no tint from the glass.
    if (rig.eye) {
      const inside = this.mode === "cockpit";
      if (n.pilot) n.pilot.show = !inside && !this.pilotAway && !this.seatActor?.loaded;
      const glass = !inside && !(this.mode === "window" && rig.windowEye);
      if (n.canopy) n.canopy.show = glass;
      if (n.doorGlass) n.doorGlass.show = glass;
    }
    // Panel instruments that work: airspeed (one turn = 200 kt, nearly), altimeter (one turn of
    // the long hand = 1,000 ft), and the attitude ball (rolls opposite the bank, drops as the
    // nose rises). Turning about local Z is clockwise as the pilot sees it.
    const turn = (name: string, rad: number, dy = 0) => {
      const node = n[name], orig = this.originals[name];
      if (!node || !orig) return;
      const m = Matrix4.multiply(orig, Matrix4.fromRotation(Matrix3.fromRotationZ(rad)), new Matrix4());
      if (dy) Matrix4.multiply(m, Matrix4.fromTranslation(new Cartesian3(0, dy, 0)), m);
      node.matrix = m;
    };
    const kt = indicated(s.speed, s.alt) * 1.94384;
    turn("needleIas", (clamp(kt, 0, 200) / 200) * 330 * DEG);
    const ft = Math.max(0, this.altimeterFt ?? s.alt * 3.28084);
    turn("needleAlt", ((ft % 1000) / 1000) * 2 * Math.PI);
    const k = this.liveScreens ? 0 : 1, roll = -s.bank * DEG * k, nose = -clamp(s.pitch, -20, 20) * k;
    turn("attBall", roll, nose * 0.0003);
    turn("attBall2", roll, nose * 0.0003); // a second display (the Phenom's co-pilot side)
    turn("attBall3", roll, nose * 0.0001); // the Chinook's two standby displays
    turn("attBall4", roll, nose * 0.0001);
    // Legs take about 2.5 s to travel. (dt 0 = placing the model: jump to where it should be.)
    const want = s.gearDown ? 1 : 0;
    this.gearT = dt === 0 ? want : clamp(this.gearT + Math.sign(want - this.gearT) * (dt / 2.5), 0, 1);
    const fold = 1 - this.gearT;
    const ease = fold * fold * (3 - 2 * fold);
    // (From inside, a leg is gone once it is half way up: folded, the wheels of some jets stand higher than the cabin floor.)
    const within = this.mode === "cockpit" || this.mode === "window" || (this.pilotAway && !s.onGround);
    const out = this.gearT > (within ? 0.5 : 0.02);
    // On the ground the nose wheel steers with the rudder.
    const steer = s.onGround ? this.rud * 1.2 : 0;
    for (const leg of ["gearL", "gearR", "gearN"] as const) {
      const node = n[leg], orig = this.originals[leg];
      if (!node || !orig) continue;
      node.show = out;
      let m = Matrix4.multiply(orig, Matrix4.fromRotation(Matrix3.fromRotationX(ease * (rig.retractDeg[leg] ?? 90) * DEG)), new Matrix4());
      const shift = rig.retractShift?.[leg];
      if (shift) Matrix4.multiply(Matrix4.fromTranslation(new Cartesian3(shift[0] * ease, shift[1] * ease, shift[2] * ease)), m, m);
      if (leg === "gearN" && steer) m = Matrix4.multiply(m, Matrix4.fromRotation(Matrix3.fromRotationY(-steer * DEG)), m);
      node.matrix = m;
    }
    if (n.gearDoors) n.gearDoors.show = out;
    // The braces: a cylinder on the playne and a rod on the leg, always pointing at each other as the leg folds.
    for (const b of rig.braces ?? []) {
      const cyl = n[b.node], rod = n[b.rod], leg = n[b.leg], c0 = this.originals[b.node];
      if (!cyl || !rod || !leg || !c0) continue;
      cyl.show = rod.show = out;
      if (!out) continue;
      const top = Matrix4.getTranslation(c0, new Cartesian3()), foot = Matrix4.multiplyByPoint(leg.matrix, new Cartesian3(...b.foot), new Cartesian3());
      const y = Cartesian3.normalize(Cartesian3.subtract(foot, top, new Cartesian3()), new Cartesian3());
      const z = Cartesian3.normalize(Cartesian3.cross(Math.abs(y.x) > 0.9 ? Cartesian3.UNIT_Z : Cartesian3.UNIT_X, y, new Cartesian3()), new Cartesian3()), x = Cartesian3.cross(y, z, new Cartesian3());
      const turned = new Matrix3(x.x, y.x, z.x, x.y, y.y, z.y, x.z, y.z, z.z);
      cyl.matrix = Matrix4.fromRotationTranslation(turned, top);
      rod.matrix = Matrix4.fromRotationTranslation(turned, foot);
    }
    // Wheels turn with the ground speed, and spin down after liftoff.
    if (s.onGround) this.wheelSpeed = s.speed;
    else this.wheelSpeed *= Math.exp(-dt * 0.8);
    this.wheelAngle += this.wheelSpeed * dt;
    for (const w of ["wheelL", "wheelR", "wheelN"] as const) {
      const node = n[w], orig = this.originals[w];
      if (!node || !orig) continue;
      node.show = out;
      node.matrix = Matrix4.multiply(orig, Matrix4.fromRotation(Matrix3.fromRotationX((this.wheelAngle / (rig.wheelRadius[w] ?? 0.3)) % (Math.PI * 2))), new Matrix4());
      // The wheel stays on the ground while the body rides up and down on the shock absorber.
      if (this.susY) Matrix4.multiply(Matrix4.fromTranslation(new Cartesian3(0, -this.susY, 0)), node.matrix, node.matrix);
    }
    // Speedbrake petals open up and down.
    this.brakeT += (clamp(input.brake ?? 0, 0, 1) - this.brakeT) * (1 - Math.exp(-dt * 5));
    if (dt === 0) this.brakeT = clamp(input.brake ?? 0, 0, 1);
    for (const side of ["L", "R"]) {
      this.hinge(`brake${side}U`, this.brakeT * 50);
      this.hinge(`spoiler${side}`, this.brakeT * 45); // jets: spoiler panels rise from the wing
      this.hinge(`brake${side}D`, -this.brakeT * 50);
    }
    if (this.ac.blackbird) this.updateBlackbird(s, dt);
    if (this.ac.biplane) this.updateBiplane(s, rig.slave?.arm ?? 0);
    // Afterburner: lights in the last tenth of the lever, flickering a little.
    if (n.burner && this.originals.burner) {
      const on = s.throttle > BURNER_LEVER;
      n.burner.show = on;
      if (on) {
        const k = 0.85 + 0.15 * Math.sin(this.time * 47) * Math.sin(this.time * 31) + (s.throttle - BURNER_LEVER) * 1.5;
        n.burner.matrix = Matrix4.multiply(this.originals.burner, Matrix4.fromScale(new Cartesian3(1, 1, k)), new Matrix4());
      }
    }
  }

  /** The stunt biplane: four ailerons, the lower ones pushing the upper ones by a rod each side; stick, pedals and throttle. */
  private updateBiplane(s: FlightState, arm: number): void {
    const move = (name: string, at: Cartesian3) => {
      const node = this.nodes[name], orig = this.originals[name];
      if (node && orig) node.matrix = Matrix4.multiply(Matrix4.fromTranslation(at), orig, new Matrix4());
    };
    this.hinge("ailLU", -this.ail);
    this.hinge("ailRU", this.ail);
    // (The rods stand on the ailerons, a hand behind their hinges: they go up and down with them.)
    const lift = Math.sin(this.ail * DEG) * arm;
    move("slaveL", new Cartesian3(0, -lift, 0));
    move("slaveR", new Cartesian3(0, lift, 0));
    for (const [side, d] of [["L", -1], ["R", 1]] as const) this.hinge(`pedal${side}`, d * this.rud * 0.6);
    const stick = this.nodes.stick, orig = this.originals.stick;
    if (stick && orig) {
      // Back to climb, and over to the side it rolls to (+x is left).
      const back = -(this.elev / 16) * 13 * DEG, side = (this.ail / 18) * 11 * DEG;
      stick.matrix = Matrix4.multiply(orig, Matrix4.fromRotation(Matrix3.multiply(Matrix3.fromRotationZ(side), Matrix3.fromRotationX(back), new Matrix3())), new Matrix4());
    }
    this.hinge("throttle", (s.throttle - 0.5) * 50);
  }

  /** Which way the chase camera looks from behind a stunt playne: where it is going, and it waits while a figure is flown. */
  private chase = { calm: 0, back: 0, hold: false };
  private stuntHeading(s: FlightState, dt: number): number {
    const c = this.chase, n = noseOf(s), to = trackOf(s), off = Math.abs(angleDiff(to, this.camHeading));
    const level = Math.abs(s.gamma) < 35 && !s.air?.auto, upright = level && Math.abs(n.bank) < 70, over = level && Math.abs(n.bank) > 110;
    c.calm = upright ? c.calm + dt : 0;
    c.back = over ? c.back + dt : 0;
    if (dt === 0 || s.onGround) return to;
    if (Math.abs(s.gamma) > 60) c.hold = true;
    else if (off < 70 && level) c.hold = false;
    // Going the other way now (over the top of a loop, out of a hammerhead): round it comes once the figure is done.
    if (off >= 70) c.hold = !(c.calm > 1.2 || c.back > 3.5);
    return c.hold ? this.camHeading : to;
  }

  private lit = [0, 0];
  /** The Blackbird: the spikes slide back into the inlets as it speeds up, the burners light one after the other, the parachute. */
  private updateBlackbird(s: FlightState, dt: number): void {
    const n = this.nodes, spike = RIGS[this.ac.id]?.spike, mach = s.speed / speedOfSound(s.alt);
    if (spike) {
      const d = spike.travel * spikeSlide(mach), at = Matrix4.fromTranslation(new Cartesian3(spike.axis[0] * d, spike.axis[1] * d, spike.axis[2] * d));
      const other = Matrix4.fromTranslation(new Cartesian3(-spike.axis[0] * d, spike.axis[1] * d, spike.axis[2] * d));
      if (n.spikeL && this.originals.spikeL) n.spikeL.matrix = Matrix4.multiply(at, this.originals.spikeL, new Matrix4());
      if (n.spikeR && this.originals.spikeR) n.spikeR.matrix = Matrix4.multiply(other, this.originals.spikeR, new Matrix4());
    }
    const on = s.throttle > BLACKBIRD_BURNER;
    for (const [i, name] of (["burnerL", "burnerR"] as const).entries()) {
      // (The real ones never lit together: one engine's, then the other's.)
      this.lit[i] = !on ? 0 : dt === 0 ? 1 : clamp(this.lit[i] + (i === 0 || this.lit[0] > 0.95 ? dt / 0.7 : 0), 0, 1);
      const node = n[name], orig = this.originals[name];
      if (!node || !orig) continue;
      node.show = this.lit[i] > 0.05;
      if (!node.show) continue;
      // (In the thin air high up the flame spreads and fades longer.)
      const k = this.lit[i] * (0.62 + ((s.throttle - BLACKBIRD_BURNER) / (1 - BLACKBIRD_BURNER)) * 0.38) * (0.96 + 0.04 * Math.sin(this.time * 47 + i * 2) * Math.sin(this.time * 31));
      node.matrix = Matrix4.multiply(orig, Matrix4.fromScale(new Cartesian3(1, 1, k)), new Matrix4());
    }
    const c = s.chute ?? 0;
    if (n.chute) {
      n.chute.show = c > 0;
      if (c > 0 && this.originals.chute) {
        // Pulled out long and thin, then it blooms, and sways a little behind.
        const w = 0.12 + 0.88 * c ** 2 * (1 + 0.03 * Math.sin(this.time * 9)), l = Math.min(1, 0.3 + c);
        const sway = Matrix4.fromRotation(Matrix3.fromRotationY(0.03 * Math.sin(this.time * 2.3)));
        n.chute.matrix = Matrix4.multiply(Matrix4.multiply(this.originals.chute, sway, new Matrix4()), Matrix4.fromScale(new Cartesian3(w, w, l)), new Matrix4());
      }
    }
  }

  private nacelle: number | null = null;
  /**
   * The Osprey: the engines and rotors at the wingtips turn up and forward, the two rotors spin opposite ways,
   * and the blades twist to bite the faster air. Returns how far the flaperons hang down, degrees.
   */
  private updateNacelles(s: FlightState, dt: number): number {
    // (A friend's playne sends only the lever's step: its rotors swing there at the real speed.)
    const goal = nacelleOf(s);
    if (this.nacelle === null || dt === 0) this.nacelle = goal;
    this.nacelle += clamp(goal - this.nacelle, -8.5 * dt, 8.5 * dt);
    const up = this.nacelle, share = clamp(up / 75, 0, 1);
    this.hinge("nacelleL", -up);
    this.hinge("nacelleR", -up);
    // Real speed: 412 turns a minute hovering, 333 forward. Drawn slower, or the blades would seem to stand still or go backwards.
    const idle = s.onGround && s.throttle < 0.02 ? 0.55 : 1;
    this.rotorAngle += dt * idle * (11 + share * 3);
    const spin = (name: string, a: number) => {
      const node = this.nodes[name], orig = this.originals[name];
      if (node && orig) node.matrix = Matrix4.multiply(orig, Matrix4.fromRotation(Matrix3.fromRotationZ(a)), new Matrix4());
    };
    spin("proprotorL", -this.rotorAngle);
    spin("proprotorR", this.rotorAngle);
    const pitch = up > 60 ? (s.throttle - 0.5) * 5 : 0, bite = 38 * (1 - share) + pitch;
    for (const side of ["L", "R"]) for (let i = 0; i < 3; i++) this.hinge(`blade${side}${i}`, bite);
    return 62 * share * share;
  }

  private hinge(name: string, deg: number): void {
    const node = this.nodes[name];
    const orig = this.originals[name];
    if (!node || !orig) return;
    node.matrix = Matrix4.multiply(orig, Matrix4.fromRotation(Matrix3.fromRotationX(deg * DEG)), new Matrix4());
  }

  /**
   * Place the camera. Chase view keeps the plane in the lower part of the screen so you can see
   * where you're going. `lookDown` tilts the view toward the ground (landmark moments).
   * Returns the camera position (used for the cloud deck).
   */
  /** `turn`: the chase view swings this far round to the right, degrees (a landmark beside us). */
  updateCamera(s: FlightState, dt: number, turn = 0): LatLon & { height: number } {
    const cam = this.world.engine.camera;
    const L = this.ac.shape.length;
    const k = dt === 0 ? 1 : 1 - Math.exp(-dt * 2.5);
    this.camHeading += angleDiff(this.ac.biplane ? this.stuntHeading(s, dt) : s.heading, this.camHeading) * k;
    if (this.lookEase) {
      // A slow frame advances the swing by at most 1/20 s, so it slows down rather than jumps.
      const e = this.lookEase;
      e.t += Math.min(dt, 0.05);
      const u = dt === 0 ? 1 : Math.min(1, e.t / e.dur);
      const w = 1 - u * u * (3 - 2 * u);
      this.lookYaw = e.yaw * w;
      this.lookPitch = e.pitch * w;
      if (u >= 1) this.lookEase = null;
    }
    // A modelled cabin is seen with a person's wide view from the seats (the chase view and the
    // other playnes keep the usual 60 degrees).
    const seatFov = this.mode !== "chase" ? RIGS[this.ac.id]?.fov : undefined;
    cam.fov = (seatFov ?? 60) * DEG;

    if (this.mode === "window") {
      // A passenger's seat: left side of the cabin, ahead of the wing, looking out and back.
      const base = frameVectors(s, s.alt + this.susY, s.heading, s.pitch, s.bank);
      const D = this.ac.shape.fuselageDiameter;
      const left = Cartesian3.negate(base.right, new Cartesian3());
      // A modelled cabin has a real seat; the others float just outside the skin.
      const seat = RIGS[this.ac.id]?.windowEye;
      const [sx, sy, sz] = seat ?? [D * 0.5 + 0.12, D * 0.75 + 0.75, L * 0.12];
      const eye = Cartesian3.add(
        base.pos,
        Cartesian3.add(
          Cartesian3.add(Cartesian3.multiplyByScalar(base.fwd, sz, new Cartesian3()), Cartesian3.multiplyByScalar(left, sx, new Cartesian3()), new Cartesian3()),
          Cartesian3.multiplyByScalar(base.up, sy, new Cartesian3()),
          new Cartesian3(),
        ),
        new Cartesian3(),
      );
      const f = headFrame(base, this.lookYaw - (seat ? 88 : 112), this.lookPitch - 10);
      const ec = Cartographic.fromCartesian(eye);
      const safe = this.aboveTerrain(ec.latitude / DEG, ec.longitude / DEG, ec.height);
      const dest = safe === ec.height ? eye : Cartesian3.fromRadians(ec.longitude, ec.latitude, safe);
      cam.setView(dest, f.fwd, f.up);
      return { lat: ec.latitude / DEG, lon: ec.longitude / DEG, height: safe };
    }

    if (this.mode === "cockpit") {
      this.neck();
      const base = frameVectors(s, s.alt + this.susY, s.heading, s.pitch, s.bank), sit = RIGS[this.ac.id]?.sit;
      // (The biplane's model stands nose-up on its tail wheel: in flight its pilot looks along its real nose.)
      const f = headFrame(sit ? headFrame(base, 0, sit) : base, this.lookYaw + turn, this.lookPitch - (RIGS[this.ac.id]?.eyePitch ?? 0));
      // A 3D cockpit has a real seat to look out from; the others use a spot above the nose.
      const at = RIGS[this.ac.id]?.eye;
      const ahead = at ? at[2] : L * 0.36;
      const above = at ? at[1] : this.ac.shape.fuselageDiameter * 0.75 + 0.9;
      const eye = Cartesian3.add(
        base.pos,
        Cartesian3.add(Cartesian3.multiplyByScalar(base.fwd, ahead, new Cartesian3()), Cartesian3.multiplyByScalar(base.up, above, new Cartesian3()), new Cartesian3()),
        new Cartesian3(),
      );
      // A side-by-side cockpit: the pilot sits left of the middle (model +x is left).
      if (at?.[0]) Cartesian3.add(eye, Cartesian3.multiplyByScalar(base.right, -at[0], new Cartesian3()), eye);
      const ec = Cartographic.fromCartesian(eye);
      const safe = this.aboveTerrain(ec.latitude / DEG, ec.longitude / DEG, ec.height);
      const dest = safe === ec.height ? eye : Cartesian3.fromRadians(ec.longitude, ec.latitude, safe);
      cam.setView(dest, f.fwd, f.up);
      return { lat: ec.latitude / DEG, lon: ec.longitude / DEG, height: safe };
    }

    const dist = Math.max(18, L * 2.4);
    const elevTarget = 11 + this.lookPitch;
    this.camPitchSmooth += (elevTarget - this.camPitchSmooth) * k;
    const elev = clamp(this.camPitchSmooth, -20, 80) * DEG;
    this.turned += (turn - this.turned) * k;
    const camHdg = this.camHeading + 180 + this.lookYaw + this.turned;
    const horiz = dist * Math.cos(elev);
    // (The biplane: about the middle of its body, which on its back hangs a good metre under its wheels. Aimed at the wheels,
    // it slid off the bottom of a phone's screen at the top of every loop.)
    const mid = this.ac.biplane ? bodyMiddle(s) : s, ground = destination(mid, camHdg, horiz);
    // Keep the camera above the ground, but smoothly: over a city the "ground" under the
    // camera is often a rooftop, and lifting onto each one in a single frame made the view jump
    // up and down after takeoff. Rise quickly, settle back slowly, and don't climb onto
    // anything taller than the playne itself (a tower: the camera passes it instead of
    // jumping on top and looking down).
    const wantAlt = mid.alt + L * 0.15 + dist * Math.sin(elev);
    const floor = this.aboveTerrain(ground.lat, ground.lon, wantAlt);
    const need = floor > wantAlt && floor < s.alt + 2 + L * 0.15 ? floor - wantAlt : 0;
    if (dt === 0) this.camLift = need;
    else this.camLift += (need - this.camLift) * (1 - Math.exp(-dt * (need > this.camLift ? 6 : 1.2)));
    const camAlt = wantAlt + this.camLift;
    this.shake = Math.max(0, this.shake - dt * 0.4);
    const j = this.shake * 3;
    const eye = Cartesian3.fromDegrees(ground.lon + (Math.random() - 0.5) * j * 1e-5, ground.lat + (Math.random() - 0.5) * j * 1e-5, camAlt + (Math.random() - 0.5) * j);
    // Aim above the plane so it sits in the lower part of the screen.
    const aimAbove = dist * 0.15 * Math.cos(elev);
    const target = Cartesian3.fromDegrees(mid.lon, mid.lat, mid.alt + L * 0.12 + aimAbove);
    const dir = Cartesian3.normalize(Cartesian3.subtract(target, eye, new Cartesian3()), new Cartesian3());
    const upGeo = Cartesian3.normalize(eye, new Cartesian3());
    const right = Cartesian3.normalize(Cartesian3.cross(dir, upGeo, new Cartesian3()), new Cartesian3());
    const up = Cartesian3.cross(right, dir, new Cartesian3());
    cam.setView(eye, dir, up);
    return { lat: ground.lat, lon: ground.lon, height: camAlt };
  }

  /**
   * Keep the camera above the terrain that is loaded right now. While detailed terrain tiles
   * stream in, the coarse ones can sit a few meters above the runway; a camera under them
   * would see the underside of the world (a green or black sky).
   */
  private aboveTerrain(lat: number, lon: number, h: number): number {
    // Globe worlds: the height of the terrain actually drawn. Google's 3D world has no globe:
    // ask the world (measuring 3D tiles is costly, so only every few frames).
    const drawn = this.world.drawnGround;
    let g: number | undefined;
    if (drawn) g = drawn(lat, lon);
    else {
      // Only matters when the camera is near the ground: high up, check once a second.
      const clearance = this.tileGround === undefined ? 0 : h - this.tileGround;
      // The camera hardly moved (parked, or slow taxi): no need to read again so often.
      const still = this.tileGroundAt !== null && Math.abs(lat - this.tileGroundAt.lat) * 111320 + Math.abs(lon - this.tileGroundAt.lon) * 91000 < 2;
      const every = still ? 45 : clearance < 60 ? 8 : clearance < 300 ? 20 : 60;
      if (this.tileGroundAge++ % every === 0) {
        this.tileGround = this.world.groundHeight({ lat, lon });
        this.tileGroundAt = { lat, lon };
      }
      g = this.tileGround;
    }
    return g !== undefined && Number.isFinite(g) ? Math.max(h, g + 1.2) : h;
  }
  private tileGround: number | undefined;
  /** How far the chase camera is lifted above where it wants to be (eased). */
  private camLift = 0;
  /** How far the chase view has swung round towards something beside us (eased), degrees. */
  private turned = 0;
  private tileGroundAge = 0;
  private tileGroundAt: { lat: number; lon: number } | null = null;

  /** Remove the playne from the world (`camera`: also put the camera's lens back to normal). */
  destroy(camera = true): void {
    if (camera) this.world.engine.camera.fov = 60 * DEG;
    this.model?.destroy();
    this.shadow?.destroy();
    this.vapor?.destroy();
    this.seatActor?.destroy();
    this.seatActor = null;
  }

  /** The playne's model matrix right now (its own frame to the world), for things placed inside it. */
  get frame(): Matrix4 | null {
    return this.model ? this.model.modelMatrix : null;
  }
}

/** Position + orientation vectors (world) for a body at lat/lon/alt with heading/pitch/bank. */
export function frameVectors(p: LatLon, alt: number, heading: number, pitch: number, bank: number) {
  const pos = Cartesian3.fromDegrees(p.lon, p.lat, alt);
  const enu = Transforms.eastNorthUpToFixedFrame(pos);
  const col = (i: number) => {
    const c = Matrix4.getColumn(enu, i, new Cartesian4());
    return new Cartesian3(c.x, c.y, c.z);
  };
  const E = col(0);
  const N = col(1);
  const U = col(2);
  const h = heading * DEG;
  const th = pitch * DEG;
  const ph = bank * DEG;
  const comb = (e: number, n: number, u: number) =>
    Cartesian3.add(Cartesian3.add(Cartesian3.multiplyByScalar(E, e, new Cartesian3()), Cartesian3.multiplyByScalar(N, n, new Cartesian3()), new Cartesian3()), Cartesian3.multiplyByScalar(U, u, new Cartesian3()), new Cartesian3());
  const fwd = comb(Math.sin(h) * Math.cos(th), Math.cos(h) * Math.cos(th), Math.sin(th));
  const right0 = comb(Math.cos(h), -Math.sin(h), 0);
  const up0 = Cartesian3.cross(right0, fwd, new Cartesian3());
  const right = Cartesian3.subtract(Cartesian3.multiplyByScalar(right0, Math.cos(ph), new Cartesian3()), Cartesian3.multiplyByScalar(up0, Math.sin(ph), new Cartesian3()), new Cartesian3());
  const up = Cartesian3.add(Cartesian3.multiplyByScalar(up0, Math.cos(ph), new Cartesian3()), Cartesian3.multiplyByScalar(right0, Math.sin(ph), new Cartesian3()), new Cartesian3());
  return { pos, fwd, right, up };
}

/**
 * Which way a head in the playne looks: `yaw` degrees to the right of the nose and `pitch` up, as it sits in its seat.
 * (Until 26 Dec 2026 these were added to the heading and pitch over the ground, which is only the same with the wings
 * level: in a steep turn the view swung about inside the cockpit; owner: "instead of having it locked to the cockpit".)
 */
export function headFrame(b: { fwd: Cartesian3; right: Cartesian3; up: Cartesian3 }, yaw: number, pitch: number): { fwd: Cartesian3; right: Cartesian3; up: Cartesian3 } {
  const mix = (p: Cartesian3, a: number, q: Cartesian3, c: number) => Cartesian3.add(Cartesian3.multiplyByScalar(p, a, new Cartesian3()), Cartesian3.multiplyByScalar(q, c, new Cartesian3()), new Cartesian3());
  const cy = Math.cos(yaw * DEG), sy = Math.sin(yaw * DEG), cp = Math.cos(pitch * DEG), sp = Math.sin(pitch * DEG);
  const level = mix(b.fwd, cy, b.right, sy);
  return { fwd: mix(level, cp, b.up, sp), right: mix(b.right, cy, b.fwd, -sy), up: mix(b.up, cp, level, -sp) };
}

/**
 * Model matrix for a glTF built with nose +Z, up +Y, left +X. Cesium converts glTF axes so the
 * model's own frame is X forward, Y left, Z up; the columns map those to world vectors.
 */
export function frameMatrix(p: LatLon, alt: number, heading: number, pitch: number, bank: number, scale: number): Matrix4 {
  const f = frameVectors(p, alt, heading, pitch, bank);
  const left = Cartesian3.negate(f.right, new Cartesian3());
  const s = scale;
  // prettier-ignore
  return new Matrix4(
    f.fwd.x * s, left.x * s, f.up.x * s, f.pos.x,
    f.fwd.y * s, left.y * s, f.up.y * s, f.pos.y,
    f.fwd.z * s, left.z * s, f.up.z * s, f.pos.z,
    0, 0, 0, 1,
  );
}
