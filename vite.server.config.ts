import { defineConfig } from "vite";
/** Packs the game server into one file. The machine that runs it needs Node and nothing else, no npm and no modules. */
export default defineConfig({
  publicDir: false, ssr: { noExternal: true },
  build: { ssr: "server/start.ts", outDir: "dist-server", target: "node22", minify: false, rolldownOptions: { output: { entryFileNames: "server.mjs" } } },
});
