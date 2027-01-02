// Walking around as your avatar: on foot anywhere on the map (airport or not), in first person
// or with the camera over your shoulder; and inside a playne that has a cabin.
//
// Outside ("ground"), the avatar's position is latitude, longitude and height. The ground under
// your feet is measured a few times a second (in Google's 3D world each reading is a small extra
// render, so it reads just ahead of where you are walking, not every frame). Anything more than
// a step higher than the ground you're on (a wall, a building) stops you; a drop makes you fall.
// The playne parked beside you is solid; its door opens, and you climb in.
//
// Inside ("cabin", "seat", and moving between them), the avatar's position is kept in the
// playne's own frame (metres from the playne's origin: x left, y up, z forward), never as a
// free object in the world. Each frame the playne's pose (its model matrix) carries the avatar
// and the camera along, so walking about the cabin in flight is as steady as on the ground, at
// any speed or bank. Walls are simply the edges of the walkable floor areas the model gives.

import type { Body } from "../net/body.ts";
import { Cartesian3, Cartographic, Matrix4, Transforms } from "cesium";
import type { World } from "../world/world.ts";
import { clamp, DEG, type LatLon } from "../sim/geo.ts";
import { frameMatrix } from "../game/planeView.ts";
import type { CabinRig, CabinSeat, SeatRig } from "../data/rigTypes.ts";
import type { AvatarLook } from "./look.ts";
import { bodySize } from "./look.ts";
import { AvatarActor } from "./actor.ts";
import { EYE_HEIGHT, EYE_IN_HEAD } from "./rig.ts";
import { blendPose, headTop, standPose, type Pose, type V3 } from "./pose.ts";
import { localMatrix, seatFit, seatMatrix, seatPose, seatRoot, seatedEye, toModel } from "./cabin.ts";
import type { LowWing, Wing } from "./footprint.ts";
import { MOVES, backwards, type Figure, type Script } from "./moves.ts";

export interface WalkInput {
  /** -1..1: forward (+) / back, and right (+) / left. */
  fwd: number;
  side: number;
  /** Run (keyboard Shift; on screen, pushing the stick all the way out). */
  run: boolean;
  /** Pressed this frame. */
  jump: boolean;
}

/** The parked playne, as the walker sees it: a solid tube with a door. */
export interface ParkedPlayne {
  lat: number;
  lon: number;
  /** Height of the playne's wheels (its model origin). */
  alt: number;
  heading: number;
  /** Fuselage, along the playne: from the tail (zMin) to the nose (zMax), metres; and its radius. */
  zMin: number;
  zMax: number;
  radius: number;
  /** Where you climb in, in the playne's frame (x left, z forward). */
  door: { x: number; z: number };
  /** A high wing overhead (the Cessna): the camera stays under it. */
  wing?: Wing;
  /** Wings too low to walk under. */
  low?: LowWing;
}

/** The playne you can get into: where it is now, its cabin, and its door. */
export interface PlayneLink {
  /** Its model matrix now (Cesium's model frame: x forward, y left, z up). */
  frame(): Matrix4 | null;
  cabin: CabinRig | null;
  /** The pilot's seat (hands and feet on the controls). */
  seat: SeatRig | null;
  /** How far open the door is (0..1), and where it's heading. */
  door(): number;
  doorTarget(): number;
  /** In the air (the door stays shut). */
  flying(): boolean;
  /** A friend's playne you ride in: never the pilot's seat, and only seats nobody else is in. */
  guest?: boolean;
  /** Seats (numbers in cabin.seats) someone else is in. */
  taken?(): number[];
  /** Stopped on the ground (you may get out). */
  parked?(): boolean;
}

/** Things the walker asks the flight to do. */
export type WalkEvent = { type: "door"; open: boolean } | { type: "fly" };

const WALK = 1.5; // m/s
const RUN = 4.2;
/** How far round you see over your shoulder, sitting (degrees). */
const NECK = 110;
const CABIN_WALK = 1.1;
const STEP = 0.55; // highest step you can walk up, m
/** Bending the knees before a jump (seconds). */
const WIND = 0.13;
const GRAVITY = 9.8;
const M_PER_DEG = 111320;
const ACT_DIST = 1.4; // how near the door you must be to open it, m

export type WalkView = "first" | "third";
type Where = "ground" | "cabin" | "seat" | "move";

interface Key {
  p: V3;
  yaw: number;
  sit: number;
}

export class Walker {
  lat: number;
  lon: number;
  /** Height of the feet (ellipsoid metres). */
  h: number;
  /** Body facing, degrees (outside: from north; inside: right of the playne's nose). */
  heading: number;
  /** Where the camera looks (first person: where you face). Degrees, like heading. */
  yaw: number;
  pitch = 0;
  view: WalkView = "first";
  where: Where = "ground";
  /** Inside: the feet, in the playne's frame. */
  local: V3 = [0, 0, 0];
  /** Inside: the seat you're in (or moving into). */
  seat: CabinSeat | null = null;
  private actor: AvatarActor | null = null;
  private ground: number;
  private groundTarget: number;
  private vy = 0;
  private airborne = false;
  private vel = { e: 0, n: 0 };
  private lvel = { x: 0, z: 0 };
  private phase = 0;
  private stride = 0;
  private clock = 0;
  private pending = false;
  private lastAsk: LatLon | null = null;
  private lastAskT = -99;
  private walls: { lat: number; lon: number; t: number }[] = [];
  private readonly scale: number;
  private destroyed = false;
  private duck = 0;
  private headroom = Infinity;
  private move: { keys: Key[]; t: number; dur: number; then: () => void; script?: Script } | null = null;
  /** Where the body is (Test3's movement; null: the simpler poses and `local`). */
  private fig: Figure | null = null;
  private walkBody = MOVES?.walk() ?? null;
  /** How high the hips are now, from standing (m; Test3). */
  private rise = 0;
  /** A jump: bending the knees first (seconds left), off the floor inside, knees giving on landing. */
  private wind = 0;
  private hop = 0;
  private hopV = 0;
  private give = 0;
  private jumped = false;
  /** The last pose, to go smoothly from one way of moving to another. */
  private lastPose: Pose | null = null;
  private mixT = 0;
  /** How far sat down while moving into or out of a seat (0 standing, 1 sitting). */
  private moveSit = 0;
  private events: WalkEvent[] = [];
  /** The last ground reading (for tests). */
  lastProbe: number | undefined;
  /** Seconds walking straight into something solid (for a gentle hint). */
  bumped = 0;
  /** Other parked playnes (friends'): solid too. */
  solids: ParkedPlayne[] = [];
  /** Waiting for the door to open, then out (a passenger in a car-door playne). */
  private outWhenOpen = false;

  constructor(
    private world: World,
    private look: AvatarLook,
    start: LatLon & { h: number; heading: number },
    private groundAt: (p: LatLon) => number | undefined,
    public playne: ParkedPlayne | null,
    /** Google's 3D world: measured in the background instead (see update). */
    private groundAsync?: (p: LatLon) => Promise<number | undefined>,
    public link: PlayneLink | null = null,
  ) {
    this.lat = start.lat;
    this.lon = start.lon;
    this.h = this.ground = this.groundTarget = start.h;
    this.heading = this.yaw = start.heading;
    this.scale = bodySize(look.build).scale;
  }

  async load(): Promise<void> {
    const actor = new AvatarActor(this.world, this.look);
    this.actor = actor;
    await actor.load();
    if (this.destroyed) {
      actor.destroy();
      return;
    }
    this.place();
  }

  /** Eye position (feet height + eye height). */
  get eyeHeight(): number {
    return EYE_HEIGHT * this.scale;
  }

  /** How fast you're walking, m/s (for friends' screens). */
  get speed(): number {
    return this.stride;
  }

  /** Inside the playne (its frame carries you). */
  get inside(): boolean {
    return this.where !== "ground";
  }

  /**
   * Walk up to a different playne (a friend's): its door, cabin and seats are the ones that
   * count from now on. Only on the ground.
   */
  retarget(playne: ParkedPlayne | null, link: PlayneLink | null): void {
    if (this.where !== "ground") return;
    this.playne = playne;
    this.link = link;
  }

  /** The seat you're in, as its number in the cabin (-1: none). */
  get seatIndex(): number {
    const c = this.link?.cabin;
    return this.where === "seat" && this.seat && c ? c.seats.indexOf(this.seat) : -1;
  }

  /** Seats you may take in this playne (a passenger: not the pilot's, nor anyone else's). */
  private seatFree(seat: CabinSeat): boolean {
    const l = this.link;
    if (!l?.guest) return true;
    if (seat.kind === "pilot") return false;
    const i = l.cabin?.seats.indexOf(seat) ?? -1;
    return !(l.taken?.() ?? []).includes(i);
  }

  private parked(): boolean {
    const l = this.link;
    return !!l && (l.parked ? l.parked() : !l.flying());
  }

  /** Metres from the playne's door (outside), or Infinity with no playne. */
  doorDistance(): number {
    const p = this.playne;
    if (!p || this.inside) return Infinity;
    const d = this.toPlayne(this.lat, this.lon);
    const at = this.link?.cabin?.door.outside;
    const b = MOVES ? this.link?.cabin?.door.entry?.behind : undefined; // (or where you step up, behind the gear leg)
    return at ? Math.min(Math.hypot(d.x - at[0], d.z - at[1]), b ? Math.hypot(Math.abs(d.x) - b[0], d.z - b[1]) : Infinity) : Math.hypot(d.x - p.door.x, d.z - p.door.z);
  }

  /** The next thing the flight should do (door, take the controls), if any. */
  takeEvent(): WalkEvent | null {
    return this.events.shift() ?? null;
  }

  toggleView(): void {
    this.zoom = 1;
    // Sitting in a cabin: your eyes, then you in your seat, then the playne from outside.
    if (this.sofaView && this.view === "third" && !this.outside) {
      this.outside = true;
      this.orbit = { yaw: 0, pitch: 0 };
      return;
    }
    this.outside = false;
    this.view = this.view === "first" ? "third" : "first";
    // Sitting as a passenger, the outside view starts behind the playne, a little above it.
    if (this.view === "third") this.orbit = { yaw: 0, pitch: 0 };
  }

