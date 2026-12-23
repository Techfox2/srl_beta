import { readdirSync, readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { MAPS, PHOTOS } from "../src/client/game/credits.ts";

const OURS = ["ad", "laptop"], sheet = readFileSync("CREDITS.md", "utf8"), files = readdirSync("src/client/assets/feed").filter((f) => f.endsWith(".webp")).map((f) => f.replace(".webp", ""));
it("every photo on the phone names its photographer, in the game and in CREDITS.md", () => {
  for (const f of files.filter((x) => !OURS.includes(x))) { const p = PHOTOS.find((x) => x[0] === f); expect(p, f).toBeDefined(); expect(sheet).toContain(`| \`${f}.webp\` | ${p![1]} | ${p![2]} | ${p![3]} |`); expect(p![3]).toMatch(/^https:\/\/www\.flickr\.com\/photos\//); }
  expect(PHOTOS.length).toBe(files.filter((x) => !OURS.includes(x)).length);
});

it("the maps behind the real circuits are credited in the game, in CREDITS.md and in the file itself", () => {
  const said = MAPS.map((m) => m[1]).join(" "); for (const who of ["© OpenStreetMap contributors", "Overture Maps Foundation", "Microsoft ML Buildings", "Google Open Buildings", "Esri Community Maps", "© ESA WorldCover project", "Copernicus", "Environment Agency", "Geoscience Australia", "U.S. Geological Survey", "Qian Shi"]) { expect(said, who).toContain(who); expect(sheet, who).toContain(who); }
  for (const [, , url] of MAPS) expect(sheet).toContain(url); expect(readFileSync("src/sim/real.data.ts", "utf8")).toMatch(/OpenStreetMap contributors[\s\S]*Open Database License 1\.0/);
});
