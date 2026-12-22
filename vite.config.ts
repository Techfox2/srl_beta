import { defineConfig } from "vite";
export default defineConfig({
  base: "./",
  server: { port: 5173, host: "127.0.0.1", proxy: { "/ws": { target: "ws://127.0.0.1:8787", ws: true }, "/api": "http://127.0.0.1:8787" } },
  build: { target: "es2022", cssMinify: false /* the minifier folds font-stretch into `font`, which browsers reject */, chunkSizeWarningLimit: 2000 },
});