  /** The outside view while sitting as a passenger: round the playne (degrees from behind it, and up/down). */
  private orbit = { yaw: 0, pitch: 0 };
  /** Third person inside a cabin: which way the camera really looks (it can't get far to the side
   *  of you in there), so "forward" on the stick is away from it; null when it's right behind you. */
  private camYaw: number | null = null;
  private camEnd = 1;
  private stepEnd = 1;
  /** The camera's direction last time, and how much of a sudden change of it the stick ignores until it's let go. */
  private stick: { was: number; off: number } = { was: 0, off: 0 };
  /** How far you've turned side-on to squeeze down a narrow aisle (0..1). */
  private crab = 0;

  /** The third view while sitting has got to the outside one (Test3). */
  private outside = false;
  /** Sitting in a cabin with room for a camera (Test3): the third view starts in there with you. */
  private get sofaView(): boolean {
    return !!MOVES && this.where === "seat" && !!this.seat && this.seat.kind !== "pilot" && !!this.link?.cabin?.floors?.length;
  }

  /** Sitting in a passenger's (or co-pilot's) seat: the "View" button looks at the playne from outside. */
  get orbiting(): boolean {
    return this.view === "third" && (this.outside || !this.sofaView) && this.where === "seat" && !!this.seat && this.seat.kind !== "pilot" && !!this.playne;
  }

  /** How much closer you look (the controller's bumpers): 1 as usual, up to 5 times, to read a small screen. */
  zoom = 1;
  addZoom(d: number): void {
    this.zoom = clamp(this.zoom * Math.exp(d * 1.6), 1, this.view === "first" ? 5 : 3);
  }

  /** Look straight ahead again (the controller's right stick click). */
  resetLook(): void {
    this.zoom = 1;
    this.pitch = 0;
    this.orbit = { yaw: 0, pitch: 0 };
  }

  addLook(dYaw: number, dPitch: number): void {
    if (this.orbiting) {
      this.orbit.yaw = (((this.orbit.yaw + dYaw) % 360) + 360) % 360;
      this.orbit.pitch = clamp(this.orbit.pitch + dPitch, -70, 15);
      return;
    }
    this.yaw = (((this.yaw + dYaw) % 360) + 360) % 360;
    this.pitch = clamp(this.pitch + dPitch, MOVES ? -82 : -75, 70);
    this.neck();
  }

  /** Sitting, in first person (Test3): you look round as far as a person turns, not all the way
   *  round to your own face (owner, 25 Dec 2026). Standing, the whole body turns with you. */
  private neck(): void {
    if (!MOVES || this.view !== "first" || this.where !== "seat" || !this.seat) return;
    const d = ((this.yaw - this.seat.facing + 540) % 360) - 180;
    if (Math.abs(d) > NECK) this.yaw = (((this.seat.facing + Math.sign(d) * NECK) % 360) + 360) % 360;
  }

  // ------------------------------------------------------------------ getting in and out

  /** Start inside: standing at a spot in the cabin, facing yaw (right of the nose). */
  enterCabin(at: V3, yaw: number): void {
    this.where = "cabin";
    this.local = [...at];
    this.heading = this.yaw = yaw;
    this.lvel = { x: 0, z: 0 };
    this.freshWalk();
    const fl = this.floorAt(at[0], at[2]);
    if (fl) this.duck = this.duckFor(fl.ceil - fl.y);
  }

  /** Start walking inside afresh (Test3's movement). */
  private freshWalk(): void {
    this.stick.was = NaN; // (the camera was somewhere else before)
    this.walkBody = MOVES?.walk() ?? null;
    this.fig = null;
    this.hop = this.hopV = this.wind = this.give = 0;
    this.mixT = 1;
  }

  /** How far to stoop for this much headroom (metres). */
  private duckFor(headroom: number): number {
    return clamp(headTop(this.look.hat) * this.scale + 0.05 - headroom, 0, 0.75);
  }

  /** Start sitting in a seat (getting up from it is your next action). */
  enterSeat(seat: CabinSeat): void {
    this.where = "seat";
    this.outside = false;
    this.fig = null;
    this.seat = seat;
    const k = seatFit(seat, this.scale, this.look.hat);
    this.local = seatRoot(seat.hip, this.scale * k);
    this.heading = this.yaw = seat.facing;
    this.pitch = 0;
  }

  /** Out of the pilot's seat of a playne with a car-style door: out along the path to the ground. */
  climbOut(): void {
    const door = this.link?.cabin?.door;
    if (!door?.path || !this.seat) return;
    const keys = this.pathKeys().reverse();
    // A passenger: from their own seat to the pilot's, then out along the same path.
    if (this.seat.kind !== "pilot") keys.unshift({ p: seatRoot(this.seat.hip, this.scale * seatFit(this.seat, this.scale, this.look.hat)), yaw: this.seat.facing, sit: 1 });
    // (Test3's Cessna, a short pilot: down by the step on the gear leg, and you stand behind it.)
    const low = MOVES && door.entry && this.seat.kind !== "pax" && this.scale < 0.9, spot = low ? [door.entry!.behind[0] * (door.right ? -1 : 1), door.entry!.behind[1]] : door.outside;
    const ground: V3 = [spot[0], 0, spot[1]], script = this.seatScript(this.seat, ground, low ? 0 : door.right ? -90 : 90);
    this.startMove(keys, this.seat.kind !== "pilot" ? 3.0 : 2.2, () => this.toGround(keys[keys.length - 1].p, spot, low ? 0 : undefined), script && backwards(script));
    if (script) this.climbedOut = true;
  }

  /** Stand up from a seat into the cabin, at its standing spot. */
  standUp(): void {
    const seat = this.seat;
    if (!seat?.stand || this.where !== "seat") return;
    const y = this.floorAt(seat.stand[0], seat.stand[1])?.y ?? this.local[1];
    const from = this.local, up = this.seatScript(seat, [seat.stand[0], y, seat.stand[1]], seat.facing === 180 || Math.abs(seat.facing) === 90 ? seat.facing : 0);
    this.startMove([{ p: from, yaw: seat.facing, sit: 1 }, { p: [seat.stand[0], y, seat.stand[1]], yaw: seat.facing === 180 || Math.abs(seat.facing) === 90 ? seat.facing : 0, sit: 0 }], 0.9, () => {
      this.seat = null;
      this.where = "cabin";
      if (MOVES) {
        // (The last pose stays up until the first step's.)
        const last = this.fig;
        this.local = [seat.stand![0], y, seat.stand![1]];
        this.freshWalk();
        this.fig = last;
      }
    }, up && backwards(up));
  }

  /** What the action button would do right now ("Open door", "Sit", ...), or null. */
  actionLabel(): string | null {
    const two = this.both();
    return two ? two[0] : this.oneLabel();
  }

  /** The other thing within reach, if there are two (a seat and the door): the second button. */
  otherLabel(): string | null {
    return this.both()?.[1] ?? null;
  }

  /**
   * Test3: a door and a seat (or the way in) both within reach, the likelier first. In a small
   * jet's entrance the pilot's seat is as near as the door, and the seat always won: the PC-12's
   * door couldn't be opened from inside, nor the Cessna's closed from outside (owner, 25 Dec).
   */
  private both(): [string, string] | null {
    const cabin = this.link?.cabin;
    if (!MOVES || !cabin || this.goTo) return null;
    const open = this.link!.doorTarget() > 0.5;
    if (this.where === "ground") return open && this.oneLabel() === "Climb in" ? ["Climb in", "Close door"] : null;
    if (this.where !== "cabin") return null;
    const seat = this.nearSeat(), reach = this.doorReach();
    if (!seat || reach > 0.75) return null;
    const sit = seat.kind === "pilot" && !this.link!.guest ? "Fly" : "Sit", door = open ? "Close door" : "Open door";
    // The one you face.
    const off = (x: number, z: number) => Math.abs(((Math.atan2(-(x - this.local[0]), z - this.local[2]) / DEG - this.heading + 540) % 360) - 180);
    return off(cabin.door.outside[0], cabin.door.outside[1]) < off(seat.hip[0], seat.hip[2]) ? [door, sit] : [sit, door];
  }

  /** Metres to where the door is opened and closed from inside (Infinity in the air, or with no such place). */
  private doorReach(): number {
    const inside = this.link?.cabin?.door.inside;
    return inside && !this.link!.flying() ? Math.hypot(this.local[0] - Math.min(inside[0], this.stairsRoom()), this.local[2] - inside[1]) : Infinity;
  }

  private oneLabel(): string | null {
    if (this.goTo) return null; // (on the way to do it)
    const cabin = this.link?.cabin;
    if (!cabin || this.where === "move") return this.where === "ground" && this.doorDistance() < 2.2 && !cabin ? "Climb in" : null;
    const open = this.link!.doorTarget() > 0.5;
    if (this.where === "ground" && !cabin.door.parts.length) return this.doorDistance() > ACT_DIST + 0.6 || this.link!.guest ? null : "Climb in"; // (an open cockpit)
    if (this.where === "ground") {
      if (this.doorDistance() > ACT_DIST + 0.6) return null;
      if (!open) return "Open door";
      if (cabin.door.kind === "car" && this.link!.door() > 0.8) return this.link!.guest && !this.guestSeat() ? (MOVES ? "Close door" : null) : "Climb in";
      return "Close door";
    }
    if (this.where === "seat") {
      if (this.seat?.stand) return "Stand up";
      // A passenger in a car-door playne gets out from their seat (once it has stopped).
      return this.link!.guest && cabin.door.path && this.parked() && !this.outWhenOpen ? "Get out" : null;
    }
    // In the cabin: a seat to sit in, or the door.
    // (Whichever is nearer: the Chinook's last troop seats are close to its ramp.)
    const seat = this.nearSeat();
    const dDoor = this.doorReach();
    const dSeat = seat?.stand ? Math.hypot(this.local[0] - seat.stand[0], this.local[2] - seat.stand[1]) : Infinity;
    if (seat && dSeat <= dDoor + (MOVES ? 0.1 : 0)) return seat.kind === "pilot" && !this.link!.guest ? "Fly" : "Sit";
    if (dDoor < 0.75) return open ? "Close door" : "Open door";
    return seat ? (seat.kind === "pilot" && !this.link!.guest ? "Fly" : "Sit") : null;
  }

