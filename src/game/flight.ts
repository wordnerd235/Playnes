// One flight: a charter (takeoff -> hoops -> above-the-clouds cruise -> approach -> landing)
// or a Flight School lesson built from the same pieces. Drives physics, the co-pilot,
// prompts, hoops, camera, scoring and the 3D models.

import { noseOf, trackOf, type StuntEvent } from "../sim/biplane.ts";
import { figure, type FigureId } from "../sim/figures.ts";
import { StuntFlight, type ShowResult } from "./stuntFlight.ts";
import type { StuntDone } from "./stunts.ts";
import { asset } from "../assets.ts";
import { Cartesian3, Color, Matrix4, Transforms } from "cesium";
import type { CloudLayer, EngineModel, EnginePoint, FlatShapes, PointSet } from "../engine/types.ts";
import { AIRCRAFT, CHINOOK_PERF, isHelicopter, type AircraftDef } from "../data/aircraft.ts";
import { NACELLE_STEPS, nacelleOf, nacelleSpeed, stepTilt } from "../sim/tiltrotor.ts";
import { heliVelocity, stepHeli } from "../sim/heli.ts";
import { nearestIndex, offRoute, planRoute, turnsFor, type RoutePlan, type Turns } from "../sim/route.ts";
import { SkyGuide } from "./skyGuide.ts";
import { geoid } from "../data/geoid.ts";
import { aimAt, approachLength, cruiseHeight, hillsAround, NO_HILLS, planApproach, planDeparture, type ApproachPlan, type DeparturePlan, type Hills } from "./flightPlan.ts";
import { landmarkHeight } from "../data/landmarks.ts";
import { AIRPORTS, airportByCode, areaAt, LANDMARKS, type Airport, type Landmark, type RunwayEnd } from "../data/airports.ts";
import { LINES, tpl, type Line, type Passenger } from "../data/lines.ts";
import type { Audio } from "../audio/audio.ts";
import type { Controls, ControlEvent } from "../input/controls.ts";
import { pad } from "../input/pad.ts";
import type { LiveScreens, Port, ScreenData } from "../next/screens/index.ts";
import { BLACKBIRD_BURNER } from "../sim/blackbird.ts";
import { computeCommands, createMemory, REAL_CONTROLS, type Guidance, tightestBank } from "../sim/assist.ts";
import { groundVelocity, gust, pickWind, windCorrection, windVector, type Wind, type WindSetting } from "../sim/wind.ts";
import {
  alongTrack,
  angleDiff,
  bearing,
  clamp,
  crossTrack,
  DEG,
  destination,
  distance,
  FT,
  interpolate,
  KT,
  metersPerDegree,
  NM,
  type LatLon,
} from "../sim/geo.ts";
import { hoopGuidance, sTurnCourse } from "../sim/course.ts";
import { agreedOffset } from "./groundOffset.ts";
import { fixKnown, plausibleRunwayHeight, REVEAL_M, startHeight, strikeCrashes, touchdownKind, type GroundRead } from "./ground.ts";
import { Cockpit, PassengerWindow } from "../ui/cockpit.ts";
import { HudGlass } from "../ui/hudGlass.ts";
import { airTempC, BURNER_LEVER, createState, densityRatio, indicated, perfFor, speedOfSound, setAirTemp, stallSpeed, step, warmAirRatio, type AirTemp, type Commands, type FlightState, type Perf } from "../sim/physics.ts";
import type { Hud, HudData, Prompt } from "../ui/hud.ts";
import { gfxOn } from "../world/safety.ts";
import type { World } from "../world/world.ts";
import { frameMatrix, PlaneView, type CameraMode } from "./planeView.ts";
import { Walker, type ParkedPlayne, type PlayneLink } from "../avatar/walker.ts";
import { RIGS } from "../data/rigs.ts";
import { BUTTONS, SAYINGS, type CtlMsg, type NetButton, type NetHud, type NetInput, type NetSession, type NetState, type PilotSettings } from "../net/session.ts";
import { chat } from "../ui/chat.ts";
import { packBody } from "../net/body.ts";
import { FriendsView } from "../net/friends.ts";
import { loadLook } from "../avatar/look.ts";
import { playneFootprint, type Footprint } from "../avatar/footprint.ts";
import { WalkPad } from "../ui/walkPad.ts";
import { makeRunway, onPavedRunway, onRunwayArea, runwayCoords, runwayHeight, runwayPoint, type RunwayInUse } from "./runway.ts";
import { endPaint } from "./runwayPaint.ts";

/** Instruction lines the co-pilot keeps to itself on a solo charter. */
const SOLO_QUIET = new Set<Line>([
  LINES.lineup, LINES.radioPrompt, LINES.throttleUp, LINES.throttleHelp, LINES.airspeedAlive, LINES.eightyKnots,
  LINES.rotate, LINES.rotateHelp, LINES.positiveRate, LINES.gearHelp, LINES.gearUpGood, LINES.hoops,
  LINES.steerLeft, LINES.steerRight, LINES.approach, LINES.gearDownPrompt, LINES.gearDownGood, LINES.gearDownHelp,
  LINES.flapsPrompt, LINES.flapsGood, LINES.flapsHelp, LINES.papi, LINES.flare, LINES.brakes, LINES.flapsUp,
  LINES.tooFast, LINES.tooFastBrakes, LINES.tooFastFlaps, LINES.flapsRelief, LINES.reversers, LINES.brakesOn,
  LINES.descend, LINES.intoClouds,
]);

/** Free Flight with the co-pilot's tips off: these instructions stay unsaid (events, rewards,
 *  landings and fun facts are still spoken). */
const FREE_QUIET = new Set<Line>([
  ...SOLO_QUIET, LINES.freeIntro, LINES.pullToTakeoff, LINES.mapAutopilot, LINES.landingHelp, LINES.routeCleared,
  LINES.heliLiftoff, LINES.blackbirdLevel, LINES.blackbirdClimb, LINES.blackbirdDown,
]);

/** Why it was a crash, on the card afterwards. */
const WHEELS_UP = "The wheels were still up.";

/** Runway surfaces sit this far above the runway's slope (so wheels sit on the paint). */
const RUNWAY_LIFT = 0.12;

const RUNWAY_ASPHALT = Color.fromCssColorString("#44484f");
const RUNWAY_PAINT = Color.fromCssColorString("#f4f4f0");
/** Worn white, as bright as the photos show it. */
const PHOTO_PAINT = Color.fromCssColorString("#e9e9e4");

export type LessonId = "l2" | "l3" | "l4" | "l5" | "l6" | "l7";

export type Mission =
  | { kind: "charter"; from: string; to: string; passenger: Passenger }
  | { kind: "lesson"; lesson: LessonId; airport: string }
  | { kind: "sandbox"; airport: string; resume?: FreeSnapshot };

/** A saved Free Flight, so the player can leave to the menu and come back later. */
export interface FreeSnapshot {
  v: 1;
  aircraft: string;
  airport: string;
  worldKind: string;
  /** Runway height at `airport` in the world it was saved in (to re-anchor heights in another world). */
  refHeight: number;
  lat: number;
  lon: number;
  alt: number;
  heading: number;
  pitch: number;
  bank: number;
  gamma: number;
  speed: number;
  vs: number;
  throttle: number;
  flaps: number;
  gearDown: boolean;
  onGround: boolean;
  navTarget: string | null;
  landedAt: string | null;
  /** Airport this Free Flight trip took off from. */
  from?: string | null;
  savedAt: number;
}

export interface FlightResult {
  mission: Mission;
  completed: boolean;
  stars: number;
  landing: "butter" | "smooth" | "firm" | null;
  sinkFpm: number | null;
  centerline: boolean;
  zone: boolean;
  distanceNm: number;
  /** Hoops flown through, and hoops judged (passed or missed). */
  hoopsPassed: number;
  hoopsTotal: number;
}

type Phase =
  | "loading"
  | "lineup"
  | "roll"
  | "climb"
  | "toCruise"
  | "cruise"
  | "toApproach"
  | "approach"
  | "rollout"
  | "l2go"
  | "l2slow"
  | "l2brake"
  | "l4"
  | "l6"
  | "l7up"
  | "free"
  | "crashed"
  | "done";

interface Hoop {
  pos: LatLon;
  alt: number;
  heading: number;
  pitch: number;
  radius: number;
  model: EngineModel | null;
  state: "ahead" | "passed" | "missed";
}

interface TimedPrompt {
  prompt: Prompt;
  started: number;
  timeout: number;
  help: () => void;
  done: () => boolean;
}

export interface FlightDeps {
  world: World;
  audio: Audio;
  controls: Controls;
  hud: Hud;
  aircraft: AircraftDef;
  assistLevel: number;
  /** Free Flight only: crashing allowed. */
  crashes: boolean;
  /** Free Flight only: the lever picks a speed and the co-pilot works the power. */
  autoSpeed: boolean;
  /** Charter to an airport landed at before: no rings, tips or co-pilot assistance (silent last-resort help only). */
  solo?: boolean;
  /** Free Flight: co-pilot helps with landings and takeoffs (glide path, flare, centreline, speedbrakes). */
  freeHelp?: boolean;
  /** Free Flight: real controls (the stick sets roll and pitch rates; grown-up setting). */
  realControls?: boolean;
  /** Free Flight: real stalls (grown-up setting; playnes without fly-by-wire protection). */
  realStalls?: boolean;
  /** Free Flight wind (grown-up setting). */
  wind?: WindSetting;
  /** Free Flight: realistic details (grown-up setting). */
  realism?: boolean;
  /** Playnes take a moment to start and stop tilting and pulling up (grown-up setting). */
  heavy?: boolean;
  /** The Chinook's air cushion, extra lift when moving and sinking into its own downwash (grown-up setting). */
  rotorAir?: boolean;
  /** Free Flight: wheels left up come down by themselves just before the ground. */
  autoGear?: boolean;
  /** Free Flight: a cold, normal or hot day. */
  airTemp?: AirTemp;
  /** Free Flight: the co-pilot gives tips (spoken instructions, flashing hints on the controls). */
  freeTips?: boolean;
  /** Free Flight: never landed at this airport in Free Flight yet (shows the sky guide line on the way). */
  firstLanding?: (code: string) => boolean;
  /** The stunt biplane's smoke: which colour (src/game/smoke.ts SMOKES). */
  smokeColor?: number;
  /** Free Flight: start outside, standing beside the playne (walk to the door to climb in). */
  walkStart?: boolean;
  /** The Blackbird: start cruising at 80,000 feet instead of on the runway. */
  highStart?: boolean;
  /** Flying with friends (Free Flight): the group, if you're in one. */
  net?: NetSession | null;
  /** Flying with friends: start this many places further along the runway (so playnes don't overlap). */
  spawnSlot?: number;
  /** Flying with friends: false = this start isn't a new pick of the group's airport (joining a friend). */
  announceWhere?: boolean;
}

export interface FreeLanding {
  airport: Airport;
  stars: number;
  landing: "butter" | "smooth" | "firm";
  /** Where this trip took off (null if from a field or started in the air). */
  from: Airport | null;
  /** Straight-line distance from `from` to `airport`, nautical miles. */
  distanceNm: number;
}

const GLIDE = 3 * DEG;
/** Landmarks already flown past (new ones first on the next charter). */
const seenLandmarks = new Set<string>();
/** Speed past a landmark, m/s. */
const FLYBY_SPEED = 85;

/**
 * Free Flight's "Start outside your playne": where you stand (playne frame) and which way you
 * face from its nose, degrees. A few steps back from the door, on its far side from the playne,
 * looking at it: right at the door you started with your nose against it, where its steps come
 * down (owner, 22 Dec 2026). Further from a big playne, so you can see it.
 */
export function standOff(door: readonly number[], length: number, behind = false): { x: number; z: number; turn: number } {
  const [x, z] = door, out = clamp(2 + length * 0.12, 3.2, 6);
  // A door at the back (the Chinook's ramp): behind it, looking up the ramp.
  if (Math.abs(x) < 0.5) return { x, z: z - out - 1, turn: 0 };
  // Two wings in front of the door (the stunt biplane): behind them, looking at the cockpit.
  if (behind) return { x: x + 1.9, z: z - 2.1, turn: 42 };
  // At the side: out from it and towards the nose (clear of the wing), turned to the door.
  const side = Math.sign(x), ahead = out * 0.44;
  return { x: x + side * out, z: z + ahead, turn: side * (90 + Math.atan2(ahead, out) / DEG) };
}

/** Speed brakes stay in with the power lever above this, as on real jets. */
const SPEEDBRAKE_LEVER = 0.7;
/** The co-pilot only puts them out by itself with the power really pulled back: at 60-70% the pilot wants the speed (owner, 29 Dec 2026, F-16). */
const HELP_LEVER = 0.45;
const HIT_SOMETHING = "The playne flew into something standing higher than the ground around it.";

/** How far the camera swings towards a landmark a deg off the nose: it comes into view beside the playne, not hidden behind it. */
const besidePlayne = (a: number): number => Math.sign(a) * clamp(Math.abs(a) - 15, 0, 60);

export class FlightSession {
  onDone: (r: FlightResult) => void = () => {};
  paused = false;
  /** Simulation steps per frame (1 in the game; tests raise it to fast-forward). */
  timeScale = 1;
  private accum = 0;

  private d: FlightDeps;
  private ac: AircraftDef;
  private p: Perf;
  private s!: FlightState;
  private mem = createMemory();
  private phase: Phase = "loading";
  private phaseTime = 0;
  /** True once a Free Flight is up and running (lined up or flying). */
  get freeReady(): boolean {
    return this.phase === "free";
  }
  time = 0;
  private view: PlaneView;
  private cockpit: Cockpit;
  private hudGlass: HudGlass;
  private paxWindow: PassengerWindow;
  private lastCmd = { targetBank: 0, targetVs: 0 };
  private hoops: Hoop[] = [];
  private hoopIndex = 0;
  private hoopModels: EngineModel[] = [];
  private dep!: RunwayInUse;
  private arr: RunwayInUse | null = null;
  private clouds: CloudLayer;
  private timed: TimedPrompt | null = null;
  private said = new Set<string>();
  private unsub: () => void;
  /** The last ground reading under the playne (`known`: see ground.ts). */
  private groundCache = { h: 0, valid: false, known: false, frame: 0, lat: 0, lon: 0 };
  /** Google / ion runways: how far their measured surface sits from the published one, averaged
   *  (`known`: from known readings, or the runway's ends were measured). */
  private runwayOffset: { r: RunwayInUse | null; off: number; target: number; frame: number; eased: number; recent: number[]; known: boolean } = { r: null, off: 0, target: 0, frame: -1, eased: -1, recent: [], known: false };
  /** When the playne was last put somewhere new (start, respawn, joining a friend), flight time. */
  private placedAt = -100;
  /** The last touchdown or strike and the ground behind it (for the performance numbers). */
  private lastTouch = "";
  /** A start waiting for known ground under the playne (runway line-up, respawn): see holdGround. */
  private groundHold: { since: number; whiteout: boolean } | null = null;
  private frame = 0;
  /** Walking around as the avatar (null while in the seat). */
  private walker: Walker | null = null;
  /** Friends' playnes (flying with friends, Free Flight). */
  private friends: FriendsView | null = null;
  /** Watching a friend's playne (their id), the camera behind it. */
  private watching: string | null = null;
  private watchPrevMode: CameraMode | null = null;
  /** Walking up to (or riding in) a friend's playne: their id. */
  private guestOf: string | null = null;
  /** Riding in a friend's playne: their instruments (latest, and when they came). */
  private riderHud: { from: string; h: NetHud; at: number } | null = null;
  /** The instruments are on screen while riding (riderHudOff = hidden with the "Gauges" button). */
  private riderShown = false;
  private riderHudOff = false;
  /** When you last asked to fly a friend's playne. */
  private askedAt = -1e9;
  /** You're flying a friend's playne from its co-pilot seat: their id. */
  private flyingFor: string | null = null;
  /** A friend in your co-pilot seat is flying your playne: who, their latest controls, and your own settings to go back to. */
  private copilot: { id: string; input: NetInput; at: number; own: PilotSettings } | null = null;
  /** You offered the controls to this friend (waiting for their game to say yes). */
  private giving: { id: string; at: number } | null = null;
  /** A friend in your co-pilot seat asked to fly. */
  private flyAsk: { id: string; at: number } | null = null;
  private lastHudSent = 0;
  /** Your own parked playne, as the walker sees it. */
  private ownPark: ParkedPlayne | null = null;
  /** Friends' parked playnes (solid, and with doors to walk up to). */
  private friendPark = new Map<string, { ac: string; pk: ParkedPlayne }>();
  private footprints = new Map<string, Footprint | null>();
  /** Riding along: the host playne as last seen, and since when it's been missing (ms, 0 = not). */
  private lastHost: NetState | null = null;
  private hostLost = 0;
  /** Walking about the cabin in flight: the autopilot holds the playne (cleared on sitting back down). */
  private walkAutopilot = false;
  /** Getting out of a car-style door: climb out once it's open. */
  private climbOutPending = false;
  private walkPad: WalkPad | null = null;
  private walkStarting = false;
  private walkStartPending = false;
  private result: FlightResult;
  private destroyed = false;
  // cruise
  private cruise = {
    a: { lat: 0, lon: 0 } as LatLon,
    b: { lat: 0, lon: 0 } as LatLon,
    total: 1,
    progress: 0,
    duration: 120,
    dev: 0,
    offset: 0,
    altOffset: 0,
    alt: 0,
    cloudTop: 0,
    landmarks: [] as { lm: Landmark; at: number; shown: boolean }[],
    kt: 0,
  };
  private routeTotal = 1;
  private origin: LatLon;
  private approachStarts = 0;
  private papi: PointSet | null = null;
  private runwayLights = new Map<string, PointSet>();
  private lightsCheckedAt = -99;
  private lightSpots = new Map<PointSet, { at: LatLon; spots: { pt: EnginePoint; lat: number; lon: number; h: number }[]; placedAt: number }>();
  private papiLights: { light: EnginePoint; pos: LatLon; setting: number }[] = [];
  private runwayPrims: FlatShapes[] = [];
  // Free Flight
  onLanded: (l: FreeLanding) => void = () => {};
  /** The "?" button: show the interface tour. */
  onHelp: () => void = () => {};
  /** Free Flight: stopped safely on a runway after landing. */
  onArrived: (a: Airport) => void = () => {};
  /** Free Flight: stopped safely after an emergency landing in a field. `earned`: it counts
   *  for a reward (a real flight first, not a hop). */
  onFieldStop: (nearest: Airport, earned: boolean) => void = () => {};
  /** Free Flight: crashed (after a moment to see it). Offer to start again right here or at
   *  the nearest airport. Without a handler it goes straight to the nearest airport. */
  onCrashed: ((nearest: Airport, why: string) => void) | null = null;
  private crashAsked = false;
  private crashWhy = "";
  /** First takeoff from an airport earns a bonus: returns the Wings (0 if not new). */
  onTakeoff: (code: string) => number = () => 0;
  private allRunways: RunwayInUse[] = [];
  /** Airports whose runway heights have been measured in the live world. */
  private runwayMeasured = new Set<string>();
  private runwayRefreshAt = 0;
  private runwayRefreshing = false;

  /** Does this map draw its own runways here? (The offline maps do; the 3D maps and the photo
   *  map's photo patches show the real ones.) */
  private drawsRunwaysAt(p: LatLon): boolean {
    const k = this.d.world.kind;
    if (k === "photo") return !(this.d.world.photoCovers?.(p.lat, p.lon) ?? false);
    return k === "cartoon" || k === "basic";
  }

  /**
   * A runway height (ellipsoid m) from the published elevation, before it's measured. The
   * streamed maps measure from the ellipsoid, 8 to 35 m off sea level depending on where you are
   * (data/geoid.ts). One guess for the whole country (the East's) put runways in the West about 15 m
   * too low: starts under the ground at Denver, landings at 700 ft/min at Las Vegas (26 Dec 2026).
   */
  private fallbackHeight(ft: number, at: LatLon): number {
    const k = this.d.world.kind;
    if (k === "basic") return 0;
    return ft * FT + this.seaLevelAt(at);
  }
  /** Where sea level is on this map's scale of heights. */
  private seaLevelAt(at: LatLon): number {
    const k = this.d.world.kind;
    return k === "google" || k === "ion" ? geoid(at.lat, at.lon) : 0;
  }
  /**
   * Measured runway-end heights, with bad readings dropped (undefined): in the streamed maps a
   * reading far from the end's published elevation is a coarse map piece, not the runway
   * (ground.ts plausibleRunwayHeight; owner, 21 Dec: started 1,230 ft under LaGuardia).
   */
  private believableHeights(ends: { elevFt: number }[], hs: (number | undefined)[]): (number | undefined)[] {
    const k = this.d.world.kind;
    if (k !== "google" && k !== "ion") return hs;
    return hs.map((h, i) => (plausibleRunwayHeight(h, ends[i].elevFt) ? h : undefined));
  }
  /**
   * Free Flight across the country: every few seconds, measure the runways of airports coming
   * within 60 km that haven't been measured yet (Google / Cesium ion), and swap in the measured
   * runway so landing there sits on the real ground.
   */
  private refreshNearbyRunways(): void {
    if (this.runwayRefreshing || this.time < this.runwayRefreshAt) return;
    this.runwayRefreshAt = this.time + 3;
    // The nearest one only, one at a time (each measurement points small cameras at the runway
    // ends, which load the finest map pieces there). All of them at once near New York (a dozen
    // airports, two dozen cameras) filled the map's memory and its loading line: the map around
    // the playne went black and came back slowly (owner, 20 Dec).
    const todo = this.allRunways
      .filter((r) => !this.runwayMeasured.has(r.airport.code) && (this.runwayRetryAt.get(r.airport.code) ?? 0) <= this.time && distance(this.s, r.airport) < 60_000)
      .sort((a, b) => distance(this.s, a.airport) - distance(this.s, b.airport))
      .slice(0, 1);
    if (!todo.length) return;
    this.runwayRefreshing = true;
    for (const r of todo) this.runwayMeasured.add(r.airport.code);
    const todoEnds = todo.flatMap((r) => r.airport.runway.ends);
    void this.d.world
      .sampleHeights(todoEnds)
      .then((raw) => {
        const hs = this.believableHeights(todoEnds, raw);
        if (this.destroyed) return;
        todo.forEach((old, i) => {
          const a = old.airport;
          const [h0, h1] = [hs[2 * i], hs[2 * i + 1]];
          if (h0 === undefined && h1 === undefined) {
            // Not known in time: try again in a minute (each try loads the finest map pieces at
            // the runway's ends; trying again every few seconds crowded the map's loading).
            this.runwayMeasured.delete(a.code);
            this.runwayRetryAt.set(a.code, this.time + 60);
            return;
          }
          const fresh = makeRunway(a, a.runway.ends[0], a.runway.ends[1], h0 ?? h1 ?? old.hEnd, h1 ?? h0 ?? old.hOther, true);
          const k = this.allRunways.indexOf(old);
          if (k >= 0) this.allRunways[k] = fresh;
        });
      })
      .finally(() => {
        this.runwayRefreshing = false;
      });
  }
  /** Runways whose measuring didn't finish: when to try again (flight time, s). */
  private runwayRetryAt = new Map<string, number>();
  private autopilot: { heading: number; alt: number; ias: number } | null = null;
  /** Speedbrakes extended (jets). */
  private speedbrakeOut = false;
  /** Put out by the co-pilot, not the pilot. */
  private speedbrakeByHelp = false;
  /** They could come out now (in the air, power not high, not slow on final): see slowingDown. */
  private speedbrakeCanOpen = false;
  /** Free Flight wind (null = calm), and the gust roll already applied. */
  private wind: Wind | null = null;
  private gustRoll = 0;
  /** Spoilers up (speedbrakes in the air, ground spoilers on the landing roll), 0..1, for the model. */
  private spoilersOut = 0;
  /** Turning lesson: the indicated airspeed the co-pilot holds. */
  private lessonIas = 0;
  /** Free Flight: airport the current trip took off from. */
  private freeFrom: Airport | null = null;
  /** Just off the ground: where from, and how high the ground was, until it's clear that this is a takeoff. */
  private leaving: { from: Airport | null; alt: number } | null = null;
  /**
   * Google / Cesium ion, just lined up: look again at the ground around the playne a few times
   * in the first seconds (the map is still sharpening; the speed test started the F-16 high in
   * the air, owner 20 Dec), and move it down (or up) onto readings that agree.
   */
  private startCheck: { next: number; until: number } | null = null;
  /** Landed safely at an airport and still rolling: waiting for the full stop. */
  private arrival: { airport: Airport; runway: RunwayInUse } | null = null;
  /** Rolling out after a safe emergency landing (true = earned a reward). */
  private fieldStop: { earned: boolean } | null = null;
  private arrivedRunway: RunwayInUse | null = null;
  private lastMach = 0;
  private lastBoom = -100;
  /** Free Flight: distance to the chosen airport when it was chosen (fills the top bar). */
  private navStartDist = 0;
  /** Free Flight: when the wheels last left the ground (a bump right after isn't a landing). */
  private liftoffAt = -100;
  /** Free Flight: taking off from a field after an emergency landing (bumpy ground is fine). */
  private fieldRoll = false;
  private edgeActive = false;
  private edgeSaidAt = -999;
  private viewPlaced = false;
  private navTarget: Airport | null = null;
  /** Free Flight route to navTarget (curving onto the final approach), and how far along it we are. */
  private route: RoutePlan | null = null;
  private routeIndex = 0;
  private routeCheck = 0;
  private skyGuide: SkyGuide | null = null;
  private landmarksSaid = new Set<string>();
  private landedAt: string | null = null;
  private airborneTime = 0;
  private crashTimer = 0;

  constructor(deps: FlightDeps, readonly mission: Mission) {
    this.d = deps;
    this.ac = deps.aircraft;
    setAirTemp(deps.airTemp ?? "normal");
    this.p = perfFor(this.ac);
    this.clouds = deps.world.engine.cloudLayer();
    this.view = new PlaneView(deps.world, deps.aircraft);
    this.cockpit = new Cockpit(deps.hud.root, deps.aircraft);
    this.hudGlass = new HudGlass(deps.hud.root);
    this.paxWindow = new PassengerWindow(deps.hud.root);
    deps.hud.onLook = (dy, dp) => (this.walker ? this.walker.addLook(dy, dp) : this.view.addLook(dy, dp));
    deps.hud.onShare = () => this.share();
    deps.hud.setRider(false);
    deps.hud.setShare(null);
    deps.hud.onLookReset = () => this.view.resetLook(true);
    this.unsub = deps.controls.on((e) => this.onControl(e));
    const from = airportByCode(mission.kind === "charter" ? mission.from : mission.airport);
    const to = airportByCode(mission.kind === "charter" ? mission.to : mission.airport);
    deps.hud.onOpenMap = () => this.openMap();
    deps.hud.onGetOut = () => void this.getOut();
    this.origin = from;
    this.routeTotal = Math.max(1, distance(from, to));
    this.result = {
      mission,
      completed: false,
      stars: 0,
      landing: null,
      sinkFpm: null,
      centerline: false,
      zone: false,
      distanceNm: distance(from, to) / NM,
      hoopsPassed: 0,
      hoopsTotal: 0,
    };
  }

  // ------------------------------------------------------------------ setup

  async start(): Promise<void> {
    const m = this.mission;
    if (m.kind === "sandbox") return this.startSandbox(m.airport, m.resume);
    const fromAp = airportByCode(m.kind === "charter" ? m.from : m.airport);
    const toAp = airportByCode(m.kind === "charter" ? m.to : m.airport);
    const course = m.kind === "charter" ? bearing(fromAp, toAp) : null;

    // Which way out and in, clear of the hills (flightPlan.ts).
    const [hillsFrom, hillsTo] = await Promise.all([hillsAround(fromAp), fromAp === toAp ? NO_HILLS : hillsAround(toAp)]);
    if (this.destroyed) return;
    this.hills = hillsFrom;
    const depPick = (this.climbPlan = planDeparture(fromAp, course, this.p, hillsFrom, 62));
    const needArr = m.kind === "charter" || m.lesson === "l5" || m.lesson === "l7";
    const arrPick = needArr ? (this.approach = planApproach(toAp, course ?? bearing(depPick.end, depPick.other), this.p, fromAp === toAp ? hillsFrom : hillsTo, this.ac.id)) : null;
    if (m.kind === "charter") this.cruiseFt = cruiseHeight(this.result.distanceNm, this.ac.cruiseAltFt, Math.max(fromAp.elevFt, toAp.elevFt));

    const pts: (LatLon & { elevFt: number })[] = [depPick.end, depPick.other];
    if (arrPick) pts.push(arrPick.end, arrPick.other);
    const hs = this.believableHeights(pts, await this.d.world.sampleHeights(pts));
    this.dep = this.runwayFrom(fromAp, depPick, hs[0], hs[1]);
    if (arrPick) this.arr = this.runwayFrom(toAp, arrPick, hs[2], hs[3]);
    if (this.destroyed) return;
    this.addRunwayVisuals(this.dep);
    this.addRunwayLights(this.dep);
    if (this.arr) {
      if (this.arr.airport.code !== this.dep.airport.code) {
        this.addRunwayVisuals(this.arr);
        this.addRunwayLights(this.arr);
      }
      this.addPapi(this.arr);
    }

    await Promise.all([this.view.load(), this.groundShapesReady(), this.startScreens(), this.startPilot()]);
    if (this.destroyed) return;

    this.d.audio.startEngine(this.engineKind);
    this.d.hud.show(fromAp.code, toAp.code);
    // Lessons stay at one airport: no trip bar; and no radio button where there's no call to make.
    this.d.hud.setRouteShown(m.kind === "charter");
    this.d.hud.setRadioShown(m.kind === "charter" || !["l4", "l6"].includes(m.lesson));
    this.preloadVoice();

    if (m.kind === "lesson" && m.lesson === "l4") this.startTurningLesson();
    else if (m.kind === "lesson" && m.lesson === "l6") this.startUpDownLesson();
    else if (m.kind === "lesson" && (m.lesson === "l5" || m.lesson === "l7")) {
      if (m.lesson === "l7") this.parkOnRunway();
      this.startApproach(true);
    } else this.startLineup();
  }

