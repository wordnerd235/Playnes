// Types for the avatar-related parts of the generated rigs (src/data/rigs.ts, written by
// scripts/build-models.mjs). Playne frame: x to the left, y up, z toward the nose, metres,
// origin on the ground between the main wheels.

/** The pilot's seat: where your avatar sits to fly. */
export interface SeatRig {
  /** The hip joint, sitting. */
  hip: number[];
  /** How far the seat back leans back, radians. */
  rec: number;
  /** The highest the top of a seated head can be (a low cabin roof); a tall avatar sits smaller. */
  headroom?: number;
  /** How high the hip joint is above the floor (half a metre unless given). */
  floor?: number;
  /** Where the hands go (left, right): the control wheel or stick and throttle. */
  hands: number[][];
  /** Where the feet go (left, right): the rudder pedals. */
  feet: number[][];
}

/**
 * A part of the door that moves: a node turned about one of its own axes, by deg when fully
 * open; or (grow) one that appears, growing from nothing at its origin (the F-16's ladder).
 */
export interface DoorPart {
  node: string;
  axis: "x" | "y" | "z";
  deg: number;
  grow?: boolean;
  /** Which part of the door's travel it turns in, 0 to 1 (all of it unless given). */
  when?: number[];
  /** Metres it slides along its own x axis as it turns. */
  slide?: number;
  /** Folded away on the inside of the shut door: not drawn then, unless the camera is close. */
  stow?: boolean;
}

export interface CabinSeat {
  kind: "pilot" | "copilot" | "pax";
  hip: number[];
  /** Which way it faces, degrees right of the nose: 0 forward, 180 toward the tail, 90 / -90 across. */
  facing: number;
  rec: number;
  headroom?: number;
  /** How high the hip joint is above the floor (half a metre unless given). */
  floor?: number;
  /** Where the feet go (left, right), if not simply on the floor ahead. */
  feet?: number[][];
  /** Where to stand beside it (x, z), in a cabin you can walk in. */
  stand?: number[];
}

export interface CabinRig {
  door: {
    /**
     * "car": open it, step up (or climb the ladder) and slide into the seat. "airstair": it lowers
     * into steps you walk up. "ramp": the Chinook's loading ramp lowers and you walk up it.
     */
    kind: "car" | "airstair" | "ramp";
    parts: DoorPart[];
    /** Where to stand on the ground to open it (x, z). */
    outside: number[];
    /** Inside, by the door (x, z): where you open it from (walk-in cabins). */
    inside?: number[];
    /** Folding stairs (Test3's jets): how far in they reach (x) while the door is shut. */
    stowed?: number;
    /** "car": feet positions from outside to just before the seat: [x, y, z, how far sat down]. */
    path?: number[][];
    /** A ladder: its rungs from the bottom up [x, y], where it is along the playne, and the rail it hooks over.  `bar`: a handrail either side of its top treads, from rung `bend` on. */
    ladder?: { rungs: number[][]; z: number; rail: number[]; bar?: { bend: number; from: number[]; to: number[]; dz: number } };
    /** "car" without one: where the near foot stands, the sill, the cabin floor, a step on the way up, and what the hands hold. */
    entry?: { foot: number[]; sill: number; floor: number; step: number[]; post: number[]; rear: number[]; behind: number[] };
    /** No door: up on the lower wing from behind, and over the edge of the open cockpit (the stunt biplane). Where the
     *  feet stand on the wing, its back edge, the cockpit's edge, the handle on the top wing, and the top of the seat. */
    wing?: { pad: number[]; edge: number[]; sill: number[]; hold: number[]; seat: number[] };
    /** On the playne's right side (the numbers above are then for the right side too). */
    right?: boolean;
  };
  seats: CabinSeat[];
  /** Areas you can walk in: [x0, x1, z0, z1, floor y, ceiling y, and where it is tight: 1 you go
   *  through it along the playne, 2 across it]. */
  floors?: number[][];
  /** Where the aisle is lower than the floor under the seats: how far from the middle that starts. */
  ledge?: number;
  /** The door's steps when open: each with its x range and height; z range across them. */
  stairs?: { z: number[]; steps: { x: number[]; y: number }[]; sill: number[]; rail?: { /** Only the rear one is there. */ one?: boolean; z: number[]; from: number[]; to: number[] } };
  /** A ramp at the back, when open: across x[0]..x[1], from its top [z, y] down to its foot [z, y]. */
  ramp?: { x: number[]; top: number[]; foot: number[] };
  /** Test3: the free space inside (src/next/room.ts). */
  room?: { x: number; z: number; nx: number; nz: number; y: number; hi: string; lo: string; foot: string };
}
