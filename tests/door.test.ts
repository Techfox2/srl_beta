/** What the server has to survive: tracks that are traps, lines that say nothing, and accounts that go away in the middle of something. */
import { spawn } from "node:child_process";
import { request } from "node:http";
import vm from "node:vm";
import { afterEach, describe, expect, it, vi } from "vitest";
import { house, near } from "../server/address.ts";
import { Store } from "../server/db.ts";
import { Hub } from "../server/hub.ts";
import { serve } from "../server/main.ts";
import { openFile } from "../server/sqlite.ts";
import { rng } from "../src/sim/math.ts";
import { PROTOCOL, type LobbyState, type ResultRow, type ServerMsg } from "../src/sim/net.ts";
import { cleanTrack } from "../src/sim/share.ts";
import { trackProblems, type TrackSpec } from "../src/sim/track.ts";
import { BUILT_IN } from "../src/sim/tracks.data.ts";

const node = (x: number, z: number, y = 0, o?: 1) => ({ x, z, y, b: 0, w: 10, ...(o ? { o } : {}) }), settings = { track: "proving-oval", car: "stock", laps: 2, bots: 2, botSkill: 0.5, damage: 1, contact: true };
const newHub = (people = 400): Hub => { const H = new Hub(new Store(openFile(":memory:"))); H.people = people; return H; };
/** A player without a network. */
class Line {
  got: ServerMsg[] = []; open = true; private h: ReturnType<Hub["connect"]>;
  constructor(H: Hub, ip = "198.51.100.9") { this.h = H.connect({ ip, send: (m) => { if (typeof m === "string") this.got.push(JSON.parse(m) as ServerMsg); }, close: () => { this.open = false; } }); }
  /** Says something. What needs no password has been done afterwards. */ async say(m: object): Promise<void> { this.h.message(JSON.stringify(m)); for (let i = 0; i < 5; i++) await Promise.resolve(); }
  hang(): void { this.h.close(); }
  hello(name = "Ann", more: object = {}): Promise<void> { return this.say({ type: "hello", protocol: PROTOCOL, name, num: 7, ...more }); }
  async wait<T extends ServerMsg["type"]>(type: T): Promise<Extract<ServerMsg, { type: T }>> { for (let i = 0; i < 1500; i++) { const k = this.got.findIndex((m) => m.type === type); if (k >= 0) return this.got.splice(k, 1)[0] as never; await new Promise((r) => setTimeout(r, 5)); } throw new Error(`no ${type}; have ${JSON.stringify(this.got).slice(0, 400)}`); }
  get errors(): string[] { return this.got.flatMap((m) => (m.type === "error" ? [m.text] : [])); }
  async account(name: string): Promise<number> { await this.say({ type: "register", name, pass: "longenough", mail: "a@example.org" }); return Number((await this.wait("profile")).you.id.slice(1)); }
}
const lobbies = (H: Hub) => (H as unknown as { lobbies: Map<string, { host: string; members: { id: string }[] }> }).lobbies;
const later = (ms: number): void => { const t = Date.now() + ms; vi.spyOn(Date, "now").mockReturnValue(t); };
afterEach(() => { vi.restoreAllMocks(); });