  /** A runway with its measured end heights; one end missing: from the other and the published difference; both: published. */
  private runwayFrom(a: Airport, pick: { end: RunwayEnd; other: RunwayEnd }, h0: number | undefined, h1: number | undefined): RunwayInUse {
    const { end, other } = pick;
    const step = this.d.world.kind === "basic" ? 0 : (other.elevFt - end.elevFt) * FT;
    return makeRunway(a, end, other, h0 ?? (h1 !== undefined ? h1 - step : this.fallbackHeight(end.elevFt, end)), h1 ?? (h0 !== undefined ? h0 + step : this.fallbackHeight(other.elevFt, other)), h0 !== undefined && h1 !== undefined);
  }

  // The plan of a guided flight (flightPlan.ts).
  private climbPlan: DeparturePlan | null = null;
  private approach: ApproachPlan | null = null;
  private hills: Hills = NO_HILLS;
  /** Charters: how high this trip is flown, ft. */
  private cruiseFt = 0;

  /**
   * Charters on the streamed maps: the arrival runway couldn't be measured before the start (it's often far
   * away and slow to load): measure it again during the cruise, so the glide path meets the real runway.
   */
  private async measureArrival(): Promise<void> {
    const r = this.arr;
    const k = this.d.world.kind;
    if (!r || r.measured || (k !== "google" && k !== "ion")) return;
    const ends = [r.end, r.other];
    const [h0, h1] = this.believableHeights(ends, await this.d.world.sampleHeights(ends));
    if (this.destroyed || this.phase !== "cruise" || this.arr !== r || (h0 === undefined && h1 === undefined)) return;
    this.arr = this.runwayFrom(r.airport, r, h0, h1);
    this.papi?.destroy();
    this.papiLights = [];
    this.addPapi(this.arr);
  }

  /**
   * Hold (paused, camera in place) until the detailed ground under the playne has loaded:
   * the first terrain tiles are coarse and can sit metres above the runway, hiding the playne.
   */
  async settleGround(maxMs = 9000): Promise<void> {
    if (!this.s) return;
    const was = this.paused;
    this.paused = true;
    const t0 = performance.now();
    const drawn = this.d.world.drawnGround;
    if (!drawn) {
      // Google's 3D map / Cesium ion: the start waits for known ground (holdGround), behind the
      // loading screen. (The map keeps loading the ground under the playne meanwhile.)
      if (!this.groundHold && this.s.onGround) this.startGroundHold();
      await new Promise<void>((resolve) => {
        const check = () => {
          if (this.destroyed || !this.groundHold) return resolve();
          this.d.world.updateScenery(this.s, this.s.alt, this.s.alt - this.groundHeightAt(this.s));
          this.holdGround();
          setTimeout(check, 100);
        };
        check();
      });
      this.paused = was;
      return;
    }
    await new Promise<void>((resolve) => {
      const check = () => {
        if (this.destroyed || performance.now() - t0 > maxMs) return resolve();
        const s = this.s;
        const gh = drawn(s.lat, s.lon);
        const settled = gh === undefined ? this.d.world.groundReady() : s.onGround ? Math.abs(gh - this.groundHeightAt(s)) < 1.5 : s.alt > gh + 10;
        if (settled && performance.now() - t0 > 300) resolve();
        else setTimeout(check, 100);
      };
      check();
    });
    this.paused = was;
  }

  /** A start on the ground somewhere new (line-up, respawn on a runway): wait for known ground. */
  private startGroundHold(): void {
    // (A start that replaces one still waiting keeps its white fade, to take it away later.)
    this.groundHold = { since: performance.now(), whiteout: this.groundHold?.whiteout ?? false };
    this.groundCache.valid = false;
    this.runwayOffset.r = null;
    this.holdGround();
  }

  /**
   * While a start waits: put the playne on the ground once the ground there is known (on a
   * runway: three or more known readings along it agree, or its measured ends after a moment).
   * If it never becomes known (START_WAIT_S), the playne starts safely above the best guess,
   * never under it, and settles down when the ground becomes known. Meanwhile the screen is
   * faded to white (after half a second), and nothing moves.
   */
  private holdGround(): void {
    const hold = this.groundHold;
    if (!hold) return;
    const s = this.s;
    // Resumed in the air: nothing to wait for.
    if (!s.onGround) {
      this.groundHold = null;
      return;
    }
    const waited = (performance.now() - hold.since) / 1000;
    const under = this.runwayUnder(s);
    let runway: { agreed: boolean; measured: boolean; line: number } | null = null;
    let agreedAt: number | null = null;
    if (under && !this.drawsRunwaysAt(s)) {
      agreedAt = this.seedRunwayOffset(s, true);
      runway = { agreed: agreedAt !== null, measured: under.r.measured, line: under.plane };
    }
    const read = this.groundAt(s);
    const r = startHeight({ read, runway, waitedS: waited });
    if (!r.ready) {
      s.speed = 0;
      if (!hold.whiteout && waited > 0.5 && !this.paused) {
        hold.whiteout = true;
        void this.d.hud.whiteout(true, 300);
        this.d.hud.toast("Getting the runway ready…", "info");
      }
      return;
    }
    s.alt = r.h;
    this.placedAt = this.time;
    this.groundHold = null;
    if (hold.whiteout) void this.d.hud.whiteout(false, 600);
  }

  /**
   * Google / Cesium ion, parked on a runway: how far the drawn runway sits from its measured
   * line, from readings every 10 m along the centreline around the playne (and either side of
   * it). Things standing on the runway only ever read higher than it, so the answer is the
   * middle reading, and only if at least three readings agree with it; otherwise the measured
   * line is kept until the readings that follow agree. Returns the ground height it settled on
   * (null when the readings didn't agree), and primes the runway smoothing in groundHeightAt.
   */
  private seedRunwayOffset(p: LatLon, onlyIfAgreed = false): number | null {
    const under = this.runwayUnder(p);
    if (!under || this.drawsRunwaysAt(p)) return null;
    const { r, plane } = under;
    const lift = plane - runwayHeight(r, runwayCoords(r, p).s);
    const s0 = runwayCoords(r, p).s;
    const offs: number[] = [];
    const spots: [number, number][] = [[0, -8], [0, 8]];
    for (let k = -3; k <= 3; k++) spots.push([k * 10, 0]);
    for (const [ds, x] of spots) {
      const s = clamp(s0 + ds, 0, r.length);
      const q = runwayPoint(r, s, x);
      const h = this.knownGroundAt(q);
      const line = runwayHeight(r, s) + lift;
      // (Up to 150 m: a runway line measured from coarse map pieces, or guessed from its
      // published height, can be further off than the 40 m the moment-to-moment readings allow;
      // three readings agreeing within 1.5 m along and across the runway are the ground.)
      if (h !== undefined && Number.isFinite(h) && Math.abs(h - line) < 150) offs.push(h - line);
    }
    const pick = agreedOffset(offs);
    if (onlyIfAgreed && !pick.agreed) return null;
    const ro = this.runwayOffset;
    // Parked where it belongs: leave it alone. (Until 2 Jan 2027 each check put its own figure, a few centimetres off, in
    // place of what the wheels had settled on: "a short, small bounce every few seconds".)
    if (onlyIfAgreed && ro.r === r && ro.known && Math.abs(pick.off - ro.off) < 0.5) return null;
    ro.r = r;
    ro.frame = -1;
    ro.off = ro.target = pick.off;
    ro.recent = pick.recent;
    ro.known = pick.agreed;
    return pick.agreed ? runwayHeight(r, s0) + lift + pick.off : null;
  }

  /** A known reading of the ground at a point (undefined when not known: see ground.ts). */
  private knownGroundAt(p: LatLon): number | undefined {
    const w = this.d.world;
    if (w.groundFix) {
      const f = w.groundFix(p);
      return fixKnown(f) ? f.h : undefined;
    }
    const h = w.groundHeight(p, true);
    return h !== undefined && Number.isFinite(h) ? h : undefined;
  }

  /** See startCheck: while parked after lining up, every 3 s for the first 30 s. */
  private checkStartGround(): void {
    const sc = this.startCheck;
    if (!sc || this.time < sc.next) return;
    const s = this.s;
    if (this.time > sc.until || !s.onGround || s.speed > 2) {
      this.startCheck = null;
      return;
    }
    sc.next = this.time + 3;
    const h = this.seedRunwayOffset(s, true);
    if (h !== null && Math.abs(h - s.alt) > 0.5) s.alt = this.groundHeightAt(s);
  }

  /**
   * The runway under a point (any known runway), with its line's height there. The offline maps
   * flatten the ground well around their runways (the big area); on the streaming 3D maps only
   * the paved runway counts, and past it the real ground (which can drop away) takes over.
   */
  private runwayUnder(p: LatLon): { r: RunwayInUse; plane: number } | null {
    const offline = this.drawsRunwaysAt(p);
    for (const r of [this.dep, this.arr, ...this.allRunways]) {
      // (Quick skip of runways far away: there can be hundreds.)
      if (r && Math.abs(r.end.lat - p.lat) < 0.06 && Math.abs(r.end.lon - p.lon) < 0.1 && (offline ? onRunwayArea(r, p) : onPavedRunway(r, p))) {
        return { r, plane: runwayHeight(r, runwayCoords(r, p).s) + (this.runwayPrims.length ? RUNWAY_LIFT : 0) };
      }
    }
    return null;
  }

  /** Resolves once the runway shapes are built (they are made in the background), max 8 s. */
  private groundShapesReady(): Promise<void> {
    const t0 = performance.now();
    return new Promise((resolve) => {
      const check = () => {
        if (this.destroyed || this.runwayPrims.every((p) => p.ready) || performance.now() - t0 > 8000) resolve();
        else setTimeout(check, 100);
      };
      check();
    });
  }

  /**
   * Crisp runway with markings for the offline worlds (the map tiles alone look blurry up close).
   * Flat surfaces just above the runway's slope (the offline map flattens the ground along
   * runways the same way), split into short pieces so they follow the Earth's curve, and drawn
   * with a depth offset so the terrain never pokes through or smears them. Not draped: a draped
   * shape is a tall invisible volume, and a cockpit camera inside it smears the whole sky.
   */
  private addRunwayVisuals(r: RunwayInUse): void {
    if (!gfxOn("groundPolys")) return;
    if (!this.drawsRunwaysAt(r.end)) return this.addPhotoPaint(r);
    const w = r.airport.runway.widthFt * FT;
    const asphaltParts: { positions: Cartesian3[]; color: Color }[] = [];
    const paintParts: { positions: Cartesian3[]; color: Color }[] = [];
    const rect = (s0: number, s1: number, x0: number, x1: number, paint: boolean) => {
      const lo = Math.min(s0, s1);
      const hi = Math.max(s0, s1);
      for (let a = lo; a < hi - 0.01; a += 300) {
        const b = Math.min(hi, a + 300);
        const lift = RUNWAY_LIFT + (paint ? 0.04 : 0);
        const pts = ([[a, x0], [b, x0], [b, x1], [a, x1]] as const).map(([sa, xa]) => ({ ...runwayPoint(r, sa, xa), h: runwayHeight(r, sa) + lift }));
        (paint ? paintParts : asphaltParts).push({
          positions: Cartesian3.fromDegreesArrayHeights(pts.flatMap((c) => [c.lon, c.lat, c.h])),
          color: paint ? RUNWAY_PAINT : RUNWAY_ASPHALT,
        });
      }
    };
    rect(-40, r.length + 40, -w / 2, w / 2, false);
    rect(0, r.length, -w / 2 + 1, -w / 2 + 2, true);
    rect(0, r.length, w / 2 - 2, w / 2 - 1, true);
    for (let s = 120; s < r.length - 120; s += 66) rect(s, s + 36, -0.5, 0.5, true);
    for (const [s0, dir] of [[6, 1], [r.length - 6, -1]] as const) {
      for (let k = 0; k < 8; k++) {
        const x = -w / 2 + 4 + k * ((w - 8) / 8) + (k >= 4 ? 4 : 0);
        rect(s0, s0 + dir * 45, x, x + 1.8, true);
      }
      for (const x of [-w / 4 - 3, w / 4 - 3]) rect(s0 + dir * 300, s0 + dir * 345, x, x + 6, true);
    }
    for (const [parts, pull] of [[asphaltParts, 1], [paintParts, 1.15]] as const) this.runwayPrims.push(this.d.world.engine.flatShapes(parts, pull));
  }

  /** The photo map (Test3): crisp markings exactly on top of the photo's own. */
  private addPhotoPaint(r: RunwayInUse): void {
    const a = r.airport, on = this.d.world.photoRunway?.(a.code);
    if (!on || this.photoPaint.has(a.code)) return;
    const parts: { positions: Cartesian3[]; color: Color }[] = [];
    for (const i of [0, 1]) {
      const [la, lo] = on.ends[i], [lb, lp] = on.ends[1 - i];
      const kx = 111320 * Math.cos((la * Math.PI) / 180), dx = (lp - lo) * kx, dy = (lb - la) * 111320, length = Math.hypot(dx, dy);
      const ux = dx / length, uy = dy / length;
      const at = (s: number, x: number) => {
        const lat = la + (uy * s - ux * x) / 111320, lon = lo + (ux * s + uy * x) / kx;
        return Cartesian3.fromDegrees(lon, lat, on.ground(lat, lon) + 0.04);
      };
      for (const shape of endPaint(a.runway.ends[i].id, a.runway.widthFt, length, on.bars[i])) {
        // Long ones in pieces, to follow the ground.
        const s0 = Math.min(...shape.map((p) => p[0])), s1 = Math.max(...shape.map((p) => p[0]));
        if (s1 - s0 <= 60) parts.push({ positions: shape.map(([s, x]) => at(s, x)), color: PHOTO_PAINT });
        else for (let s = s0; s < s1; s += 60) parts.push({ positions: [at(s, shape[0][1]), at(Math.min(s1, s + 60), shape[1][1]), at(Math.min(s1, s + 60), shape[2][1]), at(s, shape[3][1])], color: PHOTO_PAINT });
      }
    }
    this.photoPaint.set(a.code, this.d.world.engine.flatShapes(parts, 1.15));
  }
  private photoPaint = new Map<string, FlatShapes>();

  /**
   * Runway lights for dusk and night (Test2, whose sun can be low): white edge lights every
   * 60 m, green across each end, and an approach light line with a crossbar beyond each end.
   * Hidden while the sun is up.
   */
  private addRunwayLights(r: RunwayInUse): void {
    const e = this.d.world.engine;
    if (!e.nightLights || this.runwayLights.has(r.airport.code)) return;
    const set = e.points();
    set.show = false;
    this.runwayLights.set(r.airport.code, set);
    const placed: { pt: EnginePoint; lat: number; lon: number; h: number }[] = [];
    this.lightSpots.set(set, { at: r.end, spots: placed, placedAt: -99 });
    const half = (r.airport.runway.widthFt * FT) / 2 + 1.5;
    const L = r.length;
    const at = (sAlong: number, x: number, h: number, color: Color, px: number) => {
      const p = runwayPoint(r, sAlong, x);
      const pt = set.add({ position: Cartesian3.fromDegrees(p.lon, p.lat, h + 0.6), pixelSize: px, color, outlineWidth: 0 });
      placed.push({ pt, lat: p.lat, lon: p.lon, h: h + 0.6 });
    };
    const WARM = new Color(1.0, 0.92, 0.75, 1);
    const GREEN = new Color(0.35, 1.0, 0.55, 1);
    const n = Math.max(2, Math.round(L / 60));
    for (let i = 0; i <= n; i++) {
      const sa = (L * i) / n;
      at(sa, -half, runwayHeight(r, sa), WARM, 5);
      at(sa, half, runwayHeight(r, sa), WARM, 5);
    }
    for (const [s0, dir] of [[0, -1], [L, 1]] as const) {
      const h = runwayHeight(r, s0);
      for (let k = 0; k <= 8; k++) at(s0 + dir * 2, -half + (2 * half * k) / 8, h, GREEN, 5);
      // Approach lights: a line out to 720 m, a crossbar at 300 m.
      for (let d = 60; d <= 720; d += 30) at(s0 + dir * d, 0, h, WARM, 6);
      for (let x = -15; x <= 15; x += 5) at(s0 + dir * 300, x, h, WARM, 6);
    }
  }

  private updateRunwayLights(): void {
    const e = this.d.world.engine;
    if (!e.nightLights || !this.s) return;
    const on = e.nightLights() > 0.02;
    // Free Flight knows every runway: lights for the ones within 40 km, checked every 2 s.
    if (on && this.allRunways.length && this.time - this.lightsCheckedAt > 2) {
      this.lightsCheckedAt = this.time;
      for (const r of this.allRunways) {
        const d = distance(this.s, r.end);
        if (d < 40_000) this.addRunwayLights(r);
        else if (d > 60_000) {
          const set = this.runwayLights.get(r.airport.code);
          if (set) {
            set.destroy();
            this.lightSpots.delete(set);
            this.runwayLights.delete(r.airport.code);
          }
        }
      }
    }
    for (const set of this.runwayLights.values()) set.show = on;
    if (on) this.settleRunwayLights();
  }

  /**
   * Lights within 1.2 km of the playne sit on the ground as drawn under them (where the map is
   * detailed: they never float above or sink into the runway you're on); farther ones follow
   * the measured runway (distant streamed map pieces are coarse, and lights read from them rode
   * up in an arch). Every 2 s.
   */
  private settleRunwayLights(): void {
    for (const l of this.lightSpots.values()) {
      if (this.time - l.placedAt < 2 || distance(this.s, l.at) > 15_000) continue;
      l.placedAt = this.time;
      // How far the drawn ground sits from the runway's measured line (a phone draws coarser
      // ground, a few metres off): read about a dozen lights and take the middle reading, so
      // the far lights sit on the drawn runway instead of floating in a hump above it.
      const read = (sp: { lat: number; lon: number; h: number }): number | null => {
        // (Known readings only: a coarse map piece can sit tens of metres off.)
        const g = this.knownGroundAt({ lat: sp.lat, lon: sp.lon });
        return g !== undefined && Number.isFinite(g) && Math.abs(g + 0.6 - sp.h) < 40 ? g + 0.6 - sp.h : null;
      };
      const step = Math.max(1, Math.floor(l.spots.length / 12));
      const offs: number[] = [];
      for (let i = 0; i < l.spots.length; i += step) {
        const o = read(l.spots[i]);
        if (o !== null) offs.push(o);
      }
      offs.sort((a, b) => a - b);
      const shift = offs.length >= 3 ? offs[offs.length >> 1] : 0;
      for (const sp of l.spots) {
        let h = sp.h + shift;
        if (distance(this.s, sp) < 1200) {
          const o = read(sp);
          if (o !== null) h = sp.h + o;
        }
        sp.pt.position = Cartesian3.fromDegrees(sp.lon, sp.lat, h);
      }
    }
  }

  /** PAPI: four lights left of the runway. On a 3 degree glide path: two red, two white. */
  private addPapi(r: RunwayInUse): void {
    this.papi = this.d.world.engine.points();
    const half = (r.airport.runway.widthFt * FT) / 2;
    // Light nearest the runway has the highest setting.
    const settings = [0.5, 0.17, -0.17, -0.5].map((d) => (this.approach?.glide ?? 3) + d);
    settings.forEach((setting, i) => {
      const pos = runwayPoint(r, aimAt(r.end), -(half + 15 + i * 9));
      const light = this.papi!.add({
        position: Cartesian3.fromDegrees(pos.lon, pos.lat, runwayHeight(r, aimAt(r.end)) + 1.2),
        pixelSize: 11,
        color: Color.RED,
        outlineColor: Color.BLACK,
        outlineWidth: 2,
      });
      this.papiLights.push({ light, pos, setting });
    });
  }

  private updatePapi(): void {
    if (!this.papi || !this.arr || !this.s) return;
    const show = this.phase === "approach" || this.phase === "rollout";
    this.papi.show = show;
    if (!show) return;
    const h0 = runwayHeight(this.arr, aimAt(this.arr.end));
    for (const l of this.papiLights) {
      const d = Math.max(1, distance(this.s, l.pos));
      const angle = Math.atan2(this.s.alt - h0, d) / DEG;
      l.light.color = angle > l.setting ? Color.WHITE : Color.RED;
    }
  }

  private preloadVoice(): void {
    const l = LINES;
    this.d.audio.preload([l.lineup, l.throttleUp, l.rotate, l.positiveRate, l.hoops, l.hoopGood1, l.hoopGood2, l.intoClouds, l.cruise, l.descend, l.approach, l.gearDownPrompt, l.flapsPrompt, l.papi, l.butter, l.smooth]);
  }

  private setPhase(p: Phase): void {
    this.phase = p;
    this.phaseTime = 0;
  }

  private say(line: Line, interrupt = false): Promise<void> {
    if (this.solo && SOLO_QUIET.has(line)) return Promise.resolve();
    if (this.freeQuiet && (FREE_QUIET.has(line) || line.text.startsWith("Next stop"))) return Promise.resolve();
    return this.d.audio.say(line, { interrupt });
  }

  private sayOnce(key: string, line: Line, interrupt = false): void {
    if (this.said.has(key)) return;
    this.said.add(key);
    void this.say(line, interrupt);
  }

  private ask(prompt: Prompt, timeout: number, done: () => boolean, help: () => void, spoken?: Promise<void>): void {
    // Solo: no prompt, and the co-pilot only steps in (silently) after a long wait.
    const t: TimedPrompt = { prompt, started: this.time, timeout: this.solo ? Math.max(30, timeout * 4) : timeout, done, help };
    this.timed = t;
    this.hudPrompt(prompt);
    // The time to do it counts from the end of the co-pilot's words: with other lines still waiting to
    // be said, "Gear down!" was heard only 4 s before the co-pilot did it itself (26 Dec 2026).
    // (At most 15 s later, should the voice be stuck.)
    if (spoken) {
      t.started += 15;
      void spoken.then(() => (t.started = Math.min(t.started, this.time)));
    }
  }

  /** Button highlights and steering arrows (none when flying solo). */
  private hudPrompt(p: Prompt): void {
    if ((this.solo || this.freeQuiet) && p) return;
    this.d.hud.setPrompt(p);
  }

  /** Free Flight with the co-pilot's tips turned off (grown-up setting): no tips or hints. */
  private get freeQuiet(): boolean {
    return this.mission.kind === "sandbox" && this.d.freeTips === false;
  }

  /** Solo charters: the co-pilot doesn't give tips. */
  private get solo(): boolean {
    return !!this.d.solo && this.mission.kind === "charter" && !this.soloHelped;
  }

  /** This approach is flown by the co-pilot (after three that didn't end on the runway). */
  private autoland = false;
  /** On the way down over the runway: the ground under the wheels a step ago, and how fast it rises or falls, m/s. */
  private underWheels: number | null = null;
  private slopeVs = 0;
  /** How long the playne has been well off the way to the runway or the next ring, s. */
  private offCourse = 0;
  /** Lesson 4: how often we had to be put back in front of a ring. */
  private putBacks = 0;
  /** A solo charter that went round three times: the co-pilot helps after all. */
  private soloHelped = false;

  // ------------------------------------------------------------------ phases

  private startLineup(): void {
    const r = this.dep;
    const pos = runwayPoint(r, 60);
    this.s = createState({ lat: pos.lat, lon: pos.lon, alt: runwayHeight(r, 60), heading: r.heading, flaps: 1, gearDown: true, onGround: true });
    this.view.resetCameraHeading(r.heading);
    this.d.controls.reset();
    this.setPhase("lineup");
    const m = this.mission;
    if (m.kind === "lesson" && m.lesson === "l2") {
      void this.say(LINES.l2Intro);
      this.setPhase("l2go");
      this.ask("throttle", 15, () => this.d.controls.state.throttle > 0.6, () => this.d.controls.setThrottle(0.8, false));
      return;
    }
    if (m.kind === "lesson" && m.lesson === "l3") void this.say(LINES.l3Intro);
    if (m.kind === "charter") void this.say(tpl.nextStop(airportByCode(m.to).spoken));
    if (this.solo) void this.say(LINES.soloCharter);
    // The radio wakes up once the co-pilot has asked for it (not while still talking).
    this.setRadio(false);
    void this.say(LINES.lineup).then(() => {
      if (this.destroyed || this.phase !== "lineup" || this.radioDone) return;
      this.setRadio(true);
      this.ask("radio", 12, () => false, () => this.radioTakeoff());
    });
    // Solo charters (destination landed at before): no rings to follow.
    if (!this.solo) this.buildClimbHoops(m.kind === "lesson" ? 3 : 9);
  }

  private radioDone = false;

  /** Charters and lessons: the radio only works when the co-pilot has asked you to call. */
  private radioReady = false;
  private setRadio(on: boolean): void {
    this.radioReady = on;
    this.d.hud.setRadioEnabled(on);
  }

  private radioTakeoff(): void {
    if (this.radioDone) return;
    this.radioDone = true;
    this.setRadio(false);
    this.timed = null;
    this.hudPrompt(null);
    const tower = this.dep.airport.towerName;
    void this.say(tpl.readyForTakeoff(tower, this.dep.end.spoken));
    void this.say(tpl.clearedTakeoff(tower, this.dep.end.spoken)).then(() => {
      if (this.destroyed) return;
      this.ask("throttle", 9, () => this.d.controls.state.throttle > 0.8, () => {
        void this.say(LINES.throttleHelp);
        this.d.controls.setThrottle(1, false);
      }, this.say(LINES.throttleUp));
      this.setPhase("roll");
    });
  }

  private buildClimbHoops(count: number): void {
    // Along the path the robot pilot flew when the way out was planned: always flyable, and clear of
    // the hills. The first one stands clear of the ground.
    const base = runwayHeight(this.dep, 0);
    const radius = this.hoopRadius();
    let next = 0;
    for (const q of this.climbPlan?.path ?? []) {
      if (this.hoops.length >= count) break;
      if (q.t < 3 || q.t < next || q.h < radius + 3) continue;
      this.hoops.push({ pos: { lat: q.lat, lon: q.lon }, alt: base + q.h + 4, heading: q.heading, pitch: q.pitch, radius, model: null, state: "ahead" });
      next = q.t + 4.5;
    }
    this.hoopIndex = 0;
    void this.spawnHoopModels();
  }

  private hoopRadius(): number {
    // Flight school hoops are extra big.
    if (this.mission.kind === "lesson") return clamp(this.ac.shape.span * 3, 40, 70);
    return clamp(this.ac.shape.span * 1.6, 22, 55);
  }

  private async spawnHoopModels(): Promise<void> {
    for (const m of this.hoopModels) m.destroy();
    this.hoopModels = [];
    for (const h of this.hoops) {
      const model = await this.d.world.engine.loadModel(asset("models/ring.glb"), { color: Color.fromCssColorString("#ffc21a"), colorMix: 0.85, ignoreForGround: true });
      if (this.destroyed) {
        model.destroy();
        return;
      }
      model.modelMatrix = frameMatrix(h.pos, h.alt, h.heading, h.pitch, 0, h.radius);
      h.model = model;
      this.hoopModels.push(model);
    }
  }

  private clearHoops(): void {
    for (const m of this.hoopModels) m.destroy();
    this.hoopModels = [];
    this.hoops = [];
    this.hoopIndex = 0;
  }

  private startTurningLesson(): void {
    const r = this.dep;
    const startP = runwayPoint(r, r.length + 3000);
    const alt = runwayHeight(r, r.length) + this.lessonHeight(startP, r.heading);
    // A slow, steady speed (a little above approach speed, flaps 1) so turns are tight.
    this.lessonIas = this.p.vapp * 1.2;
    const tas = this.lessonIas / Math.sqrt(densityRatio(alt));
    this.s = createState({ lat: startP.lat, lon: startP.lon, alt, heading: r.heading, onGround: false, speed: tas, gearDown: this.ac.shape.fixedGear, flaps: 1 });
    this.view.resetCameraHeading(r.heading);
    this.d.controls.reset();
    this.d.controls.setThrottle(0.6, false);
    // S-turns: right, left, right.
    const s = { ...this.s };
    const radius = this.hoopRadius();
    const speed = s.speed;
    const hdg = s.heading;
    const pos: LatLon = { lat: s.lat, lon: s.lon };
    for (const c of sTurnCourse(pos, hdg, speed, this.p.rollRate)) {
      this.hoops.push({ pos: c.pos, alt, heading: c.heading, pitch: 0, radius, model: null, state: "ahead" });
    }
    void this.spawnHoopModels();
    this.setPhase("l4");
    void this.say(LINES.l4Intro);
    void this.say(LINES.hoops);
  }

  /** Height above the runway for an air lesson from `p` along `heading`: 750 m, more over hills. */
  private lessonHeight(p: LatLon, heading: number): number {
    let top = 0;
    for (let d = 0; d <= 7000; d += 400) for (const x of [-1200, -600, 0, 600, 1200]) top = Math.max(top, this.hills(destination(destination(p, heading, d), heading + 90, x)));
    return Math.max(750, top + 300);
  }

