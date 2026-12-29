import { bindings, defineConfig, exports } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

/** The Worker's name. It becomes part of the address: https://srl.<your account>.workers.dev */
const name = "srl";
export default defineConfig({
  worker: {
    name, entrypoint, compatibilityDate: "2026-12-17", compatibilityFlags: ["nodejs_compat"],
    // domains: ["race.example.org"],  // your own address, if its domain is in the same account
    assets: { runWorkerFirst: ["/ws", "/api/*", "/assets/*.mp4"] },
    env: {
      ASSETS: bindings.assets(),
      GAME: bindings.durableObject({ worker: name, exportName: "Game" }),
      /** Where the game server is built when the first player ever arrives: weur, eeur, enam, wnam, sam, apac, oc, afr or me. It never moves after that. */
      REGION: bindings.text("weur"),
      /** Most cars driving at once, over all races. */
      CARS: bindings.text("63"),
      /** Other pages that may connect, separated by commas. */
      ORIGINS: bindings.text(""),
      /** Accounts that read what players write under TFX Labs, separated by commas. They are kept at Cloudflare and not in here, because this file is open to everybody. See docs/hosting.md. */
      LABS: bindings.secret(),
      /** Letters for lost passwords. They need a domain of yours in this account, set up under Email Sending, and the Workers Paid plan. See docs/hosting.md. */
      // MAIL: bindings.sendEmail(), MAIL_FROM: bindings.text("steward@example.org"),
    },
    exports: { Game: exports.durableObject({ storage: "sqlite" }) },
    /** Errors are kept, single visits are not: such a record holds the address, the town and the browser of a player. To watch visits while they happen: `npx cf observability tail`. */
    observability: { enabled: true, logs: { enabled: true, invocationLogs: false }, traces: { enabled: false } },
  },
});