describe("a track that is a trap", () => {
  /** With a limit from outside, because some of these never came to an end, and a test that hangs says nothing. */
  const inTime = <T>(f: () => T): T => { (globalThis as { job?: () => T }).job = f; return vm.runInThisContext("job()", { timeout: 3000 }) as T; };
  const scribble = (n: number, size: number, high: number, o?: 1) => { const r = rng(4); return Array.from({ length: n }, () => node((r() - 0.5) * size, (r() - 0.5) * size, r() * high, o)); }, tower = (o?: 1) => Array.from({ length: 670 }, (_, i) => node(Math.cos((i / 9) * Math.PI * 2) * 52, Math.sin((i / 9) * Math.PI * 2) * 52, (i / 9) * 7.5, o));
  const folds = (lanes: number, half: number, gap: number) => Array.from({ length: lanes * 2 }, (_, i) => node((i + (i >> 1)) % 2 ? half : -half, (i >> 1) * gap));
  it.each<[string, object, RegExp]>([
    ["all nodes on one spot", { nodes: Array.from({ length: 4 }, () => node(0, 0)) }, /one spot/], ["nodes a hair apart, with speedway walls", { nodes: [node(0, 0, 0, 1), node(1e-7, 0, 20, 1), node(1e-7, 1e-7, 0, 1), node(0, 1e-7, 20, 1)] }, /one spot/],
    ["thousands of kilometres", { nodes: folds(340, 6000, 30) }, /longer than 25 km/], ["a lap of the right length, scribbled on one spot", { nodes: scribble(690, 60, 0) }, /one spot/], ["the same with speedway walls and height", { nodes: scribble(690, 60, 400, 1) }, /one spot/], ["the same as an oval", { kind: "oval", nodes: scribble(690, 60, 400) }, /one spot/], ["a tower", { nodes: tower() }, /one spot/], ["a tower with speedway walls", { nodes: tower(1) }, /one spot/],
  ])("is refused before it costs the others anything: %s", (_, t, why) => { expect(() => inTime(() => cleanTrack({ kind: "road", ...t }))).toThrow(why); });
  it("tells the builder the reason too", () => { expect(trackProblems({ ...BUILT_IN[0]!, nodes: Array.from({ length: 4 }, () => node(5, 5)) } as TrackSpec)).toEqual(["All nodes lie on one spot. Pull them apart."]); });
  it("a long lap that is folded tightly is fine", () => {
    // More than twenty kilometres in lanes 32 m apart, and home along the side.
    const lanes = 44, half = 205, end = (lanes - 1) * 32, nodes: object[] = []; for (let i = 0; i < lanes; i++) { const z = i * 32, s = i % 2 ? -1 : 1; for (const q of [-1, -0.5, 0, 0.5, 1]) nodes.push(node(s * q * half, z)); if (i < lanes - 1) nodes.push(node(s * (half + 16), z + 16)); }
    nodes.push(node(-half - 50, end)); for (let z = end - 40; z >= 40; z -= 95) nodes.push(node(-half - 90, z)); nodes.push(node(-half - 50, 0));
    expect(inTime(() => cleanTrack({ kind: "road", margin: 2, nodes: nodes.map((n) => ({ ...n, w: 8 })) })).nodes).toHaveLength(nodes.length);
  });
  it("counts per address, so hanging up and dialling again earns no new tries", async () => {
    const H = newHub(), t = (i: number) => ({ ...settings, track: { ...BUILT_IN[4]!, margin: 3 + i / 10 } }); for (let i = 0; i < 4; i++) { const a = new Line(H); await a.hello(); await a.say({ type: "create", settings: t(i) }); expect(a.errors).toEqual([]); a.hang(); }
    const a = new Line(H), b = new Line(H, "203.0.113.4"), c = new Line(H, "192.168.0.4"); for (const [q, i] of [[a, 5], [b, 6], [c, 7]] as const) { await q.hello(); await q.say({ type: "create", settings: t(i) }); } expect(a.errors[0]).toMatch(/new tracks/); expect(b.errors).toEqual([]); expect(c.errors).toEqual([]);
  });
});

describe("who may come in", () => {
  it("knows a house by its address", () => {
    expect(house("::ffff:203.0.113.7")).toBe("203.0.113.7"); expect(house("2001:db8:1:2:3:4:5:6")).toBe(house("2001:0DB8:1:2::9")); expect(house("2001:db8:1:3::9")).not.toBe(house("2001:db8:1:2::9")); expect(house(house("2001:db8::1"))).toBe(house("2001:db8::1")); expect(house("2001:db8::1")).toBe("2001:db8:0:0::");
    for (const ip of ["127.0.0.1", "::1", "::ffff:127.0.0.1", "10.1.2.3", "192.168.1.9", "172.20.0.3", "fd12:3456::1", "fe80::1%eth0", "?", ""]) expect(near(house(ip)), ip).toBe(true); for (const ip of ["203.0.113.7", "172.32.0.1", "11.0.0.1", "192.169.0.1", "2001:db8::1", "1.2.3.4"]) expect(near(house(ip)), ip).toBe(false);
  });
  it("one address can't fill the server, not even with a whole block of them", () => {
    const H = newHub(), a = Array.from({ length: 40 }, (_, i) => new Line(H, `2001:db8:7:7::${(i + 1).toString(16)}`)); expect(a.every((q) => q.open)).toBe(true); const more = new Line(H, "2001:db8:7:7:9::1"); expect(more.open).toBe(false); expect(more.errors[0]).toMatch(/your address/); expect(new Line(H, "2001:db8:7:8::1").open).toBe(true);
    a[0]!.hang(); expect(new Line(H, "2001:db8:7:7:9::1").open).toBe(true); const S = newHub(20); for (let i = 0; i < 10; i++) expect(new Line(S).open).toBe(true); expect(new Line(S).open).toBe(false); expect(new Line(S, "203.0.113.4").open).toBe(true);
  });
  it("behind a proxy that says nothing, or at home, everybody has the same address and gets in", () => { const H = newHub(); for (let i = 0; i < 90; i++) expect(new Line(H, i % 2 ? "::ffff:127.0.0.1" : "192.168.0.2").open).toBe(true); });
  it("a line that never says hello is hung up soon, whatever else it says", async () => {
    const H = newHub(), mute = new Line(H), noisy = new Line(H), ann = new Line(H); await ann.hello(); H.tick(5000); expect([mute.open, noisy.open]).toEqual([true, true]); later(11e3); await noisy.say({ type: "ping", t: 1 }); H.tick(10000); expect([mute.open, noisy.open, ann.open]).toEqual([false, false, true]); expect(H.clients.size).toBe(1);
  });
});

