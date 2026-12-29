/** The name of a build: the commit it was made from, with a plus if something in it is not committed yet. A bug report carries it. Without Git it is only the day. */
import { execFileSync } from "node:child_process";

const git = (...a: string[]): string => { try { return execFileSync("git", a, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim(); } catch { return ""; } };
export const stamp = (): Record<string, string> => { const c = git("rev-parse", "--short=7", "HEAD"); return { "import.meta.env.VITE_BUILD": JSON.stringify(c ? c + (git("status", "--porcelain", "-uno") ? "+" : "") : new Date().toISOString().slice(0, 10)) }; };