  /** Beside the shut door with its stairs folded up inside it: as far in as the body needs, if there is floor; else the best there is (x). */
  private doorSpot(): number | null {
    const d = this.link?.cabin?.door;
    if (d?.stowed === undefined || !d.inside) return null;
    const best = d.stowed - 0.27 * this.scale, z = d.inside[1];
    for (let x = best; x > -0.6; x -= 0.02) if (this.floorAt(x, z)) return x;
    for (let x = best; x < d.stowed; x += 0.02) if (this.floorAt(x, z)) return x;
    return null;
  }

  /**
   * Where to stand for the door to close (playne frame), or null if you are clear already: inside,
   * back from the stairs folding up into the doorway; beside a car's kind of door, out of its way.
   */
  private clearOfDoor(): { x: number; z: number } | null {
    const cabin = this.link?.cabin, d = cabin?.door;
    if (!MOVES || !cabin || !d) return null;
    if (this.where === "cabin") {
      if (d.stowed === undefined || !d.inside) return null;
      const z = d.inside[1], rail = cabin.stairs?.rail, [x0, , z0] = this.local;
      if (rail && (z0 < rail.z[0] - 0.2 || z0 > rail.z[1] + 0.2)) return null;
      const to = this.doorSpot();
      return to !== null && x0 > to + 0.03 ? { x: to, z } : null;
    }
    if (this.where !== "ground" || !d.entry) return null;
    // The hinge is at the front post, and the door as long as the opening.
    const sd = d.right ? -1 : 1, hx = d.entry.post[0] * sd, hz = d.entry.post[2], long = hz - d.entry.rear[2] + 0.4;
    const p = this.toPlayne(this.lat, this.lon), dx = p.x - hx, dz = p.z - hz, n = Math.hypot(dx, dz) || 1;
    if (n >= long - 0.02) return null;
    const x = Math.max(0.6, (dx / n) * sd * long);
    return { x: hx + sd * x, z: hz - Math.sqrt(Math.max(0, long * long - x * x)) * (dz > 0 ? -1 : 1) };
  }

  /** Stepping to a place by themselves, then doing something: closing the door. */
  private goTo: { x: number; z: number; then: WalkEvent | null; left: number } | null = null;

  /** The way to go (playne frame, metres a second) while stepping to that place; null when there. */
  private steer(x: number, z: number, dt: number, most: number): [number, number] | null {
    const g = this.goTo;
    if (!g) return null;
    const dx = g.x - x, dz = g.z - z, n = Math.hypot(dx, dz);
    g.left -= dt;
    if (n < 0.03 || g.left < 0) {
      if (g.then) this.events.push(g.then);
      this.goTo = null;
      return null;
    }
    const v = Math.min(most, n * 6 + 0.1);
    return [(dx / n) * v, (dz / n) * v];
  }

  /** Do what the action button says (or the second button: the other thing within reach). */
  act(other = false): void {
    const label = other ? this.otherLabel() : this.actionLabel();
    if (!label) return;
    const cabin = this.link?.cabin;
    const aside = label === "Close door" ? this.clearOfDoor() : null;
    if (aside) {
      this.goTo = { ...aside, then: { type: "door", open: false }, left: 2 };
      return;
    }
    if (label === "Open door" || label === "Close door") {
      this.events.push({ type: "door", open: label === "Open door" });
      return;
    }
    if (label === "Get out") {
      if (this.link!.door() > 0.8) this.climbOut();
      else {
        this.outWhenOpen = true;
        this.events.push({ type: "door", open: true });
      }
      return;
    }
    if (label === "Climb in") {
      if (!cabin) {
        this.events.push({ type: "fly" });
        return;
      }
      if (this.link!.guest) {
        // A passenger: in along the door's path, then over to a free seat.
        const seat = this.guestSeat()!;
        this.seat = seat;
        const k = seatFit(seat, this.scale, this.look.hat);
        const path = this.pathKeys();
        path[path.length - 1] = { p: seatRoot(seat.hip, this.scale * k), yaw: seat.facing, sit: 1 };
        const start: Key = { p: this.toLocal3(), yaw: this.facingTo(path[0].p), sit: 0 };
        this.startMove([start, ...path], 3.0, () => this.enterSeat(seat), this.seatScript(seat, start.p, MOVES ? this.heading - (this.playne?.heading ?? 0) : 0));
        return;
      }
      const pilot = cabin.seats.find((s) => s.kind === "pilot")!;
      this.seat = pilot;
      // Turn to the door, step up, slide in: from where you stand, along the door's path.
      const start: Key = { p: this.toLocal3(), yaw: this.facingTo(this.pathKeys()[0].p), sit: 0 };
      this.where = "move";
      this.startMove([start, ...this.pathKeys()], 2.4, () => {
        this.enterSeat(pilot);
        this.events.push({ type: "fly" });
      }, this.seatScript(pilot, start.p, this.heading - (this.playne?.heading ?? 0)));
      return;
    }
    if (label === "Stand up") return this.standUp();
    if (label === "Sit" || label === "Fly") {
      const seat = this.nearSeat()!;
      this.seat = seat;
      const k = seatFit(seat, this.scale, this.look.hat);
      const script = this.seatScript(seat, [...this.local], this.fig ? this.fig.yaw : this.heading);
      this.startMove([{ p: [...this.local], yaw: this.heading, sit: 0 }, { p: seatRoot(seat.hip, this.scale * k), yaw: seat.facing, sit: 1 }], 1.0, () => {
        this.enterSeat(seat);
        if (seat.kind === "pilot") this.events.push({ type: "fly" });
      }, script);
    }
  }

  /** A passenger's seat in a car-door playne: the one beside the pilot first, then the back. */
  private guestSeat(): CabinSeat | null {
    const cabin = this.link?.cabin;
    if (!cabin) return null;
    const order = [...cabin.seats].sort((a, b) => (a.kind === "copilot" ? -1 : 0) - (b.kind === "copilot" ? -1 : 0));
    return order.find((x) => this.seatFree(x)) ?? null;
  }

  private nearSeat(): CabinSeat | null {
    const cabin = this.link?.cabin;
    if (!cabin || this.where !== "cabin") return null;
    let best: CabinSeat | null = null, bestD = 0.6;
    for (const s of cabin.seats) {
      if (!s.stand || !this.seatFree(s)) continue;
      let d = Math.hypot(this.local[0] - s.stand[0], this.local[2] - s.stand[1]);
      // (Test3: between two seats, the one you face.)
      if (MOVES && d < bestD) {
        const to = Math.atan2(-(s.hip[0] - this.local[0]), s.hip[2] - this.local[2]) / DEG;
        d += (s.kind === "pax" ? 0.12 : 0.4) * (1 - Math.cos((to - this.heading) * DEG)); // (the pilots' are entered from almost the same spot)
        if (s.kind === "pilot" && !this.link!.guest) d -= 0.04;
      }
      if (d < bestD) {
        best = s;
        bestD = d;
      }
    }
    return best;
  }

  /** The car-style door's path: feet positions from outside to the seat. */
  private pathKeys(): Key[] {
    const cabin = this.link!.cabin!;
    const pilot = cabin.seats.find((s) => s.kind === "pilot")!;
    const k = seatFit(pilot, this.scale, this.look.hat);
    const keys: Key[] = (cabin.door.path ?? []).map((q, i) => ({ p: [q[0], q[1], q[2]] as V3, yaw: (cabin.door.right ? -1 : 1) * (i === 0 ? -90 : -90 + 90 * q[3]), sit: q[3] }));
    keys.push({ p: seatRoot(pilot.hip, this.scale * k), yaw: 0, sit: 1 });
    return keys;
  }

  private startMove(keys: Key[], dur: number, then: () => void, script?: Script): void {
    this.where = "move";
    this.move = { keys, t: 0, dur: script?.dur ?? dur, then, script };
    this.moveSit = keys[0].sit;
    this.wind = this.hop = this.hopV = this.give = 0;
    if (script) this.mixT = 1;
  }

  /** Test3: the body's way into this seat from standing at `from` (none in the other copies). */
  private seatScript(seat: CabinSeat, from: V3, yaw: number): Script | undefined {
    const cabin = this.link?.cabin;
    if (!MOVES || !cabin) return undefined;
    const m = { cabin, seat, pilot: seat.kind === "pilot" ? (this.link?.seat ?? undefined) : undefined, scale: this.scale, hat: this.look.hat, from, yaw };
    if (cabin.floors?.length) return MOVES.sit(m);
    return cabin.door.ladder || cabin.door.entry || cabin.door.wing ? MOVES.climb(m) : undefined;
  }

  private climbedOut = false;

  /** Outside again, standing at a playne-frame spot (on the ground). */
  private toGround(p: V3, at: number[], facing?: number): void {
    void p;
    const pk = this.playne;
    this.where = "ground";
    this.seat = null;
    if (!pk) return;
    const ll = this.fromPlayne(at[0], at[1]);
    this.lat = ll.lat;
    this.lon = ll.lon;
    this.h = this.ground = this.groundTarget = pk.alt;
    this.heading = this.yaw = (pk.heading + (facing ?? (this.climbedOut ? 90 : -90) * (this.link?.cabin?.door.right ? -1 : 1)) + 360) % 360; // facing away from the door (it is on the left), or the ladder
    this.climbedOut = false;
    this.fig = null;
    this.mixT = 1;
    this.airborne = false;
    this.vy = 0;
    this.lastAsk = null;
  }

  // ------------------------------------------------------------------ every frame

  update(dt: number, input: WalkInput): void {
    if (dt <= 0) return;
    this.clock += dt;
    if (this.outWhenOpen && this.where === "seat" && this.link && this.link.door() > 0.8) {
      this.outWhenOpen = false;
      this.climbOut();
    }
    if (this.where !== "seat") this.outWhenOpen = false;
    if (this.where !== "cabin" || this.view === "first") this.stick.was = NaN;
    if (this.where !== "cabin" && this.where !== "ground") this.goTo = null;
    if (this.where === "move") this.updateMove(dt);
    else if (this.where === "cabin") this.updateCabin(dt, input);
    else if (this.where === "seat") this.pose(seatPose(this.seat!, this.scale, this.seat!.kind === "pilot" ? (this.link?.seat ?? undefined) : undefined, this.view === "third" ? 0 : -this.pitch * 0.3 * DEG, this.look.hat));
    else this.updateGround(dt, input);
    this.place();
  }

