/** One HTML file with everything inside: no server, no downloads, plays from anywhere. Online play is off in it. */
import { defineConfig, type Plugin } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";

/** The 91 printable characters that need no care in a script. Two of them carry 13 bits, where base64 carries 12. */
const SET = Array.from({ length: 94 }, (_, i) => String.fromCharCode(33 + i)).filter((c) => !"\"\\<".includes(c)).join("");
export function tight(b: Uint8Array): string { let acc = 0, bits = 0; const out: string[] = []; for (const x of b) { acc |= x << bits; bits += 8; if (bits >= 13) { const v = acc & 8191; out.push(SET[v % 91]! + SET[Math.floor(v / 91)]!); acc >>>= 13; bits -= 13; } } if (bits) out.push(SET[acc % 91]! + SET[Math.floor(acc / 91)]!); return out.join(""); }
/** Runs in the page. It stands where the address of a file would be: bytes() for src/client/bytes.ts, and a real address where a picture or a film needs one. Nothing is unpacked before that, because most files are never needed in one evening. */
export const LOOSE = `(()=>{const S=${JSON.stringify(SET)},T=new Uint8Array(128);for(let i=0;i<91;i++)T[S.charCodeAt(i)]=i;globalThis.__file=(m,n,s)=>{let u="";const bytes=()=>{const b=new Uint8Array(n);let a=0,k=0,o=0;for(let i=0;i<s.length&&o<n;i+=2){a|=(T[s.charCodeAt(i)]+T[s.charCodeAt(i+1)]*91)<<k;k+=13;while(k>=8&&o<n){b[o++]=a&255;a>>>=8;k-=8}}return b};return{bytes,toString(){if(!u){const b=bytes();let t="";for(let i=0;i<n;i+=8190)t+=btoa(String.fromCharCode.apply(null,b.subarray(i,i+8190)));u="data:"+m+";base64,"+t}return u}}}})()`;
/** Packs the files more tightly than base64 does, about 8 % smaller. Fonts stay as they are, because they sit in the style sheet. */
const dense = (): Plugin => ({
  name: "srl-dense", enforce: "post",
  generateBundle: { order: "post", handler(_, files) {
    for (const f of Object.values(files)) {
      if (f.type !== "asset" || !f.fileName.endsWith(".html")) continue; let n = 0; const html = (typeof f.source === "string" ? f.source : new TextDecoder().decode(f.source)).replace(/(["'`])data:([a-z0-9/+.-]+);base64,([A-Za-z0-9+/=]{400,})\1/g, (_all, _q, mime: string, data: string) => { const b = Buffer.from(data, "base64"); n++; return `__file("${mime}",${b.length},"${tight(b)}")`; });
      if (!n) this.error("nothing to pack in the single file"); f.source = html.replace(/<script type="module"/, () => `<script>${LOOSE}</script><script type="module"`); this.info(`${n} files packed, ${(f.source.length / 1048576).toFixed(1)} MiB`);
    }
  } },
});
export default defineConfig({ base: "./", mode: "single", publicDir: false, plugins: [viteSingleFile({ removeViteModuleLoader: true }), dense()], build: { target: "es2022", cssMinify: false /* the minifier folds font-stretch into `font`, which browsers reject */, outDir: "dist-single", assetsInlineLimit: 1e8, chunkSizeWarningLimit: 20000 } });
