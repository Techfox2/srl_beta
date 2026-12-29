/** What went wrong in this window. The last few complaints of the browser stay here, and go along when somebody reports a bug. Nothing leaves the page by itself. */
const heard: string[] = [];
/** One line. Of an address only the end is left: which file, and where in it. */
export const short = (s: string): string => s.replace(/\bhttps?:\/\/\S*\/([\w.-]*)(?:\?[^\s:]*)?/g, "$1").replace(/\s+/g, " ").trim().slice(0, 150);
export function note(s: string): void { const x = short(s); if (!x || heard.includes(x)) return; heard.push(x); if (heard.length > 3) heard.shift(); }
export const troubles = (): readonly string[] => heard;
if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
  addEventListener("error", (e) => { if (e.message) note(`${e.message} (${e.filename}:${e.lineno}:${e.colno})`); });
  addEventListener("unhandledrejection", (e) => { const r: unknown = e.reason; note(r instanceof Error ? `${r.name}: ${r.message} (${(r.stack ?? "").split("\n").find((l) => /:\d+:\d+/.test(l))?.trim() ?? "?"})` : String(r)); });
}