  private updateMove(dt: number): void {
    const m = this.move!;
    m.t = Math.min(m.dur, m.t + dt);
    const u = m.t / m.dur;
    if (m.script) {
      const g = (this.fig = m.script.at(u));
      this.local = [...g.root];
      this.heading = (g.yaw + 360) % 360;
      if (this.view === "first") this.yaw = this.heading;
      this.headroom = Infinity;
      this.pose(g.pose);
      if (u >= 1) {
        this.move = null;
        m.then();
      }
      return;
    }
    // Along the keys by distance travelled.
    const keys = m.keys;
    const segs = keys.slice(1).map((k, i) => Math.hypot(k.p[0] - keys[i].p[0], k.p[1] - keys[i].p[1], k.p[2] - keys[i].p[2]) + 0.05);
    const total = segs.reduce((a, b) => a + b, 0);
    let d = u * total, i = 0;
    while (i < segs.length - 1 && d > segs[i]) d -= segs[i++];
    const f = segs.length ? clamp(d / segs[i], 0, 1) : 1;
    const a = keys[i], b = keys[Math.min(i + 1, keys.length - 1)];
    this.local = [a.p[0] + (b.p[0] - a.p[0]) * f, a.p[1] + (b.p[1] - a.p[1]) * f, a.p[2] + (b.p[2] - a.p[2]) * f];
    const dy = ((b.yaw - a.yaw + 540) % 360) - 180;
    this.heading = (a.yaw + dy * f + 360) % 360;
    if (this.view === "first") this.yaw = this.heading;
    const sit = (this.moveSit = a.sit + (b.sit - a.sit) * f);
    // Getting up (or sitting down) under a low ceiling: duck as you rise, so your head (and the
    // camera at your eyes) stays inside, rather than going up through the roof and back down.
    const fl = this.link?.cabin?.floors?.length ? this.floorAt(this.local[0], this.local[2]) : null;
    if (fl && Number.isFinite(fl.ceil)) {
      this.headroom = fl.ceil - fl.y;
      const want = this.duckFor(this.headroom) * (1 - sit);
      this.duck += (want - this.duck) * (1 - Math.exp(-dt * 14));
    }
    this.phase += dt * 5;
    const seat = this.seat;
    const sitting = seat ? seatPose(seat, this.scale, seat.kind === "pilot" ? (this.link?.seat ?? undefined) : undefined, 0, this.look.hat) : null;
    const walk = standPose({ speed: sit < 0.95 ? 1.0 : 0, phase: this.phase, airborne: false, duck: this.duck / this.scale });
    this.pose(sitting ? blendPose(walk, sitting, sit) : walk);
    if (m.t >= m.dur) {
      this.move = null;
      m.then();
    }
  }

  // ---- inside: walking on the cabin floor (playne frame)

  /** Floor height and the headroom over it at (x, z), or null where you can't stand. */
  floorAt(x: number, z: number): { y: number; ceil: number; stairs?: boolean; w?: number; tight?: number } | null {
    const cabin = this.link?.cabin;
    if (!cabin) return null;
    let best: { y: number; ceil: number; stairs?: boolean; w?: number; tight?: number } | null = null, free = false;
    for (const f of cabin.floors ?? []) {
      if (x >= f[0] && x <= f[1] && z >= f[2] && z <= f[3] && (!best || f[4] > best.y)) best = { y: f[4], ceil: f[5], w: f[1] - f[0], tight: f[6] };
    }
    // (Where a tight way through crosses an open area, there is room.)
    if (best?.tight) for (const f of cabin.floors ?? []) if (!f[6] && x >= f[0] && x <= f[1] && z >= f[2] && z <= f[3] && Math.abs(f[4] - best.y) < 0.12) free = true;
    if (best && free) best.tight = 0;
    const st = cabin.stairs;
    if (st && this.link!.door() > 0.97 && z >= st.z[0] && z <= st.z[1]) {
      // The steps, as a slope from the sill to the ground (you step down it smoothly).
      const prof: [number, number][] = [[st.sill[0], st.sill[1]], ...st.steps.map((s) => [s.x[1], s.y] as [number, number])];
      const last = prof[prof.length - 1];
      prof.push([last[0] + 0.25, 0]);
      if (x >= prof[0][0] && x <= prof[prof.length - 1][0] + 0.3) {
        let y = 0;
        for (let i = 0; i < prof.length - 1; i++) {
          if (x <= prof[i + 1][0]) {
            const t = (x - prof[i][0]) / Math.max(1e-6, prof[i + 1][0] - prof[i][0]);
            y = prof[i][1] + (prof[i + 1][1] - prof[i][1]) * clamp(t, 0, 1);
            break;
          }
        }
        if (!best || x > st.sill[0]) {
          // The door frame overhead: duck under it on the top steps (the doorway's own floor
          // area holds the frame's height); further out, nothing above you.
          let top = Infinity;
          for (const f of cabin.floors ?? []) {
            if (z >= f[2] - 0.05 && z <= f[3] + 0.05 && st.sill[0] >= f[0] - 0.05 && st.sill[0] <= f[1] + 0.05) top = Math.min(top, f[5]);
          }
          const out = x - st.sill[0];
          const ceil = out < 0.55 ? top : out < 1.05 ? top + (out - 0.55) * 2.5 : Infinity;
          best = { y, ceil, stairs: true };
        }
      }
    }
    const r = cabin.ramp;
    if (r && this.link!.door() > 0.97 && x >= r.x[0] && x <= r.x[1] && z <= r.top[0] && z >= r.foot[0] - 0.6) {
      // The Chinook's lowered ramp: a slope from the hold's floor down to its foot.
      const t = clamp((r.top[0] - z) / Math.max(1e-6, r.top[0] - r.foot[0]), 0, 1);
      const y = r.top[1] + (r.foot[1] - r.top[1]) * t;
      if (!best || z < r.top[0] - 0.05) best = { y, ceil: Infinity, stairs: true };
    }
    return best;
  }

  /** Past the foot of the steps or the ramp (playne frame): back on the ground. */
  private offTheEnd(x: number, z: number): boolean {
    const r = this.link?.cabin?.ramp;
    if (r && x >= r.x[0] - 0.3 && x <= r.x[1] + 0.3 && z < r.foot[0] - 0.25) return true;
    return x > this.stairsEnd();
  }

  /** On the open steps or ramp, coming from outside (playne frame)? */
  private ontoTheSteps(q: { x: number; z: number }): boolean {
    const st = this.link?.cabin?.stairs;
    if (st && q.z >= st.z[0] && q.z <= st.z[1] && q.x < this.stairsEnd() && q.x > st.sill[0]) return true;
    const r = this.link?.cabin?.ramp;
    return !!r && q.x >= r.x[0] && q.x <= r.x[1] && q.z > r.foot[0] - 0.25 && q.z < r.top[0];
  }

  /**
   * On the ground near the open steps (playne frame): going from `p` to `q`. You get on at the foot, walking round
   * to their middle on the way; from the sides they are solid. (Owner, 24 Dec 2026, the Global 8000: a little off
   * the middle you walked through the lowest steps, then jumped up onto them halfway.)
   */
  private toTheFoot(p: { x: number; z: number }, q: { x: number; z: number }, dt: number): { x: number; z: number } {
    const st = this.link?.cabin?.stairs, rp = this.link?.cabin?.ramp;
    if (rp && !st) {
      // A ramp: coming up to its foot a little to one side, curve in; beside it, no walking into its edge.
      const half = (rp.x[1] - rp.x[0]) / 2, c = (rp.x[0] + rp.x[1]) / 2, off = q.x - c, over = Math.abs(off) - (half - 0.04);
      if (over <= 0 || over > 0.75 || q.z < rp.foot[0] - 1.3 || q.z > rp.top[0] || q.z <= p.z) return q;
      const x = q.x - Math.sign(off) * Math.min(over, (q.z - p.z) * 1.1 + 0.4 * dt);
      return { x, z: Math.abs(x - c) > half - 0.02 ? Math.min(q.z, Math.max(p.z, rp.foot[0] - 0.3)) : q.z };
    }
    if (!st) return q;
    const mid = (st.z[0] + st.z[1]) / 2, foot = this.stairsEnd() - 0.01, body = 0.2 * this.scale;
    const lo = (st.rail?.z[0] ?? mid - 0.35) - body, hi = (st.rail?.z[1] ?? mid + 0.35) + body;
    if (q.z <= lo || q.z >= hi || q.x <= st.sill[0]) return q;
    const off = mid - q.z, towards = (m: number) => q.z + Math.sign(off) * Math.min(Math.abs(off), m);
    // Coming up to them: curve in to the middle.
    if (q.x >= foot) return p.x - q.x > Math.abs(q.z - p.z) * 0.7 && q.x < foot + 1 ? { x: q.x, z: towards((p.x - q.x) * 0.9) } : q;
    // At the foot: onto them from the middle only (a side step first, if need be).
    if (p.x >= foot - 0.02) return Math.abs(off) < 0.03 && !this.airborne ? { x: q.x, z: mid } : { x: foot, z: towards(1.1 * dt) };
    // Beside or under them: out on the nearer side (gently, if they have just come down round you).
    const side = q.z < mid ? lo : hi, inside = p.z > lo + 0.02 && p.z < hi - 0.02;
    return { x: q.x, z: inside ? q.z + Math.sign(side - q.z) * Math.min(Math.abs(side - q.z), 1.5 * dt) : side };
  }

  /** How near the shut (or closing) door you can stand, with its stairs folded away on the inside (x; Test3). */
  private stairsRoom(): number {
    const d = this.link?.cabin?.door;
    return d?.stowed === undefined || this.link!.door() >= 0.6 ? Infinity : (this.doorSpot() ?? 0) + 0.03;
  }

  /** The foot of the steps: walking past it puts you back on the ground. */
  private stairsEnd(): number {
    const st = this.link?.cabin?.stairs;
    return st ? st.steps[st.steps.length - 1].x[1] + 0.25 : Infinity;
  }

