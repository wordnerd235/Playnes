// Playne lights for dusk and night (Test2 only): the red and green navigation lights at the
// wingtips, the white wingtip strobes and the red beacon glow as soft dots.
//
// The models already carry these as little spheres (scripts/build-models.mjs, jet-kit.mjs and the
// model-*.mjs files): navRed / navGreen in the body at the wingtips, the "strobe" node (white,
// one sphere per wingtip, or the F-16's fin-top light) and the "beacon" node (red, on the fin or
// the back and under the belly). They're found by material and node name when a model loads,
// and each gets a glowing dot as a child of its own node, so the strobe and the beacon blink
// with the nodes PlaneView already flashes (planeView.ts, updateRig) and every dot follows the
// gear, the suspension and the minimum-size scaling with no extra work.

import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, Points, ShaderMaterial, type Material, type Mesh, type Object3D } from "three";

export type LightKind = "nav" | "strobe" | "beacon";

export interface LightSpot {
  x: number;
  y: number;
  z: number;
}

/**
 * The middles of the separate little spheres in a list of vertex positions (x, y, z, x, y, z ...):
 * vertices within `join` metres of a group's first vertex belong to it. Groups wider than
 * `maxSize` (not a light: a stripe of red paint, say) are left out.
 */
export function lightSpots(pos: ArrayLike<number>, join = 0.35, maxSize = 0.45): LightSpot[] {
  const groups: { fx: number; fy: number; fz: number; sx: number; sy: number; sz: number; n: number; lo: number[]; hi: number[] }[] = [];
  for (let i = 0; i + 2 < pos.length; i += 3) {
    const x = pos[i];
    const y = pos[i + 1];
    const z = pos[i + 2];
    let g = groups.find((g) => Math.abs(x - g.fx) < join && Math.abs(y - g.fy) < join && Math.abs(z - g.fz) < join);
    if (!g) {
      g = { fx: x, fy: y, fz: z, sx: 0, sy: 0, sz: 0, n: 0, lo: [x, y, z], hi: [x, y, z] };
      groups.push(g);
    }
    g.sx += x;
    g.sy += y;
    g.sz += z;
    g.n++;
    const p = [x, y, z];
    for (let k = 0; k < 3; k++) {
      g.lo[k] = Math.min(g.lo[k], p[k]);
      g.hi[k] = Math.max(g.hi[k], p[k]);
    }
  }
  return groups
    .filter((g) => g.n >= 8 && Math.max(g.hi[0] - g.lo[0], g.hi[1] - g.lo[1], g.hi[2] - g.lo[2]) <= maxSize)
    .map((g) => ({ x: g.sx / g.n, y: g.sy / g.n, z: g.sz / g.n }));
}

/**
 * The lights of one kind in a mesh's vertex positions. Navigation lights: only the outermost
 * (the wingtips; the F-16 also has red and green buttons in its cockpit).
 */
export function spotsFor(kind: LightKind, pos: ArrayLike<number>): LightSpot[] {
  const spots = lightSpots(pos);
  if (kind !== "nav") return spots;
  const far = Math.max(0, ...spots.map((s) => Math.abs(s.x)));
  return spots.filter((s) => Math.abs(s.x) >= far * 0.8 && Math.abs(s.x) > 0.5);
}

/** Which light a mesh's material makes it, if any (`nodeName`: the glTF node it sits in). */
export function lightKind(materialName: string, nodeName: string): LightKind | null {
  if (nodeName === "beacon") return materialName === "navRed" ? "beacon" : null;
  if (nodeName === "strobe") return materialName === "white" ? "strobe" : null;
  return materialName === "navRed" || materialName === "navGreen" ? "nav" : null;
}

// Linear colours (the glow adds light on top of the picture before the tone mapping).
const NAV_RED = new Color(1.0, 0.08, 0.04);
const NAV_GREEN = new Color(0.1, 1.0, 0.3);
const STROBE = new Color(1.0, 1.0, 1.0);
const BEACON = new Color(1.0, 0.05, 0.02);
function colourOf(kind: LightKind, materialName: string): Color {
  return kind === "strobe" ? STROBE : kind === "beacon" ? BEACON : materialName === "navGreen" ? NAV_GREEN : NAV_RED;
}
/** Dot sizes, CSS pixels (times the drawing's pixel ratio). */
const SIZE: Record<LightKind, number> = { nav: 7, strobe: 11, beacon: 9 };
/** How bright each kind is, relative to the nav lights. */
const POWER: Record<LightKind, number> = { nav: 1, strobe: 2.2, beacon: 1.4 };

