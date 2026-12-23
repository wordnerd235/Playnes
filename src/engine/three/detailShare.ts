// Where Google's map detail goes. Google's pieces come in steps, and which step is drawn follows
// from how big a piece's errors would look on screen. Treated the same everywhere, as much detail
// goes to the corners of the view and to the haze near the horizon as to the city you're flying
// at. Here a piece's error counts for more in the middle of the view and close by, and for less at
// the edges and far away, at about the same number of pieces and triangles (the owner's iPad,
// 23 Dec 2026: 60 fps with nothing left out, 56 with the whole map a third finer).
// And how much detail the map's memory has room for (RoomFit).

import { Vector3 } from "three";

export interface DetailShare {
  /** What a piece in the middle and close by counts for (1: as before). */
  boost: number;
  /** Share of that left at the edge of the view, and far away. */
  edge: number;
  far: number;
}

export const SHARE_EVEN: Readonly<DetailShare> = { boost: 1, edge: 1, far: 1 };
export const SHARE_FOCUS: Readonly<DetailShare> = { boost: 1.5, edge: 0.6, far: 0.8 };

/** Degrees from the middle of the view between which the detail falls off (an iPad's edge is ~35). */
const EDGE0 = 10, EDGE1 = 38;
/**
 * At jet speed (between these, m/s: 120 to 350 kt) the sides rush past, so their detail goes to the ground
 * ahead instead. Owner, 23 Dec, F-16 at 460 kt: "annoying to have the tiles loading so close to the
 * jet and being blurry until then". The same flight with an iPad's number of pieces: the pieces
 * 1,000 and 1,500 m ahead twice as fine as before (4 and 8-10 m steps instead of 8 and 16).
 */
const JET0 = 60, JET1 = 180;
const JET_EDGE = 0.2, JET_EDGE0 = 8, JET_EDGE1 = 30;
/** The same for the distance, metres. */
const FAR0 = 1500, FAR1 = 8000;
/** Past these, haze and a sliver of the screen: 25-60 pieces went there, more than to the kilometre you fly at next. */
const HAZE0 = 8000, HAZE1 = 20000, HAZE = 0.4;
/**
 * In a fast jet, ground nearer than this gets no more detail than ground this far away. Owner, 23 Dec: "at about
 * 1800 ft above ground, the game looks generally ok. Any lower than that, and you only see good detail
 * pretty close to the jet". Low down, half of an iPad's pieces went to the ground less than four seconds
 * ahead; the lower, the more, and at 400 ft the ground 1.5-3 km ahead was left 2-3 times as blurry as
 * from 1,800 ft. (Not when slow: taking off, landing and taxiing keep every detail around them.)
 */
const NEAR_JET = 400;
/** How much nearer than it is the look-ahead can make a piece count (it loads early, but doesn't eat the rest). */
const AHEAD_MIN = 0.7;
/** Ground this close always counts in full: the wheels, the pilot's feet and the shadow stand on it. */
const CLOSE_M = 250;

const smooth = (a: number, b: number, x: number): number => {
  const k = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return k * k * (3 - 2 * k);
};

/**
 * What a map piece's error counts for. `offDeg`: how far the piece's nearest part is from the middle of
 * the view (0 when the middle is inside it). A bigger piece is never further off than the ones inside
 * it, so detail grows step by step and never skips back. `speed` in m/s.
 */
export function detailWeight(s: DetailShare, offDeg: number, distance: number, speed = 0): number {
  if (s.boost === 1 && s.edge === 1 && s.far === 1) return 1;
  const jet = Math.min(1, Math.max(0, (speed - JET0) / (JET1 - JET0)));
  const edge = s.edge + (Math.min(s.edge, JET_EDGE) - s.edge) * jet;
  const w = s.boost * (1 - (1 - edge) * smooth(EDGE0 + (JET_EDGE0 - EDGE0) * jet, EDGE1 + (JET_EDGE1 - EDGE1) * jet, offDeg)) * (1 - (1 - s.far) * smooth(FAR0, FAR1, distance)) * (1 - (1 - HAZE) * smooth(HAZE0, HAZE1, distance));
  return distance < CLOSE_M ? Math.max(1, w) : w;
}

/**
 * The distance a piece's detail is worked out for: its own (`d`), or from the spot a few seconds ahead
 * (`ahead`), but never nearer than makes sense at this speed (m/s).
 */
export function detailDistance(d: number, ahead: number, speed: number): number {
  const jet = Math.min(1, Math.max(0, (speed - JET0) / (JET1 - JET0)));
  return Math.max(Math.min(d, Math.max(d * AHEAD_MIN, ahead)), NEAR_JET * jet);
}

/** Degrees between the view's middle and the nearest part of a ball `r` wide, `along` metres along the view and `L` away. */
export function offMiddle(along: number, L: number, r: number): number {
  if (L <= r) return 0;
  return (Math.max(0, Math.acos(Math.min(1, Math.max(-1, along / L))) - Math.asin(r / L)) * 180) / Math.PI;
}

/**
 * Load ahead: how far ahead (metres) the map is already loaded as if you were there. Three seconds, up to
 * 750 m (it was 300 m: a second and a bit in a fast jet; 1 km left too little for the distance).
 */
export function lookAheadM(speed: number): number {
  return Math.min(750, Math.max(0, speed) * 3);
}