  /** Lesson 6: rings straight ahead, up and down; the player holds the nose, the co-pilot the wings and the speed. */
  private startUpDownLesson(): void {
    const r = this.dep;
    const at = runwayPoint(r, r.length + 3000);
    const alt = runwayHeight(r, r.length) + this.lessonHeight(at, r.heading);
    this.lessonIas = this.p.vclimb;
    const speed = this.lessonIas / Math.sqrt(densityRatio(alt));
    this.s = createState({ lat: at.lat, lon: at.lon, alt, heading: r.heading, onGround: false, speed, gearDown: this.ac.shape.fixedGear, flaps: 0 });
    this.view.resetCameraHeading(r.heading);
    this.d.controls.reset();
    this.d.controls.setThrottle(0.6, false);
    // How much height a gentle climb gains between two rings (less up in the mountains' thin air).
    const gap = speed * 18, rise = Math.min(50, this.p.climbMax * densityRatio(alt) * 0.55 * 18);
    [0, 1, 2, 2, 1, 0, 1].forEach((k, i) => {
      this.hoops.push({ pos: destination(at, r.heading, gap * (i + 1)), alt: alt + k * rise, heading: r.heading, pitch: 0, radius: this.hoopRadius() * 0.7, model: null, state: "ahead" });
    });
    void this.spawnHoopModels();
    this.setPhase("l6");
    void this.say(LINES.l6Intro);
  }

  /** Lesson 7: a playne that hasn't left the runway yet (gone when we come back). */
  private parked: EngineModel | null = null;
  private parkOnRunway(): void {
    const r = this.arr!;
    void this.d.world.engine.loadModel(asset("models/c172.glb"), { ignoreForGround: true }).then((m) => {
      if (this.destroyed || this.wentAround) return m.destroy();
      const pos = runwayPoint(r, aimAt(r.end) + 260, 3);
      m.modelMatrix = frameMatrix(pos, this.groundHeightAt(pos), r.heading + 24, 0, 0, 1);
      this.parked = m;
    });
  }
  private wentAround = false;

  /** Lesson 7: the tower sends us round. Power up, climb straight out, flaps up a notch, then back for another try. */
  private startGoAroundLesson(): void {
    this.wentAround = true;
    this.clearHoops();
    this.timed = null;
    this.setRadio(false);
    this.setPhase("l7up");
    this.d.controls.setThrottle(Math.min(this.d.controls.state.throttle, 0.4), false);
    void this.say(LINES.l7Tower, true);
    this.ask("throttle", 7, () => this.d.controls.state.throttle > 0.8, () => {
      void this.say(LINES.throttleHelp);
      this.d.controls.setThrottle(1, false);
    }, this.say(LINES.l7Power));
  }

  private async approachAgain(): Promise<void> {
    this.setPhase("toApproach");
    void this.say(LINES.l7Again);
    await this.d.hud.whiteout(true, 1200);
    if (this.destroyed) return;
    this.parked?.destroy();
    this.parked = null;
    this.startApproach(false);
    await this.d.hud.whiteout(false, 1400);
  }

  private startApproach(fresh: boolean): void {
    const r = this.arr!;
    this.approachStarts++;
    // Two tries gone (solo: three): this time the co-pilot flies it down.
    if (this.solo && this.approachStarts > 3) this.soloHelped = true;
    this.autoland = !this.solo && this.approachStarts > 3;
    this.underWheels = null;
    this.offCourse = 0;
    if (!this.landingCleared) {
      this.setRadio(false);
      this.radioAsked = false;
    }
    const dA = this.approach?.from ?? approachLength(this.p);
    const glide = this.glide;
    const aim = aimAt(r.end);
    const aimH = runwayHeight(r, aim);
    const pos = runwayPoint(r, aim - dA);
    const alt = aimH + dA * Math.tan(glide);
    const speed = this.p.vapp + 12 * KT;
    if (fresh || !this.s) {
      this.s = createState({ lat: pos.lat, lon: pos.lon, alt, heading: r.heading, onGround: false, speed, gearDown: this.ac.shape.fixedGear, flaps: 1 });
      this.d.controls.reset();
    } else {
      Object.assign(this.s, { lat: pos.lat, lon: pos.lon, alt, heading: r.heading, onGround: false, speed, gearDown: this.ac.shape.fixedGear, flaps: 1, bank: 0, pitch: 0 });
    }
    this.s.gamma = -glide / DEG;
    this.s.vs = -speed * Math.tan(glide);
    this.view.resetCameraHeading(r.heading);
    this.d.controls.setThrottle(0.4, false);
    this.clearHoops();
    const radius = this.hoopRadius();
    const spacing = Math.max(300, this.p.vapp * 6);
    // (The last ring still stands clear of the ground.)
    for (let d = dA - spacing; d * Math.tan(glide) > radius + 3 && !this.solo; d -= spacing) {
      const p = runwayPoint(r, aim - d);
      this.hoops.push({ pos: p, alt: aimH + d * Math.tan(glide) + 3, heading: r.heading, pitch: -glide / DEG, radius, model: null, state: "ahead" });
    }
    void this.spawnHoopModels();
    this.setPhase("approach");
    this.announce = fresh ? "first" : "again";
  }

  /** The glide path of this approach, radians. */
  private get glide(): number {
    return this.approach ? this.approach.glide * DEG : GLIDE;
  }
  /** An approach that was set up but whose words haven't been said yet: they wait until it is on screen and flying. */
  private announce: "first" | "again" | null = null;
  /** The playne waits at the start of the approach while the screen is still white. */
  private approachWaits = false;

  private announceApproach(): void {
    const fresh = this.announce === "first";
    this.announce = null;
    this.said.delete("flare");
    this.said.delete("papi");
    const m = this.mission;
    if (this.autoland) void this.say(LINES.autoland);
    else if (m.kind === "lesson" && fresh) void this.say(m.lesson === "l7" ? LINES.l7Intro : LINES.l5Intro);
    else void this.say(LINES.approach);
    if (!this.ac.shape.fixedGear) {
      this.ask("gear", 8, () => this.s.gearDown, () => {
        void this.say(LINES.gearDownHelp);
        this.setGear(true);
        this.afterGearDown();
      }, this.say(LINES.gearDownPrompt));
    } else this.afterGearDown();
  }

  private async enterCruise(): Promise<void> {
    if (["toCruise", "cruise", "toApproach", "approach", "rollout", "done"].includes(this.phase)) return;
    this.setPhase("toCruise");
    this.hudPrompt(null);
    void this.say(LINES.intoClouds);
    this.d.audio.sfx("whoosh");
    await this.d.hud.whiteout(true, 1200);
    if (this.destroyed) return;
    this.clearHoops();
    const arr = this.arr!;
    const dA = this.approach?.from ?? approachLength(this.p);
    const b = runwayPoint(arr, aimAt(arr.end) - dA - 1500);
    const a = { lat: this.s.lat, lon: this.s.lon };
    const total = Math.max(5000, distance(a, b));
    const c = this.cruise;
    c.a = a;
    c.b = b;
    c.total = total;
    c.progress = 0;
    c.duration = clamp(60 + (total / NM) * 0.1, 90, 240);
    c.dev = 0;
    c.offset = 0;
    c.altOffset = 0;
    c.alt = this.cruiseFt * FT;
    // (Lower down a playne is slower over the ground.)
    c.kt = this.ac.cruiseKt * (0.7 + 0.3 * Math.min(1, this.cruiseFt / this.ac.cruiseAltFt));
    c.cloudTop = Math.max(1500, c.alt - 650);
    c.landmarks = LANDMARKS.map((lm) => ({ lm, xt: Math.abs(crossTrack(a, b, lm)), at: alongTrack(a, b, lm) / total, shown: false }))
      .filter((x) => x.xt < 30 * NM && x.at > 0.12 && x.at < 0.88 && this.mapReaches(x.lm))
      // Ones not seen lately first, then the ones nearest the route: at most two, well apart.
      .sort((x, y) => Number(seenLandmarks.has(x.lm.id)) - Number(seenLandmarks.has(y.lm.id)) || x.xt - y.xt)
      .filter((x, i, all) => all.slice(0, i).every((y) => Math.abs(y.at - x.at) > 0.22 || i === 0))
      .slice(0, 2)
      .sort((x, y) => x.at - y.at)
      .map(({ lm, at }) => ({ lm, at, shown: false }));
    this.fly = null;
    this.s.gearDown = this.ac.shape.fixedGear;
    this.s.flaps = 0;
    this.s.speed = c.kt * KT;
    this.s.bank = 0;
    this.s.gamma = 0;
    this.s.vs = 0;
    this.s.alt = c.alt;
    this.d.world.setGroundVisible(false);
    this.clouds.opacity = 1;
    this.setPhase("cruise");
    await new Promise((r) => setTimeout(r, 400));
    await this.d.hud.whiteout(false, 1400);
    void this.say(LINES.cruise);
    void this.measureArrival();
  }

  private async enterApproach(): Promise<void> {
    if (["toApproach", "approach", "rollout", "done"].includes(this.phase)) return;
    this.setPhase("toApproach");
    void this.say(LINES.descend);
    this.d.audio.sfx("whoosh");
    await this.d.hud.whiteout(true, 1200);
    if (this.destroyed) return;
    this.clouds.opacity = 0;
    this.d.world.setGroundVisible(true);
    this.startApproach(false);
    this.approachWaits = true;
    this.updateCamera(0);
    // Give the ground a moment to load under the new position.
    const t0 = performance.now();
    while (!this.d.world.groundReady() && performance.now() - t0 < 5000) {
      await new Promise((r) => setTimeout(r, 200));
    }
    if (this.destroyed) return;
    this.approachWaits = false;
    await this.d.hud.whiteout(false, 1400);
  }

  private async goAround(): Promise<void> {
    this.setPhase("toApproach");
    void this.say(LINES.goAround, true);
    await this.d.hud.whiteout(true, 1000);
    if (this.destroyed) return;
    this.startApproach(false);
    await this.d.hud.whiteout(false, 1200);
  }


  // ------------------------------------------------------------------ free flight

  private async startSandbox(code: string, resume?: FreeSnapshot): Promise<void> {
    // Runway heights: in the streamed maps only the starting airport is measured here (each
    // measurement loads the finest map pieces at the runway's ends, behind the loading screen;
    // all airports within 30 km took a minute at LaGuardia, four airports, and filled the map's
    // memory: owner, 21 Dec); the others start from their published elevation and are measured
    // as the playne comes near them (refreshNearbyRunways). Resuming away from the airport: the
    // nearest one within 30 km too. The offline maps know every runway's height at once.
    const startAp = AIRPORTS.find((a) => a.code === code);
    const startPos: LatLon = resume ? { lat: resume.lat, lon: resume.lon } : startAp ?? AIRPORTS[0];
    const streaming = this.d.world.kind === "google" || this.d.world.kind === "ion";
    const nearest = resume ? AIRPORTS.filter((a) => distance(startPos, a) < 30_000).sort((a, b) => distance(startPos, a) - distance(startPos, b))[0] : undefined;
    const nearStart = AIRPORTS.filter((a) => !streaming || a.code === code || a === nearest);
    const startEnds = nearStart.flatMap((a) => a.runway.ends);
    const hs = this.believableHeights(startEnds, await this.d.world.sampleHeights(startEnds));
    if (this.destroyed) return;
    const measured = new Map(nearStart.map((a, i) => [a.code, [hs[2 * i], hs[2 * i + 1]] as const]));
    for (const a of nearStart) this.runwayMeasured.add(a.code);
    this.allRunways = AIRPORTS.map((a) => {
      const m = measured.get(a.code);
      const [e0, e1] = a.runway.ends;
      // One end measured: the other from it and the published difference between the two.
      const h0 = m?.[0] ?? (m?.[1] !== undefined ? m[1] + (e0.elevFt - e1.elevFt) * FT : this.fallbackHeight(e0.elevFt, e0));
      const h1 = m?.[1] ?? (m?.[0] !== undefined ? m[0] + (e1.elevFt - e0.elevFt) * FT : this.fallbackHeight(e1.elevFt, e1));
      return makeRunway(a, e0, e1, h0, h1, m?.[0] !== undefined || m?.[1] !== undefined);
    });
    // The departure runway first (the loading screen waits for it), then all the others.
    const startRwy = this.allRunways.find((r) => r.airport.code === code);
    if (startRwy) this.addRunwayVisuals(startRwy);
    await Promise.all([this.view.load(), this.groundShapesReady(), this.startScreens(), this.startPilot()]);
    if (this.destroyed) return;
    for (const r of this.allRunways) if (r !== startRwy) this.addRunwayVisuals(r);
    this.d.audio.startEngine(this.engineKind);
    this.d.hud.show("FREE", "—");
    this.d.hud.setRouteShown(this.navTarget !== null);
    this.d.hud.setSandbox(true);
    this.d.hud.setHeli(this.heli, this.tilt);
    this.d.hud.setAutoFlaps(this.autoFlaps);
    this.startStunts();
    this.d.hud.setStunts(!!this.stunt);
    this.d.hud.setRudder((!!this.d.realism || !!this.stunt) && !this.heli);
    this.startFreeAt(airportByCode(code), this.d.spawnSlot ?? 0);
    if (this.d.net?.inGroup) {
      this.friends = this.makeFriends(this.d.net);
      if (this.d.announceWhere !== false) this.d.net.setWhere(code);
    }
    this.wind = pickWind(this.d.wind ?? "off");
    if (resume) this.applySnapshot(resume);
    else if (this.d.highStart && this.ac.blackbird) this.startHigh();
    else if (this.d.walkStart) this.walkStartPending = true;
    else void this.say(LINES.freeIntro);
  }

  /** The Blackbird, already cruising above the airport: 80,000 feet and Mach 3 (from the ground it takes a quarter of an hour). */
  private startHigh(): void {
    const alt = 80_000 * FT - this.dep.mslOffset;
    this.applySnapshot({
      v: 1, aircraft: this.ac.id, airport: this.dep.airport.code, worldKind: this.d.world.kind, refHeight: this.dep.hEnd,
      lat: this.s.lat, lon: this.s.lon, alt, heading: this.s.heading, pitch: 5, bank: 0, gamma: 0, speed: 3 * speedOfSound(alt), vs: 0,
      throttle: 0.85, flaps: 0, gearDown: false, onGround: false, navTarget: null, landedAt: null, from: null, savedAt: 0,
    });
    this.lastMach = 3;
    this.said.add("bbClimb").add("bbMach3").add("bbLevel");
    void this.say(LINES.blackbirdHigh);
  }

  private bbSlowAt = 0;
  /** The Blackbird: how to get it up to Mach 3, and to come back in time. */
  private blackbirdHints(mach: number): void {
    const s = this.s;
    if (s.onGround || this.timed) return;
    const ft = s.alt / FT;
    if (ft > 26_000 && mach > 0.8 && mach < 1) this.sayOnce("bbLevel", LINES.blackbirdLevel);
    if (mach > 1.25 && ft < 60_000) this.sayOnce("bbClimb", LINES.blackbirdClimb);
    // Hauled up too slowly, it hangs on its engines and can't climb (with Real controls nobody lowers the nose for you).
    if (ft > 38_000 && mach < 1 && indicated(s.speed, s.alt) < 235 * KT && this.time > this.bbSlowAt) {
      this.bbSlowAt = this.time + 60;
      this.d.hud.toast("Too slow to climb up here: lower the nose, full power, past Mach 1.3, then climb", "info");
    }
    if (mach > 3) this.sayOnce("bbMach3", LINES.blackbirdMach3);
    if (ft > 79_000 && mach > 2.5 && this.time > 25) this.sayOnce("bbTop", LINES.blackbirdTop);
    if (mach > 1.8 && this.d.controls.state.throttle < 0.3) this.sayOnce("bbDown", LINES.blackbirdDown);
  }

  /** Where the Free Flight is right now (null when not in a resumable state). */
  snapshot(): FreeSnapshot | null {
    if (this.mission.kind !== "sandbox" || this.phase !== "free" || !this.s) return null;
    const s = this.s;
    return {
      v: 1,
      aircraft: this.ac.id,
      airport: this.dep.airport.code,
      worldKind: this.d.world.kind,
      refHeight: this.dep.hEnd,
      lat: s.lat,
      lon: s.lon,
      alt: s.alt,
      heading: s.heading,
      pitch: s.pitch,
      bank: s.bank,
      gamma: s.gamma,
      speed: s.speed,
      vs: s.vs,
      throttle: s.throttle,
      flaps: s.flaps,
      gearDown: s.gearDown,
      onGround: s.onGround,
      navTarget: this.navTarget?.code ?? null,
      landedAt: this.landedAt,
      from: this.freeFrom?.code ?? null,
      savedAt: Date.now(),
    };
  }

  private applySnapshot(r: FreeSnapshot): void {
    const s = this.s;
    // Different worlds measure height differently (sea level vs. the ellipsoid): re-anchor.
    const shift = r.worldKind === this.d.world.kind ? 0 : this.dep.hEnd - r.refHeight;
    Object.assign(s, {
      lat: r.lat,
      lon: r.lon,
      alt: r.alt + shift,
      heading: r.heading,
      pitch: r.pitch,
      bank: r.bank,
      gamma: r.gamma,
      speed: r.speed,
      vs: r.vs,
      throttle: r.throttle,
      flaps: r.flaps,
      gearDown: r.gearDown,
      onGround: r.onGround,
      nacelle: undefined, // (the Osprey's rotors: where their lever says)
    });
    if (this.heli) Object.assign(heliVelocity(s), { fwd: s.onGround ? 0 : s.speed, side: 0 });
    if (s.onGround) s.alt = this.groundHeightAt(s);
    else s.alt = Math.max(s.alt, this.groundHeightAt(s) + 30);
    this.d.controls.setThrottle(r.throttle, false);
    this.view.resetCameraHeading(r.heading);
    this.landedAt = r.landedAt;
    this.freeFrom = r.from ? AIRPORTS.find((a) => a.code === r.from) ?? null : null;
    this.airborneTime = s.onGround ? 0 : 30;
    if (r.navTarget) {
      this.navTarget = AIRPORTS.find((a) => a.code === r.navTarget) ?? null;
      this.d.hud.setRoute("FREE", this.navTarget ? this.navTarget.code : "—");
      // Resumed: count the trip from where it started, if we know it.
      if (this.navTarget) this.navStartDist = Math.max(distance(this.freeFrom ?? s, this.navTarget), distance(s, this.navTarget), 1);
      this.planRouteTo(this.navTarget); // (the route on the map and the pink line come back with it)
    }
    this.d.hud.setRouteShown(this.navTarget !== null);
  }

  /** Line up on the airport's preferred runway, ready to go. */
  private startFreeAt(ap: Airport, slot = 0): void {
    const base = this.allRunways.find((r) => r.airport.code === ap.code)!;
    const pref = base.end.id === ap.runway.preferred ? base : makeRunway(ap, base.other, base.end, base.hOther, base.hEnd, base.measured);
    // Flying with friends: each player a little further along (up to a third of the runway).
    this.lineUp(pref, Math.min(60 + slot * 110, Math.max(60, pref.length / 3)));
  }

  /** Free Flight: lined up at the start of this runway, engine idling, ready to go. */
  private lineUp(r: RunwayInUse, along = 60): void {
    const ap = r.airport;
    this.dep = r;
    this.d.world.afterTeleport?.();
    const pos = runwayPoint(r, along);
    this.s = createState({ lat: pos.lat, lon: pos.lon, alt: this.groundHeightAt(pos), heading: r.heading, flaps: this.tilt ? 3 : this.heli ? 0 : 1, gearDown: true, onGround: true });
    this.view.resetCameraHeading(r.heading);
    this.d.controls.reset();
    this.speedbrakeOut = false;
    this.arrival = null;
    this.fieldStop = null;
    this.fieldRoll = false;
    this.liftoffAt = -100;
    this.freeFrom = null;
    this.landedAt = ap.code;
    this.airborneTime = 0;
    this.autopilot = null;
    // (30 s: on a slow iPad the fine map under the playne can still be arriving after 16 s.)
    this.startCheck = { next: this.time + 2, until: this.time + 30 };
    // Streaming maps: wait for known ground under the playne before it's put down (ground.ts).
    if (!this.d.world.drawnGround) this.startGroundHold();
    this.setPhase("free");
    this.hudPrompt(null);
  }

  /** After arriving: line up again at the start of the runway we landed on. */
  flyAgainFromHere(): void {
    // The Chinook just lifts off again from where it landed.
    if (this.heli) {
      this.stopFor(false);
      return;
    }
    if (!this.arrivedRunway) return;
    this.lineUp(this.arrivedRunway);
    this.d.audio.startEngine(this.engineKind);
    this.paused = false;
  }

  setNavTarget(a: Airport | null): void {
    this.navTarget = a;
    this.d.hud.setRoute("FREE", a ? a.code : "—");
    // The top bar shows how much of the way there you've come (hidden with no destination).
    if (a) this.navStartDist = Math.max(1, distance(this.s, a));
    this.d.hud.setRouteShown(a !== null);
    if (a) void this.say(tpl.nextStop(a.spoken));
    this.planRouteTo(a);
  }

  /** Plan (or re-plan) the curved route to the destination, with the pink line in the sky to follow. */
  private planRouteTo(a: Airport | null): void {
    if (!a || !this.s) {
      this.route = null;
      this.skyGuide?.clear();
      return;
    }
    const s = this.s;
    this.route = planRoute(s, s.heading, a, { direct: this.heli, turns: this.routeTurns() });
    this.routeIndex = 0;
    this.skyGuide ??= new SkyGuide(this.d.world.engine);
    const r = this.allRunways.find((x) => x.airport.code === a.code);
    const thrH = !r ? s.alt : !this.route.end || r.end.id === this.route.end.id ? r.hEnd : r.hOther;
    // Start the line a little above the playne if it's sitting on the ground.
    const startAlt = s.onGround ? s.alt + 150 : s.alt;
    this.skyGuide.set(this.route.points, this.route.finalIndex, startAlt, thrH, this.route.end ? aimAt(this.route.end) : undefined);
  }

  /** The turns this playne makes at its speed now (none for the Chinook: it flies straight there). */
  private routeTurns(): Turns {
    const s = this.s!;
    return turnsFor({ speed: s.speed, vclimb: this.p.vclimb, vapp: this.p.vapp, fighter: this.ac.kind === "fighter", onGround: s.onGround });
  }

  /** Keep track of progress along the route; re-plan if the playne wanders well off it. */
  private followRoute(dt: number): void {
    if (!this.route || !this.navTarget) return;
    this.routeCheck -= dt;
    if (this.routeCheck > 0) return;
    this.routeCheck = 1;
    const n = nearestIndex(this.route.points, this.s, this.routeIndex, 6);
    // (Wider turns get more room: a fast jet rolling into a 5 km turn a little late is still on it.)
    if (offRoute(this.route.points, this.s, n.index) > Math.max(1800, this.routeTurns().first * 0.5) && !this.s.onGround) {
      this.planRouteTo(this.navTarget);
      return;
    }
    if (n.index !== this.routeIndex) {
      this.routeIndex = n.index;
      this.skyGuide?.draw(n.index);
    }
  }

  /** How loud the playne's own engine is where you walk (0..1). */
  private engineHeard(): number {
    const w = this.walker;
    if (!w) return 1;
    if (w.inside && !this.guestOf) return this.s.onGround ? 0.6 : 1;
    const away = Math.max(0, distance({ lat: w.lat, lon: w.lon }, this.s) - this.ac.shape.length * 0.3);
    return 0.85 / (1 + (away / 14) ** 1.3);
  }

  /** On foot (out of the seat, or out of the playne). */
  get walking(): boolean {
    return !!this.walker;
  }

  openMap(): void {
    if (this.mission.kind !== "sandbox" || !this.s) return;
    this.autopilot = { heading: this.ac.biplane ? trackOf(this.s) : this.s.heading, alt: Math.max(this.s.alt, this.groundHeightAt(this.s) + 150), ias: Math.max(indicated(this.s.speed, this.s.alt), this.p.vapp * 1.1, stallSpeed(this.p, this.s.flaps) * 1.25) };
    if (!this.s.onGround) void this.say(LINES.mapAutopilot, true);
    this.d.hud.openBigMap({ pos: this.s, heading: this.ac.biplane ? trackOf(this.s) : this.s.heading, target: this.navTarget, route: this.route ? this.route.points.slice(this.routeIndex + 1) : null, direct: this.heli, turns: this.routeTurns() }, (a: Airport | null) => {
      this.setNavTarget(a);
      if (!a) void this.say(LINES.routeCleared, true);
    }, () => {
      if (!this.walkAutopilot) this.autopilot = null;
    });
  }

  /** Runway (either direction) the point is over or lined up with. */
  private runwayNear(p: LatLon, alongMargin: number, xMargin: number): { r: RunwayInUse; s: number; x: number; reversed: boolean } | null {
    let best: { r: RunwayInUse; s: number; x: number; reversed: boolean } | null = null;
    for (const r of this.allRunways) {
      if (distance(p, r.end) > r.length + alongMargin + 2000) continue;
      const c = runwayCoords(r, p);
      if (c.s > -alongMargin && c.s < r.length + alongMargin && Math.abs(c.x) < xMargin) {
        if (!best || Math.abs(c.x) < Math.abs(best.x)) best = { r, s: c.s, x: c.x, reversed: false };
      }
    }
    return best;
  }

  /** The Chinook flies with its own helicopter controls (src/sim/heli.ts). */
  private get heli(): boolean {
    return isHelicopter(this.ac);
  }

  private get engineKind(): Parameters<Audio["startEngine"]>[0] {
    return this.ac.tiltrotor ? "tiltrotor" : this.ac.blackbird ? "blackbird" : this.ac.biplane ? "stunt" : this.ac.kind;
  }

  /** The Osprey: a helicopter whose rotors tilt forward (tiltrotor.ts). */
  private get tilt(): boolean {
    return !!this.ac.tiltrotor;
  }

  /** The stunt biplane: its flying, stunts, airshow and smoke (stuntFlight.ts). */
  stunt: StuntFlight | null = null;
  /** A stunt flown by the player (main.ts pays for a first one); the airshow's card. */
  onStunt: (d: StuntDone) => number = () => 0;
  onShowOver: (r: ShowResult) => void = () => {};

  private startStunts(): void {
    if (!__TEST3__ || !this.ac.biplane) return;
    this.stunt = new StuntFlight(this.d.world.engine, {
      toast: (t, k) => this.d.hud.toast(t, k),
      sfx: (n) => this.d.audio.sfx(n === "cheer" ? "hoop" : n),
      done: (d) => {
        const w = this.onStunt(d);
        if (w > 0) setTimeout(() => !this.destroyed && this.d.hud.toast(`First ${figure(d.id).name.toLowerCase()}! +${w} Wings`, "good"), 1800);
      },
      showOver: (r) => this.onShowOver(r),
    }, this.d.smokeColor ?? 0);
  }

  /** Where the airshow is: the runway close by, or the nearest airport's. */
  private showCentre(): LatLon {
    const n = this.runwayNear(this.s, 4000, 4000);
    return n ? { lat: (n.r.end.lat + n.r.other.lat) / 2, lon: (n.r.end.lon + n.r.other.lon) / 2 } : this.s;
  }

  /** The stunt panel's choices. */
  stuntAsk(what: { figure: FigureId } | { color: number } | "show" | "stop" | "smoke"): void {
    const st = this.stunt;
    if (!st || this.phase !== "free" || this.walker) return;
    if (what === "smoke") st.toggleSmoke();
    else if (what === "show") st.startShow(this.showCentre());
    else if (what === "stop") st.endShow(st.clock?.begun ?? false);
    else if ("color" in what) {
      st.color = what.color;
      st.smokeOn = true;
    } else if (this.s.onGround) this.d.hud.toast("Take off first, then pick it again", "info");
    else st.showMe(what.figure);
  }

