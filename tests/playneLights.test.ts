// Test2's playne lights (src/engine/three/playneLights.ts): every model's navigation lights,
// strobes and beacon are found where they really are.
import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { lightKind, lightSpots, spotsFor, type LightKind, type LightSpot } from "../src/engine/three/playneLights.ts";
import { AIRCRAFT, NEW_AIRCRAFT } from "../src/data/aircraft.ts";

interface Gltf {
  nodes: { name?: string; mesh?: number; translation?: number[] }[];
  meshes: { primitives: { attributes: { POSITION: number }; material: number }[] }[];
  materials: { name: string }[];
  accessors: { bufferView: number; byteOffset?: number; count: number }[];
  bufferViews: { byteOffset?: number; byteStride?: number }[];
}

/** Each light found in a model file, by kind, in its node's own coordinates. */
function lightsIn(file: string): { kind: LightKind; material: string; node: string; spot: LightSpot }[] {
  const b = readFileSync(file);
  const jsonLen = b.readUInt32LE(12);
  const j = JSON.parse(b.subarray(20, 20 + jsonLen).toString()) as Gltf;
  const bin = b.subarray(20 + jsonLen + 8);
  const out: { kind: LightKind; material: string; node: string; spot: LightSpot }[] = [];
  for (const n of j.nodes) {
    if (n.mesh === undefined) continue;
    for (const p of j.meshes[n.mesh].primitives) {
      const material = j.materials[p.material].name;
      const kind = lightKind(material, n.name ?? "");
      if (!kind) continue;
      const a = j.accessors[p.attributes.POSITION];
      const v = j.bufferViews[a.bufferView];
      const start = (v.byteOffset ?? 0) + (a.byteOffset ?? 0);
      const stride = v.byteStride ?? 12;
      const pos = new Float32Array(a.count * 3);
      for (let i = 0; i < a.count; i++) for (let k = 0; k < 3; k++) pos[i * 3 + k] = bin.readFloatLE(start + i * stride + k * 4);
      for (const spot of spotsFor(kind, pos)) out.push({ kind, material, node: n.name ?? "", spot });
    }
  }
  return out;
}

describe("playne lights", () => {
  it("groups the vertices of separate spheres, and skips long stripes", () => {
    const sphere = (x: number, y: number, z: number) => Array.from({ length: 20 }, (_, i) => [x + 0.04 * Math.cos(i), y + 0.04 * Math.sin(i), z + 0.02 * Math.cos(i * 2)]).flat();
    const stripe = Array.from({ length: 40 }, (_, i) => [0, 2, -5 + i * 0.25]).flat();
    const spots = lightSpots([...sphere(5, 1, 0), ...sphere(-5, 1, 0), ...stripe]);
    expect(spots).toHaveLength(2);
    expect(spots[0].x).toBeCloseTo(5, 1);
    expect(spots[1].x).toBeCloseTo(-5, 1);
    expect(lightKind("navRed", "beacon")).toBe("beacon");
    expect(lightKind("white", "strobe")).toBe("strobe");
    expect(lightKind("white", "body")).toBeNull();
    expect(lightKind("navGreen", "body")).toBe("nav");
  });

  const files = readdirSync("public/models").filter((f) => AIRCRAFT.some((a) => `${a.id}.glb` === f));
  // (The newest playnes have only Test3's models.)
  it("covers every playne", () => expect(files.length).toBe(AIRCRAFT.filter((a) => !NEW_AIRCRAFT.includes(a)).length));

  for (const f of files) {
    const ac = AIRCRAFT.find((a) => `${a.id}.glb` === f)!;
    it(`${ac.id}: red light on the left wingtip, green on the right, a beacon or strobe`, () => {
      const L = lightsIn(`public/models/${f}`);
      const nav = L.filter((l) => l.kind === "nav");
      const red = nav.filter((l) => l.material === "navRed");
      const green = nav.filter((l) => l.material === "navGreen");
      // One of each: nothing in the cockpit.
      expect(red.length).toBe(1);
      expect(green.length).toBe(1);
      // Model x points to the left. The outermost lights sit at the wingtips (the Chinook's
      // on the sides of its body).
      const redX = Math.max(...red.map((l) => l.spot.x));
      const greenX = Math.min(...green.map((l) => l.spot.x));
      expect(redX).toBeCloseTo(-greenX, 1);
      if (ac.id !== "ch47") expect(redX * 2).toBeGreaterThan(ac.shape.span * 0.85);
      const blink = L.filter((l) => l.kind !== "nav");
      expect(blink.length).toBeGreaterThanOrEqual(1);
      // Wingtip strobes come in pairs.
      const strobes = L.filter((l) => l.kind === "strobe");
      if (strobes.length > 1) expect(strobes.length).toBe(2);
    });
  }
});
