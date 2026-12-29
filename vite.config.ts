import { defineConfig, type Plugin } from "vite";
import { stamp } from "./tools/stamp.ts";
/** Home-screen data for the page, and a list of all built files so the service worker knows what is current. Not part of the single-file build. */
const app = (): Plugin => ({
  name: "srl-app",
  transformIndexHtml: () => [
    { tag: "link", attrs: { rel: "manifest", href: "./manifest.webmanifest" }, injectTo: "head" }, { tag: "link", attrs: { rel: "apple-touch-icon", href: "./icons/apple.png" }, injectTo: "head" },
    ...[["mobile-web-app-capable", "yes"], ["apple-mobile-web-app-capable", "yes"], ["apple-mobile-web-app-title", "SRL"], ["apple-mobile-web-app-status-bar-style", "black-translucent"]].map(([name, content]) => ({ tag: "meta", attrs: { name: name!, content: content! }, injectTo: "head" as const })),
  ],
  generateBundle(_, files) { this.emitFile({ type: "asset", fileName: "files.json", source: JSON.stringify(Object.keys(files).filter((f) => f.startsWith("assets/") && !f.endsWith(".mp4"))) }); },
});
/** `--mode app` builds the files for the iPhone app (app/). They lie on the phone, so there is nothing to install and nothing to keep copies of. */
export default defineConfig(({ mode }) => ({
  base: "./",
  plugins: mode === "app" ? [] : [app()],
  publicDir: mode === "app" ? false : "public",
  define: { ...stamp(), ...(mode === "app" ? { "import.meta.env.VITE_SERVER": JSON.stringify(process.env.SRL_SERVER ?? "") } : {}) },
  server: { port: 5173, host: "127.0.0.1", proxy: { "/ws": { target: "ws://127.0.0.1:8787", ws: true }, "/api": "http://127.0.0.1:8787" } },
  build: { outDir: mode === "app" ? "dist-app" : "dist", target: "es2022", cssMinify: false /* the minifier folds font-stretch into `font`, which browsers reject */, chunkSizeWarningLimit: 2000 },
}));
