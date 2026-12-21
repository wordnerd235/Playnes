// Builds the avatar (a toy figure: round head, chunky body, capsule arms and legs) from a look,
// in the browser. Used two ways: the "My pilot" screen shows the three.js figure directly, and
// the game turns it into a small glb for Cesium (a few dozen KB).
//
// glTF conventions, as for the playnes: +Y up, facing +Z, the figure's left toward +X; origin at
// the feet. Every joint is a named node the game turns (like a playne's flaps):
//   avatar > hips > torso > head
//                       > armL > foreL      armR > foreR      (shoulder, elbow)
//          > hips > legL > shinL            legR > shinR      (hip, knee)
// Each joint's own shapes are merged into one mesh with vertex colours: one draw per joint.
// three.js is loaded only when this module is (the avatar screen, or the first walk).

import * as THREE from "three";
import { mergeGeometries, mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import { bodySize, type AvatarLook } from "./look.ts";
import { HEAD_K, JOINTS, JOINT_NAMES, type JointName } from "./rig.ts";

type Part = { g: THREE.BufferGeometry; color: string };

const GOLD = "#e0b23c";
const DARK = "#24262b";
const WHITE = "#f6f6f2";

export function buildAvatar(look: AvatarLook): THREE.Group {
  const parts: Record<JointName | "root", Part[]> = { root: [], hips: [], torso: [], head: [], armL: [], armR: [], foreL: [], foreR: [], legL: [], legR: [], shinL: [], shinR: [] };
  const add = (j: JointName, g: THREE.BufferGeometry, color: string, at: [number, number, number] = [0, 0, 0], rot?: [number, number, number], scale?: [number, number, number]) => {
    if (scale) g.scale(...scale);
    if (rot) g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...rot)));
    g.translate(...at);
    parts[j].push({ g, color });
  };
  const capsule = (r: number, len: number) => new THREE.CapsuleGeometry(r, len, 4, 12);
  const sphere = (r: number, w = 16, h = 12) => new THREE.SphereGeometry(r, w, h);
  const box = (x: number, y: number, z: number, r: number) => new RoundedBoxGeometry(x, y, z, 2, r);
  const cyl = (rt: number, rb: number, h: number, seg = 16) => new THREE.CylinderGeometry(rt, rb, h, seg);
  const cap = (r: number, theta: number) => new THREE.SphereGeometry(r, 20, 10, 0, Math.PI * 2, 0, theta);
  const L = look;
  const top = L.top;

  // ---- hips and torso
  add("hips", box(0.3, 0.17, 0.19, 0.06), L.bottom, [0, -0.02, 0]);
  add("torso", box(0.36, 0.47, 0.21, 0.08), top, [0, 0.235, 0]);
  add("torso", cyl(0.052, 0.056, 0.09), L.skin, [0, 0.48, 0]);
  if (L.jacket) {
    // Pilot's jacket: a white shirt V and dark tie at the collar, gold buttons, epaulettes.
    add("torso", new THREE.CircleGeometry(0.07, 3), WHITE, [0, 0.4, 0.1055], [0, 0, -Math.PI / 2], [1.15, 1, 1]);
    add("torso", box(0.03, 0.12, 0.01, 0.004), DARK, [0, 0.37, 0.109]);
    for (const y of [0.3, 0.2, 0.1]) add("torso", sphere(0.012, 8, 6), GOLD, [0, y, 0.108]);
    for (const s of [1, -1]) {
      add("torso", box(0.1, 0.018, 0.08, 0.006), DARK, [s * 0.13, 0.47, 0]);
      add("torso", box(0.1, 0.02, 0.081, 0.004), GOLD, [s * 0.13, 0.472, 0], undefined, [0.8, 0.35, 1]);
    }
  } else {
    // T-shirt: a round collar.
    add("torso", new THREE.TorusGeometry(0.058, 0.012, 6, 16), shade(top, -0.15), [0, 0.465, 0.0], [Math.PI / 2, 0, 0]);
  }
  // Belt.
  add("hips", box(0.305, 0.035, 0.195, 0.012), DARK, [0, 0.06, 0]);
  add("hips", box(0.05, 0.03, 0.01, 0.005), GOLD, [0, 0.06, 0.099]);

  // ---- arms: shoulder ball, upper arm, forearm, hand
  for (const [arm, fore, s] of [["armL", "foreL", 1], ["armR", "foreR", -1]] as const) {
    add(arm, sphere(0.07), top, [0, -0.01, 0]);
    add(arm, capsule(0.058, 0.2), top, [0, -0.15, 0]);
    if (L.jacket) {
      add(fore, capsule(0.054, 0.18), top, [0, -0.12, 0]);
      add(fore, cyl(0.058, 0.058, 0.03), GOLD, [0, -0.215, 0]);
    } else {
      add(fore, capsule(0.05, 0.18), L.skin, [0, -0.12, 0]);
      // Short sleeve over the elbow end of the upper arm.
      add(arm, cyl(0.066, 0.07, 0.12), top, [0, -0.07, 0]);
    }
    add(fore, sphere(0.056), L.skin, [0, -0.28, 0.005], undefined, [0.85, 1.1, 0.95]);
    add(fore, capsule(0.018, 0.03), L.skin, [s * -0.035, -0.27, 0.03], [0.4, 0, 0]); // thumb
  }

  // ---- legs: thigh, shin, shoe
  for (const [leg, shin] of [["legL", "shinL"], ["legR", "shinR"]] as const) {
    add(leg, capsule(0.077, 0.3), L.bottom, [0, -0.2, 0]);
    add(shin, capsule(0.066, 0.3), L.bottom, [0, -0.19, 0]);
    add(shin, box(0.115, 0.09, 0.25, 0.035), L.shoes, [0, -0.445, 0.035]);
    add(shin, box(0.117, 0.025, 0.252, 0.01), shade(L.shoes, -0.35), [0, -0.477, 0.035]); // sole
  }

  // ---- head: face toward +Z
  const H = [0, 0.14, 0] as [number, number, number];
  add("head", sphere(0.15, 24, 18), L.skin, H, undefined, [1, 1.05, 0.97]);
  for (const s of [1, -1]) add("head", sphere(0.032, 10, 8), L.skin, [s * 0.148, 0.135, -0.005], undefined, [0.6, 1, 1]); // ears
  add("head", sphere(0.024, 10, 8), shade(L.skin, -0.06), [0, 0.12, 0.148]); // nose
  // Smile: the lower half of a thin ring.
  add("head", new THREE.TorusGeometry(0.03, 0.007, 6, 14, Math.PI), "#8a2f2a", [0, 0.1, 0.128], [-0.45, 0, Math.PI]);
  for (const s of [1, -1]) {
    const ex = s * 0.052, ey = 0.165, ez = 0.135;
    if (L.eyes === "wide") {
      add("head", sphere(0.03, 12, 10), WHITE, [ex, ey, ez], undefined, [1, 1.15, 0.5]);
      add("head", sphere(0.017, 10, 8), DARK, [ex, ey - 0.003, ez + 0.013]);
    } else if (L.eyes === "happy") {
      add("head", new THREE.TorusGeometry(0.018, 0.006, 6, 10, Math.PI), DARK, [ex, ey - 0.005, ez + 0.006]);
    } else add("head", sphere(0.019, 10, 8), DARK, [ex, ey, ez + 0.004], undefined, [1, 1.2, 0.7]);
    // Eyebrow.
    add("head", box(0.045, 0.012, 0.012, 0.005), L.hairStyle === "none" ? shade(L.skin, -0.25) : L.hairColor, [ex, ey + 0.045, ez + 0.002], [0, 0, s * -0.08]);
    // Rosy cheek.
    add("head", sphere(0.022, 8, 6), shade(L.skin, -0.04, 0.12), [s * 0.085, 0.105, 0.115], undefined, [1, 0.7, 0.4]);
  }
  if (L.glasses) {
    for (const s of [1, -1]) add("head", new THREE.TorusGeometry(0.034, 0.0065, 6, 18), DARK, [s * 0.054, 0.165, 0.152]);
    add("head", box(0.04, 0.008, 0.008, 0.003), DARK, [0, 0.172, 0.158]);
    for (const s of [1, -1]) add("head", box(0.006, 0.008, 0.13, 0.003), DARK, [s * 0.088, 0.17, 0.09]);
  }
  // Hair (a hat covers the top; the hair still shows at the sides and back).
  const hc = L.hairColor;
  const hatted = L.hat !== "none" && L.hat !== "headset";
  const hairCap = (r: number, theta: number, tilt = -0.35) => add("head", cap(r, theta), hc, H, [tilt, 0, 0], [1, 1.05, 0.98]);
  switch (L.hairStyle) {
    case "short":
      hairCap(0.157, Math.PI * 0.42);
      break;
    case "buzz":
      hairCap(0.153, Math.PI * 0.38);
      break;
    case "spiky":
      hairCap(0.156, Math.PI * 0.4);
      if (!hatted)
        for (let i = 0; i < 9; i++) {
          const a = (i / 9) * Math.PI * 2, rr = i % 2 ? 0.07 : 0.03;
          add("head", new THREE.ConeGeometry(0.035, 0.08, 8), hc, [Math.cos(a) * rr, 0.29, Math.sin(a) * rr - 0.02], [Math.sin(a) * 0.5, 0, -Math.cos(a) * 0.5]);
        }
      break;
    case "curly":
      for (let i = 0; i < 26; i++) {
        const t = Math.acos(1 - (i / 26) * 1.15), a = i * 2.4;
        const v = new THREE.Vector3(Math.sin(t) * Math.cos(a), Math.cos(t), Math.sin(t) * Math.sin(a)).multiplyScalar(0.152);
        if (v.z > 0.08 && v.y < 0.11) continue; // keep the face clear
        add("head", sphere(0.05, 10, 8), hc, [v.x, v.y + 0.14, v.z - 0.01]);
      }
      break;
    case "long":
      hairCap(0.158, Math.PI * 0.45);
      add("head", longHair(), hc);
      break;
    case "ponytail":
      hairCap(0.157, Math.PI * 0.43);
      add("head", sphere(0.03, 8, 6), hc, [0, 0.18, -0.16]);
      add("head", capsule(0.04, 0.14), hc, [0, 0.07, -0.19], [-0.25, 0, 0]);
      break;
    case "bun":
      hairCap(0.157, Math.PI * 0.43);
      if (!hatted) add("head", sphere(0.06, 12, 10), hc, [0, 0.29, -0.07]);
      else add("head", sphere(0.055, 12, 10), hc, [0, 0.15, -0.17]);
      break;
    case "none":
      break;
  }

  // ---- hats
  switch (L.hat) {
    case "pilotCap":
      add("head", cyl(0.175, 0.158, 0.075, 24), DARK, [0, 0.265, 0]);
      add("head", cyl(0.19, 0.18, 0.035, 24), WHITE, [0, 0.31, 0], [-0.06, 0, 0]);
      add("head", cyl(0.12, 0.13, 0.012, 20), DARK, [0, 0.235, 0.12], [0.55, 0, 0], [1, 1, 0.75]); // visor
      add("head", box(0.04, 0.03, 0.01, 0.004), GOLD, [0, 0.275, 0.17]);
      break;
    case "headset":
      add("head", new THREE.TorusGeometry(0.168, 0.014, 6, 24, Math.PI), DARK, [0, 0.15, 0], [0, 0, 0]);
      for (const s of [1, -1]) add("head", cyl(0.05, 0.05, 0.05, 16), DARK, [s * 0.165, 0.14, 0], [0, 0, Math.PI / 2]);
      add("head", capsule(0.007, 0.13), DARK, [0.13, 0.09, 0.1], [Math.PI / 2, 0.55, 0]); // microphone boom
      add("head", sphere(0.016, 8, 6), DARK, [0.075, 0.08, 0.165]);
      break;
    case "helmet":
      add("head", cap(0.185, Math.PI * 0.55), WHITE, H, [-0.3, 0, 0]);
      // Visor: a dark band of the helmet's own curve across the eyes.
      add("head", new THREE.SphereGeometry(0.192, 20, 6, Math.PI / 2 - 0.95, 1.9, Math.PI * 0.36, Math.PI * 0.2), "#3b4a63", H, [-0.3, 0, 0]);
      add("head", box(0.04, 0.2, 0.02, 0.008), shade(top, 0), [0, 0.31, -0.02], [-0.4, 0, Math.PI / 2], [1, 1, 1]);
      break;
    case "baseball":
      add("head", cap(0.163, Math.PI * 0.5), top, H, [-0.15, 0, 0]);
      add("head", cyl(0.12, 0.12, 0.012, 20), shade(top, -0.2), [0, 0.2, 0.15], [0.18, 0, 0], [1, 1, 0.9]);
      add("head", sphere(0.014, 8, 6), shade(top, -0.2), [0, 0.3, 0.0]);
      break;
    case "beanie":
      add("head", cap(0.166, Math.PI * 0.5), top, [0, 0.15, 0], [-0.2, 0, 0], [1, 1.2, 1]);
      add("head", cyl(0.172, 0.172, 0.05, 24), shade(top, -0.15), [0, 0.19, 0.0], [-0.2, 0, 0]);
      add("head", sphere(0.04, 10, 8), WHITE, [0, 0.35, -0.04]);
      break;
    case "none":
      break;
  }

  // ---- assemble: one vertex-coloured mesh per joint
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.68, metalness: 0 });
  const root = new THREE.Group();
  root.name = "avatar";
  const { scale } = bodySize(L.build);
  root.scale.setScalar(scale);
  const nodes: Partial<Record<JointName, THREE.Object3D>> = {};
  const parentOf: Record<JointName, JointName | "root"> = {
    hips: "root", torso: "hips", head: "torso", armL: "torso", armR: "torso", foreL: "armL", foreR: "armR", legL: "hips", legR: "hips", shinL: "legL", shinR: "legR",
  };
  for (const j of JOINT_NAMES) {
    const node = new THREE.Group();
    node.name = j;
    node.position.set(...(JOINTS[j] as unknown as [number, number, number]));
    nodes[j] = node;
    const p = parentOf[j];
    (p === "root" ? root : nodes[p]!).add(node);
    const list = parts[j];
    if (!list.length) continue;
    const geos = list.map(({ g, color }) => {
      const c = new THREE.Color(color);
      const n = g.getAttribute("position").count;
      const arr = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) arr.set([c.r, c.g, c.b], i * 3);
      g.deleteAttribute("uv");
      g.setAttribute("color", new THREE.BufferAttribute(arr, 3));
      // (Rounded boxes come without an index; the merge needs all one kind.)
      return g.index ? g : mergeVertices(g);
    });
    const merged = mergeGeometries(geos, false);
    for (const g of geos) g.dispose();
    if (!merged) continue;
    if (j === "head") merged.scale(HEAD_K, HEAD_K, HEAD_K);
    const mesh = new THREE.Mesh(merged, material);
    mesh.name = `${j}Mesh`;
    node.add(mesh);
  }
  return root;
}

