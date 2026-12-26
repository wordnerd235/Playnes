// Sky, sun and haze for the three.js engine (Test2), from @takram/three-atmosphere: a
// physically based atmosphere (Bruneton). The sky colour follows the sun, distant things fade
// into blue haze (aerial perspective), and the sun and sky light the playne and the ground.
// The lookup tables are downloaded (about 11 MB, gzipped, from our own site), or with ?sky=gen
// computed on the device (no download; how long it takes there is shown in the perf overlay).

import { HalfFloatType, LoadingManager, Uniform, Vector3, type Data3DTexture, type PerspectiveCamera, type Scene, type Texture, type WebGLRenderer } from "three";
import { AerialPerspectiveEffect, getMoonDirectionECEF, getSunDirectionECEF, PrecomputedTexturesGenerator, PrecomputedTexturesLoader, SkyLightProbe, SunDirectionalLight, type PrecomputedTextures } from "@takram/three-atmosphere";

export class Sky {
  readonly sun = new SunDirectionalLight({ distance: 300 });
  readonly skyLight = new SkyLightProbe();
  readonly aerial: AerialPerspectiveEffect;
  readonly sunDirection = new Vector3();
  /** Milliseconds the lookup textures took to compute (shown in the perf overlay). */
  generateMs = 0;
  ready = false;
  /** The lookup tables, once loaded (the sky reflections use them too). */
  tables: PrecomputedTextures | null = null;
  private gen: PrecomputedTexturesGenerator | null = null;
  /** The brightest the sun's disc may be drawn in the sky (see setSunDiscMax). */
  private discMax = new Uniform(1e9);

  /**
   * Limit the sun's disc in the sky to this radiance. Only the disc you look at: the sunlight on
   * the map and the playne is unchanged. The engine dims it as the sun gets low (owner, 20 Dec:
   * at Sunset the low sun, taken for the moon, was glaring to look at).
   */
  setSunDiscMax(v: number): void {
    this.discMax.value = Number.isFinite(v) && v > 0 ? v : 1e9;
  }

  private moonLight = new Uniform(0);
  private moonAt = -Infinity;

  /**
   * The Moon, where it really is at this moment, seen from `at` (null: none). Only the sky and the clouds: nothing on the
   * map or the playne is lit by it (owner, 26 Dec 2026: "make sure it doesn't mess up the map lighting").
   * `night` 0..1: by day it is a pale disc, at night bright, with a soft glow, and it lights the clouds a little.
   */
  setMoon(date: Date | null, at: Vector3, night: number): void {
    this.moonLight.value = date ? 0.05 + 0.12 * night : 0;
    if (!date) return void (this.moonAt = -Infinity);
    if (Math.abs(date.getTime() - this.moonAt) < 10_000) return; // (it moves its own width in two minutes)
    this.moonAt = date.getTime();
    getMoonDirectionECEF(date, this.aerial.moonDirection, at);
  }

  constructor(
    private renderer: WebGLRenderer,
    camera: PerspectiveCamera,
    scene: Scene,
  ) {
    this.aerial = new AerialPerspectiveEffect(camera, { sky: true, sun: true, moon: true, ground: true, correctAltitude: true });
    dimmableSunDisc(this.aerial, this.discMax);
    saneCloudOverlay(this.aerial);
    moonFace(this.aerial, this.moonLight);
    scene.add(this.sun, this.sun.target, this.skyLight);
  }

  async init(generate: boolean): Promise<void> {
    const t0 = performance.now();
    let tx: PrecomputedTextures;
    if (generate) {
      this.gen = new PrecomputedTexturesGenerator(this.renderer, { type: HalfFloatType });
      await this.gen.update();
      tx = this.gen.textures;
    } else {
      tx = await loadTables(this.renderer);
    }
    this.generateMs = performance.now() - t0;
    this.tables = tx;
    Object.assign(this.aerial, tx);
    this.sun.transmittanceTexture = tx.transmittanceTexture;
    this.skyLight.irradianceTexture = tx.irradianceTexture;
    this.ready = true;
  }

  /** Sun for this moment, and the lights placed at the playne (`at`, ECEF). */
  update(date: Date, at: Vector3): void {
    getSunDirectionECEF(date, this.sunDirection);
    this.aerial.sunDirection.copy(this.sunDirection);
    this.sun.sunDirection.copy(this.sunDirection);
    this.skyLight.sunDirection.copy(this.sunDirection);
    this.sun.target.position.copy(at);
    this.sun.target.updateMatrixWorld();
    this.skyLight.position.copy(at);
    this.sun.update();
    this.skyLight.update();
  }

