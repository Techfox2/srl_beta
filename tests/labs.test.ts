import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { serve } from "../server/main.ts";
import { LETTER_MOST } from "../server/mailbox.ts";
import { tell, told } from "../src/client/feedback.ts";
import { save } from "../src/client/store.ts";
import { WORDS, type Word } from "../src/sim/net.ts";

let S: Awaited<ReturnType<typeof serve>>, url = "";
beforeAll(async () => { vi.stubGlobal("window", globalThis); S = await serve({ port: 0, db: ":memory:", dist: "nowhere", origins: ["https://page.example.org"], trustProxy: true, makers: " Maker One, maker two ,," }); url = `http://127.0.0.1:${S.port}/api/feedback`; save.server = `127.0.0.1:${S.port}`; }); afterAll(async () => { save.token = save.account = ""; await S.stop(); vi.unstubAllGlobals(); });
let n = 0; /** Everybody comes from an address of their own, unless a test says otherwise. */
const post = (body: unknown, o: { token?: string; ip?: string; origin?: string } = {}): Promise<Response> => fetch(url, { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body), headers: { "X-Forwarded-For": o.ip ?? `10.0.0.${++n}`, ...(o.token ? { Authorization: `Bearer ${o.token}` } : {}), ...(o.origin ? { Origin: o.origin } : {}) } });
const account = async (name: string): Promise<{ id: number; token: string }> => { const u = await S.hub.store.register(name, "longenough"); return { id: u.id, token: S.hub.store.issue(u.id) }; };
const list = async (token: string, q = ""): Promise<Word[]> => ((await (await fetch(url + q, { headers: { Authorization: `Bearer ${token}` } })).json()) as { rows: Word[] }).rows;

