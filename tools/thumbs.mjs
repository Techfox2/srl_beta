/** Small product photos for Attic, one for each thing. Needs the development server. Usage: node tools/thumbs.mjs <python with Pillow> [ids...] */
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
const { chromium } = createRequire("/opt/")("playwright"), [py, ...only] = process.argv.slice(2), dir = mkdtempSync(join(tmpdir(), "things-")), out = "src/client/assets/things";
const { ATTIC, GIFTS } = await import("../src/client/game/attic.ts"), { EXTRAS } = await import("../src/client/kit.ts"), ids = only.length ? only : [...ATTIC, ...GIFTS, ...EXTRAS].map((t) => t.id);
const b = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] }); mkdirSync(out, { recursive: true });
const p = await b.newPage({ viewport: { width: 240, height: 320 }, deviceScaleFactor: 2 }); p.on("pageerror", (e) => console.log("ERR", e.message));
for (const id of ids) { await p.goto(`http://127.0.0.1:5173/?dev=league&show=thumb&id=${id}`); await p.waitForFunction(() => window.ready, null, { timeout: 60000 }); await p.screenshot({ path: join(dir, `${id}.png`) }); console.log(id); }
await b.close();
execFileSync(py, ["-I", "-c", "import sys\nfrom PIL import Image\nd,o,*ids=sys.argv[1:]\nfor i in ids: Image.open(f'{d}/{i}.png').convert('RGB').resize((240,320),Image.LANCZOS).save(f'{o}/{i}.webp',quality=78,method=6)", dir, out, ...ids]);
