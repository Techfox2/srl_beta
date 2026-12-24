/**
 * Which of the two graphics paths draws this game. The full one is for PCs and laptops, the lean one for phones and tablets, and for old PCs that ask for it.
 * Every surface is built for one of them, so this is decided once, while the page opens.
 */
import { touchy } from "./device.ts";
import { save } from "./store.ts";

const asked = typeof location !== "undefined" ? new URLSearchParams(location.search).get("gfx") : null;
/** What the settings ask for, whatever is running. */
export const wanted = (): boolean => (save.settings.path === "auto" ? touchy || save.settings.quality === "low" : save.settings.path === "lean");
export const lean: boolean = asked ? asked === "lean" : wanted();
