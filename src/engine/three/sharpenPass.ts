// The last step when the game draws fewer pixels than it shows ("sharpen" in tuning.ts):
// enlarges the finished picture and brings the fine edges back up, in five reads a pixel (a finer
// filter with eleven cost all the time it saved: owner's iPad, 22 Dec). How much depends on what's around each pixel: strong in soft areas, none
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
void main() {
  vec3 n = px(vUv + vec2(0.0, texel.y)), s = px(vUv - vec2(0.0, texel.y));
  vec3 e = px(vUv + vec2(texel.x, 0.0)), w = px(vUv - vec2(texel.x, 0.0));
  vec3 c = px(vUv);
  vec3 lo = min(min(n, s), min(e, w)), hi = max(max(n, s), max(e, w));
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
      uniforms: { inputBuffer: new Uniform(null), texel: new Uniform(new Vector2(1, 1)), amount: new Uniform(0.17) },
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
