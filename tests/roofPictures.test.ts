import { BufferAttribute, BufferGeometry, Group, Mesh, MeshBasicMaterial } from "three";
import { describe, expect, it } from "vitest";
import { joinParts } from "../src/engine/three/roofPictures.ts";

const part = (x: number, colour: number[] | null, uv: boolean) => {
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array([x, 0, 0, x + 1, 0, 0, x, 1, 0]), 3));
  if (colour) g.setAttribute("color", new BufferAttribute(new Uint8Array([...colour, ...colour, ...colour]), 3, true));
  if (uv) g.setAttribute("uv", new BufferAttribute(new Float32Array([0, 0, 2.5, 0, 0, 1]), 2));
  g.setIndex([0, 1, 2]);
  return new Mesh(g, new MeshBasicMaterial());
};

describe("a block of buildings joined into one", () => {
  it("keeps every corner's place, colour and picture", () => {
    const root = new Group(), moved = part(10, null, true), a = part(0, [200, 100, 50], false);
    moved.position.set(0, 0, 5);
    root.position.set(1000, 0, 0); // (the block's own place stays on the block)
    root.add(a, moved);
    const g = joinParts(root, [a, moved], [65535, 300]);
    expect([...g.getAttribute("position").array]).toEqual([0, 0, 0, 1, 0, 0, 0, 1, 0, 10, 0, 5, 11, 0, 5, 10, 1, 5]);
    expect([...g.index!.array]).toEqual([0, 1, 2, 3, 4, 5]);
    expect([...g.getAttribute("layer").array]).toEqual([65535, 65535, 65535, 300, 300, 300]);
    expect([...g.getAttribute("tint").array].slice(8, 16)).toEqual([200, 100, 50, 255, 255, 255, 255, 255]);
    expect([...g.getAttribute("roofUv").array].slice(6)).toEqual([0, 0, 2.5, 0, 0, 1]);
  });
});
