// Aircraft catalogue: real models with approximate public figures.
// Stats are used for the plane cards, range gating and the flight model.
// Shape values (meters) drive the procedural "toy-real" 3D models built by scripts/build-models.mjs.
// This file must stay free of DOM/browser imports: Node scripts import it too.

export type EngineLayout = "prop-nose" | "rear-twin" | "over-wing" | "rear-tri" | "fighter" | "tandem-rotor" | "tiltrotor" | "blackbird";
export type TailType = "conventional" | "t-tail" | "cruciform";

export interface AircraftShape {
  length: number;
  span: number;
  fuselageDiameter: number;
  wing: "high" | "low" | "mid";
  sweepDeg: number;
  tail: TailType;
  engines: EngineLayout;
  winglets: boolean;
  /** Fixed landing gear (cannot retract). */
  fixedGear: boolean;
}

export interface Livery {
  body: string;
  stripe: string;
  accent: string;
}

export interface AircraftDef {
  id: string;
  maker: string;
  model: string;
  /** How the co-pilot says it. */
  spoken: string;
  kind: "piston" | "turboprop" | "jet" | "fighter" | "helicopter";
  /** The stunt biplane: flies any way up (src/sim/biplane.ts), with smoke and stunts. Free Flight only. */
  biplane?: boolean;
  category: string;
  seats: number;
  rangeNm: number;
  cruiseKt: number;
  /** Wings needed, or how it is unlocked. */
  unlock: { type: "start" } | { type: "graduation" } | { type: "wings"; price: number; afterAllOthers?: boolean } | { type: "captain" };
  /** Kid "wow" fact, read aloud on the plane card. */
  wow: string;
  // Flight model (knots, feet per minute, degrees per second)
  vr: number;
  vapp: number;
  vclimb: number;
  vstall: number;
  /** Maximum operating speed, knots indicated (Vmo; Vne for the Cessna). */
  vmo: number;
  /** Maximum operating Mach number (jets); 1 = no Mach limit. */
  mmo: number;
  climbFpm: number;
  rollRate: number;
  cruiseAltFt: number;
  /**
   * Service ceiling (ft): the highest it climbs. The climb fades out over the last few thousand
   * feet (sim/physics.ts), as on the real type (owner, 20 Dec: the F-16 flew on up past
   * 70,000 ft). The Chinook's own flying uses CHINOOK_PERF.ceiling (the same 20,000 ft).
   */
  ceilingFt: number;
  /**
   * Thrust reversers, as a share of the full effect: 0 = none (the Phenoms, HondaJet and PC-24
   * stop on their brakes alone); the Falcon 8X has one, on its centre engine. Default: jets and
   * turboprops (reverse pitch) have them.
   */
  reverser?: number;
  /** Stall speed with the flaps up, and with takeoff flaps, where the maker gives them (`vstall` is then the one with full flaps). */
  vstallClean?: number;
  vstallTakeoff?: number;
  /** Best glide speed (knots), propeller stopped or idling. */
  vglide?: number;
  /** Published takeoff and landing distance over a 50 ft obstacle, heaviest, sea level (feet). */
  takeoffFt?: number;
  landingFt?: number;
  /**
   * Thrust on the takeoff roll as a share of the climb's, so that the takeoff takes as long as the real one
   * (found with tests/bookNumbers.test.ts, which prints what each needs).
   */
  takeoffPush?: number;
  /** Turns its rotors from straight up to straight ahead in flight. */
  tiltrotor?: boolean;
  /** The SR-71: Mach 3 at 80,000 feet (sim/blackbird.ts). */
  blackbird?: boolean;
  /** Fly-by-wire with envelope protection (it won't let the wing stall). */
  flyByWire?: boolean;
  shape: AircraftShape;
  livery: Livery;
}

