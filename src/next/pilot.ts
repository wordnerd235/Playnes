// Test3's pilot: picks the pieces of the pilot kit (public-next/models/pilot-kit.glb, made by
// scripts/pilot/kit.py) that match a look, dyes the picture in the look's colours, and joins it
// all into one small glTF: one shape, one material, 19 joints. No three.js needed.

import { asset } from "../assets.ts";
import type { AvatarLook } from "../avatar/look.ts";

type Rect = [number, number, number, number];
interface Pic { name: string; rect: Rect; shade: number; dye: number; shine: number }
interface Json {
  accessors: { bufferView: number; componentType: number; count: number; type: string }[];
  bufferViews: { byteOffset: number; byteLength: number }[];
  nodes: { name: string; children?: number[]; translation?: number[]; mesh?: number }[];
  meshes: { name: string; primitives: { attributes: Record<string, number>; indices: number }[] }[];
  skins: { joints: number[]; inverseBindMatrices: number; skeleton: number }[];
  extras: { size: number; shadeMax: number; pics: Pic[]; slots: Record<string, Rect>; tuck: [number, number, number] };
}
type Arr = Float32Array | Uint8Array | Uint16Array | Int8Array;
export interface Kit { j: Json; bin: ArrayBuffer; at: number }

export function readKit(file: ArrayBuffer): Kit {
  const n = new DataView(file).getUint32(12, true);
  return { j: JSON.parse(new TextDecoder().decode(new Uint8Array(file, 20, n))) as Json, bin: file, at: 28 + n };
}
const WIDTH: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
function read(k: Kit, i: number): Arr {
  const a = k.j.accessors[i], o = k.at + k.j.bufferViews[a.bufferView].byteOffset, n = a.count * WIDTH[a.type];
  if (a.componentType === 5126) return new Float32Array(k.bin, o, n);
  if (a.componentType === 5123) return new Uint16Array(k.bin, o, n);
  return a.componentType === 5120 ? new Int8Array(k.bin, o, n) : new Uint8Array(k.bin, o, n);
}

let kit: Promise<Kit> | null = null;
function loadKit(): Promise<Kit> {
  kit ??= fetch(asset("./models/pilot-kit.glb"))
    .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`pilot kit: ${r.status}`))))
    .then(readKit);
  kit.catch(() => (kit = null)); // no network just now: try again next time
  return kit;
}

/** The kit's pieces for a look. */
export function piecesOf(l: AvatarLook): string[] {
  const covered = l.hat !== "none" && l.hat !== "headset";
  return [
    "head", "eyes", l.jacket ? "jacket" : "tee", "legs",
    ...(l.hairStyle === "none" ? [] : [`hair.${l.hairStyle}${covered ? ".hat" : ""}`]),
    ...(l.hat === "none" ? [] : [`hat.${l.hat}`]),
    ...(l.glasses ? ["glasses"] : []),
  ];
}

// ---------------------------------------------------------------- colours
type RGB = [number, number, number];
const rgb = (h: string): RGB => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as RGB;
const luma = (c: RGB) => 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2];
/** A clothes colour as real cloth takes it: a little less bright and less pure than the button. */
function cloth(h: string, grey: number, dark: number): RGB {
  const c = rgb(h), y = luma(c);
  return c.map((v) => Math.min(250, (v + (y - v) * grey) * dark)) as RGB;
}
const WHITE: RGB = [255, 255, 255];
const IRIS = ["#5f86a8", "#5b7a4a", "#7a6236", "#5e3d22", "#4a2f1c", "#38241a"];
const SKINS = ["#f6d7c3", "#eec19f", "#d9a47c", "#b97b52", "#8d5a3b", "#5e3b28"];

/**
 * The dyes for each place in the picture: [first, second, third]; what no dye covers stays as
 * painted. (Head: skin, brows, scalp. Arms: the sleeve, then the bare arm below a T-shirt's.)
 */
