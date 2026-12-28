/**
 * The command line of the game server. `npm run server` runs it from the sources, `npm run build:server` packs it into one
 * file for a machine that has nothing but Node. Two more words do something else instead: `backup <folder> [how many to keep]`
 * copies the accounts file, and `measure` says how many cars this machine carries.
 */
import { readdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { serve } from "./main.ts";
import { measure } from "./measure.ts";
import { copyFile } from "./sqlite.ts";

const E = process.env, db = E.SRL_DB || "data/srl.sqlite", num = (k: string): number | undefined => { if (!E[k]) return undefined; const v = Number(E[k]); if (!Number.isFinite(v) || v < 0) { console.error(`${k} has to be a number, not "${E[k]}".`); process.exit(1); } return v; };
const [what, to = "backup", keep = "14"] = process.argv.slice(2);
if (what === "backup") {
  const name = (t: number) => `srl-${new Date(t).toISOString().slice(0, 19).replace(/[-:]/g, "").replace("T", "-")}.sqlite`, file = join(to, name(Date.now())); copyFile(db, file); console.log(`Copied ${db} to ${file}`);
  for (const old of readdirSync(to).filter((f) => /^srl-\d{8}-\d{6}\.sqlite$/.test(f)).sort().slice(0, -Math.max(1, Number(keep) || 14))) rmSync(join(to, old));
} else if (what === "measure") { const m = await measure(); console.log(`${m.cars} cars (one step of 12 cars takes ${m.step.toFixed(2)} ms)`); }
else {
  const s = await serve({ port: num("PORT") ?? 8787, ...(E.SRL_HOST ? { host: E.SRL_HOST } : {}), db, dist: E.SRL_DIST || "dist", origins: (E.SRL_ORIGINS ?? "").split(",").map((x) => x.trim()).filter(Boolean), trustProxy: E.SRL_TRUST_PROXY === "1", patience: num("SRL_PATIENCE"), cars: num("SRL_CARS"), people: num("SRL_PEOPLE"), makers: E.SRL_LABS, warm: true }).catch((e: Error & { code?: string }) => { console.error(e.code === "EADDRINUSE" ? `Port ${E.PORT || 8787} is taken. Is the game running already? PORT=8788 picks another one.` : e); process.exit(1); });
  console.log(`SRL server on http://${E.SRL_HOST || "localhost"}:${s.port}`); let going = false; for (const sig of ["SIGINT", "SIGTERM"] as const) process.on(sig, () => { if (going) return; going = true; void s.stop().then(() => process.exit(0)); });
}
