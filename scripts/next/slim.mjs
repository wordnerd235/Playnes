// Makes a lighter copy of a sample model: fewer triangles where they don't show, same picture.
// Run:  node scripts/next/slim.mjs in.glb out.glb <triangles> [module folder with meshoptimizer]
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
const [inp, out, target, from = "."] = process.argv.slice(2);
const req = createRequire(pathToFileURL(from.endsWith("/") ? from : from + "/"));
const { MeshoptSimplifier: S } = await import(pathToFileURL(req.resolve("meshoptimizer")).href);
await S.ready;
S.useExperimentalFeatures = true;
const b = readFileSync(inp), jl = b.readUInt32LE(12), j = JSON.parse(b.subarray(20, 20 + jl)), bin = b.subarray(28 + jl);
const T = { 5126: Float32Array, 5123: Uint16Array, 5125: Uint32Array, 5121: Uint8Array }, N = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
const read = (i) => { const a = j.accessors[i], v = j.bufferViews[a.bufferView], n = a.count * N[a.type]; return new T[a.componentType](bin.buffer.slice(bin.byteOffset + v.byteOffset, bin.byteOffset + v.byteOffset + n * T[a.componentType].BYTES_PER_ELEMENT)); };
const parts = [], views = []; let off = 0;
const put = (buf, target) => { const p = (4 - (off % 4)) % 4; if (p) { parts.push(Buffer.alloc(p)); off += p; } const u = Buffer.from(buf.buffer ?? buf, buf.byteOffset ?? 0, buf.byteLength); parts.push(u); views.push({ buffer: 0, byteOffset: off, byteLength: u.length, ...(target ? { target } : {}) }); off += u.length; return views.length - 1; };
const acc = []; const add = (arr, like, target, extra = {}) => { acc.push({ bufferView: put(arr, target), componentType: like.componentType, count: arr.length / N[like.type], type: like.type, ...(like.normalized ? { normalized: true } : {}), ...extra }); return acc.length - 1; };
const total = j.meshes.flatMap((m) => m.primitives).reduce((s, p) => s + j.accessors[p.indices].count / 3, 0);
let made = 0;
for (const m of j.meshes) for (const p of m.primitives) {
  const pos = read(p.attributes.POSITION), nor = read(p.attributes.NORMAL), uv = read(p.attributes.TEXCOORD_0), idx = new Uint32Array(read(p.indices)), n = pos.length / 3;
  const at = new Float32Array(n * 5); for (let i = 0; i < n; i++) { at.set(nor.subarray(i * 3, i * 3 + 3), i * 5); at.set(uv.subarray(i * 2, i * 2 + 2), i * 5 + 3); }
  const want = Math.floor((idx.length / 3) * (target / total)) * 3;
  const [ix] = S.simplifyWithAttributes(idx, pos, 3, at, 5, [0.35, 0.35, 0.35, 1.2, 1.2], null, want, 0.05);
  const map = new Int32Array(n).fill(-1); let k = 0; const ni = new Uint16Array(ix.length); ix.forEach((v, i) => { if (map[v] < 0) map[v] = k++; ni[i] = map[v]; });
  const a2 = {};
  for (const [name, i] of Object.entries(p.attributes)) {
    const src = read(i), w = N[j.accessors[i].type], dst = new src.constructor(k * w); for (let v = 0; v < n; v++) if (map[v] >= 0) dst.set(src.subarray(v * w, v * w + w), map[v] * w);
    const e = {}; if (name === "POSITION") { e.min = [9, 9, 9]; e.max = [-9, -9, -9]; dst.forEach((x, q) => { e.min[q % 3] = Math.min(e.min[q % 3], x); e.max[q % 3] = Math.max(e.max[q % 3], x); }); }
    a2[name] = add(dst, j.accessors[i], 34962, e);
  }
  p.attributes = a2; p.indices = add(ni, { componentType: 5123, type: "SCALAR" }, 34963); made += ix.length / 3;
}
for (const s of j.skins ?? []) s.inverseBindMatrices = add(read(s.inverseBindMatrices), { componentType: 5126, type: "MAT4" });
for (const im of j.images ?? []) { const v = j.bufferViews[im.bufferView]; im.bufferView = put(bin.subarray(v.byteOffset, v.byteOffset + v.byteLength)); }
j.accessors = acc; j.bufferViews = views; while (off % 4) { parts.push(Buffer.alloc(1)); off++; } j.buffers = [{ byteLength: off }];
let js = Buffer.from(JSON.stringify(j)); js = Buffer.concat([js, Buffer.alloc((4 - (js.length % 4)) % 4, 0x20)]);
const h = Buffer.alloc(20); h.writeUInt32LE(0x46546c67, 0); h.writeUInt32LE(2, 4); h.writeUInt32LE(28 + js.length + off, 8); h.writeUInt32LE(js.length, 12); h.writeUInt32LE(0x4e4f534a, 16); const h2 = Buffer.alloc(8); h2.writeUInt32LE(off, 0); h2.writeUInt32LE(0x004e4942, 4);
writeFileSync(out, Buffer.concat([h, js, h2, ...parts]));
console.log(`${out}: ${made} triangles (from ${total}), ${Math.round((28 + js.length + off) / 1024)} KB`);
