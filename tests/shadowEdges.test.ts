import { ShaderChunk } from "three";
import { expect, it } from "vitest";
import { steadyShadowEdges } from "../src/engine/three/look.ts";

it("shadow edges don't depend on where on the screen they are (owner, 28 Dec 2026: flicker while moving)", () => {
  // (look.ts has already put its own readings in.)
  const code = ShaderChunk.shadowmap_pars_fragment, i = code.indexOf("float getShadow( sampler2DShadow"), fn = code.slice(i, code.indexOf("return mix", i));
  expect(i).toBeGreaterThan(0);
  expect(fn).not.toContain("gl_FragCoord");
  expect(fn).toContain("16.0");
  expect(fn.split("{").length).toBe(fn.split("}").length + 1);
  expect(steadyShadowEdges("something else")).toBe("something else");
});
