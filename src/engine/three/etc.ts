// Turns a picture into the packed form graphics chips read directly (ETC2, 4 bits a pixel instead of 32):
// every 4 x 4 block becomes two base colours, one for each half, and for each pixel how much
// brighter or darker than its half it is; or, for smooth blocks (water, sky on glass), one colour
// sloping across it. The format's two other ways are left out, so it is quick enough to run on every map
// picture as it arrives.

import { encodeS3tc } from "./s3tc.ts";

const TABLES = [[2, 8], [5, 17], [9, 29], [13, 42], [18, 60], [24, 80], [33, 106], [47, 183]];
/** The step nearest to a pixel's brightness difference: index bits (high, low) for -large, -small, small, large. */
const lum = new Float32Array(16);
/** Pixel numbers (column by column, as the format counts them) of the two halves: side by side, on top of each other. */
const HALVES = [
  [[0, 1, 2, 3, 4, 5, 6, 7], [8, 9, 10, 11, 12, 13, 14, 15]],
  [[0, 1, 4, 5, 8, 9, 12, 13], [2, 3, 6, 7, 10, 11, 14, 15]],
];
const R = new Float32Array(16), G = new Float32Array(16), B = new Float32Array(16);
const base = new Int32Array(6);
const clamp = (v: number, hi: number) => (v < 0 ? 0 : v > hi ? hi : v);

let bestBits = 0;
/** The best table for one half with this base colour; its error, and the pixels' bits in bestBits. */
function fitHalf(px: number[], r: number, g: number, b: number): { err: number; table: number; bits: number } {
  let sum = 0, big = 0;
  for (let i = 0; i < 8; i++) {
    const p = px[i], dr = R[p] - r, dg = G[p] - g, db = B[p] - b, m = (dr + dg + db) / 3;
    lum[i] = m;
    sum += dr * dr + dg * dg + db * db - 3 * m * m;
    const a = m < 0 ? -m : m;
    if (a > big) big = a;
  }
  let err = Infinity, table = 0;
  for (let t = 0; t < 8; t++) {
    const s = TABLES[t][0], l = TABLES[t][1];
    // Tables far too coarse or too fine for this half can't win.
    if (t > 0 && s > big + 4) break;
    if (t < 7 && l * 2 < big) continue;
    let e = 0, bits = 0;
    const mid = (s + l) / 2;
    for (let i = 0; i < 8; i++) {
      const m = lum[i], a = m < 0 ? -m : m, far = a > mid, d = a - (far ? l : s), p = px[i];
      e += d * d;
      if (m < 0) bits |= 1 << (p + 16);
      if (far) bits |= 1 << p;
    }
    if (e < err) [err, table, bestBits] = [e, t, bits];
  }
  return { err: sum + 3 * err, table, bits: bestBits };
}

const slope = new Int32Array(9);
/**
 * A smooth block as a sloping colour (finer colour steps: flat dark water came out in brown and green
 * patches without it). Writes it if its error is below `best`.
 */
function trySlope(out: Uint8Array, o: number, best: number): void {
  let err = 0;
  for (let c = 0; c < 3; c++) {
    const P = c === 0 ? R : c === 1 ? G : B, bits = c === 1 ? 7 : 6, top = (1 << bits) - 1;
    let m = 0, gx = 0, gy = 0;
    for (let p = 0; p < 16; p++) {
      m += P[p];
      gx += P[p] * ((p >> 2) - 1.5);
      gy += P[p] * ((p & 3) - 1.5);
    }
    gx /= 20;
    gy /= 20;
    const at = m / 16 - 1.5 * (gx + gy);
    const full = (v: number) => (c === 1 ? (v << 1) | (v >> 6) : (v << 2) | (v >> 4));
    const qo = clamp(Math.round((at * top) / 255), top), qh = clamp(Math.round(((at + 4 * gx) * top) / 255), top), qv = clamp(Math.round(((at + 4 * gy) * top) / 255), top);
    const fo = full(qo), dh = full(qh) - fo, dv = full(qv) - fo;
    for (let p = 0; p < 16; p++) {
      const d = P[p] - clamp(((p >> 2) * dh + (p & 3) * dv + 4 * fo + 2) >> 2, 255);
      err += d * d;
    }
    if (err >= best) return;
    slope[c * 3] = qo;
    slope[c * 3 + 1] = qh;
    slope[c * 3 + 2] = qv;
  }
  const [ro, rh, rv, go, gh, gv, bo, bh, bv] = slope;
  // The format has no room for a flag: this way is meant when blue, read the usual way, runs out of
  // range while red and green don't. The spare bits see to that.
  out[o] = (((ro >> 1) & 1) << 7) | (ro << 1) | (go >> 6);
  out[o + 1] = (((go >> 1) & 1) << 7) | ((go & 63) << 1) | (bo >> 5);
  const hi = (bo >> 3) & 3, lo = (bo >> 1) & 3;
  out[o + 2] = (hi + lo > 3 ? 0xe0 : 0x04) | (hi << 3) | lo;
  out[o + 3] = ((bo & 1) << 7) | ((rh >> 1) << 2) | 2 | (rh & 1);
  out[o + 4] = (gh << 1) | (bh >> 5);
  out[o + 5] = ((bh & 31) << 3) | (rv >> 3);
  out[o + 6] = ((rv & 7) << 5) | (gv >> 2);
  out[o + 7] = ((gv & 3) << 6) | bv;
}