  /**
   * Brightness for unlit map photos (Google's tiles have the sun baked in): what a flat,
   * white, sunlit surface here would show, so they match the lit playne and the sky.
   */
  groundRadiance(up: Vector3, out: Vector3): Vector3 {
    const c = this.sun.color;
    const cos = Math.max(0, up.dot(this.sunDirection));
    // Lambert: radiance = albedo / pi * irradiance; the sky probe's irradiance for an up-facing surface.
    const sh = this.skyLight.sh;
    const sky = sh.getIrradianceAt(up, _irr).multiplyScalar(this.skyLight.intensity);
    const k = this.sun.intensity * cos;
    out.set(c.r * k + sky.x, c.g * k + sky.y, c.b * k + sky.z).multiplyScalar(1 / Math.PI);
    return out;
  }

  dispose(): void {
    this.gen?.dispose();
    void this.renderer;
  }
}

const _irr = new Vector3();

/**
 * The 3D clouds' picture as the atmosphere pass reads it, held to what a cloud can be: no bad
 * numbers, light 0 or more, cover 0 to 1. The sky behind a cloud pixel is drawn as
 * sky x (1 - cover) + cloud light, so a cover over 1 (or a bad number) with little light made
 * clear sky black between the clouds (owner, 20 Dec, Day at Philadelphia: a black sky with
 * gold-edged clouds over a sunlit runway). The clouds' own outputs are held the same way
 * (clouds3.ts tCloud); this catches anything else on the way in.
 */
function saneCloudOverlay(fx: AerialPerspectiveEffect): void {
  const e = fx as unknown as { getFragmentShader(): string; setFragmentShader(s: string): void };
  const read = "vec4 overlay = texture(overlayBuffer, uv);";
  const f = e.getFragmentShader();
  if (!f.includes(read)) {
    console.warn("sky: cloud overlay patch didn't apply");
    return;
  }
  e.setFragmentShader(
    f.replace(
      read,
      `${read}\n  { uvec4 ob = floatBitsToUint(overlay) & 0x7f800000u; if (any(equal(ob, uvec4(0x7f800000u))) || !all(lessThan(abs(overlay), vec4(1e20)))) overlay = vec4(0.0); }\n  overlay = vec4(max(overlay.rgb, vec3(0.0)), clamp(overlay.a, 0.0, 1.0));`,
    ),
  );
}

/**
 * The atmosphere pass draws the sun's disc at the sun's full radiance (about a hundred
 * thousand times a sunlit wall), so it always blows out to a white blob with a glow. This adds
 * a limit to that one term of the library's shader (a uniform, `playneSunDiscMax`). Patched
 * before the pass is built; if the library's text changes, it warns and the disc stays as is.
 */
function dimmableSunDisc(fx: AerialPerspectiveEffect, max: Uniform<number>): void {
  const e = fx as unknown as { getFragmentShader(): string; setFragmentShader(s: string): void; uniforms: Map<string, Uniform> };
  const term = "radiance += transmittance * GetSolarRadiance() * antialias;";
  const head = "vec3 getLunarRadiance(";
  let f = e.getFragmentShader();
  if (!f.includes(term) || !f.includes(head)) {
    console.warn("sky: sun disc patch didn't apply");
    return;
  }
  f = f.replace(head, `uniform float playneSunDiscMax;\n${head}`);
  // Scaled as a whole, so a low orange sun stays orange (a limit per colour would turn it white).
  f = f.replace(
    term,
    "{ vec3 sunDisc = transmittance * GetSolarRadiance(); float sunPeak = max(max(sunDisc.r, sunDisc.g), sunDisc.b); radiance += sunDisc * (sunPeak > playneSunDiscMax ? playneSunDiscMax / sunPeak : 1.0) * antialias; }",
  );
  e.setFragmentShader(f);
  e.uniforms.set("playneSunDiscMax", max);
}

/**
 * The Moon's face: the library draws an even disc with the right phase (it knows where the sun is). This gives it the
 * dark "seas" in their places, the brightness the game asks for (`light`; 0 = no Moon), a soft glow round it, and a bit
 * over twice its real width: true to size it was ten pixels across, and easily missed (owner, 26 Dec 2026: "I still
 * don't see a moon at night").
 */
