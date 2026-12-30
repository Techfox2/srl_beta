/** Called by toon.py: node thin.mjs <dir>. Thins one mesh, leaves the points alone that are locked, and orders the rest for the GPU. */
import { readFileSync, writeFileSync } from "node:fs";
import { MeshoptEncoder, MeshoptSimplifier } from "meshoptimizer";
await MeshoptSimplifier.ready; await MeshoptEncoder.ready;
const dir = process.argv[2], raw = (n, T) => { const b = readFileSync(`${dir}/${n}`); return new T(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); };
for (const { id, tris, err, weights } of JSON.parse(readFileSync(`${dir}/job.json`, "utf8"))) {
  const V = raw(`${id}.v`, Float32Array), A = raw(`${id}.a`, Float32Array), L = raw(`${id}.l`, Uint8Array), I = raw(`${id}.i`, Uint32Array);
  const [r] = MeshoptSimplifier.simplifyWithAttributes(I, V, 3, A, weights.length, weights, L, Math.min(I.length, tris * 3), err, ["ErrorAbsolute"]);
  const q = Uint32Array.from(r), [to] = MeshoptEncoder.reorderMesh(q, true, true), back = new Uint32Array(V.length / 3); to.forEach((n, o) => { if (n !== 0xffffffff) back[n] = o; }); writeFileSync(`${dir}/${id}.o`, Buffer.from(q.map((v) => back[v]).buffer));
}