/** The avatar as a binary glTF, for Cesium. */
export async function avatarGlb(look: AvatarLook): Promise<Uint8Array> {
  const root = buildAvatar(look);
  const scene = new THREE.Scene();
  scene.add(root);
  const out = (await new GLTFExporter().parseAsync(scene, { binary: true })) as ArrayBuffer;
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh) m.geometry.dispose();
  });
  return new Uint8Array(out);
}

/**
 * Long hair: a curved sheet that wraps from one cheek round the back to the
 * other, starting under the top cap and falling to the shoulders. It has an
 * inside and an outside (so it is solid from every side), soft grooves
 * like clumps of strands, and an uneven, wavy bottom edge. Longest at the
 * back, shorter beside the face. Head space: centre (0, 0.14, 0), face +Z.
 */
function longHair(): THREE.BufferGeometry {
  const NA = 40, NT = 12, aMin = 0.95, aMax = Math.PI * 2 - aMin;
  const yTop = 0.2;
  const bottom = (a: number) => {
    const back = (1 - Math.cos(a)) / 2; // 0 at the face, 1 at the back
    const len = -0.02 - 0.11 * back; // shorter by the face
    return len - 0.014 * Math.abs(Math.sin(a * 7)) + 0.006 * Math.sin(a * 13);
  };
  // Outer radius by height: hugs the crown, fullest just below the ears, then falls almost straight.
  const outer = (y: number, a: number) => {
    const d = y - 0.14;
    const f = Math.min(1, Math.max(0, 1 - d / 0.06)); // tucks under the top cap, then swells over the ears
    const base = d > 0 ? Math.sqrt(Math.max(0, 0.158 * 0.158 - d * d)) + 0.004 + 0.014 * f * f : 0.176 + Math.min(0.004, -d * 0.04) - Math.max(0, -d - 0.12) * 0.15;
    return base + 0.007 * Math.cos(a * 14) * Math.min(1, (yTop - y) / 0.08);
  };
  const pos: number[] = [];
  const idx: number[] = [];
  const P = (a: number, y: number, r: number) => [Math.sin(a) * r, y, Math.cos(a) * r * 0.97];
  const grid = (surface: (i: number, j: number) => number[], ni: number, nj: number, hint: (p: number[], q: number[]) => number[]) => {
    const start = pos.length / 3;
    for (let i = 0; i <= ni; i++) for (let j = 0; j <= nj; j++) pos.push(...surface(i, j));
    const at = (i: number, j: number) => start + i * (nj + 1) + j;
    const v = (k: number) => [pos[k * 3], pos[k * 3 + 1], pos[k * 3 + 2]];
    const tri = (a: number, b: number, c: number) => {
      const A = v(a), B = v(b), C = v(c);
      const u = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], w = [C[0] - A[0], C[1] - A[1], C[2] - A[2]];
      const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
      const mid = [(A[0] + B[0] + C[0]) / 3, (A[1] + B[1] + C[1]) / 3, (A[2] + B[2] + C[2]) / 3];
      const h = hint(mid, n);
      if (n[0] * h[0] + n[1] * h[1] + n[2] * h[2] < 0) idx.push(a, c, b);
      else idx.push(a, b, c);
    };
    for (let i = 0; i < ni; i++)
      for (let j = 0; j < nj; j++) {
        tri(at(i, j), at(i + 1, j), at(i + 1, j + 1));
        tri(at(i, j), at(i + 1, j + 1), at(i, j + 1));
      }
  };
  const A = (i: number) => aMin + ((aMax - aMin) * i) / NA;
  const Y = (a: number, j: number) => yTop + (bottom(a) - yTop) * Math.pow(j / NT, 0.9);
  const thick = (y: number) => 0.02 + 0.012 * Math.min(1, (yTop - y) / 0.2);
  const radial = (p: number[]) => [p[0], 0, p[2]];
  const inward = (p: number[]) => [-p[0], 0, -p[2]];
  // Outside, inside, the bottom edge, and the two edges beside the face.
  grid((i, j) => { const a = A(i), y = Y(a, j); return P(a, y, outer(y, a)); }, NA, NT, radial);
  grid((i, j) => { const a = A(i), y = Y(a, j); return P(a, y, outer(y, a) - thick(y)); }, NA, NT, inward);
  grid((i, k) => { const a = A(i), y = bottom(a); return P(a, y, outer(y, a) - thick(y) * k); }, NA, 1, () => [0, -1, 0]);
  for (const [i, sgn] of [[0, -1], [NA, 1]] as const) {
    const a = A(i);
    grid((j, k) => { const y = Y(a, j); return P(a, y, outer(y, a) - thick(y) * k); }, NT, 1, () => [Math.cos(a) * sgn, 0, -Math.sin(a) * sgn]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Lighten (k > 0) or darken (k < 0) a colour; `warm` adds red (cheeks). */
function shade(hex: string, k: number, warm = 0): string {
  const c = new THREE.Color(hex);
  const t = k >= 0 ? new THREE.Color(1, 1, 1) : new THREE.Color(0, 0, 0);
  c.lerp(t, Math.abs(k));
  if (warm) c.lerp(new THREE.Color("#e86a5a"), warm);
  return `#${c.getHexString()}`;
}
