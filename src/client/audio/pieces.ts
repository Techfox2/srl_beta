/**
 * More of the score, written down instead of programmed. A piece is a few lines of signs, one for every sixteenth of a bar, and `music.ts` plays them.
 * Free of the browser, so that a test can look for wrong notes.
 *
 * Drums: `x` hard, `o` softer, `-` barely, `.` nothing. Everything else: a sign begins a note, `-` holds it, `.` is silence.
 * Keys: `x`, the whole chord. Bass: 0 the root, 3 5 7 the notes of the chord, 8 the octave. Arpeggio: 0 to 4 the notes of the chord, 5 to 9 the same an octave higher.
 * Melody: the steps of the scale from 1 on, after 9 come a to e. All melodies grow out of three rising notes, for three stripes.
 */
export type Quality = "min" | "maj" | "sus" | "m7" | "dom";
/** The notes of a chord above its root. */
export const CH: Record<Quality, readonly [number, number, number, number, number]> = { min: [0, 3, 7, 10, 14], maj: [0, 4, 7, 11, 14], sus: [0, 5, 7, 10, 14], m7: [0, 3, 7, 10, 15], dom: [0, 4, 7, 10, 14] };
export const SCALES = { minor: [0, 2, 3, 5, 7, 8, 10], dorian: [0, 2, 3, 5, 7, 9, 10], major: [0, 2, 4, 5, 7, 9, 11] } as const;

export interface Piece {
  bpm: number; root: number; /** In a race: the pace of the series times this, and its key with so many semitones on top. */ pace?: number; lift?: number;
  scale: keyof typeof SCALES; /** One chord a bar: semitones from the key note to its root, and its kind. */ prog: readonly (readonly [number, Quality])[];
  /** Who plays, eight bars each: p pad, k keys, b bass, d drums, a arpeggio, m melody. */ form: readonly string[];
  kick: readonly string[]; snare: readonly string[]; clap?: readonly string[]; hat: readonly string[]; open?: readonly string[];
  bass: readonly string[]; low: "saw" | "sub" | "growl"; keys: readonly string[]; touch: "tine" | "stab"; arp: readonly string[]; pick: "pluck" | "bell" | "tine"; tune: readonly string[]; lead: "horn" | "bell" | "pluck" | "tine";
  /** How late every second sixteenth comes. */ swing?: number; /** How far the chords duck under the kick. */ pump?: number; /** How heavy the bass is. */ weight?: number; /** So that no piece is louder than its neighbours. */ vol: number;
}

