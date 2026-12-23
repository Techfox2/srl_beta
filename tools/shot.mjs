/** Screenshots for development. Usage: node tools/shot.mjs out.png "/dev.html?car=gt" [w h] ... (several out/url pairs separated by --) */
import { createRequire } from "node:module";
const { chromium } = createRequire("/opt/")("playwright");
const b = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const jobs = process.argv.slice(2).join("\u0001").split("\u0001--\u0001").map((s) => s.split("\u0001"));
await Promise.all(jobs.map(async ([out, url, w = 1100, h = 620]) => {
  const p = await b.newPage({ viewport: { width: +w, height: +h } });
  if (process.env.HOUR) await p.clock.setFixedTime(new Date(2026, 0, 14, Number(process.env.HOUR), 23));
  p.on("console", (m) => { if ((m.type() === "error" || m.type() === "warning" || (process.env.INFO && m.type() === "info")) && !m.text().includes("GPU stall")) console.log(out.split("/").at(-1), m.text().slice(0, 1500)); });
  p.on("pageerror", (e) => console.log("ERR", e.message.slice(0, 800)));
  p.on("response", (r) => { if (r.status() >= 500) { console.log("500", r.url()); process.exit(1); } });
  await p.goto(`http://127.0.0.1:5173${url}`);
  await p.waitForFunction(() => window.ready, null, { timeout: 50000 }).catch(() => console.log("timeout", url));
  await p.screenshot({ path: out });
}));
await b.close();
