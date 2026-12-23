/** Who hears about you, and what they say: the rules behind the feed. Free of the browser, so that the tests can post. */
import { rng } from "../../sim/math.ts";
import { type Comment, type MyPost, persist, save, type Social } from "../store.ts";
import type { Night } from "./life.ts";
import { APEX, BACK, BINS, FAN, FANS, FRIEND, FRIENDS, HATER, HATERS, type How, OTHER, REPLIES, STATIC, THANKS, THRILLED, TONED, WALL, type WallPost } from "./wall.ts";

const C = () => save.career;
export const S = (): Social => C().social, knows = (k: string): boolean => C().mem.includes(k), note = (k: string): void => { if (!knows(k)) C().mem.push(k); };
/** Everybody who follows you, the ones from after the call included. */
export const followers = (): number => S().fans + (C().ended ? Math.round(C().pro.fame * 1000) : 0);
export const many = (n: number): string => (n >= 1e6 ? `${(n / 1e6).toFixed(1)} million` : n >= 10000 ? `${Math.round(n / 1000)},000` : n.toLocaleString("en-GB"));
export const wall = (): WallPost[] => WALL({ name: save.driver.name || "driver", num: save.driver.num, night: C().totalNights }).filter((p) => p.from <= C().totalNights && (!p.needs || (p.needs.startsWith("seen:") ? C().seen.includes(p.needs.slice(5)) : knows(p.needs))));
export const howOf = (o: Pick<Night, "pos" | "out">): How => (o.out ? "out" : o.pos === 1 ? "win" : o.pos <= 3 ? "pod" : o.pos <= 12 ? "ok" : "bad");

/** After a race: people come and go, a bet is settled, and there is something to write about. */
export function told(o: Night, gained: number, casimir: number): void {
  const s = S(), how = howOf(o), k = 1 + C().stage * 0.8, r = rng(C().seed + C().totalNights * 77), up = { win: 240, pod: 130, ok: 34, bad: 7, out: 58 }[how] * k * (0.7 + r() * 0.7), before = wall().length; s.fans = Math.round(s.fans + up - (how === "bad" ? r() * 6 : 0)); s.last = { n: C().totalNights, how, pos: o.pos, track: o.track, gained };
  if (knows("bet:open")) { C().mem = C().mem.filter((x) => x !== "bet:open"); note(!o.out && o.pos < casimir ? "bet" : "bet:lost"); } if (wall().some((p) => p.from === C().totalNights) || wall().length > before) s.news++;
}

/** Puts words, and perhaps a picture, in front of everybody. */
export function publish(picture: string, words: string, tone: number): MyPost {
  const s = S(), L = s.last!, how = L.how, r = rng(C().seed + C().totalNights * 131 + tone * 17 + s.posts.length), used = new Set(s.posts.slice(-9).flatMap((p) => p.com.map((c) => c.t))), com: Comment[] = [], from = (l: readonly [string, string][], k: number, n: number): void => { for (let i = 0; i < n; i++) { const free = l.filter(([w, t]) => !used.has(t) && !s.blocked.includes(w) && !com.some((c) => c.w === w)); if (!free.length) return; const [w, t] = free[Math.floor(r() * free.length)]!; com.push({ w, t, k }); used.add(t); } };
  from(FRIENDS[how], FRIEND, 2 + Math.floor(r() * 2)); from(FANS[how], FAN, Math.min(3, Math.floor(Math.log10(Math.max(10, followers()))) - 1 + Math.floor(r() * 2))); from(TONED[tone] ?? TONED[4]!, OTHER, 1); if (r() < (tone === 3 ? 0.95 : how === "win" || tone === 0 ? 0.7 : 0.4) && C().totalNights > 1) from(HATERS[how], HATER, 1);
  if (C().totalNights > 1 && s.apex < APEX.length && !s.blocked.includes("apex.police")) { com.splice(1 + Math.floor(r() * 2), 0, { w: "apex.police", t: APEX[s.apex]!.t, k: HATER }); s.apex++; } if (C().totalNights > 2 && s.bins < BINS.length && r() < 0.75) { com.push({ w: "bins.thursday", t: BINS[s.bins]!, k: OTHER }); s.bins++; } if (r() < 0.4) from(STATIC, OTHER, 1);
  const post: MyPost = { n: C().totalNights, pic: picture, t: words, tone, how, likes: Math.max(4, Math.round(followers() * (0.18 + r() * 0.2) * (picture ? 1.5 : 1) * [1, 1.15, 1.3, 0.9, 1.1][tone]!)), com }; s.posts.push(post); if (s.posts.length > 40) s.posts.shift(); s.fans += Math.round((6 + r() * 20) * (1 + C().stage * 0.6) * (picture ? 1.5 : 1)); s.last = null; if (knows("bet:lost") && /breakfast/i.test(words)) { C().mem = C().mem.filter((x) => x !== "bet:lost"); note("bet:paid"); } persist(true); return post;
}
/** What you can write below a comment, and what the other one says to that. */
export function answers(c: Comment, i: number): { t: string; then: string; flag?: string }[] { if (c.w === "SRL") return []; if (c.w === "apex.police") return APEX.find((a) => a.t === c.t)?.say ?? []; if (c.k === HATER) return BACK[c.w] ?? []; const own = REPLIES[c.w]; if (own) return own.filter((x) => x.flag !== "bet:open" || (!knows("bet:open") && !knows("bet") && !knows("bet:lost"))); return THANKS.map((t, k) => ({ t, then: THRILLED[(i * 5 + k * 2 + c.t.length) % THRILLED.length]! })); }
