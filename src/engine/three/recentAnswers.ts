// The physics, the camera and the shadow ask for the ground's height at nearly the same spots many times a second, and on
// Google's map every answer costs a search. So an answer is shared for a moment with whoever asks close by.
//
// The wheels ask for the exact spot. (Until 2 Jan 2027 they took answers from up to 6.5 m away as well: the shadow
// asks at five spots round the playne, and a parked playne was handed one or the other of them. The middle of its last five
// readings kept changing by 4 or 5 cm, and it did "a short, small bounce every few seconds".)

/** An answer is good for this long (ms). */
const KEPT = 150;
/** Degrees of latitude: about 6.5 m, and 0.3 m for the exact spot. */
const CLOSE = 6e-5, EXACT = 3e-6;

export class RecentAnswers<T> {
  private list: { lat: number; lon: number; f: T; t: number }[] = [];
  private next = 0;
  constructor(private size = 6) {}

  find(lat: number, lon: number, now: number, exact: boolean): { f: T } | undefined {
    const near = exact ? EXACT : CLOSE;
    return this.list.find((m) => now - m.t < KEPT && Math.abs(m.lat - lat) < near && Math.abs(m.lon - lon) < near);
  }

  add(lat: number, lon: number, f: T, now: number): void {
    this.list[this.next] = { lat, lon, f, t: now };
    this.next = (this.next + 1) % this.size;
  }
}