/** One picture (RGBA, 8 bits each) as ETC2 RGB blocks. */
export function encodeEtc(px: Uint8Array | Uint8ClampedArray, w: number, h: number): Uint8Array {
  const bw = (w + 3) >> 2, bh = (h + 3) >> 2, out = new Uint8Array(bw * bh * 8);
  let o = 0;
  for (let by = 0; by < bh; by++)
    for (let bx = 0; bx < bw; bx++, o += 8) {
      for (let x = 0; x < 4; x++)
        for (let y = 0; y < 4; y++) {
          const i = (Math.min(h - 1, by * 4 + y) * w + Math.min(w - 1, bx * 4 + x)) * 4, p = x * 4 + y;
          R[p] = px[i];
          G[p] = px[i + 1];
          B[p] = px[i + 2];
        }
      let best = Infinity;
      // The way of halving whose halves are each more even inside (their averages differ more); trying
      // both to the end took nearly twice as long for a picture no eye can tell apart.
      let far = 0;
      for (let c = 0; c < 3; c++) {
        const P = c === 0 ? R : c === 1 ? G : B;
        const a = P[0] + P[1] + P[4] + P[5], b = P[2] + P[3] + P[6] + P[7], d = P[8] + P[9] + P[12] + P[13], e = P[10] + P[11] + P[14] + P[15];
        far += (a + d - b - e) ** 2 - (a + b - d - e) ** 2;
      }
      const flip = far > 0 ? 1 : 0;
      {
        const half = HALVES[flip];
        // Both halves' average colours; 5 bits each if the second is close to the first, else 4.
        for (let s = 0; s < 2; s++) {
          let r = 0, g = 0, b = 0;
          for (const p of half[s]) (r += R[p]), (g += G[p]), (b += B[p]);
          base[s * 3] = r;
          base[s * 3 + 1] = g;
          base[s * 3 + 2] = b;
        }
        let near = 1;
        for (let c = 0; c < 3; c++) {
          const d = clamp(Math.round((base[3 + c] * 31) / 2040), 31) - clamp(Math.round((base[c] * 31) / 2040), 31);
          if (d < -4 || d > 3) near = 0;
        }
        const top = near ? 31 : 15;
        const q0r = clamp(Math.round((base[0] * top) / 2040), top), q0g = clamp(Math.round((base[1] * top) / 2040), top), q0b = clamp(Math.round((base[2] * top) / 2040), top);
        const q1r = clamp(Math.round((base[3] * top) / 2040), top), q1g = clamp(Math.round((base[4] * top) / 2040), top), q1b = clamp(Math.round((base[5] * top) / 2040), top);
        const full = near ? (v: number) => (v << 3) | (v >> 2) : (v: number) => v * 17;
        const a = fitHalf(half[0], full(q0r), full(q0g), full(q0b));
        const z = fitHalf(half[1], full(q1r), full(q1g), full(q1b));
        best = a.err + z.err;
        if (near) {
          out[o] = (q0r << 3) | ((q1r - q0r) & 7);
          out[o + 1] = (q0g << 3) | ((q1g - q0g) & 7);
          out[o + 2] = (q0b << 3) | ((q1b - q0b) & 7);
        } else {
          out[o] = (q0r << 4) | q1r;
          out[o + 1] = (q0g << 4) | q1g;
          out[o + 2] = (q0b << 4) | q1b;
        }
        out[o + 3] = (a.table << 5) | (z.table << 2) | (near << 1) | flip;
        const bits = a.bits | z.bits;
        out[o + 4] = bits >>> 24;
        out[o + 5] = (bits >>> 16) & 255;
        out[o + 6] = (bits >>> 8) & 255;
        out[o + 7] = bits & 255;
      }
      if (best > 0) trySlope(out, o, best);
    }
  return out;
}