describe("the lobby", () => {
  it("is still there for a host who enters its own code", async () => {
    const H = newHub(), a = new Line(H), b = new Line(H); await a.hello(); await b.hello("Bo"); await a.say({ type: "create", settings }); const [code, L] = [...lobbies(H)][0]!, host = L.host; await a.say({ type: "join", code: ` ${code.toLowerCase()}` }); expect(lobbies(H).get(code)?.host).toBe(host); expect(a.errors).toEqual([]); await b.say({ type: "join", code }); expect(b.errors).toEqual([]); expect(L.members).toHaveLength(2); a.got.length = 0; await a.say({ type: "join", code }); H.tick(5000); expect(((await a.wait("lobby")).lobby as LobbyState).members.map((m) => m.host)).toEqual([true, false]);
  });
  it("can't be opened, joined or left for a race while the password is still being checked", async () => {
    const H = newHub(), a = new Line(H), b = new Line(H); await a.hello(); await b.hello("Bo"); await b.say({ type: "create", settings }); const code = [...lobbies(H).keys()][0]!, wait = a.account("Early"); for (const m of [{ type: "create", settings }, { type: "join", code }, { type: "queue", car: "stock", ranked: false, stage: 0 }, { type: "exam", id: "stock/control", stage: 0 }]) await a.say(m); expect(a.errors).toEqual(Array(4).fill("One moment. Your password is still being checked."));
    const id = await wait; expect(lobbies(H).size).toBe(1); await a.say({ type: "create", settings }); expect([...lobbies(H).values()].at(-1)!.host).toBe(`u${id}`); await a.say({ type: "set", settings: { ...settings, laps: 3 } }); expect(a.errors).toHaveLength(4);
  });
  it("a line that breaks while it signs in sends nobody else away", async () => { const H = newHub(), a = new Line(H), b = new Line(H); await a.hello(); await a.account("Nova"); await b.hello(); const login = vi.spyOn(H.store, "login"); await b.say({ type: "login", name: "Nova", pass: "longenough" }); b.hang(); await login.mock.results[0]!.value; for (let i = 0; i < 5; i++) await Promise.resolve(); expect(a.open).toBe(true); expect(a.errors).toEqual([]); });
});

