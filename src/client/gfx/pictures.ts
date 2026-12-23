/** Pictures the scenery is made of: the people who watch, leaves, grass. Fetched once, before the first circuit is built. */
const files = import.meta.glob("../assets/scenery/*.webp", { query: "?url", import: "default", eager: true }) as Record<string, string>, got = new Map<string, HTMLImageElement>(); let asked: Promise<void> | null = null;
async function read(name: string, url: string): Promise<void> { const i = new Image(); i.src = url; await i.decode(); got.set(name, i); }
/** Never fails: a circuit without them is a poorer circuit, not a broken one. */
export const loadPictures = (): Promise<void> => (asked ??= Promise.all(Object.entries(files).map(([f, url]) => read(f.split("/").at(-1)!.replace(".webp", ""), url).catch((e) => { asked = null; console.error("picture", f, e); }))).then(() => undefined));
export const picture = (name: string): HTMLImageElement | null => got.get(name) ?? null;
