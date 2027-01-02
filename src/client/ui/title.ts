/** Title screen and main menu frame. */
import { audio } from "../audio/audio.ts";
import { fill, touchy } from "../device.ts";
import { onNav } from "../input.ts";
import { portrait } from "../game/driver.ts";
import { cloud, cloudLine } from "../cloud.ts";
import { save } from "../store.ts";
import { el, text } from "./dom.ts";
import { layer, type Layer } from "./kit.ts";
/** Resolves on the first press. Browsers keep quiet until then, so this press is also the key that starts the engines. */
export function pressStart(line: string): Promise<void> {
  /* The first photograph of the driver takes a studio, and the menu would stop for it on its way in. Here nothing moves. The menu then takes its own with everything in place. */ portrait(el("canvas", { width: 144, height: 144 }));
  return anyPress(layer("title", el("button", { type: "button", class: "press" }, el("span", {}, touchy ? "Tap to start" : "Press start")), el("p", { class: "whisper" }, line)), () => { audio.unlock(); fill(); });
}
/** Waits for a key, a click or a button on a controller, and takes the layer away. `free` ends the wait from outside. */
export function anyPress(l: Layer, first?: () => void, free?: Promise<unknown>): Promise<void> {
  return new Promise((res) => {
    let over = false; const go = () => { if (over) return; over = true; first?.(); off(); removeEventListener("keydown", key); l.close(); res(); }; void free?.then(go); const key = (e: KeyboardEvent) => { if (!e.repeat && !["Tab", "F5", "F11", "F12"].includes(e.code)) { e.preventDefault(); go(); } }; const off = onNav((n) => { if (n === "ok" || n === "menu") go(); }); l.root.addEventListener(touchy ? "click" : "pointerdown", go); addEventListener("keydown", key); l.nav = () => true;
  });
}
export const accountBox = (open: () => void): HTMLElement => { const d = save.driver, small = el("small", {}, cloudLine()), off = cloud.watch(() => { if (small.isConnected) seen = true; else if (seen) { off(); return; } text(small, cloudLine()); }); let seen = false; return el("button", { type: "button", class: "account", onclick: open }, portrait(el("canvas", { width: 144, height: 144, class: "mugshot", "aria-hidden": "true" })), el("span", {}, d.name || "New driver", small)); };
