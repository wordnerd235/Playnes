import { describe, expect, it } from "vitest";
import { encodeEtc, encodeWithCopies, halve } from "../src/engine/three/etc.ts";

const T = [[2, 8], [5, 17], [9, 29], [13, 42], [18, 60], [24, 80], [33, 106], [47, 183]];
/** Straight from the format's description, to check the packer against. */
function decode(d: Uint8Array, w: number, h: number): Uint8Array {
  const out = new Uint8Array(w * h * 4);
  for (let by = 0, o = 0; by < h / 4; by++)
    for (let bx = 0; bx < w / 4; bx++, o += 8) {
      const b2 = d[o + 2], sum = (b2 >> 3) + ((b2 & 7) ^ 4) - 4;
      if (d[o + 3] & 2 && (sum < 0 || sum > 31)) {
        const n = d.slice(o, o + 8).reduce((a, x) => (a << 8n) | BigInt(x), 0n);
        const g = (hi: number, k: number) => Number((n >> BigInt(hi - k + 1)) & ((1n << BigInt(k)) - 1n));
        const six = (v: number) => (v << 2) | (v >> 4), seven = (v: number) => (v << 1) | (v >> 6);
        const O = [six(g(62, 6)), seven((g(56, 1) << 6) | g(54, 6)), six((g(48, 1) << 5) | (g(44, 2) << 3) | g(41, 3))];
        const H = [six((g(38, 5) << 1) | g(32, 1)), seven(g(31, 7)), six(g(24, 6))], V = [six(g(18, 6)), seven(g(12, 7)), six(g(5, 6))];
        for (const k of [0, 1]) {
          const z = (d[o + k] >> 3) + ((d[o + k] & 7) ^ 4) - 4;
          expect(z >= 0 && z <= 31).toBe(true);
        }
        for (let y = 0; y < 4; y++)
          for (let x = 0; x < 4; x++)
            for (let k = 0; k < 3; k++) out[((by * 4 + y) * w + bx * 4 + x) * 4 + k] = Math.max(0, Math.min(255, (x * (H[k] - O[k]) + y * (V[k] - O[k]) + 4 * O[k] + 2) >> 2));
        continue;
      }
      const f = d[o + 3], diff = f & 2, flip = f & 1, c: number[][] = [[], []];
      for (let k = 0; k < 3; k++) {
        const b = d[o + k];
        if (diff) {
          const a = b >> 3, dd = ((b & 7) ^ 4) - 4, z = a + dd;
          expect(z >= 0 && z <= 31).toBe(true); // (out of range means another mode of ETC2)
          c[0].push((a << 3) | (a >> 2));
          c[1].push((z << 3) | (z >> 2));
        } else (c[0].push((b >> 4) * 17), c[1].push((b & 15) * 17));
      }
      const bits = ((d[o + 4] << 24) | (d[o + 5] << 16) | (d[o + 6] << 8) | d[o + 7]) >>> 0;
      for (let x = 0; x < 4; x++)
        for (let y = 0; y < 4; y++) {
          const p = x * 4 + y, s = flip ? +(y > 1) : +(x > 1), t = T[s ? (f >> 2) & 7 : f >> 5];
          const m = ((bits >>> (p + 16)) & 1 ? -1 : 1) * t[(bits >>> p) & 1], i = ((by * 4 + y) * w + bx * 4 + x) * 4;
          for (let k = 0; k < 3; k++) out[i + k] = Math.max(0, Math.min(255, c[s][k] + m));
        }
    }
  return out;
}
const psnr = (a: Uint8Array, b: Uint8Array) => {
  let e = 0, n = 0;
  for (let i = 0; i < a.length; i++) if (i % 4 < 3) (e += (a[i] - b[i]) ** 2), n++;
  return 10 * Math.log10(255 ** 2 / (e / n));
};
function picture(w: number, h: number, f: (x: number, y: number) => number[]): Uint8Array {
  const p = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) p.set([...f(x, y), 255], (y * w + x) * 4);
  return p;
}

