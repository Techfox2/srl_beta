/** Draws the home-screen icons into public/ and the one of the iPhone app. Run after changing the mark: node tools/icons.mjs */
import { createRequire } from "node:module"; import { mkdirSync } from "node:fs";
const { chromium } = createRequire("/opt/")("playwright"); mkdirSync("public/icons", { recursive: true }); const b = await chromium.launch(), p = await b.newPage();
/** `pad` keeps the mark inside the circle some launchers cut out. */
const mark = (pad) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="100%" height="100%"><rect width="100" height="100" fill="#0b0c12"/><g fill="none" stroke-width="10.5" transform="translate(${pad} ${pad}) scale(${1 - pad / 50})"><path d="M-40 22C24 22 40 40 140 40" stroke="#fcf551"/><path d="M-40 43C24 43 40 57 140 57" stroke="#75e8f1"/><path d="M-40 64C24 64 40 74 140 74" stroke="#d35faa"/></g></svg>`;
for (const [n, size, pad] of [["192", 192, 0], ["512", 512, 0], ["maskable", 512, 9], ["apple", 180, 0], ["app", 1024, 0]]) { await p.setViewportSize({ width: size, height: size }); await p.setContent(`<style>/* Not on everything, or the text of this style shows up in the picture. */ body{margin:0}svg{display:block}</style>${mark(pad)}`); await p.screenshot({ path: n === "app" ? "app/ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png" : `public/icons/${n}.png` }); }
await b.close();
