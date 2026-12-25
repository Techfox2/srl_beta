/** The data sheet of a car: what it is, and what it does when somebody drives it. */
import { trimFor } from "../../sim/cars.ts";
import { figures } from "../../sim/figures.ts";
import { HYBRID, VOLT, VORTEX } from "../../sim/special.ts";
import { save } from "../store.ts";
import { clear, el } from "../ui/dom.ts";

const MAKE: Record<string, readonly [engine: string, drive: string]> = {
  stock: ["V8", "Rear wheels"], cup: ["Flat six", "Rear wheels"], gt: ["Twin-turbo V8", "Rear wheels"], "formula-oval": ["V6 turbo hybrid", "Rear wheels"], formula: ["V6 turbo hybrid", "Rear wheels"], volt: ["Electric", "All four, active"], proto: ["V4 turbo, 2 litres", "Rear, and front on demand"], shadow: ["V12, five litres", "Rear wheels"], zenith: ["Turbine, four motors", "All four, active"],
};
const hp = (kw: number): number => Math.round((kw * 1.35962) / 2) * 2, m = (x: number): string => (Math.round(x * 100) / 100).toFixed(2);
/** Name and value, the ones people ask for first in front. The Volt's come from the sheet its maker published, and a test drives them. */
export function facts(car: string): [string, string][] {
  const f = figures(car), S = trimFor(car, "race"), [engine, drive] = MAKE[car]!, mph = save.settings.units === "mph", speed = (kmh: number): string => (mph ? `${Math.round(kmh / 1.60934)} mph` : `${kmh} km/h`), a = mph ? "0 to 62 mph" : "0 to 100 km/h", b = mph ? "0 to 124 mph" : "0 to 200 km/h", size: [string, string][] = [["Length, width", `${m(S.hz * 2)} × ${m(S.hx * 2)} m`], ["Wheelbase", `${m(S.a + S.b)} m`]];
  if (car === "volt") return [["In a race", `${VOLT.race} kW, ${hp(VOLT.race)} hp`], ["Surge, qualifying", `${VOLT.surge} kW, ${hp(VOLT.surge)} hp`], ["Back on the brakes", `Up to ${VOLT.back} kW`], [a, "1.8 s"], [b, `${f.to200.toFixed(1)} s`], ["Top speed", speed(f.top)], ["Battery", `${VOLT.battery} kWh for a race`], ["Driven wheels", drive], ["Weight, no driver", "954 kg"], ...size, ["Tyres", "Grooved, or full wets"]];
  if (car === "proto") { const front = hp(HYBRID.motor); return [["Power", `${f.hp} hp`], [a, `${f.to100.toFixed(1)} s`], ["Top speed", speed(f.top)], [b, `${f.to200.toFixed(1)} s`], ["Engine", `${engine}, ${f.hp - front} hp`], ["Front motor", `${front} hp, while the battery lasts`], ["Driven wheels", drive], ["Weight, no driver", "849 kg"], ["From 200 to a stop", `${f.stop} m`], ...size]; }
  if (car === "zenith") return [["Power", `${f.hp} hp`], [a, `${f.to100.toFixed(1)} s`], ["Top speed", speed(f.top)], [b, `${f.to200.toFixed(1)} s`], ["Fans", `2, worth ${Math.round(VORTEX.pull / 98.1) * 10} kg on the tyres for ${VORTEX.last} s`], ["Engine", engine], ["Driven wheels", drive], ["Weight and driver", `${f.kg} kg`], ["From 200 to a stop", `${f.stop} m`], ...size, ["Rulebook", "None"]];
  return [["Power", `${f.hp} hp`], [a, `${f.to100.toFixed(1)} s`], ["Top speed", speed(f.top)], ["Weight and driver", `${f.kg} kg`], [b, `${f.to200.toFixed(1)} s`], ["Engine", engine], ["Gears", String(S.gears.length)], ["Driven wheels", drive], ["From 200 to a stop", `${f.stop} m`], ...size];
}
export function sheet(): { root: HTMLElement; show(car: string, name: string): void } {
  const list = el("ul"), head = el("h3"), root = el("aside", { class: "data-sheet" }, head, list);
  return { root, show(car, name) { head.textContent = name; clear(list); list.append(...facts(car).map(([k, v]) => el("li", {}, el("small", {}, k), el("b", {}, v)))); } };
}
