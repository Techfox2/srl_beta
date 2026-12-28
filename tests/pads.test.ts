import { describe, expect, it } from "vitest";
import { atHome, buttonName, familyOf, isWheel, padName, PB, stateOf, stick, trigger, type RawPad } from "../src/client/pads.ts";

const pad = (id: string, mapping: string, axes: number[], n: number, on: number[] = []): RawPad => ({ id, mapping, axes, buttons: Array.from({ length: n }, (_, i) => ({ value: on.includes(i) ? 1 : 0, pressed: on.includes(i) })) });
const lit = (p: RawPad): number[] => stateOf(p).b.flatMap((v, i) => (v > 0.5 ? [i] : []));
describe("controllers", () => {
  it("knows wheels from controllers, whatever the browser calls them", () => {
    expect(isWheel(pad("G29 Driving Force Racing Wheel (Vendor: 046d Product: c24f)", "", [0, 0, 0, 0], 25))).toBe(true); expect(isWheel(pad("Heusinkveld Pedals", "", [0, 0, 0], 0))).toBe(true); expect(isWheel(pad("Some USB box", "", [0, 0, 0], 32))).toBe(true);
    for (const id of ["Xbox 360 Controller (XInput STANDARD GAMEPAD)", "045e-02ea-Microsoft X-Box One S pad", "Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)", "8BitDo Pro 2", "Pro Controller (STANDARD GAMEPAD Vendor: 057e Product: 2009)"]) expect(isWheel(pad(id, "", [0, 0, 0, 0, 0, 0, 0, 0], 11)), id).toBe(false); expect(isWheel(pad("Generic USB Joystick", "", Array(10).fill(0), 12))).toBe(false);
  });
  it("takes a controller without a name for what it is, and leaves boxes and pedals alone", () => {
    for (const [id, axes, n] of [["0079-0006-Generic   USB  Joystick  ", 4, 16], ["2dc8-6012-", 4, 19], [" (Vendor: 2dc8 Product: 6012)", 10, 15]] as const) expect(isWheel(pad(id, "", Array(axes).fill(0), n)), id).toBe(false);
    for (const [id, axes, n] of [[" (Vendor: 1234 Product: 0001)", 3, 0], [" (Vendor: 1234 Product: 0003)", 8, 32], ["0eb7-0020-", 6, 32]] as const) expect(isWheel(pad(id, "", Array(axes).fill(0), n)), id).toBe(true);
  });
  it("listens to a stick only after it has been at rest", () => { expect(atHome("ghost", 0, -1)).toBe(false); expect(atHome("ghost", 0, -1)).toBe(false); expect(atHome("hand", 0.02, -0.04)).toBe(true); expect(atHome("hand", 0, -1)).toBe(true); expect(atHome("ghost", 0, 0)).toBe(true); });
  it("prints what is on the buttons", () => { expect(familyOf("Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)")).toBe("ps"); expect(buttonName("Pro Controller (Vendor: 057e)", PB.south)).toBe("B"); expect(buttonName("Xbox Wireless Controller", PB.south)).toBe("A"); expect(buttonName("DualSense", PB.rt)).toBe("R2"); expect(padName("Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 02fd)")).toBe("Xbox Wireless Controller"); expect(padName("045e-02ea-Microsoft X-Box One S pad")).toBe("Microsoft X-Box One S pad"); expect(padName("")).toBe("Controller"); });
  it("sorts raw layouts into the standard one", () => {
    const x = (axes: number[], on: number[] = []) => pad("045e-02ea-Microsoft X-Box One S pad", "", axes, 11, on); expect(lit(x([0, 0, 0, 0, 0, 0, 0, 0]))).toEqual([]); expect(lit(x([0, 0, -1, 0, 0, 1, 0, -1], [0, 7]))).toEqual([PB.south, PB.rt, PB.menu, PB.up]); expect(stateOf(x([0.5, 0, -1, 0.3, 0, -1, 0, 0])).axes).toEqual([0.5, 0, 0.3, 0]); expect(stateOf(x([0, 0, -1, 0, 0, -1, 0, 0])).b[PB.rt]).toBe(0);
    const p = (axes: number[], on: number[] = []) => pad("054c-0ce6-DualSense Wireless Controller", "", axes, 14, on); expect(lit(p([0, 0, 0, -1, -1, 0, 0, 0, 0, 1.28], [1]))).toEqual([PB.south]); expect(lit(p([0, 0, 0, -1, 0.9, 0, 0, 0, 0, 1.28], [0]))).toEqual([PB.west, PB.rt]);
    for (const [v, d] of [[-1, [PB.up]], [-0.428, [PB.right]], [0.142, [PB.down]], [0.714, [PB.left]], [1, [PB.up, PB.left]]] as const) expect(lit(p([0, 0, 0, -1, -1, 0, 0, 0, 0, v])), String(v)).toEqual([...d]);
  });
  it("gives a stick a dead centre and full travel", () => { expect(stick(0.07, 0.08, 1.5)).toBe(0); expect(stick(-1, 0.08, 1.5)).toBe(-1); expect(stick(0.97, 0.08, 1.5)).toBe(1); expect(stick(0.5, 0.08, 1.5)).toBeLessThan(0.5); expect(trigger(0.03)).toBe(0); expect(trigger(1)).toBe(1); });
});
