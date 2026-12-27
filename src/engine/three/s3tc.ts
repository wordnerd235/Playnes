// The same as etc.ts for graphics chips in Windows computers, which don't read ETC2: S3TC (also called BC1 and BC3),
// 4 bits a pixel. Every 4 x 4 block becomes two colours, and for each pixel which of four even steps between them it
// is. Without it a Windows laptop held Google's map at 4 bytes a pixel, eight times what an iPad needs: its map memory was
// full within a minute and pieces were let go and loaded again all the time (owner's laptop, 27 Dec 2026).

const R = new Float32Array(16), G = new Float32Array(16), B = new Float32Array(16);
/** The two ends of a block's line of colours: r, g, b, r, g, b. */
const ends = new Float32Array(6);

const to5 = (v: number) => (v <= 0 ? 0 : v >= 255 ? 31 : Math.round((v * 31) / 255));
const to6 = (v: number) => (v <= 0 ? 0 : v >= 255 ? 63 : Math.round((v * 63) / 255));
const from5 = (v: number) => (v << 3) | (v >> 2);
const from6 = (v: number) => (v << 2) | (v >> 4);

/**
 * For one even shade: the two steps whose first third of the way comes nearest to it. The colours at the ends have only 32
 * or 64 shades (dark water came out in patches of brown and green); a third of the way there are many more.
 */
function shades(back: (v: number) => number, n: number): Uint8Array {
  const out = new Uint8Array(512);
  for (let v = 0; v < 256; v++) {
    let best = Infinity;
    for (let a = 0; a < n; a++)
      for (let b = Math.max(0, a - 4); b <= Math.min(n - 1, a + 4); b++) {
        const e = Math.abs((2 * back(a) + back(b)) / 3 - v) + Math.abs(a - b) * 0.01;
        if (e < best) [best, out[v * 2], out[v * 2 + 1]] = [e, a, b];
      }
  }
  return out;
}
const SHADE5 = shades(from5, 32), SHADE6 = shades(from6, 64);

let c0 = 0, c1 = 0, picks = 0;
/** Round the ends, choose each pixel's step; the error, and the result in c0, c1 and picks. */
function choose(): number {
  c0 = (to5(ends[0]) << 11) | (to6(ends[1]) << 5) | to5(ends[2]);
  c1 = (to5(ends[3]) << 11) | (to6(ends[4]) << 5) | to5(ends[5]);
  const r0 = from5(c0 >> 11), g0 = from6((c0 >> 5) & 63), b0 = from5(c0 & 31), dr = from5(c1 >> 11) - r0, dg = from6((c1 >> 5) & 63) - g0, db = from5(c1 & 31) - b0;
  const len = dr * dr + dg * dg + db * db, k = len ? 3 / len : 0;
  let err = 0;
  picks = 0;
  for (let i = 0; i < 16; i++) {
    const r = R[i] - r0, g = G[i] - g0, b = B[i] - b0, t = (r * dr + g * dg + b * db) * k, s = t <= 0.5 ? 0 : t >= 2.5 ? 3 : t < 1.5 ? 1 : 2, f = s / 3;
    err += (r - dr * f) ** 2 + (g - dg * f) ** 2 + (b - db * f) ** 2;
    // (The format counts: 0 one end, 1 the other, 2 and 3 the steps between.)
    picks |= (s === 0 ? 0 : s === 3 ? 1 : s + 1) << (i * 2);
  }
  return err;
}

/** The ends that fit the chosen steps best (least squares). False: all pixels took the same step. */
function refit(): boolean {
  let aa = 0, ab = 0, bb = 0, ar = 0, ag = 0, ab2 = 0, br = 0, bg = 0, bb2 = 0;
  for (let i = 0; i < 16; i++) {
    const p = (picks >>> (i * 2)) & 3, v = p === 0 ? 0 : p === 1 ? 1 : (p - 1) / 3, u = 1 - v;
    aa += u * u;
    ab += u * v;
    bb += v * v;
    ar += u * R[i];
    ag += u * G[i];
    ab2 += u * B[i];
    br += v * R[i];
    bg += v * G[i];
    bb2 += v * B[i];
  }
  const det = aa * bb - ab * ab;
  if (Math.abs(det) < 1e-3) return false;
  ends[0] = (ar * bb - br * ab) / det;
  ends[1] = (ag * bb - bg * ab) / det;
  ends[2] = (ab2 * bb - bb2 * ab) / det;
  ends[3] = (br * aa - ar * ab) / det;
  ends[4] = (bg * aa - ag * ab) / det;
  ends[5] = (bb2 * aa - ab2 * ab) / det;
  return true;
}

