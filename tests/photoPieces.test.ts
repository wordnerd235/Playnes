// The photo map in pieces: heights and trees across piece borders, loading, and the map host's packs.
import { describe, expect, it, vi } from "vitest";
import { HeightGrid, Pieces, PieceShelf } from "../src/world/photoPieces.ts";
import maps, { packOf } from "../maps-host/src/index.ts";

const Z = 11, N = 2 ** Z;
const lonOf = (x: number) => (x / N) * 360 - 180;
const latOf = (y: number) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / N))) * 180) / Math.PI;
const step = 0.01;
const truth = (row: number, col: number) => 100 + row * 3 - col * 2;
/** A grid of whole steps from (60 N, 100 W), cut to a box with a margin of one. */
function grid(w: number, s: number, e: number, n: number, k = 1): ArrayBuffer {
  const d = step * k;
  const c0 = Math.floor((w + 100) / d) - 1, c1 = Math.floor((e + 100) / d) + 3, r0 = Math.floor((60 - n) / d) - 1, r1 = Math.floor((60 - s) / d) + 3;
  const W = c1 - c0, H = r1 - r0, b = new ArrayBuffer(48 + W * H * 2), v = new DataView(b);
  [-100 + c0 * d, 60 - r0 * d, d, d].forEach((x, i) => v.setFloat64(i * 8, x, true));
  v.setInt32(32, W, true);
  v.setInt32(36, H, true);
  for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) v.setInt16(48 + (r * W + c) * 2, truth((r0 + r) * k, (c0 + c) * k) - (c ? truth((r0 + r) * k, (c0 + c - 1) * k) : 0), true);
  return b;
}
function trees(w: number, s: number, e: number, n: number, quarters = false): ArrayBuffer {
  const W = 9, H = 16, P = quarters ? 72 : 18, b = new ArrayBuffer(48 + 16 + P + W * H), v = new DataView(b), dx = (e - w) / W, dy = (n - s) / H;
  [w, n, dx, dy].forEach((x, i) => v.setFloat64(i * 8, x, true));
  [W, H, 1].forEach((x, i) => v.setInt32(32 + i * 4, x, true));
  [((w + e) / 2) * 1e6, ((s + n) / 2) * 1e6, 20, 150].forEach((x, i) => v.setInt32(48 + i * 4, x, true));
  const i = 3 * W + 4; // (row 3, column 4)
  const j = quarters ? 7 * 2 * W + 8 : i; // (of its quarters, only the south west one)
  v.setInt32(44, quarters ? 1 : 0, true);
  v.setUint8(64 + (j >> 3), 128 >> (j & 7));
  v.setUint8(64 + P + i, 17);
  return b;
}
const X: [number, number] = [519, 520], Y: [number, number] = [838, 839];
const box = (k: string) => {
  const [x, y] = k.split("_").map(Number);
  return [lonOf(x), latOf(y + 1), lonOf(x + 1), latOf(y)] as const;
};
function area(fail = false, treeDir?: string) {
  const asked: string[] = [];
  const p = new Pieces({ z: Z, x: X, y: Y, ends: {}, trees: treeDir }, new HeightGrid(grid(lonOf(519), latOf(840), lonOf(521), latOf(838), 8)), async (f) => {
    asked.push(f);
    if (fail) throw new Error("no");
    const [, kind, k] = /^(\w)\/(\w+)\.gz$/.exec(f)!;
    return kind === "h" ? grid(...box(k)) : trees(...box(k), kind === "q");
  });
  return { p, asked };
}
const wait = () => new Promise((r) => setTimeout(r, 0));

