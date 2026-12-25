/** Which wording comes next. Somebody who says the same sentence twice in a week is a recording. Free of the browser, for the tests. */
import LINES from "./lines.json";

export type Line = keyof typeof LINES;
const known = new Map<Line, Line[]>();
/** Every wording of a line: "e_win", "e_win~2" and so on. */
export function wordings(id: Line): Line[] { let all = known.get(id); if (!all) { all = [id]; for (let i = 2; `${id}~${i}` in LINES; i++) all.push(`${id}~${i}` as Line); known.set(id, all); } return all; }
/** One that was never heard, in the order they were written. When there is none left, one of those that were heard longest ago. `heard` has the latest at its end. */
export function freshest(all: readonly Line[], heard: readonly string[], chance = Math.random()): Line {
  const at = new Map(heard.map((x, i) => [x, i])), fresh = all.find((x) => !at.has(x)); if (fresh) return fresh; const old = [...all].sort((a, b) => at.get(a)! - at.get(b)!); /* Not one from the other day, only because there are few of them. */ const far = (at.get(old[0]!)! + heard.length) / 2, may = old.slice(0, Math.ceil(old.length / 3)).filter((x, i) => !i || at.get(x)! < far); return may[Math.floor(chance * may.length)]!;
}
/** How worn out a line is: 0 while one of its wordings is new, 1 when even the oldest was heard just now. */
export function worn(id: Line, heard: readonly string[]): number { const at = Math.min(...wordings(id).map((x) => heard.indexOf(x))); return at < 0 ? 0 : (at + 1) / heard.length; }
/** Every line stands in the list once, where it was said last. */
export function remember(heard: string[], id: Line): void { const i = heard.indexOf(id); if (i >= 0) heard.splice(i, 1); heard.push(id); }
