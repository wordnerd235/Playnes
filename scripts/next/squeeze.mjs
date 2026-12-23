// Makes Test3's playne files smaller to download, as the site is built (vite.config.ts): the shapes are
// packed with EXT_meshopt_compression, which three.js unpacks in a few milliseconds. The files in
// public-next/ stay as they are, so the painting and checking tools can read them. Pictures and
// everything the game looks up by name are untouched; points move by less than half a millimetre.
// To look at one file:  node scripts/next/squeeze.mjs in.glb out.glb
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { MeshoptEncoder as E } from "meshoptimizer/encoder";

/** Part of the file's address: change it when the packing changes. */
export const SQUEEZE = "m1";
const BYTES = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 }, WIDE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };

/** The file, packed; null if it isn't one this can pack (it is then used as it is). */
export async function squeeze(file) {
  await E.ready;
  const jl = file.readUInt32LE(12), j = JSON.parse(file.subarray(20, 20 + jl)), bin = file.subarray(28 + jl);
  const prims = (j.meshes ?? []).flatMap((m) => m.primitives);
  if (j.skins || j.animations || prims.some((p) => p.targets || p.indices === undefined || (p.mode ?? 4) !== 4)) return null;
  const parts = [], views = [], accessors = [];
  let off = 0, plain = 0;
  const put = (u8) => {
    const pad = (4 - (off % 4)) % 4;
    parts.push(Buffer.alloc(pad), Buffer.from(u8.buffer, u8.byteOffset, u8.byteLength));
    off += pad + u8.byteLength;
    return off - u8.byteLength;
  };
  /** An accessor's values, each on its own 4-byte place. */
  const read = (i) => {
    const a = j.accessors[i], v = j.bufferViews[a.bufferView], size = BYTES[a.componentType] * WIDE[a.type];
    const from = (v.byteOffset ?? 0) + (a.byteOffset ?? 0), step = v.byteStride ?? size, stride = (size + 3) & ~3;
    const out = new Uint8Array(a.count * stride);
    for (let k = 0; k < a.count; k++) out.set(bin.subarray(from + k * step, from + k * step + size), k * stride);
    return { a, out, stride };
  };
  const packed = (u8, count, stride, mode, filter) => {
    const at = put(E.encodeGltfBuffer(u8, count, stride, mode, 0)), size = off - at;
    const view = { buffer: 1, byteOffset: plain, byteLength: count * stride, ...(mode === "ATTRIBUTES" ? { byteStride: stride, target: 34962 } : { target: 34963 }) };
    view.extensions = { EXT_meshopt_compression: { buffer: 0, byteOffset: at, byteLength: size, byteStride: stride, count, mode, ...(filter ? { filter } : {}) } };
    plain += (count * stride + 3) & ~3;
    views.push(view);
    return views.length - 1;
  };
  for (const p of prims) {
    const ia = j.accessors[p.indices], iv = j.bufferViews[ia.bufferView], io = (iv.byteOffset ?? 0) + (ia.byteOffset ?? 0);
    const idx = new Uint32Array(ia.count);
    for (let k = 0; k < ia.count; k++) idx[k] = ia.componentType === 5125 ? bin.readUInt32LE(io + k * 4) : ia.componentType === 5123 ? bin.readUInt16LE(io + k * 2) : bin[io + k];
    // (Triangles and points in the order that packs best; idx is renumbered.)
    const [remap, used] = E.reorderMesh(idx, true, true);
    for (const [name, i] of Object.entries(p.attributes)) {
      const { a, out, stride } = read(i), sorted = new Uint8Array(used * stride);
      // (Points no triangle uses are left out; `remap` stops at the last one used.)
      for (let k = 0; k < Math.min(a.count, remap.length); k++) if (remap[k] !== 0xffffffff) sorted.set(out.subarray(k * stride, k * stride + stride), remap[k] * stride);
      const real = a.componentType === 5126;
      // (Rounded each number by itself, so points that touch still touch.)
      const data = real ? E.encodeFilterExp(new Float32Array(sorted.buffer), used, stride, 16, "Separate") : sorted;
      const { bufferView: _v, byteOffset: _o, ...rest } = a;
      accessors.push({ ...rest, count: used, bufferView: packed(data, used, stride, "ATTRIBUTES", real ? "EXPONENTIAL" : undefined) });
      p.attributes[name] = accessors.length - 1;
    }
    const small = used <= 65535, u8 = new Uint8Array((small ? new Uint16Array(idx) : idx).buffer);
    accessors.push({ componentType: small ? 5123 : 5125, type: "SCALAR", count: idx.length, bufferView: packed(u8, idx.length, small ? 2 : 4, "TRIANGLES") });
    p.indices = accessors.length - 1;
  }
  for (const im of j.images ?? []) {
    const v = j.bufferViews[im.bufferView], at = put(bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength));
    views.push({ buffer: 0, byteOffset: at, byteLength: v.byteLength });
    im.bufferView = views.length - 1;
  }
  put(new Uint8Array(0));
  Object.assign(j, { accessors, bufferViews: views, buffers: [{ byteLength: off }, { byteLength: plain, extensions: { EXT_meshopt_compression: { fallback: true } } }] });
  for (const k of ["extensionsUsed", "extensionsRequired"]) j[k] = [...new Set([...(j[k] ?? []), "EXT_meshopt_compression"])];
  let js = Buffer.from(JSON.stringify(j));
  js = Buffer.concat([js, Buffer.alloc((4 - (js.length % 4)) % 4, 0x20)]);
  const head = Buffer.alloc(20), mid = Buffer.alloc(8);
  [0x46546c67, 2, 28 + js.length + off, js.length, 0x4e4f534a].forEach((v, k) => head.writeUInt32LE(v, k * 4));
  mid.writeUInt32LE(off, 0);
  mid.writeUInt32LE(0x004e4942, 4);
  return Buffer.concat([head, js, mid, ...parts]);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [inp, out] = process.argv.slice(2), r = await squeeze(readFileSync(inp));
  if (r) writeFileSync(out, r);
  console.log(r ? `${out}: ${Math.round(r.length / 1024)} KB` : "not packed");
}