  private updateFree(dt: number): void {
    // A start waiting for known ground under the playne: nothing moves until it's placed.
    if (this.groundHold) {
      this.holdGround();
      return;
    }
    // The map's autopilot never outlives the map: the yoke is yours the moment it closes, however it closed.
    if (this.autopilot && !this.walkAutopilot && !this.d.hud.bigMapOpen) this.autopilot = null;
    this.refreshNearbyRunways();
    this.checkStartGround();
    this.followRoute(dt);
    if (this.heli) {
      this.updateHeli(dt);
      return;
    }
    const s = this.s;
    // Breaking the sound barrier (the fighter can).
    const mach = s.speed / speedOfSound(s.alt);
    if (mach >= 1 && this.lastMach < 1 && this.time - this.lastBoom > 20) {
      this.lastBoom = this.time;
      this.d.audio.sfx("boom");
      this.view.shake = 0.4;
      // Just the boom and the vapour cone: no co-pilot line (the owner's call).
    }
    this.lastMach = mach;
    if (this.ac.blackbird) this.blackbirdHints(mach);
    const c = this.d.controls.state;
    const p = this.p;
    const read = this.groundAt(s);
    const ground = read.h;
    const agl = s.alt - ground;
    const crashes = this.d.crashes;
    const ap = this.autopilot;
    const near = this.runwayNear(s, 7000, 400);
    // Which way along the runway are we pointing?
    let rwHdg: number | null = null;
    let rwyAgl: number | null = null;
    let aligned = false;
    if (near) {
      const fwd = near.r.heading;
      const back = (near.r.heading + 180) % 360;
      rwHdg = Math.abs(angleDiff(s.heading, fwd)) < Math.abs(angleDiff(s.heading, back)) ? fwd : back;
      aligned = Math.abs(angleDiff(s.heading, rwHdg)) < 35;
      rwyAgl = s.alt - runwayHeight(near.r, Math.max(0, Math.min(near.r.length, near.s)));
    }
    const overRunway = !!near && Math.abs(near.x) < near.r.airport.runway.widthFt * FT * 0.5 + 30 && near.s > -100 && near.s < near.r.length + 100;
    const landingZone = !!near && aligned && !s.onGround && (rwyAgl ?? 999) < 700;
    // Wheels down, power back, landing speed: the pilot means to land (maybe in a field), so
    // Ground Buddy steps aside and the co-pilot flares over whatever ground is below.
    const landingConfig = !s.onGround && !landingZone && (s.gearDown || this.ac.shape.fixedGear) && c.throttle < 0.25 && indicated(s.speed, s.alt) < p.vapp * 1.5;

    const g: Guidance = {
      heavy: !!this.d.heavy,
      targetHeading: null,
      targetVs: 0,
      targetSpeed: null,
      agl,
      runwayAgl: landingZone ? rwyAgl : landingConfig ? agl : null,
      landing: crashes || landingZone || landingConfig,
      // Free Flight: the co-pilot only flares for you if the grown-up setting allows it.
      autoFlare: this.d.assistLevel <= 3 && !!this.d.freeHelp,
      groundHeading: null,
      wantRotate: true,
      autoRotate: false,
      powerGlide: !landingZone && !this.d.autoSpeed,
      // Free Flight: full stick is a 60-degree steep turn (the fighter can roll much further; jets
      // with speed to spare, up to their g limit).
      maxBank: tightestBank(s, p, 60, this.d.realControls ? 0 : c.pitch),
    };
    let roll = c.roll;
    let pitch = c.pitch;
    let level = this.d.realControls ? REAL_CONTROLS : Math.max(2, this.d.assistLevel);

    // Edge of the map: the co-pilot takes the controls and turns firmly back toward the middle.
    const edgeErr = this.edgeTurn();
    if (edgeErr !== null) {
      roll = 0;
      g.targetHeading = (s.heading + edgeErr + 360) % 360;
    }

    if (ap && !s.onGround) {
      roll = 0;
      pitch = 0;
      level = 1;
      if (edgeErr === null) g.targetHeading = ap.heading;
      g.targetVs = clamp((ap.alt - s.alt) * 0.15, -5, 5);
      g.targetSpeed = ap.ias;
    }

    let throttle: number | null = c.throttle;
    let brake = c.brake;
    if (s.onGround) {
      if (ap) {
        throttle = 0;
        brake = 1;
      }
      // Centerline helper on a runway when the stick is centred (if the co-pilot helps).
      if (this.d.freeHelp && overRunway && rwHdg !== null && Math.abs(roll) < 0.1) g.groundHeading = rwHdg;
      // Taking off (power up, past rotation speed): hint to pull back.
      if (indicated(s.speed, s.alt) > p.vr && c.throttle > 0.5 && !this.said.has("pullHint")) {
        this.said.add("pullHint");
        void this.say(LINES.pullToTakeoff);
        this.hudPrompt("pull");
      }
      if (c.throttle <= 0.5 || indicated(s.speed, s.alt) < p.vr * 0.8) this.hudPrompt(null);
      if (s.speed < 25 * KT) brake = Math.max(brake, c.throttle < 0.15 ? 0.4 : 0);
    } else {
      if (ap) {
        throttle = null; // autopilot holds the speed it had when the map opened
      } else if (this.d.autoSpeed) {
        // Optional kid mode: the lever chooses a speed and the co-pilot works the power.
        const slow = Math.max(p.vapp * 0.95, stallSpeed(p, s.flaps) * 1.22);
        g.targetSpeed = slow + c.throttle * (p.speedLimit - slow);
        throttle = null;
      }
      // Otherwise the lever is the real throttle: idle power and the plane slows, then glides down.
      this.freeFlightHints(agl);
      // Lined up with a runway and stick centred: help down the glide path (unless powering up to go around).
      if (this.d.freeHelp && landingZone && near && !(this.stunt && !this.calm()) && Math.abs(pitch) < 0.08 && !ap && c.throttle < 0.8) {
        this.sayOnce(`land-${near.r.airport.code}-${Math.floor(this.time / 60)}`, LINES.landingHelp);
        const dir = rwHdg === near.r.heading ? 1 : -1;
        const aim = aimAt(dir > 0 ? near.r.end : near.r.other);
        const sTd = dir > 0 ? near.s - aim : near.r.length - aim - near.s;
        const wantAlt = runwayHeight(near.r, dir > 0 ? Math.max(aim, near.s) : Math.min(near.r.length - aim, near.s)) + Math.max(0, -sTd) * Math.tan(GLIDE);
        g.groundVs = (dir * s.speed * (near.r.hOther - near.r.hEnd)) / Math.max(1, near.r.length);
        g.targetVs = -s.speed * Math.tan(GLIDE) + clamp((wantAlt - s.alt) * 0.15, -4, 3);
        g.targetSpeed = Math.min(g.targetSpeed ?? Infinity, p.vapp + 5 * KT);
        g.glidePath = true;
        throttle = null;
        // Pointing a little into any crosswind ("crabbing") so the track runs down the centreline.
        if (Math.abs(roll) < 0.08) g.targetHeading = rwHdg! - clamp(near.x * (dir > 0 ? 0.12 : -0.12), -25, 25) + windCorrection(this.wind, rwHdg!, s.speed);
      }
    }

    const cmd = computeCommands(level, { roll, pitch, throttle, brake }, g, s, p, this.mem, dt);
    if (this.d.realism) {
      cmd.rudder = c.slide;
      // F-16: after touchdown, stick back at idle holds the nose up to brake on the air.
      cmd.aerobrake = this.ac.kind === "fighter" && !this.ac.blackbird && s.onGround && c.pitch > 0.3 && c.throttle < 0.3 && this.time - this.liftoffAt > 8;
    }
    // Turning back from the edge: a firm banked turn (the gentle helper is far too slow at speed).
    if (edgeErr !== null) {
      const maxBank = this.ac.kind === "fighter" && !this.ac.blackbird ? 75 : 60;
      cmd.targetBank = clamp(edgeErr * 1.5, -maxBank, maxBank);
    }
    this.slowingDown(cmd, landingZone, c.throttle);
    // Coming down to land away from a runway, too fast: say so before the wheels touch (over a runway, slowingDown does).
    if (!s.onGround && !landingZone && s.gearDown && !this.ac.shape.fixedGear && !ap && agl < 100 && s.vs < -0.5 && this.time - this.liftoffAt > 20 && indicated(s.speed, s.alt) > p.vapp * 1.5) this.tooFastToLand();
    this.flapRelief();
    this.lastCmd = { targetBank: cmd.targetBank, targetVs: cmd.targetVs };
    const wasGround = s.onGround;
    this.spoilersOut = cmd.spoilers ?? 0;
    // The ground is always solid (ground.ts); what a touchdown means is decided below.
    const preAlt = s.alt;
    let events: StuntEvent[];
    if (this.stunt) {
      // (The map's autopilot, the turn back at the map's edge and the landing help fly it by bank and climb.)
      const held = !s.onGround && (!!ap || edgeErr !== null || !!g.glidePath);
      events = this.stunt.step(s, { roll: c.roll, pitch: c.pitch, rudder: c.slide, throttle: held ? cmd.throttle : (throttle ?? cmd.throttle), brake: cmd.brake, hold: held ? { bank: cmd.targetBank, vs: cmd.targetVs } : null },
        { groundHeight: ground, grass: s.onGround && !overRunway, stays: !!this.d.realControls, realism: !!this.d.realism, realStall: !!this.d.realStalls, guard: !crashes || (!this.d.realControls && c.pitch > -0.3), groundHeading: g.groundHeading }, dt);
    } else events = step(s, cmd, p, { groundHeight: ground, surface: overRunway || !s.onGround ? "runway" : "grass", real: !!this.d.realControls, realStall: !!this.d.realStalls && !p.protectedEnvelope, realism: !!this.d.realism, heavy: !!this.d.heavy }, dt);
    this.blowWind(dt);

    for (const e of events) {
      if (this.stunt && (e.type === "stall" || e.type === "stall-recovered" || e.type === "stall-warning")) {
        // (Part of the fun in this one: the shake of it, no alarm.)
        if (e.type !== "stall-recovered") this.view.shake = Math.max(this.view.shake, 0.12);
        continue;
      }
      if (e.type === "spin" && !this.stunt?.showing) this.d.hud.toast("Spin! Let go to stop it", "info");
      if (e.type === "stall-warning") {
        this.sayOnce(`stallWarn${Math.floor(this.time / 20)}`, LINES.stallWarning);
        this.view.shake = Math.max(this.view.shake, 0.25); // the stick shaker
      }
      if (e.type === "stick-pusher") this.sayOnce(`pusher${Math.floor(this.time / 20)}`, LINES.stickPusher);
      if (e.type === "bounce") {
        this.d.audio.sfx("thunk");
        this.sayOnce(`bounce${Math.floor(this.time / 10)}`, LINES.bounce);
      }
      if (e.type === "stall") {
        void this.say(LINES.stall, true);
        this.d.hud.toast("STALL!", "big");
      }
      if (e.type === "stall-recovered") void this.say(LINES.stallRecovered, true);
      if (e.type === "liftoff") {
        this.liftoffAt = this.time;
        this.leftGround(overRunway && near ? near.r.airport : null);
        this.said.delete("pullHint");
        this.said.delete("freeFlapsUp");
        if (!this.ac.shape.fixedGear && !this.arrival && !this.fieldStop) {
          void this.say(LINES.positiveRate, true);
          this.hudPrompt("gear");
        }
      }
      if (e.type === "touchdown") {
        // A landing only on known ground or when landing, and only coming down onto it: else a
        // strike (ground.ts), never a "great landing" while flying past.
        // (Landing: lined up with a runway or wheels down and power back, slow enough to land.)
        // (Or a hop on the takeoff roll: back down within 8 s of lifting off.)
        // (Wheels down at landing speed is a landing whatever the power: with 25% as the limit, every gentle
        // touchdown away from the main runway was a crash in the F-16, which carries that much all the way in.
        // Owner, 29 Dec 2026.)
        const wheels = s.gearDown || !!this.ac.shape.fixedGear;
        const landing = ((landingZone || wheels) && indicated(s.speed, s.alt) < p.vapp * 1.6) || this.time - this.liftoffAt < 8;
        const kind = touchdownKind({ known: read.known, intent: landing, jumpM: ground - preAlt, popped: landing && wheels && ground - preAlt > REVEAL_M && this.groundPopped(preAlt) });
        this.noteTouch(kind, read, e.sinkFpm, ground - preAlt);
        if (kind === "strike" && wheels && !landing && ground - preAlt <= REVEAL_M && this.skipsOff(e.sinkFpm, overRunway)) continue;
        if (kind === "strike") {
          this.strike(read, !wheels ? WHEELS_UP : ground - preAlt > REVEAL_M ? HIT_SOMETHING : `Too fast to land: ${this.knots()} knots. Slow to about ${this.landingKnots()} first.`);
          if (this.phase !== "free") return;
          continue;
        }
        if (!wheels) {
          // On its belly: a crash on a runway like anywhere else (owner, 2 Jan 2027). Back down right after lifting off, the
          // wheels hadn't folded yet.
          if (this.time - this.liftoffAt < 8) this.setGear(true);
          else if (crashes) {
            this.strike(read, WHEELS_UP);
            if (this.phase !== "free") return;
            continue;
          }
        }
        this.onFreeTouchdown(e.sinkFpm, overRunway, near);
        if (this.d.realism && this.ac.kind === "fighter" && !this.ac.blackbird && this.time - this.liftoffAt > 8) this.sayOnce("aerobrakeTip", LINES.aerobrake);
      }
    }
    if (!wasGround && !s.onGround) this.airborneTime += dt;
    // Well clear of the field after taking off from it: back to the normal checks.
    if (this.fieldRoll && !s.onGround && this.time - this.liftoffAt > 10) this.fieldRoll = false;
    this.checkFreeStops();
    // Rolling over rough ground (steep, water, or into something) is a crash; a flat open field is
    // fine. Taking off from a field, only really steep ground or water counts (a field that was
    // fine to land on gets bumpier further along).
    // (Taxiways, aprons and an airport's other runways are never rough ground.)
    if (s.onGround && this.phase === "free" && crashes && !overRunway && s.speed > 20 * KT && this.frame % 4 === 0 && !this.airportGrounds(s) && !this.fieldOk(s, this.fieldRoll ? 0.25 : 0.09)) this.crash("The ground there was too steep or wet to roll on.");
    // Bumping into trees, houses and airport buildings (crashes on; only near the ground).
    if (crashes && this.phase === "free" && s.speed > 20 * KT && agl < 90) {
      const top = this.d.world.obstacleTop(s, this.ac.shape.span * 0.4);
      if (top !== null && s.alt < top - 0.5) this.crash("The playne hit a tree or a building.");
    }

    // Landmarks close by get a shout-out.
    if (!s.onGround && agl < 3000) {
      for (const l of LANDMARKS) {
        if (!this.landmarksSaid.has(l.id) && distance(s, l) < 4000) {
          this.landmarksSaid.add(l.id);
          void this.say(tpl.landmark(l.spoken, l.fact));
        }
      }
    }
  }

  /**
   * The wheels left the ground. Right after a landing that may be only a skip: the bonus for a first takeoff was paid for
   * it, and the landing's card never came (owner, 29 Dec 2026, the Blackbird). So it counts as leaving a bit later, in
   * checkFreeStops.
   */
  private leftGround(from: Airport | null): void {
    this.leaving = { from, alt: this.s.alt };
    if (!this.arrival && !this.fieldStop) this.freeFrom = from;
  }

  /** Stopped safely after a landing: at an airport (welcome!) or in a field. What next? */
  private checkFreeStops(): void {
    const s = this.s;
    if (this.arrival && s.onGround && s.speed < 0.5 && this.phase === "free") {
      const a = this.arrival;
      this.arrival = null;
      this.arrivedRunway = a.runway;
      this.stopFor(true);
      this.onArrived(a.airport);
    }
    // Off the ground: a takeoff once it has lasted (a skip after touchdown is still the landing, and
    // so is any float with the power at idle: the Blackbird does that when it lands fast with the nose held up).
    if (s.onGround) this.leaving = null;
    else if (this.leaving && !(this.arrival && !this.heli && this.d.controls.state.throttle < 0.2) && (this.time - this.liftoffAt > 8 || s.alt - this.leaving.alt > (this.heli ? 15 : 60))) {
      const a = this.leaving.from;
      this.leaving = null;
      this.arrival = null;
      this.fieldStop = null;
      this.freeFrom = a;
      if (a) this.takeoffFrom(a);
    }
    if (this.fieldStop && s.onGround && s.speed < 0.5 && this.phase === "free") {
      const earned = this.fieldStop.earned;
      this.fieldStop = null;
      this.stopFor(true);
      this.onFieldStop(this.nearestAirport(), earned);
    }
    if (this.fieldStop && !s.onGround) this.fieldStop = null;
  }

  /**
   * Free Flight in the Chinook: lever = lift, stick = forward/slow and turn. Lifts off and lands
   * anywhere flat (airports, fields, big flat roofs); not on water or steep slopes.
   */
  private updateHeli(dt: number): void {
    const s = this.s;
    const c = this.d.controls.state;
    const crashes = this.d.crashes;
    const read = this.groundAt(s);
    const ground = read.h;
    let touch = ground;
    // Roofs and treetops count as the ground once you're above them (land on a big building!).
    // With crashes on, flying into the side of one is a crash.
    const top = this.d.world.obstacleTop(s, 8);
    let onTop = false;
    if (top !== null && top > ground) {
      if (crashes && !s.onGround && s.alt < top - 1 && s.speed > 8 * KT) {
        this.crash(HIT_SOMETHING);
        return;
      }
      if (s.alt >= top - 2.5) {
        touch = top;
        onTop = true;
      }
    }
    let collective = c.throttle;
    let fwd = -c.pitch;
    let turn = c.roll;
    const ap = this.autopilot;
    if (ap && !s.onGround) {
      // Big map open: keep going the same way at the same height.
      fwd = 0;
      turn = clamp(angleDiff(ap.heading, s.heading) / 30, -1, 1);
      collective = clamp(0.5 + (ap.alt - s.alt) * 0.01, 0.1, 0.9);
    }
    // The Osprey with its rotors forward: the lever is power, the stick climbs and dives.
    const forward = this.tilt && nacelleOf(s) < 45;
    const climb = ap && !s.onGround ? clamp((ap.alt - s.alt) * 0.02, -1, 1) : c.pitch;
    if (forward && ap) collective = c.throttle;
    const edgeErr = this.edgeTurn();
    if (edgeErr !== null) turn = clamp(edgeErr / 20, -1, 1);
    const wasGround = s.onGround;
    const slide = ap || edgeErr !== null ? 0 : c.slide;
    const preAlt = s.alt;
    const env = { groundHeight: touch, cushion: !crashes, taxi: !!this.d.realism || this.tilt, air: !!this.d.rotorAir && !ap && !forward, thin: warmAirRatio(s.alt) };
    const events = this.tilt ? stepTilt(s, { lever: collective, fwd, turn, slide, climb }, this.ac, env, dt) : stepHeli(s, { collective, fwd, turn, slide }, CHINOOK_PERF, env, dt);
    if (this.tilt) this.ospreyHints(s.alt - touch, c.pitch);
    this.blowWind(dt);
    for (const e of events) {
      if (e.type === "nacelle-wait") {
        // The real playne's computers do the same: no tilting outside the safe speeds.
        const key = `nacelleWait-${e.why}-${s.flaps}`;
        if (!this.said.has(key)) {
          this.said.add(key);
          this.d.hud.toast(e.why === "fast" ? "Slowing down first: too fast to lift the rotors" : "Rotors waiting for more speed: fly forward", "info");
        }
      }
      if (e.type === "settling") {
        this.d.hud.toast("Sinking in your own downwash: fly forward!");
        this.view.shake = Math.max(this.view.shake, 0.3);
      }
      if (e.type === "liftoff") {
        this.liftoffAt = this.time;
        this.leftGround(this.airportWithin(2000));
        this.sayOnce("heliLiftoff", LINES.heliLiftoff);
      }
      if (e.type === "touchdown") {
        // The Chinook lands anywhere slow; fast into unknown ground, or ground jumping up past
        // it, is a strike (ground.ts).
        const kind = onTop ? "landing" : touchdownKind({ known: read.known, intent: e.speedKt < (this.tilt ? 90 : 40), jumpM: touch - preAlt });
        this.noteTouch(kind, read, e.sinkFpm, touch - preAlt);
        if (kind === "strike") {
          this.strike(read, touch - preAlt > REVEAL_M ? HIT_SOMETHING : `Too fast to land: ${Math.round(e.speedKt)} knots over the ground. Slow right down first.`);
          if (this.phase !== "free") return;
          continue;
        }
        this.onHeliTouchdown(e.sinkFpm, e.speedKt, onTop);
      }
    }
    if (!wasGround && !s.onGround) this.airborneTime += dt;
    this.checkFreeStops();
    if (!s.onGround && s.alt - ground < 3000) {
      for (const l of LANDMARKS) {
        if (!this.landmarksSaid.has(l.id) && distance(s, l) < 4000) {
          this.landmarksSaid.add(l.id);
          void this.say(tpl.landmark(l.spoken, l.fact));
        }
      }
    }
  }

  /**
   * Edge of the playable map: once the playne strays past it heading outward, the co-pilot takes
   * the controls and turns back toward the middle, handing them back as soon as the nose points
   * roughly inward (within 45°). Pointing inward already? No takeover at all.
   * Returns how far to turn (degrees, + = right), or null when not needed.
   */
  private edgeTurn(): number | null {
    const s = this.s;
    // The offline maps' own area, or (3D map) a generous box around the lower 48 states.
    const B = areaAt(s.lat, s.lon) ?? { south: 21.5, north: 52.5, west: -128, east: -64 };
    // (The Blackbird at Mach 3 needs 90 km to turn: it starts back sooner, as far as the map's size allows.)
    const early = this.ac.blackbird ? Math.min((s.speed * s.speed) / 9.81 / 111_000, (B.north - B.south) / 4, (B.east - B.west) / 4) : 0;
    const inside = (m: number) => s.lat > B.south + m && s.lat < B.north - m && s.lon > B.west + m && s.lon < B.east - m;
    const home = bearing(s, { lat: (B.north + B.south) / 2, lon: (B.east + B.west) / 2 });
    const err = angleDiff(home, s.heading);
    if (!this.edgeActive && !s.onGround && !inside(0.06 + early) && Math.abs(err) > 90) {
      this.edgeActive = true;
      if (this.time - this.edgeSaidAt > 30) {
        this.edgeSaidAt = this.time;
        void this.say(LINES.edge, true);
      }
    }
    if (!this.edgeActive) {
      this.edgeSide = 0;
      return null;
    }
    if (s.onGround || Math.abs(err) < 45) {
      this.edgeActive = false;
      return null;
    }
    // Say so all the while (at Mach 3 the turn takes minutes), and turn the way the pilot turns the yoke.
    if (this.time - this.edgeShownAt > 9) {
      this.edgeShownAt = this.time;
      this.d.hud.toast("Edge of the map: turning back", "info");
    }
    const roll = this.d.controls.state.roll;
    if (Math.abs(roll) > 0.2 && !this.autopilot) this.edgeSide = Math.sign(roll);
    if (this.edgeSide && Math.sign(err) !== this.edgeSide && Math.abs(err) > 60) return this.edgeSide * (360 - Math.abs(err));
    return err;
  }
  private edgeShownAt = -1e9;
  private edgeSide = 0;

  private airportWithin(m: number): Airport | null {
    const a = this.nearestAirport();
    return distance(this.s, a) < m ? a : null;
  }

  /** The Osprey: wheels up once it's away, down again before it lands, and when to tilt the rotors. */
  private ospreyHints(agl: number, stick: number): void {
    const s = this.s;
    if (s.onGround) {
      for (const k of [...this.said]) if (k.startsWith("nacelleWait") || k.startsWith("osprey")) this.said.delete(k);
      this.hudPrompt(null);
      return;
    }
    const up = nacelleOf(s) > 70, once = (key: string, line: Line) => {
      if (this.said.has(key)) return;
      this.said.add(key);
      void this.say(line);
    };
    // ("Automatic landing gear": down by themselves at the last moment.)
    if (this.d.autoGear && !s.gearDown && up && agl < 9 && s.vs < 0.2) this.setGear(true);
    if (up && s.flaps === 3 && agl > 45 && stick < 0.3) once("ospreyTilt", LINES.ospreyTilt);
    if (s.flaps === 0 && nacelleOf(s) < 2) once("ospreyPlayne", LINES.ospreyPlayne);
    const wantDown = !s.gearDown && up && s.vs < -0.5 && agl < 120, wantUp = s.gearDown && !up && s.vs > -2;
    if (s.gearDown || agl > 250) for (const k of ["wheelsUp1", "wheelsUp2"]) this.said.delete(k);
    if (wantDown) this.sayWheelsUp(agl < 20);
    else this.hudPrompt(wantUp ? "gear" : null);
  }

  private onHeliTouchdown(sink: number, speedKt: number, onTop: boolean): void {
    const s = this.s;
    const crashes = this.d.crashes;
    const bounce = (line: Line) => {
      s.onGround = false;
      s.alt += 3;
      s.vs = 2;
      void this.say(line, true);
    };
    const water = this.d.world.cartoon?.landAt(s.lat, s.lon) === 1;
    if (water) {
      // A real Chinook can set down on calm water and float (its bottom is sealed like a
      // boat's): gently and slowly, that is.
      // (The Osprey can't: too heavy on top. It lifts off again, or goes in.)
      if (this.tilt) {
        if (crashes) this.crash("The Osprey can't float. Set it down on land.");
        else bounce(LINES.ospreyWater);
      } else if (crashes && (sink > 500 || speedKt > 20)) this.crash(sink > 500 ? this.tooHard(sink) : `Too fast for the water: ${Math.round(speedKt)} knots. Slow right down first.`);
      else if (sink > 600 || speedKt > 25) bounce(LINES.heliWater);
      else {
        this.d.audio.sfx("whoosh");
        this.d.hud.toast("Splash!", "big");
        void this.say(LINES.heliFloat, true);
        this.freeFrom = null;
        this.airborneTime = 0;
      }
      return;
    }
    if (this.tilt && !s.gearDown) {
      if (this.time - this.liftoffAt < 8) this.setGear(true);
      else if (crashes) {
        this.crash(WHEELS_UP);
        return;
      }
    }
    const fast = `Too fast to land: ${Math.round(speedKt)} knots over the ground. Slow right down first.`;
    if (crashes && (sink > 900 || speedKt > (this.tilt ? 90 : 45))) {
      this.crash(sink > 900 ? this.tooHard(sink) : fast);
      return;
    }
    if (!onTop && !this.fieldOkHeli(s)) {
      if (crashes && (sink > 500 || speedKt > 25)) this.crash(sink > 500 ? this.tooHard(sink) : fast);
      else bounce(LINES.heliRough);
      return;
    }
    this.d.audio.sfx("thunk");
    const airport = this.airportWithin(2000);
    const hop = this.airborneTime < 15;
    this.airborneTime = s.onGround ? 0 : this.airborneTime;
    if (airport) {
      if (hop && this.landedAt === airport.code) return;
      const landing = sink < 120 ? "butter" : sink < 300 ? "smooth" : "firm";
      const stars = 1 + (sink < 300 ? 1 : 0) + (speedKt < 8 ? 1 : 0);
      this.d.hud.toast(landing === "butter" ? "BUTTER!" : landing === "smooth" ? "Smooth!" : "Firm!", "big");
      void this.say(LINES.heliLanded, true);
      void this.say(tpl.welcomeTo(airport.spoken));
      this.landedAt = airport.code;
      if (this.navTarget?.code === airport.code) this.setNavTarget(null);
      const from = this.freeFrom;
      this.freeFrom = null;
      const r = this.allRunways.find((x) => x.airport.code === airport.code) ?? null;
      this.arrival = r ? { airport, runway: r } : null;
      this.onLanded({ airport, stars, landing, from, distanceNm: from ? distance(from, airport) / NM : 0 });
      if (!r) {
        this.stopFor(true);
        this.onArrived(airport);
      }
      return;
    }
    // Anywhere else flat: a field landing. Small reward after a real flight (not a hop).
    this.d.hud.toast("Safe landing!", "big");
    void this.say(LINES.heliLanded, true);
    this.fieldStop = { earned: !hop };
    this.freeFrom = null;
  }

  /** Flat enough and clear enough for the Chinook's wheels (its rotors overhang, so obstacles count). */
  private fieldOkHeli(p: LatLon): boolean {
    const data = this.d.world.cartoon;
    if (data) {
      const h = (dx: number, dy: number) => data.height(p.lat + dy / 111320, p.lon + dx / (111320 * Math.cos(p.lat * DEG)));
      const c = h(0, 0);
      const slope = Math.max(Math.abs(h(15, 0) - c), Math.abs(h(-15, 0) - c), Math.abs(h(0, 15) - c), Math.abs(h(0, -15) - c)) / 15;
      if (slope > 0.12) return false;
    }
    return true;
  }

  /**
   * How real playnes slow down. In the air: idle power, then speedbrakes (jets). On the runway
   * with the power at idle: ground spoilers dump the lift, the reversers roar and the
   * autobrakes squeeze, just like an airliner's landing roll (and a rejected takeoff).
   */
  private slowingDown(cmd: Commands, landingZone: boolean, lever: number): void {
    const s = this.s;
    const p = this.p;
    const ias = indicated(s.speed, s.alt);
    if (s.onGround) {
      this.speedbrakeOut = false;
      // After a landing the autobrakes hold on all the way to a stop (lever near idle).
      if ((s.speed > 25 * KT || this.arrival || this.fieldStop) && (lever < 0.15 || this.fieldStop) && !this.autopilot) {
        cmd.brake = Math.max(cmd.brake, s.speed > 25 * KT ? 0.6 : 0.45);
        cmd.spoilers = 1;
        cmd.reverse = s.speed > 40 * KT;
        if (this.arrival || this.fieldStop) cmd.throttle = 0;
        // The Blackbird's big parachute, from 80 knots up (or already out).
        if (this.ac.blackbird) cmd.chute = s.speed > 80 * KT || (s.chute ?? 0) > 0;
        if (!this.said.has("autobrake") && s.speed > 50 * KT) {
          this.said.add("autobrake");
          void this.say(this.ac.blackbird ? LINES.blackbirdChute : p.reversers ? LINES.reversers : LINES.brakesOn);
        }
      }
      if (s.speed < 5 * KT) this.said.delete("autobrake");
      return;
    }
    // Fast on final: the co-pilot helps with the speedbrakes (and says so).
    if (landingZone && ias > p.vapp * 1.35) {
      const helps = p.speedbrakes && lever <= HELP_LEVER && (this.mission.kind !== "sandbox" || !!this.d.freeHelp);
      if (!this.said.has("tooFast")) {
        this.said.add("tooFast");
        void this.say(helps && !this.speedbrakeOut ? LINES.tooFastBrakes : LINES.tooFast);
      }
      if (helps && !this.speedbrakeOut) this.speedbrakeOut = this.speedbrakeByHelp = true;
    }
    if (!this.speedbrakeOut) this.speedbrakeByHelp = false;
    // (And puts its own away again once slow enough, or when the pilot asks for more power.)
    if (this.speedbrakeByHelp && (lever > HELP_LEVER + 0.05 || ias < p.vapp * 1.2)) this.speedbrakeOut = this.speedbrakeByHelp = false;
    if (!landingZone) this.said.delete("tooFast");
    // Pushing the power up puts the speedbrakes away, as on real jets.
    this.speedbrakeCanOpen = p.speedbrakes && lever <= SPEEDBRAKE_LEVER && !(landingZone && ias < p.vapp * 1.1);
    if (!this.speedbrakeCanOpen) this.speedbrakeOut = false;
    cmd.spoilers = this.speedbrakeOut ? 1 : 0;
  }

