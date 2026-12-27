/** Draws the home-screen icons into public/ and the one of the iPhone app. Run after tools/logo.py: node tools/icons.mjs */
import { createRequire } from "node:module"; import { mkdirSync, readFileSync } from "node:fs";
const { chromium } = createRequire("/opt/")("playwright"); mkdirSync("public/icons", { recursive: true }); const b = await chromium.launch(), p = await b.newPage();
/** The logo from tools/logo.py with the stripes running out of the picture on both sides, as in the opening. `pad` keeps the letters inside the circle some launchers cut out. */
const logo = readFileSync("src/client/assets/logo.svg", "utf8"), lines = logo.match(/<g .*<\/g>/s)[0].replace(/ clip-path="[^"]*"/, ""), letters = logo.match(/<path fill="#f3f0ea"[^>]*>/)[0];
const mark = (pad) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-243 - pad} ${-280 - pad} ${546 + 2 * pad} ${546 + 2 * pad}" width="100%" height="100%"><rect x="-999" y="-999" width="1999" height="1999" fill="#0b0c12"/>${lines}${letters}</svg>`;
for (const [n, size, pad] of [["192", 192, 0], ["512", 512, 0], ["maskable", 512, 90], ["apple", 180, 0], ["app", 1024, 0]]) { await p.setViewportSize({ width: size, height: size }); await p.setContent(`<style>/* Not on everything, or the text of this style shows up in the picture. */ body{margin:0}svg{display:block}</style>${mark(pad)}`); await p.screenshot({ path: n === "app" ? "app/ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png" : `public/icons/${n}.png` }); }
await b.close();