const REST = "................";
export const PIECES = {
  // --- For the menu ---
  dry: { bpm: 98, root: 36, scale: "major", vol: 0.86, swing: 0.16, form: ["kp", "kpb", "kpbd", "kpbdm", "kpa", "kpbda", "kpbdm", "kpbdam", "kp"],
    prog: [[5, "maj"], [4, "m7"], [2, "min"], [7, "sus"], [5, "maj"], [4, "m7"], [9, "min"], [7, "dom"]],
    kick: ["x......x..x.....", "x......x..x..-.."], snare: ["....x..-.-..x..-"], hat: ["x-o-x-o-x-o-x-o-"], bass: ["0--.0.8.5..70.5.", "0--.0.8.7..50.8."], low: "saw", keys: ["x--..x-...x-..x-", "x--..x-...x.x-.."], touch: "tine", arp: ["0.2.4.1.3.2.4.5."], pick: "pluck", lead: "horn",
    tune: ["6.8.a-----9-8-..", "7-----5-..5-7-..", "8.9.a-----8-6-..", "9-------........", "6.8.a-----c-b-..", "a-----7-..7-9-..", "8-7-5---..3-5-..", "6---5---4-......"] },
  paddock: { bpm: 112, root: 43, scale: "dorian", vol: 0.76, pump: 0.45, form: ["pa", "pab", "pabd", "pbdm", "pkbda", "pbdm", "pka", "pkbdam", "p"],
    prog: [[0, "min"], [5, "dom"], [3, "maj"], [2, "m7"], [0, "min"], [5, "dom"], [-2, "maj"], [-5, "min"]],
    kick: ["x...x...x...x...", "x...x...x...x.-."], snare: ["....o.......o..."], clap: ["....x.......x..."], hat: ["x-.-x-.-x-.-x-.-"], open: ["..x...x...x...x."], bass: ["0.80.8.80.8.0.5.", "0.80.8.80.8.7.8."], low: "saw", keys: ["..x..x....x..x..", "..x..x....x.x..."], touch: "stab", arp: ["..0..2..3..2..4.", "..0..2..4..3..2."], pick: "pluck", lead: "horn",
    tune: ["1.3.5-------3.4.", "5-----4---2-1-..", "1.3.5-------7.5.", "6-----5---4-2-..", "1.3.5-------8.9.", "a-----9---8-6-..", "5---7---9---8---", "7-------5-......"] },
  parc: { bpm: 80, root: 40, scale: "major", vol: 1, form: ["p", "pa", "pab", "pabm", "pabd", "pabdm", "pam", "p"],
    prog: [[0, "maj"], [0, "maj"], [-3, "min"], [-3, "min"], [5, "maj"], [5, "maj"], [-5, "sus"], [-5, "sus"]],
    kick: ["x..-............"], snare: ["............-..."], hat: ["....-.......-..."], bass: ["0-----------....", "0-------5---...."], low: "sub", keys: ["x---------------"], touch: "tine", arp: ["0..2..4.3..2..1.", "0..2..4.5..4..2."], pick: "tine", lead: "bell",
    tune: [REST, "....5.6.8-------", REST, "....3.5.7-------", REST, "....6.8.a-------", REST, "....5.8.9-------"] },
  // --- For races. They keep the key and the pace of their series ---
  slip: { bpm: 138, root: 38, pace: 1, scale: "minor", vol: 1, pump: 0.35, form: ["pbd", "pbda", "pbdam", "pbdak", "pbdam", "pa", "pbdak", "pbdam", "pbdakm", "pbdak"],
    prog: [[0, "min"], [-4, "maj"], [3, "maj"], [-2, "dom"], [0, "min"], [-4, "maj"], [3, "maj"], [-2, "dom"]],
    kick: ["x...x...x...x..."], snare: ["....x.......x..."], clap: ["....o.......o..."], hat: ["-.o.-.o.-.o.-.o."], open: ["..x...x...x...x."], bass: ["0.8.0.8.0.8.0.8.", "0.8.0.8.0.8.080."], low: "saw", keys: ["x--...x--...x--.", "..x--...x--.x..."], touch: "stab", arp: ["0241324102413245"], pick: "pluck", lead: "horn",
    tune: ["1--3-5--8-------", "8--7-5--6-------", "5--6-7--a---9-8-", "9------7--8-7-5.", "1--3-5--8-------", "a--9-8--6---8---", "7-----5-7-----a-", "9-----------...."] },
  brake: { bpm: 172, root: 38, lift: 0, scale: "minor", vol: 1, form: ["pbd", "pbda", "pbdk", "pbdam", "pa", "pbdk", "pbdam", "pbda", "pbdkm", "pbda", "pbdk", "pbdam"],
    prog: [[0, "min"], [0, "min"], [-4, "maj"], [-4, "maj"], [5, "min"], [5, "min"], [-5, "m7"], [-5, "m7"]],
    kick: ["x.........x.....", "x.........x..x.."], snare: ["....x..-.-..x...", "....x..-.-..x.--"], hat: ["x.o.x.o.x.o.x.o.", "x.o.x.o.x.oox.o."], open: [REST, "..............x."], bass: ["0-----..0--.5-7-", "0-----..0-.0..5."], low: "growl", keys: ["...x--....x-....", REST], touch: "stab", arp: ["0.3..2..4..1..3."], pick: "pluck", lead: "horn",
    tune: ["5-------........", "......5.6.5.3...", "8-------7---5---", "6-------........", "8-------9---a---", "a---8---6-------", "7-------5---4---", "5-----------...."] },
  blue: { bpm: 130, root: 38, pace: 0.95, scale: "dorian", weight: 1.6, vol: 1.05, pump: 0.6, form: ["bd", "bdm", "pbdm", "pbdk", "pbdkm", "pk", "pbdm", "pbdkm", "pbdak", "pbdkm"],
    prog: [[0, "min"], [0, "min"], [-2, "maj"], [-7, "dom"]],
    kick: ["x...x...x...x..."], snare: [REST, REST, REST, "............--ox"], clap: ["....x.......x..."], hat: ["-xo--xo--xo--xo-"], open: ["..x...x...x...x."], bass: ["..0...0...0...08", "..0...0...0.7.5."], low: "saw", keys: ["...x..x....x..x."], touch: "stab", arp: ["0..2..3..4..3..2"], pick: "pluck", lead: "pluck",
    tune: ["1.1.3.1.4.3.1.7.", "1.1.3.1.5.4.3.4.", "1.1.3.1.4.3.1.7.", "8.7.5.4.5.4.3.1."] },
  stint: { bpm: 126, root: 38, pace: 0.92, scale: "minor", vol: 1.05, pump: 0.3, form: ["bd", "bdk", "pbdk", "pbdkm", "pbda", "pbdka", "pkm", "bdk", "pbdkam", "pbdka"],
    prog: [[0, "min"], [0, "min"], [-4, "maj"], [-4, "maj"], [5, "min"], [5, "min"], [3, "maj"], [-2, "dom"]],
    kick: ["x...x...x...x..."], snare: ["....-.......-..."], clap: ["....o.......o..-"], hat: ["--o---o---o---o-"], open: [REST, "..........o....."], bass: ["0..0..0...0..5..", "0..0..0...7..5.."], low: "sub", keys: ["..x.............", "......x..x......"], touch: "stab", arp: ["0...3...2...4..."], pick: "bell", lead: "bell",
    tune: [REST, REST, "....1.3.5-------", REST, "....4.6.8-------", REST, "....3.5.7-------", "9---7---5-......"] },
  rain: { bpm: 122, root: 38, pace: 0.9, scale: "minor", vol: 1, form: ["pa", "pabd", "pabdm", "pbdk", "pabdm", "pam", "pbdak", "pabdm"],
    prog: [[0, "min"], [-5, "m7"], [-4, "maj"], [-7, "min"], [0, "min"], [3, "maj"], [-4, "maj"], [-2, "dom"]],
    kick: ["x..-..x...x.....", "x..-..x...x..-.."], snare: ["....x.......x..-"], hat: ["o-x-o-x-o-x-o-x-"], bass: ["0-----.0..5-..7."], low: "sub", keys: ["x-----..x---..x-"], touch: "tine", arp: ["4.3.2.1.3.2.1.0.", "9.4.3.2.4.3.2.1."], pick: "tine", lead: "horn",
    tune: ["5-----4-3-------", "2-----..4-------", "5---6---5-3-----", "1-------..1.2.3.", "5-----4-3-------", "7-----5-3-------", "6---5---3---1---", "2-------........"] },
  last: { bpm: 144, root: 40, pace: 1.04, lift: 2, scale: "minor", vol: 0.88, pump: 0.3, form: ["pbdam", "pbdak", "pbdakm", "pbda", "pbdkm", "pbdakm"],
    prog: [[0, "min"], [-4, "maj"], [-2, "dom"], [0, "min"], [0, "min"], [-4, "maj"], [-7, "min"], [-2, "dom"]],
    kick: ["x...x...x...x...", "x...x...x...x.x."], snare: ["....x.......x...", "....x.......x.xx"], clap: ["....x.......x..."], hat: ["xoxoxoxoxoxoxoxo"], open: ["..x...x...x...x."], bass: ["0008000800080587"], low: "saw", keys: ["x..x..x.x..x..x."], touch: "stab", arp: ["0241324156798567"], pick: "pluck", lead: "horn",
    tune: ["1.3.5.8-------..", "1.3.6.8-------..", "2.4.7.9-------..", "a-----9---8-7-5-", "1.3.5.8-------..", "8.a.c.d---------", "b---a---8---6---", "7---9---b-------"] },
  // --- Everything else ---
  limits: { bpm: 126, root: 40, pace: 0.93, scale: "minor", weight: 1.25, vol: 1.08, form: ["bd", "bda", "pbda", "pbdam", "pbdk", "pbdam", "pa", "pbdakm"],
    prog: [[0, "min"], [0, "min"], [-4, "maj"], [-4, "maj"], [-2, "dom"], [-2, "dom"], [0, "min"], [-5, "m7"]],
    kick: ["x.....x...x....."], snare: ["....o.......x..."], hat: ["x.-.o.-.x.-.o.-."], bass: ["0.0.0.0.0.0.0.5."], low: "saw", keys: ["x-------....x-..", "................"], touch: "stab", arp: ["0..2..4..3..2..1"], pick: "pluck", lead: "bell",
    tune: [REST, "1.3.5-------....", REST, "1.3.6-------....", REST, "2.4.7-------....", "8---7---5---3---", "2-------........"] },
  nine: { bpm: 63, root: 45, scale: "minor", vol: 0.55, form: ["a", "ak", "akm", "am", "akb", "akbm", "a"],
    prog: [[0, "min"], [-4, "maj"], [3, "maj"], [-5, "m7"], [5, "min"], [0, "min"], [-4, "maj"], [-2, "dom"]],
    kick: [REST], snare: [REST], hat: [REST], bass: ["0-----------...."], low: "sub", keys: ["x---------------"], touch: "tine", arp: ["0.2.4.3.2.4.3.1.", "0.2.4.3.2...3..."], pick: "tine", lead: "tine",
    tune: ["5-------....3.4.", "5-----3-1-------", "2---3---5-------", "4-----2-........", "3---4---5---8---", "7-----5-3-------", "1---3---5---3---", "2-----------...."] },
  floor: { bpm: 120, root: 38, scale: "major", weight: 1.3, vol: 1.1, pump: 0.35, form: ["kbd", "kbdm", "kpbdm", "kpbda", "kpbdam", "kp", "kpbdm", "kpbdam"],
    prog: [[0, "maj"], [-5, "dom"], [-3, "min"], [-7, "maj"], [0, "maj"], [-5, "dom"], [-3, "min"], [-7, "maj"]],
    kick: ["x...x...x...x..."], snare: ["....o.......o..-"], clap: ["....x.......x...", "....x.......x..x"], hat: ["x-o-x-o-x-o-x-o-"], open: ["..x...x...x...x."], bass: ["0..0..8.0..5..7.", "0..0..8.0.8.5.7."], low: "saw", keys: ["x..x..x...x..x.."], touch: "stab", arp: ["0.2.4.5.7.5.4.2."], pick: "bell", lead: "horn",
    tune: ["5.5.6.8---6-5-..", "5.5.6.9---8-7-..", "8.8.9.a---9-8-..", "6-----5-6-------", "5.5.6.8---6-5-..", "a---9---7---5---", "6.8.9.a---b---a-", "9-------8-------"] },
} as const satisfies Record<string, Piece>;
export type Written = keyof typeof PIECES;