export function dyesOf(l: AvatarLook): Record<string, [RGB, RGB, RGB]> {
  const skin = cloth(l.skin, 0.05, 0.94), hair = cloth(l.hairColor, 0.1, 0.95);
  const top = l.jacket ? cloth(l.top, 0.36, 0.54) : cloth(l.top, 0.12, 0.92), hat = l.hat === "pilotCap" ? cloth(l.jacket ? l.top : "#1f3f8f", 0.36, 0.5) : cloth(l.top, 0.12, 0.9);
  const legs = cloth(l.bottom, 0.15, 0.85), shoes = cloth(l.shoes, 0.12, 0.8), iris = rgb(IRIS[Math.max(0, SKINS.indexOf(l.skin))]);
  const same = (c: RGB): [RGB, RGB, RGB] => [c, c, c];
  return {
    // (no hair at all: the scalp is skin)
    head: [skin, l.hairStyle === "none" ? (skin.map((v) => v * 0.45) as RGB) : hair, l.hairStyle === "none" ? skin : hair],
    hands: same(skin), torso: same(top), armL: [top, skin, skin], armR: [top, skin, skin], collar: same(top), front: same(top),
    legL: same(legs), legR: same(legs), shoe: same(shoes), hair: same(hair), cap: same(hat), eye: same(iris),
  };
}

type Canvas = HTMLCanvasElement;
function canvasOf(w: number, h: number): [Canvas, CanvasRenderingContext2D] {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return [c, c.getContext("2d", { willReadFrequently: true })!];
}
const jpeg = (c: Canvas, q: number) => new Promise<Uint8Array>((ok, no) => c.toBlob((b) => (b ? b.arrayBuffer().then((a) => ok(new Uint8Array(a)), no) : no(new Error("no picture"))), "image/jpeg", q));

/** The dyed picture and the shine picture. */
async function picturesOf(k: Kit, l: AvatarLook): Promise<[Uint8Array, Uint8Array]> {
  const { size, shadeMax, pics, slots } = k.j.extras;
  const names = ["base", ...(l.jacket ? [] : ["tee", "teeband"]), `hat.${l.hat}`];
  const [shade, sc] = canvasOf(size, size), [dye, dc] = canvasOf(size, size), [shine, oc] = canvasOf(size / 2, size / 2);
  const image = (view: number, type: string) => {
    const v = k.j.bufferViews[view];
    return createImageBitmap(new Blob([new Uint8Array(k.bin, k.at + v.byteOffset, v.byteLength)], { type }), { colorSpaceConversion: "none", premultiplyAlpha: "none" });
  };
  const used = pics.filter((p) => names.includes(p.name));
  const loaded = await Promise.all(used.map((p) => Promise.all([image(p.shade, "image/jpeg"), image(p.dye, "image/png"), image(p.shine, "image/jpeg")])));
  used.forEach((p, i) => {
    const [x, y, w, h] = p.rect;
    sc.drawImage(loaded[i][0], x, y);
    dc.drawImage(loaded[i][1], x, y);
    oc.drawImage(loaded[i][2], x / 2, y / 2, w / 2, h / 2);
    for (const im of loaded[i]) im.close();
  });
  const dyes = dyesOf(l), S = sc.getImageData(0, 0, size, size), D = dc.getImageData(0, 0, size, size).data, P = S.data;
  for (const [name, [x0, y0, w, h]] of Object.entries(slots)) {
    const c = dyes[name];
    if (!c) continue;
    const [A, B, C] = c;
    const bald = name === "head" && l.hairStyle === "none";
    for (let y = Math.max(0, y0); y < Math.min(size, y0 + h); y++)
      for (let x = Math.max(0, x0), i = (y * size + x) * 4; x < Math.min(size, x0 + w); x++, i += 4) {
        const a = D[i] / 255, b = D[i + 1] / 255, d = D[i + 2] / 255, r = Math.max(0, 1 - a - b - d);
        for (let q = 0; q < 3; q++) {
          let s = (P[i + q] / 255) * shadeMax;
          if (bald) s += (0.97 - s) * d;
          P[i + q] = s * (a * A[q] + b * B[q] + d * C[q] + r * WHITE[q]);
        }
      }
  }
  sc.putImageData(S, 0, 0);
  const out = await Promise.all([jpeg(shade, 0.92), jpeg(shine, 0.88)]);
  // (iPad Safari keeps a canvas's memory until it is garbage collected; an empty one is free)
  for (const c of [shade, dye, shine]) c.width = c.height = 0;
  return out;
}

