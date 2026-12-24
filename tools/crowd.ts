/**
 * The crowd at a circuit: nobody was recorded. Several dozen voices are made out of vowels, chatting or cheering, and written to src/client/audio/loops/ as two small files.
 * The game used to do this by itself before the first race, which kept a phone busy for more than a second. Usage: node tools/crowd.ts   (needs ffmpeg)
 */
import { spawnSync } from "node:child_process";
import { rng } from "../src/sim/math.ts";

const R = 22050;
const VOWELS = [[730, 1190, 2540], [570, 980, 2500], [500, 1750, 2480], [440, 880, 2300], [660, 1650, 2450]] as const;
/** Several dozen people at once. Quiet, they chat in syllables; loud, they hold their vowels, clap and whistle. */
function people(loud: boolean): Float32Array {
  const n = Math.round(4.7 * R), tail = Math.round(0.6 * R), N = n + tail, sum = new Float32Array(N), r = rng(loud ? 91 : 37), many = loud ? 44 : 34;
  for (let q = 0; q < many; q++) {
    const woman = r() < 0.45, base = (woman ? 215 : 122) * (0.86 + r() * 0.3) * (loud ? 1.5 : 1), far = 0.35 + 0.65 * r(), size = woman ? 1.13 : 1; let i = Math.floor(r() * R * 0.8), ph = r();
    while (i < N) {
      const V = VOWELS[Math.floor(r() * 5)]!, len = Math.floor((loud ? 0.5 + r() * 1.3 : 0.09 + r() * 0.15) * R), g = far * (loud ? 0.7 + r() * 0.5 : 0.4 + r() * 0.7), up = loud ? (r() - 0.35) * 0.35 : (r() - 0.6) * 0.25, y = [0, 0, 0, 0, 0, 0], k = V.map((f, j) => { const bw = 90 + j * 60, a = Math.exp((-Math.PI * bw) / R); return [2 * a * Math.cos((2 * Math.PI * f * size) / R), -a * a, (1 - a) * [1, 0.62, 0.28][j]!] as const; }), vib = 4.5 + r() * 2;
      for (let e = 0; e < len && i + e < N; e++) { const u = e / len, f0 = base * (1 + up * u + (loud ? 0.022 * Math.sin((2 * Math.PI * vib * e) / R) : 0)); ph += f0 / R; if (ph >= 1) ph -= 1; const x = (ph < 0.12 ? 1 : -0.136) * (loud ? 1.15 : 1) + (r() - 0.5) * (loud ? 0.75 : 0.35), env = Math.min(1, u * (loud ? 9 : 5), (1 - u) * (loud ? 4 : 4)); let v = 0; for (let j = 0; j < 3; j++) { const [a, b, c] = k[j]!, o = x * c + a * y[j * 2]! + b * y[j * 2 + 1]!; y[j * 2 + 1] = y[j * 2]!; y[j * 2] = o; v += o; } sum[i + e]! += v * env * g; }
      i += len + Math.floor((loud ? 0.08 + r() * 0.7 : r() < 0.72 ? 0.02 + r() * 0.06 : 0.3 + r() * 1.4) * R);
    }
  }
  // Hands, and two fingers in the mouth.
  for (let q = 0; q < (loud ? 950 : 60); q++) { const at = Math.floor(r() * (N - 400)), f = 900 + r() * 1500, g = (0.10 + 0.22 * r()) * (loud ? 1 : 0.35); let a = 0, b = 0; const w = Math.exp((-Math.PI * 700) / R), c = 2 * w * Math.cos((2 * Math.PI * f) / R); for (let e = 0; e < 380; e++) { const o = (r() - 0.5) * Math.exp(-e / 45) + c * a - w * w * b; b = a; a = o; sum[at + e]! += o * g * 0.5; } }
  if (loud) for (let q = 0; q < 7; q++) { const at = Math.floor(r() * (N - R)), L = Math.floor((0.25 + r() * 0.5) * R), f = 2100 + r() * 900; let ph = 0; for (let e = 0; e < L; e++) { const u = e / L; ph += (f * (1 + 0.28 * Math.sin(Math.PI * u) * (q % 2 ? 1 : -0.5))) / R; sum[at + e]! += Math.sin(2 * Math.PI * ph) * Math.min(1, u * 12, (1 - u) * 8) * 0.09; } }
  // Out of doors the chests are lost and the mouths carry.
  { let last = 0; for (let i = 0; i < N; i++) { const x = sum[i]!; sum[i] = x - 0.88 * last; last = x; } }
  let peak = 0; for (const v of sum) peak = Math.max(peak, Math.abs(v)); return sum.map((v) => Math.tanh((v / peak) * 2.1) * 0.72);
}

for (const [name, loud] of [["chat", false], ["roar", true]] as const) {
  const x = people(loud), out = new URL(`../src/client/audio/loops/${name}.mp3`, import.meta.url).pathname, r = spawnSync("ffmpeg", ["-y", "-v", "error", "-f", "f32le", "-ar", String(R), "-ac", "1", "-i", "-", "-q:a", "7", "-map_metadata", "-1", out], { input: Buffer.from(x.buffer) }); if (r.status) throw new Error(String(r.stderr)); console.log(out, `${(x.length / R).toFixed(1)} s`);
}