  /**
   * Coming down to land with the wheels up: with the co-pilot's tips on, a warning at 150 m and again at 45 m
   * (said, shown, and the Wheels button lights up). With "automatic landing gear" on, they come down by themselves just before the ground.
   */
  private wheelsWarning(agl: number): boolean {
    const s = this.s;
    if (s.gearDown || this.ac.shape.fixedGear || agl > 250) {
      this.said.delete("wheelsUp1");
      this.said.delete("wheelsUp2");
      return false;
    }
    const landing = s.vs < -0.5 && this.time - this.liftoffAt > 20 && indicated(s.speed, s.alt) < this.p.vapp * 1.6;
    if (agl > 150 || !landing) return false;
    if (this.d.autoGear && agl < 12) {
      this.setGear(true);
      return false;
    }
    this.sayWheelsUp(agl < 45);
    return true;
  }

  /** (One of the co-pilot's tips: with those off, nothing. Owner, 2 Jan 2027: never override the setting.) */
  private sayWheelsUp(last: boolean): void {
    if (this.freeQuiet) return;
    const key = last ? "wheelsUp2" : "wheelsUp1";
    if (!this.said.has(key)) {
      this.said.add(key);
      this.d.hud.toast("The wheels are still up!", "info");
      void this.say(LINES.gearDownPrompt, true);
    }
    this.hudPrompt("gear");
  }

  /** After takeoff: remind to raise the wheels and flaps (they add a lot of drag). */
  private freeFlightHints(agl: number): void {
    const s = this.s;
    if (this.timed) return;
    if (this.wheelsWarning(agl)) return;
    if (s.gearDown && !this.ac.shape.fixedGear && agl > 15 && agl < 600 && s.vs > 0) {
      this.hudPrompt("gear");
      return;
    }
    if (s.flaps > 0 && agl > 250 && (!s.gearDown || this.ac.shape.fixedGear) && s.vs > -1) {
      if (!this.said.has("freeFlapsUp")) {
        this.said.add("freeFlapsUp");
        void this.say(LINES.flapsUp);
      }
      this.hudPrompt("flaps");
      return;
    }
    this.hudPrompt(null);
  }

  /**
   * Could a playne land here? Flat (under ~5 degrees), dry, and clear of trees and buildings.
   */
  /**
   * The runway of the airport whose grounds this point is on (taxiways, aprons, other runways:
   * the game models only each airport's longest runway), or null.
   */
  private airportGrounds(p: LatLon): RunwayInUse | null {
    for (const r of this.allRunways) {
      if (Math.abs(r.end.lat - p.lat) > 0.06 || Math.abs(r.end.lon - p.lon) > 0.1) continue;
      const c = runwayCoords(r, p);
      if (c.s > -900 && c.s < r.length + 900 && Math.abs(c.x) < 1300) return r;
    }
    return null;
  }

  private fieldOk(p: LatLon, maxSlope = 0.09): boolean {
    const data = this.d.world.cartoon;
    // The offline map's terrain and water only where it has data (outside its area it reports
    // water everywhere, which made any roll off a runway in the rest of the country a crash).
    if (data && data.inside(p.lat, p.lon)) {
      if (data.landAt(p.lat, p.lon) === 1) return false;
      const h = (dx: number, dy: number) => data.height(p.lat + dy / 111320, p.lon + dx / (111320 * Math.cos(p.lat * DEG)));
      const c = h(0, 0);
      const slope = Math.max(Math.abs(h(40, 0) - c), Math.abs(h(-40, 0) - c), Math.abs(h(0, 40) - c), Math.abs(h(0, -40) - c)) / 40;
      if (slope > maxSlope) return false;
    }
    const top = this.d.world.obstacleTop(p, this.ac.shape.span * 0.6);
    return top === null || top < this.s.alt - 1;
  }

  private onFreeTouchdown(sink: number, overRunway: boolean, near: { r: RunwayInUse; s: number; x: number } | null): void {
    const s = this.s;
    // Wheels back down within a few seconds of lifting off (uneven ground, a gust of nose-down):
    // still the takeoff, not a landing. Only a hard hit counts.
    if (this.time - this.liftoffAt < 8 && sink < 900 && Math.abs(s.bank) < 30) {
      this.d.audio.sfx("chirp");
      return;
    }
    // (As hard as a runway takes: at 700 the F-16, a little slow, crashed in an open field.)
    const gentle = sink < 900 && Math.abs(s.bank) < 15;
    // On an airport's other runway or a taxiway: a landing at that airport like any other
    // (the game models only each airport's longest runway).
    if (!overRunway || !near) {
      const grounds = this.airportGrounds(s);
      if (grounds && sink < 900 && Math.abs(s.bank) < 25) {
        const c = runwayCoords(grounds, s);
        near = { r: grounds, s: c.s, x: c.x };
        overRunway = true;
      }
    }
    if (!overRunway || !near) {
      // Off the runway: an emergency landing works on flat, open, dry ground.
      if (gentle && this.fieldOk(s)) {
        this.d.audio.sfx("thunk");
        this.d.hud.toast("Safe landing!", "big");
        void this.say(LINES.emergencyLanding, true);
        // The brakes bring it to a stop; then a pop-up offers what's next. A short hop
        // (under 20 s in the air) doesn't earn the reward again.
        this.fieldStop = { earned: this.airborneTime > 20 };
        this.airborneTime = 0;
        this.freeFrom = null;
        return;
      }
      if (this.d.crashes) this.crash(sink >= 900 ? this.tooHard(sink) : Math.abs(s.bank) >= 15 ? "One wing was too low." : "That ground was too steep or wet to land on.");
      else {
        // Not a safe place: the co-pilot bounces us back up.
        s.onGround = false;
        s.alt += 2;
        s.vs = 3;
        s.gamma = 4;
      }
      return;
    }
    if (this.d.crashes && (sink > 900 || Math.abs(s.bank) > 25)) {
      this.crash(sink > 900 ? this.tooHard(sink) : "One wing was too low.");
      return;
    }
    this.d.audio.sfx("chirp");
    const sameLanding = !!this.arrival;
    // Which way did we land? Line up the same way for the next takeoff.
    const landedHdg = Math.abs(angleDiff(s.heading, near.r.heading)) < 90;
    this.arrival = { airport: near.r.airport, runway: landedHdg ? near.r : makeRunway(near.r.airport, near.r.other, near.r.end, near.r.hOther, near.r.hEnd, near.r.measured) };
    // (A short hop at the airport just landed at isn't paid again, but the card still comes once it stops.)
    if ((sameLanding || this.airborneTime < 15) && this.landedAt === near.r.airport.code) {
      this.airborneTime = 0;
      return;
    }
    const soft = sink < 400;
    const landing = sink < 150 ? "butter" : soft ? "smooth" : "firm";
    const centre = Math.abs(near.x) < 8;
    const stars = (soft ? 1 : 0) + (centre ? 1 : 0) + 1;
    this.d.hud.toast(landing === "butter" ? "BUTTER!" : landing === "smooth" ? "Smooth!" : "Firm!", "big");
    void this.say(landing === "butter" ? LINES.butter : landing === "smooth" ? LINES.smooth : LINES.firm, true);
    void this.say(tpl.welcomeTo(near.r.airport.spoken));
    this.landedAt = near.r.airport.code;
    this.airborneTime = 0;
    if (this.navTarget?.code === near.r.airport.code) this.setNavTarget(null);
    const from = this.freeFrom;
    this.freeFrom = null;
    this.onLanded({ airport: near.r.airport, stars, landing, from, distanceNm: from ? distance(from, near.r.airport) / NM : 0 });
  }

  private tooHard(sink: number): string {
    return `Too hard: coming down at ${(Math.round(sink / 50) * 50).toLocaleString("en-US")} feet a minute. ${this.heli ? "Raise the lever a little to slow down before the wheels touch." : "Ease back on the stick just before the wheels touch."}`;
  }

  /** `why`: said on the card afterwards, in words the pilot can use next time. */
  private crash(why = ""): void {
    if (this.phase === "crashed") return;
    this.crashWhy = why;
    this.setPhase("crashed");
    this.crashTimer = 3.5;
    this.crashAsked = false;
    this.s.speed = 0;
    this.s.throttle = 0;
    this.s.bank = 25;
    this.s.pitch = -8;
    this.d.audio.sfx("crash");
    this.d.audio.stopEngine();
    this.d.hud.toast("CRASH!", "big");
    void this.say(LINES.crash, true);
    this.view.shake = 1.2;
  }

  private updateCrashed(dt: number): void {
    this.crashTimer -= dt;
    if (this.crashTimer > 0) return;
    if (this.onCrashed) {
      if (this.crashAsked) return;
      this.crashAsked = true;
      this.stopFor(true);
      this.onCrashed(this.nearestAirport(), this.crashWhy);
      return;
    }
    this.d.audio.startEngine(this.engineKind);
    this.startFreeAt(this.nearestAirport());
  }

  /** Speed test: put the playne exactly here, flying level (the test flies a fixed loop). */
  setPose(p: { lat: number; lon: number; alt: number; heading: number; speed: number }): void {
    Object.assign(this.s, { lat: p.lat, lon: p.lon, alt: p.alt, heading: p.heading, speed: p.speed, pitch: 0, bank: 0, gamma: 0, vs: 0, onGround: false, flaps: 0, gearDown: this.ac.shape.fixedGear, nacelle: undefined });
    if (this.heli) Object.assign(heliVelocity(this.s), { fwd: p.speed, side: 0 });
  }

  /**
   * Free Flight, after a crash: start again in the air right above the crash site, level, at a
   * safe height (clear of the ground and anything standing on it) and a comfortable speed, on
   * the same heading. The Chinook starts in a hover.
   */
  startAgainHere(): void {
    const old = this.s;
    const pos = { lat: old.lat, lon: old.lon };
    const ground = this.groundHeightAt(pos);
    const top = this.d.world.obstacleTop(pos, 400);
    const clear = Math.max(ground, top ?? ground);
    const alt = clear + (this.heli ? 150 : 450);
    const fixed = this.ac.shape.fixedGear;
    this.s = createState({
      lat: pos.lat,
      lon: pos.lon,
      alt,
      heading: old.heading,
      speed: this.heli ? 0 : this.p.vclimb * 1.15,
      throttle: this.heli ? 0.5 : 0.7,
      flaps: this.tilt ? 3 : 0,
      gearDown: fixed || this.heli,
      onGround: false,
    });
    this.view.resetCameraHeading(old.heading);
    this.view.resetLook();
    this.d.controls.reset();
    this.d.controls.setThrottle(this.heli ? 0.5 : 0.7, false);
    this.speedbrakeOut = false;
    this.arrival = null;
    this.fieldStop = null;
    this.fieldRoll = false;
    this.autopilot = null;
    // Counts as already flying (no takeoff prompts or first-takeoff bonus).
    this.airborneTime = 30;
    this.placedAt = this.time;
    this.landedAt = null;
    this.crashAsked = false;
    this.setPhase("free");
    this.hudPrompt(null);
    this.d.audio.startEngine(this.engineKind);
    this.paused = false;
  }

  private nearestAirport(): Airport {
    let best = AIRPORTS[0];
    for (const a of AIRPORTS) if (distance(this.s, a) < distance(this.s, best)) best = a;
    return best;
  }

  /** Free Flight, after an emergency landing: start again on the nearest airport's runway. */
  flyFromNearest(): void {
    this.d.audio.startEngine(this.engineKind);
    this.startFreeAt(this.nearestAirport());
    this.paused = false;
  }

  /** Free Flight, after an emergency landing: carry on, taking off from the field. */
  continueFromField(): void {
    this.fieldRoll = true;
    this.stopFor(false);
  }

  // ------------------------------------------------------------------ controls

  private setGear(down: boolean): void {
    if (this.ac.shape.fixedGear) return;
    if (this.s.gearDown === down) return;
    this.s.gearDown = down;
    this.d.audio.sfx("thunk");
  }

  private onControl(e: ControlEvent, remote = false): void {
    if (this.paused || !this.s) return;
    if (this.walker) {
      // On foot: the camera button switches between your eyes and over your shoulder.
      if (e === "camera") this.walker.toggleView();
      else if (e === "look-reset") this.walker.resetLook();
      // Flying a friend's playne: the buttons work theirs.
      else if (this.flyingFor && (BUTTONS as readonly string[]).includes(e)) {
        this.d.net?.sendButton(this.flyingFor, e as NetButton);
        this.d.audio.sfx("click");
      }
      return;
    }
    // A friend has the controls: yours wait until you take them back.
    if (e === "look-reset") {
      this.view.resetLook(true);
      return;
    }
    if (e === "map") {
      if (this.d.hud.bigMapOpen) this.d.hud.closeBigMap();
      else if (this.d.hud.minimapShown) this.openMap();
      return;
    }
    if (e === "names") return; // (main.ts)
    // The controller's X (owner, 23 Dec 2026: "can't use the controller to get out of the playne or
    // walk around during flight"). Also with a friend flying: they carry on.
    if (e === "use" && !this.radioReady) {
      if (this.getOutLabel()) void this.getOut();
      else if (this.mission.kind === "sandbox" && this.phase === "free" && !this.walkStarting) {
        const cabin = !!RIGS[this.ac.id]?.cabin?.floors?.length;
        this.d.hud.toast(this.s.onGround ? "Stop first, then get out" : cabin ? "Fly level and a little higher to stand up" : "No room to stand up in this one", "info");
      }
      return;
    }
    if (this.copilot && !remote && e !== "camera" && e !== "pause" && e !== "help") {
      this.d.hud.toast(`${this.friendName(this.copilot.id)} is flying. Tap "Take controls" first.`, "info");
      return;
    }
    this.d.audio.sfx("click");
    // The stunt biplane: no wheels to raise and no flaps, so those buttons are its smoke and its stunts (main.ts opens the list).
    if (this.stunt) {
      if (e === "gear") e = "smoke";
      if (e === "flaps" || e === "flaps-up" || e === "stunts") return;
    }
    switch (e) {
      case "gear":
        if (this.ac.shape.fixedGear) {
          this.sayOnce("fixedGear", LINES.fixedGear);
          return;
        }
        if (this.s.onGround) return;
        this.setGear(!this.s.gearDown);
        if (this.s.gearDown && this.timed?.prompt === "gear") {
          this.timed = null;
          this.hudPrompt(null);
          void this.say(LINES.gearDownGood).then(() => this.afterGearDown());
        } else if (!this.s.gearDown && this.timed?.prompt === "gear") {
          this.timed = null;
          this.hudPrompt(null);
          void this.say(LINES.gearUpGood).then(() => this.afterGearUp());
        }
        break;
      case "flaps-up":
        // Like a real flap lever: one notch up at a time, any time.
        if (this.autoFlaps) return;
        if (this.s.flaps > 0) this.s.flaps--;
        break;
      case "speedbrake":
        if (!this.p.speedbrakes || this.s.onGround) return;
        // They stay in with the power up, as on real jets: say why, not "speed brakes out" (owner, 23 Dec).
        if (!this.speedbrakeOut && !this.speedbrakeCanOpen) {
          this.d.hud.toast(this.d.controls.state.throttle > SPEEDBRAKE_LEVER ? "Speed brakes need less power: under 70%" : "Slow enough: no speed brakes needed", "info");
          this.d.hud.flash("brake");
          return;
        }
        this.speedbrakeOut = !this.speedbrakeOut;
        void this.say(this.speedbrakeOut ? LINES.speedbrakesOut : LINES.speedbrakesIn, true);
        break;
      case "flaps":
        // One notch down, unless we're faster than that notch allows (real flaps have a speed limit).
        if (this.autoFlaps || this.s.flaps >= 3) return;
        // (The Osprey's rotors come up by themselves as it slows: any step may be asked for.)
        if (!this.tilt && !this.s.onGround && indicated(this.s.speed, this.s.alt) > this.flapLimit(this.s.flaps + 1)) {
          void this.say(LINES.tooFastFlaps, true);
          this.d.hud.flash("flaps");
          return;
        }
        this.s.flaps++;
        if (this.timed?.prompt === "flaps" && this.s.flaps >= 3) {
          this.timed = null;
          this.hudPrompt(null);
          void this.say(LINES.flapsGood);
        }
        break;
      case "camera":
        // Chase → cockpit → passenger window → chase.
        this.view.mode = this.view.mode === "chase" ? "cockpit" : this.view.mode === "cockpit" && this.ac.seats > 1 && !this.ac.blackbird && !this.ac.biplane ? "window" : "chase";
        this.view.resetLook();
        break;
      case "smoke":
        if (this.stunt && !this.walker) this.stunt.toggleSmoke();
        break;
      case "help":
        this.onHelp();
        break;
      case "use":
      case "radio":
        // Only once the co-pilot has asked for the call.
        if (!this.radioReady) break;
        if (this.phase === "lineup") this.radioTakeoff();
        else if (this.phase === "approach") this.radioLanding();
        break;
      default:
        break;
    }
  }

  private takeoffFrom(a: Airport): void {
    const bonus = this.onTakeoff(a.code);
    if (bonus > 0) {
      setTimeout(() => {
        if (this.destroyed) return;
        this.d.hud.toast(`First takeoff from ${a.code}! +${bonus} Wings`, "good");
        void this.say(LINES.newTakeoff);
      }, 3500);
    }
  }

  /** Fastest indicated airspeed (m/s) allowed with this flap notch out (like a real Vfe). */
  private flapLimit(notch: number): number {
    if (this.tilt) return nacelleSpeed(NACELLE_STEPS[clamp(notch, 0, 3)]);
    return this.p.vapp * ([Infinity, 1.7, 1.5, 1.33][notch] ?? Infinity);
  }

  /**
   * Free Flight wind: the air (and the playne in it) drifts over the ground; gusts bump it up,
   * down and a little sideways. On the ground the wheels hold it.
   */
  private blowWind(dt: number): void {
    const s = this.s;
    if (!this.wind || s.onGround) {
      this.gustRoll = 0;
      return;
    }
    const v = windVector(this.wind), m = metersPerDegree(s.lat);
    s.lat += (v.north * dt) / m.lat;
    s.lon += (v.east * dt) / m.lon;
    const g = gust(this.wind, this.time);
    // Bumps fade out close to the ground so the touchdown stays the pilot's.
    const near = clamp((s.alt - this.groundHeightAt(s)) / 30, 0, 1);
    s.alt += g.vs * near * dt;
    // (Not the biplane's: a push from outside would start its flying afresh.)
    if (!this.stunt) s.bank += (g.roll - this.gustRoll) * near;
    this.gustRoll = g.roll;
  }

  /** "wind 15 kt from W" for the HUD. */
  private windText(): string | null {
    const w = this.wind;
    if (!w) return null;
    const dirs = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
    return `wind ${Math.round(w.speed / KT)} kt from ${dirs[Math.round(w.fromDeg / 45) % 8]}`;
  }

  /**
   * The F-16 has no flap lever: its flight computer droops the flaperons by itself with the
   * wheels down at landing and takeoff speeds, and brings them up as it speeds up or the
   * wheels come up.
   */
  private get autoFlaps(): boolean {
    return this.ac.kind === "fighter" || !!this.ac.biplane; // (the biplane has none at all)
  }

  private autoFlapStep(): void {
    const s = this.s;
    s.flaps = !this.ac.blackbird && !this.ac.biplane && s.gearDown && indicated(s.speed, s.alt) < 240 * KT ? 3 : 0;
  }

  /** Flaps out while going much too fast: bring them up a notch (flap load relief). */
  private flapRelief(): void {
    const s = this.s;
    if (this.autoFlaps) return this.autoFlapStep();
    if (s.onGround || s.flaps === 0) return;
    if (indicated(s.speed, s.alt) > this.flapLimit(s.flaps) * 1.08) {
      s.flaps--;
      this.sayOnce(`flapRelief${Math.floor(this.time / 20)}`, LINES.flapsRelief);
    }
  }

  private afterGearUp(): void {
    if (this.phase === "climb" && this.hoops.length) void this.say(LINES.hoops);
  }

  private afterGearDown(): void {
    if (this.phase !== "approach") return;
    this.ask("flaps", 8, () => this.s.flaps >= 3, () => {
      void this.say(LINES.flapsHelp);
      this.s.flaps = 3;
    }, this.say(LINES.flapsPrompt));
  }

  private landingCleared = false;

  private radioAsked = false;

  private radioLanding(): void {
    if (this.landingCleared || !this.arr) return;
    this.landingCleared = true;
    this.setRadio(false);
    if (this.timed?.prompt === "radio") {
      this.timed = null;
      this.hudPrompt(null);
    }
    void this.say(tpl.onFinal(this.arr.airport.towerName, this.arr.end.spoken));
    void this.say(tpl.clearedLand(this.arr.end.spoken));
  }

  // ------------------------------------------------------------------ frame update

  update(dtRaw: number): void {
    if (!this.s || this.phase === "loading" || this.destroyed) return;
    const dt = Math.min(dtRaw, 0.1);
    this.frame++;
    this.netTick(dt);
    // The game controller: on foot, or the wheels down (Y = brakes); the right stick looks
    // round; the on-screen yoke shows where the controller's yoke is held.
    const ctl = this.d.controls;
    ctl.ctx.walking = !!this.walker;
    ctl.ctx.onGround = this.s.onGround;
    ctl.ctx.gentle = !!this.stunt;
    ctl.ctx.holdYoke = !!this.d.realControls && this.phase === "free";
    if (!this.paused && !this.walker) {
      const lk = ctl.padLook;
      if (lk.x || lk.y) this.view.addLook(lk.x * dt * 130, -lk.y * dt * 90);
    }
    this.d.hud.showPadYoke(pad.connected && ctl.padMode === "game" && !this.walker ? ctl.padYokeOut : null);
    if (this.paused) {
      // A flight can start paused (the tour, a resumed Free Flight): put the playne in place
      // so it's on screen, not waiting for the first unpaused frame.
      if (!this.viewPlaced && this.phase !== "crashed") {
        this.viewPlaced = true;
        this.view.update(this.s, 0, { roll: 0, pitch: 0, yaw: 0 }, this.groundHeightAt(this.s));
        // (And the instruments right behind the first help card: the Osprey's lever said FWD with its rotors up.)
        if (!this.walker) {
          this.updateHud();
          this.d.hud.setGetOut(false);
        }
      }
      if (this.walker) this.walker.updateCamera();
      else this.updateCamera(dt);
      return;
    }
    if (this.walker) {
      if (this.walker.inside && (!this.s.onGround || this.copilot)) {
        // Up and about in flight: the autopilot flies the playne, and you ride along in it.
        const STEP = 1 / 60;
        this.accum = Math.min(this.accum + dt, 0.25);
        while (this.accum >= STEP) {
          this.simulate(STEP);
          this.accum -= STEP;
        }
        if ((this.phase as string) === "crashed") {
          this.endWalking();
          this.walkAutopilot = false;
          this.updateCamera(dt);
          return;
        }
      }
      // The engine idles on while you're out, quieter the further off you stand. (Owner, 29 Dec 2026: "Starting outside
      // the playne cuts off the engine noise for some reason until climbing in.")
      this.d.audio.updateEngine(this.s.throttle, this.s.speed, this.tilt ? nacelleOf(this.s) / 90 : undefined);
      this.d.audio.setEngineLevel(this.engineHeard());
      this.updateModel(dt);
      this.updateWalking(dt);
      if (this.walker?.inside && !this.walker.link?.guest && this.view.has3dCockpit) this.updateScreens(true);
      if (this.watching) this.watchCamera();
      return;
    }
    if (this.walkStartPending && this.phase === "free" && this.s.onGround && !this.walkStarting) {
      this.walkStartPending = false;
      void this.getOut(true);
    }
    // Fixed 1/60 s physics steps, so the plane flies the same on fast and slow devices.
    const STEP = 1 / 60;
    this.accum = Math.min(this.accum + dt * Math.max(1, Math.round(this.timeScale)), 0.25 * Math.max(1, this.timeScale));
    let n = 0;
    while (this.accum >= STEP && n < 60 * Math.max(1, this.timeScale)) {
      this.simulate(STEP);
      this.accum -= STEP;
      n++;
    }
    this.updateModel(dt);
    this.updateCamera(dt);
    if (this.watching) this.watchCamera();
    this.updateHud();
    if ((this.phase !== "cruise" || this.fly) && this.phase !== "toCruise") this.d.world.updateScenery(this.s, this.s.alt, this.s.alt - this.groundHeightAt(this.s));
    this.d.audio.updateEngine(this.s.throttle, this.s.speed, this.tilt ? nacelleOf(this.s) / 90 : undefined);
  }

  private simulate(dt: number): void {
    this.time += dt;
    this.phaseTime += dt;
    const c = this.d.controls;
    c.update(dt);
    if (this.d.hud.brakeHeld) c.state.brake = 1;
    if (this.copilot) {
      // A friend in the co-pilot seat is flying: their stick, lever, brakes and rudder. If their
      // controls stop coming for a moment (Wi-Fi), the stick centres; the lever stays.
      const i = this.copilot.input;
      const fresh = performance.now() - this.copilot.at < 1000;
      c.state.roll = fresh ? i.r : 0;
      c.state.pitch = fresh ? i.p : 0;
      c.state.throttle = i.t;
      c.state.brake = fresh ? i.b : 0;
      c.state.slide = fresh ? i.sl : 0;
      c.state.throttleTouched = true;
    }

    // Timed prompts: if the player doesn't act, the co-pilot helps.
    if (this.timed) {
      if (this.timed.done()) {
        this.timed = null;
        this.hudPrompt(null);
      } else if (this.time - this.timed.started > this.timed.timeout) {
        const t = this.timed;
        this.timed = null;
        this.hudPrompt(null);
        t.help();
      }
    }

    if (this.phase === "free") this.updateFree(dt);
    else if (this.phase === "crashed") this.updateCrashed(dt);
    else if (this.phase === "cruise") this.updateCruise(dt);
    else if (this.phase !== "toCruise" && this.phase !== "toApproach" && this.phase !== "done") this.updatePhysics(dt);
    this.updatePapi();
    this.updateRunwayLights();
  }

  /** The ground at a point: the best height (for the height figure, the co-pilot and the camera). */
  private groundHeightAt(p: LatLon): number {
    return this.groundAt(p).h;
  }

  /**
   * The ground at a point, and whether it is known (ground.ts): the game lands, starts and
   * crashes only on known ground. Every use of the ground in a flight comes through here.
   */
  private groundAt(p: LatLon): GroundRead {
    // On a runway: the offline worlds draw their own flat runway, so use its exact height.
    // Google / Cesium ion show the real runway in their own data: sit on what's really there
    // (measured below), unless that measurement is way off (e.g. it hit a parked airplane).
    const under = this.runwayUnder(p);
    const runwayPlane: number | null = under ? under.plane : null;
    const onRunway: RunwayInUse | null = under ? under.r : null;
    if (runwayPlane !== null && this.drawsRunwaysAt(p)) return { h: runwayPlane, known: true };
    // Re-read every few frames, or right away if the playne has jumped (resume, respawn, line-up):
    // a stale height from somewhere else could put the ground above the playne.
    const gc = this.groundCache;
    const moved = gc.valid ? Math.abs(p.lat - gc.lat) * 111320 + Math.abs(p.lon - gc.lon) * 91000 : Infinity;
    // How often to re-read: often near the ground, rarely high up. Parked or barely moving: the
    // ground under the wheels hasn't changed (until it's known: then every few frames).
    const agl = gc.valid && this.s ? this.s.alt - gc.h : 0;
    const every = moved < 1.5 && gc.known ? 45 : agl < 80 ? 6 : agl < 400 ? 12 : 60;
    if (this.frame - gc.frame >= every || !gc.valid || moved > (agl < 400 ? 200 : 2500)) {
      const w = this.d.world;
      let h: number | undefined;
      let known: boolean;
      if (w.groundFix) {
        // Test2's Google map: the reading says how sure it is.
        const f = w.groundFix(p);
        h = f?.h;
        known = fixKnown(f);
      } else {
        h = w.groundHeight(p);
        // The photo map's first, rough pieces sit metres off a runway, and the playne started on them
        // (6 m under Mobile's runway, 12 m over Tri-Cities': 24 Dec 2026). The runway itself is known exactly.
        if (onRunway && w.runwayGround && w.photoCovers?.(p.lat, p.lon)) h = w.runwayGround(p);
        known = h !== undefined && Number.isFinite(h);
      }
      gc.frame = this.frame;
      gc.lat = p.lat;
      gc.lon = p.lon;
      gc.known = known;
      if (h !== undefined && Number.isFinite(h)) {
        gc.h = h;
        gc.valid = true;
      }
    }
    if (runwayPlane !== null) {
      // The 3D scan of a runway is lumpy (patches, paint, scanning noise: readings jump by half a
      // metre), and following each one made the playne hop on the takeoff roll. Follow the
      // runway's surveyed slope instead, plus how far the scan sits from it: the middle of the
      // last five KNOWN readings (which throws out the spikes), followed briskly, because along
      // a runway the scan can drift a metre or more away from the published slope.
      const ro = this.runwayOffset;
      // (Up to 40 m: a runway not measured, guessed from its published height, can be more than
      // 12 m off what's drawn. One-off spikes, like a parked airplane, are thrown out by the
      // middle-of-five below.)
      const ref = ro.r === onRunway ? runwayPlane + ro.off : runwayPlane;
      // Any reading near the runway (known or not), and the known ones.
      const any = gc.valid && Math.abs(gc.h - ref) < 40 ? gc.h - runwayPlane : null;
      let raw = any !== null && gc.known ? any : null;
      // In the air over a runway, a reading well above the runway as known isn't taken (a parked
      // airplane, a hangar). Readings on the ground, and ones that lower it, are taken as before.
      if (raw !== null && this.s && !this.s.onGround && ro.r === onRunway && ro.known && raw > ro.target + 6) raw = null;
      // Until known readings come, readings that aren't known yet stand in for them (they are
      // the runway as drawn now: the runway's published line can be metres off it, and the
      // playne sank under the drawn runway at Greenville, owner, 21 Dec).
      const take = raw ?? (ro.r !== onRunway || !ro.known ? any : null);
      if (ro.r !== onRunway) {
        ro.r = onRunway;
        ro.off = ro.target = take ?? 0;
        ro.recent = take === null ? [] : [take];
        ro.known = raw !== null;
        ro.frame = gc.frame;
      } else if (take !== null && ro.frame !== gc.frame) {
        // The first known reading replaces the stand-ins.
        if (raw !== null && !ro.known) {
          ro.recent = [];
          ro.known = true;
        }
        ro.recent.push(take);
        if (ro.recent.length > 5) ro.recent.shift();
        const sorted = [...ro.recent].sort((a, b) => a - b);
        ro.target = sorted[sorted.length >> 1];
        ro.frame = gc.frame;
      }
      // Glide toward it a little every frame (readings only come every few frames; moving only
      // then would be a small step each time).
      if (ro.eased !== this.frame) {
        ro.off += (ro.target - ro.off) * 0.1;
        ro.eased = this.frame;
      }
      // Known: the runway's ends were measured from known readings, or known readings here
      // agree where it sits.
      return { h: runwayPlane + ro.off, known: ro.known || onRunway!.measured };
    }
    if (gc.valid) return { h: gc.h, known: gc.known };
    const near = this.arr && distance(p, this.arr.end) < distance(p, this.dep.end) ? this.arr : this.dep;
    return { h: runwayHeight(near, 0), known: false };
  }

