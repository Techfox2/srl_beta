/** The contents of a file that belongs to the game. */
/** In the single-file build an address is the file itself, packed tightly (vite.single.config.ts). It turns into a real address where one is needed, for a picture or a film. */
interface Packed { bytes(): Uint8Array<ArrayBuffer> | Promise<Uint8Array<ArrayBuffer>> }
export async function bytesOf(url: string): Promise<Uint8Array<ArrayBuffer>> {
  if (typeof url !== "string") return (url as unknown as Packed).bytes();
  if (url.startsWith("data:")) { const s = atob(url.slice(url.indexOf(",") + 1)), b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); return b; }
  const r = await fetch(url); if (!r.ok) throw new Error(`${r.status} ${url}`); return new Uint8Array(await r.arrayBuffer());
}
