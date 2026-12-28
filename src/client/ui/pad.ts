/** Everything a controller needs on screen: a notice when it arrives or leaves, the buttons that work right now, a live picture of it, and letters for typing a name. */
import { PAD1, activePad, capturePad, labelFor, lastDevice, mode, padButton, pads, padsBlocked, thumbPads, type Device } from "../input.ts";
import { padName, PB, stateOf, familyOf } from "../pads.ts";
import { persist, save, type Action } from "../store.ts";
import { clear, el, text } from "./dom.ts";
import { layer, onPadType, toast } from "./kit.ts";

const NS = "http://www.w3.org/2000/svg";
const s = (tag: string, at: Record<string, string | number>, ...kids: Node[]): SVGElement => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(at)) e.setAttribute(k, String(v)); e.append(...kids); return e; };

// --- Arriving and leaving ---------------------------------------------------------------------------
const gone = new Set<() => void>();
/** Runs when the controller that is being driven with disappears. */
export const onPadLost = (f: () => void): (() => void) => { gone.add(f); return () => gone.delete(f); };
let bar: HTMLElement | null = null, shown = "";
/** Buttons that do something in the menu on screen. Only while a controller is in hand. */
function hints(): void {
  const on = lastDevice === "pad" && !mode.driving && !!activePad(), key = on ? padButton(PB.south) + padButton(PB.east) + (document.querySelector(".layer:last-of-type [role=tab]") ? "t" : "") : ""; if (key === shown) return; shown = key; bar ??= (() => { const b = el("div", { class: "pad-hints", "aria-hidden": "true" }); document.getElementById("ui")!.after(b); return b; })();
  clear(bar); bar.hidden = !on; document.body.classList.toggle("with-pad", on); if (on) bar.append(el("span", {}, el("kbd", {}, padButton(PB.south)), "Select"), el("span", {}, el("kbd", {}, padButton(PB.east)), "Back"), key.endsWith("t") ? el("span", {}, el("kbd", {}, padButton(PB.lb)), el("kbd", {}, padButton(PB.rb)), "Pages") : "");
}
export function watchPads(): void {
  addEventListener("gamepadconnected", (e) => { const g = (e as GamepadEvent).gamepad; if (!thumbPads().some((p) => p.index === g.index)) { toast(`${padName(g.id)} found. Set it up under Settings, Controls.`, 5000); return; } if (!mode.driving) toast(`${padName(g.id)} connected. ${labelFor("throttle", `pad${g.index}`)} is the gas, ${labelFor("brake", `pad${g.index}`)} the brake.`, 4600); });
  addEventListener("gamepaddisconnected", (e) => { const g = (e as GamepadEvent).gamepad; toast(`${padName(g.id)} disconnected.`, 4000); if (lastDevice === "pad") for (const f of [...gone]) f(); }); setInterval(hints, 150);
}
/** Why a controller may stay unseen, in one line. Empty if nothing is wrong. */
export const padTrouble = (): string => (padsBlocked() ? "The page this game sits in keeps controllers to itself. Open the game in its own tab or window and it will find yours." : pads().length ? "" : "No controller seen yet. Plug it in or pair it, click this window once, then press any button on the controller. Still nothing? Close Steam and other controller tools, they can keep it to themselves.");

