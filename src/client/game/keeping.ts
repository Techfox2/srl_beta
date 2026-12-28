/** Careers that live online: bringing them in, telling what happened, and signing out. The work is done in cloud.ts. */
import { audio } from "../audio/audio.ts";
import { cloud, push, signedIn, visit } from "../cloud.ts";
import { engine } from "../engine.ts";
import { empty } from "../slots.ts";
import { persist, save } from "../store.ts";
import { el } from "../ui/dom.ts";
import { ask, backButton, button, layer, toast } from "../ui/kit.ts";
import { showroom } from "./app.ts";

/** Brings both sides together. True when the careers here are different ones now. `fresh` is somebody who has just signed in. */
export async function arrive(fresh: "new" | "in" | "" = ""): Promise<boolean> {
  const v = await visit(); if (v.out) { toast("Your sign-in has run out. Sign in again under Multiplayer, Ranked. Your careers are still on this device.", 7000); return false; } if (v.settings) { engine.apply(); audio.volumes(); } if (v.took) showroom().relook();
  const s = cloud.state; if (v.twice) toast("Somebody drove on two devices at once. The career goes on from where more time was spent at the wheel.", 8000); else if (v.took) toast(fresh ? "Your careers are here." : "Your careers from your other device are here.", 4200); else if (fresh && s === "behind") toast("This account has careers already. They come to you when you are back in the main menu.", 7000); else if (fresh && s === "saved") toast(fresh === "new" ? "Your licence is created. From now on your careers are saved online." : "You are signed in. Your careers are saved online.", 6000); else if (fresh && s !== "off") toast("You are signed in. Your careers go online as soon as the server answers.", 6000);
  return v.took;
}
/** Only when they are safe online do the careers leave this device. False when somebody thought better of it. */
export async function signOut(leave: () => void): Promise<boolean> {
  const forget = (): void => { leave(); Object.assign(save, { token: "", account: "", ranks: {}, card: null }); cloud.state = "off"; };
  if (cloud.home && signedIn() && (await push())) { forget(); save.cloud = null; empty(); persist(true); showroom().relook(); return true; }
  const go = await ask<boolean>((done) => { const l = layer("dialog", el("h2", {}, "Not everything is online"), el("p", { class: "dim" }, "The last things you did couldn't be saved online just now. If you sign out, your careers stay on this device, and they join the others when you sign in again."), el("nav", { class: "row-nav" }, button("Stay signed in", () => done(false), { class: "btn main", first: true }), button("Sign out", () => done(true)), backButton(() => done(false)))); l.back = () => done(false); return l; });
  if (go) { forget(); persist(true); } return go;
}
