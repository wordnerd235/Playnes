// Playnes flown before are given back (24 Dec 2026: each one flown stayed on the graphics chip until the page was
// reloaded, and an iPad takes the graphics away from a page that holds too much).
import { BufferAttribute, BufferGeometry, Mesh, MeshStandardMaterial, Object3D, Texture } from "three";
import { describe, expect, it } from "vitest";
import { ModelStore, picturesOf, sendOnce } from "../src/engine/three/modelStore.ts";

interface Pic { width: number; height: number; closed: number; close(): void }
const pic = (n: number): Pic => ({ width: n, height: n, closed: 0, close() { this.closed++; } });

function setup() {
  const used = new Set<string>(), log: string[] = [], pics = new Map<string, Pic>();
  const store = new ModelStore(async (url) => {
    log.push(`read ${url}`);
    const o = new Object3D(), t = new Texture(), image = pic(url.startsWith("small") ? 64 : 2048), g = new BufferGeometry();
    t.source.data = image;
    pics.set(url, image);
    t.addEventListener("dispose", () => log.push(`picture ${url}`));
    g.addEventListener("dispose", () => log.push(`shape ${url}`));
    o.add(new Mesh(g, new MeshStandardMaterial({ map: t })));
    return o;
  }, (u) => used.has(u));
  const fly = async (url: string) => { await store.take(url, () => used.add(url)); };
  const leave = (url: string) => { used.delete(url); store.tidy(); };
  return { store, used, log, pics, fly, leave };
}
const settle = () => new Promise((r) => setTimeout(r, 0));

describe("playne files", () => {
  it("keeps the last playne for flying it again, and gives it back once another is flown", async () => {
    const { store, log, pics, fly, leave } = setup();
    await fly("small-shadow");
    await fly("a");
    leave("a");
    await fly("a");
    await settle();
    expect(log.filter((l) => l === "read a").length).toBe(1);
    leave("a");
    await fly("b");
    await settle();
    expect(log).toContain("picture a");
    expect(log).toContain("shape a");
    expect(pics.get("a")!.closed).toBe(1);
    expect(store.count).toBe(2); // the shadow and b
  });
  it("never gives back one that is in use (a friend's), whichever order they come and go", async () => {
    const { log, fly, leave } = setup();
    await fly("a");
    await fly("b");
    await settle();
    expect(log.some((l) => l.startsWith("picture"))).toBe(false);
    leave("b");
    await settle();
    expect(log).not.toContain("picture a");
    leave("a");
    await settle();
    expect(log).toContain("picture a");
    expect(log).not.toContain("picture b");
  });
  it("gives back playnes without pictures too (Test2's)", async () => {
    const used = new Set<string>(), store = new ModelStore(async () => {
      const g = new BufferGeometry();
      g.setAttribute("position", new BufferAttribute(new Float32Array(3 * 40_000), 3));
      return new Object3D().add(new Mesh(g, new MeshStandardMaterial()));
    }, (u) => used.has(u));
    for (const p of ["a", "b", "c"]) {
      await store.take(p, () => used.add(p));
      used.delete(p);
      store.tidy();
    }
    expect(store.count).toBe(1);
  });
  it("doesn't pile up over many flights", async () => {
    const { store, fly, leave } = setup();
    for (const p of ["a", "b", "c", "d", "e", "a", "b"]) {
      await fly(p);
      leave(p);
    }
    expect(store.count).toBe(1);
  });
  it("closes an opened picture once every texture made from it has been sent", () => {
    const image = pic(8), a = new Texture(), o = new Object3D();
    a.source.data = image;
    const b = a.clone();
    o.add(new Mesh(new BufferGeometry(), new MeshStandardMaterial({ map: a, roughnessMap: b })));
    expect(picturesOf(o).size).toBe(2);
    sendOnce(o);
    a.onUpdate!(a);
    expect(image.closed).toBe(0);
    b.onUpdate!(b);
    expect(image.closed).toBe(1);
    expect(a.source.data).toBe(null);
  });
});
