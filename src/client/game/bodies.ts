/** Which body the car wears, where its class has several. The choice counts for every race in that class, on this device and online. */
import { BODIES } from "../../sim/cars.ts";
import { persist, save } from "../store.ts";
import { clear, el } from "../ui/dom.ts";
import { pick } from "../ui/kit.ts";

/** A row that follows the class: call `show` when another one is chosen. Where there is nothing to choose it is not there. */
export function bodyRow(changed: () => void): { root: HTMLElement; show(car: string): void } {
  const root = el("div", { class: "body-row" }), show = (car: string): void => {
    clear(root); const B = BODIES[car], mine = save.driver.bodies; root.hidden = !B; if (!B) return;
    const row = pick("Body", mine[car] ?? 0, B.map(([name], i) => [i, name] as const), (v) => { if (v) mine[car] = v; else delete mine[car]; about.textContent = B[v]![1]; persist(); changed(); }, B[mine[car] ?? 0]![1]), about = row.querySelector("small")!; root.append(row);
  };
  return { root, show };
}