const STANDARD: AircraftDef[] = [
  {
    id: "c172",
    maker: "Cessna",
    model: "172 Skyhawk",
    spoken: "Cessna Skyhawk",
    kind: "piston",
    category: "Trainer",
    seats: 4,
    rangeNm: 640,
    cruiseKt: 124,
    unlock: { type: "start" },
    wow: "Almost every pilot learns to fly in a Cessna Skyhawk!",
    vr: 55, vapp: 65, vclimb: 75, vstall: 48, vglide: 68, vmo: 163, mmo: 1, climbFpm: 730, rollRate: 35, cruiseAltFt: 7500, ceilingFt: 14000,
    takeoffFt: 1630, landingFt: 1335, takeoffPush: 0.92,
    shape: { length: 8.3, span: 11.0, fuselageDiameter: 1.25, wing: "high", sweepDeg: 0, tail: "conventional", engines: "prop-nose", winglets: false, fixedGear: true },
    livery: { body: "#f7f7f2", stripe: "#c8262e", accent: "#1d3f8f" },
  },
  {
    id: "phenom100",
    maker: "Embraer",
    model: "Phenom 100EX",
    spoken: "Embraer Phenom one hundred",
    kind: "jet",
    category: "Light jet",
    seats: 6,
    rangeNm: 1180,
    cruiseKt: 406,
    unlock: { type: "graduation" },
    wow: "This is your very first jet! It flies more than three times as fast as the Skyhawk.",
    vr: 100, vapp: 105, vclimb: 160, vstall: 82, vmo: 275, mmo: 0.7, climbFpm: 3000, rollRate: 30, cruiseAltFt: 30000, ceilingFt: 41000,
    takeoffFt: 3190, landingFt: 2430, takeoffPush: 0.95,
    reverser: 0,
    shape: { length: 12.8, span: 12.3, fuselageDiameter: 1.7, wing: "low", sweepDeg: 10, tail: "t-tail", engines: "rear-twin", winglets: false, fixedGear: false },
    livery: { body: "#fbfbfb", stripe: "#1c2f5e", accent: "#8aa6c8" },
  },
  {
    id: "pc12",
    maker: "Pilatus",
    model: "PC-12 NGX",
    spoken: "Pilatus P C twelve",
    kind: "turboprop",
    category: "Turboprop",
    seats: 10,
    rangeNm: 1800,
    cruiseKt: 290,
    unlock: { type: "wings", price: 75 },
    wow: "The P C twelve has one big propeller and can land on short runways.",
    vr: 85, vapp: 95, vclimb: 120, vstall: 67, vstallClean: 92, vstallTakeoff: 78, vmo: 240, mmo: 1, climbFpm: 1900, rollRate: 32, cruiseAltFt: 25000, ceilingFt: 30000,
    takeoffFt: 2485, landingFt: 2170, takeoffPush: 0.90,
    shape: { length: 14.4, span: 16.3, fuselageDiameter: 1.7, wing: "low", sweepDeg: 0, tail: "t-tail", engines: "prop-nose", winglets: true, fixedGear: false },
    livery: { body: "#f9f9f6", stripe: "#0d7c7c", accent: "#c7a43a" },
  },
  {
    id: "hondajet",
    maker: "Honda",
    model: "HondaJet Elite II",
    spoken: "Honda Jet",
    kind: "jet",
    category: "Very light jet",
    seats: 6,
    rangeNm: 1550,
    cruiseKt: 422,
    unlock: { type: "wings", price: 125 },
    wow: "The Honda Jet's engines sit on top of the wings!",
    vr: 105, vapp: 110, vclimb: 170, vstall: 85, vmo: 270, mmo: 0.72, climbFpm: 3900, rollRate: 32, cruiseAltFt: 30000, ceilingFt: 43000,
    takeoffFt: 3699, landingFt: 2717, takeoffPush: 0.73,
    reverser: 0,
    shape: { length: 13.0, span: 12.1, fuselageDiameter: 1.6, wing: "low", sweepDeg: 6, tail: "t-tail", engines: "over-wing", winglets: true, fixedGear: false },
    livery: { body: "#f4f6fa", stripe: "#2b6cb0", accent: "#9fb4cc" },
  },
  {
    id: "phenom300",
    maker: "Embraer",
    model: "Phenom 300E",
    spoken: "Embraer Phenom three hundred",
    kind: "jet",
    category: "Light jet",
    seats: 10,
    rangeNm: 2000,
    cruiseKt: 464,
    unlock: { type: "wings", price: 175 },
    wow: "The Phenom three hundred is the best-selling light jet in the whole world.",
    vr: 105, vapp: 110, vclimb: 180, vstall: 88, vmo: 320, mmo: 0.8, climbFpm: 3900, rollRate: 30, cruiseAltFt: 33000, ceilingFt: 45000,
    takeoffFt: 3209, landingFt: 2212, takeoffPush: 0.93,
    reverser: 0,
    shape: { length: 15.6, span: 15.9, fuselageDiameter: 1.8, wing: "low", sweepDeg: 27, tail: "t-tail", engines: "rear-twin", winglets: true, fixedGear: false },
    livery: { body: "#fcfcfa", stripe: "#a9822e", accent: "#3a3a3a" },
  },
  {
    id: "pc24",
    maker: "Pilatus",
    model: "PC-24",
    spoken: "Pilatus P C twenty-four",
    kind: "jet",
    category: "Light jet",
    seats: 10,
    rangeNm: 2000,
    cruiseKt: 440,
    unlock: { type: "wings", price: 225 },
    wow: "The P C twenty-four is a jet that can land on grass and dirt runways!",
    vr: 100, vapp: 105, vclimb: 175, vstall: 83, vstallClean: 104, vstallTakeoff: 91, vmo: 290, mmo: 0.74, climbFpm: 3700, rollRate: 30, cruiseAltFt: 30000, ceilingFt: 45000,
    takeoffFt: 3090, landingFt: 2410, takeoffPush: 1.02,
    reverser: 0,
    shape: { length: 16.9, span: 17.0, fuselageDiameter: 1.9, wing: "low", sweepDeg: 12, tail: "t-tail", engines: "rear-twin", winglets: false, fixedGear: false },
    livery: { body: "#fafafa", stripe: "#c41e3a", accent: "#2d2d2d" },
  },
  {
    id: "latitude",
    maker: "Cessna",
    model: "Citation Latitude",
    spoken: "Cessna Citation Latitude",
    kind: "jet",
    category: "Midsize jet",
    seats: 9,
    rangeNm: 2700,
    cruiseKt: 446,
    unlock: { type: "wings", price: 275 },
    wow: "The Citation Latitude is so tall inside that grown-ups can stand up!",
    vr: 110, vapp: 115, vclimb: 180, vstall: 90, vmo: 305, mmo: 0.8, climbFpm: 3900, rollRate: 28, cruiseAltFt: 43000, ceilingFt: 45000,
    takeoffFt: 3580, landingFt: 2480, takeoffPush: 0.88,
    shape: { length: 19.0, span: 22.0, fuselageDiameter: 2.2, wing: "low", sweepDeg: 16, tail: "cruciform", engines: "rear-twin", winglets: true, fixedGear: false },
    livery: { body: "#fbfbfb", stripe: "#22426b", accent: "#b9c3cf" },
  },
  {
    id: "praetor600",
    maker: "Embraer",
    model: "Praetor 600",
    spoken: "Embraer Praetor six hundred",
    kind: "jet",
    category: "Super-midsize jet",
    seats: 12,
    rangeNm: 4000,
    cruiseKt: 466,
    unlock: { type: "wings", price: 325 },
    wow: "The Praetor six hundred has smart computer controls that smooth out bumpy air.",
    vr: 115, vapp: 120, vclimb: 190, vstall: 92, vmo: 320, mmo: 0.83, climbFpm: 3900, rollRate: 28, cruiseAltFt: 43000, ceilingFt: 45000,
    takeoffFt: 4717, landingFt: 2165, takeoffPush: 0.73,
    flyByWire: true,
    shape: { length: 20.7, span: 21.5, fuselageDiameter: 2.2, wing: "low", sweepDeg: 22, tail: "t-tail", engines: "rear-twin", winglets: true, fixedGear: false },
    livery: { body: "#fdfdfd", stripe: "#13294b", accent: "#d0d6de" },
  },
  {
    id: "challenger3500",
    maker: "Bombardier",
    model: "Challenger 3500",
    spoken: "Bombardier Challenger thirty-five hundred",
    kind: "jet",
    category: "Super-midsize jet",
    seats: 10,
    rangeNm: 3400,
    cruiseKt: 470,
    unlock: { type: "wings", price: 375 },
    wow: "The Challenger has a super wide cabin, like a flying living room.",
    vr: 120, vapp: 125, vclimb: 190, vstall: 95, vmo: 320, mmo: 0.83, climbFpm: 3900, rollRate: 27, cruiseAltFt: 43000, ceilingFt: 45000,
    takeoffFt: 4835, landingFt: 2308, takeoffPush: 0.77,
    shape: { length: 20.9, span: 21.0, fuselageDiameter: 2.4, wing: "low", sweepDeg: 26, tail: "t-tail", engines: "rear-twin", winglets: true, fixedGear: false },
    livery: { body: "#fafafa", stripe: "#5b6470", accent: "#9b1c24" },
  },
  {
    id: "falcon8x",
    maker: "Dassault",
    model: "Falcon 8X",
    spoken: "Dassault Falcon eight X",
    kind: "jet",
    category: "Large-cabin jet",
    seats: 16,
    rangeNm: 6450,
    cruiseKt: 460,
    unlock: { type: "wings", price: 450 },
    wow: "The Falcon eight X has three engines! Can you count them?",
    vr: 120, vapp: 110, vclimb: 190, vstall: 90, vmo: 370, mmo: 0.9, climbFpm: 3800, rollRate: 26, cruiseAltFt: 43000, ceilingFt: 51000,
    takeoffFt: 5880, landingFt: 2220, takeoffPush: 0.65,
    reverser: 1 / 3,
    flyByWire: true,
    shape: { length: 24.5, span: 26.3, fuselageDiameter: 2.5, wing: "low", sweepDeg: 30, tail: "cruciform", engines: "rear-tri", winglets: true, fixedGear: false },
    livery: { body: "#fbfbfb", stripe: "#111111", accent: "#b8963e" },
  },
  {
    id: "g650er",
    maker: "Gulfstream",
    model: "G650ER",
    spoken: "Gulfstream G six fifty",
    kind: "jet",
    category: "Ultra-long-range jet",
    seats: 19,
    rangeNm: 7500,
    cruiseKt: 488,
    unlock: { type: "wings", price: 550 },
    wow: "Gulfstream jets have giant oval windows, so everyone gets a great view.",
    vr: 130, vapp: 125, vclimb: 200, vstall: 100, vmo: 340, mmo: 0.925, climbFpm: 4000, rollRate: 25, cruiseAltFt: 45000, ceilingFt: 51000,
    takeoffFt: 6299, landingFt: 3000, takeoffPush: 0.71,
    flyByWire: true,
    shape: { length: 30.4, span: 30.4, fuselageDiameter: 2.9, wing: "low", sweepDeg: 33, tail: "t-tail", engines: "rear-twin", winglets: true, fixedGear: false },
    livery: { body: "#fbfbfb", stripe: "#6b1f2a", accent: "#c9b27c" },
  },
  {
    id: "g700",
    maker: "Gulfstream",
    model: "G700",
    spoken: "Gulfstream G seven hundred",
    kind: "jet",
    category: "Ultra-long-range jet",
    seats: 19,
    rangeNm: 7750,
    cruiseKt: 488,
    unlock: { type: "wings", price: 650 },
    wow: "The G seven hundred can fly from here all the way to Japan without stopping!",
    vr: 135, vapp: 130, vclimb: 200, vstall: 102, vmo: 340, mmo: 0.935, climbFpm: 4000, rollRate: 25, cruiseAltFt: 45000, ceilingFt: 51000,
    takeoffFt: 6250, landingFt: 2500, takeoffPush: 0.77,
    flyByWire: true,
    shape: { length: 33.5, span: 31.4, fuselageDiameter: 3.0, wing: "low", sweepDeg: 34, tail: "t-tail", engines: "rear-twin", winglets: true, fixedGear: false },
    livery: { body: "#fcfcfc", stripe: "#0f2a4a", accent: "#7d8ea3" },
  },
  {
    id: "global8000",
    maker: "Bombardier",
    model: "Global 8000",
    spoken: "Bombardier Global eight thousand",
    kind: "jet",
    category: "Ultra-long-range jet",
    seats: 19,
    rangeNm: 8000,
    cruiseKt: 490,
    unlock: { type: "wings", price: 750 },
    wow: "The Global eight thousand is the fastest business jet in the world!",
    vr: 135, vapp: 128, vclimb: 200, vstall: 102, vmo: 340, mmo: 0.94, climbFpm: 4000, rollRate: 25, cruiseAltFt: 45000, ceilingFt: 51000,
    takeoffFt: 5760, landingFt: 2236, takeoffPush: 0.83,
    flyByWire: true,
    shape: { length: 33.8, span: 31.7, fuselageDiameter: 3.0, wing: "low", sweepDeg: 35, tail: "t-tail", engines: "rear-twin", winglets: true, fixedGear: false },
    livery: { body: "#fafafa", stripe: "#a8102a", accent: "#2f2f2f" },
  },
  {
    id: "f16",
    maker: "Lockheed Martin",
    model: "F-16 Fighting Falcon",
    spoken: "F sixteen Fighting Falcon",
    kind: "fighter",
    category: "Fighter jet",
    seats: 1,
    rangeNm: 2000,
    // Supersonic dash high up (about Mach 1.7); a fighter has no passengers, so Free Flight only.
    cruiseKt: 1000,
    unlock: { type: "wings", price: 900 },
    wow: "The F sixteen can fly faster than sound and climb straight up like a rocket!",
    vr: 150, vapp: 150, vclimb: 350, vstall: 115, vmo: 800, mmo: 2.0, climbFpm: 40000, rollRate: 180, cruiseAltFt: 40000, ceilingFt: 50000,
    flyByWire: true,
    shape: { length: 15.0, span: 9.96, fuselageDiameter: 1.35, wing: "mid", sweepDeg: 40, tail: "conventional", engines: "fighter", winglets: false, fixedGear: false },
    livery: { body: "#9aa4ae", stripe: "#5c6772", accent: "#1f6fd1" },
  },
  {
    // The super-special one: buyable only once every other playne is in the hangar.
    id: "ch47",
    maker: "Boeing",
    model: "CH-47 Chinook",
    spoken: "Chinook",
    kind: "helicopter",
    category: "Heavy-lift helicopter",
    seats: 33,
    rangeNm: 400,
    cruiseKt: 160,
    unlock: { type: "wings", price: 1500, afterAllOthers: true },
    wow: "The Chinook has two giant rotors that spin opposite ways, so it can lift a truck, fly straight up or sideways, and even stay still in the air!",
    // Helicopter: these fixed-wing numbers only feed the hangar cards; it flies with src/sim/heli.ts.
    vr: 0, vapp: 60, vclimb: 100, vstall: 0, vmo: 170, mmo: 1, climbFpm: 1500, rollRate: 60, cruiseAltFt: 3000, ceilingFt: 20000,
    shape: { length: 15.9, span: 18.3, fuselageDiameter: 3.8, wing: "high", sweepDeg: 0, tail: "conventional", engines: "tandem-rotor", winglets: false, fixedGear: true },
    livery: { body: "#4e5a31", stripe: "#f2c230", accent: "#262d1f" },
  },
];

