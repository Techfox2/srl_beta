/** A save that travels: out as text or a file, back in on another browser, device or web address. */
import { audio } from "../audio/audio.ts";
import { touchy } from "../device.ts";
import { pack, unpack, type Parcel } from "../pack.ts";
import { app } from "../shell.ts";
import { only } from "../photos.ts";
import { replace, save } from "../store.ts";
import { el, text } from "../ui/dom.ts";
import { ask, backButton, button, copy, download, layer, toast } from "../ui/kit.ts";
import { confirm } from "./settings.ts";

export async function takeAlong(): Promise<void> {
  const code = await pack(save, touchy).catch(() => ""); if (!code) { toast("This browser is too old to pack a save."); return; }
  await ask<void>((done) => {
    const a = el("textarea", { class: "share", readonly: "", "aria-label": "Your save" }); a.value = code; const file = `srl-save-${save.driver.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "driver"}.txt`;
    // The single-file version runs where pages may not start a download.
    const l = layer("dialog", el("h2", {}, "Your save"), el("p", { class: "dim" }, "Your driver, your career, your tracks and settings. Load it under Settings, Data in another browser, on another device or at the game's new address. Your online account isn't in it, so sign in again there."), a, el("nav", { class: "row-nav" }, button("Copy", () => copy(a), { class: "btn main", first: true }), import.meta.env.MODE === "single" || app ? null : button("Save as a file", () => download(file, code, "text/plain")), backButton(() => done(), "Close"))); l.back = () => done(); return l;
  });
}
export async function bringBack(): Promise<void> {
  const p = await ask<Parcel | null>((done) => {
    const a = el("textarea", { class: "share", spellcheck: "false", placeholder: "SRLSAVE1.\u2026", "aria-label": "Save" }), msg = el("p", { class: "dim", role: "status" }, "Paste it here, or choose the file."), file = el("input", { type: "file", accept: ".txt,text/plain", hidden: "" });
    const read = async (t: string): Promise<void> => { try { done(await unpack(t, save, touchy)); } catch (e) { text(msg, (e as Error).message); audio.ui("bad"); } }; file.addEventListener("change", () => { const f = file.files?.[0]; if (f) void f.text().then(read, () => text(msg, "That file can't be read.")); file.value = ""; });
    const l = layer("dialog", el("h2", {}, "Load a save"), msg, a, file, el("nav", { class: "row-nav" }, button("Load it", () => void read(a.value), { class: "btn main" }), button("Choose a file", () => file.click()), backButton(() => done(null)))); l.back = () => done(null); return l;
  });
  if (!p) return; const day = p.at ? `It is from ${new Date(p.at).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}. ` : ""; if (!(await confirm(`Load the save of ${p.name}?`, "Load it", "Not now", `${day}It replaces the driver, the career, the tracks and the settings you have here.`))) return;
  if (replace(p.save)) { only([p.save.career, ...(p.save.parked ?? []).map((q) => q.career)].flatMap((c) => c?.seed ?? [])); location.reload(); } else toast("This browser doesn't let the game keep anything.");
}