/** How see-through each pixel is (the format's second half for such pictures): 8 even steps round a middle. */
const STEPS = [-3, -6, -9, -15, 2, 5, 8, 14];
/** One picture (RGBA) as blocks with see-through: 16 bytes for every 4 x 4 pixels (a quarter of the plain picture). */
export function encodeEtcAlpha(px: Uint8Array | Uint8ClampedArray, w: number, h: number): Uint8Array {
  const rgb = encodeEtc(px, w, h), out = new Uint8Array(rgb.length * 2), bw = (w + 3) >> 2, bh = (h + 3) >> 2, a = new Uint8Array(16);
  for (let by = 0, i = 0; by < bh; by++)
    for (let bx = 0; bx < bw; bx++, i++) {
      const o = i * 16;
      let lo = 255, hi = 0;
      for (let p = 0; p < 16; p++) {
        const v = (a[p] = px[(Math.min(h - 1, by * 4 + (p & 3)) * w + Math.min(w - 1, bx * 4 + (p >> 2))) * 4 + 3]);
        if (v < lo) lo = v;
        if (v > hi) hi = v;
      }
      if (lo === hi) {
        // (Table 13 has a step of nothing: the same all over, to the last bit.)
        out.set([lo, 0x1d, 0x92, 0x49, 0x24, 0x92, 0x49, 0x24], o);
      } else {
        const mid = Math.round((lo * 14 + hi * 15) / 29), by1 = Math.min(15, Math.max(1, Math.ceil((hi - lo) / 29)));
        out[o] = mid;
        out[o + 1] = by1 << 4;
        let bits = 0, n = 0, at = o + 2;
        for (let p = 0; p < 16; p++) {
          let best = 0, err = Infinity;
          for (let k = 0; k < 8; k++) {
            const e = Math.abs(clamp(mid + STEPS[k] * by1, 255) - a[p]);
            if (e < err) (err = e), (best = k);
          }
          bits = (bits << 3) | best;
          n += 3;
          while (n >= 8) {
            n -= 8;
            out[at++] = (bits >> n) & 255;
          }
          bits &= (1 << n) - 1;
        }
      }
      for (let k = 0; k < 8; k++) out[o + 8 + k] = rgb[i * 8 + k];
    }
  return out;
}

/** Half the size: every pixel the average of four. */
export function halve(px: Uint8Array | Uint8ClampedArray, w: number, h: number): { px: Uint8Array; w: number; h: number } {
  const W = Math.max(1, w >> 1), H = Math.max(1, h >> 1), out = new Uint8Array(W * H * 4);
  const sx = w > 1 ? 4 : 0, sy = h > 1 ? w * 4 : 0;
  for (let y = 0, o = 0; y < H; y++)
    for (let x = 0; x < W; x++, o += 4) {
      const i = (y * (h > 1 ? 2 : 1) * w + x * (w > 1 ? 2 : 1)) * 4;
      for (let c = 0; c < 4; c++) out[o + c] = (px[i + c] + px[i + c + sx] + px[i + c + sy] + px[i + c + sx + sy] + 2) >> 2;
    }
  return { px: out, w: W, h: H };
}

/** Which packed form the graphics chip reads: iPads, phones and newer Macs, or Windows computers (s3tc.ts). */
export type PackKind = "etc2" | "s3tc";

/** The picture and all its smaller copies, packed (`seeThrough`: with how see-through each pixel is, twice the size). */
export function encodeWithCopies(px: Uint8Array | Uint8ClampedArray, w: number, h: number, seeThrough = false, kind: PackKind = "etc2"): { data: Uint8Array; width: number; height: number }[] {
  const pack = kind === "s3tc" ? (p: Uint8Array | Uint8ClampedArray, a: number, b: number) => encodeS3tc(p, a, b, seeThrough) : seeThrough ? encodeEtcAlpha : encodeEtc;
  const out = [{ data: pack(px, w, h), width: w, height: h }];
  let at = { px: px as Uint8Array, w, h };
  while (at.w > 1 || at.h > 1) {
    at = halve(at.px, at.w, at.h);
    out.push({ data: pack(at.px, at.w, at.h), width: at.w, height: at.h });
  }
  return out;
}