describe("photo map in pieces", () => {
  it("waits for a piece's exact heights, for small map squares only", async () => {
    const { p, asked } = area();
    expect(p.ready(10, 259, 419)).toBe(true);
    expect(p.ready(13, 519 * 4 + 1, 838 * 4)).toBe(false);
    expect(p.ready(13, 5, 5)).toBe(true); // (outside the area)
    await wait();
    expect(asked).toEqual(["h/519_838.gz"]);
    expect(p.ready(13, 519 * 4 + 1, 838 * 4)).toBe(true);
  });
  it("has the same height either side of a border, and a fair one before the piece comes", async () => {
    const { p } = area();
    const lon = lonOf(520), lat = (latOf(838) + latOf(839)) / 2;
    const real = 100 + ((60 - lat) / step) * 3 - ((lon + 100) / step) * 2;
    expect(p.height(lat, lon)).toBeCloseTo(real, 3);
    for (const x of X) for (const y of Y) p.ready(Z, x, y);
    await wait();
    for (const d of [-1e-7, 0, 1e-7]) expect(p.height(lat, lon + d)).toBeCloseTo(real, 1);
  });
  it("gets the trees and tall buildings round the playne", async () => {
    const { p, asked } = area();
    const [w, s, e, n] = box("519_838");
    p.near({ lat: (s + n) / 2, lon: (w + e) / 2 });
    await wait();
    expect(asked).toEqual(["t/519_838.gz"]);
    expect(p.tree(n - ((n - s) * 3.5) / 16, w + ((e - w) * 4.5) / 9)).toBe(17);
    expect(p.tree(n - ((n - s) * 4.5) / 16, w + ((e - w) * 4.5) / 9)).toBe(null);
    expect([...p.tall()][0].top[0]).toBe(150);
  });
  it("knows trees by quarter squares, so that roads stay clear", async () => {
    const { p, asked } = area(false, "q");
    const [w, s, e, n] = box("519_838"), at = (y: number, x: number) => p.tree(n - ((n - s) * y) / 16, w + ((e - w) * x) / 9);
    p.near({ lat: (s + n) / 2, lon: (w + e) / 2 });
    await wait();
    expect(asked).toEqual(["q/519_838.gz"]);
    expect([at(3.75, 4.25), at(3.25, 4.25), at(3.75, 4.75), at(3.25, 4.75), at(3.75, 3.75)]).toEqual([17, null, null, null, null]);
  });
  it("goes on with the rough heights when a piece can't be had", async () => {
    let now = 0;
    const s = new PieceShelf(async () => Promise.reject(new Error("no")), 3, undefined, () => now);
    for (let i = 0; i < 3; i++) {
      expect(s.want("a")).toBe("coming");
      await wait();
      now += 5000;
    }
    expect(s.want("a")).toBe("failed");
  });
  it("lets go of the longest unused", async () => {
    const s = new PieceShelf(async (k: string) => k, 2);
    for (const k of ["a", "b"]) s.want(k);
    await wait();
    s.get("a");
    s.want("c");
    await wait();
    expect([...s.values()]).toEqual(["a", "c"]);
  });
});

describe("map host", () => {
  it("knows which pack a photo is in", () => {
    expect(packOf("areas/MOB1/img/13/2077/3353.webp")).toEqual(["areas/MOB1/img/519_838.pack", "13/2077/3353"]);
    expect(packOf("areas/MOB1/img/10/259/419.webp")).toBe(null);
    expect(packOf("areas/MOB1/b/L2_0_0.glb")).toBe(null);
  });
  it("hands out single photos, and nothing outside the areas", async () => {
    const js = JSON.stringify({ "13/2077/3353": [2, 3] }), b = new Uint8Array(4 + js.length + 6);
    new DataView(b.buffer).setUint32(0, js.length, true);
    b.set(new TextEncoder().encode(js), 4);
    b.set([9, 9, 1, 2, 3, 9], 4 + js.length);
    const get = vi.fn(async (k: string, o?: { range: { offset: number; length: number } }) => {
      if (k !== "areas/MOB1/img/519_838.pack") return null;
      const part = o ? b.slice(o.range.offset, o.range.offset + o.range.length) : b;
      return { body: part, arrayBuffer: async () => part.buffer };
    });
    const ask = (u: string) => maps.fetch(new Request(`https://m/${u}`), { AREAS: { get }, MAPS: { get: async () => null } } as never);
    const r = await ask("areas/MOB1/img/13/2077/3353.webp");
    expect([...new Uint8Array(await r.arrayBuffer())]).toEqual([1, 2, 3]);
    expect(r.headers.get("content-type")).toBe("image/webp");
    expect((await ask("areas/MOB1/img/13/2077/3354.webp")).status).toBe(404);
    expect((await ask("areas/MOB1/img/519_838.pack")).status).toBe(404);
    get.mockClear();
    expect((await ask("build/us-z12/pack-0001.tar")).status).toBe(404);
    expect(get).not.toHaveBeenCalled();
  });
});