function moonFace(fx: AerialPerspectiveEffect, light: Uniform<number>): void {
  const e = fx as unknown as { getFragmentShader(): string; setFragmentShader(s: string): void; uniforms: Map<string, Uniform> };
  const term = "getLunarRadiance(moonAngularRadius) *", gate = "if (intersection > 0.0) {", head = "vec3 getSkyRadiance(", tail = "#endif // MOON", over = "vec4 overlay = texture(overlayBuffer, uv);";
  const f = e.getFragmentShader();
  if (![term, gate, head, tail, over].every((t) => f.includes(t))) return console.warn("sky: moon patch didn't apply");
  e.uniforms.set("playneMoonLight", light);
  fx.moonAngularRadius = 0.0105;
  // (Seas: how far to the right and up on the face, how wide, how dark; the Moon's north towards the sky's pole.)
  const seas = [[-0.25, 0.55, 0.3, 0.42], [0.27, 0.46, 0.2, 0.42], [0.48, 0.14, 0.23, 0.45], [0.8, 0.29, 0.1, 0.4], [-0.64, 0.2, 0.33, 0.4], [-0.27, -0.34, 0.2, 0.34], [-0.6, -0.4, 0.13, 0.36], [0.73, -0.12, 0.15, 0.36], [0.5, -0.26, 0.1, 0.32]];
  const n = (v: number) => v.toFixed(3);
  const face = `uniform float playneMoonLight;
float playneMoonFace(const vec3 normal, const vec3 moon) {
  vec3 right = normalize(cross(moon, vec3(0.0, 0.0, 1.0))), up = cross(right, moon);
  vec2 p = vec2(dot(normal, right), dot(normal, up)), d;
  float dark = 0.0;
${seas.map(([x, y, r, k]) => `  d = (p - vec2(${n(x)}, ${n(y)})) / ${n(r)}; dark = max(dark, ${n(k)} * (1.0 - smoothstep(0.35, 1.2, length(d))));`).join("\n")}
  return 1.0 - dark;
}
`;
  const glow = `  if (playneMoonLight > 0.0) {
    float off = acos(clamp(dot(rayDirection, moonDirection), -1.0, 1.0));
    radiance += transmittance * vec3(0.78, 0.87, 1.0) * playneMoonLight * (0.5 - 0.5 * dot(sunDirection, moonDirection)) * (0.05 * exp(-off / 0.014) + 0.012 * exp(-off / 0.07));
  }
  `;
  // Clouds at night: they were black on a black sky, and hid the Moon without being seen themselves. Moonlit now, most of
  // all near it, and it shines through them.
  const lit = `
  if (playneMoonLight > 0.05) {
    float off = acos(clamp(dot(normalize(vRayDirection), moonDirection), -1.0, 1.0));
    float full = (playneMoonLight - 0.05) * (0.5 - 0.5 * dot(sunDirection, moonDirection));
    overlay.rgb += overlay.a * full * vec3(0.8, 0.88, 1.0) * (0.005 + 0.012 * exp(-off / 0.3) + 0.05 * exp(-off / 0.05));
    overlay.a *= 1.0 - 0.5 * exp(-off * off / 0.0006);
  }`;
  e.setFragmentShader(f.replace(tail, glow + tail).replace(head, face + head).replace(gate, "if (intersection > 0.0 && playneMoonLight > 0.0) {").replace(over, over + lit).replace(term, "vec3(0.42, 0.41, 0.38) * playneMoonLight * playneMoonFace(-normal, moonDirection) *"));
}

/** The atmosphere's lookup tables from ./atmosphere/*.bin.gz (unzipped in the browser). */
async function loadTables(renderer: WebGLRenderer): Promise<PrecomputedTextures> {
  const names = ["transmittance", "irradiance", "scattering", "higher_order_scattering"];
  const blobs = new Map<string, string>();
  await Promise.all(
    names.map(async (n) => {
      const res = await fetch(`./atmosphere/${n}.bin.gz`);
      if (!res.ok || !res.body) throw new Error(`sky table ${n}: ${res.status}`);
      const buf = await res.arrayBuffer();
      const head = new Uint8Array(buf, 0, 2);
      // Some servers unzip .gz on the way; check the gzip magic number.
      const raw = head[0] === 0x1f && head[1] === 0x8b ? await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer() : buf;
      blobs.set(`${n}.bin`, URL.createObjectURL(new Blob([raw])));
    }),
  );
  const manager = new LoadingManager();
  manager.setURLModifier((url) => blobs.get(url.split("/").pop() ?? "") ?? url);
  // Half precision (the library's default; what the on-device generator makes too): half the
  // graphics memory of full floats, and the sky looks the same.
  const loader = new PrecomputedTexturesLoader({ format: "binary", combinedScattering: true, higherOrderScattering: true }, manager);
  void renderer;
  const tx = await new Promise<PrecomputedTextures>((resolve, reject) => {
    loader.load("./atmosphere/", resolve, undefined, reject);
  });
  for (const u of blobs.values()) URL.revokeObjectURL(u);
  // Once on the graphics chip, the big 3D tables' copies in ordinary memory are not needed (the
  // sun and sky lights read the two small 2D tables here, so those stay).
  for (const t of Object.values(tx) as (Texture | undefined)[]) {
    if (!t || !(t as Data3DTexture).isData3DTexture) continue;
    t.onUpdate = () => {
      (t.image as { data: unknown }).data = null;
      t.onUpdate = null;
    };
  }
  return tx;
}
