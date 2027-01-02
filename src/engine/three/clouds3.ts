// Test2's clouds.
//
// - CloudDeck3: the sea of cloud tops seen from cruise (charter flights hide the ground and fly
//   above it), every tier. A big flat sheet (2,000 km across, so it reaches the horizon) at cloud-top height under the camera, with the same
//   procedural pattern as the Cesium game's deck (src/world/clouds.ts), scrolling to show speed,
//   lit like the ground and hazed by the atmosphere pass.
// - VolumetricClouds: real 3D clouds (@takram/three-clouds) on tablets and computers, in place
//   of the painted puffy clouds. Phones keep the painted ones (the governor and the look tiers
//   step down to them if frames get slow).

import { Color, Data3DTexture, DataTexture, LinearFilter, LinearMipMapLinearFilter, Matrix4, Mesh, NoColorSpace, PlaneGeometry, Quaternion, RedFormat, RepeatWrapping, ShaderMaterial, TextureLoader, Uniform, Vector2, Vector3, type PerspectiveCamera, type Scene, type Texture, type WebGLArrayRenderTarget, type WebGLRenderer, type WebGLRenderTarget } from "three";
import { CloudsEffect, CLOUD_SHAPE_DETAIL_TEXTURE_SIZE, CLOUD_SHAPE_TEXTURE_SIZE } from "@takram/three-clouds";
import { DataTextureLoader, parseUint8Array, STBNLoader } from "@takram/three-geospatial";
import type { AerialPerspectiveEffect, PrecomputedTextures } from "@takram/three-atmosphere";
import type { CloudLayer } from "../types.ts";
import { ecefFromLLH, enuAxes } from "../geo.ts";

const DECK_VERT = /* glsl */ `
varying vec2 vXY;
void main() {
  vXY = position.xy;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const DECK_FRAG = /* glsl */ `
