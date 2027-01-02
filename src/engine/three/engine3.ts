// The engine layer (../types.ts) on three.js: what Test2 draws with. One renderer and one frame
// loop, under the takram atmosphere (sky, sun, haze), with the playne and anything else near the
// camera drawn in a second pass with a close near plane (depth option B from Phase 0: the
// world's depth buffer can't hold both 5 cm and 150 km on a phone GPU).
//
// Positions arrive as Cesium Cartesian3 (ECEF metres) and matrices as Cesium Matrix4 (model
// frame X forward, Y left, Z up); see ../types.ts. Meshes keep their vertices small (relative
// to a centre) and get their ECEF placement from object matrices, which three computes in
// float64 on the CPU, so nothing jitters far from the Earth's centre.

import { Smoke } from "./smoke.ts";
import { stage } from "../stage.ts";
import { ModelStore, sendOnce } from "./modelStore.ts";
import { note } from "../../game/freezes.ts";
import { noteGlLost, readGlLost } from "./glCare.ts";
import {
  AmbientLight,
  SkinnedMesh,
  Skeleton,
  Bone,
  BufferAttribute,
  Box2,
  BufferGeometry,
  CanvasTexture,
  Color,
  DataTexture,
  DirectionalLight,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  HalfFloatType,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  LightProbe,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  NoToneMapping,
  Object3D,
  PerspectiveCamera,
  Points,
  Scene,
  ShaderMaterial,
  ShapeUtils,
  SRGBColorSpace,
  Texture,
  Vector2,
  Vector3,
  WebGLRenderer,
  type Material,
  RGBAFormat,
  RGBFormat,
  UnsignedInt101111Type,
  type WebGLRenderTarget,
} from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";
import { Line2 } from "three/examples/jsm/lines/Line2.js";
import { LineGeometry } from "three/examples/jsm/lines/LineGeometry.js";
import { LineMaterial } from "three/examples/jsm/lines/LineMaterial.js";
import { BlendFunction, BloomEffect, Effect, EffectComposer, EffectPass, FXAAEffect, HueSaturationEffect, Pass, RenderPass, SMAAEffect, SMAAPreset, ToneMappingEffect, ToneMappingMode } from "postprocessing";
import { CustomBlending, OneFactor, OneMinusSrcAlphaFactor, Uniform } from "three";
import type { PicturePart } from "../types.ts";
import type { Cartesian3 as CCartesian3, Color as CColor, Matrix4 as CMatrix4 } from "cesium";
import { Matrix4 as CMat4 } from "cesium";
import type {
  BillboardOptions,
  BillboardSet,
  CloudLayer,
  Engine,
  EngineCamera,
  EngineLabel,
  EngineModel,
  EngineNode,
  EnginePoint,
  TimeOfDay,
  Extrusion,
  ExtrusionSet,
  FlatShapes,
  GlowLine,
  LabelOptions,
  LabelSet,
  ModelOptions,
  PointSet, SmokeTrail,
} from "../types.ts";
import { ecefFromLLH, enuAxes, llhFromEcef } from "../geo.ts";
import { Sky } from "./sky.ts";
import { GpuClock } from "./gpuClock.ts";
import { deviceClass } from "../../world/device.ts";
import { isPhone, PlayneShadow, pickTier, SkyReflections, TierWatch, type Tier } from "./look.ts";
import { computerFloor, pageZoom, ResolutionGovernor, resolutionFloorFor } from "./resolution.ts";
import { CloudDeck3, VolumetricClouds } from "./clouds3.ts";
import { CloudSea } from "./cloudSea.ts";
import { addPlayneLights, playneLightMaterial } from "./playneLights.ts";
import { getMoonDirectionECEF, getSunDirectionECEF } from "@takram/three-atmosphere";
import { cloudPrefs } from "../../world/cloudPrefs.ts";
import { gfxOn } from "../../world/safety.ts";
import { ALL_PARTS, defaultTuning, type Parts, type Tuning } from "./tuning.ts";
import { SharpenPass } from "./sharpenPass.ts";

/** Points drawn per page point on a phone (Test3). */
const PHONE_POINTS = 1.6;
/**
 * The share of the real distance the haze counts: how hazy far hills look, and nothing else. 1 is real air. The owner
 * compared 0.06 (A), 0.12 (B), 0.2 (C) and 0.35 (D, too hazy) and chose C after flying with B, 28 Dec 2026; see docs/HANDOFF.md.
 */
const HAZE_DISTANCE = 0.2;
const TEST3 = typeof __TEST3__ !== "undefined" && __TEST3__;
/** iPads and phones (where the graphics chip, not the processor, sets the frame rate). */
const TOUCH = typeof navigator !== "undefined" && navigator.maxTouchPoints > 1;
/**
 * The 3D clouds' pixels per screen point on iPads and phones. 1 was the Normal setting's own
 * resolution: the owner's speed test (20 Dec) put the clouds at about 6 ms of a 25 ms frame.
 * They're soft and rebuilt over several frames, so three quarters of the points looks the same
 * and costs a bit over half.
 */
const CLOUD_POINT_SCALE = TOUCH ? 0.75 : 1;
/** The lighter 3D clouds (the default "Cloud look" since 22 Dec): fewer points again. */
const CLOUD_POINT_SCALE_LIGHT = TOUCH ? 0.5 : 0.75;

/** Objects nearer the camera than this (m) are drawn in the close pass. */
const NEAR_PASS_M = 350;

const _v = new Vector3();
const _v2 = new Vector3();
const _m = new Matrix4();
const _glow = new Vector3();
const _moon = new Vector3();
/** Moonlit white ground (radiance): about 6% of midday, bluish. */
const MOON = new Vector3(0.0085, 0.0105, 0.0165);
const lum3 = (v: Vector3) => 0.2126 * v.x + 0.7152 * v.y + 0.0722 * v.z;
const _e = new Vector3();
const _n = new Vector3();
const _u = new Vector3();

/** glTF axes (x left, y up, z forward) to Cesium's model frame (x forward, y left, z up). */
const GLTF_TO_MODEL = new Matrix4().set(0, 0, 1, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1);

function toThree(m: CMatrix4, out: Matrix4): Matrix4 {
  const te = out.elements;
  for (let i = 0; i < 16; i++) te[i] = (m as unknown as number[])[i];
  return out;
}

function fromThree(m: Matrix4): CMatrix4 {
  return CMat4.fromArray(m.elements);
}

function v3(c: CCartesian3, out = new Vector3()): Vector3 {
  return out.set(c.x, c.y, c.z);
}

/** Everything the frame loop needs to know about one model. */
interface Placed {
  obj: Object3D;
  /** Where its file is, or the file itself (an avatar's), to load its pictures again. */
  from: string | Promise<Blob>;
  radius: number;
  minPx: number;
  maxScale: number;
  matrix: Matrix4;
  near: boolean;
  /** Its shaders for the close pass and for the world's are there, or being made. */
  builtNear?: boolean;
  builtFar?: boolean;
  building?: boolean;
  /** Made for this one use (an avatar): its shapes and pictures are freed with it. */
  oneOff: boolean;
  /** The cabin and its screens, left out from far away (Test3's playnes: a third to a half of their triangles). */
  inside: Object3D[];
}
/** From this far (m) a cabin window is one or two pixels. */
const INSIDE_M = 200;

class ThreeModel implements EngineModel {
  private _matrix: CMatrix4 = CMat4.clone(CMat4.IDENTITY);
  private _color: CColor | undefined;
  private mats: { m: Material; color: Color | null; opacity: number; seeThrough: boolean }[] = [];
  private nodes = new Map<string, EngineNode | null>();

  constructor(
    private engine: ThreeEngine,
    readonly placed: Placed,
    color: CColor | undefined,
    private colorMix: number | undefined,
  ) {
    placed.obj.traverse((o) => {
      const mesh = o as Mesh;
      if (!mesh.isMesh) return;
      const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      const cloned = list.map((m) => m.clone());
      mesh.material = Array.isArray(mesh.material) ? cloned : cloned[0];
      for (const m of cloned) {
        // (Test3: the cockpit's screens share one brightness, set each frame against the exposure.)
        const lit = TEST3 && m.name === "display";
        if (lit) (m as MeshBasicMaterial).color = engine.screenGlow;
        // Its walls and panels get the daylight that comes in at the windows and bounces round inside.
        if (TEST3 && m.name === "cabin") {
          m.onBeforeCompile = (sh) => {
            sh.uniforms.uCabinGlow = engine.cabinGlow;
            sh.fragmentShader = `uniform float uCabinGlow;\n${sh.fragmentShader}`.replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\n  totalEmissiveRadiance += diffuseColor.rgb * uCabinGlow;");
            // (Polished things in here mirror the cream ceiling, not the blue sky.)
            sh.fragmentShader = sh.fragmentShader.replace("#include <lights_fragment_end>", "#include <lights_fragment_end>\n  reflectedLight.indirectSpecular = dot(reflectedLight.indirectSpecular, vec3(0.3, 0.5, 0.2)) * vec3(0.92, 0.85, 0.76);");
          };
          m.customProgramCacheKey = () => "cabin";
        }
        const c = lit ? undefined : (m as { color?: Color }).color;
        this.mats.push({ m, color: c ? c.clone() : null, opacity: m.opacity, seeThrough: m.transparent });
      }
    });
    if (color) this.color = color;
  }

  get show(): boolean {
    return this.placed.obj.visible;
  }
  set show(v: boolean) {
    this.placed.obj.visible = v;
  }
  get modelMatrix(): CMatrix4 {
    return this._matrix;
  }
  set modelMatrix(m: CMatrix4) {
    this._matrix = m;
    toThree(m, this.placed.matrix);
  }
  get color(): CColor | undefined {
    return this._color;
  }
  set color(c: CColor | undefined) {
    this._color = c;
    for (const { m, color, opacity, seeThrough } of this.mats) {
      const mc = (m as { color?: Color }).color;
      if (mc && color) {
        mc.copy(color);
        if (c) {
          _tint.setRGB(c.red, c.green, c.blue, SRGBColorSpace);
          if (this.colorMix !== undefined) mc.lerp(_tint, this.colorMix);
          else mc.multiply(_tint);
        }
      }
      const a = opacity * (c ? c.alpha : 1);
      m.opacity = a;
      const wantTransparent = seeThrough || a < 0.999;
      if (m.transparent !== wantTransparent) {
        m.transparent = wantTransparent;
        m.depthWrite = !wantTransparent;
        m.needsUpdate = true;
      }
    }
  }
  onReady(cb: () => void): void {
    cb();
  }
  getNode(name: string): EngineNode | undefined {
    if (this.nodes.has(name)) return this.nodes.get(name) ?? undefined;
    const o = this.placed.obj.getObjectByName(name);
    let node: EngineNode | null = null;
    if (o) {
      o.updateMatrix();
      const original = fromThree(o.matrix);
      let current = CMat4.clone(original);
      o.matrixAutoUpdate = false;
      node = {
        get matrix() {
          return current;
        },
        set matrix(m: CMatrix4) {
          current = m;
          toThree(m, o.matrix);
          o.matrixWorldNeedsUpdate = true;
        },
        originalMatrix: original,
        get show() {
          return o.visible;
        },
        set show(v: boolean) {
          o.visible = v;
        },
      };
    }
    this.nodes.set(name, node);
    return node ?? undefined;
  }
  /** The picture with the cockpit's screens on it. */
  private get screens(): Texture | null {
    const m = this.mats.find((q) => q.m.name === "display")?.m as MeshBasicMaterial | undefined;
    return m?.map ?? null;
  }
  pictureStamp(): string {
    const t = this.screens;
    // (Sent to the graphics chip already: its opened copy may be gone, and pieces go straight onto the one there.)
    const there = t && (this.engine.renderer.properties.get(t) as { __webglTexture?: unknown }).__webglTexture;
    return there ? `${t.uuid} ${t.version} ${this.engine.contextLost}` : "";
  }
  paint(parts: PicturePart[]): void {
    const t = this.screens;
    if (!t) return;
    parts.forEach((p, i) => {
      let from = pieces.get(p.canvas);
      if (!from) {
        from = new CanvasTexture(p.canvas);
        from.flipY = false;
        pieces.set(p.canvas, from);
      }
      // The smaller copies of the picture once, after the last piece.
      const last = i === parts.length - 1, bits = p.only ?? [null];
      bits.forEach((b, j) => {
        t.generateMipmaps = last && j === bits.length - 1;
        if (b) _bit.min.set(b.x, b.y), _bit.max.set(b.x + b.w, b.y + b.h);
        this.engine.renderer.copyTextureToTexture(from!, t, b ? _bit : null, _spot.set(p.x + (b?.x ?? 0), p.y + (b?.y ?? 0)));
      });
    });
    t.generateMipmaps = true;
  }
  destroy(): void {
    this.engine.removeModel(this.placed);
  }
}
const _tint = new Color();
const _spot = new Vector2(), _bit = new Box2();
/** Canvases as three.js wants them (never sent as pictures of their own). */
const pieces = new WeakMap<HTMLCanvasElement, CanvasTexture>();

// ---------------------------------------------------------------- billboards

