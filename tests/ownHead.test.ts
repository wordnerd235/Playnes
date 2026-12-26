import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DEFAULT_LOOK, HAIR_STYLES } from "../src/avatar/look.ts";
import { joinPieces, piecesOf, readKit } from "../src/next/pilot.ts";

// First person hides the pilot's own head as one part (src/next/actor.ts): the hair, hat and glasses
// have to be in it, whichever joints they hang from (owner, 26 Dec 2026: "Avatars still show a bit of
// the head/hair when seated").
describe("the pilot's own head (Test3)", () => {
  const f = readFileSync("public-next/models/pilot-kit.glb"), kit = readKit(f.buffer.slice(f.byteOffset, f.byteOffset + f.byteLength) as never);
  const trianglesOf = (names: string[]) => names.reduce((s, n) => s + kit.j.accessors[kit.j.meshes.find((m) => m.name === n)!.primitives[0].indices].count, 0);
  for (const hairStyle of HAIR_STYLES)
    it(`is a part of its own, with ${hairStyle} hair`, () => {
      const names = piecesOf({ ...DEFAULT_LOOK, hairStyle, glasses: true }), g = joinPieces(kit, names, "_ROUND", null);
      const j = JSON.parse(new TextDecoder().decode(g.subarray(20, 20 + new DataView(g.buffer).getUint32(12, true))));
      const count = (n: string) => j.accessors[j.meshes.find((m: { name: string }) => m.name === n).primitives[0].indices].count;
      const body = names.filter((n) => ["jacket", "tee", "legs"].includes(n));
      expect(j.nodes.some((n: { name: string }) => n.name === "pilotHead")).toBe(true);
      expect(count("pilotBody")).toBe(trianglesOf(body));
      expect(count("pilotHead")).toBe(trianglesOf(names) - trianglesOf(body));
    });
});