  private knots(): number {
    return Math.round(indicated(this.s.speed, this.s.alt) / KT);
  }
  /** The speed to land at, as the pilot is told it. */
  private landingKnots(): number {
    return Math.round(this.p.vapp / KT / 5) * 5;
  }

  /**
   * Wheels down and gently onto good ground, but far too fast: the wings still carry the playne, so it skips off again,
   * and the pilot hears why. (It was a crash with nothing said: owner, 29 Dec 2026, F-16 on a highway.)
   */
  private skipsOff(sink: number, overRunway: boolean): boolean {
    const s = this.s;
    if (sink > 900 || Math.abs(s.bank) > 15 || !(overRunway || this.airportGrounds(s) || this.fieldOk(s))) return false;
    s.onGround = false;
    s.alt += 0.3;
    s.vs = 1.5;
    s.gamma = Math.asin(Math.min(0.3, 1.5 / Math.max(s.speed, 1))) / DEG;
    this.d.audio.sfx("chirp");
    this.tooFastToLand();
    return true;
  }
  private tooFastAt = -99;
  private tooFastToLand(): void {
    if (this.time - this.tooFastAt < 12) return;
    this.tooFastAt = this.time;
    this.d.hud.toast(`Too fast to land: ${this.knots()} knots. Slow to about ${this.landingKnots()}`, "info");
    void this.say(LINES.tooFast);
  }

  /**
   * Ground found above the playne at touchdown: did it load in like that (it is above where the playne was a moment ago
   * too), or did the playne fly into something standing there (a building, a bank)?
   */
  private groundPopped(alt: number): boolean {
    const s = this.s, w = this.d.world, back = destination(s, s.heading + 180, 45);
    const h = w.groundFix ? w.groundFix(back)?.h : w.groundHeight(back);
    return h !== undefined && Number.isFinite(h) && h > alt + 1;
  }

  /**
   * The playne touched ground that isn't a landing (ground.ts): a crash with crashes on and the
   * ground known; else bumped back up, a little above the ground, climbing (ground not known yet
   * may be a coarse map piece metres off the real ground: no crash on it, but no sinking
   * through it either).
   */
  private strike(read: GroundRead, why: string): void {
    const s = this.s;
    // With crashes on, hitting the ground (at the height the "above ground" figure shows) is a
    // crash. The one exception: the first 8 s after the playne was put somewhere new (a start, a
    // respawn, joining a friend), while the map there is still loading and the ground isn't known
    // yet: a bump then, so a coarse map piece can't crash a fresh start. (21 Dec: crashing only on
    // "known" ground made crashes impossible on the iPad, where the map under a fast playne is
    // rarely known in time: owner.)
    if (this.phase === "free" && strikeCrashes({ crashes: !!this.d.crashes, known: read.known, sincePlacedS: this.time - this.placedAt })) {
      this.crash(why);
      return;
    }
    s.onGround = false;
    s.alt = Math.max(s.alt, read.h) + 2;
    s.vs = Math.max(s.vs, 4);
    s.gamma = Math.max(s.gamma, 5);
    this.d.audio.sfx("thunk");
  }

  /** Remember the last touchdown for the performance numbers (what the ground was). */
  private noteTouch(kind: "landing" | "strike", read: GroundRead, sinkFpm: number, jumpM: number): void {
    const under = this.runwayUnder(this.s);
    const ro = this.runwayOffset;
    const rw = under ? ` runway ${under.r.airport.code}${under.r.measured ? " measured" : ""} off ${ro.off.toFixed(1)}${ro.known ? " seen" : ""}` : "";
    const t = new Date();
    this.lastTouch = `${kind} ${t.getHours()}:${String(t.getMinutes()).padStart(2, "0")} ground ${read.known ? "known" : "about"}${rw}, sink ${Math.round(sinkFpm)} fpm, ${this.knots()} kt, wheels ${this.s.gearDown || this.ac.shape.fixedGear ? "down" : "up"}, ground ${jumpM.toFixed(1)} m above`;
  }

  /** The ground under the playne now, and the last touchdown (performance numbers). */
  groundDiag(): string | null {
    if (!this.s || this.d.world.kind !== "google") return null;
    const g = this.groundAt(this.s);
    return `ground ${g.known ? "known" : "about"}, ${((this.s.alt - g.h) / FT).toFixed(0)} ft below the wheels${this.lastTouch ? `; last: ${this.lastTouch}` : ""}`;
  }

  private updatePhysics(dt: number): void {
    const s = this.s;
    const c = this.d.controls.state;
    const p = this.p;
    // Solo: the player flies up and down too (no co-pilot holding the climb or glide path).
    // Lesson 6: the player flies up and down, the co-pilot keeps the wings level. A landing the co-pilot flies: hands off.
    const level = this.autoland && this.phase === "approach" ? 1 : this.solo || this.phase === "l6" ? Math.max(2, this.d.assistLevel) : this.d.assistLevel;
    const steers = !(this.phase === "l6" || (this.autoland && this.phase === "approach") || (this.phase === "l4" && this.putBacks > 2));
    if (this.phase === "approach" && this.approachWaits) return;
    if (this.phase === "approach" && this.announce) this.announceApproach();
    const read = this.groundAt(s);
    const ground = read.h;
    const agl = s.alt - ground;
    const landing = this.phase === "approach" || this.phase === "rollout";
    const g: Guidance = {
      heavy: !!this.d.heavy,
      targetHeading: null,
      targetVs: 0,
      targetSpeed: null,
      agl,
      runwayAgl: null,
      landing,
      autoFlare: level <= 3 && !this.solo,
      groundHeading: null,
      wantRotate: false,
      autoRotate: false,
      // Flight school keeps turns gentle; charters allow a normal steep turn.
      maxBank: this.mission.kind === "lesson" ? 30 : 45,
    };
    let throttle: number | null = c.throttle;
    let brake = c.brake;

    const hoop = this.hoops[this.hoopIndex];
    if (hoop && !s.onGround) {
      const dist = distance(s, hoop.pos);
      const prev = this.hoopIndex > 0 ? this.hoops[this.hoopIndex - 1] : null;
      const hg = hoopGuidance(s, s.speed, hoop, prev);
      g.targetHeading = hg.heading;
      g.courseBank = hg.bank;
      const tt = Math.max(1.5, dist / Math.max(s.speed, 20));
      g.targetVs = clamp((hoop.alt - s.alt) / tt, -p.descentMax, p.climbMax);
    }

    switch (this.phase) {
      case "lineup":
        throttle = 0;
        brake = 1;
        g.groundHeading = this.dep.heading;
        break;
      case "l2go":
      case "l2slow":
      case "l2brake":
        g.groundHeading = this.dep.heading;
        throttle = c.throttle;
        // Keep the lesson on the ground: ease off power near rotation speed.
        if (indicated(s.speed, s.alt) > p.vr * 0.75) throttle = Math.min(throttle, 0.15);
        break;
      case "roll": {
        g.groundHeading = this.dep.heading;
        g.wantRotate = true;
        const vrNear = indicated(s.speed, s.alt) >= p.vr * 0.97;
        if (s.speed > 30 * KT && this.ac.kind !== "jet") this.sayOnce("alive", LINES.airspeedAlive);
        if (s.speed > 80 * KT && this.ac.kind === "jet") this.sayOnce("80", LINES.eightyKnots);
        if (vrNear && !this.said.has("rotate")) {
          this.sayOnce("rotate", LINES.rotate, true);
          this.ask("pull", 5, () => !this.s.onGround, () => {
            void this.say(LINES.rotateHelp);
            this.autoRotate = true;
          });
        }
        g.autoRotate = this.autoRotate;
        if (!s.onGround) g.targetSpeed = Math.min(p.vclimb, p.speedLimit);
        break;
      }
      case "climb":
        g.targetSpeed = Math.min(p.vclimb, p.speedLimit);
        throttle = null;
        if (!hoop) g.targetVs = p.climbMax * 0.5;
        break;
      case "l7up": {
        // Straight on, climbing as soon as the power is up.
        const up = c.throttle > 0.8;
        g.targetHeading = this.arr!.heading;
        g.targetVs = up ? Math.min(p.climbMax * 0.6, 8) : Math.max(-1.5, s.vs);
        if (up) {
          g.targetSpeed = s.flaps >= 2 ? p.vapp + 8 * KT : p.vclimb;
          throttle = null;
          if (!this.timed && !this.said.has("l7flaps")) {
            this.said.add("l7flaps");
            this.ask("flaps", 8, () => this.s.flaps <= 1, () => {
              void this.say(LINES.flapsHelp7);
              this.s.flaps = 1;
            }, this.say(LINES.l7Flaps));
          }
        }
        if (this.said.has("l7flaps") && !this.timed && s.alt - runwayHeight(this.arr!, 0) > 100) {
          void this.approachAgain();
          return;
        }
        break;
      }
      case "l6":
        g.targetHeading = this.dep.heading;
        g.targetSpeed = this.lessonIas;
        throttle = null;
        break;
      case "l4":
        // Hold one steady (slow) speed for the whole course.
        g.targetSpeed = this.lessonIas;
        throttle = null;
        break;
      case "approach": {
        const r = this.arr!;
        const { s: along, x } = runwayCoords(r, s);
        const aim = aimAt(r.end);
        const distAim = aim - along;
        // Down the glide path to the aiming point's own height, then on down to the runway: a runway
        // that slopes away used to be floated along to its end.
        const paved = onPavedRunway(r, s);
        const wantAlt = distAim <= 0 && paved && read.known ? ground : runwayHeight(r, Math.max(aim, along)) + Math.max(0, distAim) * Math.tan(this.glide);
        // (Over the runway: the ground really under the wheels. A runway that dips between its ends was floated over.)
        g.runwayAgl = s.alt - (paved && read.known ? ground : runwayHeight(r, Math.max(0, along)));
        // How fast the runway itself falls away (or rises) under us.
        // (Between the ends it can dip or hump: followed as it passes underneath, a little smoothed.)
        const straight = along > -100 && along < r.length ? (s.speed * (r.hOther - r.hEnd)) / Math.max(1, r.length) : 0;
        if (paved && read.known && this.underWheels !== null) {
          const now = clamp((ground - this.underWheels) / dt, -0.035 * s.speed, 0.035 * s.speed);
          this.slopeVs += (now - this.slopeVs) * Math.min(1, dt / 0.8);
        } else this.slopeVs = straight;
        this.underWheels = paved && read.known ? ground : null;
        const slopeVs = this.slopeVs;
        g.groundVs = slopeVs;
        g.targetVs = (distAim > 0 ? -s.speed * Math.tan(this.glide) : Math.min(-1.2, slopeVs - 1.2)) + clamp((wantAlt - s.alt) * 0.18, -4, 4);
        g.targetHeading = r.heading - clamp(x * 0.12, -25, 25);
        g.targetSpeed = s.flaps >= 3 ? p.vapp : p.vapp + 12 * KT;
        throttle = null;
        // Low, and still waiting for the wheels or the flaps: the co-pilot does it now.
        if (!this.solo && this.timed && (this.timed.prompt === "gear" || this.timed.prompt === "flaps") && g.runwayAgl < 100) this.timed.started = -1e6;
        if (this.lesson === "l7" && !this.wentAround && g.runwayAgl < 60) {
          this.startGoAroundLesson();
          return;
        }
        // (Lesson 7: no landing clearance on the first try, the tower is about to send us round.)
        if (distAim < 2600 && !(this.lesson === "l7" && !this.wentAround) && !this.landingCleared && !this.timed && !this.radioAsked) {
          this.radioAsked = true;
          void this.say(LINES.radioPrompt).then(() => {
            if (this.destroyed || this.phase !== "approach" || this.landingCleared) return;
            this.setRadio(true);
            this.ask("radio", 7, () => this.landingCleared, () => this.radioLanding());
          });
        }
        // The co-pilot's own landing doesn't wait for a feather-light one: down in the first part of the runway.
        if (this.autoland && distAim < -200 && g.runwayAgl < 8) {
          g.autoFlare = false;
          g.targetVs = slopeVs - 1.5;
        }
        if (distAim < 1500 && this.landingCleared) this.sayOnce("papi", LINES.papi);
        if (g.runwayAgl < 15 && along > -200) {
          this.sayOnce("flare", LINES.flare);
          g.targetSpeed = p.vapp * 0.97;
        }
        // Not going to work out: off to the side low down, too far along to stop, or flown away from the runway.
        const away = Math.abs(x) > 1300 || along < aim - (this.approach?.from ?? 0) - 2500 || Math.abs(angleDiff(s.heading, r.heading)) > 75;
        this.offCourse = away ? this.offCourse + dt : 0;
        const tooFar = (along > Math.max(r.length * 0.6, aim + 450) && g.runwayAgl > 3) || along > Math.max(r.length * 0.75, Math.min(aim + 600, r.length - 150));
        if (((g.runwayAgl < 60 && Math.abs(x) > 150) || tooFar || this.offCourse > (this.solo ? 20 : 8) || this.phaseTime > 300) && !s.onGround) {
          void this.goAround();
          return;
        }
        break;
      }
      case "rollout":
        throttle = 0;
        brake = this.phaseTime > 1.5 ? Math.max(brake, 0.7) : brake;
        g.groundHeading = this.arr!.heading;
        break;
      default:
        break;
    }

    if (this.solo && !s.onGround) {
      // No hands-off steering toward hoops or the runway, and letting go holds level flight.
      g.targetHeading = null;
      g.courseBank = undefined;
      if (this.phase === "approach" || this.hoops.length) g.targetVs = 0;
    }
    const cmd = computeCommands(level, { roll: steers ? c.roll : 0, pitch: this.phase === "approach" && this.autoland ? 0 : c.pitch, throttle, brake }, g, s, p, this.mem, dt);
    if (this.phase === "lineup") cmd.throttle = 0;
    if (this.phase !== "cruise" && this.phase !== "toCruise") this.flapRelief();
    if (this.phase === "rollout") {
      cmd.throttle = 0;
      cmd.spoilers = 1;
      cmd.reverse = s.speed > 40 * KT;
    }
    this.lastCmd = { targetBank: cmd.targetBank, targetVs: cmd.targetVs };
    this.spoilersOut = cmd.spoilers ?? 0;
    // Sinking onto a runway that falls away is softer than the height alone says, onto a rising one harder.
    const sinking = ((g.groundVs ?? 0) - s.vs) * 196.85;
    const events = step(s, cmd, p, { groundHeight: ground, heavy: !!this.d.heavy }, dt);

    for (const e of events) {
      if (e.type === "liftoff") this.onLiftoff();
      if (e.type === "touchdown") this.onTouchdown(this.phase === "approach" ? Math.max(0, sinking) : e.sinkFpm);
    }

    this.checkHoops();
    this.phaseLogic();
  }

  private autoRotate = false;

  private onLiftoff(): void {
    this.setPhase("climb");
    this.takeoffFrom(this.dep.airport);
    if (this.ac.shape.fixedGear) {
      void this.say(LINES.hoops);
    } else {
      void this.say(LINES.positiveRate, true);
      this.ask("gear", 8, () => !this.s.gearDown, () => {
        void this.say(LINES.gearHelp);
        this.setGear(false);
        this.afterGearUp();
      });
    }
  }

  private onTouchdown(sink: number): void {
    if (this.phase !== "approach") {
      // Ground Buddy should prevent this; treat it as a soft bounce.
      this.s.onGround = false;
      this.s.alt += 2;
      this.s.vs = 3;
      this.s.gamma = 3;
      return;
    }
    const r = this.arr!;
    const { s: along, x } = runwayCoords(r, this.s);
    // Only a landing on the runway, on the wheels, is a landing: anywhere else is a bounce, and round again.
    if (!onPavedRunway(r, this.s) || !this.s.gearDown) {
      this.s.onGround = false;
      this.s.alt += 2;
      this.s.vs = 3;
      this.s.gamma = 3;
      void this.goAround();
      return;
    }
    this.d.audio.sfx("chirp");
    this.result.sinkFpm = Math.round(sink);
    this.result.centerline = Math.abs(x) < 8;
    this.result.zone = along > 120 && along < 900;
    const soft = sink < 400;
    this.result.landing = sink < 150 ? "butter" : soft ? "smooth" : "firm";
    this.result.stars = (soft ? 1 : 0) + (this.result.centerline ? 1 : 0) + (this.result.zone ? 1 : 0);
    if (this.result.landing === "butter") {
      this.d.hud.toast("BUTTER!", "big");
      void this.say(LINES.butter, true);
    } else if (this.result.landing === "smooth") {
      this.d.hud.toast("Smooth!", "big");
      void this.say(LINES.smooth, true);
    } else {
      this.d.hud.toast("Firm!", "big");
      void this.say(LINES.firm, true);
    }
    this.clearHoops();
    this.setPhase("rollout");
  }

  private checkHoops(): void {
    const h = this.hoops[this.hoopIndex];
    if (!h) return;
    const s = this.s;
    const along = alongTrackLocal(h, s);
    if (along < 0) return;
    const lateral = distance(s, h.pos);
    const vertical = s.alt - h.alt;
    const miss = Math.hypot(lateral, vertical);
    const passed = miss < h.radius * 1.2;
    h.state = passed ? "passed" : "missed";
    this.result.hoopsTotal++;
    if (passed) this.result.hoopsPassed++;
    if (h.model) {
      h.model.color = passed ? Color.fromCssColorString("#2ee66b") : Color.fromCssColorString("#ffffff").withAlpha(0.35);
      const model = h.model;
      setTimeout(() => {
        model.show = false;
      }, passed ? 700 : 300);
    }
    if (passed) {
      this.d.audio.sfx("hoop");
      if (!this.d.audio.busy && Math.random() < 0.6) {
        const praise = [LINES.hoopGood1, LINES.hoopGood2, LINES.hoopGood3, LINES.hoopGood4];
        void this.say(praise[this.hoopIndex % praise.length]);
      }
    }
    this.hoopIndex++;
  }

  private phaseLogic(): void {
    const m = this.mission;
    const s = this.s;
    const c = this.d.controls.state;
    switch (this.phase) {
      case "l2go":
        if (s.speed > 22 * KT && !this.said.has("l2slow")) {
          this.sayOnce("l2slow", LINES.l2Slow, true);
          this.setPhase("l2slow");
          this.ask("throttle-back", 12, () => c.throttle < 0.1, () => this.d.controls.setThrottle(0, false));
        }
        break;
      case "l2slow":
        if (c.throttle < 0.1) {
          this.sayOnce("l2brake", LINES.l2Brake);
          this.setPhase("l2brake");
          this.ask("brake", 12, () => s.speed < 1, () => (this.d.hud.brakeHeld = true));
        }
        break;
      case "l2brake":
        if (s.speed < 0.5) {
          this.d.hud.brakeHeld = false;
          void this.finish(true, LINES.l2Done);
        }
        break;
      case "climb":
        if (this.hoopIndex >= this.hoops.length && this.hoops.length > 0) {
          if (m.kind === "lesson") void this.finish(true, LINES.l3Done);
          else void this.enterCruise();
        } else if (this.hoops.length === 0 && this.phaseTime > 30) {
          if (m.kind === "charter") void this.enterCruise();
        } else if (this.lostTheRings(12) || this.phaseTime > 120) {
          // Flown off somewhere else: the takeoff is done, on with the trip.
          if (m.kind === "lesson") void this.finish(true, LINES.l3Done);
          else void this.enterCruise();
        }
        break;
      case "l4":
        if (this.hoopIndex >= this.hoops.length) void this.finish(true, LINES.l4Done);
        else if (this.lostTheRings(8)) void this.putBack();
        else this.steerHint();
        break;
      case "l6":
        if (this.hoopIndex >= this.hoops.length) void this.finish(true, LINES.l6Done);
        else this.climbHint();
        break;
      case "rollout":
        if (s.speed < 4 && !this.said.has("rolloutDone")) {
          this.said.add("rolloutDone");
          if (m.kind === "charter") {
            void this.say(tpl.welcomeTo(this.arr!.airport.spoken)).then(() => this.finish(true));
          } else void this.finish(true, m.kind === "lesson" && m.lesson === "l7" ? LINES.l7Done : LINES.l5Done);
        }
        break;
      default:
        break;
    }
    if (this.phase === "climb" || this.phase === "approach") this.steerHint();
  }

  private get lesson(): LessonId | null {
    return this.mission.kind === "lesson" ? this.mission.lesson : null;
  }

  /** Heading away from the next ring, or far from it, for this many seconds? (Called once a step.) */
  private lostTheRings(seconds: number): boolean {
    const h = this.hoops[this.hoopIndex];
    if (!h || this.s.onGround) return false;
    const away = Math.abs(angleDiff(bearing(this.s, h.pos), this.s.heading)) > 95 || distance(this.s, h.pos) > Math.max(3500, this.s.speed * 45);
    this.offCourse = away ? this.offCourse + 1 / 60 : 0;
    return this.offCourse > seconds;
  }

  /** Lesson 4: flown away from the course: fade to white, and back in front of the next ring. */
  private async putBack(): Promise<void> {
    const h = this.hoops[this.hoopIndex];
    this.offCourse = 0;
    this.putBacks++;
    this.setPhase("toApproach"); // (holds everything still behind the white)
    void this.say(LINES.backOnTrack, true);
    await this.d.hud.whiteout(true, 900);
    if (this.destroyed) return;
    const at = destination(h.pos, h.heading + 180, this.s.speed * 9);
    Object.assign(this.s, { lat: at.lat, lon: at.lon, alt: h.alt, heading: h.heading, bank: 0, gamma: 0, vs: 0, pitch: 2 });
    this.view.resetCameraHeading(h.heading);
    this.setPhase("l4");
    await this.d.hud.whiteout(false, 1000);
  }

  /** Lesson 6: pull or push to meet the next ring. */
  private climbHint(): void {
    const h = this.hoops[this.hoopIndex];
    const want = Math.atan2(h.alt - this.s.alt, Math.max(150, distance(this.s, h.pos))) / DEG;
    const off = want - this.s.gamma;
    this.hudPrompt(off > 1.2 ? "pull" : off < -1.2 ? "push" : null);
  }

  private steerHint(): void {
    if (this.timed) return;
    const h = this.hoops[this.hoopIndex];
    if (!h || this.s.onGround) {
      this.hudPrompt(null);
      return;
    }
    const err = angleDiff(bearing(this.s, h.pos), this.s.heading);
    if (Math.abs(err) > 25) this.hudPrompt(err < 0 ? "steer-left" : "steer-right");
    else this.hudPrompt(null);
  }

  private updateCruise(dt: number): void {
    const c = this.cruise;
    const s = this.s;
    const ctl = this.d.controls.state;
    if (this.fly) return this.updateFlyby(dt);
    const next = c.landmarks.find((l) => !l.shown && c.progress >= l.at);
    if (next) {
      next.shown = true;
      void this.startFlyby(next.lm);
      return;
    }

    const warp = c.total / c.duration;
    c.progress = Math.min(1, c.progress + (warp * dt) / c.total);

    // Gentle steering for fun; the co-pilot brings us back to the route.
    const realSpeed = c.kt * KT;
    const neutral = Math.abs(ctl.roll) < 0.08;
    const targetBank = neutral ? clamp(-c.dev * 1.0 - c.offset * 0.004, -20, 20) : ctl.roll * 30;
    s.bank += clamp(targetBank - s.bank, -this.p.rollRate * dt, this.p.rollRate * dt);
    c.dev = clamp(c.dev + ((9.81 * Math.tan(s.bank * DEG)) / realSpeed / DEG) * dt, -45, 45);
    c.offset = clamp(c.offset + Math.sin(c.dev * DEG) * realSpeed * dt, -3000, 3000);
    if (this.d.assistLevel >= 2) c.altOffset = clamp(c.altOffset + ctl.pitch * 8 * dt, -300, 300);
    c.altOffset *= 1 - dt * 0.15;

    const along = interpolate(c.a, c.b, c.progress);
    const routeHdg = bearing(along, c.b);
    const pos = destination(along, routeHdg + 90, c.offset);
    s.lat = pos.lat;
    s.lon = pos.lon;
    s.heading = routeHdg + c.dev;
    s.alt = c.alt + c.altOffset;
    s.pitch = 2 + (ctl.pitch * 3) * (this.d.assistLevel >= 2 ? 1 : 0);
    s.speed = realSpeed;
    s.throttle = 0.85;

    if (c.progress >= 1) void this.enterApproach();
  }

  // ----- a landmark on the way: down through the clouds, low past it, and back up

  /** The fly-by going on: which landmark, which side it's on (-1 left), and whether the screen is still white. */
  private fly: { lm: Landmark; side: number; hdg: number; alt: number; t: number; waiting: boolean; over: boolean; heard: boolean } | null = null;

  /** Does this map have the place? (The drawn maps end around the Southeast.) */
  private mapReaches(at: LatLon): boolean {
    const k = this.d.world.kind;
    return k === "google" || k === "ion" || !!this.d.world.cartoon?.inside(at.lat, at.lon);
  }

  private async startFlyby(lm: Landmark): Promise<void> {
    const c = this.cruise;
    const route = bearing(c.a, c.b);
    seenLandmarks.add(lm.id);
    const fly: NonNullable<FlightSession["fly"]> = { lm, side: c.landmarks[0].lm === lm ? -1 : 1, hdg: route, alt: landmarkHeight(lm.id) + this.seaLevelAt(lm), t: 0, waiting: true, over: false, heard: false };
    this.fly = fly;
    await this.d.hud.whiteout(true, 900);
    if (this.destroyed || this.fly !== fly) return;
    // About 2 km before it, half a kilometre to the side.
    const at = destination(destination(lm, route + 180, 2100), route + (fly.side < 0 ? 90 : -90), 480);
    Object.assign(this.s, { lat: at.lat, lon: at.lon, alt: fly.alt, heading: route, bank: 0, gamma: 0, vs: 0, pitch: 3, speed: FLYBY_SPEED, throttle: 0.5 });
    this.clouds.opacity = 0;
    this.d.world.setGroundVisible(true);
    this.view.resetCameraHeading(route);
    this.updateCamera(0);
    const t0 = performance.now();
    while (performance.now() - t0 < 8000 && !(performance.now() - t0 > 600 && this.d.world.groundReady())) await new Promise((r) => setTimeout(r, 150));
    if (this.destroyed) return;
    fly.waiting = false;
    void this.say(tpl.landmark(lm.spoken, lm.fact)).then(() => (fly.heard = true));
    await this.d.hud.whiteout(false, 900);
  }

  private updateFlyby(dt: number): void {
    const f = this.fly!;
    const s = this.s;
    if (f.waiting) return;
    f.t += dt;
    // Straight past it, a little tilt for fun, never close to the ground.
    const want = clamp(this.d.controls.state.roll * 20, -20, 20);
    s.bank += clamp(want - s.bank, -this.p.rollRate * dt, this.p.rollRate * dt);
    const pos = destination(s, f.hdg, s.speed * dt);
    s.lat = pos.lat;
    s.lon = pos.lon;
    const floor = this.groundHeightAt(s) + 90;
    s.alt += clamp(Math.max(f.alt, floor) - s.alt, -6 * dt, 14 * dt);
    if (!f.over && (f.t > 20 || (f.t > 13 && f.heard))) {
      f.over = true;
      void this.endFlyby();
    }
  }

  private async endFlyby(): Promise<void> {
    await this.d.hud.whiteout(true, 900);
    if (this.destroyed) return;
    this.d.world.setGroundVisible(false);
    this.clouds.opacity = 1;
    this.fly = null;
    this.s.speed = this.cruise.kt * KT;
    this.updateCruise(0);
    this.view.resetCameraHeading(this.s.heading);
    await this.d.hud.whiteout(false, 900);
  }