  private updateCabin(dt: number, input: WalkInput): void {
    const mag = Math.min(1, Math.hypot(input.fwd, input.side));
    let speed = mag * CABIN_WALK * (input.run ? 1.4 : 1) * (this.fig?.pace ?? 1);
    // Test3: on the steps, no faster than a person goes up or down them (steps a second).
    const st = MOVES && this.link?.cabin?.stairs;
    if (st && st.steps.length > 1 && this.local[0] > st.sill[0] - 0.05 && this.floorAt(this.local[0], this.local[2])?.stairs) {
      const run = (st.steps[st.steps.length - 1].x[0] - st.steps[0].x[0]) / (st.steps.length - 1);
      speed = Math.min(speed, mag * run * (input.run ? 3 : 2.2));
    }
    let from = this.yaw;
    if (this.view === "third" && this.camYaw !== null) {
      // (The camera can swap ends in the doorway: keep going the way you were pushing.)
      // (Just in from outside: from the way you were going. It was an old one, and forward went sideways into the rail.)
      if (Number.isNaN(this.stick.was)) this.stick = { was: this.yaw, off: 0 };
      const jump = ((this.camYaw - this.stick.was + 540) % 360) - 180;
      this.stick.off = mag <= 0.05 ? 0 : Math.abs(jump) > 35 ? this.stick.off - jump : this.stick.off;
      this.stick.was = this.camYaw;
      from = this.camYaw + this.stick.off;
    }
    const yr = from * DEG;
    let wx = 0, wz = 0;
    if (mag > 0.05) {
      const f = input.fwd / mag, s = input.side / mag;
      // Forward (toward yaw) and right, in the playne's frame (x is to its left).
      wx = (-Math.sin(yr) * f - Math.cos(yr) * s) * speed;
      wz = (Math.cos(yr) * f - Math.sin(yr) * s) * speed;
    }
    // Someone else closing the door: step in out of its way; or, still out on the steps, down off them.
    if (MOVES && !this.goTo && this.link!.doorTarget() < 0.5 && this.link!.door() > 0) {
      const st = this.link!.cabin!.stairs;
      if (st && this.local[0] > st.sill[0] + 0.05) {
        this.mixT = 1;
        return this.toGround(this.local, this.link!.cabin!.door.outside);
      }
      const to = this.clearOfDoor();
      if (to) this.goTo = { ...to, then: null, left: 2 };
    }
    const going = this.steer(this.local[0], this.local[2], dt, CABIN_WALK);
    if (going) {
      [wx, wz] = going;
      if (mag <= 0.05) this.stick.off = 0;
    }
    const k = 1 - Math.exp(-dt * 12);
    this.lvel.x += (wx - this.lvel.x) * k;
    this.lvel.z += (wz - this.lvel.z) * k;
    let [x, , z] = this.local;
    let nx = x + this.lvel.x * dt;
    const nz = z + this.lvel.z * dt;
    // Up a ramp into the hold: the way in is narrower than the ramp, so its sides lead you in (you don't catch on the
    // corner; before the step is tried, or at a low frame rate each one sideways past the corner is refused).
    const rp = this.link!.cabin!.ramp, hold = this.link!.cabin!.floors?.[0];
    if (rp && hold && wz > 0 && z <= rp.top[0] && nz > rp.top[0] - 1.3) {
      const t = clamp((nz - rp.top[0] + 1.3) / 1.2, 0, 1), lo = rp.x[0] + (hold[0] + 0.02 - rp.x[0]) * t, hi = rp.x[1] + (hold[1] - 0.02 - rp.x[1]) * t, to = clamp(nx, lo, hi);
      nx += clamp(to - nx, -1.6 * dt - Math.abs(this.lvel.x) * dt, 1.6 * dt + Math.abs(this.lvel.x) * dt);
    }
    // Walls: only where there's floor. Slide along them.
    const ok = (px: number, pz: number) => {
      const f = this.floorAt(px, pz);
      return f && Math.abs(f.y - this.local[1]) < STEP + (f.stairs ? 0.4 : 0) ? f : null;
    };
    let fl = ok(nx, nz);
    if (fl) [x, z] = [nx, nz];
    else if ((fl = ok(nx, z))) x = nx;
    else if ((fl = ok(x, nz))) z = nz;
    else {
      fl = this.floorAt(x, z);
      this.lvel = { x: 0, z: 0 };
      if (mag > 0.05) this.bumped += dt;
    }
    // Test3: walking at the edge of a doorway or a narrow aisle takes you round into it.
    if (MOVES && (mag > 0.05 || going)) {
      const along = Math.abs(wx) > Math.abs(wz) ? 0 : 1, v = along ? wz : wx, stuck = Math.abs((along ? z : x) - this.local[along ? 2 : 0]) < Math.abs(v) * dt * 0.3;
      if (stuck) {
        for (let d = 0.02; d <= 0.36; d += 0.02) {
          const g = [d, -d].find((o) => { const [px, pz] = along ? [x + o, z + Math.sign(v) * 0.04] : [x + Math.sign(v) * 0.04, z + o]; return ok(px, pz) && ok(along ? x + o / 2 : x, along ? z : z + o / 2); });
          if (g === undefined) continue;
          const s = Math.sign(g) * Math.min(Math.abs(g), Math.abs(v) * dt), q = along ? ok(x + s, z) : ok(x, z + s);
          if (q) {
            if (along) x += s; else z += s;
            fl = q;
            this.bumped = 0;
          }
          break;
        }
      }
    }
    // The stairs folded away on the inside of a shut (or closing) door: stay clear of them.
    const most = this.stairsRoom(), rail = this.link!.cabin!.stairs?.rail;
    if (most < Infinity && rail && z > rail.z[0] - 0.15 && z < rail.z[1] + 0.15) {
      if (x > most) {
        const q = Math.max(most, this.local[0] - 1.1 * dt), f = q < x ? ok(q, z) : null;
        if (f) [x, fl] = [q, f];
      }
    }
    if (mag <= 0.05) this.bumped = 0;
    // Down the steps and off the end: back on the ground.
    if (this.playne && this.offTheEnd(x, z) && !this.link!.flying()) {
      this.local = [x, 0, z];
      this.where = "ground";
      const ll = this.fromPlayne(x, z);
      this.lat = ll.lat;
      this.lon = ll.lon;
      this.h = this.ground = this.groundTarget = this.playne.alt;
      this.heading = (this.playne.heading + this.heading + 360) % 360;
      this.yaw = (this.playne.heading + this.yaw + 360) % 360;
      this.vel = { e: 0, n: 0 };
      this.lastAsk = null;
      this.fig = null;
      this.mixT = 1;
      return;
    }
    const was = this.local, y = fl ? this.local[1] + (fl.y - this.local[1]) * (1 - Math.exp(-dt * 14)) : this.local[1];
    this.local = [x, y, z];
    this.headroom = fl ? fl.ceil - fl.y : Infinity;
    // Stoop quickly as the ceiling comes down (it has to be there before your head is), stand up
    // slowly as it rises.
    const want = this.duckFor(this.headroom);
    this.duck += (want - this.duck) * (1 - Math.exp(-dt * (want > this.duck ? 30 : 8)));
    if (this.view === "first") this.heading = this.yaw;
    else if (!going && Math.hypot(this.lvel.x, this.lvel.z) > 0.2) { // (backing away from the door, they keep facing it)
      const want = Math.atan2(-this.lvel.x, this.lvel.z) / DEG;
      const d = ((want - this.heading + 540) % 360) - 180;
      this.heading = (this.heading + d * (1 - Math.exp(-dt * 10)) + 360) % 360;
    }
    const moving = Math.hypot(this.lvel.x, this.lvel.z);
    // A narrow aisle (the small jets'): turn side-on and shuffle through between the seats.
    const squeeze = fl && (fl.w ?? 9) < 0.4 && moving > 0.15 && Math.abs(this.lvel.z) > Math.abs(this.lvel.x) ? 1 : 0;
    this.crab += (squeeze - this.crab) * (1 - Math.exp(-dt * 6));
    this.stride = moving;
    this.phase += (moving * dt) / (0.62 * this.scale) * Math.PI * (1 - 0.3 * this.crab);
    if (this.walkBody && this.link?.cabin) {
      this.crab = 0;
      const steps = !!fl?.stairs && !!this.link.cabin.stairs || fl?.tight === 2;
      this.updateHop(dt, input.jump && !steps && !fl?.stairs);
      // (The way you really moved: sliding along a wall isn't walking into it.)
      const v = { x: (x - was[0]) / dt, z: (z - was[2]) / dt };
      const g = (this.fig = this.walkBody({ dt, at: [...this.local], v, heading: this.heading, scale: this.scale, hat: this.look.hat, duck: this.duck, hop: this.hop, give: this.wind > 0 ? 1 - this.wind / WIND : this.give, headPitch: this.view === "third" ? -this.pitch * 0.25 * DEG : 0, cabin: this.link.cabin, onSteps: steps, narrow: fl?.tight ?? 0, floor: (px, pz) => this.floorAt(px, pz)?.y ?? null }));
      this.pose(g.pose);
      return;
    }
    this.pose(standPose({ speed: moving * (1 - 0.6 * this.crab), phase: this.phase, airborne: false, duck: this.duck / this.scale, headPitch: this.view === "third" ? -this.pitch * 0.25 * DEG : 0 }));
  }

  /** A small jump inside: as high as the ceiling allows. */
  private updateHop(dt: number, jump: boolean): void {
    this.give = Math.max(0, this.give - dt * 3.5);
    if (jump && this.wind <= 0 && this.hop <= 0) this.wind = WIND;
    if (this.wind > 0) {
      this.wind -= dt;
      if (this.wind <= 0) this.hopV = Math.sqrt(2 * GRAVITY * clamp(this.headroom - headTop(this.look.hat) * this.scale - 0.06, 0.03, 0.3));
    }
    if (this.hopV !== 0 || this.hop > 0) {
      this.hopV -= GRAVITY * dt;
      this.hop += this.hopV * dt;
      if (this.hop <= 0) {
        this.give = clamp(-this.hopV / 3, 0.2, 0.8);
        this.hop = this.hopV = 0;
      }
    }
  }

  // ---- outside: walking on the ground (world)

