/** A race wants a wide screen, so an upright phone holds it up. With the rotation locked, driving upright works too. */
import { phone, upright } from "../device.ts";
import { el } from "./dom.ts";

let fine = false, box: HTMLElement | null = null;
/** True while the race should wait. Call every frame. */
export function waitForTurn(on: boolean): boolean {
  const w = on && phone && !fine && upright();
  if (w && !box) { const b = el("button", { type: "button", class: "btn" }, "Drive upright"); b.addEventListener("click", () => { fine = true; }); box = el("div", { class: "turn", role: "status" }, el("i", { "aria-hidden": "true" }), el("h2", {}, "Turn your phone"), el("p", { class: "dim" }, "The race waits for you."), b); document.getElementById("ui")!.append(box); }
  if (!w && box) { box.remove(); box = null; } return w;
}
