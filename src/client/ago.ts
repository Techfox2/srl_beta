/** When somebody was last here, the way people say it. */
export function ago(at: number, now = Date.now()): string {
  if (!at) return ""; const day = (t: number): number => { const d = new Date(t); return Math.round(new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12).getTime() / 864e5); }, n = day(now) - day(at);
  return n <= 0 ? "today" : n === 1 ? "yesterday" : n < 14 ? `${n} days ago` : new Date(at).toLocaleDateString("en-GB", { day: "numeric", month: "long", ...(n > 300 ? { year: "numeric" } : {}) });
}