  private updateGround(dt: number, input: WalkInput): void {
    // ---- movement, relative to where the camera looks
    const mag = Math.min(1, Math.hypot(input.fwd, input.side));
    const run = input.run;
    const speed = mag * (run ? RUN : WALK);
    const yr = this.yaw * DEG;
    let we = 0, wn = 0;
    if (mag > 0.05) {
      const f = input.fwd / mag, s = input.side / mag;
      // East/north of "forward" and "right" for this camera yaw.
      we = (Math.sin(yr) * f + Math.cos(yr) * s) * speed;
      wn = (Math.cos(yr) * f - Math.sin(yr) * s) * speed;
    }
    if (this.goTo && this.playne) {
      const at = this.toPlayne(this.lat, this.lon), go = this.steer(at.x, at.z, dt, WALK * 0.8), hr = this.playne.heading * DEG;
      // (The playne's x is to its left.)
      if (go) [we, wn] = [Math.sin(hr) * go[1] - Math.cos(hr) * go[0], Math.cos(hr) * go[1] + Math.sin(hr) * go[0]];
    }
    // Quick to start and stop on the ground; little control in mid-air.
    const k = 1 - Math.exp(-dt * (this.airborne ? 1.5 : 12));
    this.vel.e += (we - this.vel.e) * k;
    this.vel.n += (wn - this.vel.n) * k;
    const cosLat = Math.cos(this.lat * DEG);
    let nlat = this.lat + (this.vel.n * dt) / M_PER_DEG;
    let nlon = this.lon + (this.vel.e * dt) / (M_PER_DEG * cosLat);

    // ---- onto the open door's steps: inside from here on (the playne's frame)
    if (this.playne && (this.link?.cabin?.stairs || this.link?.cabin?.ramp) && this.link.door() > 0.97) {
      const at = this.toPlayne(nlat, nlon), q = this.toTheFoot(this.toPlayne(this.lat, this.lon), at, dt);
      if (q.x !== at.x || q.z !== at.z) ({ lat: nlat, lon: nlon } = this.fromPlayne(q.x, q.z));
      if (!this.airborne && this.ontoTheSteps(q)) {
        const f = this.floorAt(q.x, q.z);
        if (f) {
          this.where = "cabin";
          this.local = [q.x, f.y, q.z];
          this.heading = (this.heading - this.playne.heading + 360) % 360;
          this.yaw = (this.yaw - this.playne.heading + 360) % 360;
          this.lvel = { x: 0, z: 0 };
          return;
        }
      }
    }

    // ---- the parked playne is solid (and friends' playnes)
    for (const pk of this.playne ? [this.playne, ...this.solids] : this.solids) {
      const pushed = this.pushOutOfPlayne(nlat, nlon, pk);
      nlat = pushed.lat;
      nlon = pushed.lon;
    }

    // ---- the ground: read just ahead of where you're going. The offline map answers at once
    // (every frame); Google's 3D world is measured in the background a few times a second, at
    // its most detailed (what you see up close), and each answer is used when it arrives.
    const moving = Math.hypot(this.vel.e, this.vel.n);
    const ahead = moving > 0.2 ? Math.max(0.4, moving * (this.groundAsync ? 0.45 : 0.25)) : 0;
    const probe = {
      lat: nlat + (ahead * (this.vel.n / Math.max(moving, 1e-6))) / M_PER_DEG,
      lon: nlon + (ahead * (this.vel.e / Math.max(moving, 1e-6))) / (M_PER_DEG * cosLat),
    };
    if (!this.groundAsync) this.reading(probe, this.groundAt(probe));
    else if (!this.pending) {
      const since = this.lastAsk ? Math.hypot((probe.lat - this.lastAsk.lat) * M_PER_DEG, (probe.lon - this.lastAsk.lon) * M_PER_DEG * cosLat) : Infinity;
      if (since > 0.3 || this.clock - this.lastAskT > 1.5) {
        this.pending = true;
        this.lastAsk = probe;
        this.lastAskT = this.clock;
        void this.groundAsync(probe).then((g) => {
          this.pending = false;
          if (!this.destroyed) this.reading(probe, g);
        });
      }
    }
    // Something too high to step onto is a wall: don't walk into it.
    const blocked = this.walls.some((w) => {
      const dNew = Math.hypot((nlat - w.lat) * M_PER_DEG, (nlon - w.lon) * M_PER_DEG * cosLat);
      const dOld = Math.hypot((this.lat - w.lat) * M_PER_DEG, (this.lon - w.lon) * M_PER_DEG * cosLat);
      return dNew < 0.5 && dNew < dOld;
    });
    if (blocked && !this.airborne) {
      nlat = this.lat;
      nlon = this.lon;
      this.vel.e = this.vel.n = 0;
      if (mag > 0.05) this.bumped += dt;
    }
    if (mag <= 0.05) this.bumped = 0;
    this.walls = this.walls.filter((w) => this.clock - w.t < 6);
    this.lat = nlat;
    this.lon = nlon;

    // ---- up and down: walk up gentle rises, fall off edges, jump
    if (input.jump && !this.airborne && this.wind <= 0) {
      // (Test3 bends its knees for a moment first.)
      if (MOVES) this.wind = WIND;
      else {
        this.vy = 3.6;
        this.airborne = true;
      }
    }
    if (this.wind > 0 && MOVES) {
      this.wind -= dt;
      if (this.wind <= 0) {
        this.vy = 3.6;
        this.airborne = this.jumped = true;
      }
    }
    this.give = Math.max(0, this.give - dt * 3.2);
    if (this.airborne || this.groundTarget < this.h - 0.4) {
      this.airborne = true;
      this.vy -= GRAVITY * dt;
      this.h += this.vy * dt;
      if (this.h <= this.groundTarget) {
        this.h = this.groundTarget;
        this.give = clamp(-this.vy / 4, 0.25, 1);
        this.vy = 0;
        this.airborne = this.jumped = false;
      }
    } else {
      // Smoothly onto the measured ground (readings come a few times a second).
      this.h += (this.groundTarget - this.h) * (1 - Math.exp(-dt * 10));
    }
    this.ground = this.groundTarget;

    // ---- facing
    if (this.view === "first") this.heading = this.yaw;
    else if (moving > 0.3) {
      const want = Math.atan2(this.vel.e, this.vel.n) / DEG;
      const d = ((want - this.heading + 540) % 360) - 180;
      this.heading = (this.heading + d * (1 - Math.exp(-dt * 10)) + 360) % 360;
    }

    // ---- limbs
    this.stride = moving;
    this.phase += (moving * dt) / ((MOVES?.step(moving / this.scale) ?? 0.62) * this.scale) * Math.PI;
    this.duck = 0;
    if (MOVES && (this.airborne || this.wind > 0 || this.give > 0)) {
      const to = MOVES.jump({ vy: this.jumped ? this.vy : Math.min(this.vy, -2.4), speed: moving, phase: this.phase, give: this.airborne ? 0 : this.give, crouch: this.wind > 0 ? 1 - this.wind / WIND : 0 });
      return this.pose(this.lastPose ? blendPose(this.lastPose, to, 1 - Math.exp(-dt * 20)) : to);
    }
    const headPitch = this.view === "third" ? -this.pitch * 0.25 * DEG : 0;
    if (!MOVES) return this.pose(standPose({ speed: moving, phase: this.phase, airborne: this.airborne, headPitch }));
    const go = MOVES.gait({ speed: moving / this.scale, phase: this.phase, headPitch });
    this.rise = -go.drop * this.scale;
    this.pose(go);
  }

  /** A measured ground height ahead: walk onto it, or remember it as a wall if it's too high. */
  private reading(at: LatLon, g: number | undefined): void {
    this.lastProbe = g;
    if (g === undefined || !Number.isFinite(g)) return;
    if (g - this.ground > STEP && !this.airborne) {
      if (!this.walls.some((w) => Math.abs(w.lat - at.lat) < 2e-6 && Math.abs(w.lon - at.lon) < 2e-6)) this.walls.push({ lat: at.lat, lon: at.lon, t: this.clock });
      if (this.walls.length > 12) this.walls.shift();
      return;
    }
    this.groundTarget = g;
  }

  // ------------------------------------------------------------------ camera

  /** First person. Test3: looking down the view widens a little (eyes see further down than a screen
   *  shows), so your own chest, legs and feet come into it. */
  private firstFov(): number {
    const t = MOVES ? clamp((-this.pitch - 25) / 40, 0, 1) : 0;
    return 72 + 16 * t * t * (3 - 2 * t);
  }

  /** Put the camera at the eyes (first person) or over the shoulder (third). */
  updateCamera(): void {
    const cam = this.world.engine.camera;
    cam.fov = 2 * Math.atan(Math.tan(((this.view === "first" ? this.firstFov() : 62) * DEG) / 2) / this.zoom);
    if (cam.near !== 0.05) cam.near = 0.05;
    this.camYaw = null;
    if (this.actor) this.actor.headShown = this.view !== "first";
    if (this.inside) return this.cabinCamera();
    if (this.view === "first") {
      const hr = this.heading * DEG;
      const fwd = EYE_IN_HEAD[2] * this.scale;
      const eye = this.offset(Math.sin(hr) * fwd, Math.cos(hr) * fwd, this.h + this.eyeHeight + this.bob());
      cam.setViewHpr(eye, this.yaw * DEG, this.pitch * DEG, 0);
      return;
    }
    const back = 3.4 * this.scale + 0.6;
    const el = clamp(this.pitch, -60, 50);
    const yr = this.yaw * DEG;
    const horiz = back * Math.cos(-el * DEG * 0.8 + 0.25);
    const up = this.eyeHeight * 0.95 + back * Math.sin(-el * DEG * 0.8 + 0.25);
    let camH = Math.max(this.ground + 0.35, this.h + up);
    // Under a high wing (the Cessna's): keep the camera below it rather than inside it.
    const p = this.playne, w = p?.wing;
    if (p && w && this.h + this.eyeHeight < p.alt + w.y + 0.3) {
      const cLat = this.lat - (Math.cos(yr) * horiz) / M_PER_DEG;
      const cLon = this.lon - (Math.sin(yr) * horiz) / (M_PER_DEG * Math.cos(this.lat * DEG));
      const me = this.toPlayne(this.lat, this.lon), cam = this.toPlayne(cLat, cLon);
      const under = (q: { x: number; z: number }) => Math.abs(q.x) < w.half + 0.4 && q.z > w.z0 - 0.5 && q.z < w.z1 + 0.5;
      if (under(cam) || under(me)) camH = Math.min(camH, p.alt + w.y - 0.15);
    }
    const eye = this.offset(-Math.sin(yr) * horiz, -Math.cos(yr) * horiz, camH);
    const target = this.offset(0, 0, this.h + this.eyeHeight * 0.92);
    const dir = Cartesian3.normalize(Cartesian3.subtract(target, eye, new Cartesian3()), new Cartesian3());
    const upGeo = Cartesian3.normalize(eye, new Cartesian3());
    const right = Cartesian3.normalize(Cartesian3.cross(dir, upGeo, new Cartesian3()), new Cartesian3());
    const camUp = Cartesian3.cross(right, dir, new Cartesian3());
    cam.setView(eye, dir, camUp);
  }

