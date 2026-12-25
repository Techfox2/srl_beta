/**
 * The pictures behind "Tonight": the cars of a series at every circuit it goes to, taken by the game itself. Needs the development server.
 * Usage: node tools/postcards.mjs <python with Pillow> [track or track/car ...]
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
const { chromium } = createRequire("/opt/")("playwright"), { STAGES } = await import("../src/sim/career.ts"), [py, ...only] = process.argv.slice(2), dir = process.env.KEEP ?? mkdtempSync(join(tmpdir(), "cards-")), out = "src/client/assets/circuits";
/** Where the leader is, metres past the line, and the camera: see `card` in devrace.ts. */
const VIEW = {
  "proving-oval": [30, "38,1,1.7,17,1.6"], "dustvale-bowl": [62, "38,1,1.7,17,1.6"], "brinecliff-speedway": [150, "38,1,2.4,17,1.6"], "fernhallow-park": [34, "34,-1,1.5,15,1.2,3,0.1"], "larkmoor-superspeedway": [34, "42,1,2,17,1.6"],
  "port-vellamy": [70, "36,-1,1.8,17,1.5"], "copperbeck-ridge": [30, "28,1,0.7,20,2.2,3,0.14"], "halden-docks": [26, "36,1,1.7,17,1.5"], "nordlys-ring": [36, "28,1,0.7,20,2.2,3,0.14"],
  // The places of the last series are shown where one sees what is special about them.
  "seven-isles": [3935, "42,1,3,40,5,3,-0.02"], ljosfjord: [4560, "40,-1,3,44,9,3,0.2"], "nightfall-run": [4250, "42,-1,3,40,6,3,0.14"], "cinder-rim": [3560, "44,-1,4.5,40,1.5,3,0.12"], "glass-deep": [1560, "36,1,2.2,42,4,3,0.1"], "skyway-nine": [2080, "44,-1,2.6,38,6,3,0.12"], frostspan: [1830, "46,1,2.4,36,6,3,0.12"],
};
/** For the real circuits: from the side without the pits. */
const { getTrack } = await import("../src/sim/catalog.ts"), usual = (id) => { const t = getTrack(id), away = t.pit?.side === 1 ? -1 : 1; return t.spec.kind === "oval" || t.bowl[18] ? [34, `40,${away},1.8,17,1.6`] : [36, `34,${away},1.6,16,1.3,3,0.1`]; };
const jobs = [...new Map(STAGES.flatMap((s) => s.rounds).map((r) => [`${r.track}-${r.car}`, r])).values()].filter((r) => !only.length || only.includes(r.track) || only.includes(`${r.track}/${r.car}`));
const b = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] }); mkdirSync(out, { recursive: true }); mkdirSync(dir, { recursive: true }); const made = [];
const worker = async () => {
  for (;;) {
    const r = jobs.shift(); if (!r) return; const [to, card] = VIEW[r.track] ?? usual(r.track), name = `${r.track}-${r.car}`, p = await b.newPage({ viewport: { width: 1280, height: 720 } }); p.on("pageerror", (e) => console.log("ERR", name, e.message));
    await p.goto(`http://127.0.0.1:5173/?dev=race&track=${r.track}&car=${r.car}&n=21&skip=1&to=${to}&card=${card}&frames=8&detail=1${r.wet ? "&wet=1" : ""}${r.time ? `&time=${r.time}` : ""}`); await p.waitForFunction(() => window.ready, null, { timeout: 170000 }).catch(() => console.log("slow", name)); await p.screenshot({ path: join(dir, `${name}.png`) }); await p.close(); made.push(name); console.log(name);
  }
};
await Promise.all([worker(), worker()]); await b.close();
execFileSync(py, ["-I", "-c", "import sys\nfrom PIL import Image\nd,o,*l=sys.argv[1:]\nfor i in l: Image.open(f'{d}/{i}.png').convert('RGB').resize((1024,576),Image.LANCZOS).save(f'{o}/{i}.webp',quality=66,method=6)", dir, out, ...made]);
