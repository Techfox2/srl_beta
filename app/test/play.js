/** Runs inside the test build (SRL_PLAY) and plays: it says what the web view can do, starts a quick race and counts pictures. Everything it finds goes to the log as "SRL|...". */
(() => {
  const say = (...a) => console.log("SRL|" + a.join(" ")), wait = (ms) => new Promise((r) => setTimeout(r, ms)), until = async (f, what, ms = 90000) => { const t = Date.now(); for (;;) { const v = f(); if (v) return v; if (Date.now() - t > ms) { say("FAILED waiting for", what); throw new Error(what); } await wait(150); } };
  const press = async (word, sel = "button") => { const b = await until(() => [...document.querySelectorAll(sel)].find((x) => x.textContent.trim().startsWith(word) && !x.disabled), `"${word}"`); b.click(); await wait(900); };
  addEventListener("error", (e) => say("ERROR", e.message, e.filename, e.lineno)); addEventListener("unhandledrejection", (e) => say("ERROR", e.reason?.message ?? e.reason));
  const rate = async (sec) => { let n = 0, worst = 0, last = performance.now(); const t0 = last; while (performance.now() - t0 < sec * 1000) { await new Promise(requestAnimationFrame); const t = performance.now(); worst = Math.max(worst, t - last); last = t; n++; } return `${(n / sec).toFixed(1)} pictures a second, longest gap ${worst.toFixed(0)} ms`; };
  void (async () => {
    const G = document.createElement("canvas").getContext("webgl2"); say("page", location.href, "secure", isSecureContext, "crypto", !!crypto.subtle, "touch", navigator.maxTouchPoints, "motion", typeof DeviceOrientationEvent, "pads", !!navigator.getGamepads, "pack", typeof CompressionStream, "graphics", G ? G.getParameter(G.RENDERER) : "none"); G?.getExtension("WEBGL_lose_context")?.loseContext();
    const was = JSON.parse(localStorage.getItem("srl.save") ?? "null"); say("driver at start:", was?.driver?.name || "nobody", "| files from:", [...document.scripts].map((s) => s.src).filter(Boolean)[0]);
    await until(() => document.querySelector(".item"), "the menu"); await wait(1500); say("menu", `${innerWidth}x${innerHeight}`, document.documentElement.className, "|", await rate(2)); say("SHOT menu"); await wait(2500);
    /** Until the picture runs. The first time ever, the graphics chip has to learn everything first, and on a simulated phone that takes its time. */
    const smooth = async (what) => { const t0 = performance.now(); let good = 0, last = t0; while (good < 40 && performance.now() - t0 < 150000) { await new Promise(requestAnimationFrame); const t = performance.now(); good = t - last < 250 ? good + 1 : 0; last = t; } say(what, "runs after", ((performance.now() - t0) / 1000).toFixed(1), "s"); };
    const race = async (n) => {
      await press("Single player"); await press("Quick race"); await wait(1500); say(`SHOT choose${n}`); await wait(2500); await press("Drive"); await until(() => document.querySelector(".hud"), "the race"); await smooth(`race ${n}`); await wait(6000);
      say("race", `${innerWidth}x${innerHeight}`, document.documentElement.className, "|", await rate(5), "| display", !!document.querySelector(".hud"), "canvas", document.getElementById("view").width, "x", document.getElementById("view").height); say(`SHOT race${n}`); await wait(4000);
    };
    if (was?.driver?.name === "Robin") { say("the save came back"); await race(2); say("DONE again"); return; }
    await race(1); const o = JSON.parse(localStorage.getItem("srl.save") ?? "{}"); o.driver = { ...o.driver, name: "Robin" }; o.settings ??= {}; await window.Capacitor.nativePromise("Shell", "keep", { save: JSON.stringify(o) });
    for (const [m, a] of [["feel", { strong: 0.4, weak: 0.6 }], ["knock", { k: 1 }], ["awake", { on: true }], ["wide", { on: false }], ["wide", { on: true }]]) { await window.Capacitor.nativePromise("Shell", m, a); say("shell", m, "ok"); } await wait(2500); await smooth("after turning,"); say("after turning", `${innerWidth}x${innerHeight}`, await rate(3)); say("SHOT wide"); await wait(4000); say("DONE played");
  })().catch((e) => say("DONE failed", e.message));
})();
