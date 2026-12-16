// Sky, sun and haze for the three.js engine (Test2), from @takram/three-atmosphere: a
// physically based atmosphere (Bruneton). The sky colour follows the sun, distant things fade
// into blue haze (aerial perspective), and the sun and sky light the playne and the ground.
// The lookup tables are downloaded (about 11 MB, gzipped, from our own site), or with ?sky=gen
// computed on the device (no download; how long it takes there is shown in the perf overlay).

import { HalfFloatType, LoadingManager, Vector3, type Data3DTexture, type PerspectiveCamera, type Scene, type Texture, type WebGLRenderer } from "three";
import { AerialPerspectiveEffect, getSunDirectionECEF, PrecomputedTexturesGenerator, PrecomputedTexturesLoader, SkyLightProbe, SunDirectionalLight, type PrecomputedTextures } from "@takram/three-atmosphere";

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

  constructor(
    private renderer: WebGLRenderer,
    camera: PerspectiveCamera,
    scene: Scene,
  ) {
    this.aerial = new AerialPerspectiveEffect(camera, { sky: true, sun: true, moon: true, ground: true, correctAltitude: true });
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