  // ------------------------------------------------------------------ rendering

  private updateModel(dt: number): void {
    const s = this.s;
    const c = this.d.controls.state;
    const rollCmd = clamp((this.lastCmd.targetBank - s.bank) / 12, -1, 1);
    const pitchCmd = s.onGround ? (s.pitch > 1 ? 1 : c.pitch) : clamp((this.lastCmd.targetVs - s.vs) / 4, -1, 1);
    const yaw = (s.onGround ? c.roll : rollCmd * 0.2) + (this.d.realism && !this.heli && this.mission.kind === "sandbox" ? c.slide : 0);
    const ground = (this.phase === "cruise" && !this.fly) || this.phase === "toCruise" ? null : this.groundHeightAt(s);
    const st = this.stunt?.shown;
    if (st && !this.walker) {
      this.view.update(s, dt, { roll: st.hold ? rollCmd : st.roll, pitch: st.hold ? pitchCmd * 0.3 : st.pitch, yaw: clamp(st.rudder + (s.onGround ? st.roll * 0.7 : 0), -1, 1) }, ground);
      this.viewPlaced = true;
      return;
    }
    this.view.update(s, dt, { roll: rollCmd, pitch: pitchCmd, yaw, brake: Math.max(this.speedbrakeOut ? 1 : 0, this.spoilersOut) }, ground);
    this.viewPlaced = true;
  }

  private updateCamera(dt: number): void {
    const s = this.s;
    this.stunt?.smoke.update(this.view.frame, this.stunt.smokeOn && !this.walker && this.phase === "free" ? this.stunt.color : -1, this.wind && !this.paused ? windVector(this.wind) : null, this.paused ? 0 : dt);
    // Past a landmark: look towards it (as far as the playne still belongs in the picture).
    const f = this.phase === "cruise" ? this.fly : null;
    const cam = this.view.updateCamera(s, dt, f && !f.waiting ? besidePlayne(angleDiff(bearing(s, f.lm), s.heading)) : 0);
    // Never let the camera fly through a hoop (it would fill the screen with a yellow flash).
    for (const h of this.hoops) {
      if (!h.model || !h.model.show || h.state === "ahead") continue;
      const d = Math.hypot(distance(cam, h.pos), cam.height - h.alt);
      if (d < h.radius * 1.6) h.model.show = false;
    }
    // Cloud deck follows the camera; scroll the pattern to show speed.
    if (this.phase === "cruise" || this.phase === "toCruise") {
      const v = this.cruise.kt * KT * 1.3 * dt;
      this.clouds.update(cam, this.cruise.cloudTop, Math.sin(s.heading * DEG) * v, Math.cos(s.heading * DEG) * v);
    }
  }

  /** Its real nose: the biplane's model stands nose-up on its tail wheel, so level flight is not zero in its state. */
  private nose(): { heading: number; pitch: number; bank: number } {
    return this.stunt ? noseOf(this.s) : this.s;
  }
  /** Flying along the right way up, not in the middle of a figure. */
  private calm(): boolean {
    const n = this.nose();
    return !this.stunt?.showing && Math.abs(n.bank) < 50 && Math.abs(this.s.gamma) < 20 && Math.abs(n.pitch) < 30;
  }

  /** What the altimeters read: feet above the sea (in a charter's fast-forwarded cruise, the height it is said to be at). */
  private shownAltFt(): number {
    const ref = this.arr && this.cruiseProgressFraction() > 0.5 ? this.arr : this.dep;
    return this.phase === "cruise" && !this.fly ? this.cruiseFt + this.cruise.altOffset / FT : (this.s.alt + ref.mslOffset) / FT;
  }

  // Test3: the cockpit's own screens, dials, clocks and compasses show this flight (src/next/screens).
  private screens: LiveScreens | null = null;
  private screenPorts: { t: number; list: Port[] } = { t: -Infinity, list: [] };

  /** Your own avatar in the pilot's seat. Behind the loading screen where it can be: first drawn in flight, it held the picture up (iPad, 2 Jan 2027). */
  private async startPilot(): Promise<void> {
    const pilot = this.view.loadPilot(loadLook());
    if (__ENGINE__ === "three") await Promise.race([pilot, new Promise((r) => setTimeout(r, 4000))]);
  }

  private async startScreens(): Promise<void> {
    if (!__TEST3__) return;
    const { LiveScreens } = await import("../next/screens/index.ts");
    if (!this.destroyed) this.screens = new LiveScreens(this.ac.id);
  }

  /** `slow`: seen from the cabin. */
  private updateScreens(slow: boolean): void {
    if (!this.screens) return;
    this.screens.tick(this.view.model, performance.now(), () => this.screenData(), slow);
    this.view.liveScreens = this.screens.on;
  }

  private screenData(): ScreenData {
    const s = this.s, level = s.speed * Math.cos(s.gamma * DEG), over = groundVelocity(this.stunt ? trackOf(s) : s.heading, level, s.onGround ? null : this.wind), t = performance.now();
    const port = (a: Airport): Port => {
      const [e0, e1] = a.runway.ends, into = this.wind ? (e: { lat: number; lon: number }, o: { lat: number; lon: number }) => Math.cos((bearing(e, o) - this.wind!.fromDeg) * DEG) : null;
      // The end it lands on: into the wind, or the one used most.
      const second = into ? into(e1, e0) > into(e0, e1) + 0.01 : e1.id === a.runway.preferred, [n, f] = second ? [e1, e0] : [e0, e1];
      return { code: a.code, name: a.city, lat: a.lat, lon: a.lon, rw: { id: n.id, a: n, b: f, ft: a.runway.lengthFt, elev: a.elevFt } };
    };
    if (t - this.screenPorts.t > 5000) this.screenPorts = { t, list: AIRPORTS.filter((a) => Math.abs(a.lat - s.lat) < 4 && distance(a, s) < 400_000).sort((a, b) => distance(a, s) - distance(b, s)).slice(0, 40).map(port) };
    const free = this.mission.kind === "sandbox", to = free ? this.navTarget : (this.arr?.airport ?? null), from = free ? this.freeFrom : this.dep.airport, ap = this.autopilot, mach = s.speed / speedOfSound(s.alt);
    return {
      id: this.ac.id, kt: indicated(s.speed, s.alt) / KT, tas: s.speed / KT, gs: over.speed / KT, mach,
      alt: this.shownAltFt(), agl: Math.max(0, (s.alt - this.groundHeightAt(s)) / FT), vs: s.onGround ? 0 : (s.vs / FT) * 60,
      hdg: this.nose().heading, trk: over.speed > 3 ? over.track : s.heading, pitch: this.nose().pitch, bank: this.nose().bank, gMax: s.air?.gMax ?? 1, gMin: s.air?.gMin ?? 1, gamma: s.gamma, load: s.onGround ? 1 : (s.load ?? 1),
      power: s.throttle, burner: s.throttle > (this.ac.blackbird ? BLACKBIRD_BURNER : this.ac.kind === "fighter" ? BURNER_LEVER : 9),
      gear: this.ac.shape.fixedGear ? 1 : this.view.gearOut, flaps: s.flaps, ground: s.onGround, nac: this.tilt ? nacelleOf(s) : 0,
      wind: this.wind ? { from: this.wind.fromDeg, kt: this.wind.speed / KT } : null, oat: airTempC(s.alt),
      ap: !!ap || !!this.copilot || (!free && !this.solo && !s.onGround),
      selAlt: Math.round((ap ? ap.alt / FT : this.cruiseFt || this.ac.cruiseAltFt) / 100) * 100, selKt: ap ? ap.ias / KT : Math.min(this.ac.vmo, indicated(this.ac.cruiseKt * KT, this.ac.cruiseAltFt * FT) / KT),
      vmo: this.ac.vmo, mmo: this.ac.mmo, vmin: this.heli ? 0 : stallSpeed(this.p, s.flaps) / KT,
      pos: { lat: s.lat, lon: s.lon }, from: from ? port(from) : null, to: to ? port(to) : null,
      dist: to ? distance(s, to) / 1852 : 0, brg: to ? bearing(s, to) : 0,
      route: free && this.route ? this.route.points.slice(this.routeIndex + 1) : null,
      ports: this.screenPorts.list, friends: (this.friends?.positions() ?? []).map((f) => ({ ...f, alt: f.alt / FT })), now: new Date(),
    };
  }

  private updateCockpit(): void {
    const s = this.s;
    const inside = this.view.mode === "cockpit";
    // A modelled cockpit is looked at directly (with figures on its HUD glass); the others get
    // the drawn panel over the view, with the model hidden.
    const real = this.view.has3dCockpit;
    const drawn = inside && !real;
    if (this.cockpit.visible !== drawn) this.cockpit.show(drawn);
    // A modelled cabin is its own window frame; the others get the drawn porthole.
    const pax = this.view.mode === "window" && !this.view.hasCabinSeat;
    if (this.paxWindow.visible !== pax) this.paxWindow.show(pax);
    if (this.view.model) this.view.model.show = !inside || real;
    this.hudGlass.place(inside && real && !this.paused ? this.view.hudOnScreen() : null);
    const altFt = this.shownAltFt();
    this.view.altimeterFt = altFt;
    if (inside ? real : this.view.mode === "window" && this.view.hasCabinSeat) this.updateScreens(!inside);
    if (!inside) return;
    if (real) {
      this.hudGlass.update({
        iasKt: indicated(s.speed, s.alt) / KT,
        altFt,
        heading: s.heading,
        pitch: s.pitch,
        bank: s.bank,
        mach: s.speed / speedOfSound(s.alt),
        load: s.onGround ? 1 : (s.load ?? 1),
      });
      return;
    }
    this.cockpit.update({
      iasKt: indicated(s.speed, s.alt) / KT,
      altFt,
      heading: s.heading,
      pitch: s.pitch,
      bank: s.bank,
      vsFpm: (s.vs / FT) * 60,
      throttle: s.throttle,
      flaps: s.flaps,
      gearDown: s.gearDown,
      fixedGear: this.ac.shape.fixedGear,
    });
  }

  private updateHud(): void {
    this.updateCockpit();
    // The stick only steers here (the co-pilot flies up and down): no "nose down / pull to climb" beside it.
    this.d.hud.setSteerOnly(this.mission.kind !== "sandbox" && !this.solo && this.d.assistLevel < 2 && !this.s.onGround && this.phase !== "l6");
    this.d.hud.setGetOut(this.getOutLabel());
    const s = this.s;
    this.d.world.setMotion?.(s.speed);
    if (this.mission.kind === "sandbox") this.d.hud.updateMaps({ pos: s, heading: this.stunt ? trackOf(s) : s.heading, target: this.navTarget, route: this.route ? this.route.points.slice(this.routeIndex + 1) : null, direct: this.heli, turns: this.routeTurns(), friends: this.friends?.positions() });
    this.d.hud.update(this.hudData());
    this.updateShare();
  }

  /** What the instruments show (yours, and sent to friends riding along). */
  private hudData(): HudData {
    const s = this.s;
    const ref = this.arr && this.cruiseProgressFraction() > 0.5 ? this.arr : this.dep;
    const altFt = (s.alt + ref.mslOffset) / FT;
    const inCruise = this.phase === "cruise" && !this.fly;
    // Above the ground right below: shown in the air within 2,500 ft of it (not in the
    // charter's fast-forwarded cruise, which flies at a pretend height).
    const gr = this.groundAt(s);
    const aglFt = (s.alt - gr.h) / FT;
    const showAgl = !s.onGround && !inCruise && this.phase !== "crashed" && aglFt < 2500;
    return {
      speedKt: indicated(s.speed, s.alt) / KT,
      groundKt: groundVelocity(this.stunt ? trackOf(s) : s.heading, s.speed * Math.cos(s.gamma * DEG), s.onGround ? null : this.wind).speed / KT,
      windText: this.mission.kind === "sandbox" ? this.windText() : null,
      mach: this.ac.blackbird && !s.onGround ? s.speed / speedOfSound(s.alt) : undefined,
      altFt: inCruise ? this.cruiseFt + this.cruise.altOffset / FT : altFt,
      aglFt: showAgl ? Math.max(0, aglFt) : null,
      // The map under the playne is still coarse: the figure is a guess (shown as "about").
      aglSure: gr.known,
      heading: this.stunt ? trackOf(s) : s.heading,
      bank: this.nose().bank,
      pitch: this.nose().pitch,
      load: this.stunt ? (s.load ?? 1) : undefined,
      stunt: this.stunt && !this.walker ? { smoke: this.stunt.smokeOn, color: this.stunt.color, showing: this.stunt.showing, clock: this.stunt.clock } : undefined,
      throttle: this.playerPower() || (this.tilt && !this.autopilot) ? this.d.controls.state.throttle : s.throttle,
      gearDown: s.gearDown,
      fixedGear: this.ac.shape.fixedGear,
      flaps: s.flaps,
      nacelle: this.tilt ? nacelleOf(s) : undefined,
      onGround: s.onGround,
      progress: this.mission.kind === "charter" ? this.cruiseProgressFraction() : this.mission.kind === "sandbox" && this.navTarget ? 1 - distance(s, this.navTarget) / this.navStartDist : null,
      from: this.dep.airport.code,
      to: (this.arr ?? this.dep).airport.code,
      warp: inCruise,
      hoopsLeft: this.hoops.length ? this.hoops.length - this.hoopIndex : null,
      airbrake: this.p.speedbrakes ? this.speedbrakeOut : null,
      airbrakeOk: this.speedbrakeCanOpen,
      padUse: this.radioReady ? "Radio" : this.getOutLabel(),
      cruiseAltFt: this.cruiseFt || this.ac.cruiseAltFt,
      flapLimitsKt: [1, 2, 3].map((n) => this.flapLimit(n) / KT),
    };
  }

  // (The Osprey's too, always: while its rotors tilt its computers change the power underneath, and the knob used to show
  // that, sliding by itself. Owner, 29 Dec 2026. In the real one the lever stays where the pilot left it.)
  /** Phases where the lever is the player's, not the co-pilot's. */
  private playerPower(): boolean {
    if (this.phase === "l7up") return true;
    return ["lineup", "roll", "l2go", "l2slow", "l2brake"].includes(this.phase) && this.s.onGround;
  }

  private cruiseProgressFraction(): number {
    const d = distance(this.origin, this.s);
    return clamp(d / this.routeTotal, 0, 1);
  }

  private async finish(completed: boolean, line?: Line): Promise<void> {
    if (this.phase === "done") return;
    this.setPhase("done");
    this.result.completed = completed;
    this.hudPrompt(null);
    if (line) await this.say(line);
    if (this.mission.kind === "lesson") await this.say(LINES.lessonDone);
    if (!this.destroyed) this.onDone(this.result);
  }

  // ------------------------------------------------------------------ walking (avatar)

  /** Stopped on the ground in Free Flight: you may get out and walk around. */
  private canGetOut(): boolean {
    const s = this.s;
    return this.mission.kind === "sandbox" && this.phase === "free" && !!s && s.onGround && s.speed < 0.5 && !this.walker && !this.walkStarting;
  }

  /**
   * Playnes with a cabin you can stand up in (the jets, the PC-12, the Chinook): up and about,
   * high in Free Flight. The autopilot flies (the Chinook hovers), or a friend in the co-pilot
   * seat carries on flying.
   */
  private canStandUp(): boolean {
    const s = this.s;
    if (this.mission.kind !== "sandbox" || this.phase !== "free" || !s || s.onGround || this.walker || this.walkStarting) return false;
    if (!RIGS[this.ac.id]?.cabin?.floors?.length) return false;
    return s.alt - this.groundHeightAt(s) > this.standUpHeight() && s.bank < 35 && s.bank > -35;
  }

  /** How high above the ground before you may stand up (m): a hovering Chinook can be lower. */
  private standUpHeight(): number {
    return this.heli ? 45 : 150;
  }

  private getOutLabel(): string | false {
    return this.canGetOut() ? "Get out" : this.canStandUp() ? "Stand up" : false;
  }

  /** The playne, as your avatar sees it once inside: where it is, its cabin, its door. */
  private playneLink(): PlayneLink | null {
    const rig = RIGS[this.ac.id];
    if (!rig?.cabin) return null;
    return {
      frame: () => this.view.frame,
      cabin: rig.cabin,
      seat: rig.seat ?? null,
      door: () => this.view.door,
      doorTarget: () => this.view.doorTarget,
      flying: () => !this.s.onGround,
    };
  }

  /** Stand up from the pilot's seat and walk about the cabin (the autopilot flies). */
  private async standUp(): Promise<void> {
    if (!this.canStandUp()) return;
    const s = this.s;
    this.walkStarting = true;
    try {
      const fp = await playneFootprint(this.ac);
      if (this.destroyed || this.walker || this.phase !== "free" || s.onGround) return;
      const link = this.playneLink()!;
      // A friend flying your playne carries on; otherwise the autopilot takes over.
      if (!this.copilot) this.walkAutopilotOn();
      const walker = new Walker(this.d.world, loadLook(), { lat: s.lat, lon: s.lon, h: s.alt, heading: s.heading }, (p) => this.walkGround(p), {
        lat: s.lat, lon: s.lon, alt: s.alt, heading: s.heading, zMin: fp.zMin, zMax: fp.zMax, radius: fp.radius, door: fp.door, wing: fp.wing, low: fp.low,
      }, undefined, link);
      const pilot = link.cabin!.seats.find((x) => x.kind === "pilot")!;
      walker.enterSeat(pilot);
      await walker.load();
      if (this.destroyed || this.phase !== "free") {
        walker.destroy();
        return;
      }
      walker.standUp();
      this.startWalking(walker);
    } finally {
      this.walkStarting = false;
    }
  }

  /** The autopilot holds the playne while you're out of the pilot's seat (the Chinook hovers). */
  private walkAutopilotOn(): void {
    const s = this.s;
    this.autopilot = { heading: s.heading, alt: Math.max(s.alt, this.groundHeightAt(s) + this.standUpHeight()), ias: Math.max(indicated(s.speed, s.alt), this.p.vapp * 1.3) };
    this.walkAutopilot = true;
  }

  /** Climb out beside the door and walk around as your avatar. */
  async getOut(outside = false): Promise<void> {
    if (!this.canGetOut()) {
      if (!outside) void this.standUp();
      return;
    }
    this.walkStarting = true;
    const s = this.s;
    try {
      const fp = await playneFootprint(this.ac);
      if (this.destroyed || this.walker || this.phase !== "free" || !s.onGround) return;
      const link = this.playneLink();
      if (link) {
        // A playne with a door you can open: out through it (or, starting outside, by it).
        this.d.controls.setThrottle(0, false);
        s.throttle = 0;
        s.speed = 0;
        const door = link.cabin!.door;
        const spot = outside ? standOff(door.outside, fp.zMax - fp.zMin, !!door.wing) : { x: door.outside[0], z: door.outside[1], turn: 90 };
        const at = this.besidePlayne(spot.x, spot.z);
        const walker = new Walker(this.d.world, loadLook(), { ...at, h: this.d.world.kind === "google" ? s.alt : (this.walkGround(at) ?? s.alt), heading: (s.heading + spot.turn + 360) % 360 }, (p) => this.walkGround(p), {
          lat: s.lat, lon: s.lon, alt: s.alt, heading: s.heading, zMin: fp.zMin, zMax: fp.zMax, radius: fp.radius, door: fp.door, wing: fp.wing, low: fp.low,
        }, this.d.world.kind === "google" ? (p) => this.d.world.groundHeightDetailed(p) : undefined, link);
        const pilot = link.cabin!.seats.find((x) => x.kind === "pilot")!;
        if (!outside) walker.enterSeat(pilot);
        await walker.load();
        if (this.destroyed) {
          walker.destroy();
          return;
        }
        if (!outside) {
          if (door.kind === "car") {
            this.view.setDoor(true);
            this.d.audio.sfx("click");
            this.climbOutPending = true;
          } else walker.standUp();
        }
        this.startWalking(walker);
        return;
      }
      // Standing at the door, facing away from the playne and a little forward.
      const hr = s.heading * DEG;
      const right = -fp.door.x;
      const at: LatLon = {
        lat: s.lat + (fp.door.z * Math.cos(hr) - right * Math.sin(hr)) / 111320,
        lon: s.lon + (fp.door.z * Math.sin(hr) + right * Math.cos(hr)) / (111320 * Math.cos(s.lat * DEG)),
      };
      // (Google's 3D world: start level with the wheels, which sit on the ground you see; the
      // detailed measurements take over as they come in.)
      const g = this.d.world.kind === "google" ? s.alt : this.walkGround(at);
      const facing = (s.heading - 60 + 360) % 360;
      this.d.controls.setThrottle(0, false);
      s.throttle = 0;
      s.speed = 0;
      const walker = new Walker(this.d.world, loadLook(), { ...at, h: g ?? s.alt, heading: facing }, (p) => this.walkGround(p), {
        lat: s.lat, lon: s.lon, alt: s.alt, heading: s.heading, zMin: fp.zMin, zMax: fp.zMax, radius: fp.radius, door: fp.door, wing: fp.wing, low: fp.low,
      }, this.d.world.kind === "google" ? (p) => this.d.world.groundHeightDetailed(p) : undefined);
      await walker.load();
      if (this.destroyed) {
        walker.destroy();
        return;
      }
      this.startWalking(walker);
      this.d.audio.sfx("thunk");
    } finally {
      this.walkStarting = false;
    }
  }

  /** On foot (or up and about in the cabin): the walking controls instead of the flying ones. */
  private startWalking(walker: Walker): void {
      this.walker = walker;
      this.ownPark = walker.playne;
      this.guestOf = null;
      if (!this.walkPad) {
        const pad = new WalkPad(this.d.hud.root.parentElement ?? document.body);
        pad.onLook = (dy, dp) => this.walker?.addLook(dy, dp);
        pad.onView = () => this.walker?.toggleView();
        pad.onAction = () => this.walkAction();
        pad.onOther = () => this.walker?.act(true);
        pad.onPause = () => this.d.controls.emit("pause");
        pad.onSay = () => {
          if (this.d.net) chat.pick(this.d.net, () => this.d.audio.sfx("click"));
        };
        pad.onHud = () => this.toggleRiderHud();
        pad.onFly = () => this.askToFly();
        this.walkPad = pad;
      }
      this.walkPad.show(true);
      this.walkPad.setAction(null);
      this.d.hud.setGetOut(false);
      this.d.hud.hide();
      this.cockpit.show(false);
      this.paxWindow.show(false);
      this.hudGlass.place(null);
      if (this.view.model) this.view.model.show = true;
      this.view.setPilotAway(true);
  }

  /** Map coordinates of a spot beside the playne (x to its left, z toward its nose). */
  private besidePlayne(x: number, z: number): LatLon {
    const s = this.s;
    const hr = s.heading * DEG;
    const right = -x;
    return {
      lat: s.lat + (z * Math.cos(hr) - right * Math.sin(hr)) / 111320,
      lon: s.lon + (z * Math.sin(hr) + right * Math.cos(hr)) / (111320 * Math.cos(s.lat * DEG)),
    };
  }

  /** Back in the seat: the flight carries on where it was. */
  private climbIn(): void {
    if (!this.walker) return;
    this.endWalking();
    if (this.walkAutopilot) {
      this.walkAutopilot = false;
      this.autopilot = null;
    }
    this.view.setDoor(false);
    this.view.setPilotAway(false);
    this.view.resetLook();
    this.d.hud.show("FREE", "—");
    this.d.hud.setRouteShown(this.navTarget !== null);
    this.d.hud.setSandbox(true);
    this.d.hud.setHeli(this.heli, this.tilt);
    this.d.hud.setAutoFlaps(this.autoFlaps);
    this.d.hud.setRudder((!!this.d.realism || !!this.stunt) && !this.heli);
    // Back in your seat while a friend flies: their flight carries on, with the passenger view.
    if (this.copilot) this.d.hud.setRider(true);
    this.d.audio.sfx("thunk");
    if (this.d.audio.engineRunning) this.d.audio.setEngineLevel(1);
    else this.d.audio.startEngine(this.engineKind);
    this.updateCamera(0);
  }

  /** Put the walking controls away (climbing back in, or a crash while you were up). */
  private endWalking(): void {
    this.endRiding();
    this.walker?.destroy();
    this.walker = null;
    this.guestOf = null;
    this.ownPark = null;
    this.climbOutPending = false;
    this.walkPad?.show(false);
  }

  private walkAction(): void {
    const w = this.walker;
    if (!w) return;
    if (w.link) w.act();
    else if (w.doorDistance() < 2.2) this.climbIn();
  }

  /** The ground for walking: the drawn runway on the offline maps, the real ground elsewhere. */
  private walkGround(p: LatLon): number | undefined {
    if (this.drawsRunwaysAt(p))
      for (const r of [this.dep, this.arr, ...this.allRunways]) {
        if (r && Math.abs(r.end.lat - p.lat) < 0.06 && Math.abs(r.end.lon - p.lon) < 0.1 && onRunwayArea(r, p))
          return runwayHeight(r, runwayCoords(r, p).s) + (this.runwayPrims.length ? RUNWAY_LIFT : 0);
      }
    const h = this.d.world.groundHeight(p, true);
    if (h !== undefined && this.d.world.kind !== "google") {
      // Trees and houses on the offline map are solid too: their tops count as the ground there.
      const top = this.d.world.obstacleTop(p, 0.6);
      if (top !== null && top > h) return top;
    }
    return h;
  }

  private updateWalking(dt: number): void {
    const w = this.walker!;
    const pad = this.walkPad!;
    const k = this.d.controls.walkInput(dt);
    if (k.turn || k.lookUp) w.addLook((k.turn * 110) / w.zoom, (k.lookUp * 70) / w.zoom);
    if (k.zoom) w.addZoom(k.zoom);
    if (k.view) w.toggleView();
    if (k.act) this.walkAction();
    if (k.other && w.link) w.act(true);
    // What the walker asked for: the door, or the controls (sat in the pilot's seat).
    for (let e = w.takeEvent(); e; e = w.takeEvent()) {
      if (e.type === "door") {
        // A friend's door: ask them (their game opens it, if their playne is stopped).
        if (w.link?.guest && this.guestOf) this.d.net?.askDoor(this.guestOf, e.open);
        else this.view.setDoor(e.open);
        this.d.audio.sfx("click");
      } else if (!w.link?.guest) this.climbIn();
    }
    if (!this.walker) return; // climbed in
    this.friendPlaynes(w);
    if (!this.walker) return; // the friend's playne went away while riding in it
    this.updateRiding(w, dt);
    if (this.climbOutPending && this.view.door > 0.8) {
      this.climbOutPending = false;
      w.climbOut();
    }
    const still = !!this.watching;
    w.update(dt, still ? { fwd: 0, side: 0, run: false, jump: false } : {
      fwd: Math.max(-1, Math.min(1, k.fwd + pad.stick.y)),
      side: Math.max(-1, Math.min(1, k.side + pad.stick.x)),
      run: k.run || Math.hypot(pad.stick.x, pad.stick.y) > 0.92,
      jump: k.jump || pad.takeJump(),
    });
    w.updateCamera();
    if (w.link) pad.setAction(w.actionLabel(), w.otherLabel());
    else pad.setAction(w.doorDistance() < 2.2 ? "Climb in" : null);
    pad.setSay(this.d.net?.status === "ready" && this.d.net.friends.size > 0);
    pad.setHint(w.bumped > 1.5 ? "Too high to climb: find another way!" : null);
    const pos = w.position;
    this.d.world.updateScenery(pos, pos.height, 1.7);
  }

  // ------------------------------------------------------------------ flying with friends

  /** Send where you are (15 times a second) and move friends' playnes. */
  private netTick(dt: number): void {
    const net = this.d.net;
    if (!net || this.mission.kind !== "sandbox") return;
    if (!net.inGroup) {
      if (this.friends) this.dropFriends(net);
      return;
    }
    if (!this.friends) this.friends = this.makeFriends(net);
    const s = this.s;
    const w = this.walker;
    const ws = w && !w.inside ? { lat: w.lat, lon: w.lon, h: w.h, hd: w.heading, sp: w.speed } : undefined;
    const rd = w && w.inside && w.link?.guest && this.guestOf ? { id: this.guestOf, x: w.local[0], y: w.local[1], z: w.local[2], hd: w.heading, s: w.seatIndex, sp: w.speed } : undefined;
    const body = w?.body();
    // A friend climbed in through your door: it shuts once you get going.
    if (!w && this.view.doorTarget > 0.5 && s.speed > 1.5) this.view.setDoor(false);
    if (this.view.guestDoorTarget > 0.5 && s.speed > 1.5) this.view.setGuestDoor(false);
    const c = this.d.controls.state;
    net.sendState({
      ac: this.ac.id, lat: s.lat, lon: s.lon, alt: s.alt, hd: s.heading, p: s.pitch, b: s.bank, spd: s.speed, thr: s.throttle, fl: s.flaps, gr: s.gearDown, og: s.onGround,
      sm: this.stunt?.smokeOn && !w ? this.stunt.color + 1 : undefined,
      in: this.stunt ? [this.stunt.shown.roll, this.stunt.shown.pitch, this.stunt.shown.rudder, 0] : [clamp((this.lastCmd.targetBank - s.bank) / 12, -1, 1), s.onGround ? c.pitch : clamp((this.lastCmd.targetVs - s.vs) / 4, -1, 1), s.onGround ? c.roll : 0, Math.max(this.speedbrakeOut ? 1 : 0, this.spoilersOut)],
      dr: this.view.door, away: !!w, w: ws, ap: this.landedAt ?? undefined, rd,
      dg: this.view.guestDoor || undefined, fg: body ? packBody(body) : undefined,
    });
    this.friends.update(dt);
    // Sharing the controls: the friend flying your playne went quiet, or left the co-pilot seat.
    if (this.copilot) {
      const name = this.friendName(this.copilot.id);
      if (performance.now() - this.copilot.at > 8000) this.endCopilot(`Lost ${name}'s controls: you have them.`);
      else if (this.copilotFriend() !== this.copilot.id) this.endCopilot(`${name} left the seat: you have the controls.`);
    }
    // Friends riding in your playne see its instruments.
    const now = performance.now();
    if (net.me && (!w || this.copilot) && now - this.lastHudSent >= 100) {
      const riders: string[] = [];
      for (const f of net.friends.values()) if (net.stateOf(f)?.rd?.id === net.me) riders.push(f.id);
      if (riders.length) {
        this.lastHudSent = now;
        const d = this.hudData();
        net.sendHud(riders, {
          spd: d.speedKt, gs: d.groundKt, alt: d.altFt, agl: d.aglFt, hd: d.heading, b: d.bank, pt: d.pitch, th: this.s.throttle,
          gr: d.gearDown, fg: d.fixedGear, fl: d.flaps, og: d.onGround, ab: d.airbrake, abk: d.airbrakeOk, cr: d.cruiseAltFt, fll: d.flapLimitsKt.map((v) => Math.round(v)), pl: this.copilot?.id ?? "",
        });
      }
    }
  }