// ---------------------------------------------------------------- the model
/** Joins the pieces and pictures into one glTF. */
export function joinPieces(k: Kit, names: string[], mood: string, pics: [Uint8Array, Uint8Array] | null): Uint8Array {
  // (What sits on the neck goes last, as a part of its own: in first person the whole of it is hidden. Shrunk to
  // nothing with the head's joint, the ends of long hair, which hang from the shoulders, stayed in view; owner, 26 Dec 2026.)
  const onHead = (n: string) => /^(head|eyes|glasses)$|^(hair|hat)\./.test(n);
  names = names.filter((n) => k.j.meshes.some((m) => m.name === n)).sort((a, b) => +onHead(a) - +onHead(b));
  const prims = names.map((n) => k.j.meshes.find((m) => m.name === n)!.primitives[0]);
  const count = (p: (typeof prims)[number]) => k.j.accessors[p.attributes.POSITION].count;
  const nv = prims.reduce((s, p) => s + count(p), 0), ni = prims.reduce((s, p) => s + k.j.accessors[p.indices].count, 0);
  const pos = new Float32Array(nv * 3), nor = new Int8Array(nv * 4), uv = new Uint16Array(nv * 2), jo = new Uint8Array(nv * 4), we = new Uint8Array(nv * 4), col = new Uint8Array(nv * 4), idx = new Uint16Array(ni);
  const helmet = names.includes("hat.helmet");
  let v = 0, t = 0, body = 0;
  for (const [pi, p] of prims.entries()) {
    if (!onHead(names[pi])) body = t + k.j.accessors[p.indices].count;
    const a = p.attributes, n = count(p);
    pos.set(read(k, a.POSITION), v * 3);
    nor.set(read(k, a.NORMAL), v * 4);
    uv.set(read(k, a.TEXCOORD_0), v * 2);
    jo.set(read(k, a.JOINTS_0), v * 4);
    we.set(read(k, a.WEIGHTS_0), v * 4);
    const sh = read(k, a._SHADE), move = a[mood] !== undefined ? read(k, a[mood]) : null, ix = read(k, p.indices);
    for (let i = 0; i < n; i++) col.set([sh[i], sh[i], sh[i], 255], (v + i) * 4);
    if (move) for (let i = 0; i < n * 3; i++) pos[v * 3 + i] += move[i];
    if (helmet && names[pi].startsWith("hair.")) {
      // Hair flattens inside the helmet: from its lower edge up, drawn in toward the head's middle.
      const [y0, y1, z] = k.j.extras.tuck;
      for (let i = v; i < v + n; i++) {
        const f = 1 - 0.16 * Math.max(0, Math.min(1, (pos[i * 3 + 1] - y0) / (y1 - y0)));
        pos[i * 3] *= f;
        pos[i * 3 + 2] = z + (pos[i * 3 + 2] - z) * f;
      }
    }
    for (let i = 0; i < ix.length; i++) idx[t + i] = ix[i] + v;
    v += n;
    t += ix.length;
  }
  const min = [9, 9, 9], max = [-9, -9, -9];
  for (let i = 0; i < pos.length; i++) {
    min[i % 3] = Math.min(min[i % 3], pos[i]);
    max[i % 3] = Math.max(max[i % 3], pos[i]);
  }
  const views: object[] = [], accessors: object[] = [], bytes: Uint8Array[] = [];
  let at = 0;
  const view = (d: ArrayBufferView, more: object = {}) => {
    const u = new Uint8Array(d.buffer, d.byteOffset, d.byteLength), pad = (4 - (u.length % 4)) % 4;
    views.push({ buffer: 0, byteOffset: at, byteLength: u.length, ...more });
    bytes.push(u);
    if (pad) bytes.push(new Uint8Array(pad));
    at += u.length + pad;
    return views.length - 1;
  };
  const acc = (d: ArrayBufferView, componentType: number, n: number, type: string, more: object = {}, target: object = { target: 34962 }) => {
    accessors.push({ bufferView: view(d, target), componentType, count: n, type, ...more });
    return accessors.length - 1;
  };
  const attributes = {
    POSITION: acc(pos, 5126, nv, "VEC3", { min, max }),
    NORMAL: acc(nor, 5120, nv, "VEC3", { normalized: true }, { target: 34962, byteStride: 4 }),
    TEXCOORD_0: acc(uv, 5123, nv, "VEC2", { normalized: true }),
    COLOR_0: acc(col, 5121, nv, "VEC4", { normalized: true }),
    JOINTS_0: acc(jo, 5121, nv, "VEC4"),
    WEIGHTS_0: acc(we, 5121, nv, "VEC4", { normalized: true }),
  };
  const parts = [idx.subarray(0, body), idx.subarray(body)].map((d) => (d.length ? acc(d, 5123, d.length, "SCALAR", {}, { target: 34963 }) : -1));
  const meshes = ["pilotBody", "pilotHead"].flatMap((name, i) => (parts[i] < 0 ? [] : [{ name, primitives: [{ attributes, indices: parts[i], material: 0 }] }]));
  const skin = k.j.skins[0], inverseBindMatrices = acc(read(k, skin.inverseBindMatrices), 5126, skin.joints.length, "MAT4", {}, {});
  const bones = k.j.nodes.filter((n) => n.mesh === undefined).map(({ name, children, translation }) => ({ name, children, translation }));
  const images = pics?.map((p) => ({ bufferView: view(p), mimeType: "image/jpeg" }));
  const json = {
    asset: { version: "2.0", generator: "playnes" }, extensionsUsed: ["KHR_mesh_quantization"], extensionsRequired: ["KHR_mesh_quantization"],
    scene: 0, scenes: [{ nodes: [skin.skeleton, ...meshes.map((_, i) => bones.length + i)] }],
    nodes: [...bones, ...meshes.map(({ name }, mesh) => ({ name, mesh, skin: 0 }))],
    meshes,
    skins: [{ joints: skin.joints, skeleton: skin.skeleton, inverseBindMatrices }],
    materials: [{ name: "pilotSkin", doubleSided: true, pbrMetallicRoughness: images ? { baseColorTexture: { index: 0 }, metallicRoughnessTexture: { index: 1 }, metallicFactor: 1, roughnessFactor: 1 } : {} }],
    ...(images ? { images, textures: [{ source: 0, sampler: 0 }, { source: 1, sampler: 0 }], samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 33071, wrapT: 33071 }] } : {}),
    accessors, bufferViews: views, buffers: [{ byteLength: at }],
  };
  let head = new TextEncoder().encode(JSON.stringify(json));
  const padded = new Uint8Array(Math.ceil(head.length / 4) * 4).fill(0x20);
  padded.set(head);
  head = padded;
  const out = new Uint8Array(28 + head.length + at), dv = new DataView(out.buffer);
  [0x46546c67, 2, out.length, head.length, 0x4e4f534a].forEach((x, i) => dv.setUint32(i * 4, x, true));
  out.set(head, 20);
  dv.setUint32(20 + head.length, at, true);
  dv.setUint32(24 + head.length, 0x004e4942, true);
  let o = 28 + head.length;
  for (const b of bytes) {
    out.set(b, o);
    o += b.length;
  }
  return out;
}

export async function pilotGlb(l: AvatarLook): Promise<Uint8Array> {
  const k = await loadKit();
  return joinPieces(k, piecesOf(l), `_${l.eyes.toUpperCase()}`, await picturesOf(k, l));
}
