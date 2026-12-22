import { defineConfig, type Plugin } from "vite";
/** Home-screen data for the page, and a list of all built files so the service worker knows what is current. Not part of the single-file build. */
const app = (): Plugin => ({
  name: "srl-app",
  transformIndexHtml: () => [
    { tag: "link", attrs: { rel: "manifest", href: "./manifest.webmanifest" }, injectTo: "head" }, { tag: "link", attrs: { rel: "apple-touch-icon", href: "./icons/apple.png" }, injectTo: "head" },
    ...[["mobile-web-app-capable", "yes"], ["apple-mobile-web-app-capable", "yes"], ["apple-mobile-web-app-title", "SRL"], ["apple-mobile-web-app-status-bar-style", "black-translucent"]].map(([name, content]) => ({ tag: "meta", attrs: { name: name!, content: content! }, injectTo: "head" as const })),
  ],
  generateBundle(_, files) { this.emitFile({ type: "asset", fileName: "files.json", source: JSON.stringify(Object.keys(files).filter((f) => f.startsWith("assets/") && !f.endsWith(".mp4"))) }); },
});
export default defineConfig({
  base: "./",
  plugins: [app()],
  server: { port: 5173, host: "127.0.0.1", proxy: { "/ws": { target: "ws://127.0.0.1:8787", ws: true }, "/api": "http://127.0.0.1:8787" } },
  build: { target: "es2022", cssMinify: false /* the minifier folds font-stretch into `font`, which browsers reject */, chunkSizeWarningLimit: 2000 },
});