const VERT = /* glsl */ `
attribute vec3 color;
attribute float size;
uniform float uRatio;
varying vec3 vColor;
void main() {
  vColor = color;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  // A little toward the camera, so the light's own sphere (a few centimetres across) doesn't
  // hide it, while the wing or the body still does from the other side.
  mv.xyz += normalize(-mv.xyz) * 0.25;
  gl_PointSize = size * uRatio;
  gl_Position = projectionMatrix * mv;
}`;

const FRAG = /* glsl */ `
uniform float uGain;
varying vec3 vColor;
void main() {
  float r = length(gl_PointCoord - 0.5) * 2.0;
  if (r > 1.0) discard;
  // A bright core fading out to the edge.
  float f = (1.0 - r) * (1.0 - r) + 1.5 * (1.0 - smoothstep(0.0, 0.35, r));
  gl_FragColor = vec4(vColor * uGain * f, 1.0);
}`;

/** One material for every playne's lights (the engine sets its brightness each frame). */
export function playneLightMaterial(): ShaderMaterial {
  const m = new ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: FRAG,
    uniforms: { uGain: { value: 0 }, uRatio: { value: 1 } },
    transparent: true,
    blending: AdditiveBlending,
    depthWrite: false,
  });
  // Hidden in daylight (and everywhere but the engine's own frame loop).
  m.visible = false;
  return m;
}

/**
 * Adds a glowing dot at every light sphere in a playne model (no-op for anything else).
 * Returns how many lights it found. (The spheres themselves already glow: their materials are
 * emissive. They're just a few centimetres across, too small to see from the chase camera.)
 */
export function addPlayneLights(root: Object3D, mat: ShaderMaterial): number {
  const found: { mesh: Mesh; kind: LightKind; spots: LightSpot[] }[] = [];
  root.traverse((o) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh || Array.isArray(mesh.material)) return;
    // The glTF node: the mesh itself, or the group above it when a node has several materials.
    let node: Object3D | null = mesh;
    let nodeName = "";
    while (node && node !== root) {
      if (node.name === "beacon" || node.name === "strobe") {
        nodeName = node.name;
        break;
      }
      node = node.parent;
    }
    const kind = lightKind(mesh.material.name, nodeName);
    if (!kind) return;
    const pos = mesh.geometry.getAttribute("position");
    if (!pos || pos.itemSize !== 3) return;
    const arr = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      arr[i * 3] = pos.getX(i);
      arr[i * 3 + 1] = pos.getY(i);
      arr[i * 3 + 2] = pos.getZ(i);
    }
    const spots = spotsFor(kind, arr);
    if (spots.length) found.push({ mesh, kind, spots });
  });
  let count = 0;
  for (const { mesh, kind, spots } of found) {
    const geo = new BufferGeometry();
    const p = new Float32Array(spots.length * 3);
    const c = new Float32Array(spots.length * 3);
    const s = new Float32Array(spots.length);
    spots.forEach((sp, i) => {
      p.set([sp.x, sp.y, sp.z], i * 3);
      // Port (left, +x in the model) red, starboard green: as the models paint them.
      const col = colourOf(kind, (mesh.material as Material).name);
      c.set([col.r * POWER[kind], col.g * POWER[kind], col.b * POWER[kind]], i * 3);
      s[i] = SIZE[kind];
    });
    geo.setAttribute("position", new BufferAttribute(p, 3));
    geo.setAttribute("color", new BufferAttribute(c, 3));
    geo.setAttribute("size", new BufferAttribute(s, 1));
    const dots = new Points(geo, mat);
    dots.name = `${kind}Lights`;
    dots.frustumCulled = false;
    dots.castShadow = dots.receiveShadow = false;
    dots.renderOrder = 10;
    mesh.add(dots);
    count += spots.length;
  }
  return count;
}
