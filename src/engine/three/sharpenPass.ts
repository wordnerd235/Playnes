// The last step when the game draws fewer pixels than it shows ("sharpen" in tuning.ts):
// enlarges the finished picture with a sharper filter than the browser's own, then brings the
// fine edges back up. How much depends on what's around each pixel: strong in soft areas, none
// where it would ring around a hard edge (the idea of AMD's contrast-adaptive sharpening).

import { ShaderMaterial, Uniform, Vector2, type WebGLRenderer, type WebGLRenderTarget } from "three";
import { Pass } from "postprocessing";

const VERT = `varying vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 1.0, 1.0); }`;
const FRAG = /* glsl */ `
uniform sampler2D inputBuffer;
uniform vec2 texel;
uniform float amount;
varying vec2 vUv;
// Worked out in roughly what the eye sees (square root), not in light.
vec3 px(vec2 uv) { return sqrt(clamp(texture2D(inputBuffer, uv).rgb, 0.0, 1.0)); }
// Catmull-Rom enlarging in five reads (the corners, which hardly count, left out).
vec3 enlarge(vec2 uv) {
  vec2 p = uv / texel;
  vec2 c = floor(p - 0.5) + 0.5;
  vec2 f = p - c;
  vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f));
  vec2 w1 = 1.0 + f * f * (-2.5 + 1.5 * f);
  vec2 w2 = f * (0.5 + f * (2.0 - 1.5 * f));
  vec2 w3 = f * f * (-0.5 + 0.5 * f);
  vec2 w12 = w1 + w2;
  vec2 t0 = (c - 1.0) * texel, t3 = (c + 2.0) * texel, t12 = (c + w2 / w12) * texel;
  float a = w12.x * w0.y, b = w0.x * w12.y, m = w12.x * w12.y, d = w3.x * w12.y, e = w12.x * w3.y;
  vec3 s = px(vec2(t12.x, t0.y)) * a + px(vec2(t0.x, t12.y)) * b + px(t12) * m + px(vec2(t3.x, t12.y)) * d + px(vec2(t12.x, t3.y)) * e;
  return s / (a + b + m + d + e);
}
void main() {
  vec3 n = px(vUv + vec2(0.0, texel.y)), s = px(vUv - vec2(0.0, texel.y));
  vec3 e = px(vUv + vec2(texel.x, 0.0)), w = px(vUv - vec2(texel.x, 0.0));
  vec3 c = enlarge(vUv);
  vec3 lo = min(min(n, s), min(e, w)), hi = max(max(n, s), max(e, w));
  c = clamp(c, min(lo, px(vUv)), max(hi, px(vUv)));
  lo = min(lo, c); hi = max(hi, c);
  // Room left before black or white: none, no sharpening.
  vec3 room = sqrt(clamp(min(lo, 1.0 - hi) / max(hi, vec3(1e-4)), 0.0, 1.0));
  vec3 k = -room * amount;
  c = clamp((c + (n + s + e + w) * k) / (1.0 + 4.0 * k), 0.0, 1.0);
  gl_FragColor = vec4(c * c, 1.0);
  #include <colorspace_fragment>
}`;

export class SharpenPass extends Pass {
  constructor() {
    super("SharpenPass");
    this.needsSwap = false;
    this.fullscreenMaterial = new ShaderMaterial({
      name: "SharpenPass",
      uniforms: { inputBuffer: new Uniform(null), texel: new Uniform(new Vector2(1, 1)), amount: new Uniform(0.14) },
      vertexShader: VERT,
      fragmentShader: FRAG,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
  }

  override render(renderer: WebGLRenderer, inputBuffer: WebGLRenderTarget): void {
    const u = (this.fullscreenMaterial as ShaderMaterial).uniforms;
    u.inputBuffer.value = inputBuffer.texture;
    u.texel.value.set(1 / inputBuffer.width, 1 / inputBuffer.height);
    renderer.setRenderTarget(null);
    renderer.render(this.scene, this.camera);
  }
}