  // ------------------------------------------------------------------ sharing the controls

  private friendName(id: string): string {
    return this.d.net?.friends.get(id)?.name ?? "Your friend";
  }

  /** Your own settings that change how a playne flies (they go with you when you fly a friend's). */
  private pilotSettings(): PilotSettings {
    const d = this.d;
    return { crashes: !!d.crashes, assistLevel: d.assistLevel, autoSpeed: !!d.autoSpeed, freeHelp: !!d.freeHelp, realControls: !!d.realControls, realStalls: !!d.realStalls, realism: !!d.realism, heavy: !!d.heavy, rotorAir: !!d.rotorAir, autoGear: !!d.autoGear };
  }

  /** The friend sitting in your playne's co-pilot seat, if any. */
  private copilotFriend(): string | null {
    const net = this.d.net;
    const seats = RIGS[this.ac.id]?.cabin?.seats;
    if (!net?.me || !seats || this.mission.kind !== "sandbox") return null;
    for (const f of net.friends.values()) {
      const rd = net.stateOf(f)?.rd;
      if (rd && rd.id === net.me && rd.s >= 0 && seats[rd.s]?.kind === "copilot") return f.id;
    }
    return null;
  }

  /** Your playne's share button: "Let Ava fly" (a friend in the co-pilot seat) or "Take controls". */
  private updateShare(): void {
    if (this.copilot) return this.d.hud.setShare("Take controls");
    const id = this.phase === "free" ? this.copilotFriend() : null;
    if (!id) {
      this.flyAsk = null;
      this.giving = null;
      return this.d.hud.setShare(null);
    }
    const now = performance.now();
    if (this.giving && now - this.giving.at > 8000) this.giving = null;
    const name = this.friendName(id);
    this.d.hud.setShare(this.giving?.id === id ? `Asking ${name}…` : `Let ${name} fly`, this.flyAsk?.id === id && now - this.flyAsk.at < 20000);
  }

  /** The share button: hand the controls to the friend in the co-pilot seat, or take them back. */
  private share(): void {
    const net = this.d.net;
    if (!net) return;
    if (this.flyingFor) return this.giveBack();
    this.d.audio.sfx("click");
    if (this.copilot) {
      net.ctl(this.copilot.id, { c: "take" });
      this.endCopilot("You have the controls.");
      return;
    }
    const id = this.copilotFriend();
    if (!id || this.walker || this.phase !== "free") return;
    this.giving = { id, at: performance.now() };
    net.ctl(id, { c: "give" });
  }

  /** A friend took your controls: their settings fly your playne until you take them back. */
  private startCopilot(id: string, set: PilotSettings): void {
    this.copilot = { id, input: { r: 0, p: 0, t: this.s.throttle, b: 0, sl: 0 }, at: performance.now(), own: this.pilotSettings() };
    this.giving = this.flyAsk = null;
    Object.assign(this.d, set);
    this.autopilot = null;
    this.d.hud.setRider(true);
    this.d.hud.setRudder((!!this.d.realism || !!this.stunt) && !this.heli);
    this.d.hud.toast(`${this.friendName(id)} is flying!`, "good");
    this.d.audio.sfx("chirp");
  }

  /** Your controls again (and your own settings). */
  private endCopilot(msg: string | null): void {
    const c = this.copilot;
    if (!c) return;
    Object.assign(this.d, c.own);
    this.copilot = null;
    this.d.controls.reset();
    this.d.controls.setThrottle(this.s.throttle, false);
    this.d.hud.setRider(false);
    this.d.hud.setRudder((!!this.d.realism || !!this.stunt) && !this.heli);
    // Out of the pilot's seat (walking the cabin): the autopilot flies until you sit back down.
    if (this.walker && this.walker.inside && !this.s.onGround) {
      this.walkAutopilotOn();
      if (msg) msg += " The autopilot is flying until you sit down.";
    }
    if (msg) this.d.hud.toast(msg, "info");
  }

  private onCtl(from: string, c: CtlMsg): void {
    const net = this.d.net;
    if (!net) return;
    const now = performance.now();
    const name = this.friendName(from);
    if (c.c === "ask") {
      if (this.copilot || this.copilotFriend() !== from) return;
      this.flyAsk = { id: from, at: now };
      this.d.hud.toast(`${name} would like to fly!`, "info");
      this.d.audio.sfx("chirp");
    } else if (c.c === "pilot") {
      if (this.giving?.id === from && now - this.giving.at < 8000 && this.copilotFriend() === from && !this.walker && !this.copilot) this.startCopilot(from, c.set);
    } else if (c.c === "back") {
      if (this.copilot?.id === from) this.endCopilot(`${name} gave you the controls back.`);
    } else if (c.c === "give") {
      // You're in their co-pilot seat: you fly (with your own settings), or say no if you've moved.
      if (this.copilotSeatOf(from) && !this.flyingFor) {
        net.ctl(from, { c: "pilot", set: this.pilotSettings() });
        this.startFlyingFor(from);
      } else net.ctl(from, { c: "back" });
    } else if (c.c === "take") {
      if (this.flyingFor === from) this.stopFlyingFor(`${name} has the controls.`);
    }
  }

  /** Sitting in this friend's co-pilot seat. */
  private copilotSeatOf(id: string): boolean {
    const w = this.walker;
    if (!w || this.guestOf !== id || !w.inside || w.where !== "seat") return false;
    return w.link?.cabin?.seats[w.seatIndex]?.kind === "copilot";
  }

  /** You fly your friend's playne: the full flying screen, its instruments, your controls sent to them. */
  private startFlyingFor(id: string): void {
    this.flyingFor = id;
    this.riderShown = false;
    this.walkPad?.show(false);
    const hud = this.d.hud;
    hud.show("FREE", "—");
    hud.setRider(false);
    hud.setRouteShown(false);
    hud.setSandbox(true);
    const st = this.friendState(id);
    const heli = !!st && isHelicopter(AIRCRAFT.find((a) => a.id === st.ac) ?? this.ac);
    hud.setHeli(heli, !!st && !!AIRCRAFT.find((a) => a.id === st.ac)?.tiltrotor);
    hud.setAutoFlaps(false);
    hud.setRudder((!!this.d.realism || !!this.stunt) && !heli);
    this.d.controls.reset();
    this.d.controls.setThrottle(this.riderHud?.from === id ? this.riderHud.h.th : (st?.thr ?? 0), false);
    hud.toast(`You're flying ${this.friendName(id)}'s playne!`, "good");
    this.d.audio.sfx("chirp");
  }

  private stopFlyingFor(msg: string | null): void {
    if (!this.flyingFor) return;
    this.flyingFor = null;
    this.d.hud.setShare(null);
    this.d.hud.hide();
    this.riderShown = false;
    if (this.walker) this.walkPad?.show(true);
    if (msg) this.d.hud.toast(msg, "info");
  }

  /** Flying a friend's playne: give them the controls back. */
  private giveBack(): void {
    if (!this.flyingFor) return;
    this.d.audio.sfx("click");
    this.d.net?.ctl(this.flyingFor, { c: "back" });
    this.stopFlyingFor("You gave the controls back.");
  }

  private friendState(id: string): NetState | null {
    const net = this.d.net;
    const f = net?.friends.get(id);
    return f ? net!.stateOf(f) : null;
  }

  /** A friend's instruments as your screen shows them. */
  private hudFromNet(h: NetHud, throttle: number): HudData {
    return {
      speedKt: h.spd, groundKt: h.gs, windText: null, altFt: h.alt, aglFt: h.agl, heading: h.hd, bank: h.b, pitch: h.pt, throttle,
      gearDown: h.gr, fixedGear: h.fg, flaps: h.fl, onGround: h.og, progress: null, from: "", to: "", warp: false, hoopsLeft: null,
      airbrake: h.ab, airbrakeOk: h.abk !== false, padUse: false, cruiseAltFt: h.cr, flapLimitsKt: h.fll,
    };
  }

  /**
   * Riding in a friend's playne: their instruments (unless hidden with "Gauges"), "Ask to fly"
   * from the co-pilot seat, and while you fly it, your controls go to their game.
   */
  private updateRiding(w: Walker, dt: number): void {
    const net = this.d.net;
    const pad = this.walkPad!;
    const now = performance.now();
    const riding = !!net && !!this.guestOf && w.inside;
    if (this.flyingFor && !this.copilotSeatOf(this.flyingFor)) {
      net?.ctl(this.flyingFor, { c: "back" });
      this.stopFlyingFor(null);
    }
    const rh = this.riderHud;
    const h = riding && rh && rh.from === this.guestOf && now - rh.at < 2000 ? rh.h : null;
    const st = riding ? this.friendState(this.guestOf!) : null;
    const maps = () => {
      if (st) this.d.hud.updateMaps({ pos: { lat: st.lat, lon: st.lon }, heading: st.hd, target: null, route: null, direct: false, friends: this.friends?.positions() });
    };
    if (this.flyingFor) {
      const c = this.d.controls;
      c.update(dt);
      if (this.d.hud.brakeHeld) c.state.brake = 1;
      net!.sendInput(this.flyingFor, { r: c.state.roll, p: c.state.pitch, t: c.state.throttle, b: c.state.brake, sl: c.state.slide });
      if (h) this.d.hud.update(this.hudFromNet(h, c.state.throttle));
      this.d.hud.setShare("Give back");
      maps();
      return;
    }
    const show = riding && !!h && !this.riderHudOff;
    if (show !== this.riderShown) {
      this.riderShown = show;
      const hud = this.d.hud;
      if (show) {
        hud.show("FREE", "—");
        hud.setRouteShown(false);
        hud.setSandbox(true);
        hud.setRider(true);
        hud.setGetOut(false);
        hud.setShare(null);
        const theirs = AIRCRAFT.find((a) => a.id === st?.ac);
        hud.setHeli(!!theirs && isHelicopter(theirs), !!theirs?.tiltrotor);
      } else {
        hud.setRider(false);
        hud.hide();
      }
      pad.setRiding(show);
    }
    if (show) {
      this.d.hud.update(this.hudFromNet(h!, h!.th));
      maps();
    }
    pad.setHudToggle(riding && !!h, !this.riderHudOff);
    const inCopilot = !!this.guestOf && this.copilotSeatOf(this.guestOf);
    pad.setFly(inCopilot && !!h && h.pl === "" ? (now - this.askedAt < 10000 ? "Asked!" : "Ask to fly") : null);
  }

  /** Riding along: put the instruments away (or back). */
  private toggleRiderHud(): void {
    this.riderHudOff = !this.riderHudOff;
    this.d.audio.sfx("click");
  }

  /** In a friend's co-pilot seat: ask them to let you fly. */
  private askToFly(): void {
    if (!this.guestOf || !this.d.net || performance.now() - this.askedAt < 10000) return;
    this.askedAt = performance.now();
    this.d.net.ctl(this.guestOf, { c: "ask" });
    this.d.audio.sfx("click");
    this.d.hud.toast(`Asked ${this.friendName(this.guestOf)}!`, "info");
  }

  /** Riding along: the instruments off the screen, controls back to walking. */
  private endRiding(): void {
    if (this.flyingFor) {
      this.d.net?.ctl(this.flyingFor, { c: "back" });
      this.flyingFor = null;
      this.d.hud.setShare(null);
    }
    if (this.riderShown) {
      this.riderShown = false;
      this.d.hud.setRider(false);
      this.d.hud.hide();
    }
    this.walkPad?.setRiding(false);
    this.walkPad?.setHudToggle(false, false);
    this.walkPad?.setFly(null);
  }

  /** Where your playne is (for the friends list). */
  get position(): LatLon | null {
    return this.s ? { lat: this.s.lat, lon: this.s.lon } : null;
  }

  /** Join up with a friend: in the air, just behind and beside them at their speed. */
  joinFriend(id: string): boolean {
    const net = this.d.net;
    const f = net?.friends.get(id);
    const fs = f && net!.stateOf(f);
    if (!fs || this.walker || this.mission.kind !== "sandbox" || this.phase !== "free") return false;
    const s = this.s;
    if (fs.og) {
      // On the ground: start on the runway where they are (the nearest airport to them).
      this.startFreeAt(this.nearestAirportTo(fs), 1);
      return true;
    }
    // 120 m behind, 40 m to the right, 10 m above.
    const hr = fs.hd * DEG;
    const back = -120, right = 40;
    const dn = back * Math.cos(hr) - right * Math.sin(hr);
    const de = back * Math.sin(hr) + right * Math.cos(hr);
    s.lat = fs.lat + dn / 111320;
    s.lon = fs.lon + de / (111320 * Math.cos(fs.lat * DEG));
    s.alt = fs.alt + 10;
    s.heading = fs.hd;
    s.pitch = 0;
    s.bank = 0;
    s.vs = 0;
    s.speed = Math.max(fs.spd, this.p.vapp * 1.2);
    s.onGround = false;
    s.gearDown = false;
    this.placedAt = this.time;
    this.d.controls.reset();
    this.d.world.afterTeleport?.();
    this.view.resetCameraHeading(fs.hd);
    this.groundCache.valid = false;
    return true;
  }

  private makeFriends(net: NetSession): FriendsView {
    const fv = new FriendsView(this.d.world, net, this.d.audio, () => ({ ac: this.ac.id, frame: this.view.frame }));
    net.onSay = (from, i) => {
      const f = net.friends.get(from);
      if (!f) return;
      fv.said(from, SAYINGS[i]);
      chat.show(`${f.name}:`, SAYINGS[i]);
      this.d.audio.sfx("chirp");
    };
    net.onDoor = (from, open) => this.friendAtDoor(from, open);
    net.onCtl = (from, c) => this.onCtl(from, c);
    net.onInput = (from, i) => {
      if (this.copilot?.id === from) {
        this.copilot.input = i;
        this.copilot.at = performance.now();
      }
    };
    net.onButton = (from, b) => {
      if (this.copilot?.id === from) this.onControl(b, true);
    };
    net.onHud = (from, h) => {
      this.riderHud = { from, h, at: performance.now() };
    };
    return fv;
  }

  private dropFriends(net: NetSession): void {
    this.stopWatching();
    // Riding in a friend's playne when the group ends: back in your own.
    if (this.guestOf && this.walker?.inside) this.leaveHost();
    if (this.walker && this.guestOf) this.backToOwn(this.walker);
    if (this.walker) this.walker.solids = [];
    this.friends?.destroy();
    this.friends = null;
    this.friendPark.clear();
    this.endCopilot(null);
    net.onSay = () => {};
    net.onDoor = () => {};
    net.onCtl = () => {};
    net.onInput = () => {};
    net.onButton = () => {};
    net.onHud = () => {};
  }

  /** A friend at your door asks for it to open (or close): yes, while your playne is stopped. */
  private friendAtDoor(from: string, open: boolean): void {
    const s = this.s;
    if (this.mission.kind !== "sandbox" || this.phase !== "free" || !s.onGround || s.speed > 1 || !RIGS[this.ac.id]?.cabin) return;
    if (RIGS[this.ac.id]?.guestDoor) {
      if (this.view.guestDoorTarget > 0.5 === open) return;
      this.view.setGuestDoor(open);
    } else {
      if (this.view.doorTarget > 0.5 === open) return;
      this.view.setDoor(open);
    }
    this.d.audio.sfx("click");
    const f = this.d.net?.friends.get(from);
    if (open && f) chat.show(f.name, "is at your door 🚪");
  }

  private footprintOf(ac: string): Footprint | null {
    if (!this.footprints.has(ac)) {
      this.footprints.set(ac, null);
      const def = AIRCRAFT.find((a) => a.id === ac);
      if (def) void playneFootprint(def).then((fp) => this.footprints.set(ac, fp));
    }
    return this.footprints.get(ac) ?? null;
  }

  /** Where a parked playne's door is, to walk up to (map coordinates). */
  private doorPoint(pk: ParkedPlayne, ac: string, guest = false): LatLon {
    const out = ((guest && RIGS[ac]?.guestDoor) || RIGS[ac]?.cabin?.door)?.outside;
    const x = out ? out[0] : pk.door.x, z = out ? out[1] : pk.door.z;
    const hr = pk.heading * DEG;
    const right = -x;
    return {
      lat: pk.lat + (z * Math.cos(hr) - right * Math.sin(hr)) / 111320,
      lon: pk.lon + (z * Math.sin(hr) + right * Math.cos(hr)) / (111320 * Math.cos(pk.lat * DEG)),
    };
  }

  /** A friend's playne, as your avatar sees it once at its door or inside. */
  private friendLink(id: string, ac: string): PlayneLink {
    const net = this.d.net!;
    const state = () => {
      const f = net.friends.get(id);
      return f ? net.stateOf(f) : null;
    };
    const cabin = RIGS[ac]?.cabin ?? null, own = RIGS[ac]?.guestDoor, view = () => this.friends?.viewOf(id);
    return {
      frame: () => this.friends?.frameOf(id) ?? null,
      cabin: cabin && own ? { ...cabin, door: own } : cabin,
      seat: RIGS[ac]?.seat ?? null,
      door: () => (own ? view()?.guestDoor : view()?.door) ?? 0,
      doorTarget: () => (own ? view()?.guestDoorTarget : view()?.doorTarget) ?? 0,
      flying: () => !state()?.og,
      parked: () => {
        const st = state();
        return !!st && st.og && st.spd < 1;
      },
      guest: true,
      taken: () => {
        const out: number[] = [];
        for (const f of net.friends.values()) {
          const st = net.stateOf(f);
          if (st?.rd && st.rd.id === id && st.rd.s >= 0) out.push(st.rd.s);
        }
        return out;
      },
    };
  }

  /**
   * Friends' playnes while you walk: they're solid, and walking up to one's door (a playne with a
   * cabin, stopped on the ground) lets you climb in as a passenger. Riding along: if their playne
   * goes (they leave, or change playne), you're back in your own.
   */
  private friendPlaynes(w: Walker): void {
    const net = this.d.net;
    if (!this.friends || !net?.inGroup) {
      if (this.guestOf && w.where === "ground") this.backToOwn(w);
      w.solids = [];
      return;
    }
    // Keep each friend's parked playne up to date (where it is, which playne).
    for (const id of [...this.friendPark.keys()]) if (!net.friends.has(id)) this.friendPark.delete(id);
    for (const f of net.friends.values()) {
      const st = net.stateOf(f);
      const fp = st ? this.footprintOf(st.ac) : null;
      if (!st || !fp || st.rd) {
        if (f.id !== this.guestOf) this.friendPark.delete(f.id);
        continue;
      }
      let e = this.friendPark.get(f.id);
      if (!e || e.ac !== st.ac) {
        e = { ac: st.ac, pk: { lat: st.lat, lon: st.lon, alt: st.alt, heading: st.hd, zMin: fp.zMin, zMax: fp.zMax, radius: fp.radius, door: fp.door, wing: fp.wing, low: fp.low } };
        this.friendPark.set(f.id, e);
      }
      Object.assign(e.pk, { lat: st.lat, lon: st.lon, alt: st.alt, heading: st.hd });
    }
    // Riding along.
    if (this.guestOf && w.inside) {
      const f = net.friends.get(this.guestOf);
      const st = f ? net.stateOf(f) : null;
      const e = this.friendPark.get(this.guestOf);
      if (!st || !e || st.ac !== e.ac || !this.friends.frameOf(this.guestOf)) {
        // (Real seconds, however slowly frames come.)
        const now = performance.now();
        if (!this.hostLost) this.hostLost = now;
        else if (now - this.hostLost > 2000) this.leaveHost();
      } else {
        this.hostLost = 0;
        this.lastHost = st;
      }
      return;
    }
    if (w.where !== "ground") return;
    // Which playne's door you're walking up to: your own, or a friend's (the nearest, close by).
    const me = { lat: w.lat, lon: w.lon };
    let best: string | null = null;
    let bestD = this.ownPark ? distance(me, this.doorPoint(this.ownPark, this.ac.id)) : Infinity;
    for (const [id, e] of this.friendPark) {
      const st = net.stateOf(net.friends.get(id)!);
      if (!st || !st.og || st.spd > 1 || !RIGS[e.ac]?.cabin || !this.friends.frameOf(id)) continue;
      const d = distance(me, this.doorPoint(e.pk, e.ac, true));
      if (d < 12 && d < bestD) {
        best = id;
        bestD = d;
      }
    }
    if (best !== this.guestOf) {
      if (best) {
        w.retarget(this.friendPark.get(best)!.pk, this.friendLink(best, this.friendPark.get(best)!.ac));
        this.guestOf = best;
      } else this.backToOwn(w);
    }
    // Everyone else's parked playnes are solid.
    const solids: ParkedPlayne[] = [];
    for (const [id, e] of this.friendPark) if (id !== this.guestOf) solids.push(e.pk);
    if (this.guestOf && this.ownPark) solids.push(this.ownPark);
    w.solids = solids;
    // Out of a friend's playne far from your own (you flew somewhere together): yours comes too,
    // parked just behind theirs.
    if (this.guestOf && this.ownPark && distance(me, this.ownPark) > 1500) this.bringOwnPlayne(this.guestOf);
  }

  /** Walking up to your own playne again (it's the one whose door counts). */
  private backToOwn(w: Walker): void {
    this.guestOf = null;
    w.retarget(this.ownPark, this.playneLink());
  }

  /** Your playne, parked just behind a friend's (after riding somewhere with them). */
  private bringOwnPlayne(id: string): void {
    const e = this.friendPark.get(id);
    const own = this.ownPark;
    if (!e || !own) return;
    const s = this.s;
    const back = -(e.pk.zMax - e.pk.zMin) / 2 - this.ac.shape.length / 2 - 14;
    const hr = e.pk.heading * DEG;
    s.lat = e.pk.lat + (back * Math.cos(hr)) / 111320;
    s.lon = e.pk.lon + (back * Math.sin(hr)) / (111320 * Math.cos(e.pk.lat * DEG));
    s.alt = e.pk.alt;
    s.heading = e.pk.heading;
    s.speed = 0;
    s.vs = 0;
    s.pitch = 0;
    s.bank = 0;
    s.onGround = true;
    s.gearDown = true;
    Object.assign(own, { lat: s.lat, lon: s.lon, alt: s.alt, heading: s.heading });
    this.groundCache.valid = false;
    this.view.setDoor(false);
    chat.show("", "Your playne is parked just behind 👍");
  }

  /**
   * The friend's playne you were riding in has gone: you're in your own instead, where theirs
   * was (flying, if it was in the air).
   */
  private leaveHost(): void {
    const st = this.lastHost;
    const s = this.s;
    this.hostLost = 0;
    this.lastHost = null;
    if (st) {
      s.lat = st.lat;
      s.lon = st.lon;
      s.heading = st.hd;
      s.pitch = 0;
      s.bank = 0;
      s.vs = 0;
      s.onGround = st.og;
      if (st.og) {
        // On the ground: just behind where theirs was.
        const back = this.ac.shape.length + 20, hr = st.hd * DEG;
        s.lat = st.lat - (back * Math.cos(hr)) / 111320;
        s.lon = st.lon - (back * Math.sin(hr)) / (111320 * Math.cos(st.lat * DEG));
        s.alt = st.alt;
        s.speed = 0;
        s.gearDown = true;
      } else {
        s.alt = st.alt + 30;
        s.speed = Math.max(st.spd, this.p.vapp * 1.2);
        s.gearDown = false;
      }
      this.d.controls.reset();
      this.d.world.afterTeleport?.();
      this.view.resetCameraHeading(st.hd);
      this.groundCache.valid = false;
    }
    this.climbIn();
    chat.show("", st && !st.og ? "Your friend's playne went away: you're flying yours now!" : "Back in your own playne");
  }

  /** Watch a friend: the camera behind their playne (while yours is stopped, or you're walking). */
  watchFriend(id: string): boolean {
    const net = this.d.net;
    const f = net?.friends.get(id);
    if (!this.friends || !f || this.phase !== "free" || this.mission.kind !== "sandbox") return false;
    const walking = !!this.walker && !this.walker.inside;
    const parked = !this.walker && this.s.onGround && this.s.speed < 0.5;
    if (!walking && !parked) return false;
    this.watching = id;
    if (!this.walker && this.watchPrevMode === null) {
      this.watchPrevMode = this.view.mode;
      this.view.mode = "chase";
    }
    chat.watching(f.name, () => this.stopWatching());
    return true;
  }

  stopWatching(): void {
    if (!this.watching) return;
    this.watching = null;
    chat.watching(null, () => {});
    if (this.watchPrevMode) this.view.mode = this.watchPrevMode;
    this.watchPrevMode = null;
  }

  /** The camera behind (and a little above) the friend you're watching. */
  private watchCamera(): void {
    const id = this.watching!;
    const net = this.d.net;
    const f = net?.friends.get(id);
    const st = f ? net!.stateOf(f) : null;
    const frame = this.friends?.frameOf(id);
    if (!st || !frame || (this.walker && this.walker.inside) || (!this.walker && this.s.speed > 1)) {
      this.stopWatching();
      return;
    }
    const L = AIRCRAFT.find((a) => a.id === st.ac)?.shape.length ?? 10;
    const at = Matrix4.getTranslation(frame, new Cartesian3());
    const enu = Transforms.eastNorthUpToFixedFrame(at);
    const hr = st.hd * DEG;
    const back = L * 1.6 + 12, up = L * 0.35 + 3;
    const eye = Matrix4.multiplyByPoint(enu, new Cartesian3(-Math.sin(hr) * back, -Math.cos(hr) * back, up), new Cartesian3());
    const target = Matrix4.multiplyByPoint(enu, new Cartesian3(0, 0, 1.5), new Cartesian3());
    const dir = Cartesian3.normalize(Cartesian3.subtract(target, eye, new Cartesian3()), new Cartesian3());
    const upGeo = Cartesian3.normalize(eye, new Cartesian3());
    const right = Cartesian3.normalize(Cartesian3.cross(dir, upGeo, new Cartesian3()), new Cartesian3());
    const camUp = Cartesian3.cross(right, dir, new Cartesian3());
    this.d.world.engine.camera.setView(eye, dir, camUp);
  }

  private nearestAirportTo(p: LatLon): Airport {
    let best = AIRPORTS[0], bd = Infinity;
    for (const a of AIRPORTS) {
      const d = distance(p, a);
      if (d < bd) {
        bd = d;
        best = a;
      }
    }
    return best;
  }

  /** The cards after a landing or a crash: the game waits and the engines fade out (owner, 24 Dec 2026: they
   *  went on behind the card); the co-pilot's words go on. */
  private stopFor(card: boolean): void {
    this.paused = card;
    this.d.audio.hushEngines(card);
  }

  setPaused(p: boolean): void {
    this.paused = p;
    this.d.audio.setGamePaused(p);
  }

  destroy(): void {
    this.destroyed = true;
    // Leaving while a start waited for the ground: take the white fade away.
    if (this.groundHold?.whiteout) void this.d.hud.whiteout(false, 300);
    this.groundHold = null;
    this.walker?.destroy();
    this.walker = null;
    this.walkPad?.destroy();
    this.walkPad = null;
    if (this.friends && this.d.net) this.dropFriends(this.d.net);
    chat.clear();
    this.cockpit.el.remove();
    this.hudGlass.el.remove();
    this.paxWindow.el.remove();
    this.unsub();
    this.d.audio.stopEngine();
    this.d.audio.stopVoice();
    this.clearHoops();
    this.view.destroy();
    this.stunt?.destroy();
    this.d.hud.setStunts(false);
    this.d.hud.setSandbox(false);
    this.d.hud.onOpenMap = () => {};
    this.d.hud.onLook = () => {};
    this.d.hud.onLookReset = () => {};
    this.papi?.destroy();
    for (const set of this.runwayLights.values()) set.destroy();
    this.runwayLights.clear();
    this.lightSpots.clear();
    for (const p of this.runwayPrims) p.destroy();
    for (const p of this.photoPaint.values()) p.destroy();
    this.d.world.exclude.length = 0;
    this.clouds.destroy();
    this.skyGuide?.destroy();
    this.d.world.setGroundVisible(true);
    this.d.hud.hide();
    void this.d.hud.whiteout(false, 10);
  }
}

// ------------------------------------------------------------------ math helpers

/** Signed distance of the aircraft past the plane of a hoop (positive = gone through). */
function alongTrackLocal(h: Hoop, s: LatLon): number {
  const b = bearing(h.pos, s);
  const d = distance(h.pos, s);
  return d * Math.cos(angleDiff(b, h.heading) * DEG);
}
