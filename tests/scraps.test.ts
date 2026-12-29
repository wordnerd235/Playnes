import { BufferAttribute, BufferGeometry, Group, Matrix4, Mesh } from "three";
import { describe, expect, it } from "vitest";
import { ScrapCleaner } from "../src/engine/three/scrapCleaner.ts";
import { ScrapFinder } from "../src/engine/three/scraps.ts";
import type { ToFinder } from "../src/engine/three/scrapWorker.ts";

type Tri = number[];
/** Hilly ground, `n` by `n` squares of `step` metres, from (x0, y0). */
function ground(x0: number, y0: number, n: number, step: number): Tri[] {
  const h = (x: number, y: number) => 6 * Math.sin(x / 40) + 5 * Math.cos(y / 30), out: Tri[] = [];
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const p = (a: number, b: number) => [x0 + a * step, y0 + b * step, h(x0 + a * step, y0 + b * step)];
    out.push([...p(i, j), ...p(i + 1, j), ...p(i + 1, j + 1)], [...p(i, j), ...p(i + 1, j + 1), ...p(i, j + 1)]);
  }
  return out;
}
/** A cone standing on its point. */
function cone(x: number, y: number, z: number, r: number, tall: number): Tri[] {
  return Array.from({ length: 6 }, (_, k) => {
    const a = (k * Math.PI) / 3, b = ((k + 1) * Math.PI) / 3;
    return [x, y, z, x + r * Math.cos(a), y + r * Math.sin(a), z + tall, x + r * Math.cos(b), y + r * Math.sin(b), z + tall];
  });
}
function block(x: number, y: number, z: number, w: number, d: number, tall: number): Tri[] {
  const c = [[0, 0], [w, 0], [w, d], [0, d]], out: Tri[] = [];
  for (let k = 0; k < 4; k++) {
    const [a, b] = [c[k], c[(k + 1) % 4]];
    out.push([x + a[0], y + a[1], z, x + b[0], y + b[1], z, x + b[0], y + b[1], z + tall], [x + a[0], y + a[1], z, x + b[0], y + b[1], z + tall, x + a[0], y + a[1], z + tall]);
  }
  out.push([x, y, z + tall, x + w, y, z + tall, x + w, y + d, z + tall], [x, y, z + tall, x + w, y + d, z + tall, x, y + d, z + tall]);
  return out;
}
const flatList = (t: Tri[]) => ({ xyz: Float32Array.from(t.flat()), index: Uint32Array.from({ length: t.length * 3 }, (_, i) => i) });

/** A pretend map at a height above the sea, with the helper's work done at once. */
function map(pieces: { err: number; tris: Tri[] }[], height = 500) {
  const visibleTiles = new Set<{ geometricError: number }>(), on: Record<string, (e: unknown) => void> = {}, meshes: Mesh[] = [];
  let out: { id: number; tris: number[] | null }[] = [];
  const finder = new ScrapFinder((id, tris) => out.push({ id, tris }));
  const worker = {
    postMessage(m: Required<ToFinder>) {
      for (const id of m.drop) finder.drop(id);
      for (const a of m.add) finder.add(a.piece, a.shown);
      for (const id of m.show) finder.show(id, true);
      for (const id of m.hide) finder.show(id, false);
    },
    terminate() {},
    onmessage: null as ((e: unknown) => void) | null,
  };
  const c = new ScrapCleaner({ visibleTiles, addEventListener: (n: string, f: never) => void (on[n] = f) } as never, () => worker as never);
  // (On the equator at 0 degrees: x is up, y is east, z is north.)
  const put = new Matrix4().set(0, 0, 1, 6_378_137 + height, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1);
  const place = ({ err, tris }: { err: number; tris: Tri[] }, shown = true) => {
    const { xyz, index } = flatList(tris), g = new BufferGeometry(), scene = new Group(), tile = { geometricError: err };
    g.setAttribute("position", new BufferAttribute(xyz, 3)).setIndex(new BufferAttribute(index, 1));
    const m = new Mesh(g);
    m.applyMatrix4(put);
    scene.add(m);
    meshes.push(m);
    if (shown) visibleTiles.add(tile);
    on["load-model"]({ scene, tile });
    return tile;
  };
  const tiles = pieces.map((p) => place(p)), add = (p: { err: number; tris: Tri[] }, shown = true) => (place(p, shown), meshes.length - 1);
  /** One frame. */
  const step = (t: number) => {
    c.look(t);
    finder.work(t);
    worker.onmessage!({ data: { out, waiting: finder.waiting } });
    out = [];
  };
  const run = () => { for (let t = 0; t < 20000; t += 100) step(t); };
  const left = (i: number) => { const a = meshes[i].geometry.index!.array; let n = 0; for (let t = 0; t < a.length; t += 3) if (a[t] !== a[t + 1]) n++; return n; };
  return { c, run, step, left, tiles, on, add, visibleTiles };
}