/**
 * How fast the view moves over the map, from where it is at each frame. Measured over a tenth of a second at a
 * time: from one frame to the next, the game's step and the clock's differ (a frame that took 4 ms can hold a
 * step of 17), which read as four times the speed, was taken for a jump to another place, and set
 * the speed to 0: the look-ahead came and went many times a minute, swapping pieces each time.
 */
export class ViewSpeed {
  readonly velocity = new Vector3();
  private from = new Vector3();
  private last = new Vector3();
  private at = -Infinity;
  private lastAt = -Infinity;

  /** `now` in seconds. */
  update(p: Vector3, now: number): Vector3 {
    // (After a pause, or a jump to another place: not a speed.)
    if (now - this.lastAt > 1 || p.distanceTo(this.last) > 700) {
      this.velocity.set(0, 0, 0);
      this.from.copy(p);
      this.at = now;
    }
    this.last.copy(p);
    this.lastAt = now;
    const dt = now - this.at;
    if (dt >= 0.1) {
      _v.copy(p).sub(this.from).divideScalar(dt);
      this.velocity.lerp(_v, 1 - Math.exp(-dt / 1.5));
      this.from.copy(p);
      this.at = now;
    }
    return this.velocity;
  }
}
const _v = new Vector3();

/**
 * Between these two the detail stays as it is. Wide apart: at 1,500 ft over New York the number of
 * pieces sits right at the limit, and with 0.8 and 1 the detail went coarser, finer and coarser again
 * every 2-3 s (11 times in 35 s, up to 20 pieces swapped in one frame): the owner's "very slight
 * stutters when flying about 1500 feet above ground", 23 Dec 2026.
 */
const ROOM = 0.62, OVER = 1.12;
/** After a step one way, this long before a step the other way (ms). */
const TURN_BACK = 8000;

/**
 * Asks for no more map than there is room for, in memory and in pieces on screen. Asked for more than the
 * memory holds, the map library loads groups of pieces of which one or two are then refused; it
 * doesn't show such a group, but the coarse piece under it. Measured low over Manhattan with an iPad's
 * 294 MB of unpacked pictures: more than 1,000 pieces refused, and only 81-91 MB of what was loaded
 * on screen, whatever the detail setting. Packed pictures (packPictures.ts) need an eighth, so now
 * the pieces on screen are what counts: each is work for the processor in every frame.
 * The detail eases while there is too much, and comes back in small steps once there is clearly
 * room (each step swaps pieces).
 * (Tried, 23 Dec: not keeping the coarse pieces underneath, `loadAncestors = false`. Twice as much on
 * screen for the same memory, but holes down to the sea while loading and after a quick turn.)
 */
export class RoomFit {
  /** Allowed blur against the setting's own (1: what the setting asks for). */
  k = 1;
  private since = 0;
  private last = 0;
  /** Even out how full it is: the count jumps by a tenth from one half second to the next. */
  private pieces = 0;
  private stepped = 0;
  private steppedAt = -Infinity;
  constructor(private max = 8) {}

  /**
   * Every half second or so. `memory` and `pieces`: how full each is (1: full; pieces asked
   * for, so nothing is loaded only to be left out again); `refused`: pieces turned
   * away; `lists`: lists of pieces on their way. True: k changed.
   */
  update(now: number, refused: number, memory: number, pieces: number, lists: number): boolean {
    this.pieces += (pieces - this.pieces) * (pieces > 1.5 || !this.pieces ? 1 : 0.4);
    const full = Math.max(memory, this.pieces);
    // (Refused with much of the memory not needed: old pieces are still on their way out. And room to
    // spare only counts once the lists have arrived that say which pieces there are. It used to wait
    // for the pieces too, but in a fast jet some are always on their way: the detail only ever
    // went down, to 3.6 times as coarse with a third of the pieces in use, 23 Dec.)
    const want = (refused > 0 && memory > 0.85) || memory > 1 || full > (this.last > 0 ? 1 : OVER) ? 1 : this.k > 1 && full < ROOM && lists < 6 ? -1 : 0;
    if (want !== this.last) {
      this.last = want;
      this.since = now;
      return false;
    }
    if (!want || now - this.since < (want > 0 ? 900 : full < 0.4 ? 1500 : 3000)) return false;
    if (want === -this.stepped && now - this.steppedAt < TURN_BACK && refused < 30 && full < 1.5 && full > 0.4) return false;
    this.since = now;
    const was = this.k;
    const up = Math.max(refused > 150 ? 1.25 : refused > 30 ? 1.12 : 1.05, Math.min(1.8, Math.sqrt(full / 0.9)));
    this.k = want > 0 ? Math.min(this.max, was * up) : Math.max(1, was * Math.min(0.95, Math.max(0.8, Math.sqrt(full / 0.9))));
    if (this.k === was) return false;
    this.stepped = want;
    this.steppedAt = now;
    return true;
  }

  /** Another setting: start from what it asks for. */
  reset(): void {
    this.k = 1;
    this.last = this.stepped = this.pieces = 0;
  }
}

/** Finer or coarser at most by this factor a second (about 8 s for twice as fine). */
const GLIDE_PER_S = 1.09;

/**
 * The map's detail on its way to a new value: a little every frame, so pieces swap a few at a
 * time as their turn comes, not all in the one frame the value jumps.
 */
export function glide(now: number, goal: number, dt: number): number {
  const most = GLIDE_PER_S ** Math.min(0.25, Math.max(0, dt));
  return goal > now ? Math.min(goal, now * most) : Math.max(goal, now / most);
}
