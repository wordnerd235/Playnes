// The small list of map pieces must say the same as the map library's own (3d-tiles-renderer).
import { Matrix4, PerspectiveCamera, Quaternion, Ray, Sphere, Vector3 } from "three";
import { TilesRenderer } from "3d-tiles-renderer";
import { describe, expect, it, vi } from "vitest";
import { keepListSmall, LeanBounds, type ListedTile } from "../src/engine/three/mapList.ts";

let seed = 7;
const rnd = (a = 1, b = -a) => b + ((seed = (seed * 16807) % 2147483647) / 2147483647) * (a - b);

const EARTH = new Vector3(1_330_000, -4_640_000, 4_150_000);
function box(size: number): number[] {
  const q = new Quaternion(rnd(), rnd(), rnd(), rnd()).normalize();
  const side = (x: number, y: number, z: number) => new Vector3(x, y, z).applyQuaternion(q).multiplyScalar(size * rnd(1, 0.05)).toArray();
  return [EARTH.x + rnd(3000), EARTH.y + rnd(3000), EARTH.z + rnd(3000), ...side(1, 0, 0), ...side(0, 1, 0), ...side(0, 0, 1)];
}
const tree = (depth = 0): ListedTile => ({
  geometricError: 100 / (depth + 1), boundingVolume: { box: box(1500 / (depth + 1)) },
  ...(depth === 0 ? { refine: "REPLACE" } : {}),
  ...(depth % 2 ? { content: { uri: depth === 3 ? "files/more.json?session=1" : "files/a.glb?session=1" } } : {}),
  children: depth < 3 ? [tree(depth + 1), tree(depth + 1)] : [],
}) as ListedTile;

function listed(small: boolean, root: ListedTile): ListedTile[] {
  const tiles = new TilesRenderer("https://example.com/root.json");
  if (small) keepListSmall(tiles);
  const out: ListedTile[] = [];
  const add = (t: ListedTile, parent: ListedTile | null) => {
    (tiles as unknown as { preprocessNode(t: ListedTile, d: string, p: ListedTile | null): void }).preprocessNode(t, "https://example.com/", parent);
    out.push(t);
    for (const c of t.children) add(c, t);
  };
  add(root, null);
  return out;
}

describe("the map's list, kept small", () => {
  seed = 7;
  const a = listed(false, tree());
  seed = 7;
  const b = listed(true, tree());
  const view = (i: number) => {
    const cam = new PerspectiveCamera(rnd(90, 25), 1.4, 1, 3000 + 60000 * (i % 2));
    cam.position.copy(EARTH).add(new Vector3(rnd(5000), rnd(5000), rnd(5000)));
    cam.lookAt(EARTH.x + rnd(3000), EARTH.y + rnd(3000), EARTH.z + rnd(3000));
    cam.updateMatrixWorld();
    return cam;
  };
  type Bounds = { distanceToPoint(p: Vector3): number; intersectsFrustum(f: unknown): boolean; intersectsRay(r: Ray): boolean; intersectRay(r: Ray, t: Vector3): Vector3 | null; getSphere(s: Sphere): void };
  const bounds = (t: ListedTile) => t.engineData!.boundingVolume as Bounds;

  it("knows the same about every piece", () => {
    expect(a.length).toBe(15);
    a.forEach((t, i) => {
      const u = b[i];
      const own = ({ renderer: _r, ...x }: Record<string, unknown>) => x;
      expect(own(u.internal!)).toEqual(own(t.internal!));
      const { unconditionallyRefine: _u, ...tr } = u.traversal as Record<string, unknown>;
      expect(tr).toEqual(t.traversal);
      expect(u.refine).toBe(t.refine);
      expect(u.parent === null).toBe(t.parent === null);
      expect(u.engineData!.transform.elements).toEqual(t.engineData!.transform.elements);
      expect(u.engineData!.transformInverse.elements).toEqual(t.engineData!.transformInverse.elements);
      expect(JSON.stringify(u)).toBe(JSON.stringify(t));
    });
    expect(b[1].engineData!.boundingVolume).toBeInstanceOf(LeanBounds);
  });

  it("gives the same distances, views, rays and sizes", async () => {
    const { ExtendedFrustum } = (await import("../node_modules/3d-tiles-renderer/src/three/renderer/math/ExtendedFrustum.js" as string)) as { ExtendedFrustum: new () => { setFromProjectionMatrix(m: Matrix4): void } };
    let seen = 0, hits = 0, n = 0;
    for (let i = 0; i < 400; i++) {
      const cam = view(i), f = new ExtendedFrustum();
      f.setFromProjectionMatrix(new Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
      const ray = new Ray(cam.position.clone(), cam.getWorldDirection(new Vector3()));
      a.forEach((t, k) => {
        const p = bounds(t), q = bounds(b[k]);
        n++;
        expect(q.distanceToPoint(cam.position)).toBeCloseTo(p.distanceToPoint(cam.position), 3);
        expect(q.intersectsFrustum(f)).toBe(p.intersectsFrustum(f));
        expect(q.intersectsRay(ray)).toBe(p.intersectsRay(ray));
        const h = p.intersectRay(ray, new Vector3()), g = q.intersectRay(ray, new Vector3());
        expect(g === null).toBe(h === null);
        if (h && g) expect(g.distanceTo(h)).toBeLessThan(0.01);
        seen += +p.intersectsFrustum(f);
        hits += +(h !== null);
      });
    }
    expect(seen / n).toBeGreaterThan(0.1);
    expect(seen / n).toBeLessThan(0.9);
    expect(hits).toBeGreaterThan(100);
    a.forEach((t, k) => {
      const s = new Sphere(), r = new Sphere();
      bounds(t).getSphere(s);
      bounds(b[k]).getSphere(r);
      expect(r.center.distanceTo(s.center)).toBeLessThan(0.01);
      expect(r.radius).toBeCloseTo(s.radius, 3);
    });
  });

  it("leaves unusual pieces to the library, and keeps the copyright line", () => {
    const tiles = new TilesRenderer("https://example.com/root.json"), usual = vi.spyOn(TilesRenderer.prototype as unknown as { preprocessNode(): void }, "preprocessNode");
    keepListSmall(tiles);
    const lib = tiles as unknown as { preprocessNode(t: ListedTile, d: string, p: ListedTile | null): void };
    const root = tree(3), moved = { ...tree(3), transform: new Matrix4().makeTranslation(5, 0, 0).toArray() };
    lib.preprocessNode(root, "", null);
    lib.preprocessNode(moved, "", root);
    expect(usual).toHaveBeenCalledTimes(2);
    expect(moved.engineData!.transform.elements[12]).toBe(5);
    lib.preprocessNode(tree(3), "", root);
    expect(usual).toHaveBeenCalledTimes(2);
    root.engineData!.metadata = { asset: { copyright: "Google" }, parser: {} } as never;
    (tiles as unknown as { dispatchEvent(e: object): void }).dispatchEvent({ type: "load-model", tile: root, scene: null });
    expect(root.engineData!.metadata).toEqual({ asset: { copyright: "Google" } });
    usual.mockRestore();
  });
});
