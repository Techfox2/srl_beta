/** Where you sit, to choose while the race waits. */
import { touchy } from "../device.ts";
import type { Session } from "../session.ts";
import { persist, save } from "../store.ts";
import { pick } from "../ui/kit.ts";

export const seats = (s: Session): HTMLElement => { const r = pick("View", save.settings.camera, [["chase", "Behind"], ["close", "Close"], ["hood", "Bonnet"], ["cockpit", "Seat"]] as const, (v) => { s.sit(v); persist(); }, touchy ? "While driving, tap the sky twice for the next one. Hold it to look back." : ""); r.classList.add("view-row"); return r; };
