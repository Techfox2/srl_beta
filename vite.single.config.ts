/** One HTML file with everything inside: no server, no downloads, plays from anywhere. Online play is off in it. */
import { defineConfig } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";
export default defineConfig({ base: "./", mode: "single", publicDir: false, plugins: [viteSingleFile({ removeViteModuleLoader: true })], build: { target: "es2022", cssMinify: false /* the minifier folds font-stretch into `font`, which browsers reject */, outDir: "dist-single", assetsInlineLimit: 1e8, chunkSizeWarningLimit: 20000 } });
