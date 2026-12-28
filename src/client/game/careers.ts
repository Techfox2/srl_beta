/** Several careers in one house: who drives tonight, somebody new, and a goodbye that means it. */
import { STAGES } from "../../sim/career.ts";
import { ago } from "../ago.ts";
import { audio } from "../audio/audio.ts";
import { BEDS, begin, called, current, remove, standing, started, wake } from "../slots.ts";
import { type Career, type Driver, type Parked, save } from "../store.ts";
import { clear, el } from "../ui/dom.ts";
import { ask, backButton, button, layer } from "../ui/kit.ts";
import { showroom } from "./app.ts";
import { portrait } from "./driver.ts";
import { confirm } from "./settings.ts";

/** The car somebody drives at the moment. */
const carOf = (c: Career): string => (c.ended ? "formula" : STAGES[c.stage]!.rounds[Math.min(c.round, STAGES[c.stage]!.rounds.length - 1)]!.car);
const many = (n: number, one: string, more = `${one}s`): string => `${n} ${n === 1 ? one : more}`;
const past = (p: Parked): string => [many(p.career.totalNights, "night"), many(p.stats.wins, "win"), p.stats.seconds >= 3600 ? `${Math.round(p.stats.seconds / 3600)} h driven` : ""].filter(Boolean).join(", ");

/** Somebody new, or the same face from the first night. Null leaves everything as it is. */
const whoNow = (): Promise<"new" | "same" | null> => !started(save) || !save.driver.name.trim() ? Promise.resolve("new") : ask<"new" | "same" | null>((done) => { const l = layer("dialog", el("h2", {}, "Who is it this time?"), el("p", { class: "dim" }, "It starts with the first night. The other careers stay exactly as they are."), el("nav", { class: "row-nav" }, button("Somebody new", () => done("new"), { class: "btn main", first: true }), button(`${called(save.driver)} again`, () => done("same"), { note: "Same face, same number" }), backButton(() => done(null)))); l.back = () => done(null); return l; });

/** Something that goes with a career and stands below the list. */
export interface More { id: "pro" | "room" | "kart" | "story"; name: string; note: string }
/** Who drives tonight? With `more`, the page is the one place for everything about careers. Returns "go" when a career was chosen or begun, "back" when everything stays as it is, or what was picked from `more`. */
export async function careers(more: More[] = []): Promise<"go" | "back" | More["id"]> {
  const s = showroom(); s.toMenu(); s.side = 1.55; s.zoom = 1.22; let focus = 0; const end = (): void => { s.guest = null; s.side = 1; s.zoom = 1; };
  for (;;) {
    const open = started(save), all: { p: Parked; i: number }[] = [...(open ? [{ p: current(), i: -1 }] : []), ...save.parked.map((p, i) => ({ p, i }))]; if (!all.length) { end(); return "back"; }
    const show = (d: Driver, car: string): void => { if (s.guest === d) return; s.guest = d; s.watch("car"); if (car === s.car) s.relook(); else { s.swap(car); s.redress(); } }; const full = all.length >= BEDS;
    const pick = await ask<{ go: number } | { out: number } | { also: More["id"] } | "new" | null>((done) => {
      const list = el("ul", { class: "slots" }), row = ({ p, i }: { p: Parked; i: number }, k: number): HTMLElement => {
        const d = p.driver, c = p.career, look = (): void => { for (const x of list.children) x.classList.toggle("lit", x === li); show(d, carOf(c)); }, name = called(d), face = portrait(el("canvas", { width: 168, height: 168, "aria-hidden": "true" }), d), b = el("button", { type: "button", class: "slot-go", "aria-current": i < 0 ? "true" : false, onclick: () => done({ go: i }), onfocus: look, onpointerenter: look }, face, el("b", {}, name, el("i", {}, String(d.num))), el("span", {}, standing(c)), el("small", {}, i < 0 ? `Playing now. ${past(p)}` : `${past(p)}${p.at ? `, last here ${ago(p.at)}` : ""}`)), li = el("li", { style: { "--a": d.a, "--b": d.b, "--c": d.c } }, b, button("Delete", () => done({ out: i }), { class: "btn quiet slot-out" }));
        if (k === Math.min(focus, all.length - 1)) b.dataset.first = ""; return li;
      };
      clear(list); list.append(...all.map(row)); for (const [k, x] of [...list.querySelectorAll<HTMLElement>(".slot-out")].entries()) x.setAttribute("aria-label", `Delete the career of ${called(all[k]!.p.driver)}`);
      const l = layer("sheet left careers", el("header", {}, el("h1", {}, "Who drives tonight?"), backButton(() => done(null))), el("div", { class: "scroll" }, list, button("Another career", () => done("new"), { class: "slot-new", disabled: full, note: full ? `${BEDS} is all that fit. Delete one, and there is room again` : "A new first night. The others wait where they are" }), more.length ? el("nav", { class: "slot-more" }, ...more.map((x) => button(x.name, () => done({ also: x.id }), { note: x.note }))) : null)); l.back = () => done(null); return l;
    });
    if (!pick) { end(); return "back"; }
    if (pick === "new") { const w = await whoNow(); if (!w) continue; end(); begin(w === "same"); return "go"; }
    if ("also" in pick) { end(); return pick.also; }
    if ("go" in pick) { end(); if (pick.go >= 0) wake(pick.go); return "go"; }
    const p = pick.out < 0 ? current() : save.parked[pick.out]!, name = called(p.driver); focus = all.findIndex((x) => x.i === pick.out);
    if (await confirm(`Delete the career of ${name}?`, "Delete it", "Keep it", `${standing(p.career)}. ${many(p.career.totalNights, "night")}, ${many(p.stats.wins, "win")}, every message, every photo and everything in the room. There is no way back.`)) { remove(pick.out); s.guest = null; audio.ui("back"); }
  }
}
