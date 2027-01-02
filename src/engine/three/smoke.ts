// The stunt biplane's smoke: a trail of soft puffs left hanging in the air, each growing and thinning out as it ages.
//
// One draw for all of it: a ring of up to MOST puffs, each a square that faces the camera and is stretched along the way
// the playne flew, so they join up into a ribbon however fast it goes. The chip ages them by itself; the game only writes the
// new ones. Drawn with the close pass (on top of the clouds, behind and in front of the playne as it should be), which reaches
// a kilometre: further off the trail has thinned out.
import { Color, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, NormalBlending, PlaneGeometry, ShaderMaterial, SRGBColorSpace, Vector3, type Scene } from "three";
import type { Cartesian3 } from "cesium";
import type { SmokeTrail } from "../types.ts";

const MOST = 1100;
/** Seconds until a puff is gone. */
export const SMOKE_LIFE = 24;

const VERT = /* glsl */ `
attribute vec3 aPos, aWay;
attribute vec4 aLook; // colour, and when it was let out
attribute float aLong;
uniform float uNow;
uniform vec3 uDrift;
varying vec2 vUv;
varying vec4 vCol;
varying float vSeed;
void main() {
  float age = uNow - aLook.w, k = age / ${SMOKE_LIFE.toFixed(1)};
  vUv = position.xy * 2.0;
  vSeed = fract(aLook.w * 7.13);
  if (k < 0.0 || k >= 1.0) { gl_Position = vec4(0.0, 0.0, -2.0, 1.0); vCol = vec4(0.0); return; }
  // Out of the pipe a hand wide, half a metre within a moment, then slowly wider.
  float wide = 0.25 + 0.95 * (1.0 - exp(-age * 2.0)) + 0.24 * age;
  vec3 c = (modelViewMatrix * vec4(aPos + uDrift * age, 1.0)).xyz;
  vec3 way = (modelViewMatrix * vec4(aWay, 0.0)).xyz;
  float flatness = length(way.xy);
  vec2 along = flatness > 0.02 ? way.xy / flatness : vec2(1.0, 0.0);
  float half_ = wide + aLong * 0.9 * flatness;
  c.xy += along * position.x * 2.0 * half_ + vec2(-along.y, along.x) * position.y * 2.0 * wide;
  float d = length(c);
  // Thin where there is a lot of it to look through (along the trail), gone right at the eye and far off.
  float a = 0.95 * exp(-age * 0.07) * (1.0 - smoothstep(0.6, 1.0, k)) * smoothstep(2.0, 16.0, d) * (1.0 - smoothstep(800.0, 1000.0, d));
  vCol = vec4(aLook.rgb, a * (0.6 + 0.4 * flatness));
  gl_Position = projectionMatrix * vec4(c, 1.0);
}
`;
const FRAG = /* glsl */ `
uniform vec3 uLight;
varying vec2 vUv;
varying vec4 vCol;
varying float vSeed;
void main() {
  float r = dot(vUv, vUv);
  if (r >= 1.0 || vCol.a < 0.004) discard;
  // Lumpy, not a smooth ball.
  float lumps = 0.86 + 0.14 * sin(vUv.x * 7.0 + vSeed * 40.0) * sin(vUv.y * 6.0 + vSeed * 23.0);
  float soft = smoothstep(0.0, 0.85, 1.0 - r) * lumps;
  gl_FragColor = vec4(vCol.rgb * uLight * (0.72 + 0.16 * vUv.y), vCol.a * soft);
}
`;

export class Smoke implements SmokeTrail {
  private geo = new InstancedBufferGeometry();
  private mat: ShaderMaterial;
  private mesh: Mesh;
  private origin: Vector3 | null = null;
  private next = 0;
  private lastAt = -Infinity;
  private now = 0;
  private pos = new InstancedBufferAttribute(new Float32Array(MOST * 3), 3);
  private way = new InstancedBufferAttribute(new Float32Array(MOST * 3), 3);
  private look = new InstancedBufferAttribute(new Float32Array(MOST * 4).fill(-1e6), 4);
  private long = new InstancedBufferAttribute(new Float32Array(MOST), 1);
  private col = new Color();

  constructor(private scene: Scene, private bright: Vector3, prebuild: (mesh: Mesh) => Promise<void>) {
    const quad = new PlaneGeometry(1, 1);
    this.geo.index = quad.index;
    this.geo.setAttribute("position", quad.getAttribute("position"));
    for (const [n, a] of [["aPos", this.pos], ["aWay", this.way], ["aLook", this.look], ["aLong", this.long]] as const) this.geo.setAttribute(n, a.setUsage(DynamicDrawUsage));
    // (One puff that is never seen, so drawing it once behind the loading screen does draw something.)
    this.geo.instanceCount = 1;
    this.mat = new ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, blending: NormalBlending,
      uniforms: { uNow: { value: 0 }, uDrift: { value: new Vector3() }, uLight: { value: new Vector3(1, 1, 1) } },
    });
    this.mesh = new Mesh(this.geo, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
    this.mesh.visible = false;
    this.mesh.renderOrder = 5;
    scene.add(this.mesh);
    // (Its shader is built now, not at the first puff.)
    void prebuild(this.mesh).then(() => (this.built = true));
  }
  private built = false;

  add(at: Cartesian3, way: Cartesian3, long: number, color: string, ago = 0): void {
    if (!this.origin || this.now - this.lastAt > SMOKE_LIFE) {
      this.origin = new Vector3(at.x, at.y, at.z);
      this.mesh.matrix.makeTranslation(this.origin.x, this.origin.y, this.origin.z);
      this.mesh.matrixWorldNeedsUpdate = true;
    }
    const i = this.next, o = this.origin, c = this.col.setStyle(color, SRGBColorSpace);
    this.next = (i + 1) % MOST;
    this.pos.setXYZ(i, at.x - o.x, at.y - o.y, at.z - o.z);
    this.way.setXYZ(i, way.x, way.y, way.z);
    this.look.setXYZW(i, c.r, c.g, c.b, this.now - ago);
    this.long.setX(i, long);
    for (const a of [this.pos, this.way, this.look, this.long]) {
      // (Only what is new goes to the chip.)
      a.addUpdateRange(i * a.itemSize, a.itemSize);
      a.needsUpdate = true;
    }
    this.geo.instanceCount = Math.max(this.geo.instanceCount, i + 1);
    this.lastAt = this.now;
  }

  update(dt: number, drift: Cartesian3): void {
    this.now += dt;
    this.mat.uniforms.uNow.value = this.now;
    this.mat.uniforms.uDrift.value.set(drift.x, drift.y, drift.z);
    this.mat.uniforms.uLight.value.copy(this.bright);
    this.mesh.visible = this.built && this.now - this.lastAt < SMOKE_LIFE;
  }

  clear(): void {
    this.lastAt = -Infinity;
    this.mesh.visible = false;
    for (let i = 0; i < MOST; i++) this.look.setW(i, -1e6);
    this.look.clearUpdateRanges();
    this.look.needsUpdate = true;
  }

  destroy(): void {
    this.scene.remove(this.mesh);
    this.geo.dispose();
    this.mat.dispose();
  }
}
