/** You, on one page. A player is one person in this game: one racing licence, one profile, one career and one set of settings, and all four belong to one account. */
import { cloudLine, signedIn } from "../cloud.ts";
import { small } from "../device.ts";
import { save } from "../store.ts";
import { el } from "../ui/dom.ts";
import { ask, backButton, button, layer } from "../ui/kit.ts";
import { showroom } from "./app.ts";
import { cardOf, known, licenceLine } from "./licence.ts";

export type Part = "licence" | "driver" | "career" | "settings";
/** Shows all four and what state each is in. `career` is where the career stands. Gives back the one to open, or null on the way out. */
export function identity(career: string): Promise<Part | null> {
  const s = showroom(); s.toMenu(); s.side = 1.55; s.zoom = 1.22; s.watch("driver");
  return ask<Part | null>((done) => {
    const d = save.driver, name = d.name.trim() || save.account || "New driver", T = save.stats, part = (to: Part, label: string, note: string): HTMLElement => button(label, () => go(to), { class: "you-part", note, first: to === "licence" }), go = (v: Part | null): void => { s.watch("car"); s.side = 1; s.zoom = 1; done(v); }, out = (): void => go(null);
    const l = layer(`sheet left you-page${small() ? " whole" : ""}`, el("header", {}, el("h1", {}, name), backButton(out)), el("div", { class: "scroll you-body", tabindex: "-1" }, cardOf(known(), save.account || name),
      el("nav", { class: "you-parts" }, part("licence", "Racing licence", licenceLine()), part("driver", "Profile", `Number ${d.num}. Face, helmet, suit and car`), part("career", "Career", save.career.begun && T.seconds >= 3600 ? `${career}. ${Math.round(T.seconds / 3600)} hours at the wheel` : career), part("settings", "Settings", "Controls, driving, sound and picture")),
      el("p", { class: "dim" }, signedIn() ? `One account, and all of it is you. ${cloudLine()}. Every device you sign in on has it.` : "All of this is you, and it is kept on this device. With a racing licence it is saved online, and you have it on every device.")));
    l.back = out; return l;
  });
}
