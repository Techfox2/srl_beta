/** Called by pack.py: node simplify.mjs <dir>. Thins a mesh to several levels and orders each level's triangles for the GPU. */
import { readFileSync, writeFileSync } from "node:fs";
import { MeshoptEncoder, MeshoptSimplifier } from "meshoptimizer";
await MeshoptSimplifier.ready; await MeshoptEncoder.ready; MeshoptSimplifier.useExperimentalFeatures = true;
const dir = process.argv[2], job = JSON.parse(readFileSync(`${dir}/job.json`, "utf8")), out = [];
const f32 = (n) => { const b = readFileSync(`${dir}/${n}`); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); }, u32 = (n) => { const b = readFileSync(`${dir}/${n}`); return new Uint32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); };
for (const m of job.meshes) {
  const V = f32(`${m.id}.v`), N0 = f32(`${m.id}.n`), cls = u32(`${m.id}.c`);
  for (const [k, L] of m.lods.entries()) {
    let idx = u32(`${m.id}.${k}.i`); const full = idx.length / 3, /* Lacquer mirrors, so a bend in the light shows long before a bend in the shape does. */ N = N0.map((x, i) => (cls[(i / 3) | 0] ? x : x * (L.shine ?? 1)));
    const [r, err] = MeshoptSimplifier.simplifyWithAttributes(idx, V, 3, N, 3, [L.nw, L.nw, L.nw], null, Math.min(idx.length, Math.max(3, L.target * 3)), L.err, ["ErrorAbsolute", ...(L.prune ? ["Prune"] : []), ...(L.loose ? ["Permissive"] : [])]); idx = r;
    const by = [[], [], []]; for (let i = 0; i < idx.length; i += 3) by[cls[idx[i]]].push(idx[i], idx[i + 1], idx[i + 2]);
    by.forEach((a, c) => {
      const q = Uint32Array.from(a); if (q.length) { const [remap] = MeshoptEncoder.reorderMesh(q, true, true), inv = new Uint32Array(V.length / 3); remap.forEach((n, o) => { if (n !== 0xffffffff) inv[n] = o; }); q.forEach((v, i) => { q[i] = inv[v]; }); }
      writeFileSync(`${dir}/${m.id}.${k}.${c}.o`, Buffer.from(q.buffer));
    });
    out.push(`${m.id}.${k}: ${full} -> ${idx.length / 3} (${(err * 1000).toFixed(2)} mm)`);
  }
}
console.log(out.join("  "));
