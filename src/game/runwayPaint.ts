// The markings painted on a real runway (FAA AC 150/5340-1), for the photo map: a photo's dots are half
// a metre or more, so up close its own markings are a blur. These go exactly on top of them (the
// ends come from the photo: scripts/world/photo_runways.py).

const FT = 0.3048;
/** Threshold stripes by runway width (ft). */
const STRIPES: [number, number][] = [[60, 4], [75, 6], [100, 8], [150, 12], [200, 16]];

/** Shapes in metres: [along the runway from its end, right of the centreline] corners. */
export type Shape = [number, number][];

// Numbers and letters in a box 20 ft wide and 60 ft tall (0..1 each way, from the foot, left to right), as four-cornered strokes.
const W = 0.26; // a stroke across
const T = 0.1; // a stroke along
const box = (x0: number, y0: number, x1: number, y1: number): Shape => [[y0, x0], [y1, x0], [y1, x1], [y0, x1]];
const top = box(0, 1 - T, 1, 1), mid = box(0, 0.5 - T / 2, 1, 0.5 + T / 2), foot = box(0, 0, 1, T);
const left = box(0, 0, W, 1), right = box(1 - W, 0, 1, 1), leftUp = box(0, 0.5, W, 1), leftLow = box(0, 0, W, 0.5), rightUp = box(1 - W, 0.5, 1, 1), rightLow = box(1 - W, 0, 1, 0.5);
const GLYPHS: Record<string, Shape[]> = {
  "0": [top, foot, left, right],
  "1": [box(0.37, 0, 0.63, 1), [[0.8, 0.08], [0.88, 0.08], [1, 0.37], [0.88, 0.37]]],
  "2": [top, rightUp, mid, leftLow, foot],
  "3": [top, mid, foot, right],
  "4": [box(0.62, 0, 0.88, 1), box(0, 0.28, 1, 0.28 + T), [[0.33, 0], [0.33, 0.24], [1, 0.88], [1, 0.62]]],
  "5": [top, leftUp, mid, rightLow, foot],
  "6": [top, left, mid, rightLow, foot],
  "7": [top, [[0, 0.2], [0, 0.46], [1 - T, 1], [1 - T, 0.74]]],
  "8": [top, mid, foot, left, right],
  "9": [top, leftUp, mid, right, foot],
  L: [left, foot],
  C: [top, left, foot],
  R: [top, mid, left, rightUp, [[0, 0.74], [0, 1], [0.5, 0.6], [0.5, 0.34]]],
};

/** A runway end's number (and letter) as painted: "09L" is a 9 with an L nearer the end. */
export function numberShapes(id: string, from: number): { shapes: Shape[]; end: number } {
  const m = /^0?(\d+)([LCR]?)$/.exec(id);
  if (!m) return { shapes: [], end: from };
  const shapes: Shape[] = [];
  const line = (text: string, s0: number) => {
    const w = 20 * FT, gap = 15 * FT, all = text.length * w + (text.length - 1) * gap;
    [...text].forEach((ch, i) => {
      const x0 = -all / 2 + i * (w + gap);
      for (const g of GLYPHS[ch] ?? []) shapes.push(g.map(([y, x]) => [s0 + y * 60 * FT, x0 + x * w]));
    });
    return s0 + 60 * FT;
  };
  let s = from;
  if (m[2]) s = line(m[2], s) + 20 * FT;
  return { shapes, end: line(m[1], s) };
}

/** Everything painted on one end's half of the runway. `bars`: touchdown bars and edge lines (instrument runways). */
export function endPaint(id: string, widthFt: number, lengthM: number, bars: boolean): Shape[] {
  const out: Shape[] = [];
  const rect = (s0: number, s1: number, x0: number, x1: number) => out.push([[s0, x0], [s1, x0], [s1, x1], [s0, x1]]);
  const both = (s0: number, s1: number, a: number, b: number) => (rect(s0, s1, a, b), rect(s0, s1, -b, -a));
  const half = lengthM / 2;
  const n = STRIPES.reduce((p, q) => (Math.abs(q[0] - widthFt) < Math.abs(p[0] - widthFt) ? q : p))[1];
  const w = 5.75 * FT;
  for (let i = 0; i < n / 2; i++) both(20 * FT, 170 * FT, w + i * 2 * w, 2 * w + i * 2 * w);
  const num = numberShapes(id, 210 * FT);
  out.push(...num.shapes);
  for (let s = num.end + 40 * FT; s < half; s += 200 * FT) rect(s, Math.min(half, s + 120 * FT), -0.46, 0.46);
  if (widthFt >= 100) both(1020 * FT, 1170 * FT, 36 * FT, 66 * FT);
  if (bars) {
    for (const [at, k] of [[500, 3], [1500, 2], [2000, 2], [2500, 1], [3000, 1]]) {
      if (at * FT > half - 270) continue; // (none near the middle: they'd meet the other end's)
      for (let i = 0; i < k; i++) both(at * FT, (at + 75) * FT, (36 + i * 11) * FT, (42 + i * 11) * FT);
    }
    const edge = (widthFt / 2) * FT;
    both(0, half, edge - 3 * FT, edge);
  }
  return out;
}
