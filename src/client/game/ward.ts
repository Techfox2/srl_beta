/** Nine days later. You lie in a bed, there is a beeping beside you, and somebody says your name. */
import { audio } from "../audio/audio.ts";
import { engine } from "../engine.ts";
import { Ward } from "../gfx/ward.ts";
import { lean } from "../path.ts";
import { el } from "../ui/dom.ts";
import { ui } from "../ui/kit.ts";
import { cover, dev, fetched, stage } from "./app.ts";
import type { Reel } from "./opening.ts";

export async function ward(reel: Reel): Promise<void> {
  const w = await cover("", async () => { let q!: Ward; await fetched(async () => { q = stage(() => new Ward()); await q.doctor.ready; }); return q; }), view = document.getElementById("view")!, lids = el("div", { class: "op-lids", "aria-hidden": "true" }, el("i"), el("i")); ui().prepend(lids);
  /** How far your eyes are open and how clearly you see, 0..1; both go where they are sent, in their own time. */
  let open = 0, wide = 0, clear = 0, sharp = 0, pace = 2.2, blink = 0, over = false; const see = (): void => { if (over) return; const k = Math.min(open, 1 - blink); lids.style.setProperty("--o", k.toFixed(3)); const b = (1 - sharp) * 16; view.style.filter = b > 0.25 ? `blur(${b.toFixed(1)}px) brightness(${(1 + (1 - sharp) * 0.35).toFixed(2)})` : ""; };
  w.onBeat = () => { if (!reel.paused && !over) audio.pulse(0.05 + 0.06 * Math.max(0.35, sharp)); }; w.rate = 58; engine.post.state.fade = 0; see(); engine.frame = (dt) => { const d = reel.paused ? 0 : dt * dev.speed; open += (wide - open) * (1 - Math.exp(-d * pace)); sharp += (clear - sharp) * (1 - Math.exp(-d * 0.75)); blink = Math.max(0, blink - d * 5); see(); if (lean) engine.renderer.shadowMap.needsUpdate = true; w.frame(d); };
  const shut = (): void => { blink = 1; };
  try {
    reel.show(true); await reel.wait(3.4); /* Twice it is too much. */ wide = 0.34; await reel.wait(1.5); wide = 0; await reel.wait(1.3); pace = 1.6; wide = 0.6; clear = 0.35; await reel.wait(1.5); shut(); w.go("side", 2.6); await reel.wait(2.2); clear = 0.7; shut(); await reel.wait(0.8); w.go("down", 2.4); wide = 0.85; await reel.wait(1.9); shut();
    /* She is gone for a moment, and when she looks again there is somebody. */ pace = 3; wide = 0; await reel.wait(1.3); w.here = 1; w.doctor.mood = 0.25; w.doctor.worry = 0.2; w.go("doctor", 0.4); await reel.wait(0.5); pace = 1.8; wide = 0.85; clear = 0.9; await reel.wait(1.2); w.rate = 74; await reel.say("o_doc1", w.doctor, 0.3); clear = 1; wide = 1; w.rate = 68; shut(); await reel.say("o_doc2", w.doctor, 0.7); w.doctor.mood = 0; w.doctor.worry = 1; await reel.wait(0.8); shut(); await reel.say("o_doc3", w.doctor, 0.2);
    // It goes dark from the outside in, and the beeping goes on for a while.
    w.rate = 96; pace = 1.1; wide = 0; clear = 0.2; await reel.wait(3.6);
  } finally { over = true; view.style.filter = ""; engine.post.state.fade = 1; lids.remove(); w.onBeat = null; }
}