describe("an account that is deleted", () => {
  it("leaves its number to nobody, also after a restart", async () => {
    const file = openFile(":memory:"), st = new Store(file), a = await st.register("First", "longenough"), b = await st.register("Second", "longenough"); expect([a.id, b.id]).toEqual([1, 2]); await st.forget(b.id, "longenough"); await st.forget(a.id, "longenough"); const again = new Store(file), c = await again.register("Third", "longenough"); expect(c.id).toBe(3); expect((await again.register("Fourth", "longenough")).id).toBe(4); await expect(again.register("third", "longenough")).rejects.toThrow(/taken/);
  });
  it("takes nobody else's licence down with it, and goes into the books without its name", async () => {
    const H = newHub(); H.patience = -1; const a = new Line(H), b = new Line(H), c = new Line(H); await a.hello(); await b.hello("Bo"); await c.hello("Cy"); await a.account("Leaver"); for (const q of [a, b]) await q.say({ type: "queue", car: "stock", ranked: false, stage: 0 }); let now = performance.now() + 2000; H.tick(now); await a.wait("race"); await b.wait("race"); for (const q of [a, b]) await q.say({ type: "loaded" }); const room = [...H.rooms][0]!; for (let i = 0; i < 400 && room.race.phase !== "run"; i++) H.tick((now += 50)); expect(room.race.phase).toBe("run");
    await a.say({ type: "leave" }); await a.say({ type: "forget", pass: "longenough" }); await a.wait("gone"); const next = await c.account("Newcomer"); await b.say({ type: "leave" }); H.tick((now += 50)); expect(H.rooms.size).toBe(0);
    expect(H.store.licence(next)).toMatchObject({ pen: 0, clean: 0 }); expect(H.store.byId(next)).toMatchObject({ strikes: 0, xp: 0 }); const kept = (H.store as unknown as { sql: { all(q: string): { result: string }[] } }).sql.all("SELECT result FROM races"); expect(kept).toHaveLength(1); expect(kept[0]!.result).not.toMatch(/Leaver/); expect((JSON.parse(kept[0]!.result) as ResultRow[]).filter((r) => r.id === "gone").map((r) => r.name)).toEqual(["Former driver"]);
  }, 30000);
  it("can't bring the server down with an upload that was on its way", async () => {
    const S = await serve({ port: 0, db: ":memory:", dist: "nowhere", origins: [], trustProxy: false }); try {
      const st = S.hub.store, slowly = async (method: string, path: string, body: string, token: string, inBetween: () => Promise<unknown>): Promise<number> => { const q = request({ port: S.port, host: "127.0.0.1", method, path, headers: { Authorization: `Bearer ${token}`, "Content-Length": Buffer.byteLength(body) } }), done = new Promise<number>((ok, no) => { q.on("response", (r) => { r.resume(); ok(r.statusCode!); }); q.on("error", no); }); q.write(body.slice(0, 9)); await new Promise((r) => setTimeout(r, 120)); await inBetween(); q.end(body.slice(9)); return done; };
      const save = JSON.stringify({ base: 0, data: `SRLSAVE1.${"a".repeat(40)}` }), letter = JSON.stringify({ text: "Hello there", name: "x" }); let u = await st.register("Mover", "longenough"), t = st.issue(u.id); expect(await slowly("PUT", "/api/save", save, t, () => st.forget(u.id, "longenough"))).toBe(401); u = await st.register("Writer", "longenough"); t = st.issue(u.id); expect(await slowly("POST", "/api/feedback", letter, t, () => st.forget(u.id, "longenough"))).toBe(200); expect(st.told(1e9).map((w) => w.guest)).toEqual([true]);
      // Whatever else goes wrong in there, a full disk for example, is the end of one request and not of the server.
      u = await st.register("Unlucky", "longenough"); t = st.issue(u.id); vi.spyOn(console, "error").mockImplementation(() => undefined); vi.spyOn(st, "keep").mockImplementation(() => { throw new Error("disk full"); }); expect(await slowly("PUT", "/api/save", save, t, async () => undefined)).toBe(500); expect((await fetch(`http://127.0.0.1:${S.port}/api/health`)).ok).toBe(true);
    } finally { await S.stop(); }
  }, 20000);
});

describe("results", () => {
  it("a lapped car stays behind whoever drove all laps, and the table says how many it is down", async () => {
    const H = newHub(), a = new Line(H); await a.hello(); await a.say({ type: "create", settings }); await a.say({ type: "start" }); await a.wait("race"); await a.say({ type: "loaded" }); const room = [...H.rooms][0]!, R = room.race; let now = performance.now(); for (let i = 0; i < 400 && R.phase !== "run"; i++) H.tick((now += 50)); const over = (car: number, at: number, laps: number, rolled: number) => Object.assign(R.st[car]!, { finished: R.startAt + at, lap: laps + 1, prog: (laps + rolled) * R.track.length, penalty: 0 });
    over(0, 100, 2, 1.7); over(1, 134, 2, 0.1); over(2, 100.7, 1, 1.4); R.end(); H.tick((now += 50)); const rows = (await a.wait("result")).rows; expect(rows.map((r) => r.car)).toEqual([0, 1, 2]); expect(rows.map((r) => r.down)).toEqual([undefined, undefined, 1]);
  }, 20000);
});

it("a port that is taken is a plain sentence, and nothing keeps running", async () => {
  const S = await serve({ port: 0, host: "127.0.0.1", db: ":memory:", dist: "nowhere", origins: [], trustProxy: false }); try {
    await expect(serve({ port: S.port, host: "127.0.0.1", db: ":memory:", dist: "nowhere", origins: [], trustProxy: false })).rejects.toMatchObject({ code: "EADDRINUSE" });
    const p = spawn(process.execPath, ["server/start.ts"], { env: { ...process.env, PORT: String(S.port), SRL_HOST: "127.0.0.1", SRL_DB: ":memory:", NODE_NO_WARNINGS: "1" } }); let said = ""; p.stderr.on("data", (d: Buffer) => { said += d.toString(); }); expect(await new Promise((r) => p.once("exit", r))).toBe(1); expect(said).toMatch(/^Port \d+ is taken\./); expect(said).not.toMatch(/ at /);
  } finally { await S.stop(); }
}, 30000);
