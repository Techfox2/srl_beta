/** The accounts file on your own server. */
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync, type StatementSync } from "node:sqlite";
import type { Sql } from "./db.ts";

export function openFile(file: string): Sql {
  if (file !== ":memory:") mkdirSync(dirname(file), { recursive: true });
  // With a write-ahead log, "normal" cannot damage the file, and a finished race does not wait for the disk while others are still driving.
  const db = new DatabaseSync(file), kept = new Map<string, StatementSync>(), of = (q: string) => { let s = kept.get(q); if (!s) kept.set(q, (s = db.prepare(q))); return s; }; db.exec("PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=4000;");
  return { run: (q, ...v) => { of(q).run(...v); }, get: <T>(q: string, ...v: (string | number | null)[]) => of(q).get(...v) as T | undefined, all: <T>(q: string, ...v: (string | number | null)[]) => of(q).all(...v) as T[], close: () => { kept.clear(); db.close(); } };
}
/** A whole copy in one new file, taken while the server is running. */
export function copyFile(from: string, to: string): void { mkdirSync(dirname(to), { recursive: true }); const db = new DatabaseSync(from, { readOnly: true }); try { db.prepare("VACUUM INTO ?").run(to); } finally { db.close(); } }
