import { expect, it } from "vitest";
import { sizeFor } from "../src/ui/pageSize.ts";

it("buttons and text: smaller on phones by itself, as picked otherwise", () => {
  expect(sizeFor(undefined, "phone", false)).toBe(0.75);
  expect(sizeFor(0, "tablet", false)).toBe(1);
  expect(sizeFor(0, "phone", true)).toBe(1); // (Safari's page zoom is on already)
  expect(sizeFor(1, "phone", false)).toBe(1);
  expect(sizeFor(0.6, "tablet", false)).toBe(0.6);
  expect(sizeFor(0.1, "phone", false)).toBe(0.5);
});