describe("packed map pictures", () => {
  it("keeps a smooth picture and one with streets and roofs", () => {
    const smooth = picture(64, 64, (x, y) => [40 + x, 90 + y, 120]);
    expect(psnr(smooth, decode(encodeEtc(smooth, 64, 64), 64, 64))).toBeGreaterThan(38);
    const city = picture(64, 64, (x, y) => (x % 16 < 3 || y % 13 < 3 ? [90, 90, 95] : [150 + ((x * 7 + y * 13) % 40), 120, 90 + ((x >> 4) * 20)]));
    expect(psnr(city, decode(encodeEtc(city, 64, 64), 64, 64))).toBeGreaterThan(28);
  });
  it("keeps dark water even: no patches", () => {
    const water = picture(64, 64, (x, y) => [38 + x / 16, 41 + y / 20, 33 + (x + y) / 40].map(Math.round));
    expect(psnr(water, decode(encodeEtc(water, 64, 64), 64, 64))).toBeGreaterThan(45);
  });
  it("packs black, white and single colours", () => {
    for (const c of [[0, 0, 0], [255, 255, 255], [200, 30, 60]]) {
      const p = picture(8, 8, () => c);
      expect(psnr(p, decode(encodeEtc(p, 8, 8), 8, 8))).toBeGreaterThan(34);
    }
  });
  it("makes every smaller copy, an eighth of the memory in all", () => {
    const l = encodeWithCopies(picture(256, 512, (x, y) => [x & 255, y & 255, 0]), 256, 512);
    expect(l.length).toBe(10);
    expect([l[9].width, l[9].height, l[9].data.length]).toEqual([1, 1, 8]);
    expect(l.reduce((a, x) => a + x.data.length, 0) / (256 * 512 * 4 * (4 / 3))).toBeCloseTo(1 / 8, 2);
  });
  it("halves by averaging", () => {
    expect([...halve(picture(2, 2, (x, y) => [x * 100, y * 100, 40]), 2, 2).px]).toEqual([50, 50, 40, 255]);
  });
  it("is quick enough for every map picture", () => {
    const p = picture(512, 512, (x, y) => [(x * y) & 255, (x * 3) & 255, (y * 5) & 255]);
    encodeWithCopies(p, 512, 512);
    const t = performance.now();
    encodeWithCopies(p, 512, 512);
    const ms = performance.now() - t;
    console.log("512x512 with copies:", ms.toFixed(0), "ms");
    expect(ms).toBeLessThan(400);
  });
});

describe("packed pictures that fade out", () => {
  const S13 = [-1, -2, -3, -10, 0, 1, 2, 9], S0 = [-3, -6, -9, -15, 2, 5, 8, 14];
  it("keeps how see-through each pixel is", () => {
    const w = 32, h = 16, px = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) px.set([90, 120, 60, x < 8 ? 0 : x > 23 ? 255 : (x - 8) * 16], (y * w + x) * 4);
    const d = encodeWithCopies(px, w, h, true)[0].data;
    expect(d.length).toBe(w * h);
    let worst = 0;
    for (let by = 0, o = 0; by < h / 4; by++)
      for (let bx = 0; bx < w / 4; bx++, o += 16) {
        let bits = 0n;
        for (let k = 2; k < 8; k++) bits = (bits << 8n) | BigInt(d[o + k]);
        const t = (d[o + 1] & 15) === 13 ? S13 : S0;
        for (let p = 0; p < 16; p++) {
          const v = Math.max(0, Math.min(255, d[o] + t[Number((bits >> BigInt(45 - p * 3)) & 7n)] * (d[o + 1] >> 4)));
          const x = bx * 4 + (p >> 2), y = by * 4 + (p & 3);
          worst = Math.max(worst, Math.abs(v - px[(y * w + x) * 4 + 3]));
        }
      }
    expect(worst).toBeLessThanOrEqual(6);
  });
});
