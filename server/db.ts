/** Accounts, ratings, conduct and results in SQLite. The only personal data is an e-mail address, and it is there for one thing: getting back into an account. */
import { Buffer } from "node:buffer";
import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { letterOf, topTier, type Licence } from "../src/sim/licence.ts";
import { levelOf, tierOf, type Profile, type ResultRow, type Word } from "../src/sim/net.ts";
import { PLACEMENTS, shown, START, type Skill } from "../src/sim/rating.ts";

export interface User { id: number; name: string; xp: number; strikes: number; ban_until: number; strike_at: number }
const sha = (s: string): string => createHash("sha256").update(s).digest("hex");
const derive = (p: string, salt: string): Promise<Buffer> => new Promise((ok, no) => scrypt(p, salt, 32, { N: 16384, r: 8, p: 1 }, (e, k) => (e ? no(e) : ok(k))));
type Value = string | number | null;
/** The little of SQLite the game needs. Your own server keeps it in a file (`sqlite.ts`), Cloudflare inside the object (`cloudflare/src/index.ts`). */
export interface Sql { run(q: string, ...v: Value[]): void; get<T>(q: string, ...v: Value[]): T | undefined; all<T>(q: string, ...v: Value[]): T[]; close(): void }
const TABLES = [
  "CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE COLLATE NOCASE, salt TEXT NOT NULL, pass TEXT NOT NULL, created INTEGER NOT NULL, xp REAL NOT NULL DEFAULT 0, strikes INTEGER NOT NULL DEFAULT 0, strike_at INTEGER NOT NULL DEFAULT 0, ban_until INTEGER NOT NULL DEFAULT 0)",
  "CREATE TABLE IF NOT EXISTS tokens(hash TEXT PRIMARY KEY, user INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, seen INTEGER NOT NULL)",
  "CREATE TABLE IF NOT EXISTS ratings(user INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, car TEXT NOT NULL, mu REAL NOT NULL, sigma REAL NOT NULL, races INTEGER NOT NULL, wins INTEGER NOT NULL, PRIMARY KEY(user, car))",
  "CREATE TABLE IF NOT EXISTS races(id TEXT PRIMARY KEY, at INTEGER NOT NULL, kind TEXT NOT NULL, car TEXT NOT NULL, track TEXT NOT NULL, result TEXT NOT NULL)",
  "CREATE TABLE IF NOT EXISTS reports(race TEXT NOT NULL, by TEXT NOT NULL, against TEXT NOT NULL, at INTEGER NOT NULL, upheld INTEGER NOT NULL, PRIMARY KEY(race, by, against))",
  "CREATE TABLE IF NOT EXISTS licences(user INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, clean INTEGER NOT NULL, pen INTEGER NOT NULL, held INTEGER NOT NULL)",
  "CREATE TABLE IF NOT EXISTS exams(user INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, test TEXT NOT NULL, grade INTEGER NOT NULL, at INTEGER NOT NULL, PRIMARY KEY(user, test))",
  "CREATE TABLE IF NOT EXISTS contacts(user INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, mail TEXT NOT NULL, rescue TEXT NOT NULL, code TEXT NOT NULL, until INTEGER NOT NULL)",
  "CREATE TABLE IF NOT EXISTS saves(user INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, rev INTEGER NOT NULL, at INTEGER NOT NULL, data TEXT NOT NULL)",
  "CREATE TABLE IF NOT EXISTS feedback(id INTEGER PRIMARY KEY, at INTEGER NOT NULL, user INTEGER REFERENCES users(id) ON DELETE CASCADE, name TEXT NOT NULL, about TEXT NOT NULL, machine TEXT NOT NULL, text TEXT NOT NULL)",
  /* The highest number an account ever had. */ "CREATE TABLE IF NOT EXISTS highest(what TEXT PRIMARY KEY, id INTEGER NOT NULL)",
  "CREATE INDEX IF NOT EXISTS ratings_car ON ratings(car)", "CREATE INDEX IF NOT EXISTS tokens_user ON tokens(user)",
];
const DAY = 864e5, /** Nothing in here can be mistaken for something else. */ LETTERS32 = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
/** A line of a result whose driver has deleted the account. */ export const former = (x: ResultRow): ResultRow => ({ ...x, id: "gone", name: "Former driver" });
/** r****@example.org */
const veiled = (m: string): string => m.replace(/^(.)[^@]*/, "$1****");
export class Store {
  private readonly sql: Sql;
  constructor(sql: Sql) { this.sql = sql; for (const q of TABLES) sql.run(q); this.tidy(); }
  async register(name: string, pass: string): Promise<User> { if (this.sql.get("SELECT 1 FROM users WHERE name=?", name)) throw new Error("That name is taken."); const salt = randomBytes(16).toString("hex"), key = (await derive(pass, salt)).toString("hex"); try { /* Left alone, SQLite would give the number of the newest account to the next one as soon as it is deleted, and with it whatever is still on its way to that number: a race that is running, a report. */ this.sql.run("INSERT INTO users(id,name,salt,pass,created) VALUES(1+MAX(IFNULL((SELECT MAX(id) FROM users),0),IFNULL((SELECT id FROM highest WHERE what='user'),0)),?,?,?,?)", name, salt, key, Date.now()); } catch { throw new Error("That name is taken."); } return this.byName(name)!; }
  async login(name: string, pass: string): Promise<User> { const r = this.sql.get<{ salt: string; pass: string }>("SELECT salt,pass FROM users WHERE name=?", name); const key = await derive(pass, r?.salt ?? "nobody"); if (!r || !timingSafeEqual(key, Buffer.from(r.pass, "hex"))) throw new Error("Name and password don't match."); return this.byName(name)!; }
  /** Is this the password of the account? */
  async checks(id: number, pass: string): Promise<boolean> { const r = this.sql.get<{ salt: string; pass: string }>("SELECT salt,pass FROM users WHERE id=?", id), key = await derive(pass, r?.salt ?? "nobody"); return !!r && timingSafeEqual(key, Buffer.from(r.pass, "hex")); }
  private contact(user: number): { mail: string; rescue: string; code: string; until: number } { return this.sql.get("SELECT mail,rescue,code,until FROM contacts WHERE user=?", user) ?? { mail: "", rescue: "", code: "", until: 0 }; }
  private reach(user: number, o: Partial<{ mail: string; rescue: string; code: string; until: number }>): void { const c = { ...this.contact(user), ...o }; this.sql.run("INSERT INTO contacts VALUES(?,?,?,?,?) ON CONFLICT(user) DO UPDATE SET mail=excluded.mail, rescue=excluded.rescue, code=excluded.code, until=excluded.until", user, c.mail, c.rescue, c.code, c.until); }
  mail(user: number): string { return this.contact(user).mail; }
  setMail(user: number, mail: string): void { this.reach(user, { mail, code: "", until: 0 }); }
  /** A new recovery code. Only its fingerprint stays here, so it can be shown exactly once. The one before is worth nothing any more. */
  rescue(user: number): string { const c = [...randomBytes(16)].map((b) => LETTERS32[b % 32]).join(""); this.reach(user, { rescue: sha(c) }); return c.replace(/(.{4})(?=.)/g, "$1-"); }
  /** A short code to be sent, good for half an hour. */
  oneTime(user: number): string { const c = [...randomBytes(8)].map((b) => LETTERS32[b % 32]).join(""); this.reach(user, { code: sha(c), until: Date.now() + 18e5 }); return c.replace(/(.{4})(?=.)/g, "$1-"); }
  /** A new password for whoever has one of the two codes. Both are used up, and every device has to sign in again. */
  async renew(name: string, code: string, pass: string): Promise<User> {
    const u = this.byName(name), c = u ? this.contact(u.id) : null, h = sha(code.toUpperCase().replace(/[^A-Z0-9]/g, "")); if (!u || !c || !((c.rescue && c.rescue === h) || (c.code && c.code === h && c.until > Date.now()))) throw new Error("Name and code don't match."); this.reach(u.id, { rescue: "", code: "", until: 0 });
    const salt = randomBytes(16).toString("hex"), key = (await derive(pass, salt)).toString("hex"); this.sql.run("UPDATE users SET salt=?, pass=? WHERE id=?", salt, key, u.id); this.sql.run("DELETE FROM tokens WHERE user=?", u.id); return u;
  }
  /** Deletes an account for good. Results stay for the others who were in the race, without the name. */
  async forget(id: number, pass: string): Promise<void> {
    if (!(await this.checks(id, pass))) throw new Error("That is not the password of this account."); const me = `u${id}`;
    for (const q of this.sql.all<{ id: string; result: string }>("SELECT id,result FROM races WHERE result LIKE ?", `%"id":"${me}"%`)) this.sql.run("UPDATE races SET result=? WHERE id=?", JSON.stringify((JSON.parse(q.result) as ResultRow[]).map((x) => (x.id === me ? former(x) : x))), q.id);
    this.sql.run("INSERT INTO highest VALUES('user',?) ON CONFLICT(what) DO UPDATE SET id=MAX(id,excluded.id)", id);
    this.sql.run("DELETE FROM reports WHERE by=? OR against=?", me, me); this.sql.run("DELETE FROM tokens WHERE user=?", id); for (const t of ["ratings", "licences", "exams", "saves", "contacts", "feedback"]) this.sql.run(`DELETE FROM ${t} WHERE user=?`, id); this.sql.run("DELETE FROM users WHERE id=?", id);
  }
  /** Sign-ins nobody used for half a year, and results, reports and feedback older than a year. */
  tidy(now = Date.now()): void { this.sql.run("DELETE FROM tokens WHERE seen<?", now - 180 * DAY); this.sql.run("DELETE FROM races WHERE at<?", now - 365 * DAY); this.sql.run("DELETE FROM reports WHERE at<?", now - 365 * DAY); this.sql.run("DELETE FROM feedback WHERE at<?", now - 365 * DAY); }
  issue(user: number): string { const t = randomBytes(24).toString("base64url"); this.sql.run("INSERT INTO tokens VALUES(?,?,?)", sha(t), user, Date.now()); return t; }
  byToken(t: string): User | null { const r = this.sql.get<{ user: number }>("SELECT user FROM tokens WHERE hash=?", sha(t)); if (!r) return null; this.sql.run("UPDATE tokens SET seen=? WHERE hash=?", Date.now(), sha(t)); return this.byId(r.user); }
  revoke(t: string): void { this.sql.run("DELETE FROM tokens WHERE hash=?", sha(t)); }
  private readonly cols = "id,name,xp,strikes,ban_until,strike_at";
  byId(id: number): User | null { return this.sql.get<User>(`SELECT ${this.cols} FROM users WHERE id=?`, id) ?? null; }
  byName(n: string): User | null { return this.sql.get<User>(`SELECT ${this.cols} FROM users WHERE name=?`, n) ?? null; }
  skill(user: number, car: string): Skill & { races: number; wins: number } { return this.sql.get<Skill & { races: number; wins: number }>("SELECT mu,sigma,races,wins FROM ratings WHERE user=? AND car=?", user, car) ?? { ...START, races: 0, wins: 0 }; }
  setSkill(user: number, car: string, s: Skill, won: boolean): void { this.sql.run("INSERT INTO ratings VALUES(?,?,?,?,1,?) ON CONFLICT(user,car) DO UPDATE SET mu=excluded.mu, sigma=excluded.sigma, races=races+1, wins=wins+excluded.wins", user, car, s.mu, s.sigma, won ? 1 : 0); }
  /** Time at the wheel. */ drove(user: number, xp: number): void { this.sql.run("UPDATE users SET xp=xp+? WHERE id=?", xp, user); }
  licence(user: number): Licence { const r = this.sql.get<{ clean: number; pen: number; held: number }>("SELECT clean,pen,held FROM licences WHERE user=?", user), t = this.sql.all<{ test: string; grade: number }>("SELECT test,grade FROM exams WHERE user=?", user); return { tests: Object.fromEntries(t.map((x) => [x.test, x.grade])), clean: r?.clean ?? 0, pen: r?.pen ?? 0, held: !!r?.held }; }
  /** Everything on the licence but the tests. */ setLicence(user: number, l: Licence): void { this.sql.run("INSERT INTO licences VALUES(?,?,?,?) ON CONFLICT(user) DO UPDATE SET clean=excluded.clean, pen=excluded.pen, held=excluded.held", user, l.clean, l.pen, l.held ? 1 : 0); }
  /** A test that was passed. Only the best mark stays. */ passed(user: number, test: string, grade: number): void { this.sql.run("INSERT INTO exams VALUES(?,?,?,?) ON CONFLICT(user,test) DO UPDATE SET grade=MAX(grade,excluded.grade), at=excluded.at", user, test, grade, Date.now()); }
  /** The packed save of an account, with the number of its version. */ kept(user: number): { rev: number; at: number; data: string } | null { return this.sql.get<{ rev: number; at: number; data: string }>("SELECT rev,at,data FROM saves WHERE user=?", user) ?? null; }
  /** Replaces version `base` and gives the new number, or 0 if that is not the version here. */ keep(user: number, base: number, data: string): number { const now = this.sql.get<{ rev: number }>("SELECT rev FROM saves WHERE user=?", user)?.rev ?? 0; if (now !== base) return 0; this.sql.run("INSERT INTO saves VALUES(?,?,?,?) ON CONFLICT(user) DO UPDATE SET rev=excluded.rev, at=excluded.at, data=excluded.data", user, now + 1, Date.now(), data); return now + 1; }
  /** Something for the makers of the game. The newest five thousand stay. */ tell(user: number | null, name: string, about: Word["about"], on: string, text: string): void { this.sql.run("INSERT INTO feedback(at,user,name,about,machine,text) VALUES(?,?,?,?,?,?)", Date.now(), user, name, about, on, text); this.sql.run("DELETE FROM feedback WHERE id<=(SELECT MAX(id) FROM feedback)-5000"); }
  told(before: number): Word[] { return this.sql.all<Omit<Word, "guest"> & { user: number | null }>("SELECT id,at,user,name,about,machine AS \"on\",text FROM feedback WHERE id<? ORDER BY id DESC LIMIT 100", Math.min(before, 2 ** 52)).map(({ user, ...w }) => ({ ...w, guest: user === null })); }
  strike(user: number, until: number): void { this.sql.run("UPDATE users SET strikes=strikes+1, strike_at=?, ban_until=? WHERE id=?", Date.now(), until, user); }
  /** One strike is forgiven for every two weeks without a new one. */
  forgive(u: User): User { if (u.strikes > 0 && Date.now() - u.strike_at > 14 * DAY) { this.sql.run("UPDATE users SET strikes=strikes-1, strike_at=? WHERE id=?", Date.now(), u.id); return this.byId(u.id)!; } return u; }
  saveRace(id: string, kind: string, car: string, track: string, result: unknown): void { this.sql.run("INSERT INTO races VALUES(?,?,?,?,?,?)", id, Date.now(), kind, car, track, JSON.stringify(result)); }
  report(race: string, by: string, against: string, upheld: boolean): boolean { try { this.sql.run("INSERT INTO reports VALUES(?,?,?,?,?)", race, by, against, Date.now(), upheld ? 1 : 0); return true; } catch { return false; } }
  /** The rank somebody may carry: what the rating says, but never more than the licence allows. */ tier(user: number, rating: number): number { return Math.min(tierOf(rating), topTier(letterOf(this.licence(user)))); }
  board(car: string): { name: string; rating: number; tier: number; races: number; wins: number }[] { return this.sql.all<{ id: number; name: string; mu: number; sigma: number; races: number; wins: number }>("SELECT u.id,u.name,r.mu,r.sigma,r.races,r.wins FROM ratings r JOIN users u ON u.id=r.user WHERE r.car=? AND r.races>=? ORDER BY r.mu*42 - r.sigma*16 DESC LIMIT 50", car, PLACEMENTS).map((x) => ({ name: x.name, rating: shown(x), tier: this.tier(x.id, shown(x)), races: x.races, wins: x.wins })); }
  profile(u: User): Profile { const rows = this.sql.all<{ car: string; mu: number; sigma: number; races: number; wins: number }>("SELECT car,mu,sigma,races,wins FROM ratings WHERE user=?", u.id), licence = this.licence(u.id), top = topTier(letterOf(licence)); return { id: `u${u.id}`, name: u.name, guest: false, level: levelOf(u.xp), xp: Math.round(u.xp), licence, mail: veiled(this.mail(u.id)), banned: u.ban_until, strikes: u.strikes, ratings: Object.fromEntries(rows.map((r) => [r.car, { rating: shown(r), tier: Math.min(top, tierOf(shown(r))), races: r.races, wins: r.wins, placed: r.races >= PLACEMENTS }])) }; }
  close(): void { this.sql.close(); }
}