  /**
   * Sitting as a passenger, outside view: the camera circles the whole playne (drag to go round
   * it, up and down); the horizon stays level however the playne banks.
   */
  private orbitCamera(frame: Matrix4): void {
    const p = this.playne!;
    const mid = (p.zMin + p.zMax) / 2;
    const center = Matrix4.multiplyByPoint(frame, toModel([0, 1.2, mid]), new Cartesian3());
    const ahead = Matrix4.multiplyByPoint(frame, toModel([0, 1.2, mid + 10]), new Cartesian3());
    const enu = Transforms.eastNorthUpToFixedFrame(center);
    const toLocal = Matrix4.inverseTransformation(enu, new Matrix4());
    const f = Matrix4.multiplyByPoint(toLocal, ahead, new Cartesian3());
    const heading = Math.atan2(f.x, f.y);
    const dist = Math.max(11, (p.zMax - p.zMin) * 1.9);
    const az = heading + this.orbit.yaw * DEG;
    const el = clamp(14 - this.orbit.pitch, -4, 80) * DEG;
    const local = new Cartesian3(-Math.sin(az) * Math.cos(el) * dist, -Math.cos(az) * Math.cos(el) * dist, Math.sin(el) * dist);
    const eye = Matrix4.multiplyByPoint(enu, local, new Cartesian3());
    const dir = Cartesian3.normalize(Cartesian3.subtract(center, eye, new Cartesian3()), new Cartesian3());
    const upGeo = Cartesian3.normalize(eye, new Cartesian3());
    const right = Cartesian3.normalize(Cartesian3.cross(dir, upGeo, new Cartesian3()), new Cartesian3());
    const up = Cartesian3.cross(right, dir, new Cartesian3());
    this.world.engine.camera.setView(eye, dir, up);
  }

  /** Inside: the camera rides with the playne (its frame), at your eyes or just behind you. */
  private cabinCamera(): void {
    const frame = this.link?.frame();
    if (!frame) return;
    if (this.orbiting) return this.orbitCamera(frame);
    this.neck();
    const yr = this.yaw * DEG, pr = this.pitch * DEG;
    // Look direction and its up, in the playne's frame (x left, y up, z forward).
    const dir: V3 = [-Math.sin(yr) * Math.cos(pr), Math.sin(pr), Math.cos(yr) * Math.cos(pr)];
    const right: V3 = [-Math.cos(yr), 0, -Math.sin(yr)];
    const up: V3 = [right[1] * dir[2] - right[2] * dir[1], right[2] * dir[0] - right[0] * dir[2], right[0] * dir[1] - right[1] * dir[0]];
    let eye: V3;
    if (this.where === "seat" && this.seat) eye = seatedEye(this.seat, this.scale, this.look.hat);
    else if (this.fig) eye = [this.fig.eye[0], Math.min(this.fig.eye[1], this.local[1] + this.headroom - 0.1), this.fig.eye[2]];
    else {
      const hr = this.heading * DEG;
      const f = EYE_IN_HEAD[2] * this.scale;
      const eh = Math.min(this.eyeHeight - this.duck, this.headroom - 0.12);
      eye = [this.local[0] - Math.sin(hr) * f, this.local[1] + Math.max(0.6, eh), this.local[2] + Math.cos(hr) * f];
    }
    if (this.view === "third") {
      const cabin = this.link?.cabin;
      if (!cabin?.floors?.length) {
        // A small cabin you can't stand up in (the Cessna): watch from outside, by the door.
        const out = cabin?.door.outside ?? [1.2, 0];
        const cam: V3 = [out[0] + (out[0] < 0 ? -2.4 : 2.4), 1.9, out[1] - 1.2];
        const d: V3 = [eye[0] - cam[0], eye[1] - 0.25 - cam[1], eye[2] - cam[2]];
        const n = Math.hypot(...d);
        dir[0] = d[0] / n;
        dir[1] = d[1] / n;
        dir[2] = d[2] / n;
        // up = world-ish up, made square to the view.
        const ux = -dir[1] * dir[0], uy = 1 - dir[1] * dir[1], uz = -dir[1] * dir[2];
        const un = Math.hypot(ux, uy, uz);
        up[0] = ux / un;
        up[1] = uy / un;
        up[2] = uz / un;
        eye = cam;
      } else if (MOVES) {
        const st = cabin.stairs, onSteps = !!st && this.local[0] >= 0.5 && this.local[2] > st.z[0] - 0.4 && this.local[2] < st.z[1] + 0.4;
        eye = onSteps && this.where === "cabin" ? this.stepsCamera(eye, dir, up) : this.aisleCamera(eye, dir, up);
      } else {
        // Just behind your head, kept inside the cabin (it's small) and under its ceiling.
        const b = this.cabinBox();
        const back = 1.3;
        const cx = clamp(eye[0] - dir[0] * back, b.x0, b.x1), cz = clamp(eye[2] - dir[2] * back, b.z0, b.z1);
        const ceil = this.floorAt(cx, cz)?.ceil ?? b.top;
        const head = eye;
        eye = [cx, Math.min(eye[1] + 0.12 - dir[1] * back, ceil - 0.12, b.top), cz];
        // Squeezed up against your own head (a wall right behind you): hide it rather than
        // look out from inside it.
        if (this.actor && Math.hypot(eye[0] - head[0], eye[1] - head[1], eye[2] - head[2]) < 0.4 * this.scale) this.actor.headShown = false;
      }
    }
    const pos = Matrix4.multiplyByPoint(frame, toModel(eye), new Cartesian3());
    const wdir = Cartesian3.normalize(Matrix4.multiplyByPointAsVector(frame, toModel(dir), new Cartesian3()), new Cartesian3());
    const wup = Cartesian3.normalize(Matrix4.multiplyByPointAsVector(frame, toModel(up), new Cartesian3()), new Cartesian3());
    this.world.engine.camera.setView(pos, wdir, wup);
  }

  /**
   * Test3, inside a cabin: far enough back to see your whole body, looking at your middle. The
   * cabin is narrow, so the camera stays in the aisle, behind or in front of you, and never goes
   * into a wall or a seat: near the end of the cabin it comes closer (over the cockpit seats at
   * the front), or looks from your other side. (It used to stand beyond the wall with everything
   * on its side of it left out: the last seats rolled up as you walked by them, 25 Dec.)
   */
  private aisleCamera(eye: V3, dir: V3, up: V3): V3 {
    const cabin = this.link!.cabin!, fl = cabin.floors!, yr = this.yaw * DEG, c = Math.cos(yr);
    const open = Math.max(...fl.filter((f) => !f[6]).map((f) => Math.min(-f[0], f[1])), 0.1); // half the aisle's width
    // In a seat, or on the way into or out of one: from its front, or its back would hide you.
    const seated = (this.where === "move" || this.where === "seat") && !!this.seat && this.seat.kind !== "pilot" && this.seat.kind !== "copilot";
    const front = seated && this.where === "move" ? Math.cos(this.seat!.facing * DEG) : 0, face = seated && this.where === "seat" ? -1 : 1;
    if (Math.abs(front) > 0.5) this.camEnd = -Math.sign(front);
    else if (Math.abs(c) > 0.26) this.camEnd = face * Math.sign(c);
    const full = seated && open < 0.3 ? 1.15 : 2.1; // (the small jets' seats face each other: from between them)
    // How far the camera can go each way: the cabin's end, or as far as the pilots' heads.
    const crew = cabin.seats.find((q) => q.kind === "pilot")?.hip[2] ?? -Infinity;
    const z0 = Math.min(...fl.map((f) => f[2])) + 0.02, z1 = Math.max(...fl.map((f) => f[3]), crew + 0.05);
    const room = (end: number) => (end > 0 ? eye[2] - z0 : z1 - eye[2]);
    if (room(this.camEnd) < (this.camTurned ? 0.85 : 0.6) && room(-this.camEnd) > 1.1) {
      this.camTurned = true;
      this.camEnd = -this.camEnd;
    } else this.camTurned = false;
    const back = clamp(room(this.camEnd), 0.55, full);
    // To the side only as far as there is aisle: past that a headrest gets in the way.
    const half = eye[2] - this.camEnd * back > crew - 0.75 ? 0.06 : clamp(open, 0.1, 0.5);
    let side = clamp(eye[0] + face * Math.sin(yr) * full, -half, half);
    const z = eye[2] - this.camEnd * Math.sqrt(back * back - Math.min(back - 0.5, Math.abs(side - eye[0]) * 0.8) ** 2);
    // Where the way through is off to one side (past a bed, a table for four), the camera goes that way too.
    const lane = [-0.4, -0.2, 0, 0.2, 0.4].map((d) => fl.find((f) => f[6] !== 2 && z + d >= f[2] && z + d <= f[3] && f[3] - f[2] > 0.2)).filter((f) => !!f);
    if (lane.some((f) => Math.abs(f[0] + f[1]) > 0.24)) {
      const mean = (k: 0 | 1) => lane.reduce((t, f) => t + f[k], 0) / lane.length;
      side = clamp(side, mean(0) - 0.08, mean(1) + 0.08);
    }
    const over = fl.filter((f) => f[6] !== 2 && f[2] < Math.max(z, eye[2]) && f[3] > Math.min(z, eye[2])).map((f) => f[5]);
    const ceil = Math.min(...over, this.floorAt(this.local[0], this.local[2])?.ceil ?? Infinity, this.cabinBox().top + 0.08);
    // (Close up, look less far down and with a wider view, so there's still most of you in it.)
    const near = clamp((1.6 - back) / 0.9, 0, 1);
    const at: V3 = [eye[0], eye[1] - (full < 2 ? 0.2 : 0.5 - 0.2 * near) * this.scale, eye[2]];
    const y = clamp(eye[1] + 0.1 - Math.sin(this.pitch * DEG) * back * 0.8, this.local[1] + 0.3, ceil - 0.2);
    this.lookAt([side, y, z], at, dir, up, 72 + 14 * near);
    return [side, y, z];
  }

