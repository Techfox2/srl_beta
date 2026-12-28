/** Time attack: alone on the road, against the best lap you have ever driven there. */
import { audio } from "../audio/audio.ts";
import { engine } from "../engine.ts";
import { record } from "../laps.ts";
import { save } from "../store.ts";
import { el, signed, time } from "../ui/dom.ts";
import { ask, button, layer } from "../ui/kit.ts";
import { type Sky, specFor, under } from "./circuits.ts";
import { bestDevice, type Run, run } from "./play.ts";

/** Drives until you have had enough. A new best lap is the one to beat from then on. */
export async function attack(c: { track: string; car: string; sky: Sky }, name: string): Promise<void> {
  const t = specFor(c.track), light = under(c.sky, t);
  for (;;) {
    const was = record(save.stats, t.id, c.car, light.wet), R = await run({ track: t, car: c.car, mode: "practice", attack: was, entrants: [{ id: "me", name: "You", num: save.driver.num, look: 0 }], players: [{ car: 0, device: bestDevice() }], ...light, restart: true, arrive: 3.8 });
    for (const p of R.session.players) p.hud.show(false); const again = R.how === "restart" || (await tally(R, was.best, `${t.name}, ${name}${light.wet ? ", in the rain" : ""}`)); engine.frame = null; R.session.dispose(); if (!again) return;
  }
}
/** Every lap of this drive, and what the best of them is worth. True to drive again. Whoever never came round has nothing to read. */
function tally(R: Run, was: number, where: string): Promise<boolean> {
  const laps = R.race.events.flatMap((e) => (e.type === "lap" && e.car === 0 ? [e] : [])), best = R.best; if (!laps.length) return Promise.resolve(false); const got = best < Infinity, up = got && (!was || best < was); audio.score(up ? "podium" : "quali");
  const what = !got ? "No lap counted. With all four wheels off the road it is deleted" : !was ? "Your first time here. From now on it is the one to beat" : up ? `${signed(best - was)} on your old best lap` : `${signed(best - was)} on your best lap of ${time(was)}`;
  return ask<boolean>((done) => { const l = layer("results", el("header", {}, el("h1", {}, !got ? "No time" : up && was ? `New record, ${time(best)}` : time(best)), el("p", { class: "dim" }, `${where}. ${what}.`)), el("div", { class: "scroll", tabindex: "0" }, el("ol", { class: "v-list" }, ...laps.map((e, i) => el("li", { class: e.valid && e.time === best ? "me" : "", value: String(i + 1) }, el("b", {}, `Lap ${i + 1}`), el("span", {}, e.valid ? time(e.time) : "Deleted"))))), el("nav", { class: "row-nav" }, button("Drive again", () => done(true), { class: "btn main", first: true }), button("Continue", () => done(false)))); l.back = () => done(false); l.root.querySelector(".me")?.scrollIntoView({ block: "center" }); return l; });
}