it("anybody can write, and only the makers can read", async () => {
  const maker = await account("Maker One"), robin = await account("Robin"); expect((await post({ about: "broken", text: "The kerb eats my car.", name: "Kim", on: "Phone, app" })).status).toBe(200); expect((await post({ about: "good", text: "The rain!", name: "Somebody else", on: "Computer" }, robin)).status).toBe(200);
  expect((await fetch(url)).status).toBe(401); expect((await fetch(url, { headers: { Authorization: "Bearer nonsense" } })).status).toBe(401); const no = await fetch(url, { headers: { Authorization: `Bearer ${robin.token}` } }); expect(no.status).toBe(403); expect(await no.text()).not.toContain("kerb");
  /* Newest first. Whoever is signed in writes under the name on their licence, whatever else they say. */ const rows = await list(maker.token); expect(rows.map(({ name, guest, about, on, text }) => ({ name, guest, about, on, text }))).toEqual([{ name: "Robin", guest: false, about: "good", on: "Computer", text: "The rain!" }, { name: "Kim", guest: true, about: "broken", on: "Phone, app", text: "The kerb eats my car." }]); expect(Date.now() - rows[0]!.at).toBeLessThan(5000); expect(await list((await account("Maker Two")).token)).toHaveLength(2);
});
it("the game sends it the same way, and says so when nobody answers", async () => {
  save.driver.name = "Kim"; save.account = save.token = ""; expect(await tell("idea", "A race on the Moon.\nAt night.")).toBe("sent"); expect(await told()).toBeNull(); const m = await S.hub.store.login("Maker One", "longenough"); save.account = "Maker One"; save.token = S.hub.store.issue(m.id); expect((await told())![0]).toMatchObject({ name: "Kim", guest: true, about: "idea", text: "A race on the Moon.\nAt night.", on: expect.stringMatching(/^(Computer|Phone|Tablet), browser, (PC|phone) graphics, \w+$/) });
  const port = save.server; save.server = "127.0.0.1:9"; expect(await tell("idea", "Hello?")).toBe("away"); expect(await told()).toBeNull(); save.server = port; save.account = save.token = "";
});
it("what goes along with a bug arrives whole, and without it the machine alone", async () => {
  const m = await S.hub.store.login("Maker One", "longenough"), on = `Version abc1234 | Monza, gt, race, seed 7, lap 2 of 5 | ${"x".repeat(300)}`; save.driver.name = "Kim"; save.account = save.token = ""; expect(await tell("broken", "The wall has a hole.", on)).toBe("sent"); expect((await list(S.hub.store.issue(m.id)))[0]).toMatchObject({ about: "broken", text: "The wall has a hole.", on });
});
it("what comes from outside is cut to size, and is only ever text", async () => {
  const { token } = await account("Maker Three"), M = S.hub.mailbox; M.makers = "Maker Three"; const first = async (): Promise<Word> => (await list(token))[0]!;
  await post({ about: "nonsense", text: `  <b>One</b>\r\nTwo\u0007\u202e\n\n\n\n\nThree  ${"x".repeat(9)}`, name: ` Rob\nin${"y".repeat(40)}`, on: "z".repeat(900) }); expect(await first()).toMatchObject({ about: "idea", text: "<b>One</b>\nTwo \n\nThree  xxxxxxxxx", name: "Rob inyyyyyyyyyyyyyy", on: "z".repeat(700) });
  await post({ text: "é".repeat(WORDS + 50) }); expect((await first()).text).toHaveLength(WORDS); const before = (await list(token)).length;
  for (const bad of ["", "nonsense", "null", "[]", "7", {}, { text: "" }, { text: " a " }, { text: 7 }, { text: ["hello"] }]) expect((await post(bad)).status, JSON.stringify(bad)).toBe(400); expect((await post({ text: "x".repeat(LETTER_MOST) })).status).toBe(413); expect(await list(token)).toHaveLength(before); expect((await fetch(url, { method: "DELETE" })).status).toBe(405); M.makers = " Maker One, maker two ,,";
});
it("nobody fills the box for the others", async () => {
  const { token } = await account("Loud"), said = async (o: object): Promise<number[]> => { const r: number[] = []; for (let i = 0; i < 7; i++) r.push((await post({ text: `Number ${i}` }, o)).status); return r; };
  expect(await said({ ip: "10.9.9.9" })).toEqual([200, 200, 200, 200, 200, 429, 429]); expect((await post({ text: "Me too" }, { ip: "10.9.9.8" })).status).toBe(200); /* An account counts by itself, wherever it writes from. */ expect(await said({ token })).toEqual([200, 200, 200, 200, 200, 429, 429]);
  const now = vi.spyOn(Date, "now"); const at = Date.now(); now.mockImplementation(() => at + 200e3); expect((await post({ text: "Later" }, { ip: "10.9.9.9" })).status).toBe(200); expect((await post({ text: "And again" }, { ip: "10.9.9.9" })).status).toBe(429); now.mockRestore();
});
it("words go with the account, and after a year", async () => {
  const m = await S.hub.store.login("Maker One", "longenough"), token = S.hub.store.issue(m.id), gone = await account("Gone Soon"); await post({ text: "Forget me" }, gone); await post({ text: "Stay" }); expect((await list(token)).slice(0, 2).map((w) => w.text)).toEqual(["Stay", "Forget me"]);
  await S.hub.store.forget(gone.id, "longenough"); expect((await list(token)).map((w) => w.text)).not.toContain("Forget me"); expect((await list(token))[0]!.text).toBe("Stay"); const last = (await list(token))[0]!.id; expect((await list(token, `?before=${last}`)).every((w) => w.id < last)).toBe(true);
  S.hub.store.tidy(Date.now() + 200 * 864e5); expect(S.hub.store.told(Infinity).length).toBeGreaterThan(0); S.hub.store.tidy(Date.now() + 366 * 864e5); expect(S.hub.store.told(Infinity)).toEqual([]);
});
it("a page from elsewhere gets in only if it is on the list", async () => {
  expect((await post({ text: "Hello" }, { origin: "https://evil.example.org" })).status).toBe(403); const ok = await post({ text: "Hello" }, { origin: "https://page.example.org" }); expect(ok.status).toBe(200); expect(ok.headers.get("access-control-allow-origin")).toBe("https://page.example.org");
  const pre = await fetch(url, { method: "OPTIONS", headers: { Origin: "https://page.example.org" } }); expect(pre.status).toBe(204); expect(pre.headers.get("access-control-allow-methods")).toContain("POST"); expect(pre.headers.get("access-control-allow-headers")).toContain("authorization");
});
