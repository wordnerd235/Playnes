import { describe, expect, it } from "vitest";
import { encodeWithCopies } from "../src/engine/three/etc.ts";
import { encodeS3tc } from "../src/engine/three/s3tc.ts";

/** What a graphics chip makes of it (written from the format's own description). */
function decode(d: Uint8Array, w: number, h: number, alpha = false): Uint8Array {
  const out = new Uint8Array(w * h * 4), size = alpha ? 16 : 8;
  for (let by = 0, o = 0; by < h / 4; by++)
    for (let bx = 0; bx < w / 4; bx++, o += size) {
      const c = o + (alpha ? 8 : 0), a = d[c] | (d[c + 1] << 8), b = d[c + 2] | (d[c + 3] << 8);
      const rgb = (v: number) => [((v >> 11) * 255) / 31, (((v >> 5) & 63) * 255) / 63, ((v & 31) * 255) / 31];
      const A = rgb(a), B = rgb(b), four = alpha || a > b;
      const mix = (k: number) => A.map((v, i) => v + (B[i] - v) * k);
      const pal = four ? [A, B, mix(1 / 3), mix(2 / 3)] : [A, B, mix(1 / 2), [0, 0, 0]];
      const a0 = d[o], a1 = d[o + 1];
      for (let i = 0; i < 16; i++) {
        const x = bx * 4 + (i & 3), y = by * 4 + (i >> 2), p = (d[c + 4 + (i >> 2)] >> ((i & 3) * 2)) & 3;
        let see = 255;
        if (alpha) {
          let code = 0;
          for (let k = 0; k < 3; k++) code |= ((d[o + 2 + ((i * 3 + k) >> 3)] >> ((i * 3 + k) & 7)) & 1) << k;
          see = code === 0 ? a0 : code === 1 ? a1 : a0 > a1 ? ((8 - code) * a0 + (code - 1) * a1) / 7 : code < 6 ? ((6 - code) * a0 + (code - 1) * a1) / 5 : code === 6 ? 0 : 255;
        }
        out.set([...pal[p].map(Math.round), Math.round(see)], (y * w + x) * 4);
      }
    }
  return out;
}
const psnr = (a: Uint8Array, b: Uint8Array, channels = [0, 1, 2]) => {
  let e = 0, n = 0;
  for (let i = 0; i < a.length; i++) if (channels.includes(i % 4)) (e += (a[i] - b[i]) ** 2), n++;
  return 10 * Math.log10(255 ** 2 / (e / n || 1e-9));
};
function picture(w: number, h: number, f: (x: number, y: number) => number[]): Uint8Array {
  const p = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) p.set([...f(x, y), 255].slice(0, 4), (y * w + x) * 4);
  return p;
}

describe("map pictures packed for Windows computers", () => {
  it("keeps a smooth picture and one with streets and roofs", () => {
    const smooth = picture(64, 64, (x, y) => [40 + x, 90 + y, 120]);
    expect(psnr(smooth, decode(encodeS3tc(smooth, 64, 64), 64, 64))).toBeGreaterThan(38);
    const city = picture(64, 64, (x, y) => (x % 16 < 3 || y % 13 < 3 ? [90, 90, 95] : [150 + ((x * 7 + y * 13) % 40), 120, 90 + ((x >> 4) * 20)]));
    expect(psnr(city, decode(encodeS3tc(city, 64, 64), 64, 64))).toBeGreaterThan(28);
  });
  it("keeps dark water even: no patches", () => {
    const water = picture(64, 64, (x, y) => [38 + x / 16, 41 + y / 20, 33 + (x + y) / 40].map(Math.round));
    expect(psnr(water, decode(encodeS3tc(water, 64, 64), 64, 64))).toBeGreaterThan(44);
  });
  it("packs every grey, black, white and single colours closely", () => {
    for (let v = 0; v < 256; v += 5) {
      const p = picture(4, 4, () => [v, v, v]), d = decode(encodeS3tc(p, 4, 4), 4, 4);
      for (let c = 0; c < 3; c++) expect(Math.abs(d[c] - v)).toBeLessThanOrEqual(2);
    }
    const p = picture(8, 8, () => [200, 30, 60]), d = decode(encodeS3tc(p, 8, 8), 8, 8);
    expect(psnr(p, d)).toBeGreaterThan(40);
  });
  it("keeps how see-through each pixel is", () => {
    const p = picture(32, 32, (x, y) => [100, 120, 80, Math.min(255, x * 8 + y)]), d = decode(encodeS3tc(p, 32, 32, true), 32, 32, true);
    expect(psnr(p, d, [3])).toBeGreaterThan(38);
    expect(psnr(p, d)).toBeGreaterThan(38);
  });
  it("makes every smaller copy, down to one pixel, at an eighth of the size", () => {
    const p = picture(64, 32, (x, y) => [x, y, 0]), l = encodeWithCopies(p, 64, 32, false, "s3tc");
    expect(l.map((q) => [q.width, q.height])).toEqual([[64, 32], [32, 16], [16, 8], [8, 4], [4, 2], [2, 1], [1, 1]]);
    expect(l[0].data.length * 8).toBe(p.length);
    expect(l.at(-1)!.data.length).toBe(8);
  });
});
