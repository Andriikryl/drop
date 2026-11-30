/**
 * The frosted glass needs something to blur and refract. The background is drawn once into its own target,
 * then blurred at a quarter of the resolution with a few cheap passes (a wide milky frost without paying
 * for a wide kernel at full size). One background render feeds both the sharp copy and the blurred copy.
 * The background is static, so all of this runs only on resize, never per frame.
 */
import * as THREE from 'three';

const VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

const BG = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform float uAspect;
void main() {
  vec2 p = vec2(vUv.x * uAspect, vUv.y);
  // a smooth gradient from pale lavender (top-left) to violet (bottom-right)
  float g = smoothstep(0.05, 1.15, vUv.x * 0.55 + (1.0 - vUv.y) * 0.7);
  vec3 col = mix(vec3(0.945, 0.935, 0.985), vec3(0.47, 0.33, 0.80), g);

  // soft colour fields
  col = mix(col, vec3(1.0, 0.80, 0.90), 0.45 * exp(-pow(length(p - vec2(0.15 * uAspect, 0.85)) * 2.4, 2.0)));
  col = mix(col, vec3(0.62, 0.82, 1.0), 0.35 * exp(-pow(length(p - vec2(0.7 * uAspect, 0.2)) * 2.4, 2.0)));

  // a faint pattern, so the frost and the refraction have something to act on
  float lines = smoothstep(0.46, 0.5, abs(fract(p.x * 16.0) - 0.5));
  col *= 1.0 - 0.035 * lines;
  float stripes = smoothstep(0.0, 0.03, abs(fract((p.x + p.y) * 2.2) - 0.5) - 0.4);
  col = mix(col, vec3(0.30, 0.25, 0.80), 0.07 * (1.0 - stripes));

  gl_FragColor = vec4(col, 1.0);
}`;

const BLUR = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D uTex;
uniform vec2 uDir;   // one texel step, along x or y
void main() {
  vec3 c = texture2D(uTex, vUv).rgb * 0.2270270270;
  c += texture2D(uTex, vUv + uDir * 1.3846153846).rgb * 0.3162162162;
  c += texture2D(uTex, vUv - uDir * 1.3846153846).rgb * 0.3162162162;
  c += texture2D(uTex, vUv + uDir * 3.2307692308).rgb * 0.0702702703;
  c += texture2D(uTex, vUv - uDir * 3.2307692308).rgb * 0.0702702703;
  gl_FragColor = vec4(c, 1.0);
}`;

const COPY = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D uTex;
void main() { gl_FragColor = vec4(texture2D(uTex, vUv).rgb, 1.0); }`;

type RT = InstanceType<typeof THREE.WebGLRenderTarget>;
const linear = { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false } as const;

export class Backdrop {
  readonly sharp: RT = new THREE.WebGLRenderTarget(2, 2, linear);
  private readonly a: RT = new THREE.WebGLRenderTarget(2, 2, linear);
  private readonly b: RT = new THREE.WebGLRenderTarget(2, 2, linear);
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly quad: InstanceType<typeof THREE.Mesh>;
  private readonly bg: InstanceType<typeof THREE.ShaderMaterial>;
  private readonly blur: InstanceType<typeof THREE.ShaderMaterial>;
  private readonly copy: InstanceType<typeof THREE.ShaderMaterial>;

  constructor(private readonly renderer: InstanceType<typeof THREE.WebGLRenderer>) {
    const mat = (frag: string, uniforms: Record<string, unknown>) =>
      new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: frag, uniforms: uniforms as never, depthTest: false, depthWrite: false });
    this.bg = mat(BG, { uAspect: { value: 1 } });
    this.blur = mat(BLUR, { uTex: { value: null }, uDir: { value: new THREE.Vector2() } });
    this.copy = mat(COPY, { uTex: { value: null } });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.bg);
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
  }

  /** The milky, blurred copy that the bars read as "what is behind the glass". */
  get blurred() {
    return this.b.texture;
  }

  private draw(material: InstanceType<typeof THREE.ShaderMaterial>, target: RT) {
    this.quad.material = material;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.scene, this.camera);
  }

  /** Re-render the background and the blur for a drawing buffer of this size. */
  resize(width: number, height: number) {
    const w = Math.max(2, Math.round(width));
    const h = Math.max(2, Math.round(height));
    const qw = Math.max(2, Math.round(w / 4));
    const qh = Math.max(2, Math.round(h / 4));
    this.sharp.setSize(w, h);
    this.a.setSize(qw, qh);
    this.b.setSize(qw, qh);

    const prev = this.renderer.getRenderTarget();
    this.bg.uniforms.uAspect.value = w / h;
    this.draw(this.bg, this.sharp);

    // downsample into the first quarter-size target, then a few separable blur passes
    this.copy.uniforms.uTex.value = this.sharp.texture;
    this.draw(this.copy, this.b);
    for (let i = 0; i < 3; i++) {
      this.blur.uniforms.uTex.value = this.b.texture;
      this.blur.uniforms.uDir.value.set(1 / qw, 0);
      this.draw(this.blur, this.a);
      this.blur.uniforms.uTex.value = this.a.texture;
      this.blur.uniforms.uDir.value.set(0, 1 / qh);
      this.draw(this.blur, this.b);
    }
    this.renderer.setRenderTarget(prev);
  }

  dispose() {
    this.sharp.dispose();
    this.a.dispose();
    this.b.dispose();
    [this.bg, this.blur, this.copy].forEach((m) => m.dispose());
    this.quad.geometry.dispose();
  }
}
