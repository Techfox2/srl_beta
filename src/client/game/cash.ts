/** Money. There is one currency and one account: what the league and the sponsors pay goes in, and what you buy comes out, whoever sells it. */
import { type Career, save } from "../store.ts";

export const euro = (n: number): string => `€${n.toLocaleString("en-GB")}`;
/** What somebody has. A save keeps the league's pay and the sponsors' money apart. Nobody who plays gets to see that. */
export const cash = (c: Career = save.career): number => c.purse + c.pro.money;
/** Pays, or changes nothing if it is more than there is. */
export function spend(n: number, c: Career = save.career): boolean { if (cash(c) < n) return false; const own = Math.min(c.purse, n); c.purse -= own; if (n > own) c.pro = { ...c.pro, money: c.pro.money - (n - own) }; return true; }
/** The professional season counts with the sponsors' money alone, so what the league has paid moves there first. */
export function gather(c: Career = save.career): void { if (!c.purse) return; c.pro = { ...c.pro, money: c.pro.money + c.purse }; c.purse = 0; }
