/** Photographs from your own races, for the phone. They are kept in this browser, beside the save, and never leave it. */
import { room, save } from "./store.ts";

export interface Photo { id: string; /** Whose career it belongs to, by its seed. */ c: number; /** Race night, counted over the whole career. */ n: number; title: string; src: string }
const KEY = "srl.photos", MOST = 12; let all: Photo[] | null = null;
function read(): Photo[] { if (all) return all; try { const v: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]"); all = Array.isArray(v) ? v.filter((p): p is Photo => typeof p?.id === "string" && typeof p.src === "string" && /^data:image\/(webp|jpeg|png);base64,/.test(p.src)).slice(-MOST * 6) : []; } catch { all = []; } return all; }
/** Full storage costs the oldest pictures, not the career. */
function write(): void { while (all) { try { localStorage.setItem(KEY, JSON.stringify(all)); return; } catch { if (!all.length) return; all.shift(); } } }
room.make = () => { if (!read().length) return false; all!.shift(); try { localStorage.setItem(KEY, JSON.stringify(all)); } catch { return false; } return true; };
/** The pictures of a career that is gone. */
export function forget(seed: number): void { all = read().filter((p) => p.c !== seed); write(); }
/** Keeps those of these careers and no others: the rest of the house has moved out. */
export function only(seeds: number[]): void { all = read().filter((p) => seeds.includes(p.c)); if (all.length) write(); else try { localStorage.removeItem(KEY); } catch { /* nothing stored */ } }
export const photos = (): Photo[] => read().filter((p) => p.c === save.career.seed).reverse();
export const photo = (id: string): Photo | undefined => read().find((p) => p.id === id);
export function keep(list: { title: string; src: string }[], n: number): void { const c = save.career.seed; list.forEach((p, i) => read().push({ id: `${c}-${n}-${i}`, c, n, ...p })); const mine = read().filter((p) => p.c === c); /* The one in the frame stays. */ const framed = save.career.mem.find((x) => x.startsWith("frame:"))?.slice(6); for (const old of mine.filter((p) => p.id !== framed).slice(0, Math.max(0, mine.length - MOST))) all = read().filter((p) => p !== old); write(); }
export function discard(id: string): void { all = read().filter((p) => p.id !== id); write(); }
