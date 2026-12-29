import { expect, it } from "vitest";
import { chipName } from "../src/engine/three/gpuClock.ts";

it("shortens the graphics chip's name for the performance numbers", () => {
  expect(chipName("ANGLE (Intel, Intel(R) Iris(R) Xe Graphics (0x000046A6) Direct3D11 vs_5_0 ps_5_0, D3D11)")).toBe("Intel Iris Xe Graphics");
  expect(chipName("ANGLE (NVIDIA, NVIDIA GeForce RTX 4060 Laptop GPU (0x000028E0) Direct3D11 vs_5_0 ps_5_0, D3D11)")).toBe("NVIDIA GeForce RTX 4060 Laptop GPU");
  expect(chipName("Apple GPU")).toBe("Apple GPU");
});
