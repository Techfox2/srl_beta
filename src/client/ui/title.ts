/** Title screen and main menu frame. */
import { audio } from "../audio/audio.ts";
import { fill, touchy } from "../device.ts";
import { onNav } from "../input.ts";
import { portrait } from "../game/driver.ts";
import { save } from "../store.ts";
import { el } from "./dom.ts";
import { layer } from "./kit.ts";
/** Resolves on the first press after (or during) the logo. */
export function pressStart(ready: () => void, line: string): Promise<void> {
  return new Promise((res) => {
    const l = layer("title", el("button", { type: "button", class: "press" }, el("span", {}, touchy ? "Tap to start" : "Press start")), el("p", { class: "whisper" }, line)); let over = false; const go = () => { if (over) return; over = true; audio.unlock(); fill(); audio.ui("ok"); off(); removeEventListener("keydown", key); l.close(); ready(); res(); }; const key = (e: KeyboardEvent) => { if (!e.repeat && !["Tab", "F5", "F11", "F12"].includes(e.code)) { e.preventDefault(); go(); } }; const off = onNav((n) => { if (n === "ok" || n === "menu") go(); }); l.root.addEventListener(touchy ? "click" : "pointerdown", go); addEventListener("keydown", key); l.nav = () => true;
  });
}
export const accountBox = (open: () => void): HTMLElement => { const d = save.driver, guest = !save.account; return el("button", { type: "button", class: "account", onclick: open }, portrait(el("canvas", { width: 144, height: 144, class: "mugshot", "aria-hidden": "true" })), el("span", {}, d.name || "New driver", el("small", {}, guest ? "Guest, saved on this device" : `Signed in as ${save.account}`))); };
