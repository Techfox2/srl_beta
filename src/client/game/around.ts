/** Your room, when you get up from the desk and look at it. */
import type { Room } from "../gfx/room.ts";
import { photos } from "../photos.ts";
import { persist, save } from "../store.ts";
import { el } from "../ui/dom.ts";
import { ask, button, layer } from "../ui/kit.ts";
import { thing } from "./attic.ts";

/** Goes over to one of your things, with what somebody once said about it. */
export async function lookAt(room: Room, id: string): Promise<void> {
  const t = thing(id); if (!t) return; await room.see(id);
  for (;;) {
    const go = await ask<"back" | "next">((done) => { const l = layer("thing-card", el("div", {}, el("h2", {}, t.name), el("p", {}, t.words), el("small", {}, t.by)), el("nav", { class: "row-nav" }, button("Back to the desk", () => done("back"), { class: "btn main", first: true }), id === "frame" && photos().length > 1 ? button("Another photo", () => done("next")) : null)); l.back = () => done("back"); return l; }); if (go === "back") return;
    const l = photos(), c = save.career, was = c.mem.find((x) => x.startsWith("frame:"))?.slice(6) ?? l[0]!.id, i = l.findIndex((p) => p.id === was); c.mem = c.mem.filter((x) => !x.startsWith("frame:")); c.mem.push(`frame:${l[(i + 1) % l.length]!.id}`); persist(); room.again("frame");
  }
}