describe("scraps of ground in the sky (owner's laptop, 28 Dec 2026)", () => {
  const land = { err: 16, tris: ground(-200, -200, 20, 20) };
  it("takes out a cone that is a map piece of its own", () => {
    const m = map([land, { err: 16, tris: cone(0, 0, 50, 12, 25) }]);
    m.run();
    expect([m.left(0), m.left(1)]).toEqual([800, 0]);
  });
  it("takes out a loose part of a bigger piece, and nothing else of it", () => {
    const m = map([{ err: 16, tris: [...land.tris, ...cone(0, 0, 50, 12, 25), ...cone(60, 0, 5, 4, 8)] }]);
    m.run();
    expect(m.left(0)).toBe(806);
  });
  it("takes out a scrap cut in two by the edge between pieces", () => {
    const m = map([land, { err: 16, tris: cone(-8, 0, 60, 12, 25) }, { err: 16, tris: cone(8, 0, 60, 12, 25) }]);
    m.run();
    expect([m.left(1), m.left(2)]).toEqual([0, 0]);
  });
  it("takes out a strip cut over three pieces, with shreds that are hardly over their own piece's ground", () => {
    // (Owner's laptop, 29 Dec 2026, on Sharpest: 45, 27 and 12 triangles, 78 m over the wood.)
    const strip = (x0: number, x1: number): Tri[] => {
      const out: Tri[] = [];
      for (let x = x0; x < x1; x += 4) out.push([x, 0, 90, x + 4, 0, 90, x + 4, 8, 91], [x, 0, 90, x + 4, 8, 91, x, 8, 91]);
      return out;
    };
    const m = map([{ err: 16, tris: [...ground(-400, -200, 20, 20), ...strip(-20, 0)] }, { err: 16, tris: [...ground(8, -200, 10, 20), ...strip(0, 12)] }, { err: 16, tris: [...ground(8, 0, 10, 20), ...strip(12, 32)] }]);
    m.run();
    expect([m.left(0), m.left(1), m.left(2)]).toEqual([800, 200, 200]);
  });
  it("takes out a scrap of many triangles too, the moment it is drawn", () => {
    const slab = Array.from({ length: 80 }, (_, k) => cone((k % 10) * 5, Math.floor(k / 10) * 5, 60 + k / 4, 4, 9)).flat();
    const m = map([land, { err: 4, tris: slab }]);
    m.step(0);
    expect([m.left(0), m.left(1)]).toEqual([800, 0]);
  });
  it("leaves a big piece that is no clearer of the rest than the map may be wrong", () => {
    const hill = ground(-60, -60, 14, 9).map((t) => t.map((v, i) => (i % 3 === 2 ? v + 45 - Math.hypot(t[i - 2], t[i - 1]) / 4 : v)));
    const m = map([{ err: 64, tris: ground(-200, -200, 20, 20) }, { err: 32, tris: hill }]);
    m.run();
    expect([m.left(0), m.left(1)]).toEqual([800, 392]);
  });
  it("never shows a finer version of a scrap found before", () => {
    const m = map([land, { err: 8, tris: cone(0, 0, 50, 12, 25) }]);
    m.run();
    // The next level has it a little differently, once as a piece of its own and once in a bigger piece.
    const two = m.add({ err: 4, tris: [...cone(1, 2, 52, 11, 22), ...cone(-2, 1, 51, 10, 23)] }), ground2 = m.add({ err: 4, tris: cone(30, 0, 3, 12, 25) });
    // (Loaded, and not on the screen yet: out already.)
    const early = m.add({ err: 2, tris: cone(1, 1, 51, 11, 23) }, false);
    m.step(20100);
    expect([m.left(two), m.left(ground2), m.left(early)]).toEqual([0, 6, 0]);
  });
  it("leaves the top of a tower, whose storeys are pieces of their own", () => {
    const m = map([land, ...[0, 1, 2, 3, 4, 5].map((k) => ({ err: 2, tris: block(0, 0, k * 30 - 12, 30, 30, 30) }))]);
    m.run();
    expect([1, 2, 3, 4, 5, 6].map(m.left)).toEqual([10, 10, 10, 10, 10, 10]);
  });
  it("leaves a bridge, the ground itself, and everything near the sea", () => {
    const span = map([land, { err: 16, tris: block(-150, 0, 80, 300, 12, 4) }]);
    span.run();
    expect(span.left(1)).toBe(10);
    const alone = map([{ err: 16, tris: ground(-40, -40, 4, 20) }]);
    alone.run();
    expect(alone.left(0)).toBe(32);
    const crane = map([land, { err: 16, tris: cone(0, 0, 50, 12, 25) }], 20);
    crane.run();
    expect(crane.left(1)).toBe(6);
  });
  it("waits for the ground to arrive, and forgets pieces the map let go of", () => {
    const m = map([{ err: 16, tris: cone(0, 0, 50, 12, 25) }]);
    m.run();
    expect(m.left(0)).toBe(6);
    const n = map([land, { err: 16, tris: cone(0, 0, 50, 12, 25) }]);
    n.visibleTiles.delete(n.tiles[1]);
    n.on["dispose-model"]({ tile: n.tiles[1] });
    n.run();
    expect(n.left(1)).toBe(6);
  });
  it("asks again for a piece that comes back after a while off the screen", () => {
    const m = map([{ err: 16, tris: cone(0, 0, 50, 12, 25) }]);
    m.step(0);
    m.visibleTiles.delete(m.tiles[0]);
    for (let t = 100; t < 40_000; t += 500) m.step(t);
    m.add(land);
    m.visibleTiles.add(m.tiles[0]);
    for (let t = 40_000; t < 60_000; t += 100) m.step(t);
    expect([m.left(0), m.left(1)]).toEqual([0, 800]);
  });
  it("finds them all the same far from where it began", () => {
    const m = map([land, { err: 16, tris: cone(0, 0, 50, 12, 25) }]), f = new ScrapFinder(() => (n = n + 1));
    let n = 0;
    m.run();
    // Pieces 200 km apart along the equator, one after the other, given to the helper itself.
    for (let k = 0; k < 4; k++) {
      const a = (k * 200_000) / 6_378_137, R = 6_378_637, e = [-Math.sin(a), Math.cos(a), 0, 0, 0, 0, 1, 0, Math.cos(a), Math.sin(a), 0, 0, R * Math.cos(a), R * Math.sin(a), 0, 1];
      for (const [i, tris] of [land.tris, cone(0, 0, 50, 12, 25)].entries()) f.add({ id: k * 2 + i, err: 16, ...flatList(tris), scale: 1, at: e });
      f.work(k * 1000);
      expect(n).toBe(k + 1);
    }
  });
});
