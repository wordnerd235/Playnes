/**
 * How far the drawn runway sits from its measured line, from several readings (metres, reading
 * minus line). Things standing on a runway (a parked airplane, a hangar's edge, a coarse patch
 * of map) only read high and rarely agree with each other, so the answer is the middle reading,
 * and only when at least three readings agree with it (within 1.5 m). Otherwise the line itself
 * (0) is kept, primed so that one odd reading that follows can't move it on its own.
 * `recent` primes the middle-of-five smoothing in FlightSession.groundHeightAt.
 */
export function agreedOffset(offs: number[]): { off: number; recent: number[]; agreed: boolean } {
  const sorted = [...offs].sort((a, b) => a - b);
  const mid = sorted.length ? sorted[sorted.length >> 1] : 0;
  const agree = sorted.filter((o) => Math.abs(o - mid) < 1.5);
  if (agree.length >= 3) {
    // The agreeing readings closest to the middle (at most five, like the smoothing).
    return { off: mid, recent: agree.sort((a, b) => Math.abs(a - mid) - Math.abs(b - mid)).slice(0, 5), agreed: true };
  }
  return { off: 0, recent: [0, 0], agreed: false };
}