const BILLBOARD_VERT = /* glsl */ `
attribute vec3 iPos;
attribute vec2 iSize;
attribute float iShade;
attribute float iLift;
attribute float iBottom;
uniform vec3 uUp;
uniform vec2 uFade;
varying vec2 vUv;
varying float vShade;
varying float vAlpha;
void main() {
  vec4 c = modelViewMatrix * vec4(iPos, 1.0);
  vec3 toEye = normalize(-c.xyz);
  vec3 up = normalize(uUp);
  vec3 right = normalize(cross(up, toEye));
  float y = iBottom > 0.5 ? position.y + 0.5 : position.y;
  vec3 p = c.xyz + right * position.x * iSize.x + up * y * iSize.y;
  p += toEye * iLift;
  float d = length(c.xyz);
  vAlpha = uFade.y > 0.0 ? clamp((d - uFade.x) / max(1.0, uFade.y - uFade.x), 0.0, 1.0) : 1.0;
  vUv = uv;
  vShade = iShade;
  gl_Position = projectionMatrix * vec4(p, 1.0);
}`;

const BILLBOARD_FRAG = /* glsl */ `
uniform sampler2D uMap;
uniform vec3 uBright;
uniform float uCut;
varying vec2 vUv;
varying float vShade;
varying float vAlpha;
void main() {
  vec4 t = texture2D(uMap, vUv);
  float a = t.a * vAlpha;
  if (a < uCut) discard;
  vec3 col = pow(t.rgb, vec3(2.2)) * vShade * uBright;
  gl_FragColor = vec4(col, 1.0);
}`;

interface BBGroup {
  mesh: Mesh;
  geo: InstancedBufferGeometry;
  data: { pos: number[]; size: number[]; shade: number[]; lift: number[]; bottom: number[] };
  built: { yes: boolean };
  some?: boolean;
  dirty: boolean;
  mat: ShaderMaterial;
}

class ThreeBillboards implements BillboardSet {
  readonly group = new Group();
  private groups = new Map<string, BBGroup>();
  private origin: Vector3 | null = null;
  private fade: [number, number] = [0, 0];

  constructor(private engine: ThreeEngine) {
    this.group.matrixAutoUpdate = false;
    engine.scene.add(this.group);
    engine.billboardSets.add(this);
  }

  get show(): boolean {
    return this.group.visible;
  }
  set show(v: boolean) {
    this.group.visible = v;
  }

  add(o: BillboardOptions): void {
    if (!this.origin) {
      this.origin = v3(o.position);
      this.group.matrix.makeTranslation(this.origin.x, this.origin.y, this.origin.z);
      this.group.matrixWorldNeedsUpdate = true;
    }
    if (o.fade) this.fade = o.fade;
    let g = this.groups.get(o.image);
    if (!g) {
      g = this.makeGroup(o.image, !!o.fade);
      this.groups.set(o.image, g);
    }
    const p = v3(o.position, _v).sub(this.origin);
    g.data.pos.push(p.x, p.y, p.z);
    g.data.size.push(o.width, o.height);
    g.data.shade.push((o.shade ?? 255) / 255);
    g.data.lift.push(o.towardEye ?? 0);
    g.data.bottom.push(o.bottom ? 1 : 0);
    g.dirty = true;
  }

  removeAll(): void {
    for (const g of this.groups.values()) {
      for (const k of Object.keys(g.data) as (keyof BBGroup["data"])[]) g.data[k].length = 0;
      g.dirty = true;
    }
    this.origin = null;
  }

