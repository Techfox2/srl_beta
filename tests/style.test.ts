import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const root = new URL("../src/client/", import.meta.url), read = (f: string): string => readFileSync(new URL(`ui/${f}`, root), "utf8").replace(/\/\*[^]*?\*\//g, ""), css = read("style.css"), phone = read("phone.css");
/** Every rule, also those inside @media and @container. */
function rules(s: string): [selector: string, body: string][] { const out: [string, string][] = []; for (let i = 0; i < s.length; ) { const j = s.indexOf("{", i); if (j < 0) break; const sel = s.slice(i, j).trim(); let d = 1, k = j + 1; while (d && k < s.length) { if (s[k] === "{") d++; if (s[k] === "}") d--; k++; } const body = s.slice(j + 1, k - 1); if (/^@(media|container)/.test(sel)) out.push(...rules(body)); else if (!sel.startsWith("@")) out.push([sel, body]); i = k; } return out; }
/** Building blocks that are meant to be used everywhere. Anything else belongs to one file. */
const SHARED = new Set("acts answer answers ball-area av bat btn bub dialog dim dots drop feed field g-where grow h-tl h-tower hint hud item keycap keys lid list mini-logo mono opt p-status p-top pause phone phone-layer photo post results row row-nav scroll seg set-body share sheet skip strip table tabs thread threads title top track tracks v-list verdict whisper".split(" "));
describe("the style sheet", () => {
  it("gives a name to one thing only", () => {
    const own = new Set<string>(), used = new Map<string, Set<string>>(); for (const [sel] of rules(css + phone)) for (const x of sel.split(/,(?![^(]*\))/)) { const m = /^\.([\w-]+)$/.exec(x.trim()); if (m) own.add(m[1]!); }
    for (const f of readdirSync(root, { recursive: true, encoding: "utf8" })) if (f.endsWith(".ts") && !f.startsWith("dev")) for (const m of readFileSync(new URL(f, root), "utf8").matchAll(/class: (`[^`]*`|"[^"]*")|(?:layer|classList\.(?:add|toggle))\((`[^`]*`|"[^"]*")/g)) for (const c of (m[1] ?? m[2])!.slice(1, -1).replace(/\$\{[^}]*\}/g, " ").split(/\s+/)) if (c) used.set(c, (used.get(c) ?? new Set()).add(f));
    const twice = [...own].filter((c) => !SHARED.has(c) && (used.get(c)?.size ?? 0) > 1).map((c) => `${c}: ${[...used.get(c)!].join(", ")}`); expect(twice).toEqual([]); expect(own.size).toBeGreaterThan(200);
  });
  it("closes every bracket", () => { for (const s of [css, phone]) { let d = 0; for (const c of s) { if (c === "{") d++; if (c === "}") d--; expect(d).toBeGreaterThanOrEqual(0); } expect(d).toBe(0); } });
  /* The layouts for phones are switched on by a class and not by the width of the window, so that nothing in there can change the page on a desk. */
  it("keeps the phone's layouts on phones", () => { const mine = ["h-", "t-", "n-", "g-up", "ch-", "g-hero.n-", "view-row"], loose = rules(phone).map(([sel]) => sel).filter((sel) => !sel.split(/,(?![^(]*\))/).every((x) => /^\s*(\.(small|upright|thumbs|touch|hud\.thumbs|driving|pause|lefty|sliding|tilted|auto|arrows|known)\b)/.test(x) || mine.some((m) => x.trim().startsWith(`.${m}`)))); expect(loose).toEqual([]); expect(phone).not.toMatch(/@media/); });
});
