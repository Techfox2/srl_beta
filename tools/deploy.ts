/**
 * Puts the game on your own server over SSH. Needs ssh and tar on this computer (Windows 10 and later have both) and a Linux with systemd on the other end.
 *   npm run deploy -- user@server --domain race.example.org     the first time; later without the domain
 *   npm run deploy -- user@server --status                      what is running there
 *   npm run deploy -- user@server --back                        back to the version from before
 *   npm run deploy -- user@server --backup                      copies the accounts to this computer
 *   npm run deploy -- user@server --accounts file.sqlite        puts an accounts file on the server, for example one from Cloudflare
 * Also: --port 2222 and --key path for ssh, --now to end running races, --as-is to send what is already built.
 */
import { execFileSync, spawnSync, type SpawnSyncOptions } from "node:child_process";
import { closeSync, cpSync, existsSync, mkdirSync, openSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";

const stop = (why: string): never => { console.error(`\nSTOP: ${why}`); process.exit(1); }, args = process.argv.slice(2);
const take = (k: string): string | undefined => { const i = args.indexOf(k); if (i < 0) return undefined; const v = args[i + 1]; if (!v || v.startsWith("--")) stop(`${k} needs something behind it.`); args.splice(i, 2); return v; }, flag = (k: string): boolean => { const i = args.indexOf(k); if (i >= 0) args.splice(i, 1); return i >= 0; };
// Without the lone "--" npm keeps the options for itself, and a "--back" would turn into a new version. In PowerShell older versions of npm lose it, unless it is in quotes.
const kept = ["--domain", "--port", "--accounts", "--now", "--as-is", "--status", "--back", "--backup"].filter((k) => process.env[`npm_config_${k.slice(2).replaceAll("-", "_")}`]); if (kept.length) stop(`npm kept ${kept.join(" and ")} for itself, so nothing was done. Write "--" with its quotes in front of the server: npm run deploy "--" user@server ${kept[0]} ...`);
const domain = take("--domain"), port = take("--port"), key = take("--key"), accounts = take("--accounts"), now = flag("--now"), asIs = flag("--as-is"), act = ["--status", "--back", "--backup"].filter(flag)[0], target = args[0] ?? "";
if (args.length !== 1) stop(args.length ? `I do not know ${args.slice(1).join(" ")}.` : "Say where: npm run deploy -- user@server");
if (!/^([\w.-]+@)?[\w][\w.-]*$/.test(target) && !/^([\w.-]+@)?\[?[0-9a-f:]+\]?$/i.test(target)) stop(`"${target}" is no address for ssh.`); if (domain && !/^[a-z0-9]([a-z0-9.-]*[a-z0-9])?\.[a-z]{2,}$/i.test(domain)) stop(`"${domain}" is no domain. Write it without https:// and without a path.`); if (port && !/^\d+$/.test(port)) stop("The port is a number."); for (const file of [accounts, key]) if (file && !existsSync(file)) stop(`There is no file ${file}.`);
/** Everything that goes into the shell on the other end is checked above or quoted here. */
const q = (s: string): string => `'${s.replaceAll("'", `'\\''`)}'`, opts = ["-o", "ServerAliveInterval=15", ...(port ? ["-p", port] : []), ...(key ? ["-i", key] : [])];
const run = (cmd: string, a: string[], o: SpawnSyncOptions = {}): number => { const r = spawnSync(cmd, a, { stdio: "inherit", ...o }); if (r.error) stop(`${cmd} does not start: ${r.error.message}`); return r.status ?? 1; };
const ssh = (line: string, o: SpawnSyncOptions = {}, tty = false): number => run("ssh", [...opts, ...(tty && process.stdin.isTTY ? ["-t"] : []), target, line], o);
const npm = (script: string): void => { const cli = process.env.npm_execpath; if (cli ? run(process.execPath, [cli, "run", script]) : run("npm", ["run", script], { shell: true })) stop(`"npm run ${script}" failed, so nothing was sent.`); };

let name = `${new Date().toISOString().slice(0, 19).replace(/[-:]/g, "").replace("T", "-")}`; const root = "dist-server/pack", full = !act && !accounts;
if (full && !asIs) { npm("build"); npm("build:server"); }
rmSync(root, { recursive: true, force: true }); mkdirSync(root, { recursive: true });
// Windows may have checked these out with its own line ends, and bash falls over them.
cpSync("deploy", join(root, "deploy"), { recursive: true }); for (const f of readdirSync(join(root, "deploy"))) writeFileSync(join(root, "deploy", f), readFileSync(join("deploy", f), "utf8").replaceAll("\r\n", "\n"));
if (accounts) cpSync(accounts, join(root, "accounts.sqlite")); if (full) {
  for (const f of ["dist/index.html", "dist-server/server.mjs"]) if (!existsSync(f)) stop(`${f} is missing. Leave out --as-is.`);
  cpSync("dist", join(root, "dist"), { recursive: true }); cpSync("dist-server/server.mjs", join(root, "server.mjs")); try { const git = (...a: string[]) => execFileSync("git", a, { stdio: ["ignore", "pipe", "ignore"] }).toString().trim(); name += `-${git("rev-parse", "--short", "HEAD")}${git("status", "--porcelain") ? "-changed" : ""}`; } catch { /* no git here, the date will do */ }
}
const pack = "dist-server/pack.tgz", there = `.srl-deploy-${name}`; if (run("tar", ["-czf", pack, "-C", root, ...readdirSync(root)], { env: { ...process.env, COPYFILE_DISABLE: "1" /* or a Mac adds its own small files */ } })) stop("tar failed."); if (full) console.log(`\nSending ${(readFileSync(pack).length / 1e6).toFixed(1)} MB to ${target}`);
const f = openSync(pack, "r"), sent = ssh(`rm -rf .srl-deploy-*; mkdir -m 700 ${q(there)} && tar -xzf - -C ${q(there)}`, { stdio: [f, "inherit", "inherit"] }); closeSync(f); rmSync(root, { recursive: true }); rmSync(pack); if (sent) stop("The server did not take the files. Can you get in with this command?  ssh " + [...opts.slice(2), target].join(" "));
const how = [...(act ? [act] : accounts ? ["--accounts", "accounts.sqlite"] : []), "--name", name, ...(domain ? ["--domain", domain] : []), ...(now ? ["--now"] : [])].map(q).join(" ");
const line = (then = ""): string => `cd ${q(there)} && if [ "$(id -u)" = 0 ]; then bash deploy/install.sh ${how}; else sudo bash deploy/install.sh ${how}; fi; c=$?; ${then}cd ..; rm -rf ${q(there)}; exit $c`;
if (act !== "--backup") process.exit(ssh(line(), {}, true));
// The copy belongs to the game's own user, so it is handed over first and fetched in a second step.
if (ssh(`cd ${q(there)} && umask 077 && s=; [ "$(id -u)" = 0 ] || s=sudo; $s bash deploy/install.sh ${how} > name && $s cat "$(tail -n 1 name)" > copy && cat name && exit 0; cd ..; rm -rf ${q(there)}; exit 1`, {}, true)) stop("No copy was made.");
mkdirSync("data/backup", { recursive: true }); const to = join("data/backup", `${basename(target.replace(/.*@/, "")).replace(/[^\w.-]/g, "_")}-${name}.sqlite`), out = openSync(to, "w", 0o600), got = ssh(`cat ${q(there)}/copy; c=$?; rm -rf ${q(there)}; exit $c`, { stdio: ["ignore", out, "inherit"] }); closeSync(out); if (got) stop("The copy did not arrive."); console.log(`Saved as ${to}. It holds names, password hashes and results, so keep it to yourself.`);
