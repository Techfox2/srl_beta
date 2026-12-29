/** Naming the graphics chip, and telling the small one from the strong one. */
import { expect, it } from "vitest";
import { advice, judge, plain } from "../src/client/chip.ts";
it.each([
  ["ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Laptop GPU (0x00002520) Direct3D11 vs_5_0 ps_5_0, D3D11)", "NVIDIA GeForce RTX 3060 Laptop GPU", "fine"],
  ["ANGLE (Intel, Intel(R) Iris(R) Xe Graphics (0x00009A49) Direct3D11 vs_5_0 ps_5_0, D3D11)", "Intel Iris Xe Graphics", "small"],
  ["ANGLE (Intel, Intel(R) UHD Graphics 630 (0x00003E9B) Direct3D11 vs_5_0 ps_5_0, D3D11)", "Intel UHD Graphics 630", "small"],
  ["ANGLE (Intel, Intel(R) Arc(TM) A770 Graphics (0x000056A0) Direct3D11 vs_5_0 ps_5_0, D3D11)", "Intel Arc A770 Graphics", "fine"],
  ["ANGLE (AMD, AMD Radeon(TM) Graphics (0x00001638) Direct3D11 vs_5_0 ps_5_0, D3D11)", "AMD Radeon Graphics", "small"],
  ["ANGLE (AMD, AMD Radeon 780M Graphics (0x000015BF) Direct3D11 vs_5_0 ps_5_0, D3D11)", "AMD Radeon 780M Graphics", "small"],
  ["ANGLE (AMD, AMD Radeon RX 6700 XT (0x000073DF) Direct3D11 vs_5_0 ps_5_0, D3D11)", "AMD Radeon RX 6700 XT", "fine"],
  ["ANGLE (Apple, ANGLE Metal Renderer: Apple M2, Unspecified Version)", "Apple M2", "fine"],
  ["ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)", null, "none"],
  ["ANGLE (Microsoft, Microsoft Basic Render Driver (0x0000008C) Direct3D11 vs_5_0 ps_5_0, D3D11)", "Microsoft Basic Render Driver", "none"], ["", "", "fine"],
])("%s", (raw, name, chip) => { if (name !== null) expect(plain(raw)).toBe(name); expect(judge(raw)).toBe(chip); });
it("has advice only where there is something to do", () => { expect(advice("fine")).toBe(""); expect(advice("none")).toMatch(/hardware acceleration/); expect(advice("small")).toMatch(/High performance/); });
