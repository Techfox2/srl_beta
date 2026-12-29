/** What a mouth does while somebody speaks. */
import { audio } from "../audio/audio.ts";

/** How loud somebody is speaking and how round their lips are, moment by moment. */
export type Speech = (dt: number) => { loud: number; round: number };
/** Follows the voice that is playing. Without a recording it reads the text: a syllable for every vowel, a rest at every stop. */
export function speech(text: string, sec: number): Speech {
  const v: [at: number, loud: number, round: number][] = []; let t = 0; for (const c of text.toLowerCase()) { const w = /[aeiouy]/.test(c) ? 1.5 : /[.!?:]/.test(c) ? 7 : /[,;–-]/.test(c) ? 4 : c === " " ? 0.7 : 1; v.push([t, /[ae]/.test(c) ? 0.85 : /[iy]/.test(c) ? 0.5 : /[ou]/.test(c) ? 0.6 : /[mbp.!?,;:]/.test(c) ? 0 : c === " " ? 0.2 : 0.28, /[ouw]/.test(c) ? 1 : 0]); t += w; }
  const end = Math.max(0.5, sec), k = t / end; let at = 0, i = 0;
  return (dt) => { at += dt; const real = audio.mouth(); while (i < v.length - 1 && v[i + 1]![0] <= at * k) i++; const q = v[i] ?? [0, 0, 0], over = at > end + 0.2; return real === null ? { loud: over ? 0 : q[1], round: over ? 0 : q[2] } : { loud: real, round: q[2] * 0.8 }; };
}
