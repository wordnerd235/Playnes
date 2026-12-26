// The sea of clouds under a charter's cruise (Test3): billowing tops with real depth, lit by the sun's
// side, shaded in the hollows. The older deck (CloudDeck3) is a flat painted sheet, which looked like
// sand (review of the charters, 26 Dec 2026).
//
// Still one flat sheet at cloud-top height; behind each point of it the shader follows the view on down
// through a height map of cloud tops (24 short steps, near by only), so valleys sink away and tops hide
// what's behind them. The height map is made once, small (256 x 256), and repeats seamlessly; a second
// reading at another size and a slow large-scale swell hide the repeating.

import { DataTexture, LinearFilter, LinearMipmapLinearFilter, Matrix4, Mesh, PlaneGeometry, Quaternion, RedFormat, RepeatWrapping, ShaderMaterial, Vector2, Vector3, type Scene } from "three";
import type { CloudLayer } from "../types.ts";
import { ecefFromLLH, enuAxes } from "../geo.ts";

const VERT = /* glsl */ `
varying vec2 vXY;
void main() {
  vXY = position.xy;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const FRAG = /* glsl */ `
uniform sampler2D uTops;
uniform float uOpacity, uRadius, uAbove;
uniform vec2 uOffset;
uniform vec3 uLight, uSun;
varying vec2 vXY;
const float DEEP = 1100.0;   // from the highest tops to the bottom of the hollows, m
// Height of the clouds here, 0 (hollow) to 1 (top). lod: how blurred (far away).
float tops(vec2 p, float lod) {
  float big = textureLod(uTops, p / 47000.0, 0.0).r;
  float mid = textureLod(uTops, p.yx / 11000.0 + 0.37, max(0.0, lod - 5.4)).r;
  float small = textureLod(uTops, p / 3300.0, max(0.0, lod - 3.7)).r;
  return clamp((0.30 * big + 0.52 * mid + 0.18 * small - 0.16) * 1.55, 0.0, 1.0);
}
void main() {
  float far = length(vXY);
  float dist = sqrt(far * far + uAbove * uAbove);
  vec2 along = vXY / max(uAbove, 1.0);              // metres sideways per metre down
  float lod = log2(max(1.0, dist * 0.0016));         // one step of blur per doubling
  vec2 xy = vXY + uOffset;
  float h;
  float down = 0.0;
  float relief = 1.0 - smoothstep(25000.0, 60000.0, far);
  if (relief > 0.0) {
    // On through the tops until we're inside a cloud.
    float reach = min(DEEP, 9000.0 / max(length(along), 0.001));
    float stepDown = reach / 24.0, was = 0.0;
    for (int i = 0; i < 24; i++) {
      down += stepDown;
      h = tops(xy + along * down, lod);
      if ((1.0 - h) * DEEP < down) break;
      was = down;
    }
    for (int i = 0; i < 4; i++) {
      float m = (was + down) * 0.5;
      if ((1.0 - tops(xy + along * m, lod)) * DEEP < m) down = m; else was = m;
    }
    xy += along * down * relief;
  }
  h = tops(xy, lod);
  float e = 45.0 + dist * 0.004;
  vec3 n = normalize(vec3(h - tops(xy + vec2(e, 0.0), lod), h - tops(xy + vec2(0.0, e), lod), e / DEEP));
  // Sun: through and round the edges as well as on the faces (clouds scatter it). In another top's shade: less.
  float face = 0.5 + 0.5 * dot(n, uSun);
  vec2 toSun = uSun.xy / max(uSun.z, 0.18);
  float shade = 0.0;
  shade = max(shade, tops(xy + toSun * 130.0, lod) - h - 130.0 / DEEP);
  shade = max(shade, tops(xy + toSun * 380.0, lod) - h - 380.0 / DEEP);
  float lit = face * face * (1.0 - 0.75 * smoothstep(0.0, 0.16, shade));
  float open = smoothstep(0.0, 0.85, h);
  vec3 c = uLight * (vec3(1.0, 0.985, 0.96) * lit * 0.95 + vec3(0.62, 0.74, 0.95) * mix(0.18, 0.42, open));
  float edge = 1.0 - smoothstep(uRadius * 0.85, uRadius, far);
  gl_FragColor = vec4(c, uOpacity * edge);
}
`;

/** Billowing cloud tops as a seamless height map: round lumps on round lumps. */
function topsTexture(): DataTexture {
  const N = 256;
  const out = new Float32Array(N * N);
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  for (const [cells, share] of [[5, 0.5], [11, 0.27], [23, 0.15], [47, 0.08]] as const) {
    const px = Array.from({ length: cells * cells }, rnd), py = Array.from({ length: cells * cells }, rnd);
    const tall = Array.from({ length: cells * cells }, () => 0.35 + 0.65 * rnd());
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        const u = (x / N) * cells, v = (y / N) * cells, i = Math.floor(u), j = Math.floor(v);
        let best = 0;
        for (let b = -1; b <= 1; b++)
          for (let a = -1; a <= 1; a++) {
            const k = ((j + b + cells) % cells) * cells + ((i + a + cells) % cells);
            const d2 = (i + a + px[k] - u) ** 2 + (j + b + py[k] - v) ** 2;
            // A dome, falling to nothing 1.1 cells out.
            if (d2 < 1.21) best = Math.max(best, tall[k] * Math.sqrt(1 - d2 / 1.21));
          }
        out[y * N + x] += best * share;
      }
  }
  let lo = 1, hi = 0;
  for (const v of out) (lo = Math.min(lo, v)), (hi = Math.max(hi, v));
  const t = new DataTexture(Uint8Array.from(out, (v) => Math.round(((v - lo) / (hi - lo)) * 255)), N, N, RedFormat);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.minFilter = LinearMipmapLinearFilter;
  t.magFilter = LinearFilter;
  t.generateMipmaps = true;
  t.unpackAlignment = 1;
  t.needsUpdate = true;
  return t;
}

const _e = new Vector3(), _n = new Vector3(), _u = new Vector3(), _q = new Quaternion(), _one = new Vector3(1, 1, 1);

export class CloudSea implements CloudLayer {
  private mesh: Mesh;
  private mat: ShaderMaterial;
  private offset = new Vector2();
  private tops: DataTexture | null = null;
  opacity = 0;

  constructor(private scene: Scene, private light: Vector3, private sun: () => Vector3, private enabled: () => boolean) {
    // Out past the horizon from cruise height (about 340 km at 30,000 ft).
    const R = 1_000_000;
    this.mat = new ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: { uTops: { value: null }, uOpacity: { value: 0 }, uRadius: { value: R }, uAbove: { value: 1000 }, uOffset: { value: this.offset }, uLight: { value: new Vector3(1, 1, 1) }, uSun: { value: new Vector3(0, 0, 1) } },
      transparent: true,
      depthWrite: true,
    });
    this.mesh = new Mesh(new PlaneGeometry(2 * R, 2 * R, 1, 1), this.mat);
    this.mesh.matrixAutoUpdate = false;
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    scene.add(this.mesh);
  }

  update(cam: { lat: number; lon: number; height: number }, top: number, east: number, north: number): void {
    const on = this.enabled() && this.opacity > 0.001 && cam.height > top;
    this.mesh.visible = on;
    if (!on) return;
    const u = this.mat.uniforms;
    if (!this.tops) u.uTops.value = this.tops = topsTexture(); // (first cruise, behind the white screen)
    enuAxes(cam.lat, cam.lon, _e, _n, _u);
    const m: Matrix4 = this.mesh.matrix.makeBasis(_e, _n, _u);
    _q.setFromRotationMatrix(m);
    m.compose(ecefFromLLH(cam.lat, cam.lon, top), _q, _one);
    this.mesh.matrixWorldNeedsUpdate = true;
    // (Wrapped where all three sizes of the height map repeat, or the clouds would jump.)
    const wrap = 47000 * 33;
    this.offset.set((this.offset.x + east) % wrap, (this.offset.y + north) % wrap);
    const s = this.sun();
    (u.uSun.value as Vector3).set(s.dot(_e), s.dot(_n), s.dot(_u));
    u.uAbove.value = cam.height - top;
    u.uOpacity.value = this.opacity;
    // Clouds catch the low sun long after the ground has lost it; at night only a little moonlight.
    const high = s.dot(_u);
    const gain = high > 0.35 ? 0.72 : high > 0 ? 1.25 - (high / 0.35) * 0.53 : high > -0.12 ? 1.25 + high * 7.1 : 0.4;
    (u.uLight.value as Vector3).copy(this.light).multiplyScalar(gain);
  }

  destroy(): void {
    this.scene.remove(this.mesh);
    this.mesh.geometry.dispose();
    this.mat.dispose();
    this.tops?.dispose();
  }
}
