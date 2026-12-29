/**
 * One HTML file with everything inside: no server, no downloads, plays from anywhere. Online play is off in it.
 * `vite.page.config.ts` makes the same page with its heavy parts beside it, for a host that limits the size of a file. It opens
 * sooner too, because voices and models are fetched when they are needed.
 */
import { createHash } from "node:crypto";
import { defineConfig, type Plugin } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";
import { stamp } from "./tools/stamp.ts";

/** The 91 printable characters that need no care in a script. Two of them carry 13 bits, where base64 carries 12. */
const SET = Array.from({ length: 94 }, (_, i) => String.fromCharCode(33 + i)).filter((c) => !"\"\\<".includes(c)).join("");
export function tight(b: Uint8Array): string { let acc = 0, bits = 0; const out: string[] = []; for (const x of b) { acc |= x << bits; bits += 8; if (bits >= 13) { const v = acc & 8191; out.push(SET[v % 91]! + SET[Math.floor(v / 91)]!); acc >>>= 13; bits -= 13; } } if (bits) out.push(SET[acc % 91]! + SET[Math.floor(acc / 91)]!); return out.join(""); }
/** Runs in the page. It stands where the address of a file would be: bytes() for src/client/bytes.ts, and a real address where a picture or a film needs one. Nothing is unpacked before that, because most files are never needed in one evening. */
export const LOOSE = `(()=>{const S=${JSON.stringify(SET)},T=new Uint8Array(128);for(let i=0;i<91;i++)T[S.charCodeAt(i)]=i;globalThis.__file=(m,n,s)=>{let u="";const bytes=()=>{const b=new Uint8Array(n);let a=0,k=0,o=0;for(let i=0;i<s.length&&o<n;i+=2){a|=(T[s.charCodeAt(i)]+T[s.charCodeAt(i+1)]*91)<<k;k+=13;while(k>=8&&o<n){b[o++]=a&255;a>>>=8;k-=8}}return b};return{bytes,toString(){if(!u){const b=bytes();let t="";for(let i=0;i<n;i+=8190)t+=btoa(String.fromCharCode.apply(null,b.subarray(i,i+8190)));u="data:"+m+";base64,"+t}return u}}};const P={};globalThis.__far=(n,p,i)=>({bytes:()=>(P[p]??=fetch(p).then(r=>{if(!r.ok)throw new Error(r.status+" "+p);return r.text()}).catch(e=>{delete P[p];throw e})).then(t=>__file("",n,t.split("\\n",i+1)[i]).bytes())})})()`;
/** What the game only ever reads as bytes, and never needs an address for. */
const LATER = new Set(["application/octet-stream", "audio/mpeg"]);
/** So much goes into one file beside the page. Small ones share it, in the order they come in, which keeps the lines of one person together. */
const PART = 420e3; interface Part { lines: string[]; size: number; /** Stands for its name until that is known. */ key: string }
/** Packs the files more tightly than base64 does, about 8 % smaller. Fonts stay as they are, because they sit in the style sheet. With `beside`, voices and models go into text files next to the page, one packed file to a line. They are named after what is in them, so an update only brings the ones that changed. */
const dense = (beside: boolean): Plugin => ({
  name: "srl-dense", enforce: "post",
  generateBundle: { order: "post", handler(_, files) {
    for (const f of Object.values(files)) {
      if (f.type !== "asset" || !f.fileName.endsWith(".html")) continue; let n = 0; const keep: Record<string, Part> = {}, parts: Part[] = [], far = (b: Buffer, mime: string): string => { let now = keep[mime]; if (!now || now.size + b.length > PART) parts.push((now = keep[mime] = { lines: [], size: 0, key: `@@${parts.length}@@` })); now.lines.push(tight(b)); now.size += b.length; return `__far(${b.length},"${now.key}",${now.lines.length - 1})`; }; let html = (typeof f.source === "string" ? f.source : new TextDecoder().decode(f.source)).replace(/(["'`])data:([a-z0-9/+.-]+);base64,([A-Za-z0-9+/=]{400,})\1/g, (_all, _q, mime: string, data: string) => { const b = Buffer.from(data, "base64"); n++; return beside && LATER.has(mime) ? far(b, mime) : `__file("${mime}",${b.length},"${tight(b)}")`; });
      if (!n) this.error("nothing to pack in the single file"); let more = 0;
      for (const q of parts) { const text = q.lines.join("\n"), name = `parts/${createHash("sha256").update(text).digest("hex").slice(0, 12)}.txt`; this.emitFile({ type: "asset", fileName: name, source: text }); html = html.replaceAll(q.key, name); more += text.length; }
      f.source = html.replace(/<script type="module"/, () => `<script>${LOOSE}</script><script type="module"`); this.info(`${n} files packed, ${(f.source.length / 1048576).toFixed(1)} MiB${more ? `, and ${(more / 1048576).toFixed(1)} MiB in ${parts.length} files beside it` : ""}`);
    }
  } },
});
/** `beside`: the heavy parts lie next to the page. */
export const page = (beside: boolean) => defineConfig({ base: "./", mode: "single", define: stamp(), publicDir: false, plugins: [viteSingleFile({ removeViteModuleLoader: true }), dense(beside)], build: { target: "es2022", cssMinify: false /* the minifier folds font-stretch into `font`, which browsers reject */, outDir: beside ? "dist-page" : "dist-single", assetsInlineLimit: 1e8, chunkSizeWarningLimit: 20000 } });
export default page(false);
