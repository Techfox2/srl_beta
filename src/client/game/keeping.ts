/** A career that lives online: bringing it in, telling what happened, and signing out. The work is done in cloud.ts. */
import { audio } from "../audio/audio.ts";
import { cloud, push, signedIn, visit } from "../cloud.ts";
import { engine } from "../engine.ts";
import { called, empty, standing, type Two } from "../slots.ts";
import { ahead, type Parked, persist, save } from "../store.ts";
import { el } from "../ui/dom.ts";
import { ask, backButton, button, layer, toast, top } from "../ui/kit.ts";
import { cover, seconds, showroom } from "./app.ts";

/** How far somebody has come, and how long it took. */
const far = (p: Parked): string => `${standing(p.career)}, ${p.stats.seconds >= 5400 ? `${Math.round(p.stats.seconds / 3600)} hours` : `${Math.round(p.stats.seconds / 60)} minutes`} at the wheel`;
/** A career was begun here before somebody signed in, and their licence has another one. There is one to a player, so they say which. No way around it: whatever a stray key did here could not be undone. */
const which = ({ here, there }: Two): Promise<"here" | "there"> => ask((done) => {
  const best = ahead(here, there) ? "here" : "there", one = (v: "here" | "there", p: Parked, where: string) => button(called(p.driver), () => done(v), { class: `btn${v === best ? " main" : ""}`, first: v === best, note: `${where}: ${far(p)}` });
  return layer("dialog", el("h2", {}, "Two careers, one driver"), el("p", { class: "dim" }, "You began one on this device and another one with your licence. Only one of them goes on, with its driver, and the other one ends here. Which one is yours?"), el("nav", { class: "row-nav" }, one("there", there, "With your licence"), one("here", here, "On this device")));
});
/** Brings both sides together. True when the career here is a different one now. `fresh` is somebody who has just signed in. */
export async function arrive(fresh: "new" | "in" | "" = ""): Promise<boolean> {
  const go = (keep?: "here" | "there") => (fresh ? cover(fresh === "new" ? "Saving your career online" : "Bringing your career here", () => visit(keep)) : visit(keep)); let v = await go(); if (v.two) { /* On the way back to the main menu the answer may be there before the menu is. The question belongs on top of it. */ if (!fresh) while (!top()) await seconds(0.2); if (!cloud.home) return false; v = await go(await which(v.two)); }
  if (v.out) { toast("Your sign-in has run out. Sign in again under Multiplayer, Ranked. Your career is still on this device.", 7000); return false; } if (v.settings) { engine.apply(); audio.volumes(); } if (v.took) showroom().relook();
  const s = cloud.state; if (v.twice) toast("Somebody drove on two devices at once. The career goes on from where more time was spent at the wheel.", 8000); else if (v.took) toast(fresh ? "Your career is here." : "Your career from your other device is here.", 4200); else if (v.settings && !fresh) toast("Your settings from your other device are here.", 4200); else if (fresh && s === "behind") toast("This licence has a career already. It comes to you when you are back in the main menu.", 7000); else if (fresh && s === "saved") toast(fresh === "new" ? "Your licence is created. From now on your driver, your career and your settings are saved online with it." : "You are signed in. Your driver, your career and your settings are saved online.", 6000); else if (fresh && s !== "off") toast("You are signed in. Your career goes online as soon as the server answers.", 6000);
  return v.took || v.settings;
}
/** Only when everything is safe online does it leave this device. False when somebody thought better of it. */
export async function signOut(leave: () => void): Promise<boolean> {
  const forget = (): void => { leave(); Object.assign(save, { token: "", account: "", ranks: {}, card: null }); cloud.state = "off"; };
  if (cloud.home && signedIn() && (await push())) { forget(); save.cloud = null; empty(); engine.apply(); audio.volumes(); persist(true); showroom().relook(); return true; }
  const go = await ask<boolean>((done) => { const l = layer("dialog", el("h2", {}, "Not everything is online"), el("p", { class: "dim" }, "The last things you did couldn't be saved online just now. If you sign out, your career stays on this device, and it goes online when you sign in again."), el("nav", { class: "row-nav" }, button("Stay signed in", () => done(false), { class: "btn main", first: true }), button("Sign out", () => done(true)), backButton(() => done(false)))); l.back = () => done(false); return l; });
  if (go) { forget(); persist(true); } return go;
}