/** The block now in R, G, B, as 8 bytes. */
function block(out: Uint8Array, o: number): void {
  let mr = 0, mg = 0, mb = 0;
  for (let i = 0; i < 16; i++) (mr += R[i]), (mg += G[i]), (mb += B[i]);
  mr /= 16;
  mg /= 16;
  mb /= 16;
  let rr = 0, rg = 0, rb = 0, gg = 0, gb = 0, b2 = 0;
  for (let i = 0; i < 16; i++) {
    const r = R[i] - mr, g = G[i] - mg, b = B[i] - mb;
    rr += r * r;
    rg += r * g;
    rb += r * b;
    gg += g * g;
    gb += g * b;
    b2 += b * b;
  }
  const spread = rr + gg + b2;
  // One even shade: a third of the way between two near ones.
  const r8 = Math.round(mr), g8 = Math.round(mg), b8 = Math.round(mb);
  let a = (SHADE5[r8 * 2] << 11) | (SHADE6[g8 * 2] << 5) | SHADE5[b8 * 2], b = (SHADE5[r8 * 2 + 1] << 11) | (SHADE6[g8 * 2 + 1] << 5) | SHADE5[b8 * 2 + 1], bits = 0xaaaaaaaa | 0;
  if (spread > 8) {
    // The line through the block's colours along which they differ most.
    let x = rr >= gg && rr >= b2 ? rr : gg >= b2 ? rg : rb, y = rr >= gg && rr >= b2 ? rg : gg >= b2 ? gg : gb, z = rr >= gg && rr >= b2 ? rb : gg >= b2 ? gb : b2;
    for (let n = 0; n < 4; n++) {
      const X = rr * x + rg * y + rb * z, Y = rg * x + gg * y + gb * z, Z = rb * x + gb * y + b2 * z, m = Math.max(Math.abs(X), Math.abs(Y), Math.abs(Z)) || 1;
      x = X / m;
      y = Y / m;
      z = Z / m;
    }
    const l = Math.hypot(x, y, z) || 1;
    x /= l;
    y /= l;
    z /= l;
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < 16; i++) {
      const t = (R[i] - mr) * x + (G[i] - mg) * y + (B[i] - mb) * z;
      if (t < lo) lo = t;
      if (t > hi) hi = t;
    }
    const inset = (hi - lo) / 24;
    lo += inset;
    hi -= inset;
    ends[0] = mr + x * hi;
    ends[1] = mg + y * hi;
    ends[2] = mb + z * hi;
    ends[3] = mr + x * lo;
    ends[4] = mg + y * lo;
    ends[5] = mb + z * lo;
    let best = choose();
    const er = from5(a >> 11), eg = from6((a >> 5) & 63), eb = from5(a & 31), fr = from5(b >> 11), fg = from6((b >> 5) & 63), fb = from5(b & 31);
    const flat = spread + 16 * (((2 * er + fr) / 3 - mr) ** 2 + ((2 * eg + fg) / 3 - mg) ** 2 + ((2 * eb + fb) / 3 - mb) ** 2);
    if (best < flat) [a, b, bits] = [c0, c1, picks];
    else best = flat;
    if (best > 40) {
      picks = bits;
      if (refit() && choose() < best) [a, b, bits] = [c0, c1, picks];
    }
  }
  // (The first end must be the bigger number, or the format means something else by the steps.)
  if (a < b) {
    [a, b] = [b, a];
    bits ^= 0x55555555;
  } else if (a === b) bits = 0;
  out[o] = a & 255;
  out[o + 1] = a >> 8;
  out[o + 2] = b & 255;
  out[o + 3] = b >> 8;
  out[o + 4] = bits & 255;
  out[o + 5] = (bits >>> 8) & 255;
  out[o + 6] = (bits >>> 16) & 255;
  out[o + 7] = bits >>> 24;
}

/** One picture (RGBA, 8 bits each) as S3TC blocks. `seeThrough`: 16 bytes a block, with how see-through each pixel is. */
export function encodeS3tc(px: Uint8Array | Uint8ClampedArray, w: number, h: number, seeThrough = false): Uint8Array {
  const bw = (w + 3) >> 2, bh = (h + 3) >> 2, size = seeThrough ? 16 : 8, out = new Uint8Array(bw * bh * size);
  for (let by = 0, o = 0; by < bh; by++)
    for (let bx = 0; bx < bw; bx++, o += size) {
      let lo = 255, hi = 0;
      for (let i = 0; i < 16; i++) {
        const at = (Math.min(h - 1, by * 4 + (i >> 2)) * w + Math.min(w - 1, bx * 4 + (i & 3))) * 4;
        R[i] = px[at];
        G[i] = px[at + 1];
        B[i] = px[at + 2];
        const a = (A[i] = px[at + 3]);
        if (a < lo) lo = a;
        if (a > hi) hi = a;
      }
      if (seeThrough) {
        // Two ends and six even steps between them, 3 bits a pixel.
        out[o] = hi;
        out[o + 1] = lo;
        if (hi > lo)
          for (let i = 0, bit = 16; i < 16; i++, bit += 3) {
            const s = Math.round(((hi - A[i]) * 7) / (hi - lo)), code = s === 0 ? 0 : s === 7 ? 1 : s + 1, at = o + (bit >> 3), v = code << (bit & 7);
            out[at] |= v & 255;
            if (v > 255) out[at + 1] |= v >> 8;
          }
        block(out, o + 8);
      } else block(out, o);
    }
  return out;
}
const A = new Uint8Array(16);