/** The note that begins at a step of a line, and how many steps it lasts. */
export function struck(line: string, k: number): { sign: string; long: number } | null { const sign = line[k] ?? "."; if (sign === "." || sign === "-") return null; let long = 1; while (line[k + long] === "-") long++; return { sign, long }; }
/** How hard a drum is hit, 0 for not at all. */
export const hard = (lines: readonly string[] | undefined, bar: number, k: number): number => { const s = lines?.[bar % lines.length]![k]; return s === "x" ? 1 : s === "o" ? 0.55 : s === "-" ? 0.26 : 0; };
/** A step of the scale, in semitones above the key note. */
export const step = (scale: keyof typeof SCALES, sign: string): number => { const n = parseInt(sign, 16) - 1; return SCALES[scale][n % 7]! + 12 * Math.floor(n / 7); };
/** A note of the chord, in semitones above its root: 0 to 4, and 5 to 9 an octave higher. */
export const tone = (q: Quality, sign: string): number => { const n = parseInt(sign, 16); return CH[q][n % 5]! + 12 * Math.floor(n / 5); };
/** What the bass may play above the root. */
export const deep = (q: Quality, sign: string): number => (sign === "8" ? 12 : CH[q][sign === "3" ? 1 : sign === "5" ? 2 : sign === "7" ? 3 : 0]!);
/**
 * The four upper notes of a chord, all within an octave round the same place. So notes that two chords share stay where they are, and the others move by a step,
 * the way hands on keys do it. Two that would lie right beside each other go an octave apart.
 */
export function hand(root: number, q: Quality, middle: number): number[] { const l = CH[q].slice(1).map((c) => { const n = root + c; return n + 12 * Math.ceil((middle - 6 - n) / 12); }).sort((a, b) => a - b); for (let i = 0; i + 1 < l.length; i++) if (l[i + 1]! - l[i]! === 1) l[i]! += 12; return [...new Set(l)].sort((a, b) => a - b); }
