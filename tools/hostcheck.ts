/**
 * Is this server good enough to race on? Opens the page, then meets itself in a lobby and drives a race with two players, the way two browsers would.
 *   npm run hostcheck -- https://your-address             the page, the live line and one short race with ten rivals
 *   npm run hostcheck -- https://your-address accounts    also makes an account, takes a licence test with it and deletes it again
 */
import { randomBytes } from "node:crypto";
import { at, Driver, meet } from "./driver.ts";

const [given = "http://localhost:8787", ...more] = process.argv.slice(2), base = new URL(/^https?:/.test(given) ? given : `https://${given}`), live = `${base.protocol === "https:" ? "wss" : "ws"}://${base.host}/ws`, near = /^(localhost|127\.)/.test(base.hostname); let bad = 0;
const say = (ok: boolean | null, what: string): void => { if (ok === false) bad++; console.log(`${ok === false ? "  NO   " : ok ? "  ok   " : "       "}${what}`); };
const step = async (name: string, f: () => Promise<void>): Promise<void> => { console.log(`\n${name}`); try { await f(); } catch (e) { say(false, (e as Error).message); } };
const get = (path: string, headers: Record<string, string> = {}) => fetch(new URL(path, base), { headers });
type Health = { ok: boolean; online: number; rooms: number; cars: number; room: number; stepMs: number; behind: number };

console.log(`Checking ${base.origin}`);
await step("The page", async () => {
  const r = await get("/"), html = await r.text(); say(r.status === 200 && /<title>[^<]*SRL/.test(html), `The game's page answers (${r.status})`); say(near ? null : base.protocol === "https:", near ? "On this machine only, so it needs no https" : base.protocol === "https:" ? "The line is encrypted" : "Without https, passwords travel in the open, and browsers keep controllers and wheels away from the page");
  const js = /src="\.?\/?(assets\/[^"]+\.js)"/.exec(html)?.[1]; if (js) { const a = await get(js); await a.arrayBuffer(); const kept = /immutable/.test(a.headers.get("cache-control") ?? ""); say(kept ? true : near ? null : false, kept ? "Files are kept by the browser between visits" : "Browsers load all files again at every visit"); const how = a.headers.get("content-encoding"); say(how ? true : near ? null : false, how ? `Files are sent squeezed (${how})` : "Files are not sent squeezed"); } else say(false, "The page does not name its program");
  const list = await (await get("files.json")).json() as string[]; say(list.length > 50, `${list.length} files for playing without a line`); let film = ""; for (const f of list.filter((x) => x.endsWith(".js"))) if ((film = /ad-[\w-]+\.mp4/.exec(await (await get(f)).text())?.[0] ?? "")) break;
  const part = await get(`assets/${film}`, { Range: "bytes=0-99" }); say(part.status === 206 && (await part.arrayBuffer()).byteLength === 100, "Films can be asked for in parts, as iPhones do");
});
await step("The game server", async () => { const h = await (await get("/api/health")).json() as Health; say(h.ok, `It runs. ${h.online} people online, ${h.cars} cars driving, room for ${h.room} more`); });
if (more.includes("accounts")) await step("Accounts", async () => {
  const name = `Check ${randomBytes(3).toString("hex")}`, pass = randomBytes(9).toString("base64url"), a = new Driver(live, "Check"); await a.until(() => a.you, "an answer"); const t = performance.now(); a.say({ type: "register", name, pass, mail: "check@example.org" }); await a.until(() => a.you?.guest === false, "the new account"); say(true, `Made the account "${name}" in ${Math.round(performance.now() - t)} ms`); say(await a.until(() => a.heard.includes("rescue"), "the recovery code"), "Gives a recovery code"); const token = a.token; a.stop();
  const b = new Driver(live, "Check", token); await b.until(() => b.you, "an answer"); say(b.you!.name === name, "The device is remembered");
  b.say({ type: "exam", id: "stock/control", stage: 0 }); const v = (await b.until(() => b.result, "the end of a licence test", 90000)).exam; say(!!v && v.grade > 0 && b.you!.licence.tests["stock/control"] === v.grade, v ? `A licence test: ${v.grade ? `${["", "pass", "merit", "distinction"][v.grade]}, ${v.value.toFixed(1)} s round the cones` : `not passed (${v.why})`}` : "A licence test gave no verdict");
  const box = (method: string, body?: string): Promise<Response> => fetch(new URL("/api/save", base), { method, headers: { Authorization: `Bearer ${token}` }, ...(body ? { body } : {}) }), data = `SRLSAVE1.${randomBytes(30000).toString("base64url")}`, put = await box("PUT", JSON.stringify({ base: 0, data })), same = await (await box("GET")).json() as { rev?: number; data?: string }; say(put.status === 200 && same.rev === 1 && same.data === data, `Keeps a career of ${Math.round(data.length / 1000)} kB online (${put.status})`); say((await box("PUT", JSON.stringify({ base: 0, data }))).status === 409, "A device with an old copy can't overwrite a newer one");
  b.say({ type: "forget", pass: "wrong password" }); await b.until(() => b.errors.length, "an answer"); say(/password/.test(b.errors[0]!), "A wrong password is refused"); b.say({ type: "forget", pass }); await b.until(() => b.heard.includes("gone"), "the end of the account"); say(true, "Deleted it again"); say((await box("GET")).status === 401, "The career went with it"); b.stop();
});
await step("A race with two players and ten rivals (about a minute)", async () => {
  let h: Health | null = null; const look = setInterval(() => { void get("/api/health").then((r) => r.json()).then((x: Health) => { if (x.cars) h = { ...x, stepMs: Math.max(x.stepMs, h?.stepMs ?? 0), behind: Math.max(x.behind, h?.behind ?? 0) }; }, () => undefined); }, 2000), D = await meet(live, { bots: 10 }).finally(() => clearInterval(look)); for (const d of D) d.stop();
  const all = (f: (d: Driver) => number[]) => D.flatMap(f), ping = at(all((d) => d.pings), 0.5), swing = at(all((d) => d.pings), 0.95) - ping, gap = Math.max(...all((d) => d.gaps)), G = all((d) => d.gaps), rate = G.length / G.reduce((a, b) => a + b, 0), M = all((d) => d.margins), late = M.filter((m) => m < 0).length / M.length, slip = at(all((d) => d.slips), 0.95);
  say(D.every((d) => d.row && !d.row.out), "Both reached the finish"); say(ping < 150, `Round trip ${Math.round(ping)} ms, now and then ${Math.round(swing)} ms more${ping < 150 ? "" : ". The server is far away from here"}`); say(rate > 18 && gap < 0.6, `${rate.toFixed(1)} true pictures of the race a second, 20 are planned. Longest pause ${Math.round(gap * 1000)} ms`);
  say(late < 0.02, `${(late * 100).toFixed(1)}% of the steering came too late`); say(slip < 0.5, `19 of 20 corrections move your own car less than ${slip < 0.01 ? "a centimetre" : `${Math.ceil(slip * 100)} cm`}`); const last = h as Health | null; if (last) say(last.behind < 0.5, last.behind < 0.5 ? `The machine keeps up${last.stepMs ? `: one step of ${last.cars} cars takes ${last.stepMs.toFixed(2)} ms, the clock allows 4.17` : ""}` : `The machine lost ${last.behind.toFixed(1)} s in this race. It is too slow, or busy with something else`);
});
console.log(bad ? `\n${bad} ${bad > 1 ? "things are" : "thing is"} not right.` : "\nAll good."); process.exit(bad ? 1 : 0);