// --- A picture of it ---------------------------------------------------------------------------------
const SPOT: [number, number, number, number][] = [[PB.south, 243, 96, 9], [PB.east, 262, 78, 9], [PB.west, 224, 78, 9], [PB.north, 243, 60, 9], [PB.view, 138, 66, 5], [PB.menu, 182, 66, 5]];
/** The controller in hand, moving as you move it, with every button free to change. */
export function padPanel(): HTMLElement {
  const S = save.settings, parts = new Map<number, SVGElement[]>(), put = (i: number, ...e: SVGElement[]) => { parts.set(i, [...(parts.get(i) ?? []), ...e]); return e; }, words: SVGElement[] = [];
  const label = (i: number, x: number, y: number, size = 8.5) => { const t = s("text", { x, y: y + size * 0.36, "font-size": size, "text-anchor": "middle", "data-i": i }); words.push(t); return t; };
  const sticks = [s("circle", { cx: 88, cy: 78, r: 13, class: "k" }), s("circle", { cx: 200, cy: 116, r: 13, class: "k" })], fills = [s("rect", { x: 62, y: 8, width: 46, height: 14, rx: 5, class: "fill" }), s("rect", { x: 212, y: 8, width: 46, height: 14, rx: 5, class: "fill" })];
  const pic = s("svg", { viewBox: "0 0 320 196", class: "pad-pic", role: "img", "aria-label": "Your controller" },
    s("path", { class: "shell", d: "M92 38 C110 32 130 36 160 36 C190 36 210 32 228 38 C264 44 282 74 294 118 C304 154 300 184 278 186 C256 188 246 146 214 142 L106 142 C74 146 64 188 42 186 C20 184 16 154 26 118 C38 74 56 44 92 38 Z" }),
    s("rect", { x: 62, y: 8, width: 46, height: 14, rx: 5, class: "well" }), s("rect", { x: 212, y: 8, width: 46, height: 14, rx: 5, class: "well" }), ...fills, ...put(PB.lb, s("rect", { x: 62, y: 25, width: 48, height: 8, rx: 4, class: "k" })), ...put(PB.rb, s("rect", { x: 210, y: 25, width: 48, height: 8, rx: 4, class: "k" })),
    s("circle", { cx: 88, cy: 78, r: 20, class: "well" }), s("circle", { cx: 200, cy: 116, r: 20, class: "well" }), ...sticks,
    ...put(PB.up, s("rect", { x: 114, y: 97, width: 12, height: 14, rx: 2, class: "k" })), ...put(PB.down, s("rect", { x: 114, y: 121, width: 12, height: 14, rx: 2, class: "k" })), ...put(PB.left, s("rect", { x: 100, y: 110, width: 15, height: 12, rx: 2, class: "k" })), ...put(PB.right, s("rect", { x: 125, y: 110, width: 15, height: 12, rx: 2, class: "k" })),
    ...SPOT.flatMap(([i, x, y, r]) => [...put(i, s("circle", { cx: x, cy: y, r, class: "k" })), ...(r > 6 ? [label(i, x, y)] : [])]), label(PB.lt, 85, 15), label(PB.rt, 235, 15));
  const name = el("b"), state = el("p", { class: "dim" }), table = el("div", { class: "keys pad-keys" }), box = el("div", { class: "pad-box" }, el("div", {}, pic), el("div", { class: "pad-side" }, name, state));
  const WHAT: [Action, string][] = [["throttle", "Accelerate"], ["brake", "Brake"], ["boost", "Special power"], ["hand", "Handbrake"], ["pit", "Call a pit stop"], ["data", "Car data"], ["camera", "Change camera"], ["look", "Look back"], ["rescue", "Back on track"], ["up", "Gear up"], ["down", "Gear down"], ["pause", "Pause"]];
  const rows = () => { clear(table); const g = activePad(), d = `pad${g?.index ?? 99}` as Device; for (const [a, n] of WHAT) { const b = el("button", { type: "button", class: "keycap" }, labelFor(a, d)); b.addEventListener("click", () => { if (!activePad()) { toast("Press a button on the controller first, so the game can see it.", 4000); return; } text(b, "Press a button"); b.classList.add("wait"); capturePad((i) => { const old = S.pad[a] ?? PAD1[a] ?? []; for (const [o] of WHAT) { const has = S.pad[o] ?? PAD1[o] ?? []; if (o !== a && has.includes(i)) { const rest = has.filter((x) => x !== i); S.pad[o] = rest.length ? rest : old.slice(0, 1); } } S.pad[a] = [i]; persist(); rows(); [...table.querySelectorAll("button")][WHAT.findIndex(([x]) => x === a)]?.focus(); }); }); table.append(el("div", { class: "row" }, el("span", {}, n), b)); } };
  let id = "?"; const tick = window.setInterval(() => {
    if (!box.isConnected) { if (box.dataset.seen) { clearInterval(tick); capturePad(null); } return; } box.dataset.seen = "1"; const g = activePad(), q = g ? stateOf(g) : null; box.classList.toggle("off", !q);
    if ((g?.id ?? "") !== id) { id = g?.id ?? ""; text(name, g ? padName(id) : "No controller"); text(state, g ? "Press anything: it lights up here." : padTrouble()); for (const w of words) w.textContent = padButton(Number((w as SVGElement).dataset.i)); pic.classList.toggle("low", familyOf(id) === "ps"); rows(); } else if (!g) text(state, padTrouble());
    parts.forEach((e, i) => { const on = (q?.b[i] ?? 0) > 0.4; for (const x of e) x.classList.toggle("on", on); }); fills.forEach((f, k) => f.setAttribute("width", String(46 * (q?.b[6 + k] ?? 0)))); sticks.forEach((c, k) => { c.setAttribute("transform", `translate(${(q?.axes[k * 2] ?? 0) * 9} ${(q?.axes[k * 2 + 1] ?? 0) * 9})`); c.classList.toggle("on", (q?.b[10 + k] ?? 0) > 0.4); });
  }, 33); rows(); return el("div", {}, box, table);
}
/** Two short knocks, to see whether the motors work. */
export function testRumble(): void { const g = activePad(), m = g?.vibrationActuator; if (!g) { toast(padTrouble() || "No controller found.", 5000); return; } if (!m?.playEffect) { toast("This browser can't reach the controller's motors.", 4000); return; } const go = (a: number, b: number) => void m.playEffect("dual-rumble", { duration: 160, strongMagnitude: a, weakMagnitude: b }).catch(() => undefined); go(0.9, 0.1); setTimeout(() => go(0.1, 0.9), 320); }

