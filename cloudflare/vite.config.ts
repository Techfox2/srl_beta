import { cloudflare } from "@cloudflare/vite-plugin";
import { defineConfig } from "vite";
/** The page itself is not built here: `npm run build` in the main folder makes it, for this host and for every other. */
export default defineConfig({ plugins: [cloudflare()], publicDir: "../dist", server: { fs: { allow: [".."] } } });
