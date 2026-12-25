/** What the rig is made of: the seven pictures of its manual, the wheels the league sends, and what Gus builds for it at night. Free of the browser, for the tests. */
import { STAGES } from "../sim/career.ts";

/** The first parcel, in the order of the manual. */
export type Basic = "core" | "seat" | "column" | "pedals" | "tail" | "wheel" | "helmet"; export type Added = "shaker" | "belts" | "wind" | "legs"; export type Bit = Basic | Added;
export interface Step { id: Basic; /** What it looks like on the floor. */ what: string; /** The place it belongs to. */ where: string; /** There is nothing to put it on before that. */ needs?: Basic; /** The manual, in full. */ text: string; /** What you think when it clicks. */ click?: string }
export const STEPS: readonly Step[] = [
  { id: "core", what: "A drum with three rings", where: "The middle of the frame", text: "Put the light in the middle. Do not look for a plug.", click: "It's warm. It hasn't been switched on yet." },
  { id: "seat", what: "The seat", where: "On top of the drum", needs: "core", text: "Put the seat on the light. It is meant to give a little.", click: "Somebody has sat in this before. You can tell by the left side." },
  { id: "column", what: "Something like a neck", where: "In front of your knees", text: "The neck goes where your knees will be. It holds the wheel and has no other opinions." },
  { id: "pedals", what: "Three pedals", where: "The front end", text: "Pedals to the front. The left one is for later.", click: "Three pedals. You've only ever needed two." },
  { id: "tail", what: "Eight vertebrae in a row", where: "The back end", text: "Put the tail on the back. It will not sting.", click: "It holds itself up. You let go of it very slowly." },
  { id: "wheel", what: "A steering wheel", where: "On the neck", needs: "column", text: "Put the wheel on the neck. If it is right, it stays." },
  { id: "helmet", what: "A helmet in your colours", where: "Under the tip of the tail", needs: "tail", text: "Hang the helmet on the tail. Do not put it on yet.", click: "Your colours. Your number. You never sent them your number." },
];
export const NOPE = ["It doesn't click. It isn't supposed to.", "You turn it round. It still doesn't fit.", "The manual has a small picture of somebody doing exactly this. They look sad."];
/** What is on the rig when it can be driven. */ export const WHOLE: readonly string[] = STEPS.map((s) => s.id);
export const built = (kit: readonly string[]): boolean => WHOLE.every((x) => kit.includes(x));
/** The next picture in the manual. */
export const nextStep = (on: readonly string[]): Step | null => STEPS.find((s) => !on.includes(s.id)) ?? null;
export const ready = (s: Step, on: readonly string[]): boolean => !s.needs || on.includes(s.needs);

/** Later parts. `from`: the first series they are sold in. None of them makes the car faster, they only tell you more about it. */
export interface Extra { id: Added; name: string; price: number; from: number; words: string; by: string; /** What you notice in the race. */ feel: string; where: string; click: string }
export const EXTRAS: readonly Extra[] = [
  { id: "shaker", name: "Shaker", price: 45, from: 0, words: "A motor out of a washing machine. A very good washing machine. It goes under the seat.", by: "Gus, tyres. Works nights anyway", feel: "Kerbs, gravel and gear changes come through the seat.", where: "Under the front of the seat", click: "You sit down and drop a pencil. The seat tells you about it." },
  { id: "belts", name: "Belts that pull", price: 70, from: 1, words: "I tried them in the canteen. The soup stayed in the bowl. I didn't.", by: "Gus, tyres", feel: "They hold you when you brake, and you feel how hard.", where: "The back of the seat", click: "They pull themselves tight, and then a little tighter." },
  { id: "wind", name: "Two fans", price: 60, from: 2, words: "One left, one right. They know how fast you are. Don't wear a scarf.", by: "Gus, tyres. Not a hairdresser", feel: "The wind rises with your speed, and drops when you sit behind another car.", where: "Left and right of the wheel", click: "The left one is stronger. Gus says that's character." },
  { id: "legs", name: "Three legs", price: 130, from: 2, words: "The rig stands on the floor. That was a mistake, and I've corrected it.", by: "Gus, tyres. Also stairs", feel: "The whole rig leans with the car.", where: "Under the frame", click: "It stands up. By itself. Like a cow." },
];
export const extra = (id: string): Extra | undefined => EXTRAS.find((x) => x.id === id);
/** For sale, not yet for sale, or already yours. */
export const shelf = (x: Extra, stage: number, kit: readonly string[], parcels: readonly string[]): "yours" | "coming" | "later" | "now" => (kit.includes(x.id) ? "yours" : parcels.includes(x.id) ? "coming" : x.from > stage ? "later" : "now");
/** The car of a series, and with it the wheel. */
export const wheelOf = (stage: number): string => STAGES[Math.min(stage, STAGES.length - 1)]!.rounds.at(-1)!.car;
/** Every series brings its own wheel. The first one lies in the big box. */
export const wheelName: Record<string, string> = { stock: "The stock car wheel", cup: "The Cup wheel", gt: "The GT wheel", formula: "The formula wheel", volt: "The Volt wheel", proto: "The prototype wheel", zenith: "Something that isn't a wheel" };
export const wheelSays: Record<string, string> = { cup: "Suede. It smells like a jacket somebody was proud of.", gt: "The top is missing. You check the box. It's meant to be missing.", formula: "It has its own screen, and more buttons than your first phone.", volt: "It hardly weighs anything. Most of it is an idea.", proto: "Small, square, serious. The last one.", zenith: "Two grips on a blade. There's no sender on the box. The box is warm." };
/** What a parcel is called on its label. */
export const label = (id: string): string => (id.startsWith("wheel:") ? (wheelName[id.slice(6)] ?? "A wheel") : (extra(id)?.name ?? id));
