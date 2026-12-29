// The Blackbird (SR-71): what makes it fly unlike any other jet. physics.ts does the flying and asks here for the
// thrust, the drag and the limits.
//
// The real numbers (NASA's fact sheets and flight research papers, and the crews' own handbook):
//   - two engines of 32,500 to 34,000 lb with the afterburners lit; about 110,000 lb with half its fuel
//   - best glide ratio about 10 slow and about 7 at Mach 3
//   - its engines get stronger the faster it goes: at Mach 3 the inlets, with their sliding spikes, do most of the work
//   - no flaps, no speed brakes; 2.5 g at most, and turns of 45 degrees of bank at the most when cruising
//   - the spikes start sliding back at Mach 1.6 and are 26 inches back at Mach 3.2
//   - off the ground at 210 knots, over the fence at 175, and a big parachute to stop

/** With the lever above this, the afterburners are lit (dry, the engines give about seven tenths). */
export const BLACKBIRD_BURNER = 0.7;
/** Off the ground at this indicated speed (knots); the nose comes up from 180. */
export const BLACKBIRD_LIFTOFF_KT = 210;

const table = (rows: readonly (readonly [number, number])[], x: number): number => {
  if (x <= rows[0][0]) return rows[0][1];
  for (let i = 1; i < rows.length; i++) {
    const [x1, y1] = rows[i], [x0, y0] = rows[i - 1];
    if (x <= x1) return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
  }
  return rows[rows.length - 1][1];
};

/** Both afterburners, standing still at sea level, as an acceleration (m/s²): 66,000 lb pushing 110,000 lb. */
export const BLACKBIRD_ACCEL = 0.6 * 9.80665;
/** Thrust falls with air density to this power. */
export const BLACKBIRD_LAPSE = 0.75;
/** Thrust against Mach number (1 = standing still): the inlets ram in more and more air, until the air gets too hot. */
export function ramThrust(mach: number): number {
  return table([[0, 1], [0.4, 0.95], [0.9, 1.08], [1.1, 1.12], [1.6, 1.6], [2.2, 2.45], [3, 3.6], [3.25, 3.75], [3.4, 3.3], [3.7, 1.8]], mach);
}

/** Drag of the air rushing past (per air density x speed²), and of making lift (x 1 / (air density x speed²)). */
export const BLACKBIRD_DRAG_K = 2.45e-5;
export const BLACKBIRD_INDUCED_K = 9800;
/** How the first changes with Mach number: a wall just past the speed of sound, slippery at Mach 3. */
export function machDrag(mach: number): number {
  return table([[0.85, 1], [0.95, 1.25], [1.05, 1.85], [1.2, 1.85], [1.6, 1.45], [2.2, 1.1], [3.2, 0.86]], mach);
}
/** How the second does: the wing lifts less easily past the speed of sound. */
export function machLiftDrag(mach: number): number {
  return table([[0.9, 1], [1.2, 1.25], [2, 1.65], [3.2, 2.2]], mach);
}
/** Engines pulled back at high speed: the inlets spill the air they can't swallow, a brake of its own (0..1 of the drag). */
export function spillDrag(mach: number, lever: number): number {
  return Math.min(1, Math.max(0, (mach - 1.2) / 0.8)) * Math.max(0, 1 - lever / 0.6) * 0.9;
}

/** Steepest bank (degrees): a jet's when slow, 45 at Mach 2.5 and faster. */
export function blackbirdBank(mach: number): number {
  return table([[1, 62], [2.5, 45]], mach);
}

/** How far the inlet spikes have slid back: 0 below Mach 1.6, 1 from Mach 3.2. */
export function spikeSlide(mach: number): number {
  return Math.min(1, Math.max(0, (mach - 1.6) / 1.6));
}

/** The big parachute: how hard it pulls (m/s²) at an indicated speed (m/s), and when it is let go. */
export const CHUTE_DROP_KT = 55;
export function chuteDecel(ias: number): number {
  return 0.24 * 9.80665 * Math.min(1.3, (ias / 80) ** 2);
}

const KT = 0.514444;
/**
 * The true speed (m/s) the crews climbed at, by height: about Mach 0.9 to 27,000 ft, then nearly level through the
 * speed of sound, then a steady 450 or so knots indicated up to Mach 3.2. Hauled up any slower it runs out of push at
 * 50,000 ft and hangs there on its engines with the nose high, for good (owner, 29 Dec 2026: 180 knots at FL528).
 * Without the afterburners it stays below the speed of sound.
 */
export function blackbirdClimbSpeed(altM: number, sigma: number, sound: number, lever: number): number {
  const ft = altM / 0.3048, eas = Math.sqrt(sigma), slow = Math.min((400 * KT) / eas, 0.9 * sound);
  if (lever <= BLACKBIRD_BURNER) return slow;
  const fast = Math.min((460 * KT) / eas, 3.2 * sound), through = Math.min(1, Math.max(0, (ft - 27_000) / 5_000));
  return slow + (fast - slow) * through;
}
