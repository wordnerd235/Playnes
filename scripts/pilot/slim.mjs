// The last step of the pilot kit: each piece down to its number of triangles (fewer where they
// don't show), and its numbers packed small.
// Run:  node scripts/pilot/slim.mjs kit-raw.glb public-next/models/pilot-kit.glb <folder with meshoptimizer>
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
const [inp, out, from = "."] = process.argv.slice(2);
const req = createRequire(pathToFileURL(from.endsWith("/") ? from : from + "/"));
const { MeshoptSimplifier: S } = await import(pathToFileURL(req.resolve("meshoptimizer")).href);
await S.ready;
S.useExperimentalFeatures = true;
const b = readFileSync(inp), jl = b.readUInt32LE(12), j = JSON.parse(b.subarray(20, 20 + jl)), bin = b.subarray(28 + jl);
const T = { 5120: Int8Array, 5126: Float32Array, 5123: Uint16Array, 5125: Uint32Array, 5121: Uint8Array }, N = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
const read = (i) => { const a = j.accessors[i], v = j.bufferViews[a.bufferView], n = a.count * N[a.type]; return new T[a.componentType](bin.buffer.slice(bin.byteOffset + v.byteOffset, bin.byteOffset + v.byteOffset + n * T[a.componentType].BYTES_PER_ELEMENT)); };
const parts = [], views = []; let off = 0;
const put = (buf) => { const p = (4 - (off % 4)) % 4; if (p) { parts.push(Buffer.alloc(p)); off += p; } const u = Buffer.from(buf.buffer ?? buf, buf.byteOffset ?? 0, buf.byteLength); parts.push(u); views.push({ buffer: 0, byteOffset: off, byteLength: u.length }); off += u.length; return views.length - 1; };
const acc = [], CT = new Map([[Int8Array, 5120], [Uint8Array, 5121], [Uint16Array, 5123], [Float32Array, 5126]]);
const add = (arr, type, normalized) => { acc.push({ bufferView: put(arr), componentType: CT.get(arr.constructor), count: arr.length / N[type], type, ...(normalized ? { normalized: true } : {}) }); return acc.length - 1; };
let total = 0; const seen = {};
for (const m of j.meshes) for (const p of m.primitives) {
  const A = Object.fromEntries(Object.entries(p.attributes).map(([k, i]) => [k, read(i)])), pos = A.POSITION, n = pos.length / 3, idx = new Uint32Array(read(p.indices)), at = new Float32Array(n * 6);
  for (let i = 0; i < n; i++) { at.set(A.NORMAL.subarray(i * 3, i * 3 + 3), i * 6); at.set(A.TEXCOORD_0.subarray(i * 2, i * 2 + 2), i * 6 + 3); at[i * 6 + 5] = A._SHADE[i]; }
  const want = p.extras.tris * 3, [ix] = want >= idx.length ? [idx] : S.simplifyWithAttributes(idx, pos, 3, at, 6, [0.35, 0.35, 0.35, 1.2, 1.2, 0.15], null, want, 0.08);
  const map = new Int32Array(n).fill(-1); let k = 0; const ni = new Uint16Array(ix.length); ix.forEach((v, i) => { if (map[v] < 0) map[v] = k++; ni[i] = map[v]; });
  const take = (src, w, make, f = (x) => x, w2 = w) => { const d = new make(k * w2); for (let v = 0; v < n; v++) if (map[v] >= 0) for (let q = 0; q < w; q++) d[map[v] * w2 + q] = f(src[v * w + q]); return d; };
  const w8 = take(A.WEIGHTS_0, 4, Uint8Array, (x) => Math.round(x * 255)); for (let v = 0; v < k; v++) { w8[v * 4] = 0; w8[v * 4] = 255 - w8[v * 4 + 1] - w8[v * 4 + 2] - w8[v * 4 + 3]; }
  p.attributes = {
    POSITION: add(take(pos, 3, Float32Array), "VEC3"), NORMAL: add(take(A.NORMAL, 3, Int8Array, (x) => Math.round(x * 127), 4), "VEC4", true), TEXCOORD_0: add(take(A.TEXCOORD_0, 2, Uint16Array, (x) => Math.round(x * 65535)), "VEC2", true),
    JOINTS_0: add(take(A.JOINTS_0, 4, Uint8Array), "VEC4"), WEIGHTS_0: add(w8, "VEC4", true), _SHADE: add(take(A._SHADE, 1, Uint8Array, (x) => Math.round(x * 255)), "SCALAR", true),
    ...Object.fromEntries(Object.keys(A).filter((q) => /^_(HAPPY|WIDE|ROUND)$/.test(q)).map((q) => [q, add(take(A[q], 3, Float32Array), "VEC3")])),
  };
  p.indices = add(ni, "SCALAR"); total += ix.length / 3; seen[m.name] = ix.length / 3; delete p.extras;
}
for (const s of j.skins) s.inverseBindMatrices = add(read(s.inverseBindMatrices), "MAT4");
for (const im of j.extras.pics) for (const q of ["shade", "dye", "shine"]) { const v = j.bufferViews[im[q]]; im[q] = put(bin.subarray(v.byteOffset, v.byteOffset + v.byteLength)); }
j.accessors = acc; j.bufferViews = views; while (off % 4) { parts.push(Buffer.alloc(1)); off++; } j.buffers = [{ byteLength: off }];
let js = Buffer.from(JSON.stringify(j)); js = Buffer.concat([js, Buffer.alloc((4 - (js.length % 4)) % 4, 0x20)]);
const h = Buffer.alloc(20); h.writeUInt32LE(0x46546c67, 0); h.writeUInt32LE(2, 4); h.writeUInt32LE(28 + js.length + off, 8); h.writeUInt32LE(js.length, 12); h.writeUInt32LE(0x4e4f534a, 16); const h2 = Buffer.alloc(8); h2.writeUInt32LE(off, 0); h2.writeUInt32LE(0x004e4942, 4);
writeFileSync(out, Buffer.concat([h, js, h2, ...parts]));
console.log(`${out}: ${Math.round((28 + js.length + off) / 1024)} KB`, JSON.stringify(seen));
