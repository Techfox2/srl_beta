/** Reads the files written by tools/people/bag.py: named arrays, rounded to a step, stored as running differences. */
import { bytesOf } from "../bytes.ts";
import { inflate } from "./carfile.ts";

type Row = [name: string, kind: "h" | "b" | "i", rows: number, perRow: number, step: number];
export interface Bag<M> { meta: M; /** 16 bit numbers times their step. */ f(name: string): Float32Array<ArrayBuffer>; /** Bytes. */ b(name: string): Uint8Array<ArrayBuffer>; /** Triangle corners. */ i(name: string): Uint16Array<ArrayBuffer>; has(name: string): boolean }

export const readBag = async <M>(url: string): Promise<Bag<M>> => openBag<M>(await bytesOf(url), url);
export async function openBag<M>(raw: Uint8Array<ArrayBuffer>, url: string): Promise<Bag<M>> {
  const n = new DataView(raw.buffer, raw.byteOffset).getUint32(4, true), meta = JSON.parse(new TextDecoder().decode(raw.subarray(8, 8 + n))) as M & { arrays: Row[] }, d = await inflate(raw.slice(8 + n)), at = new Map<string, { o: number; row: Row }>();
  let o = 0; for (const row of meta.arrays) { at.set(row[0], { o, row }); o += row[2] * row[3] * (row[1] === "b" ? 1 : 2); }
  if (o !== d.length) throw new Error(`${url}: ${d.length} bytes instead of ${o}`);
  const find = (name: string) => { const e = at.get(name); if (!e) throw new Error(`No "${name}" in ${url}`); return e; };
  return {
    meta, has: (name) => at.has(name),
    f(name) { const { o: s, row: [, , c, k, step] } = find(name), out = new Float32Array(c * k); for (let q = 0; q < k; q++) { let v = 0; const p = s + q * c * 2; for (let i = 0; i < c; i++) { const z = d[p + i]! | (d[p + c + i]! << 8); v = ((v + ((z >>> 1) ^ -(z & 1))) << 16) >> 16; out[i * k + q] = v * step; } } return out; },
    b(name) { const { o: s, row: [, , c, k] } = find(name), out = new Uint8Array(c * k); for (let q = 0; q < k; q++) { let v = 0; for (let i = 0; i < c; i++) { v = (v + d[s + q * c + i]!) & 255; out[i * k + q] = v; } } return out; },
    i(name) { const { o: s, row: [, , c] } = find(name), out = new Uint16Array(c); let hw = 0; for (let i = 0; i < c; i++) { const v = hw - (d[s + i]! | (d[s + c + i]! << 8)); out[i] = v; if (v === hw) hw++; } return out; },
  };
}
