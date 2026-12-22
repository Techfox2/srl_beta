/** Accounts, ratings, conduct and results in one SQLite file. No e-mail, no personal data beyond a name you choose. */
import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { levelOf, tierOf, type Profile } from "../src/sim/net.ts";
import { PLACEMENTS, shown, START, type Skill } from "../src/sim/rating.ts";

export interface User { id: number; name: string; xp: number; safety: number; strikes: number; ban_until: number; strike_at: number }
const sha = (s: string): string => createHash("sha256").update(s).digest("hex");
const derive = (p: string, salt: string): Promise<Buffer> => new Promise((ok, no) => scrypt(p, salt, 32, { N: 16384, r: 8, p: 1 }, (e, k) => (e ? no(e) : ok(k))));
export class Store {
  readonly db: DatabaseSync;
  constructor(file: string) {
    if (file !== ":memory:") mkdirSync(dirname(file), { recursive: true }); this.db = new DatabaseSync(file); this.db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE COLLATE NOCASE, salt TEXT NOT NULL, pass TEXT NOT NULL, created INTEGER NOT NULL, xp REAL NOT NULL DEFAULT 0, safety REAL NOT NULL DEFAULT 70, strikes INTEGER NOT NULL DEFAULT 0, strike_at INTEGER NOT NULL DEFAULT 0, ban_until INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS tokens(hash TEXT PRIMARY KEY, user INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, seen INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS ratings(user INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, car TEXT NOT NULL, mu REAL NOT NULL, sigma REAL NOT NULL, races INTEGER NOT NULL, wins INTEGER NOT NULL, PRIMARY KEY(user, car));
CREATE TABLE IF NOT EXISTS races(id TEXT PRIMARY KEY, at INTEGER NOT NULL, kind TEXT NOT NULL, car TEXT NOT NULL, track TEXT NOT NULL, result TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS reports(race TEXT NOT NULL, by TEXT NOT NULL, against TEXT NOT NULL, at INTEGER NOT NULL, upheld INTEGER NOT NULL, PRIMARY KEY(race, by, against));`);
  }
  async register(name: string, pass: string): Promise<User> { if (this.db.prepare("SELECT 1 FROM users WHERE name=?").get(name)) throw new Error("That name is taken."); const salt = randomBytes(16).toString("hex"), key = (await derive(pass, salt)).toString("hex"); try { this.db.prepare("INSERT INTO users(name,salt,pass,created) VALUES(?,?,?,?)").run(name, salt, key, Date.now()); } catch { throw new Error("That name is taken."); } return this.byName(name)!; }
  async login(name: string, pass: string): Promise<User> { const r = this.db.prepare("SELECT salt,pass FROM users WHERE name=?").get(name) as { salt: string; pass: string } | undefined; const key = await derive(pass, r?.salt ?? "nobody"); if (!r || !timingSafeEqual(key, Buffer.from(r.pass, "hex"))) throw new Error("Name and password don't match."); return this.byName(name)!; }
  issue(user: number): string { const t = randomBytes(24).toString("base64url"); this.db.prepare("INSERT INTO tokens VALUES(?,?,?)").run(sha(t), user, Date.now()); return t; }
  byToken(t: string): User | null { const r = this.db.prepare("SELECT user FROM tokens WHERE hash=?").get(sha(t)) as { user: number } | undefined; if (!r) return null; this.db.prepare("UPDATE tokens SET seen=? WHERE hash=?").run(Date.now(), sha(t)); return this.byId(r.user); }
  revoke(t: string): void { this.db.prepare("DELETE FROM tokens WHERE hash=?").run(sha(t)); }
  private readonly cols = "id,name,xp,safety,strikes,ban_until,strike_at";
  byId(id: number): User | null { return (this.db.prepare(`SELECT ${this.cols} FROM users WHERE id=?`).get(id) as User | undefined) ?? null; }
  byName(n: string): User | null { return (this.db.prepare(`SELECT ${this.cols} FROM users WHERE name=?`).get(n) as User | undefined) ?? null; }
  skill(user: number, car: string): Skill & { races: number; wins: number } { return (this.db.prepare("SELECT mu,sigma,races,wins FROM ratings WHERE user=? AND car=?").get(user, car) as (Skill & { races: number; wins: number }) | undefined) ?? { ...START, races: 0, wins: 0 }; }
  setSkill(user: number, car: string, s: Skill, won: boolean): void { this.db.prepare("INSERT INTO ratings VALUES(?,?,?,?,1,?) ON CONFLICT(user,car) DO UPDATE SET mu=excluded.mu, sigma=excluded.sigma, races=races+1, wins=wins+excluded.wins").run(user, car, s.mu, s.sigma, won ? 1 : 0); }
  conduct(user: number, safety: number, xp: number): void { this.db.prepare("UPDATE users SET safety=?, xp=xp+? WHERE id=?").run(Math.max(0, Math.min(100, safety)), xp, user); }
  strike(user: number, until: number): void { this.db.prepare("UPDATE users SET strikes=strikes+1, strike_at=?, ban_until=? WHERE id=?").run(Date.now(), until, user); }
  /** One strike is forgiven for every two weeks without a new one. */
  forgive(u: User): User { if (u.strikes > 0 && Date.now() - u.strike_at > 14 * 864e5) { this.db.prepare("UPDATE users SET strikes=strikes-1, strike_at=? WHERE id=?").run(Date.now(), u.id); return this.byId(u.id)!; } return u; }
  saveRace(id: string, kind: string, car: string, track: string, result: unknown): void { this.db.prepare("INSERT INTO races VALUES(?,?,?,?,?,?)").run(id, Date.now(), kind, car, track, JSON.stringify(result)); }
  report(race: string, by: string, against: string, upheld: boolean): boolean { try { this.db.prepare("INSERT INTO reports VALUES(?,?,?,?,?)").run(race, by, against, Date.now(), upheld ? 1 : 0); return true; } catch { return false; } }
  board(car: string): { name: string; rating: number; tier: number; races: number; wins: number }[] { return (this.db.prepare("SELECT u.name,r.mu,r.sigma,r.races,r.wins FROM ratings r JOIN users u ON u.id=r.user WHERE r.car=? AND r.races>=? ORDER BY r.mu*42 - r.sigma*16 DESC LIMIT 50").all(car, PLACEMENTS) as { name: string; mu: number; sigma: number; races: number; wins: number }[]).map((x) => ({ name: x.name, rating: shown(x), tier: tierOf(shown(x)), races: x.races, wins: x.wins })); }
  profile(u: User): Profile { const rows = this.db.prepare("SELECT car,mu,sigma,races,wins FROM ratings WHERE user=?").all(u.id) as { car: string; mu: number; sigma: number; races: number; wins: number }[]; return { id: `u${u.id}`, name: u.name, guest: false, level: levelOf(u.xp), xp: Math.round(u.xp), safety: Math.round(u.safety), banned: u.ban_until, strikes: u.strikes, ratings: Object.fromEntries(rows.map((r) => [r.car, { rating: shown(r), tier: tierOf(shown(r)), races: r.races, wins: r.wins, placed: r.races >= PLACEMENTS }])) }; }
  close(): void { this.db.close(); }
}