  private makeGroup(image: string, soft: boolean): BBGroup {
    const img = new Image();
    // (Decoded from sRGB in the shader.)
    const tex = new Texture(img);
    img.onload = () => {
      tex.needsUpdate = true;
    };
    img.src = image;
    const geo = new InstancedBufferGeometry();
    geo.setAttribute("position", new Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
    geo.setAttribute("uv", new Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
    geo.setIndex([0, 1, 2, 0, 2, 3]);
    const mat = new ShaderMaterial({
      vertexShader: BILLBOARD_VERT,
      fragmentShader: BILLBOARD_FRAG,
      uniforms: {
        uMap: { value: tex },
        uUp: { value: new Vector3(0, 0, 1) },
        uFade: { value: new Vector2(0, 0) },
        uBright: { value: this.engine.bright },
        // Soft pictures (the painted clouds) still write their distance: the haze pass paints
        // the sky over every pixel with nothing at a distance, and it wiped them out (owner,
        // 20 Dec: no clouds on the low look). So they're cut out, with no half see-through edge:
        // the sky isn't painted behind one, and it came out as a dotted black outline.
        uCut: { value: soft ? 0.45 : 0.5 },
      },
      transparent: soft,
      depthWrite: true,
      side: DoubleSide,
    });
    const mesh = new Mesh(geo, mat);
    mesh.frustumCulled = false;
    this.group.add(mesh);
    const built = { yes: false };
    void this.engine.prebuild(mesh, this.engine.scene).then(() => (built.yes = true));
    return { built, mesh, geo, mat, dirty: true, data: { pos: [], size: [], shade: [], lift: [], bottom: [] } };
  }

  /** Per frame: upload changed instances and turn the pictures upright here. */
  frame(camera: PerspectiveCamera): void {
    if (!this.group.visible || !this.origin) return;
    // The local up at the centre, in view space.
    _v.copy(this.origin).normalize().transformDirection(camera.matrixWorldInverse);
    for (const g of this.groups.values()) {
      if (g.dirty) {
        g.dirty = false;
        const n = g.data.shade.length;
        // A new shape each time: three.js never draws more copies than the first set of numbers had
        // (neighbourhoods stayed bare of trees after a start on a runway), nor frees the old ones.
        const old = g.geo;
        g.geo = new InstancedBufferGeometry();
        for (const k of ["position", "uv"]) g.geo.setAttribute(k, old.getAttribute(k));
        g.geo.setIndex(old.getIndex());
        g.mesh.geometry = g.geo;
        old.dispose();
        g.geo.instanceCount = n;
        g.geo.setAttribute("iPos", new InstancedBufferAttribute(new Float32Array(g.data.pos), 3));
        g.geo.setAttribute("iSize", new InstancedBufferAttribute(new Float32Array(g.data.size), 2));
        g.geo.setAttribute("iShade", new InstancedBufferAttribute(new Float32Array(g.data.shade), 1));
        g.geo.setAttribute("iLift", new InstancedBufferAttribute(new Float32Array(g.data.lift), 1));
        g.geo.setAttribute("iBottom", new InstancedBufferAttribute(new Float32Array(g.data.bottom), 1));
        g.some = n > 0;
      }
      g.mesh.visible = !!g.some && g.built.yes;
      (g.mat.uniforms.uUp.value as Vector3).copy(_v);
      (g.mat.uniforms.uFade.value as Vector2).set(this.fade[0], this.fade[1]);
    }
  }

  destroy(): void {
    this.engine.scene.remove(this.group);
    this.engine.billboardSets.delete(this);
    for (const g of this.groups.values()) {
      g.geo.dispose();
      (g.mat.uniforms.uMap.value as Texture).dispose();
      g.mat.dispose();
    }
  }
}

// ---------------------------------------------------------------- points (PAPI)

const POINT_VERT = /* glsl */ `
attribute vec3 color;
attribute float size;
attribute float ring;
uniform float uHalf;
uniform float uSmall;
varying vec3 vColor;
varying float vRing;
void main() {
  vColor = color;
  vRing = ring;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = size;
  if (ring < 0.5) {
    // Plain lights get smaller with distance (as if 4.5 m across, with their glow), then dimmer once
    // they can't get smaller. At one size and brightness for every distance, a far runway's lights
    // melted into one thick glowing bar.
    float px = 4.5 * projectionMatrix[1][1] * uHalf / max(1.0, -mv.z);
    gl_PointSize = clamp(px, uSmall, size);
    vColor *= clamp(sqrt(px / uSmall), 0.25, 1.0);
  }
  gl_Position = projectionMatrix * mv;
}`;
const POINT_FRAG = /* glsl */ `
varying vec3 vColor;
varying float vRing;
uniform float uGain;
void main() {
  vec2 d = gl_PointCoord - 0.5;
  float r = length(d) * 2.0;
  if (r > 1.0) discard;
  // A bright core with a dark ring (the Cesium version's outline), or (no outline) a soft
  // round light.
  if (vRing < 0.5 && r > 0.85) discard;
  vec3 c = vRing > 0.5 && r > 0.72 ? vec3(0.0) : vColor * uGain;
  // (Plain lights add to what is behind them; ringed ones cover it.)
  gl_FragColor = vec4(c, vRing > 0.5 ? 1.0 : 0.0);
}`;

// ---------------------------------------------------------------- labels (HTML)

class HtmlLabels implements LabelSet {
  readonly items = new Set<HtmlLabel>();
  constructor(private engine: ThreeEngine) {
    engine.labelSets.add(this);
  }
  add(o: LabelOptions): EngineLabel {
    const l = new HtmlLabel(this.engine.labelLayer, o);
    this.items.add(l);
    return l;
  }
  remove(l: EngineLabel): void {
    const h = l as HtmlLabel;
    h.el.remove();
    this.items.delete(h);
  }
  destroy(): void {
    for (const l of this.items) l.el.remove();
    this.items.clear();
    this.engine.labelSets.delete(this);
  }
}

class HtmlLabel implements EngineLabel {
  readonly el = document.createElement("div");
  position: CCartesian3;
  show = true;
  // This frame's placement (see ThreeEngine.updateLabels).
  visible = false;
  sx = 0;
  sy = 0;
  scale = 1;
  alpha = 1;
  dist = 0;
  /** Size in CSS pixels at scale 1 (-1: not measured yet). */
  w = -1;
  h = 0;
  private wrote = { display: "", transform: "", opacity: "" };
  private _text = "";
  constructor(
    layer: HTMLElement,
    readonly o: LabelOptions,
  ) {
    this.position = o.position;
    const e = this.el;
    e.className = "t3-label";
    e.style.font = o.font;
    e.style.color = o.fill.toCssColorString();
    e.style.setProperty("--outline", o.outline.toCssColorString());
    e.style.setProperty("--ow", `${o.outlineWidth / 2}px`);
    this.text = o.text;
    layer.append(e);
  }
  get text(): string {
    return this._text;
  }
  set text(t: string) {
    if (t === this._text) return;
    this._text = t;
    this.el.textContent = t;
    this.w = -1;
  }

  measure(): void {
    // (Sizes ignore the transform; a hidden label is shown for the measurement.)
    if (this.wrote.display === "none") this.el.style.display = this.wrote.display = "";
    this.w = this.el.offsetWidth;
    this.h = this.el.offsetHeight;
  }

  write(): void {
    const st = this.el.style;
    const display = this.visible ? "" : "none";
    if (display !== this.wrote.display) st.display = this.wrote.display = display;
    if (!this.visible) return;
    const transform = `translate(${this.sx.toFixed(1)}px, ${this.sy.toFixed(1)}px) translate(-50%, -100%) scale(${this.scale.toFixed(3)})`;
    if (transform !== this.wrote.transform) st.transform = this.wrote.transform = transform;
    const opacity = this.alpha >= 0.99 ? "" : this.alpha.toFixed(2);
    if (opacity !== this.wrote.opacity) st.opacity = this.wrote.opacity = opacity;
  }
}

// ---------------------------------------------------------------- the engine

export interface ThreeEngineOptions {
  quality: "high" | "medium" | "low";
  /** Ground height under a point (for the near plane and the haze's ground). */
  ground: (lat: number, lon: number) => number;
}

export class ThreeEngine implements Engine {
  readonly kind = "three" as const;
  readonly camera: EngineCamera;
  readonly canvas: HTMLCanvasElement;
  readonly renderer: WebGLRenderer;
  readonly scene = new Scene();
  /** The close pass: the playne and whatever is near the camera. */
  readonly nearScene = new Scene();
  readonly cam = new PerspectiveCamera(60, 1, 1, 400_000);
  readonly nearCam = new PerspectiveCamera(60, 1, 0.05, NEAR_PASS_M * 3);
  readonly sky: Sky;
  readonly composer: EffectComposer;
  /** Radiance of a white, sunlit, flat surface here (tint for unlit pictures). */
  readonly bright = new Vector3(1, 1, 1);
  readonly labelLayer = document.createElement("div");
  readonly billboardSets = new Set<ThreeBillboards>();
  readonly labelSets = new Set<HtmlLabels>();
  /** Objects whose matrices are recomputed for the minimum on-screen size. */
  private placed = new Set<Placed>();
  private pre = new Set<() => void>();
  private beforeDraw = new Set<() => void>();
  private post = new Set<() => void>();
  private _rendering = true;
  private hFov = (60 * Math.PI) / 180;
  private nearWanted = 0.05;
  /** Pixels drawn per point of the page, and pixels on the canvas (more, with tuning.sharpen). */
  private pixelRatio = 1;
  private outRatio = 1;
  private dprCap: number;
  private bounce = new AmbientLight(0xffffff, 1);
  private nearSun = new DirectionalLight();
  private nearProbe = new LightProbe();
  private nearBounce = new AmbientLight(0xffffff, 1);
  // (Test3's playne files are packed: scripts/next/squeeze.mjs.)
  private loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  /** Every playne's wingtip lights, strobes and beacon draw with this (off in daylight). */
  private playneLights = playneLightMaterial();
  /** Model files, kept for next time (modelStore.ts). */
  private files = new ModelStore((url) => this.loader.loadAsync(url).then((g) => g.scene), (url) => [...this.placed].some((p) => p.from === url));
  private date = new Date();
  /** Midday (the main game's sun), sunset where the camera is, or the device clock. */
  timeOfDay: TimeOfDay = "midday";
  private exposure = 5.5;
  private exposureAt = 0;
  /** Brightness of the cockpits' screens (shared by their materials). */
  readonly screenGlow = new Color(1, 1, 1);
  /** Daylight bounced round inside the cabins (shared likewise). */
  readonly cabinGlow = { value: 0 };
  private middayT = 0;
  private sunsetAt: { t: number; lat: number; lon: number; at: number } | null = null;
  private raf = 0;
  private last = performance.now();
  private destroyed = false;
  private ready = false;
  /** Called with the frame time (ms) after each frame (the world's detail governor). */
  onFrameTime: (ms: number) => void = () => {};
  /** Look tier (plan 5.1): low on phones, medium on tablets, high on computers. */
  private _tier: Tier;
  private startTier: Tier;
  private reflections: SkyReflections;
  private shadow: PlayneShadow;
  private cap = new Effect("Cap", "uniform float uMax;\nvoid mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) { uvec3 bits = floatBitsToUint(inputColor.rgb) & 0x7f800000u; if (any(equal(bits, uvec3(0x7f800000u))) || !all(lessThan(abs(inputColor.rgb), vec3(1e20)))) { outputColor = vec4(0.0, 0.0, 0.0, 1.0); return; } float m = max(max(inputColor.r, inputColor.g), inputColor.b); outputColor = vec4(inputColor.rgb * (m > uMax ? uMax / m : 1.0), inputColor.a); }", { blendFunction: BlendFunction.SET, uniforms: new Map([["uMax", new Uniform(4)]]) });
  private capPass: EffectPass;
  private bloom = new BloomEffect({ mipmapBlur: true, luminanceThreshold: 1, luminanceSmoothing: 0.2, intensity: 0.3, radius: 0.5 });
  private bloomPass: EffectPass;
  private smaaPass: EffectPass;
  private tonePass: EffectPass;
  readonly tone = new ToneMappingEffect({ mode: ToneMappingMode.ACES_FILMIC });
  readonly vivid = new HueSaturationEffect({ saturation: 0.2 });
  /** Glow, tone mapping and colour in one step (tuning.merged), in place of cap, bloom and tone. */
  private finishPass: EffectPass;
  private fxaaPass: EffectPass;
  private sharpenPass = new SharpenPass();
  private hazePass: EffectPass;
  private nearPass: RenderPass;
  private worldPass: RenderPass;
  private cloudPass: CloudPass | null = null;
  // (After the haze the buffers have changed places: the world's depth is in the output one.)
  private forgetWorldDepth = new ForgetDepthPass("output");
  private forgetNearDepth = new ForgetDepthPass("input");
  private _tune: Tuning = defaultTuning();
  private parts: Parts = { ...ALL_PARTS };
  private tierWatch = new TierWatch(() => this.stepDown());
  private focus = new Vector3();
  private tierForced = false;
  private volumetric: VolumetricClouds | null = null;
  /** Where the camera was last frame, and whether the flying map was just hidden (clouds). */
  private lastCamPos = new Vector3();
  private historyStale = true;

  constructor(
    private container: HTMLElement,
    private opts: ThreeEngineOptions,
  ) {
    this.canvas = document.createElement("canvas");
    this.canvas.className = "t3-canvas";
    container.append(this.canvas);
    this.labelLayer.className = "t3-labels";
    container.append(this.labelLayer);
    this.renderer = new WebGLRenderer({ canvas: this.canvas, antialias: false, stencil: false, depth: !this._tune.leanDepth, // (only full-screen steps draw to the screen itself)
      powerPreference: "high-performance" });
    this.dprCap = opts.quality === "high" ? Math.min(2, devicePixelRatio || 1) : this.sharpPhone ? Math.min(PHONE_POINTS, devicePixelRatio || 1) : 1;
    this.baseDprCap = this.dprCap;
    this.pixelRatio = Math.min(this.dprCap, devicePixelRatio || 1) * this.pageZoom;
    this.outRatio = this.pixelRatio;
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.toneMapping = NoToneMapping;
    // ACES at this exposure, plus a little colour (below), matched the Cesium game's vivid look
    // best while keeping the real haze (AgX at 10 looked washed out).
    this.renderer.toneMappingExposure = 5.5;
    this.renderer.info.autoReset = false;
    this.sky = new Sky(this.renderer, this.cam, this.scene);
    this.scene.add(this.bounce);
    this.nearScene.add(this.nearSun, this.nearSun.target, this.nearProbe, this.nearBounce);
    this.composer = new EffectComposer(this.renderer, { frameBufferType: HalfFloatType, multisampling: 0 });
    this.worldPass = new RenderPass(this.scene, this.cam);
    this.composer.addPass(this.worldPass);
    // Real 3D clouds on tablets and computers (they need the world's depth, and the haze pass
    // composites them). Phones keep the painted ones and never pay for the textures.
    const startTier = this.pickStartTier(opts.quality);
    if (startTier !== "low") {
      this.volumetric = new VolumetricClouds(this.renderer, this.cam, this.sky.aerial, startTier === "high" ? "medium" : "low");
      const cp = new CloudPass(this.cam, this.volumetric.effect);
      cp.enabled = false;
      this.volumetric.pass = cp;
      this.cloudPass = cp;
      this.composer.addPass(cp);
    }
    // Haze first (it reads the world's depth), then the close pass on top with fresh depth,
    // then the tone mapping for both.
    this.hazePass = new EffectPass(this.cam, this.sky.aerial);
    this.composer.addPass(this.hazePass);
    this.composer.addPass(this.forgetWorldDepth);
    const rp = new RenderPass(this.nearScene, this.nearCam);
    rp.clearPass.color = false;
    rp.clearPass.depth = true;
    rp.ignoreBackground = true;
    this.nearPass = rp;
    this.composer.addPass(rp);
    this.composer.addPass(this.forgetNearDepth);
    // Glow around the brightest things (sun glints, lights), then tone mapping, then edge
    // smoothing (SMAA) on the final picture. Medium and high tiers only.
    // Sun glare off a wing can be 50 times brighter than white paint; capped first, so the glow
    // stays a halo instead of swallowing the playne. It also blanks any pixel that isn't a
    // finite number: the glow's blur spread a single one over the whole screen (black flashes).
    this.capPass = new EffectPass(this.cam, this.cap);
    this.composer.addPass(this.capPass);
    this.bloomPass = new EffectPass(this.cam, this.bloom);
    this.composer.addPass(this.bloomPass);
    this.tonePass = new EffectPass(this.cam, this.tone, this.vivid);
    this.composer.addPass(this.tonePass);
    // The same four effects in one pass. The glow is then worked out from the picture before the
    // cap, so its first step caps what it reads too (on a capped picture that changes nothing).
    capGlowInput(this.bloom, this.cap.uniforms.get("uMax")!);
    this.finishPass = new EffectPass(this.cam, this.cap, this.bloom, this.tone, this.vivid);
    this.composer.addPass(this.finishPass);
    // Always in the chain and switched on or off (adding or removing passes on the fly upset
    // the haze pass: the sky turned black).
    // iPads and phones: the light edge-smoothing preset (fewer search steps per edge; on the
    // owner's iPad every full-screen step counts, 20 Dec speed test).
    this.smaaPass = new EffectPass(this.cam, new SMAAEffect({ preset: TOUCH ? SMAAPreset.LOW : SMAAPreset.MEDIUM }));
    this.composer.addPass(this.smaaPass);
    this.fxaaPass = new EffectPass(this.cam, new FXAAEffect());
    this.composer.addPass(this.fxaaPass);
    this.composer.addPass(this.sharpenPass);
    this.reflections = new SkyReflections(this.renderer);
    this.shadow = new PlayneShadow(this.renderer, this.nearSun, this.nearScene, opts.ground);
    // ?tier=low|medium|high (test tools and screenshots): that look, no automatic step down.
    this._tier = this.startTier = startTier;
    this.applyTier();
    this.applyTune();
    // Same sun as the Cesium game (midday-ish at the airports).
    this.date.setUTCHours(17, 0, 0, 0);
    this.middayT = this.date.getTime();
    this.cam.up.set(0, 0, 1);

    const self = this;
    this.camera = {
      setView(eye, dir, up) {
        v3(eye, self.cam.position);
        v3(up, self.cam.up);
        self.cam.lookAt(_v.set(eye.x + dir.x, eye.y + dir.y, eye.z + dir.z));
        self.cam.updateMatrixWorld(); // (toScreen in this same frame: it used the last frame's place)
      },
      setViewHpr(eye, heading, pitch, roll) {
        const c = self.cam;
        v3(eye, c.position);
        const g = llhFromEcef(c.position);
        enuAxes(g.lat, g.lon, _e, _n, _u);
        const ch = Math.cos(heading), sh = Math.sin(heading), cp = Math.cos(pitch), sp = Math.sin(pitch);
        const dir = _v.set(0, 0, 0).addScaledVector(_e, sh * cp).addScaledVector(_n, ch * cp).addScaledVector(_u, sp);
        const right = _v2.set(0, 0, 0).addScaledVector(_e, ch).addScaledVector(_n, -sh);
        const up = new Vector3().crossVectors(right, dir).normalize();
        if (roll) up.applyAxisAngle(dir, -roll);
        c.up.copy(up);
        c.lookAt(dir.add(c.position));
      },
      get fov() {
        return self.hFov;
      },
      set fov(v: number) {
        self.hFov = v;
      },
      get near() {
        return self.nearWanted;
      },
      set near(v: number) {
        self.nearWanted = v;
      },
      get position() {
        const p = self.cam.position;
        return { x: p.x, y: p.y, z: p.z } as CCartesian3;
      },
      toScreen(p) {
        _v.set(p.x, p.y, p.z).applyMatrix4(self.cam.matrixWorldInverse);
        if (_v.z >= 0) return undefined;
        _v.applyMatrix4(self.cam.projectionMatrix);
        const { w, h } = self.box;
        return { x: ((_v.x + 1) / 2) * w, y: ((1 - _v.y) / 2) * h };
      },
    };
    addEventListener("resize", this.pageResized);
    this.boxWatch.observe(container);
    // The graphics chip's memory can be taken away from the page (iPad Safari does it when memory
    // runs short): counted for the performance numbers, and the clouds start afresh after it.
    this.canvas.addEventListener("webglcontextlost", () => {
      if (this.destroyed) return;
      this.contextLost++;
      noteGlLost(this.glLostDetail());
      console.warn("WebGL context lost");
    });
    this.canvas.addEventListener("webglcontextrestored", () => {
      if (this.destroyed) return;
      console.warn("WebGL context restored");
      for (const cb of this.resetCbs) cb();
      void this.reloadPictures();
      void this.rebuildAfterReset();
    });
    this.resize();
  }

  private resetCbs = new Set<() => void>();
  /** Called when the graphics chip's memory came back blank: make again what can't be re-sent. */
  onGraphicsReset(cb: () => void): void {
    this.resetCbs.add(cb);
  }

  /**
   * Playnes' and pilots' pictures after a graphics reset: iPad Safari keeps decoded pictures in the
   * same memory it took away, so sending them again gives black ones (owner, 22 Dec: "the jet and
   * avatar then stayed black"). Their files are read again, and the fresh pictures take over.
   */
  private async reloadPictures(): Promise<void> {
    const cached = this.files.forget();
    const files = new Map<string | Promise<Blob>, Placed[]>();
    for (const u of cached) files.set(u, []);
    for (const p of this.placed) files.set(p.from, [...(files.get(p.from) ?? []), p]);
    for (const [from, users] of files) {
      if (typeof from === "string" && !users.length) continue; // (loads again when it's next used)
      try {
        let fresh: Object3D;
        if (typeof from === "string") {
          fresh = await this.files.get(from);
        } else {
          const url = URL.createObjectURL(await from);
          try {
            fresh = (await this.loader.loadAsync(url)).scene;
            sendOnce(fresh);
          } finally {
            URL.revokeObjectURL(url);
          }
        }
        for (const p of users) if (this.placed.has(p)) swapPictures(p.obj, fresh);
      } catch (e) {
        console.warn("a model's pictures didn't reload", e);
      }
    }
  }

  /** Times the page lost the graphics chip's memory (see the constructor). */
  contextLost = 0;
  /** What the map held when it happened (the Google world sets this). */
  glLostDetail: () => string = () => "";

  /** For the performance numbers: graphics resets this visit and recently (kept across reloads). */
  glLostText(): string {
    const log = readGlLost();
    const day = log.filter((e) => Date.now() - e.t < 24 * 3600_000);
    if (!this.contextLost && !day.length) return "";
    const last = day[day.length - 1];
    const at = last ? new Date(last.t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "";
    return `\nGL lost ${this.contextLost}x this visit, ${day.length}x in 24 h${last ? ` (last ${at}: ${last.d})` : ""}`;
  }

  /**
   * After the graphics chip's memory came back (iPad Safari takes it from a page that holds too
   * much, then gives it back blank): three.js sends most things again by itself (the map pieces,
   * models, its own buffers), but not the sky's lookup tables, whose copies in ordinary memory are
   * dropped once sent (16 Dec, to save memory on phones). Without them the sky stayed dark for
   * good (owner, 20 Dec: "even when they reload, the sky stays dark"). Load them again and hand
   * them to everything that uses them; the clouds and the sky reflections start afresh.
   */
  private async rebuildAfterReset(): Promise<void> {
    this.historyStale = true;
    try {
      await this.sky.init(false);
    } catch (e) {
      console.warn("sky tables didn't reload", e);
      return;
    }
    const tx = this.sky.tables;
    if (!tx) return;
    this.reflections.setTables(tx);
    this.reflections.forceRebuild();
    this.volumetric?.setTables(tx);
    this.historyStale = true;
  }

  get tier(): Tier {
    return this._tier;
  }

  private nightAt: { t: number; lat: number; lon: number } | null = null;

  /** The moment the sun is drawn for (see timeOfDay). */
  private pickTime(lat: number, lon: number): void {
    if (this.timeOfDay === "now") {
      this.date.setTime(Date.now());
      return;
    }
    if (this.timeOfDay === "midday") {
      this.date.setTime(this.middayT);
      return;
    }
    if (this.timeOfDay === "night") {
      // The night of the nearest full Moon, picked once per place (as Sunset is: again after 50 km).
      const n = this.nightAt;
      if (!n || Math.abs(lat - n.lat) > 0.45 || Math.abs(lon - n.lon) > 0.6) this.nightAt = { t: moonlitNight(lat, lon), lat, lon };
      this.date.setTime(this.nightAt!.t);
      return;
    }
    // Sunset: today's evening moment with the sun about 3 degrees up here. Worked out again
    // after flying 50 km or every minute (it barely moves).
    const now = performance.now();
    const s = this.sunsetAt;
    if (s && now - s.at < 60_000 && Math.abs(lat - s.lat) < 0.45 && Math.abs(lon - s.lon) < 0.6) {
      this.date.setTime(s.t);
      return;
    }
    this.date.setTime(sunsetTime(lat, lon, 3));
    this.sunsetAt = { t: this.date.getTime(), lat, lon, at: now };
  }

  nightLights(): number {
    const g = llhFromEcef(this.cam.position, _llh);
    enuAxes(g.lat, g.lon, _e, _n, _u);
    const elev = (Math.asin(Math.max(-1, Math.min(1, _u.dot(this.sky.sunDirection)))) * 180) / Math.PI;
    // Off with the sun 6 degrees up, full at 2 degrees below the horizon.
    return Math.max(0, Math.min(1, (6 - elev) / 8));
  }

  /**
   * Test3 on a phone: more points than one per page point, and one step of edge smoothing on its low look too. A phone's
   * screen has nine points in each of those, and the photo map came out in blocks (owner, 26 Dec 2026, at Tri-Cities).
   * An iPhone then draws about what an iPad does; when it can't keep up, the resolution steps down by itself.
   */
  private readonly sharpPhone = TEST3 && isPhone();

  private pickStartTier(q: ThreeEngineOptions["quality"]): Tier {
    // ?tier=low|medium|high (test tools and screenshots): that look, no automatic step down.
    const forced = new URLSearchParams(location.search).get("tier") as Tier | null;
    this.tierForced = forced === "low" || forced === "medium" || forced === "high";
    return this.tierForced ? forced! : pickTier(q);
  }

  /** The 3D clouds' drawing size: see CLOUD_POINT_SCALE. */
  private sizeClouds(): void {
    if (!this.volumetric) return;
    const k = this.volumetric.light ? CLOUD_POINT_SCALE_LIGHT : CLOUD_POINT_SCALE;
    const perPoint = this.pixelRatio / this.pageZoom;
    // (At one pixel per point or more the same size whatever the map's own resolution: see VolumetricClouds.points.)
    const share = Math.min(1, perPoint) * k, { w, h } = this.realSize;
    this.volumetric.points = [Math.max(1, Math.round(w * share)), Math.max(1, Math.round(h * share))];
    const cloudScale = Math.round((perPoint > 1 ? 1 / perPoint : 1) * k * 100) / 100;
    if (this.volumetric.effect.resolutionScale !== cloudScale) this.volumetric.effect.resolutionScale = cloudScale;
    else this.volumetric.sized();
  }

  /** True while the real 3D clouds are drawing (the painted ones step aside). */
  get volumetricClouds(): boolean {
    return !!this.volumetric && this.volumetric.on;
  }

  /** Grown-up settings or the slow-frames watch: change the look tier. */
  setTier(t: Tier): void {
    if (t === this._tier) return;
    this._tier = t;
    this.applyTier();
  }

  private stepDown(): void {
    if (this._tier === "low") return;
    if (this.stepping) return;
    const t: Tier = this._tier === "high" ? "medium" : "low";
    // What the lower look draws with is built first: slow frames are the worst moment to stand still as well.
    this.stepping = true;
    const last = !this.sharpenPass.enabled && !(this.sharpPhone && this.parts.edges);
    void this.prebuildPass(this.tonePass, t === "low" && last).then(() => {
      this.stepping = false;
      if (!this.destroyed && !this.testing) this.setTier(t);
    });
  }
  private stepping = false;
  private prebuildPass(p: Pass, toScreen: boolean): Promise<void> {
    const own = (p as unknown as { scene: Scene | null }).scene;
    return own ? this.prebuild(own, own, toScreen) : Promise.resolve();
  }

  private applyTier(): void {
    const t = this._tier;
    note(`look ${t}`);
    this.shadow.setTier(t);
    // The playne's shadow on itself: medium and high only (the catcher under it keeps its own).
    this.nearScene.traverse((c) => {
      if (c.castShadow) c.receiveShadow = this.shadow.selfShadow;
    });
    // Rebuilt every so often and when the camera has moved a few km: each rebuild draws a small
    // sky cube and filters it, a short burst of work that showed as a hitch on the iPad, so the
    // medium look (iPads) rebuilds half as often as before.
    this.reflections.every = t === "high" ? 5 : t === "medium" ? 20 : 30;
    this.reflections.moveM = t === "high" ? 3000 : 8000;
    this.wirePasses();
  }

  /** Which full-screen steps run, from the look tier, the tuning and the speed test's parts. */
  private wirePasses(): void {
    const t = this._tune, p = this.parts;
    const glow = this._tier !== "low" && p.glow;
    const edges = (this._tier !== "low" || this.sharpPhone) && p.edges;
    const merged = t.merged && glow;
    this.hazePass.enabled = p.haze;
    this.capPass.enabled = this.bloomPass.enabled = glow && !merged;
    this.tonePass.enabled = !merged;
    this.finishPass.enabled = merged;
    const quick = t.edges === "fxaa" || this._tier === "low";
    this.smaaPass.enabled = edges && !quick;
    this.fxaaPass.enabled = edges && quick;
    this.sharpenPass.enabled = this.outRatio > this.pixelRatio + 0.01;
    // Nothing after the close pass reads its depth: no need to copy it out.
    this.nearPass.needsDepthBlit = !t.merged && !t.leanDepth;
    this.useDepth(t.leanDepth);
    // (Not the sharpen pass: it always draws to the screen.)
    const chain = [this.tonePass, this.finishPass, this.smaaPass, this.fxaaPass];
    const last = this.sharpenPass.enabled ? null : chain.filter((c) => c.enabled).pop();
    for (const c of chain) c.renderToScreen = c === last;
  }

  /**
   * The clouds and the haze read the world's depth. The composer copies it for them; but both run
   * while it still sits untouched in the buffer the world was drawn into, so they can read it
   * there (`lean`), and afterwards the chip is told not to keep any of the depths.
   */
  private useDepth(lean: boolean): void {
    // The clouds' step only works the clouds out (the haze step paints them); what it then drew was
    // a copy of the whole picture. Without the copy the buffers don't change places before the haze,
    // which must not draw into the very buffer whose depth it reads (the sky went black).
    if (this.cloudPass) {
      this.cloudPass.skipCopy = lean;
      this.cloudPass.needsSwap = !lean;
    }
    this.forgetWorldDepth.enabled = lean && this.hazePass.enabled;
    this.forgetNearDepth.enabled = lean;
    this.worldPass.needsDepthBlit = !lean;
    const tex = lean ? this.composer.inputBuffer.depthTexture : (this.composer as unknown as { stableDepthTexture: Texture | null }).stableDepthTexture;
    if (!tex || tex === this.depthRead) return;
    this.depthRead = tex;
    this.hazePass.setDepthTexture(tex);
    this.cloudPass?.setDepthTexture(tex);
  }
  private depthRead: Texture | null = null;

  get tune(): Readonly<Tuning> {
    return this._tune;
  }
  /** Change how frames are drawn (null: back to this copy's own choices). */
  setTune(t: Partial<Tuning> | null): void {
    this._tune = { ...defaultTuning(), ...t };
    this.applyTune();
  }
  private applyTune(): void {
    this.volumetric?.setLighter(this._tune.lightClouds);
    this.applyColour(this._tune.smallColour);
    const small = this._tune.smallGlow && this._tune.merged;
    const lp = this.bloom.luminancePass as unknown as { resolution: { scale: number } };
    if (lp.resolution.scale !== (small ? 0.5 : 1)) {
      lp.resolution.scale = small ? 0.5 : 1;
      // The blur starts from that half-size picture: one level fewer, so the glow keeps its reach.
      const blur = this.bloom.mipmapBlurPass as unknown as { levels: number; setSize(w: number, h: number): void };
      blur.levels = small ? 7 : 8;
      this.glowSize(small);
    }
    document.documentElement.classList.toggle("flat-glass", this._tune.flatGlass);
    this.applyPixelRatio();
    this.wirePasses();
  }
  /** The speed test: leave parts of the picture out (null: draw everything). */
  setParts(p: Partial<Parts> | null): void {
    // The look this device starts with, in case slow frames had stepped it down before.
    if (p && !this.testing) this.setTier(this.startTier);
    this.testing = p !== null;
    this.parts = { ...ALL_PARTS, ...p };
    this.nearScene.visible = this.parts.playne;
    if (this.volumetric) this.volumetric.freezeShadows = !this.parts.cloudShadows;
    this.wirePasses();
  }

  /** A speed test is running: slow frames don't step the look down. */
  private testing = false;

  /** The glow's blur is told the size of the picture it starts from. */
  private glowSize(small: boolean): void {
    const b = this.bloom as unknown as { mipmapBlurPass: { setSize(w: number, h: number): void } };
    const { width, height } = this.composer.inputBuffer;
    const k = small ? 0.5 : 1;
    b.mipmapBlurPass.setSize(Math.round(width * k), Math.round(height * k));
  }

  private smallColour = false;
  private applyColour(small: boolean): void {
    if (small && !canDrawSmallColour(this.renderer)) small = false;
    if (small === this.smallColour) return;
    this.smallColour = small;
    for (const b of [this.composer.inputBuffer, this.composer.outputBuffer]) {
      b.dispose();
      b.texture.format = small ? RGBFormat : RGBAFormat;
      b.texture.type = small ? UnsignedInt101111Type : HalfFloatType;
    }
  }

  /** The clouds' detail, from the settings. */
  private cloudLook(): void {
    const light = cloudPrefs.style !== "full";
    if (!this.volumetric || light === this.volumetric.light) return;
    this.volumetric.setLight(light);
    this.sizeClouds();
    this.historyStale = true;
  }

  /** Download the sky tables and start drawing. */
  async start(): Promise<void> {
    await this.sky.init(false);
    if (this.sky.tables) {
      this.reflections.setTables(this.sky.tables);
      // On from the start (made again for the real place at the first picture): a playne with reflections has other shaders
      // than one without. Switched on by the first picture, they threw away every shader made behind the loading
      // screen: the playne, its lights, the pilot and the HUD were all built again with the pilot already flying
      // (tools/smoke-budget.cjs, 2 Jan 2027).
      this.reflections.update(this.cam.position, this.sky.sunDirection, 0);
      this.reflections.forceRebuild();
      this.nearScene.environment = this.reflections.texture;
      // In the background: until the textures arrive, the painted clouds show.
      this.cloudLook();
      this.volumetric?.load(this.sky.tables, (p) => this.prebuildPass(p as Pass, false)).catch((e) => console.warn("3D clouds didn't load", e));
    }
    this.ready = true;
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }

  private resizeWanted = false;
  private askResize = (): void => {
    this.resizeWanted = true;
  };
  /**
   * The map's size on the page and the page's zoom, remembered. Asking the page several times a frame made the browser
   * lay the whole page out again each time, right after the instruments had changed: a tenth of all the work on a
   * slow phone (28 Dec 2026). Read again when something changes, and once a second in case nothing said so.
   */
  private box = { w: 0, h: 0, zoom: 1, at: -1e9 };
  private measure(): void {
    const b = this.box;
    b.w = this.container.clientWidth || innerWidth;
    b.h = this.container.clientHeight || innerHeight;
    b.zoom = pageZoom(innerWidth, innerHeight, screen.width, screen.height);
    b.at = performance.now();
  }
  private boxWatch = new ResizeObserver(() => this.measure());

  private pageResized = (): void => {
    this.measure();
    this.applyPixelRatio(); // (the page zoom may have changed)
    this.askResize();
  };

  /** The page's zoom in the browser, as a share of real screen points: see resolution.ts. */
  get pageZoom(): number {
    if (this.box.at < 0) this.measure();
    return this.box.zoom;
  }
  /** The map's size on screen in real points: how much detail the map needs. */
  get realSize(): { w: number; h: number } {
    const k = this.pageZoom;
    return { w: this.box.w * k, h: this.box.h * k };
  }

  private sized = { w: -1, h: -1, pr: -1, out: -1 };
  private resize = (): void => {
    this.measure();
    const { w, h } = this.box;
    // Nothing changed (the page's resize event also fires for Safari's bars and the like):
    // keep the picture buffers, because resizing them wipes the 3D clouds' memory of earlier
    // frames and they visibly build up again (a pulse).
    const sz = this.sized;
    if (sz.w === w && sz.h === h && sz.pr === this.pixelRatio && sz.out === this.outRatio) return;
    sz.w = w;
    sz.h = h;
    sz.pr = this.pixelRatio;
    sz.out = this.outRatio;
    this.renderer.setPixelRatio(this.outRatio);
    this.renderer.setSize(w, h, false);
    // The 3D clouds at one pixel per screen point at most: Sharper and Sharpest draw 1.25 and
    // 1.5 pixels per point for the map, and every full-screen effect costs that much more
    // (owner, 20 Dec: Sharper at LGA was a big hit on frame rate). The clouds are soft, so at the
    // Normal setting's resolution they look the same; the map keeps its extra pixels. Set here,
    // with the resize, because a change wipes the clouds' memory of earlier frames anyway.
    this.sizeClouds();
    this.composer.setSize(w, h, false);
    // Drawing smaller than the screen shows (tuning.sharpen): everything but the last step.
    if (this.outRatio > this.pixelRatio + 0.01) {
      const iw = Math.max(1, Math.floor(w * this.pixelRatio)), ih = Math.max(1, Math.floor(h * this.pixelRatio));
      const c = this.composer as unknown as { inputBuffer: WebGLRenderTarget; outputBuffer: WebGLRenderTarget; depthRenderTarget: WebGLRenderTarget | null; passes: { setSize(w: number, h: number): void }[] };
      for (const b of [c.inputBuffer, c.outputBuffer, c.depthRenderTarget, ...c.passes]) b?.setSize(iw, ih);
    }
    this.glowSize(this._tune.smallGlow && this._tune.merged);
    this.wirePasses();
    this.cam.aspect = this.nearCam.aspect = w / h;
  };

  /**
   * Drawing resolution, as a share of the screen's (the detail governor turns it down). Each
   * change resizes every picture buffer, which wipes the 3D clouds' memory of earlier frames
   * (the sky pulsed on an iPad while the map loaded): changes come in steps of a tenth, and at
   * most every 4 s.
   */
  setResolutionScale(k: number, now = false): void {
    this.worldRes = k;
    this.applyResolution(now);
  }
  private worldRes = 1;
  /** Eases the resolution by itself on Sharper and Sharpest while frames are slow. */
  /** The graphics chip's own time for a frame (performance numbers). */
  private _gpuClock: GpuClock | null = null;
  get gpuClock(): GpuClock {
    return (this._gpuClock ??= new GpuClock(this.renderer.getContext() as WebGL2RenderingContext));
  }
  private readonly computer = deviceClass() === "desktop";
  private readonly resGov = new ResolutionGovernor(this.computer);
  private autoRes = true;
  /** Off for the speed test's fixed settings; turning it on starts it afresh. */
  setAutoResolution(on: boolean): void {
    this.autoRes = on;
    this.resGov.reset();
    this.applyResolution(true);
  }

  private applyResolution(now = false): void {
    const k = Math.min(this.worldRes, this.autoRes ? this.resGov.scale : 1);
    const kq = Math.max(0.5, Math.min(1, Math.round(k * 10) / 10));
    this.resWanted = kq;
    if (kq === this.resK) return;
    const t = performance.now();
    // Too soon: kept, and applied once the 4 s are up (see frame). It used to be dropped, and
    // the resolution could then stay low until the governor next changed its mind.
    if (!now && t - this.resAt < 4000) return;
    this.resAt = t;
    this.resK = kq;
    this.applyPixelRatio();
  }
  private resK = 1;
  private resWanted = 1;
  private resAt = -1e9;
  /** Counts for the freeze lines of the performance numbers (game/freezes.ts). */
  freezeCounts(): Record<string, number> {
    const i = this.renderer.info;
    return { shaders: i.programs?.length ?? 0, pictures: i.memory.textures, shapes: i.memory.geometries };
  }
  /** How many times the drawing resolution changed (shown with the performance numbers). */
  resChanges = 0;
  private baseDprCap = 1;

  private applyPixelRatio(): void {
    const dpr = devicePixelRatio || 1;
    const full = Math.min(this.dprCap, dpr);
    // Sharper and Sharpest with tuning.sharpen: a fifth fewer pixels each way (Sharper draws what
    // Normal does), shown at the setting's own size. The automatic resolution then only changes the inside.
    const smaller = !this.sharpPhone && this._tune.sharpen && this.dprCap > this.baseDprCap;
    const pr = Math.max(0.6, full * (smaller ? 0.8 : 1) * this.resK) * this.pageZoom;
    const out = smaller ? full * this.pageZoom : pr;
    if (Math.abs(pr - this.pixelRatio) < 0.01 && Math.abs(out - this.outRatio) < 0.01) return;
    this.pixelRatio = pr;
    this.outRatio = out;
    this.resChanges++;
    this._gpuClock?.forget();
    this.askResize();
  }

  /**
   * The owner's map detail setting (1 smoothest .. 5 sharpest, 3 normal): how many of the
   * screen's own pixels are drawn. On an iPad (2 pixels per point) the normal setting draws 1.
   */
  setSharpness(level: number): void {
    const dpr = devicePixelRatio || 1;
    const base = this.baseDprCap;
    if (this.sharpPhone) {
      const pts = (n: number) => Math.max(1, Math.min(dpr, n));
      this.dprCap = level <= 1 ? 1 : level === 2 ? pts(1.3) : level === 4 ? pts(PHONE_POINTS + 0.25) : level >= 5 ? pts(PHONE_POINTS + 0.5) : base;
      this.resGov.setFloor(1 / this.dprCap);
      this.applyResolution(true);
      this.applyPixelRatio();
      return;
    }
    this.dprCap = level <= 1 ? Math.min(base, 0.85) : level === 4 ? Math.max(base, Math.min(dpr, 1.25)) : level >= 5 ? Math.max(base, Math.min(dpr, 1.5)) : base;
    this.resGov.setFloor(deviceClass() === "desktop" ? computerFloor(level, Math.min(this.dprCap, dpr)) : resolutionFloorFor(level));
    this.applyResolution(true);
    this.applyPixelRatio();
  }

  get resolution(): number {
    return this.pixelRatio;
  }

  private frame = (): void => {
    if (this.destroyed) return;
    this.raf = requestAnimationFrame(this.frame);
    if (!this._rendering || !this.ready) return;
    // (Held still behind a menu's 3D viewer; a resize wipes the picture, so then it is drawn once more.)
    if (stage.on && !this.resizeWanted) {
      this.last = performance.now();
      this.historyStale = true;
      return;
    }
    // Resizing wipes the canvas: done right before drawing, so a blank canvas never reaches the
    // screen (phones flashed black when the speed governor changed the resolution).
    if (this.resizeWanted) {
      this.resizeWanted = false;
      note("picture size");
      this.resize();
    }
    const now = performance.now();
    if (this.resWanted !== this.resK && now - this.resAt >= 4000) this.applyResolution();
    const dtMs = now - this.last;
    this.last = now;
    if (now - this.box.at > 1000) this.measure();
    this.gpuClock.begin(now);
    for (const cb of this.pre) cb();
    this.render();
    this.gpuClock.end();
    for (const cb of this.post) cb();
    this.onFrameTime(dtMs);
    if (this.autoRes && this.resGov.frame(now, dtMs, this.computer ? this.gpuClock.ms : null)) this.applyResolution();
    if (!this.tierForced && !this.testing) this.tierWatch.frame(dtMs);
  };

  /**
   * The haze works out how far away each spot is from its depth and where the camera's range starts and ends. The
   * library took those once, at the start (1 m to 400 km), while `render` moves them all the time with the height
   * above the ground: at 3 m the hills were hazed as if at a third of their distance, at 2 m half, and over rough
   * ground every far mountain got paler and darker in step with the bumps below (owner, 28 Dec 2026, laptop and
   * phone: "the far mountains still had a flicker"); high up there was hardly any haze at all.
   */
  private measureHaze(): void {
    const u = (this.hazePass.fullscreenMaterial as unknown as { uniforms: Record<"cameraNear" | "cameraFar", { value: number }> }).uniforms;
    u.cameraNear.value = this.cam.near * HAZE_DISTANCE;
    u.cameraFar.value = this.cam.far;
  }

  private render(): void {
    const cam = this.cam;
    // Field of view: the game gives it across the wider side (as Cesium does); three wants it
    // top to bottom.
    const aspect = cam.aspect || 1;
    const vfov = aspect > 1 ? 2 * Math.atan(Math.tan(this.hFov / 2) / aspect) : this.hFov;
    cam.fov = this.nearCam.fov = (vfov * 180) / Math.PI;
    cam.updateMatrixWorld();
    const g = llhFromEcef(cam.position, _llh);
    const agl = Math.max(1, g.height - this.opts.ground(g.lat, g.lon));
    cam.near = Math.min(NEAR_PASS_M * 0.5, Math.max(0.5, agl * 0.02));
    cam.far = Math.max(60_000, Math.sqrt(2 * 6_371_000 * (agl + 500)) * 1.6);
    cam.updateProjectionMatrix();
    this.measureHaze();
    // The close pass is drawn around the camera, not around the Earth's centre: everything in
    // it (the playne, its shadow catcher, the sun light) sits under nearScene, which is moved by
    // minus the camera's position. The graphics chip works in single precision, about half a
    // metre at Earth-centred coordinates (6,400 km); the shadow test is worked out there, so the
    // playne's shadow on itself broke up into blotches like camouflage paint (owner, 20 Dec,
    // only near the ground, where the playne's shadow is drawn). Camera-relative, it's exact.
    this.nearScene.position.copy(cam.position).negate();
    this.nearCam.position.set(0, 0, 0);
    this.nearCam.quaternion.copy(cam.quaternion);
    this.nearCam.updateMatrixWorld();

    // Sky and light at the camera.
    this.pickTime(g.lat, g.lon);
    this.sky.update(this.date, cam.position);
    this.nearSun.color.copy(this.sky.sun.color);
    this.nearSun.intensity = this.sky.sun.intensity;
    this.nearSun.position.copy(this.sky.sun.position);
    this.nearSun.target.position.copy(this.sky.sun.target.position);
    this.nearSun.target.updateMatrixWorld();
    this.nearProbe.sh.copy(this.sky.skyLight.sh);
    enuAxes(g.lat, g.lon, _e, _n, _u);
    this.sky.groundRadiance(_u, this.bright);
    // Light bounced up off the ground (cabin ceilings, the playne's underside): about 15%.
    this.bounce.color.setRGB(this.bright.x, this.bright.y, this.bright.z).multiplyScalar(Math.PI * 0.15);
    // Night: a soft blue moonlight floor, so the ground and the playne never go fully black
    // (Google's photos are lit by `bright` alone), and the eye adjusting to the dark (exposure
    // up to 5 times higher as the light fades, eased over a couple of seconds).
    const sunLum = lum3(this.bright);
    _moon.set(Math.max(0, MOON.x - this.bright.x), Math.max(0, MOON.y - this.bright.y), Math.max(0, MOON.z - this.bright.z));
    this.bright.add(_moon);
    this.bounce.color.r += _moon.x * Math.PI;
    this.bounce.color.g += _moon.y * Math.PI;
    this.bounce.color.b += _moon.z * Math.PI;
    this.nearBounce.color.copy(this.bounce.color);
    const wantExposure = 5.5 * Math.min(5, Math.max(1, Math.pow(0.05 / Math.max(1e-5, Math.max(sunLum, lum3(this.bright))), 0.8)));
    const now = performance.now();
    const dt = Math.min(0.5, (now - this.exposureAt) / 1000);
    this.exposureAt = now;
    // (The first frames, before the sky is ready, can give NaN: it would stick, all black.)
    if (Number.isFinite(wantExposure)) this.exposure += (wantExposure - this.exposure) * Math.min(1, dt * 1.5);
    if (!Number.isFinite(this.exposure)) this.exposure = 5.5;
    this.renderer.toneMappingExposure = this.exposure;
    // Playne lights: on from dusk, and about as bright on screen whatever the exposure (the
    // exposure climbs about 5 times as it gets dark; without this they'd wash out to white).
    const night = this.nightLights();
    this.playneLights.visible = night > 0.02;
    this.playneLights.uniforms.uGain.value = (night * 4.5) / this.exposure;
    this.playneLights.uniforms.uRatio.value = this.pixelRatio;
    // Cockpit screens: as bright as a real display, dimmed after dark. (They took the whole exposure: washed
    // out by day, plain white at night.)
    this.cabinGlow.value = (0.4 - 0.3 * Math.min(1, night)) / this.exposure;
    this.screenGlow.setScalar((1.35 - 0.75 * Math.min(1, night)) / this.exposure);

    // Models: close pass or world pass, and the minimum on-screen size.
    const screenH = this.box.h;
    const pxPerRad = screenH / (2 * Math.tan(vfov / 2));
    let gap = agl; // the closest anything in the close pass can be (its shadow on the ground too)
    for (const p of this.placed) {
      const o = p.obj;
      _v.setFromMatrixPosition(p.matrix);
      const d = _v.distanceTo(cam.position);
      let k = 1;
      if (p.minPx > 0 && d > 1) {
        const px = ((2 * p.radius) / d) * pxPerRad;
        if (px < p.minPx) k = Math.min(p.maxScale, p.minPx / Math.max(px, 1e-6));
      }
      o.matrix.copy(p.matrix);
      if (k !== 1) o.matrix.multiply(_m.makeScale(k, k, k));
      o.matrix.multiply(GLTF_TO_MODEL);
      o.matrixWorldNeedsUpdate = true;
      if (p.inside.length && p.inside[0].visible !== d < INSIDE_M * k) for (const c of p.inside) c.visible = d < INSIDE_M * k;
      const near = d - p.radius * k < NEAR_PASS_M * (p.near ? 1.1 : 0.9);
      // (The two passes have different lights, so different shaders. It changes over once those are there: a friend's playne
      // coming near had all of its shaders built again in that one picture, tools/smoke-budget.cjs, 2 Jan 2027.)
      if (near !== p.near && this.builtFor(p, near)) {
        p.near = near;
        (near ? this.nearScene : this.scene).add(o);
      }
      if (near && o.visible) gap = Math.min(gap, d - p.radius * k);
    }
    // The close pass starts a third of the way to the nearest thing in it. Always starting 5 cm
    // away (right for a cockpit) left too little depth precision for a playne 20 m off: thin
    // paint and seams flickered in and out of the skin, and the Cessna's callsign seen from
    // behind broke up into specks (22 Dec).
    this.nearCam.near = Math.max(this.nearWanted, Math.min(5, gap * 0.33));
    this.nearCam.updateProjectionMatrix();
    // The player's playne (the nearest big model in the close pass): its shadow.
    let focus: Vector3 | null = null;
    let focusR = 0;
    let best = Infinity;
    for (const p of this.placed) {
      if (!p.near || p.radius < 2.5 || !p.obj.visible) continue;
      _v.setFromMatrixPosition(p.matrix);
      const d = _v.distanceToSquared(cam.position);
      if (d < best) {
        best = d;
        focus = this.focus.copy(_v);
        focusR = p.radius;
      }
    }
    this.shadow.update(focus, focusR, this.sky.sunDirection);
    // Sky reflections for the close pass (they replace its sky-light probe).
    if (this.sky.ready && this.reflections.update(cam.position, this.sky.sunDirection, performance.now() / 1000)) {
      note("sky light");
      this.nearScene.environment = this.reflections.texture;
    }
    this.nearProbe.intensity = this.nearScene.environment ? 0 : this.sky.skyLight.intensity;
    if (this.volumetric) {
      this.cloudLook();
      const want = cloudPrefs.on && cloudPrefs.style !== "painted" && this._tier !== "low" && gfxOn("cumulus");
      if (want !== this.volumetric.wanted) this.volumetric.on = want;
      this.volumetric.update(this.sky.sunDirection);
      // A new place (a new flight, a respawn: the camera jumped more than 5 km), or back from
      // behind the menus: the clouds start their memory of earlier frames afresh, so nothing
      // stuck in it carries over (owner, 20 Dec: the sky went black at Boulder and stayed black
      // on every flight after).
      // (Since 23 Dec from 300 m: their memory now fades slowly, and a jump left blocks of old cloud
      // in the sky. A jet does 4 m a frame, 75 m in a long hitch.)
      if (this.historyStale || this.lastCamPos.distanceToSquared(cam.position) > 300 * 300) this.volumetric.resetHistory(this.renderer);
    }
    // Same moments: the map is loading for a while, so slow frames then don't step the look down.
    if (this.historyStale || this.lastCamPos.distanceToSquared(cam.position) > 5000 * 5000) {
      this.tierWatch.hold();
      this.resGov.hold(performance.now(), 10_000);
    }
    this.historyStale = false;
    this.lastCamPos.copy(cam.position);
    // Glow only for things several times brighter than white paint facing the sun (sun glints, lights). Not
    // the ground's brightness: a low winter sun lights the ground weakly, and then the whole
    // playne glowed when flying towards the sun.
    this.sky.groundRadiance(this.sky.sunDirection, _glow);
    const lum = 0.2126 * _glow.x + 0.7152 * _glow.y + 0.0722 * _glow.z;
    // (Floors for dusk and night, when the sun gives almost nothing: the lights still glow.)
    this.bloom.luminanceMaterial.threshold = Math.max(0.3, lum * 3);
    (this.cap.uniforms.get("uMax") as Uniform<number>).value = Math.max(1.5, lum * 5);
    // The sun's disc in the sky, dimmed as the sun gets low: from 6 degrees up (no limit) to
    // under 3.6 degrees (Sunset sits at 3), where it's held to about one and a half times a
    // sunlit white wall, a soft disc with no glare (owner, 20 Dec: "the moon seems bright to
    // look at"; the game draws no moon, and at Sunset the low sun is the bright disc). Only the
    // disc: the sunlight on the map and the playne is unchanged.
    // (The Moon at Night and with the real clock: Day and Sunset are moments picked for their light.)
    this.sky.setMoon(this.timeOfDay === "now" || this.timeOfDay === "night" ? this.date : null, cam.position, night);
    this.sky.setSunDiscMax(Math.max(1e-4, lum * 1.5) * Math.pow(1e6, Math.max(0, 1 - night / 0.3)));
    for (const b of this.billboardSets) b.frame(cam);
    this.updateLabels(cam);
    for (const cb of this.beforeDraw) cb();

    this.renderer.info.reset();
    this.composer.render();
  }

  private updateLabels(cam: PerspectiveCamera): void {
    const { w, h } = this.box;
    // Where each label goes (no page writes yet).
    const shown: HtmlLabel[] = [];
    for (const set of this.labelSets) {
      for (const l of set.items) {
        const o = l.o;
        _v.set(l.position.x, l.position.y, l.position.z);
        const d = _v.distanceTo(cam.position);
        _v.applyMatrix4(cam.matrixWorldInverse);
        l.visible = l.show && d <= o.maxDistance && _v.z < 0;
        if (!l.visible) continue;
        _v.applyMatrix4(cam.projectionMatrix);
        const t = Math.min(1, Math.max(0, (d - 200) / (40000 - 200)));
        l.scale = o.scaleNear + (o.scaleFar - o.scaleNear) * t;
        l.sx = ((_v.x + 1) / 2) * w;
        l.sy = ((1 - _v.y) / 2) * h - o.liftPx;
        // Fades out over the last quarter of its range.
        l.alpha = Math.min(1, (o.maxDistance - d) / (o.maxDistance * 0.25));
        l.dist = d;
        shown.push(l);
      }
    }
    // Labels with a priority (place names) don't overlap: the more important one wins, then
    // the nearer one. Sizes are measured once per text.
    const ranked = shown.filter((l) => l.o.priority !== undefined);
    if (ranked.length > 1) {
      for (const l of ranked) if (l.w < 0) l.measure();
      ranked.sort((a, b) => b.o.priority! - a.o.priority! || a.dist - b.dist);
      const taken: number[] = [];
      for (const l of ranked) {
        const hw = (l.w * l.scale) / 2 + 4;
        const x0 = l.sx - hw, x1 = l.sx + hw, y0 = l.sy - l.h * l.scale - 2, y1 = l.sy + 2;
        let clear = true;
        for (let i = 0; i < taken.length && clear; i += 4) {
          if (x0 < taken[i + 2] && x1 > taken[i] && y0 < taken[i + 3] && y1 > taken[i + 1]) clear = false;
        }
        if (clear) taken.push(x0, y0, x1, y1);
        else l.visible = false;
      }
    }
    // Page writes, only where something changed.
    for (const set of this.labelSets) for (const l of set.items) l.write();
  }

  // ------------------------------------------------------------ Engine

  async loadModel(url: string, o: ModelOptions = {}): Promise<EngineModel> {
    let from: Placed["from"] = url;
    if (url.startsWith("blob:")) {
      // Avatars come from one-off blob addresses: used once, not kept (but its file is, in case
      // its pictures must be read again).
      from = fetch(url).then((r) => r.blob());
      from.catch(() => {});
      const obj = (await this.loader.loadAsync(url)).scene;
      sendOnce(obj);
      return this.whenBuilt(this.place(obj, url, from, o));
    }
    return this.whenBuilt(await this.files.take(url, (file) => this.place(cloneSkinned(file), url, from, o)));
  }
  /** Not drawn before its shaders are there. */
  private async whenBuilt(m: ThreeModel): Promise<ThreeModel> {
    const obj = m.placed.obj;
    obj.visible = false;
    await this.prebuild(obj);
    await this.sendPictures(obj);
    this.drawOnce(obj);
    // (Made for the close pass, so it starts there, also when it is far away: see builtFor.)
    m.placed.builtNear = m.placed.near = true;
    if (this.placed.has(m.placed)) this.nearScene.add(obj);
    obj.visible = true;
    return m;
  }

  /** Its pictures to the chip, one at a time with a frame in between: all together (26 MB) they held up the frame a friend's playne came in. */
  private async sendPictures(obj: Object3D): Promise<void> {
    const pics = new Set<Texture>();
    obj.traverse((o) => {
      const m = (o as Mesh).material;
      for (const mat of m ? (Array.isArray(m) ? m : [m]) : []) for (const v of Object.values(mat)) if ((v as Texture | null)?.isTexture && (v as Texture).image) pics.add(v as Texture);
    });
    for (const t of pics) {
      if (this.destroyed || this.renderer.getContext().isContextLost()) return;
      if ((this.renderer.properties.get(t) as { __webglTexture?: unknown }).__webglTexture) continue;
      this.renderer.initTexture(t);
      await new Promise((q) => setTimeout(q, 20)); // (not a frame callback: a page in the background gets none)
    }
  }

  /** Whether the shaders for the close pass (or the world's) are there; if not, they are made, and it's true a moment later. */
  private builtFor(p: Placed, near: boolean): boolean {
    const has = near ? "builtNear" : "builtFar";
    if (p[has]) return true;
    // (Hidden, or still loading: nothing is drawn with them yet.)
    if (!p.obj.visible) return true;
    if (!p.building) {
      p.building = true;
      const scene = near ? this.nearScene : this.scene;
      // (What no light falls on, like the cockpit's screens, keeps its one shader in both passes. Given a second, three.js
      // would use that one at once, without looking: first drawn in a picture that is shown.)
      const unlit: [Mesh, Mesh["material"]][] = [];
      p.obj.traverse((o) => {
        const m = o as Mesh;
        if (m.isMesh && (m.material as MeshBasicMaterial).isMeshBasicMaterial) unlit.push([m, m.material]), ((m as { material?: unknown }).material = undefined);
      });
      const done = this.prebuild(p.obj, scene); // (it looks at the materials before it returns)
      for (const [m, mat] of unlit) m.material = mat;
      void done.then(() => {
        p.building = false;
        p[has] = true;
        if (this.placed.has(p)) this.drawOnce(p.obj, scene);
      });
    }
    return false;
  }

  /**
   * Draws `obj` for real, into one dot of the picture that is wiped anyway. A shader that is ready isn't all an iPad needs:
   * its chip finishes the job at the first picture drawn with it, for that very mix of shader, shape, blending and target,
   * and everything waits. So the pilot and the smoke get that first picture behind the loading screen.
   */
  private drawOnce(obj: Object3D, scene: Scene = this.nearScene): void {
    const r = this.renderer;
    if (this.destroyed || r.getContext().isContextLost()) return;
    const cam = scene === this.scene ? this.cam : this.nearCam, home = obj.parent;
    const own = 30, t = this.composer.inputBuffer, was = r.getRenderTarget(), clear = r.autoClear, mask = cam.layers.mask, seen = obj.visible, moves = scene !== home && (home === this.scene || home === this.nearScene);
    const on: Object3D[] = [], hidden: Object3D[] = [];
    const add = (c: Object3D): void => {
      // (What is hidden now, like the cabin from far away, is drawn for the first time some day too.)
      if (!c.visible) (c.visible = true), hidden.push(c);
      if (c.layers.isEnabled(own)) return;
      c.layers.enable(own);
      on.push(c);
    };
    try {
      obj.traverse(add);
      // (The same lights, or it would be another shader.)
      scene.traverse((c) => (c as { isLight?: boolean }).isLight && add(c));
      if (moves) scene.add(obj);
      cam.layers.set(own);
      obj.visible = true;
      t.scissor.set(0, 0, 1, 1);
      t.scissorTest = true;
      r.autoClear = false;
      r.setRenderTarget(t);
      r.render(scene, cam);
    } finally {
      for (const c of on) c.layers.disable(own);
      for (const c of hidden) c.visible = false;
      if (moves) home!.add(obj);
      cam.layers.mask = mask;
      obj.visible = seen;
      t.scissorTest = false;
      t.scissor.set(0, 0, t.width, t.height);
      r.autoClear = clear;
      r.setRenderTarget(was);
      r.shadowMap.needsUpdate = true; // (that was the shadow of this one thing)
    }
  }

  private place(obj: Object3D, url: string, from: Placed["from"], o: ModelOptions): ThreeModel {
    obj.matrixAutoUpdate = false;
    obj.traverse((c) => {
      c.frustumCulled = false;
      const m = (c as Mesh).material as Material | undefined;
      // The callsign's picture: kept sharp seen almost edge-on (it is, from behind).
      const pic = (m as { map?: Texture | null } | undefined)?.map;
      if (pic && !url.startsWith("blob:")) pic.anisotropy = 8;
      if (m && !(m as Material).transparent) {
        c.castShadow = true;
        c.receiveShadow = this.shadow.selfShadow;
      }
    });
    obj.updateMatrixWorld(true);
    const radius = boundsRadius(obj);
    // Playnes: glowing dots on their navigation lights, strobes and beacon for dusk and night.
    if (!url.startsWith("blob:")) addPlayneLights(obj, this.playneLights);
    const inside: Object3D[] = [];
    if (!url.startsWith("blob:")) obj.traverse((c) => {
      const m = (c as Mesh).material as Material | undefined;
      if (m?.name === "cabin") inside.push(c);
    });
    const placed: Placed = { inside, obj, from, radius, minPx: o.minimumPixelSize ?? 0, maxScale: o.maximumScale ?? 1, matrix: new Matrix4(), near: false, oneOff: url.startsWith("blob:") };
    this.scene.add(obj);
    this.placed.add(placed);
    return new ThreeModel(this, placed, o.color, o.colorMix);
  }

  removeModel(p: Placed): void {
    p.obj.removeFromParent();
    this.placed.delete(p);
    // Free the shapes made just for this model: a one-off avatar's, and a playne's light dots.
    // Left behind, every flight added about 15 for good (22 Dec). A playne's own shapes are
    // shared with the copy kept for next time (this.files, tidied below), and materials keep their compiled
    // shaders ready for the next flight, so neither is freed here.
    p.obj.traverse((o) => {
      const m = o as Mesh;
      (o as Partial<SkinnedMesh>).skeleton?.dispose(); // each copy has its own (a small picture of its bones)
      if (m.geometry && (p.oneOff || (o as Points).isPoints)) m.geometry.dispose();
      if (!p.oneOff || !m.isMesh) return;
      for (const mat of Array.isArray(m.material) ? m.material : [m.material]) {
        for (const v of Object.values(mat)) if ((v as Texture | null)?.isTexture) (v as Texture).dispose();
      }
    });
    this.files.tidy();
  }

  points(): PointSet {
    const scene = this.scene;
    const items: EnginePoint[] = [];
    const rings: number[] = [];
    const geo = new BufferGeometry();
    const mat = new ShaderMaterial({
      vertexShader: POINT_VERT,
      fragmentShader: POINT_FRAG,
      uniforms: { uGain: { value: 1 }, uHalf: { value: 1 }, uSmall: { value: 1.6 } },
      transparent: true,
      blending: CustomBlending,
      blendSrc: OneFactor,
      blendDst: OneMinusSrcAlphaFactor,
    });
    const pts = new Points(geo, mat);
    pts.frustumCulled = false;
    pts.matrixAutoUpdate = false;
    scene.add(pts);
    let origin: Vector3 | null = null;
    const ratio = () => this.pixelRatio;
    // Rebuilt every frame: a handful of lights whose colours change.
    const bright = this.bright;
    const off = this.onPreUpdate(() => {
      // Lights glow: a few times brighter than the sunlit ground around them.
      mat.uniforms.uGain.value = Math.max(0.3, (bright.x + bright.y + bright.z) / 3) * 4;
      if (!pts.visible || !items.length) return;
      mat.uniforms.uHalf.value = this.drawingSize().height / 2;
      mat.uniforms.uSmall.value = 1.6 * ratio();
      if (!origin) {
        origin = v3(items[0].position);
        pts.matrix.makeTranslation(origin.x, origin.y, origin.z);
        pts.matrixWorldNeedsUpdate = true;
      }
      // Same buffers while the number of lights stays the same (only their values change).
      let pa = geo.getAttribute("position") as BufferAttribute | undefined;
      if (!pa || pa.count !== items.length) {
        const n = items.length;
        geo.setAttribute("position", new BufferAttribute(new Float32Array(n * 3), 3));
        geo.setAttribute("color", new BufferAttribute(new Float32Array(n * 3), 3));
        geo.setAttribute("size", new BufferAttribute(new Float32Array(n), 1));
        geo.setAttribute("ring", new BufferAttribute(new Float32Array(n), 1));
        pa = geo.getAttribute("position") as BufferAttribute;
      }
      const pos = pa.array as Float32Array;
      const col = (geo.getAttribute("color") as BufferAttribute).array as Float32Array;
      const size = (geo.getAttribute("size") as BufferAttribute).array as Float32Array;
      const ring = (geo.getAttribute("ring") as BufferAttribute).array as Float32Array;
      items.forEach((it, i) => {
        ring[i] = rings[i];
        pos[i * 3] = it.position.x - origin!.x;
        pos[i * 3 + 1] = it.position.y - origin!.y;
        pos[i * 3 + 2] = it.position.z - origin!.z;
        col[i * 3] = it.show ? it.color.red : 0;
        col[i * 3 + 1] = it.show ? it.color.green : 0;
        col[i * 3 + 2] = it.show ? it.color.blue : 0;
        size[i] = it.show ? (it.pixelSize + (rings[i] ? 4 : 0)) * ratio() : 0;
      });
      for (const k of ["position", "color", "size", "ring"]) (geo.getAttribute(k) as BufferAttribute).needsUpdate = true;
    });
    return {
      get show() {
        return pts.visible;
      },
      set show(v: boolean) {
        pts.visible = v;
      },
      add(o) {
        const it: EnginePoint = { position: o.position, color: o.color, pixelSize: o.pixelSize, show: true };
        items.push(it);
        rings.push(o.outlineWidth === 0 ? 0 : 1);
        return it;
      },
      destroy() {
        off();
        scene.remove(pts);
        geo.dispose();
        mat.dispose();
      },
    };
  }

  glowLine(color: CColor, width: number): GlowLine {
    const scene = this.scene;
    const mat = new LineMaterial({ color: new Color().setRGB(color.red, color.green, color.blue, SRGBColorSpace), linewidth: width * 0.6, transparent: true, opacity: color.alpha, worldUnits: false, depthWrite: false });
    let line: Line2 | null = null;
    const bright = this.bright;
    const off = this.onPreUpdate(() => {
      // Glowing: brighter than the lit world around it.
      mat.color.setRGB(color.red, color.green, color.blue, SRGBColorSpace).multiplyScalar(Math.max(0.5, (bright.x + bright.y + bright.z) / 3) * 1.5);
      mat.resolution.set(this.canvas.width, this.canvas.height);
    });
    return {
      setPositions(p) {
        if (line) {
          scene.remove(line);
          line.geometry.dispose();
          line = null;
        }
        if (!p || p.length < 2) return;
        const o = v3(p[0]);
        const flat: number[] = [];
        for (const q of p) flat.push(q.x - o.x, q.y - o.y, q.z - o.z);
        const geo = new LineGeometry();
        geo.setPositions(flat);
        line = new Line2(geo, mat);
        line.position.copy(o);
        line.frustumCulled = false;
        scene.add(line);
      },
      destroy() {
        off();
        if (line) {
          scene.remove(line);
          line.geometry.dispose();
        }
        mat.dispose();
      },
    };
  }

  smoke(): SmokeTrail {
    return new Smoke(this.nearScene, this.bright, (mesh) => this.prebuild(mesh).then(() => this.drawOnce(mesh)));
  }

  labels(): LabelSet {
    return new HtmlLabels(this);
  }

  flatShapes(parts: { positions: CCartesian3[]; color: CColor }[], pull: number): FlatShapes {
    if (!parts.length) return { ready: true, destroy() {} };
    const o = v3(parts[0].positions[0]);
    const pos: number[] = [];
    const col: number[] = [];
    const c = new Color();
    for (const p of parts) {
      c.setRGB(p.color.red, p.color.green, p.color.blue, SRGBColorSpace);
      const ring = p.positions;
      for (let i = 1; i + 1 < ring.length; i++) {
        for (const q of [ring[0], ring[i], ring[i + 1]]) {
          pos.push(q.x - o.x, q.y - o.y, q.z - o.z);
          col.push(c.r, c.g, c.b);
        }
      }
    }
    const geo = new BufferGeometry();
    geo.setAttribute("position", new Float32BufferAttribute(pos, 3));
    geo.setAttribute("color", new Float32BufferAttribute(col, 3));
    // Lit like the ground: tinted each frame by the light here.
    const mat = new MeshBasicMaterial({ vertexColors: true, side: DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 * pull, polygonOffsetUnits: -8 * pull });
    const mesh = new Mesh(geo, mat);
    mesh.position.copy(o);
    mesh.frustumCulled = false;
    this.scene.add(mesh);
    const bright = this.bright;
    const off = this.onPreUpdate(() => {
      mat.color.setRGB(bright.x, bright.y, bright.z).multiplyScalar(0.85);
    });
    return {
      ready: true,
      destroy: () => {
        off();
        this.scene.remove(mesh);
        geo.dispose();
        mat.dispose();
      },
    };
  }

  cloudLayer(): CloudLayer {
    // The sea of cloud tops at cruise (charter flights).
    if (TEST3) return new CloudSea(this.scene, this.bright, () => this.sky.sunDirection, () => cloudPrefs.on && gfxOn("cloudDeck"));
    return new CloudDeck3(this.scene, this.bright, () => cloudPrefs.on && gfxOn("cloudDeck"));
  }

  billboards(): BillboardSet {
    return new ThreeBillboards(this);
  }

  extrusions(items: Extrusion[]): ExtrusionSet {
    if (!items.length) return { show: true, destroy() {} };
    const first = items[0].ring[0];
    const o = ecefFromLLH(first.lat, first.lon, items[0].base);
    const pos: number[] = [];
    const nrm: number[] = [];
    const col: number[] = [];
    const c = new Color();
    const p = new Vector3();
    enuAxes(first.lat, first.lon, _e, _n, _u);
    const upN = _u.clone();
    for (const b of items) {
      c.setRGB(b.color.red, b.color.green, b.color.blue, SRGBColorSpace);
      const ring = b.ring.slice();
      if (ring.length > 3 && ring[0].lat === ring[ring.length - 1].lat && ring[0].lon === ring[ring.length - 1].lon) ring.pop();
      // Footprint in metres (east, north) around its first point, for triangulating the roof.
      const lat0 = ring[0].lat, lon0 = ring[0].lon;
      const kx = 111320 * Math.cos((lat0 * Math.PI) / 180);
      let flat = ring.map((q) => new Vector2((q.lon - lon0) * kx, (q.lat - lat0) * 111320));
      if (ShapeUtils.isClockWise(flat)) {
        flat = flat.reverse();
        ring.reverse();
      }
      const lo = ring.map((q) => ecefFromLLH(q.lat, q.lon, b.base, new Vector3()).sub(o));
      const hi = ring.map((q) => ecefFromLLH(q.lat, q.lon, b.top, new Vector3()).sub(o));
      const push = (v: Vector3, n: Vector3) => {
        pos.push(v.x, v.y, v.z);
        nrm.push(n.x, n.y, n.z);
        col.push(c.r, c.g, c.b);
      };
      // Walls (outward normals: the ring runs anticlockwise seen from above).
      for (let i = 0; i < ring.length; i++) {
        const j = (i + 1) % ring.length;
        const edge = p.subVectors(lo[j], lo[i]);
        const n = new Vector3().crossVectors(edge, upN).normalize();
        push(lo[i], n);
        push(lo[j], n);
        push(hi[j], n);
        push(lo[i], n);
        push(hi[j], n);
        push(hi[i], n);
      }
      // Roof.
      for (const t of ShapeUtils.triangulateShape(flat, [])) for (const k of t) push(hi[k], upN);
    }
    const geo = new BufferGeometry();
    geo.setAttribute("position", new Float32BufferAttribute(pos, 3));
    geo.setAttribute("normal", new Float32BufferAttribute(nrm, 3));
    geo.setAttribute("color", new Float32BufferAttribute(col, 3));
    const mat = new MeshLambertMaterial({ vertexColors: true });
    const mesh = new Mesh(geo, mat);
    mesh.position.copy(o);
    mesh.frustumCulled = false;
    this.scene.add(mesh);
    let show = true, built = false;
    mesh.visible = false;
    void this.prebuild(mesh, this.scene).then(() => {
      built = true;
      mesh.visible = show;
    });
    return {
      get show() {
        return show;
      },
      set show(v: boolean) {
        show = v;
        mesh.visible = v && built;
      },
      destroy: () => {
        this.scene.remove(mesh);
        geo.dispose();
        mat.dispose();
      },
    };
  }

  onPreUpdate(cb: () => void): () => void {
    this.pre.add(cb);
    return () => this.pre.delete(cb);
  }

  /** Called every frame once the camera is placed, just before drawing (map tiles). */
  onBeforeDraw(cb: () => void): () => void {
    this.beforeDraw.add(cb);
    return () => this.beforeDraw.delete(cb);
  }

  onPostRender(cb: () => void): () => void {
    this.post.add(cb);
    return () => this.post.delete(cb);
  }

  drawingSize(): { width: number; height: number } {
    // (What is drawn, not the canvas: it can be bigger, see tuning.sharpen.)
    return { width: this.composer.inputBuffer.width, height: this.composer.inputBuffer.height };
  }

  get rendering(): boolean {
    return this._rendering;
  }
  set rendering(v: boolean) {
    this._rendering = v;
    this.canvas.style.visibility = v ? "" : "hidden";
    this.labelLayer.style.display = v ? "" : "none";
    if (v) this.last = performance.now();
    else this.historyStale = true;
  }

  /** The view now, as a small picture (null if it can't be drawn). */
  still(): string | null {
    if (!this.ready || this.destroyed || this.renderer.getContext().isContextLost()) return null;
    try {
      this.render();
      return this.canvas.toDataURL("image/jpeg", 0.8);
    } catch {
      return null;
    }
  }

  /** Compile every material now (Safari compiles shaders slowly; mid-flight that's a hitch). */
  async warmUp(): Promise<void> {
    this.cam.updateMatrixWorld();
    this.warmShadow();
    await Promise.all([this.prebuild(this.scene, this.scene), this.prebuild(this.nearScene)]);
  }

  /**
   * Has the chip build the shaders `obj` needs before it is first drawn, beside the drawing. Whatever turns up in
   * flight goes through here and stays hidden until it's done: built at its first picture, everything stands still
   * meanwhile (owner, iPad, 2 Jan 2027: twice "total frame loss for about 2 seconds" in the stunt biplane; the pilot, the
   * smoke, the painted clouds and the haze were all built in flight). `scene`: the one it is drawn in (its lights count).
   * Never longer than 5 s: then it is built when drawn, as before.
   */
  async prebuild(obj: Object3D, scene: Scene = this.nearScene, toScreen = false): Promise<void> {
    if (this.destroyed || this.renderer.getContext().isContextLost()) return;
    const r = this.renderer, was = r.getRenderTarget();
    let done: Promise<unknown>;
    try {
      // (The screen and the picture buffers want different colours, so different shaders.)
      r.setRenderTarget(toScreen ? null : this.composer.inputBuffer);
      done = r.compileAsync(obj, scene === this.scene ? this.cam : this.nearCam, scene);
    } catch {
      return;
    } finally {
      r.setRenderTarget(was);
    }
    await Promise.race([done.catch(() => {}), new Promise((q) => setTimeout(q, 5000))]);
  }

  /** The shadow of a pilot (a body that bends) has a shader of its own, which only drawing one builds: a speck for the first few pictures. */
  private warmShadow(): void {
    const geo = new BufferGeometry();
    for (const [k, n] of [["position", 3], ["normal", 3], ["uv", 2]] as const) geo.setAttribute(k, new Float32BufferAttribute(new Float32Array(n * 3), n));
    geo.setAttribute("skinIndex", new BufferAttribute(new Uint16Array(12), 4));
    geo.setAttribute("skinWeight", new Float32BufferAttribute([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0], 4));
    const map = new DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
    map.needsUpdate = true;
    const mat = new MeshBasicMaterial({ map, colorWrite: false, depthWrite: false, side: DoubleSide });
    const speck = new SkinnedMesh(geo, mat), bone = new Bone();
    speck.add(bone);
    speck.bind(new Skeleton([bone]));
    speck.castShadow = true;
    speck.frustumCulled = false;
    this.nearScene.add(speck);
    let left = 3;
    const off = this.onPreUpdate(() => {
      if (left-- > 0) return;
      off();
      speck.removeFromParent();
      speck.skeleton.dispose();
      geo.dispose();
      map.dispose();
      mat.dispose();
    });
  }

  destroy(): void {
    this.destroyed = true;
    cancelAnimationFrame(this.raf);
    removeEventListener("resize", this.pageResized);
    this.boxWatch.disconnect();
    this.volumetric?.dispose();
    this.composer.dispose();
    this.renderer.dispose();
    this.sky.dispose();
    // Give the graphics memory back now; left to itself, Safari may keep it for minutes.
    this.renderer.forceContextLoss();
    this.canvas.remove();
    this.labelLayer.remove();
  }
}

const _llh = { lat: 0, lon: 0, height: 0 };

/** Give a model the pictures of a fresh copy of the same file (same meshes, in the same order). */
function swapPictures(old: Object3D, fresh: Object3D): void {
  const mats = (o: Object3D): Record<string, unknown>[] => {
    const l: Record<string, unknown>[] = [];
    o.traverse((c) => {
      const m = c as Mesh;
      if (m.isMesh) l.push(...((Array.isArray(m.material) ? m.material : [m.material]) as unknown as Record<string, unknown>[]));
    });
    return l;
  };
  const a = mats(old), b = mats(fresh);
  if (a.length !== b.length) return;
  a.forEach((m, i) => {
    for (const k of Object.keys(m)) {
      const was = m[k] as Texture | null, now = b[i][k] as Texture | null | undefined;
      if (!was?.isTexture || !now?.isTexture) continue;
      now.anisotropy = was.anisotropy;
      m[k] = now;
    }
  });
}

function boundsRadius(o: Object3D): number {
  let r = 1;
  const p = new Vector3();
  o.traverse((c) => {
    const m = c as Mesh;
    if (!m.isMesh || !m.geometry) return;
    m.geometry.computeBoundingSphere();
    const s = m.geometry.boundingSphere;
    if (!s) return;
    p.copy(s.center).applyMatrix4(m.matrixWorld);
    r = Math.max(r, p.length() + s.radius);
  });
  return r;
}

/**
 * Free Flight's Night (owner, 26 Dec 2026: "need to add Night as an option in free flight"): a moment (UTC ms) of the night
 * nearest to today's full Moon, quite dark, with the Moon 10 degrees up in the east. (The view behind the playne reaches
 * about 19 degrees above the horizon: at 45, the real one over Seattle was off the top of the screen; owner, 26 Dec.)
 */
function moonlitNight(lat: number, lon: number): number {
  const up = new Vector3(), s = new Vector3(), m = new Vector3(), at = new Vector3(), d = new Date();
  enuAxes(lat, lon, new Vector3(), new Vector3(), up);
  at.copy(up).multiplyScalar(6_371_000);
  const deg = (x: number) => (Math.asin(Math.max(-1, Math.min(1, x))) * 180) / Math.PI;
  const look = (t: number) => { d.setTime(t); getSunDirectionECEF(d, s); getMoonDirectionECEF(d, m, at); };
  const H = 3600_000, now = Date.now();
  let full = now, best = 2;
  for (let t = now - 15 * 24 * H; t <= now + 15 * 24 * H; t += 6 * H) { look(t); const c = s.dot(m); if (c < best) [best, full] = [c, t]; }
  // A day or two after full it rises when the sky is already dark. From noon here on each day: the moment it comes
  // up past 10 degrees, if that's in the dark; else the darkest moment with it up.
  const noon = full - (((full / H + lon / 15 - 12) % 24) + 24) % 24 * H;
  let t0 = noon + 12 * H, low = Infinity;
  for (let day = 0; day < 4; day++) {
    for (let t = noon + day * 24 * H, was = 90; t < noon + (day + 1) * 24 * H; t += 600_000) {
      look(t);
      const sun = deg(s.dot(up)), moon = deg(m.dot(up));
      if (sun < -14 && moon >= 10 && was < 10) return t;
      if (moon > 8 && sun < low) [low, t0] = [sun, t];
      was = moon;
    }
  }
  return t0;
}

/**
 * Today's evening time (UTC ms) when the sun stands `elevDeg` above the horizon at lat/lon.
 * Steps through the day in 10-minute steps, then narrows it down.
 */
function sunsetTime(lat: number, lon: number, elevDeg: number): number {
  const up = new Vector3();
  enuAxes(lat, lon, new Vector3(), new Vector3(), up);
  const dir = new Vector3();
  const day = new Date();
  // Local noon (by longitude), so "this evening" is the one after it.
  const noon = Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate(), 12) - (lon / 15) * 3600_000;
  const elev = (t: number) => {
    getSunDirectionECEF(new Date(t), dir);
    return (Math.asin(Math.max(-1, Math.min(1, up.dot(dir)))) * 180) / Math.PI - elevDeg;
  };
  const step = 600_000;
  let a = noon;
  let ea = elev(a);
  for (let t = noon + step; t <= noon + 14 * 3600_000; t += step) {
    const e = elev(t);
    if (ea > 0 && e <= 0) {
      let lo = t - step;
      let hi = t;
      for (let i = 0; i < 12; i++) {
        const mid = (lo + hi) / 2;
        if (elev(mid) > 0) lo = mid;
        else hi = mid;
      }
      return (lo + hi) / 2;
    }
    a = t;
    ea = e;
  }
  // Polar day or night: keep midday.
  void a;
  return noon;
}

/**
 * The glow's first step picks out what's bright from the picture. In the merged finish that is
 * the picture before the cap (see capPass), so the same cap goes into that step: no glare 50
 * times brighter than white, and nothing that isn't a finite number.
 */
function capGlowInput(bloom: BloomEffect, uMax: Uniform): void {
  const m = bloom.luminanceMaterial as unknown as ShaderMaterial;
  const read = "vec4 texel=texture2D(inputBuffer,vUv);";
  if (!m.fragmentShader.includes(read)) {
    console.warn("glow: cap patch didn't apply");
    return;
  }
  m.uniforms.uMax = uMax;
  m.fragmentShader = m.fragmentShader
    .replace("varying vec2 vUv;", "uniform float uMax;varying vec2 vUv;")
    .replace(
      read,
      `${read}{ uvec3 gb = floatBitsToUint(texel.rgb) & 0x7f800000u; if (any(equal(gb, uvec3(0x7f800000u))) || !all(lessThan(abs(texel.rgb), vec3(1e20)))) texel = vec4(0.0); float gm = max(max(texel.r, texel.g), texel.b); if (gm > uMax) texel.rgb *= uMax / gm; }`,
    );
  m.needsUpdate = true;
}

let smallColourOk: boolean | null = null;
/** Can this graphics chip draw into the 11+11+10 bit format? (Tried once.) */
function canDrawSmallColour(renderer: WebGLRenderer): boolean {
  if (smallColourOk !== null) return smallColourOk;
  const gl = renderer.getContext() as WebGL2RenderingContext;
  gl.getExtension("EXT_color_buffer_float");
  const tex = gl.createTexture(), fb = gl.createFramebuffer();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R11F_G11F_B10F, 4, 4);
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  smallColourOk = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
  gl.deleteFramebuffer(fb);
  gl.deleteTexture(tex);
  renderer.resetState();
  return smallColourOk;
}

/** The clouds' step, without its copy of the picture when `skipCopy` is on. */
class CloudPass extends EffectPass {
  skipCopy = false;
  override render(renderer: WebGLRenderer, inputBuffer: WebGLRenderTarget, outputBuffer: WebGLRenderTarget, dt?: number, stencil?: boolean): void {
    if (!this.skipCopy) return super.render(renderer, inputBuffer, outputBuffer, dt, stencil);
    for (const effect of (this as unknown as { effects: { update(r: WebGLRenderer, b: WebGLRenderTarget, dt?: number): void }[] }).effects) effect.update(renderer, inputBuffer, dt);
  }
}

/** Tells the graphics chip a buffer's depth won't be read again, so it needn't be written out. */
class ForgetDepthPass extends Pass {
  constructor(private which: "input" | "output") {
    super("ForgetDepthPass");
    this.needsSwap = false;
  }
  override render(renderer: WebGLRenderer, inputBuffer: WebGLRenderTarget, outputBuffer: WebGLRenderTarget): void {
    const gl = renderer.getContext() as WebGL2RenderingContext;
    renderer.setRenderTarget(this.which === "input" ? inputBuffer : outputBuffer);
    gl.invalidateFramebuffer(gl.FRAMEBUFFER, [gl.DEPTH_ATTACHMENT]);
  }
}
