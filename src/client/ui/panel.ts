/** Small pieces of the kart track that the film before it needs too. */
import { el } from "./dom.ts";
import { layer, type Layer } from "./kit.ts";

type Kid = Node | string;
/** Somebody stands in front of you and waits for an answer. The question and the answers are on the left, the person stays in sight. */
export const panel = (kind: string, ...kids: Kid[]): Layer => layer(`k-choose ${kind}`, el("div", { class: "k-panel" }, ...kids));
/** What to press, side by side. */
export const keyBox = (...keys: Kid[]): HTMLElement => el("div", { class: "k-keys" }, ...keys);