  /** The camera is at your other side, there being no room for it behind you. */
  private camTurned = false;

  /** The same in the doorway and on the steps: from outside as you come in, from the aisle as you go out. */
  private stepsCamera(eye: V3, dir: V3, up: V3): V3 {
    const full = 2.3, sy = Math.sin(this.yaw * DEG), sh = Math.sin(this.heading * DEG);
    if (Math.abs(sy) > 0.5) this.stepEnd = Math.sign(sy);
    else if (Math.abs(sh) > 0.5) this.stepEnd = Math.sign(sh);
    const at: V3 = [eye[0], eye[1] - 0.45 * this.scale, eye[2]];
    // (No further in than the aisle: past it are the seats and the far wall.)
    const x = Math.max(eye[0] + this.stepEnd * full, -0.1), back = Math.abs(x - eye[0]), near = clamp((1.6 - back) / 0.9, 0, 1);
    const inside = x < 1.1, high = eye[1] + 0.15 - Math.sin(this.pitch * DEG) * back * 0.8;
    // (From inside, look down over the sill as they go down the steps.)
    const floor = this.floorAt(0, eye[2])?.y ?? this.local[1];
    const y = inside ? Math.max(at[1] + 0.05, Math.min(floor + 1.35, eye[1] + 0.9)) : Math.max(this.local[1] + 0.3, high, 0.4);
    const pos: V3 = [x, y, eye[2] - clamp(Math.cos(this.yaw * DEG) * back, inside ? 0 : -0.7, inside ? 0 : 0.7)];
    this.lookAt(pos, at, dir, up, 72 + 14 * near);
    return pos;
  }

  /** Point the camera (dir and up, changed in place) from one spot at another; what's in the way of "forward" follows. */
  private lookAt(from: V3, at: V3, dir: V3, up: V3, fov = 72): void {
    const d: V3 = [at[0] - from[0], at[1] - from[1], at[2] - from[2]], n = Math.hypot(...d);
    for (const i of [0, 1, 2]) dir[i] = d[i] / n;
    const ux = -dir[1] * dir[0], uy = 1 - dir[1] * dir[1], uz = -dir[1] * dir[2], un = Math.hypot(ux, uy, uz);
    up[0] = ux / un;
    up[1] = uy / un;
    up[2] = uz / un;
    this.camYaw = (Math.atan2(-dir[0], dir[2]) / DEG + 360) % 360;
    this.world.engine.camera.fov = fov * DEG;
  }

  /**
   * Where the over-the-shoulder camera may go inside: the cabin's length and height, and a
   * little less than its width (seats and windows sit at the sides). In the doorway or on the
   * steps, out through the door too.
   */
  private cabinBox(): { x0: number; x1: number; z0: number; z1: number; top: number } {
    const fl = this.link?.cabin?.floors ?? [];
    if (!fl.length) return { x0: -9, x1: 9, z0: -99, z1: 99, top: 99 };
    const out = this.local[0] > 0.5;
    return {
      x0: -0.58,
      x1: out ? 3 : 0.58,
      z0: Math.min(...fl.map((f) => f[2])),
      z1: Math.max(...fl.map((f) => f[3])),
      top: out ? 99 : Math.max(...fl.map((f) => f[5])) - 0.08,
    };
  }

  /** Where the camera is (for scenery and clouds). */
  get position(): LatLon & { height: number } {
    if (this.inside) {
      const frame = this.link?.frame();
      if (frame) {
        const c = Cartographic.fromCartesian(Matrix4.multiplyByPoint(frame, toModel([this.local[0], this.local[1] + 1.5, this.local[2]]), new Cartesian3()));
        if (c) return { lat: c.latitude / DEG, lon: c.longitude / DEG, height: c.height };
      }
    }
    return { lat: this.lat, lon: this.lon, height: this.h + this.eyeHeight };
  }

  destroy(): void {
    this.destroyed = true;
    this.actor?.destroy();
    this.actor = null;
  }

  // ------------------------------------------------------------------ helpers

  private pose(p: Pose): void {
    if (MOVES && this.mixT > 0) {
      // Changing from one way of moving to another: over about a fifth of a second.
      this.mixT = Math.max(0, this.mixT - 0.09);
      if (this.lastPose) p = blendPose(p, this.lastPose, this.mixT);
    }
    this.lastPose = p;
    this.show(p);
  }

  /** The body as drawn now, for friends to see (Test3; null in a seat, which they know). */
  body(): Body | null {
    if (!MOVES || !this.lastPose || this.where === "seat") return null;
    if (this.inside) return this.fig ? { inside: true, root: this.fig.root, yaw: this.fig.yaw, scale: this.fig.scale, pose: this.lastPose } : null;
    return { inside: false, root: [0, this.lift(), 0], yaw: this.heading, scale: this.scale, pose: this.lastPose };
  }

  private show(p: Pose): void {
    this.actor?.setPose(p);
  }

  /** How far the drawn body is lifted at each step (Test3's own stride has it already). */
  private lift(): number {
    return this.airborne || MOVES ? 0 : this.bob() * 0.6;
  }

  private bob(): number {
    if (this.airborne || this.stride < 0.2) return 0;
    if (MOVES) return this.rise * 0.7;
    return Math.abs(Math.sin(this.phase)) * 0.025 * Math.min(1, this.stride / WALK);
  }

  private offset(de: number, dn: number, h: number): Cartesian3 {
    return Cartesian3.fromDegrees(this.lon + de / (M_PER_DEG * Math.cos(this.lat * DEG)), this.lat + dn / M_PER_DEG, h);
  }

  private place(): void {
    const a = this.actor;
    if (!a?.model) return;
    if (this.inside) {
      const frame = this.link?.frame();
      if (!frame) return;
      if (this.fig && this.where !== "seat") {
        const m = localMatrix(this.fig.root, this.fig.yaw), k = this.fig.scale / this.scale;
        if (Math.abs(k - 1) > 1e-4) Matrix4.multiplyByUniformScale(m, k, m);
        a.setMatrix(Matrix4.multiply(frame, m, new Matrix4()));
        return;
      }
      const local = this.where === "seat" && this.seat ? seatMatrix(this.seat, this.scale, this.look.hat) : localMatrix(this.local, this.heading + (this.where === "cabin" ? this.crab * 75 : 0));
      // (Moving into a low seat, shrink as you sit, like seatMatrix does.)
      if (this.where === "move" && this.seat && this.move) {
        const k = 1 + (seatFit(this.seat, this.scale, this.look.hat) - 1) * this.moveSit;
        if (k < 1) Matrix4.multiplyByUniformScale(local, k, local);
      }
      a.setMatrix(Matrix4.multiply(frame, local, new Matrix4()));
      return;
    }
    a.setMatrix(frameMatrix({ lat: this.lat, lon: this.lon }, this.h + this.lift(), this.heading, 0, 0, 1));
  }

  /** Your feet in the playne's frame (outside: from latitude and longitude, on its ground level). */
  private toLocal3(): V3 {
    if (this.inside || !this.playne) return [...this.local];
    const q = this.toPlayne(this.lat, this.lon);
    return [q.x, this.h - this.playne.alt, q.z];
  }

  /** Which way (right of the nose) faces from your feet toward a playne-frame point. */
  private facingTo(p: V3): number {
    const q = this.toLocal3();
    return Math.atan2(-(p[0] - q[0]), p[2] - q[2]) / DEG;
  }

  /** Position relative to the playne: x to its left, z toward its nose (metres). */
  private toPlayne(lat: number, lon: number, p: ParkedPlayne = this.playne!): { x: number; z: number } {
    const dn = (lat - p.lat) * M_PER_DEG;
    const de = (lon - p.lon) * M_PER_DEG * Math.cos(p.lat * DEG);
    const hr = p.heading * DEG;
    const z = de * Math.sin(hr) + dn * Math.cos(hr);
    const right = de * Math.cos(hr) - dn * Math.sin(hr);
    return { x: -right, z };
  }

  private fromPlayne(x: number, z: number, p: ParkedPlayne = this.playne!): LatLon {
    const hr = p.heading * DEG;
    const right = -x;
    const de = z * Math.sin(hr) + right * Math.cos(hr);
    const dn = z * Math.cos(hr) - right * Math.sin(hr);
    return { lat: p.lat + dn / M_PER_DEG, lon: p.lon + de / (M_PER_DEG * Math.cos(p.lat * DEG)) };
  }

  /** Keep out of the fuselage (a rounded tube along the playne, plus your own size). */
  private pushOutOfPlayne(lat: number, lon: number, p: ParkedPlayne): LatLon {
    // High above it (on a roof, a hill) or well below: no contact.
    if (this.h > p.alt + p.radius * 2 + 1.5 || this.h + this.eyeHeight < p.alt - 0.5) return { lat, lon };
    const q = this.toPlayne(lat, lon, p);
    // The Chinook's lowered ramp: its tail end is open, so you can walk up to the ramp's foot.
    const ramp = p === this.playne ? this.link?.cabin?.ramp : undefined;
    if (ramp && this.link!.door() > 0.97 && q.z < p.zMin && q.x >= ramp.x[0] - 0.3 && q.x <= ramp.x[1] + 0.3) return { lat, lon };
    const w = p.low, own = 0.24 * this.scale;
    if (w && Math.abs(q.x) < w.half + own && q.z > w.z0 - own && q.z < w.z1 + own) {
      // Out the nearest way: behind them, ahead of them, or past the tip.
      const back = q.z - (w.z0 - own), front = w.z1 + own - q.z, tip = w.half + own - Math.abs(q.x);
      if (tip <= back && tip <= front) return this.fromPlayne(Math.sign(q.x) * (w.half + own), q.z, p);
      return this.fromPlayne(q.x, back < front ? w.z0 - own : w.z1 + own, p);
    }
    const z = clamp(q.z, p.zMin, p.zMax);
    const r = p.radius + 0.28 * this.scale;
    const d = Math.hypot(q.x, q.z - z);
    if (d >= r) return { lat, lon };
    const nx = d > 1e-3 ? q.x / d : 1;
    const nz = d > 1e-3 ? (q.z - z) / d : 0;
    return this.fromPlayne(nx * r, z + nz * r, p);
  }
}
