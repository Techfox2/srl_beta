/** How quick the rivals are: five levels, the same in every mode, and the question after a race that was none. */
import { LEVELS, levelOf, mismatch } from "../../sim/career.ts";
import type { Race } from "../../sim/race.ts";
import { persist, save } from "../store.ts";
import { el, text } from "../ui/dom.ts";
import { ask, button, layer, toast, toggle } from "../ui/kit.ts";

export const levelName = (d = save.settings.difficulty): string => LEVELS[levelOf(d)]!.name;
/** Five bars to choose from, with what the chosen one means. `mark` points out one of them. */
export function levelRow(label: string, value: number, set: (d: number) => void, o: { hint?: string; mark?: number } = {}): HTMLElement {
  const say = el("p", { class: "lv-say", role: "status" }), g = el("div", { class: "levels", role: "group", "aria-label": label }); let at = levelOf(value);
  const paint = () => { [...g.children].forEach((b, i) => { b.setAttribute("aria-pressed", String(i === at)); if (i === at) (b as HTMLElement).dataset.first = ""; else delete (b as HTMLElement).dataset.first; }); text(say, LEVELS[at]!.what); };
  LEVELS.forEach((l, i) => g.append(el("button", { type: "button", class: o.mark === i ? "hinted" : "", onclick: () => { at = i; paint(); set(l.at); } }, el("span", { class: "lv-bars", "aria-hidden": "true" }, ...LEVELS.map((_, k) => el("i", { class: k <= i ? "on" : "" }))), l.name)));
  paint(); return el("div", { class: "row wide" }, el("span", {}, label, el("small", {}, o.hint ?? "The same everywhere you race the computer. It changes how fast they drive, never their grip or power.")), el("div", {}, g, say));
}
/** What the race says about the level: how many steps up or down would have made it one. */
export function verdictOn(r: Race, me: number): { steps: number; by: number; pos: number } {
  const st = r.st[me]!, first = r.order[0]!, second = r.order[1], best = r.total(first), mine = r.total(me), by = st.pos === 1 ? (second !== undefined && r.st[second]!.finished ? r.total(second) - mine : 0) : mine - best;
  return { steps: st.finished && r.cfg.laps > 1 ? mismatch({ pos: st.pos, of: r.order.length, out: st.out || st.dq, gap: by / Math.max(1, best) }, save.settings.difficulty) : 0, by, pos: st.pos };
}
/** Asks once after a race that was far too easy or far too hard. The player decides, and can switch the question off. */
export async function levelCheck(r: Race, me: number): Promise<void> {
  const S = save.settings; if (!S.askLevel) return; const v = verdictOn(r, me); if (!v.steps) return; const now = levelOf(S.difficulty), mark = now + v.steps, sec = v.by.toFixed(v.by < 10 ? 1 : 0); let to = LEVELS[mark]!.at;
  const keep = await ask<boolean>((done) => {
    const go = button(`Race against ${LEVELS[mark]!.name}`, () => done(false), { class: "btn main", first: true }), name = go.firstElementChild as HTMLElement, row = levelRow("Rivals", to, (d) => { to = d; text(name, levelOf(d) === now ? `Stay at ${LEVELS[now]!.name}` : `Race against ${LEVELS[levelOf(d)]!.name}`); }, { mark, hint: `Now: ${LEVELS[now]!.name}` });
    const l = layer("dialog level-ask", el("h2", {}, v.steps > 0 ? `You won by ${sec} seconds` : `${sec} seconds behind`), el("p", { class: "dim" }, v.steps > 0 ? "That was no race any more. Do you want faster rivals?" : "They were out of reach tonight. Do you want slower rivals?"), row, el("nav", { class: "row-nav" }, go, button(`Stay at ${LEVELS[now]!.name}`, () => done(true))), toggle("Ask me after races like this", S.askLevel, (x) => { S.askLevel = x; persist(); })); for (const b of row.querySelectorAll<HTMLElement>("[data-first]")) delete b.dataset.first; l.back = () => done(true); return l;
  });
  if (!keep && levelOf(to) !== now) { S.difficulty = to; toast(`Your rivals are ${LEVELS[levelOf(to)]!.name} from the next race on.`, 3600); } persist();
}