/** Test3's own playnes: only that copy of the game has them (their models are in public-next/models). */
export const NEW_AIRCRAFT: AircraftDef[] = [
  {
    id: "v22",
    maker: "Bell Boeing",
    model: "V-22 Osprey",
    spoken: "Osprey",
    // (Flies with src/sim/tiltrotor.ts: a helicopter with its rotors up, an airplane with them forward.)
    kind: "helicopter",
    tiltrotor: true,
    category: "Tiltrotor",
    seats: 26,
    rangeNm: 860,
    cruiseKt: 266,
    unlock: { type: "wings", price: 2000 },
    wow: "The Osprey lifts off like a helicopter, then tilts its two giant rotors forward and flies on as an airplane, twice as fast as most helicopters.",
    vr: 0, vapp: 60, vclimb: 160, vstall: 105, vmo: 280, mmo: 1, climbFpm: 3200, rollRate: 45, cruiseAltFt: 15000, ceilingFt: 25000,
    shape: { length: 17.48, span: 25.8, fuselageDiameter: 2.4, wing: "high", sweepDeg: -6, tail: "conventional", engines: "tiltrotor", winglets: false, fixedGear: false },
    livery: { body: "#8d9397", stripe: "#6d7478", accent: "#3b4045" },
  },
  {
    id: "sr71",
    maker: "Lockheed",
    model: "SR-71 Blackbird",
    spoken: "Blackbird",
    // (Its own thrust, drag, heat and heights: src/sim/blackbird.ts.)
    kind: "fighter",
    blackbird: true,
    category: "Mach 3 jet",
    seats: 2,
    rangeNm: 2900,
    cruiseKt: 1835,
    unlock: { type: "wings", price: 2500 },
    wow: "The Blackbird is the fastest jet ever flown: more than three times the speed of sound, so high up that the sky turns black.",
    vr: 180, vapp: 175, vclimb: 400, vstall: 145, vmo: 500, mmo: 3.3, climbFpm: 12000, rollRate: 60, cruiseAltFt: 80000, ceilingFt: 85000,
    flyByWire: true,
    shape: { length: 32.73, span: 16.94, fuselageDiameter: 1.6, wing: "mid", sweepDeg: 60, tail: "conventional", engines: "blackbird", winglets: false, fixedGear: false },
    livery: { body: "#24272c", stripe: "#8e2b2b", accent: "#8e2b2b" },
  },
  {
    id: "s2b",
    maker: "Pitts",
    model: "S-2B",
    spoken: "stunt biplane",
    // (Flies any way up: src/sim/biplane.ts.)
    kind: "piston",
    biplane: true,
    category: "Stunt biplane",
    seats: 2,
    rangeNm: 270,
    cruiseKt: 140,
    unlock: { type: "wings", price: 1500 },
    wow: "The stunt biplane can loop, roll, spin and even fly upside down. Airshow pilots draw in the sky with its smoke.",
    vr: 61, vapp: 80, vclimb: 90, vstall: 53, vmo: 184, mmo: 1, climbFpm: 2700, rollRate: 240, cruiseAltFt: 3000, ceilingFt: 20000,
    shape: { length: 5.71, span: 6.1, fuselageDiameter: 0.95, wing: "low", sweepDeg: 0, tail: "conventional", engines: "prop-nose", winglets: false, fixedGear: true },
    livery: { body: "#17305e", stripe: "#f0861a", accent: "#f6f0e0" },
  },
];

/** (In a page: Vite fills __TEST3__ in. In Node there is no such name: the standard list, and scripts/build-models.mjs adds the others.) */
export const AIRCRAFT: AircraftDef[] = typeof __TEST3__ !== "undefined" && __TEST3__ ? [...STANDARD, ...NEW_AIRCRAFT] : STANDARD;

/** The Chinook's flight numbers (metres, seconds). */
export const CHINOOK_PERF = { maxSpeed: 160 * 0.514444, climb: 7.6, accel: 2.6, brake: 4, hoverYawRate: 32, maxBank: 30, ceiling: 6100, backSpeed: 35 * 0.514444, sideSpeed: 35 * 0.514444 };

/** Fighters have one seat, and the Chinook flies from anywhere (no runway routines): Free Flight only. */
export function carriesPassengers(ac: AircraftDef): boolean {
  return ac.kind !== "fighter" && ac.kind !== "helicopter" && !ac.biplane;
}

export function isHelicopter(ac: AircraftDef): boolean {
  return ac.kind === "helicopter";
}

export function aircraftById(id: string): AircraftDef {
  const a = AIRCRAFT.find((x) => x.id === id);
  if (!a) throw new Error(`Unknown aircraft ${id}`);
  return a;
}