uniform float uOpacity;
uniform vec2 uOffset;
uniform vec3 uLight;
uniform float uRadius;
varying vec2 vXY;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 5; i++) { v += a * noise(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; }
  return v;
}
void main() {
  vec2 xy = vXY + uOffset;
  float n = fbm(xy / 3200.0);
  float n2 = fbm(xy / 700.0 + 7.3);
  float puff = smoothstep(0.32, 0.78, n);
  // Puffs lit on top, darker in the gaps between them.
  float shade = 0.58 + 0.34 * puff + 0.16 * (n2 - 0.5);
  // Soft edge far out, beyond the horizon.
  float edge = 1.0 - smoothstep(uRadius * 0.85, uRadius, length(vXY));
  gl_FragColor = vec4(uLight * shade * vec3(1.0, 1.0, 1.03), uOpacity * edge);
}
`;

const _e = new Vector3();
const _n = new Vector3();
const _u = new Vector3();
const _q = new Quaternion();
const _x = new Vector3(1, 0, 0);

/** The cruise cloud deck (see the file comment). */
export class CloudDeck3 implements CloudLayer {
  private mesh: Mesh;
  private mat: ShaderMaterial;
  private offset = new Vector2();
  opacity = 0;

  constructor(
    private scene: Scene,
    private light: Vector3,
    private enabled: () => boolean,
  ) {
    // Out past the horizon from cruise height (about 340 km at 30,000 ft).
    const R = 1_000_000;
    this.mat = new ShaderMaterial({
      vertexShader: DECK_VERT,
      fragmentShader: DECK_FRAG,
      uniforms: { uOpacity: { value: 0 }, uOffset: { value: this.offset }, uLight: { value: new Vector3(1, 1, 1) }, uRadius: { value: R } },
      transparent: true,
      depthWrite: true,
    });
    this.mesh = new Mesh(new PlaneGeometry(2 * R, 2 * R, 1, 1), this.mat);
    this.mesh.matrixAutoUpdate = false;
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    scene.add(this.mesh);
  }

  update(cameraPos: { lat: number; lon: number; height: number }, cloudTopHeight: number, scrollEast: number, scrollNorth: number): void {
    const on = this.enabled() && this.opacity > 0.001 && cameraPos.height > cloudTopHeight;
    this.mesh.visible = on;
    if (!on) return;
    enuAxes(cameraPos.lat, cameraPos.lon, _e, _n, _u);
    // Plane x = east, y = north, normal = up; centred under the camera.
    const m = this.mesh.matrix;
    m.makeBasis(_e, _n, _u);
    _q.setFromRotationMatrix(m);
    m.compose(ecefFromLLH(cameraPos.lat, cameraPos.lon, cloudTopHeight), _q, _x.set(1, 1, 1));
    this.mesh.matrixWorldNeedsUpdate = true;
    this.offset.x += scrollEast;
    this.offset.y += scrollNorth;
    // Keep the offset small so float precision in the shader stays good.
    const wrap = 3200 * 64;
    if (Math.abs(this.offset.x) > wrap) this.offset.x %= wrap;
    if (Math.abs(this.offset.y) > wrap) this.offset.y %= wrap;
    this.mat.uniforms.uOpacity.value = this.opacity;
    // Lit like very pale ground (white would blow out after tone mapping).
    (this.mat.uniforms.uLight.value as Vector3).copy(this.light).multiplyScalar(0.62);
  }

  /** Hide it (the setting, or the deck isn't in use). */
  hide(): void {
    this.mesh.visible = false;
  }

  destroy(): void {
    this.scene.remove(this.mesh);
    this.mesh.geometry.dispose();
    this.mat.dispose();
  }
}

// ---------------------------------------------------------------- volumetric clouds

/** Cloud textures from our own site (public/clouds/), loaded once. */
async function loadCloudTextures(): Promise<{ weather: Texture; shape: Data3DTexture; detail: Data3DTexture; turbulence: Texture; stbn: Data3DTexture }> {
  const tex = (url: string) =>
    new TextureLoader().loadAsync(url).then((t) => {
      t.minFilter = LinearMipMapLinearFilter;
      t.magFilter = LinearFilter;
      t.wrapS = t.wrapT = RepeatWrapping;
      t.colorSpace = NoColorSpace;
      t.needsUpdate = true;
      return t;
    });
  const vol = (url: string, size: number) =>
    new DataTextureLoader(Data3DTexture, parseUint8Array, {
      width: size,
      height: size,
      depth: size,
      format: RedFormat,
      minFilter: LinearFilter,
      magFilter: LinearFilter,
      wrapS: RepeatWrapping,
      wrapT: RepeatWrapping,
      wrapR: RepeatWrapping,
      colorSpace: NoColorSpace,
    }).loadAsync(url) as Promise<Data3DTexture>;
  const [weather, shape, detail, turbulence, stbn] = await Promise.all([
    tex("./clouds/local_weather.png"),
    vol("./clouds/shape.bin", CLOUD_SHAPE_TEXTURE_SIZE),
    vol("./clouds/shape_detail.bin", CLOUD_SHAPE_DETAIL_TEXTURE_SIZE),
    tex("./clouds/turbulence.png"),
    new STBNLoader().loadAsync("./clouds/stbn.bin"),
  ]);
  return { weather, shape, detail, turbulence, stbn };
}

/**
 * GLSL: a value that isn't a finite number becomes 0. Tested on the number's bits (exponent all
 * ones = infinity or "not a number"): a comparison like abs(v) < 1e20 can be optimised away by a
 * graphics driver that assumes numbers are always finite (iPads' Metal), and then it lets the
 * bad value through.
 */
export const SAFE_GLSL = `
bool tBad(float v) { return (floatBitsToUint(v) & 0x7f800000u) == 0x7f800000u || abs(v) > 1e20; }
vec4 tSafe4(vec4 v) { return (tBad(v.x) || tBad(v.y) || tBad(v.z) || tBad(v.w)) ? vec4(0.0) : v; }
vec3 tSafe3(vec3 v) { return (tBad(v.x) || tBad(v.y) || tBad(v.z)) ? vec3(0.0) : v; }
float tSafe1(float v) { return tBad(v) ? 0.0 : v; }
vec4 tCloud(vec4 v) { v = tSafe4(v); return vec4(max(v.rgb, vec3(0.0)), clamp(v.a, 0.0, 1.0)); }
`;

/**
 * The clouds are worked out for one point in every 4x4 block per frame, a different one each
 * time, and the rest comes from memory. With nothing in memory yet (a new flight, a change of
 * drawing size) those single points stood out as a grid of dots over the clouds (seen 22 Dec).
 * So for the first 16 frames every point takes a smooth blend of the frame's points, averaged
 * over the frames so far; then the sharp points are eased in over the next 48. New sky coming in
 * at the edge of the screen starts from the same smooth blend, not from a square block.
 * (uSince: frames since the memory was emptied.) From then on: KEEP_GLSL.
 */
const SETTLE_GLSL = `  vec2 softUv = (gl_FragCoord.xy - jitterOffset) / (4.0 * vec2(textureSize(colorBuffer, 0)));
  vec4 soft = tCloud(texture(colorBuffer, softUv));
  if (uSince < 16.0) {
    vec2 oldUv = vUv - tMoved(softUv);
    bool known = uSince > 0.5 && oldUv.x >= 0.0 && oldUv.x <= 1.0 && oldUv.y >= 0.0 && oldUv.y <= 1.0;
    outputColor = known ? mix(tCloud(texture(colorHistoryBuffer, oldUv)), soft, 1.0 / (uSince + 1.0)) : soft;
    #ifdef SHADOW_LENGTH
    outputShadowLength = currentShadowLength.r;
    #endif // SHADOW_LENGTH
    return;
  }
  float fresh = 0.2 * min(1.0, (uSince - 15.0) / 48.0);

  if (false) {`;

/**
 * Once settled. Each frame's points are few and noisy, most of all along thin cloud edges, where one ray
 * finds a wisp and the next, a little further along, misses it. The library held every point to what this
 * frame's five nearest rays saw: all missed, and the wisp was gone; next frame it was back. The edges
 * flickered (owner, 23 Dec 2026: "distracting. It's been that way for a while"). Now the memory only
 * drifts that way (6% a frame at 60 a second, about a quarter of a second at any frame rate: driftFor), and a fresh point counts for a fifth (it was
 * half). Measured on the clouds' own picture, edge points that jump by more than a tenth from one frame
 * to the next: 1.5% -> 0.1%, and the edges are nearer to what a long still look gives (3.1 -> 1.4% off).
 * Where a hill or a tower is in front of the cloud, it goes at once, as before: no cloud trailing over it.
 * (Tried: the memory read with a sharper filter: more flicker in turns and no nearer to the still look.)
 *
 * Looking around quickly, that slow drift left the clouds smeared for most of a second (owner, 25 Dec
 * 2026). While the view swings, and for a third of a second after, the memory lets go sooner (uStir,
 * stirFor: not in the game's own turns, where the flicker would show). And see MOTION_GLSL and BLEND_GLSL.
 *
 * That still left boxes and upright streaks where new sky came in (owner, 26 Dec 2026: "still visible", looking round
 * as the avatar): each new point had one single ray to go by. So for its first 16 frames in the picture (counted back
 * along the way it came: `age`) a point is the running average of the smooth blend, as after a restart (SETTLE_GLSL);
 * and while the view swings the memory is read with a sharper filter, or it gets blurrier with every frame. Measured
 * right after half a second's quick turn: 8.5% of the points clearly wrong -> 7.5%, and none of it boxes.
 */
const KEEP_GLSL = `  bool covered = currentColor.a <= 0.0 && texelFetch(depthVelocityBuffer, lowResCoord, 0).r > -40000.0;
  vec4 kept = mix(historyColor, clippedColor, covered ? 1.0 : max(uDrift, 0.15 * uStir));
  outputColor = currentFrame ? mix(kept, currentColor, covered ? 1.0 : mix(fresh, 0.5, uStir)) : kept;
  vec2 tEdge = vec2(velocity.x > 0.0 ? vUv.x : 1.0 - vUv.x, velocity.y > 0.0 ? vUv.y : 1.0 - vUv.y) / max(abs(velocity), vec2(1e-7));
  float age = floor(min(tEdge.x, tEdge.y));
  if (age < 16.0 && !covered) outputColor = mix(historyColor, soft, 1.0 / (age + 1.0));`;

/**
 * Where each point was in the last frame, exactly. The library takes it from one of the nine points round it (the nearest
 * to the camera), worked out for that point's own place, up to 8 pixels away: turning, those move by different
 * amounts, and every frame's memory is made from the last one's. A turn moves every point by an
 * amount known exactly from the two views (uTurn: this view's point to the last view's, far away), so that is
 * worked out for the point itself, and only the rest (how far the camera moved, small for a cloud) is borrowed.
 *
 * In open sky all nine are "infinitely" far (the distance overflows its 16 bits), and nearer-than never picked one: the
 * library's answer, and at first ours, was no movement at all. So beside every cloud the old picture stood still
 * on the screen while the view moved, and hung over the clouds as streaks (owner's photo, 26 Dec 2026, looking
 * up; the cause under all the smears before). There it is the turn alone.
 */
const MOTION_GLSL = `
uniform mat4 uTurn;
vec2 tWas(vec2 uv) { vec4 p = uTurn * vec4(uv * 2.0 - 1.0, 1.0, 1.0); return p.xy / p.w * 0.5 + 0.5; }
`;

/**
 * The rest of the movement (the camera's own, not its turning) was borrowed from the nearest of nine points, so it
 * was the same over squares of 4 x 4, and along the edge of a near cloud in front of a far one each square went with
 * one or the other. Flying fast just under the clouds, the squares stood still on the screen while the edge moved over
 * them: the undersides hopped about, square by square (owner's film, 29 Dec 2026: "the clouds kind of bounce").
 * Now each point says how much it moved beyond the turn (RAY_GLSL), and a point of the picture takes a smooth blend of
 * the nine rays round it, by how near they are to it and to the camera. Points with no cloud (hills, open sky) say
 * so with a distance below zero and lend nothing: a hill's movement is no use to the cloud behind it.
 */
const BLEND_GLSL = `${MOTION_GLSL}
vec2 tMoved(vec2 at) {
  vec2 c = at * vec2(textureSize(depthVelocityBuffer, 0)) - 0.5, n = floor(c + 0.5), f = c - n;
  vec2 a = 0.5 * (0.5 - f) * (0.5 - f), b = 0.75 - f * f, d = 0.5 * (0.5 + f) * (0.5 + f);
  ivec2 last = textureSize(depthVelocityBuffer, 0) - 1;
  vec3 sum = vec3(0.0);
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec3 q = texelFetch(depthVelocityBuffer, clamp(ivec2(n) + ivec2(x, y), ivec2(0), last), 0).rgb;
    if (q.r > 0.0) sum += vec3(q.gb, 1.0) * ((x < 0 ? a.x : x > 0 ? d.x : b.x) * (y < 0 ? a.y : y > 0 ? d.y : b.y) + 1e-4) * (1000.0 / max(q.r, 10.0));
  }
  return vUv - tWas(vUv) + (sum.z > 0.0 ? sum.xy / sum.z : vec2(0.0));
}
`;
const RAY_GLSL = `outputColor = tCloud(color);
  vec2 tAt = vUv + temporalJitter;
  outputDepthVelocity = tSafe3(hitClouds ? vec3(depthVelocity.r, depthVelocity.gb - (tAt - tWas(tAt))) : vec3(-min(depthVelocity.r, 60000.0), 0.0, 0.0));`;

/**
 * (tCloud, 20 Dec: also held to what a cloud can be, light 0 or more and cover 0 to 1. The
 * owner's daytime sky showed black between the clouds: the atmosphere pass draws the sky
 * behind a cloud pixel as sky x (1 - cover) + cloud light, so a cover over 1 with no light
 * turns clear sky black, and the clouds' memory of earlier frames kept it.)
 *
 * On the photo map a few rays come back as "not a number" (seen in the container; the cause is
 * somewhere in the library's ray march). The clouds keep a history for smoothing, so one bad
 * pixel spread through it, and the glow pass spread it across the screen: a black picture.
 * Clean the march's and the smoothing's outputs.
 */
function guardAgainstNaN(fx: CloudsEffect): void {
  // (`before`: the helpers go in front of the first function that uses them.)
  const patch = (m: { fragmentShader: string; needsUpdate: boolean }, edits: [string, string][], before = "void main()") => {
    let f = m.fragmentShader;
    const i = before === "void main()" ? f.lastIndexOf(before) : f.indexOf(before);
    if (i < 0) {
      console.warn("clouds: shader patch didn't apply", before);
      return;
    }
    f = f.slice(0, i) + SAFE_GLSL + f.slice(i);
    for (const [a, b] of edits) {
      if (!f.includes(a)) {
        console.warn("clouds: shader patch didn't apply", a);
        continue;
      }
      f = f.replace(a, b);
    }
    m.fragmentShader = f;
    m.needsUpdate = true;
  };
  const cp = fx.cloudsPass as unknown as { currentMaterial: { fragmentShader: string; needsUpdate: boolean }; resolveMaterial: { fragmentShader: string; needsUpdate: boolean } };
  patch(cp.currentMaterial, [
    [
      "outputColor = color;\n  outputDepthVelocity = depthVelocity;",
      RAY_GLSL,
    ],
    ["uniform vec2 temporalJitter;", "uniform vec2 temporalJitter;" + MOTION_GLSL],
    ["outputShadowLength = shadowLength * METER_TO_LENGTH_UNIT;", "outputShadowLength = tSafe1(shadowLength * METER_TO_LENGTH_UNIT);"],
  ]);
  patch(cp.resolveMaterial, [
    ["void temporalUpscale(", BLEND_GLSL + "void temporalUpscale("],
    ["vec4 depthVelocity = getClosestFragment(lowResCoord);\n  vec2 velocity = depthVelocity.gb;", "vec2 velocity = tMoved((gl_FragCoord.xy - jitterOffset) / (4.0 * vec2(textureSize(colorBuffer, 0))));"],
    ["uniform vec2 jitterOffset;", "uniform vec2 jitterOffset;\nuniform float uSince;\nuniform float uDrift;\nuniform float uStir;"],
    ["vec4 historyColor = texture(colorHistoryBuffer, prevUv);", "vec4 historyColor = uStir > 0.01 ? mix(texture(colorHistoryBuffer, prevUv), tCloud(textureCatmullRom(colorHistoryBuffer, prevUv)), uStir) : texture(colorHistoryBuffer, prevUv);"],
    ["  if (currentFrame) {", SETTLE_GLSL],
    ["  outputColor = clippedColor;", KEEP_GLSL],
    // (What this frame's rays saw, looked up where they really went: they go through another point of each 4 x 4 square every frame.)
    ["varianceClipping(colorBuffer, vUv, currentColor, historyColor, varianceGamma)", "varianceClipping(colorBuffer, softUv, soft, historyColor, varianceGamma)"],
    [
      "    outputColor = currentColor;\n    #ifdef SHADOW_LENGTH\n    outputShadowLength = currentShadowLength.r;\n    #endif // SHADOW_LENGTH\n    return; // Rejection",
      "    outputColor = soft;\n    #ifdef SHADOW_LENGTH\n    outputShadowLength = currentShadowLength.r;\n    #endif // SHADOW_LENGTH\n    return; // Rejection",
    ],
    [
      "temporalUpscale(coord, lowResCoord, currentFrame, outputColor, outputShadowLength);",
      "temporalUpscale(coord, lowResCoord, currentFrame, outputColor, outputShadowLength);\n  outputColor = tCloud(outputColor);\n  outputShadowLength = tSafe1(outputShadowLength);",
    ],
    [
      "temporalAntialiasing(coord, outputColor, outputShadowLength);",
      "temporalAntialiasing(coord, outputColor, outputShadowLength);\n  outputColor = tCloud(outputColor);\n  outputShadowLength = tSafe1(outputShadowLength);",
    ],
  ], "void temporalUpscale(");
  // The clouds' shadow maps (the clouds light themselves partly from them) keep a history of
  // their own, which nothing ever clears (not even a resize): one bad value there stayed for
  // good. The owner's sky went black after flying at Boulder, and stayed black on every flight
  // after that (20 Dec).
  const sp = fx.shadowPass as unknown as { currentMaterial: { fragmentShader: string; needsUpdate: boolean }; resolveMaterial: { fragmentShader: string; needsUpdate: boolean } };
  patch(sp.currentMaterial, [["outputColor = color;", "outputColor = tSafe4(color);"]], "void cascade(");
  patch(
    sp.resolveMaterial,
    [
      ["outputColor = current;\n    return;", "outputColor = tSafe4(current);\n    return;"],
      ["outputColor = mix(clippedHistory, current, temporalAlpha);", "outputColor = tSafe4(mix(clippedHistory, current, temporalAlpha));"],
    ],
    "void cascade(",
  );
}

/**
 * How much the view is being swung about, 0 to 1: from 25 degrees a second (a playne turns at 3 to 20) to full
 * at 60, then dying away over a third of a second, while each point gets its turn. `turned` in radians.
 */
export function stirFor(now: number, turned: number, dt: number): number {
  const t = dt || 1 / 60, rate = (turned / t) * (180 / Math.PI);
  return Math.max(0, Math.min(1, (rate - 25) / 35), now - t * 3);
}

/** How far the clouds' memory moves towards this frame's points in a frame that took `dt` seconds (see KEEP_GLSL). */
export function driftFor(dt: number): number {
  return 1 - Math.pow(1 - 0.06, Math.max(0.5, Math.min(120, (dt || 1 / 60) * 60)));
}

/** Clouds casting shadows on the ground and the playne (off: see the constructor). */
const CLOUD_SHADOWS = false;

/** What the haze lays over the picture while there are no 3D clouds: nothing (one clear point). */
const NO_CLOUDS = (() => {
  const map = new DataTexture(new Uint8Array(4), 1, 1);
  map.needsUpdate = true;
  return { map };
})();

/**
 * Real 3D clouds: a post-process that ray-marches the cloud layers and hands its result to the
 * atmosphere pass (which composites it with the haze). Fair-weather cumulus like the painted
 * ones: bases ~1,500 m, tops ~2,400 m, about a third of the sky.
 */
export class VolumetricClouds {
  readonly effect: CloudsEffect;
  ready = false;
  /** What the setting and the tier ask for (shown once the textures are in). */
  wanted = true;

  constructor(
    private renderer: WebGLRenderer,
    private camera: PerspectiveCamera,
    private aerial: AerialPerspectiveEffect,
    preset: "low" | "medium" | "high",
  ) {
    const fx = new CloudsEffect(camera);
    this.effect = fx;
    this.fullPreset = preset;
    fx.qualityPreset = preset;
    fx.temporalUpscale = true;
    fx.coverage = 0.32;
    // One layer of fair-weather cumulus, plus a thin high veil for depth.
    const layers = fx.cloudLayers;
    layers[0].set({ altitude: 1500, height: 900, densityScale: 0.2, shapeAmount: 1, shapeDetailAmount: 1, weatherExponent: 1, shapeAlteringBias: 0.35, coverageFilterWidth: 0.6 });
    layers[1].set({ altitude: 0, height: 0 });
    layers[2].set({ altitude: 7500, height: 500, densityScale: 0.003, shapeAmount: 0.4, shapeDetailAmount: 0, coverageFilterWidth: 0.5 });
    layers[3].set({ altitude: 0, height: 0 });
    fx.skipRendering = true; // the atmosphere pass composites them (see apply)
    this.aerial.overlay = NO_CLOUDS;
    this.overrides();
    // Lighter look: their shadow maps (which only light the clouds from inside, see
    // CLOUD_SHADOWS) are worked out every other frame; they're soft and change slowly.
    const sp = fx.shadowPass as unknown as { update: (r: WebGLRenderer, frame: number, dt: number) => void };
    const shadowUpdate = sp.update.bind(sp);
    let n = 0;
    let skip = false;
    // With `lighter`, a quarter of the points (see setLighter), every 8th frame or as soon as the
    // view has turned a few degrees (at most every other frame). Where the maps are placed stays
    // put in between, so each map keeps matching its place. (Every frame right after the clouds'
    // memory was emptied, while they build up.)
    const maps = fx.shadowMaps as unknown as { update: (...a: unknown[]) => void };
    const placeMaps = maps.update.bind(maps);
    const turnedFrom = new Quaternion();
    maps.update = (...a) => {
      const building = this.since.value < 16;
      const view = (a[0] as PerspectiveCamera).quaternion;
      n++;
      skip = !building && (this.freezeShadows || (this.light && this.lighter && n < (view.angleTo(turnedFrom) > 0.07 ? 2 : 8)));
      if (skip) return;
      if (this.lighter) n = 0;
      turnedFrom.copy(view);
      placeMaps(...a);
    };
    sp.update = (r, frame, dt) => {
      if (this.light && !this.lighter && !this.freezeShadows) skip = (n & 1) === 1;
      if (!skip) shadowUpdate(r, frame, dt);
    };
    guardAgainstNaN(fx);
    // Count the frames since the clouds' memory was emptied (see SETTLE_GLSL).
    const cp = fx.cloudsPass as unknown as { update: (r: WebGLRenderer, frame: number, dt: number) => void; setSize: (w: number, h: number) => void; width: number; height: number; currentMaterial: { uniforms: Record<string, Uniform<unknown>> }; resolveMaterial: { uniforms: Record<string, Uniform<unknown>> } };
    cp.resolveMaterial.uniforms.uSince = this.since;
    cp.resolveMaterial.uniforms.uDrift = this.drift;
    cp.resolveMaterial.uniforms.uStir = this.stir;
    cp.resolveMaterial.uniforms.uTurn = this.turn;
    cp.currentMaterial.uniforms.uTurn = this.turn;
    const lens = new Matrix4().copy(camera.projectionMatrix);
    const before = new Quaternion().copy(camera.quaternion);
    const cloudUpdate = cp.update.bind(cp);
    cp.update = (r, frame, dt) => {
      this.drift.value = driftFor(dt);
      this.stir.value = stirFor(this.stir.value, before.angleTo(camera.quaternion), dt);
      // (Ray of this view's point -> the world -> the last view's.)
      this.turn.value.copy(lens).multiply(_m.makeRotationFromQuaternion(before.invert().multiply(camera.quaternion))).multiply(camera.projectionMatrixInverse);
      lens.copy(camera.projectionMatrix);
      before.copy(camera.quaternion);
      cloudUpdate(r, frame, dt);
      this.since.value = Math.min(1000, this.since.value + 1);
    };
    const cloudSize = cp.setSize.bind(cp);
    cp.setSize = (w, h) => {
      // (Our own size: see `points`.)
      if (this.points) [w, h] = this.points;
      if (w === cp.width && h === cp.height) return;
      if (!this.keepPicture(w, h)) this.since.value = 0;
      cloudSize(w, h);
    };
  }

  /**
   * The size to draw the clouds' picture at. Before, it was a share of the map's own resolution, rounded to a hundredth, so
   * every step of the automatic resolution (Sharper and Sharpest) made it a few points bigger or smaller, and a new
   * size emptied the clouds' memory: they jumped a point or two and crept back over the next 15 frames, every few seconds
   * while frames were slow (owner, 29 Dec 2026 and again on 2 Jan 2027: "the clouds are still bouncing").
   */
  points: [number, number] | null = null;

  /** `points` changed. */
  sized(): void {
    if (this.points) (this.effect.cloudsPass as unknown as { setSize(w: number, h: number): void }).setSize(...this.points);
  }

  /** The clouds' picture so far, carried over to a new size (the chip's own stretched copy: no shader to build). */
  private keepPicture(w: number, h: number): boolean {
    const r = this.renderer, cp = this.effect.cloudsPass as unknown as { historyRenderTarget: WebGLRenderTarget; resolveMaterial: { uniforms: { colorHistoryBuffer: { value: unknown } } } };
    const old = cp.historyRenderTarget;
    if (this.since.value < 16 || old.width < 2 || old.textures.length !== 1) return false;
    const buffer = (rt: WebGLRenderTarget) => (r.properties.get(rt) as { __webglFramebuffer?: WebGLFramebuffer }).__webglFramebuffer;
    const from = buffer(old);
    if (!from) return false;
    const next = Object.assign(old.clone(), { shadowLength: null, depthVelocity: null });
    next.setSize(w, h);
    r.initRenderTarget(next);
    const to = buffer(next), gl = r.getContext() as WebGL2RenderingContext, before = r.getRenderTarget();
    if (!to) return next.dispose(), false;
    gl.disable(gl.SCISSOR_TEST);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, from);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, to);
    gl.blitFramebuffer(0, 0, old.width, old.height, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.LINEAR);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
    r.resetState();
    r.setRenderTarget(before);
    old.dispose();
    cp.historyRenderTarget = next;
    cp.resolveMaterial.uniforms.colorHistoryBuffer.value = next.texture;
    return true;
  }

  /** Frames drawn since the clouds' memory was emptied. */
  private readonly since = new Uniform(0);
  private readonly drift = new Uniform(0.06);
  private readonly stir = new Uniform(0);
  private readonly turn = new Uniform(new Matrix4());

  private readonly fullPreset: "low" | "medium" | "high";
  /** The lighter look (owner, 22 Dec: on the iPad the 3D clouds cost ~7 ms of a 25 ms frame). */
  light = false;
  /** Tuning: smaller inner shadow maps (see setLighter). */
  private lighter = false;
  /** The speed test: don't work the inner shadow maps out at all. */
  freezeShadows = false;

  /**
   * Lighter or full detail. Lighter: the "low" settings (shorter, coarser march through the
   * cloud, none towards the ground, two shadow slices at 256), with a few things put back so
   * they still look like solid cumulus (below); the
   * engine also draws them at fewer points (cloudPointScale) and the shadow maps every other
   * frame (above). Full: the preset picked from the look tier, as before.
   */
  setLight(light: boolean): void {
    if (light === this.light) return;
    this.light = light;
    this.effect.qualityPreset = light ? "low" : this.fullPreset;
    if (light) {
      // Keep the small puffs on the edges, march on through thick cloud (the "low" preset stops
      // once 90% of the light is blocked, which left them pale and see-through) and take two
      // steps towards the sun for their shading.
      this.effect.shapeDetail = true;
      this.effect.clouds.minTransmittance = 1e-2;
      this.effect.clouds.maxIterationCountToSun = 2;
    }
    this.overrides();
  }

  /**
   * The clouds' inner shadow maps at 128 points a side instead of 256 (tuning.lightClouds). Two
   * maps of 256 x 256 every other frame were about 65,000 rays a frame, against some 20,000 for
   * the clouds you see: most of the work, for soft shading inside the clouds. A smaller map every
   * other frame saved only 0.9 of the 2.6 ms on the owner's iPad (22 Dec), so now also rarely.
   */
  setLighter(on: boolean): void {
    if (on === this.lighter) return;
    this.lighter = on;
    this.overrides();
    this.since.value = 0;
  }

  /** Our choices on top of any quality preset (a preset sets these back otherwise). */
  private overrides(): void {
    const fx = this.effect;
    // No cloud shadows for now (owner, 18 Dec: they darkened the playne and everything under a
    // cloud, and shimmered "like a rave"), and so no light shafts either (they're made from the
    // same shadow). The clouds themselves are unchanged.
    fx.lightShafts = false;
    // No haze of the clouds' own (owner, 20 Dec: "the sky seems a good bit darker now, even in
    // daytime flights", once the iPad was back on the full look with these clouds). It's a rough
    // stand-in layer that soaks up about a third of the light it covers (absorption 0.5 against
    // scattering 0.9) and is thickest at the ground, so it laid a dimmer grey over the lower sky
    // and the map. The atmosphere pass already draws the real haze; this one was extra.
    fx.haze = false;
    // The clouds light themselves partly from their shadow maps, which cover the view out to
    // the camera's far plane. The game moves that plane with the height every frame (60 km on
    // the ground, ~250 km at the cloud deck), so the maps' slices kept shifting and the clouds'
    // brightness with them. A fixed reach keeps the slices still (the camera's far plane never
    // comes nearer than 60 km).
    fx.shadow.maxFar = 60_000;
    if (this.light) fx.shadow.mapSize.setScalar(this.lighter ? 128 : 256);
  }

  /** `prebuild`: has the chip build a step's shader beside the drawing (the clouds' is the longest of all). */
  async load(tables: PrecomputedTextures, prebuild: (pass: unknown) => Promise<void>): Promise<void> {
    const t = await loadCloudTextures();
    const fx = this.effect;
    fx.localWeatherTexture = t.weather;
    fx.shapeTexture = t.shape;
    fx.shapeDetailTexture = t.detail;
    fx.turbulenceTexture = t.turbulence;
    fx.stbnTexture = t.stbn;
    this.setTables(tables);
    const c = fx.cloudsPass, s = fx.shadowPass;
    // (As they will be drawn: these usually come with the first picture, and each makes another shader.)
    const { width, height } = fx.shadow.mapSize, slices = fx.shadow.cascadeCount;
    s.setSize(width, height, slices);
    c.setShadowSize(width, height, slices);
    c.copyCameraSettings(this.camera);
    if (c.currentMaterial.uniforms.powderScale.value > 0) c.currentMaterial.defines.POWDER = "1";
    await Promise.all([c.currentPass, c.resolvePass, s.currentPass, s.resolvePass].map(prebuild));
    this.ready = true;
    this.apply();
  }

  /** The sky's lookup tables (again after a graphics reset, when they're loaded afresh). */
  setTables(tables: PrecomputedTextures): void {
    const fx = this.effect;
    fx.irradianceTexture = tables.irradianceTexture;
    fx.scatteringTexture = tables.scatteringTexture;
    fx.transmittanceTexture = tables.transmittanceTexture;
    fx.singleMieScatteringTexture = tables.singleMieScatteringTexture ?? null;
    fx.higherOrderScatteringTexture = tables.higherOrderScatteringTexture ?? null;
  }

  /** The "Clouds" setting, and the look tier (off on low). */
  set on(v: boolean) {
    this.wanted = v;
    this.apply();
  }
  get on(): boolean {
    return this.wanted && this.ready;
  }

  /** The pass that draws them (switched off with them, so a hidden layer costs nothing). */
  pass: { enabled: boolean } | null = null;

  private apply(): void {
    const show = this.wanted && this.ready;
    if (show && this.pass && !this.pass.enabled) this.since.value = 0;
    if (this.pass) this.pass.enabled = show;
    // The atmosphere pass draws the clouds' result; the clouds' own pass only renders its
    // buffers (skipRendering = don't draw them a second time). Their shadows are not handed over
    // (CLOUD_SHADOWS): without them nothing under a cloud darkens or flickers.
    // (No clouds: nothing to lay over, but not null, which would have the whole haze shader built again in flight.)
    this.aerial.overlay = (show && this.effect.atmosphereOverlay) || NO_CLOUDS;
    this.aerial.shadow = show && CLOUD_SHADOWS ? this.effect.atmosphereShadow : null;
    this.aerial.shadowLength = show && CLOUD_SHADOWS ? this.effect.atmosphereShadowLength : null;
  }

  /** Every frame: the sun, and the buffers the atmosphere pass reads (they change on resize). */
  update(sun: Vector3): void {
    this.effect.sunDirection.copy(sun);
    if (this.on) {
      this.aerial.overlay = this.effect.atmosphereOverlay ?? NO_CLOUDS;
      if (CLOUD_SHADOWS) {
        this.aerial.shadow = this.effect.atmosphereShadow;
        this.aerial.shadowLength = this.effect.atmosphereShadowLength;
      }
    }
  }

  /**
   * Forget the clouds' memory of earlier frames (theirs and their shadow maps'), so nothing
   * from before carries over: called when the camera jumps somewhere new (a new flight, a
   * respawn) or the flying map comes back from behind the menus. They build up again in a
   * moment, while the screen is changing anyway.
   */
  resetHistory(renderer: WebGLRenderer): void {
    this.since.value = 0;
    const cp = this.effect.cloudsPass as unknown as { resolveRenderTarget?: WebGLRenderTarget; historyRenderTarget?: WebGLRenderTarget };
    const sp = this.effect.shadowPass as unknown as { resolveRenderTarget?: WebGLArrayRenderTarget | null; historyRenderTarget?: WebGLArrayRenderTarget | null };
    const before = renderer.getRenderTarget();
    renderer.getClearColor(_clear);
    const alpha = renderer.getClearAlpha();
    renderer.setClearColor(0x000000, 0);
    for (const rt of [cp.resolveRenderTarget, cp.historyRenderTarget]) {
      if (!rt || rt.width < 2) continue;
      renderer.setRenderTarget(rt);
      renderer.clear(true, false, false);
    }
    for (const rt of [sp.resolveRenderTarget, sp.historyRenderTarget]) {
      if (!rt || rt.width < 2) continue;
      for (let layer = 0; layer < rt.depth; layer++) {
        renderer.setRenderTarget(rt, layer);
        renderer.clear(true, false, false);
      }
    }
    renderer.setRenderTarget(before);
    renderer.setClearColor(_clear, alpha);
  }

  dispose(): void {
    this.effect.dispose();
  }
}

const _clear = new Color();
const _m = new Matrix4();
