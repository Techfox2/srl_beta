/** What each view costs: draw calls, triangles, the time JavaScript needs for a frame, the time until the picture is really there, and how long the first picture takes after changing to it.
 * Usage: node tools/frames.mjs [track] [car] [quality] [cars] . URL as in play.mjs. In a software renderer only the comparison between the views means anything. */
import { createRequire } from "node:module";
const { chromium } = createRequire("/opt/")("playwright"), [, , track = "fernhallow-park", car = "gt", quality = "high", n = "21"] = process.argv, url = process.env.URL ?? "http://127.0.0.1:5173/", W = +(process.env.W ?? 960), H = +(process.env.H ?? 540);
const b = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] }), p = await b.newPage({ viewport: { width: W, height: H } });
p.on("pageerror", (e) => console.log("ERR", e.message.slice(0, 500))); await p.addInitScript((q) => localStorage.setItem("srl.save", JSON.stringify({ settings: { quality: q, autoQuality: false } })), quality);
await p.goto(`${url}?dev=race&track=${track}&car=${car}&n=${n}&skip=14&cam=chase&frames=3${process.env.PRIME === "0" ? "&prime=0" : ""}`); await p.waitForFunction(() => window.ready, null, { timeout: 90000 });
const R = await p.evaluate(async (frames) => {
  const { s, engine } = window, r = engine.renderer, gl = r.getContext(), px = new Uint8Array(4), done = () => { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); }; engine.frame = null; r.info.autoReset = false; const out = [];
  const one = () => { r.info.reset(); const a = performance.now(); s.frame(1 / 60); const m = performance.now(); done(); return [m - a, performance.now() - a, r.info.render.calls, r.info.render.triangles]; }, mid = (l) => l.sort((x, y) => x - y)[l.length >> 1];
  for (let i = 0; i < 4; i++) one();
  for (const v of ["chase", "cockpit", "hood", "cockpit"]) {
    const was = r.info.programs.length; s.me.rig.mode = v; s.me.rig.snap(); const first = one(), then = one(), L = []; for (let i = 0; i < frames; i++) L.push(one()); out.push({ view: v, "first ms": Math.round(first[1]), "second ms": Math.round(then[1]), "new programs": r.info.programs.length - was, "script ms": +mid(L.map((x) => x[0])).toFixed(1), "picture ms": Math.round(mid(L.map((x) => x[1]))), calls: mid(L.map((x) => x[2])), "k triangles": Math.round(mid(L.map((x) => x[3])) / 1000) });
  }
  return out;
}, +(process.env.FRAMES ?? 12));
console.table(R); await b.close();