// --- Letters ------------------------------------------------------------------------------------------
/** Typing without a keyboard: opens when a text field is picked with a controller. */
onPadType((f) => {
  let up = f.type !== "password" && !f.value, num = f.type === "number"; const out = el("p", { class: "osk-text" }), grid = el("div", { class: "osk-keys" });
  const show = () => text(out, f.type === "password" ? "•".repeat(f.value.length) : /* the end of it, that is where the letters go */ f.value.slice(-24) || " "), set = (v: string) => { const max = Number(f.getAttribute("maxlength") ?? 0); if (max && v.length > max) return; f.value = v; f.dispatchEvent(new Event("input", { bubbles: true })); show(); };
  const key = (t: string, go: () => void, cls = "") => el("button", { type: "button", class: `osk-key ${cls}`, onclick: go }, t), l = layer("dialog osk", out, grid), fin = () => { l.close(); f.dispatchEvent(new Event("change", { bubbles: true })); f.focus(); };
  const paint = (keep = -1) => { clear(grid); for (const c of num ? "1234567890" : `1234567890${up ? "QWERTYUIOPASDFGHJKL-ZXCVBNM_'. " : "qwertyuiopasdfghjkl-zxcvbnm_'. "}`) grid.append(key(c === " " ? "Space" : c, () => { set(f.value + c); if (up && !num) { up = false; paint([...grid.children].indexOf(document.activeElement!)); } }, c === " " ? "wide" : "")); if (!num) grid.append(key("Shift", () => { up = !up; paint([...grid.children].indexOf(document.activeElement!)); }, "wide")); grid.append(key("Delete", () => set(f.value.slice(0, -1)), "wide"), key("Done", fin, "wide main")); if (keep >= 0) (grid.children[keep] as HTMLElement)?.focus(); };
  paint(); show(); l.back = fin; l.nav = (n) => { if (n === "alt") { set(f.value.slice(0, -1)); return true; } return false; };
});
