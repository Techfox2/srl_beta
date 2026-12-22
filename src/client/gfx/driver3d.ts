/** The driver as a figure in the car. */
import * as THREE from "three";
import type { Look } from "./looks.ts";
export interface Driver { group: THREE.Group; setLook(l: Look): void; show(on: boolean): void; steer(a: number): void; reach(w: THREE.Vector4): void }
export function makeDriver(look: Look, pose: "sit" | "lie", level: number): Driver {
  const group = new THREE.Group(), shell = new THREE.MeshPhysicalMaterial({ color: look.helmet, roughness: 0.3, clearcoat: 1 }), h = new THREE.Mesh(new THREE.SphereGeometry(0.14, level ? 12 : 30, level ? 8 : 20), shell); h.position.set(0, pose === "sit" ? 0.86 : 0.62, pose === "sit" ? 0.06 : -0.08); group.add(h);
  return { group, setLook: (l) => void shell.color.set(l.helmet), show: (on) => void (group.visible = on), steer: () => undefined, reach: () => undefined };
}
