/**
 * A heavily simplified Stable Fluids solver (after Pavel Dobryakov's WebGL fluid), used only as a MASK:
 * the bars never show the fluid's colour, they use how fast the fluid moves under each pixel to decide how
 * much of their own colour you are currently allowed to see.
 *
 * It runs at 128x128 and does a single pressure iteration where a real solver would do dozens.
 * Velocity is stored in uv units per second.
 */
import * as THREE from 'three';

const VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

const SPLAT = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D uTarget;
uniform float uAspect;
uniform vec2 uA;       // previous pointer position
uniform vec2 uB;       // current pointer position
uniform vec3 uValue;
uniform float uRadius;
void main() {
  // splat along the segment A -> B rather than at a point: a smooth brush stroke
  vec2 ab = uB - uA;
  float t = clamp(dot(vUv - uA, ab) / max(dot(ab, ab), 1e-6), 0.0, 1.0);
  vec2 p = vUv - (uA + t * ab);
  p.x *= uAspect;
  vec3 splat = exp(-dot(p, p) / (uRadius / 50.0)) * uValue;
  gl_FragColor = vec4(texture2D(uTarget, vUv).xyz + splat, 1.0);
}`;

const ADVECT = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D uVelocity;
uniform float uDt;
uniform float uDissipation;
void main() {
  // carry the velocity along itself, then let it fade
  vec2 coord = vUv - uDt * texture2D(uVelocity, vUv).xy;
  gl_FragColor = texture2D(uVelocity, coord) / (1.0 + uDissipation * uDt);
}`;

const DIVERGENCE = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D uVelocity;
uniform vec2 uTexel;
void main() {
  float L = texture2D(uVelocity, vUv - vec2(uTexel.x, 0.0)).x;
  float R = texture2D(uVelocity, vUv + vec2(uTexel.x, 0.0)).x;
  float B = texture2D(uVelocity, vUv - vec2(0.0, uTexel.y)).y;
  float T = texture2D(uVelocity, vUv + vec2(0.0, uTexel.y)).y;
  gl_FragColor = vec4(0.5 * (R - L + T - B), 0.0, 0.0, 1.0);
}`;

const PRESSURE = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D uPressure;
uniform sampler2D uDivergence;
uniform vec2 uTexel;
void main() {
  float L = texture2D(uPressure, vUv - vec2(uTexel.x, 0.0)).x;
  float R = texture2D(uPressure, vUv + vec2(uTexel.x, 0.0)).x;
  float B = texture2D(uPressure, vUv - vec2(0.0, uTexel.y)).x;
  float T = texture2D(uPressure, vUv + vec2(0.0, uTexel.y)).x;
  float d = texture2D(uDivergence, vUv).x;
  gl_FragColor = vec4((L + R + B + T - d) * 0.25, 0.0, 0.0, 1.0);
}`;

const GRADIENT = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D uPressure;
uniform sampler2D uVelocity;
uniform vec2 uTexel;
void main() {
  float L = texture2D(uPressure, vUv - vec2(uTexel.x, 0.0)).x;
  float R = texture2D(uPressure, vUv + vec2(uTexel.x, 0.0)).x;
  float B = texture2D(uPressure, vUv - vec2(0.0, uTexel.y)).x;
  float T = texture2D(uPressure, vUv + vec2(0.0, uTexel.y)).x;
  vec2 v = texture2D(uVelocity, vUv).xy - 0.5 * vec2(R - L, T - B);   // remove the divergent part
  gl_FragColor = vec4(v, 0.0, 1.0);
}`;

const DECAY = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D uTexture;
uniform float uValue;
void main() {
  gl_FragColor = uValue * texture2D(uTexture, vUv);
}`;

type RT = InstanceType<typeof THREE.WebGLRenderTarget>;

class Double {
  read: RT;
  write: RT;
  constructor(make: () => RT) {
    this.read = make();
    this.write = make();
  }
  swap() {
    [this.read, this.write] = [this.write, this.read];
  }
  dispose() {
    this.read.dispose();
    this.write.dispose();
  }
}

export class Fluid {
  private readonly renderer: InstanceType<typeof THREE.WebGLRenderer>;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly quad: InstanceType<typeof THREE.Mesh>;
  private readonly velocity: Double;
  private readonly pressure: Double;
  private readonly divergence: RT;
  private readonly texel: InstanceType<typeof THREE.Vector2>;
  private readonly m: Record<string, InstanceType<typeof THREE.ShaderMaterial>>;
  aspect = 1;

  constructor(renderer: InstanceType<typeof THREE.WebGLRenderer>, size = 128) {
    this.renderer = renderer;
    this.texel = new THREE.Vector2(1 / size, 1 / size);
    const make = () =>
      new THREE.WebGLRenderTarget(size, size, {
        type: THREE.HalfFloatType,
        format: THREE.RGBAFormat,
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        depthBuffer: false,
      });
    this.velocity = new Double(make);
    this.pressure = new Double(make);
    this.divergence = make();

    const mat = (frag: string, uniforms: Record<string, unknown>) =>
      new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: frag, uniforms: uniforms as never, depthTest: false, depthWrite: false });
    this.m = {
      splat: mat(SPLAT, { uTarget: { value: null }, uAspect: { value: 1 }, uA: { value: new THREE.Vector2() }, uB: { value: new THREE.Vector2() }, uValue: { value: new THREE.Vector3() }, uRadius: { value: 0.3 } }),
      advect: mat(ADVECT, { uVelocity: { value: null }, uDt: { value: 0.016 }, uDissipation: { value: 2.6 } }),
      divergence: mat(DIVERGENCE, { uVelocity: { value: null }, uTexel: { value: this.texel } }),
      pressure: mat(PRESSURE, { uPressure: { value: null }, uDivergence: { value: null }, uTexel: { value: this.texel } }),
      gradient: mat(GRADIENT, { uPressure: { value: null }, uVelocity: { value: null }, uTexel: { value: this.texel } }),
      decay: mat(DECAY, { uTexture: { value: null }, uValue: { value: 0.8 } }),
    };
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.m.advect);
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
    this.clear();
  }

  /** The velocity field: this is what the bar material reads. */
  get texture() {
    return this.velocity.read.texture;
  }

  private blit(material: InstanceType<typeof THREE.ShaderMaterial>, target: RT) {
    this.quad.material = material;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.scene, this.camera);
  }

  clear() {
    const prev = this.renderer.getRenderTarget();
    const color = new THREE.Color();
    this.renderer.getClearColor(color);
    const alpha = this.renderer.getClearAlpha();
    this.renderer.setClearColor(0x000000, 0);
    for (const t of [this.velocity.read, this.velocity.write, this.pressure.read, this.pressure.write, this.divergence]) {
      this.renderer.setRenderTarget(t);
      this.renderer.clear();
    }
    this.renderer.setClearColor(color, alpha);
    this.renderer.setRenderTarget(prev);
  }

  /** Stir the fluid along a pointer stroke from (ax, ay) to (bx, by), uv coordinates. Velocity in uv units per second. */
  splat(ax: number, ay: number, bx: number, by: number, vx: number, vy: number, radius = 0.3) {
    const u = this.m.splat.uniforms;
    u.uTarget.value = this.velocity.read.texture;
    u.uAspect.value = this.aspect;
    u.uA.value.set(ax, ay);
    u.uB.value.set(bx, by);
    u.uValue.value.set(vx, vy, 0);
    u.uRadius.value = radius;
    this.blit(this.m.splat, this.velocity.write);
    this.velocity.swap();
  }

  step(dt: number) {
    const prev = this.renderer.getRenderTarget();

    this.m.advect.uniforms.uVelocity.value = this.velocity.read.texture;
    this.m.advect.uniforms.uDt.value = dt;
    this.blit(this.m.advect, this.velocity.write);
    this.velocity.swap();

    this.m.divergence.uniforms.uVelocity.value = this.velocity.read.texture;
    this.blit(this.m.divergence, this.divergence);

    this.m.decay.uniforms.uTexture.value = this.pressure.read.texture;
    this.blit(this.m.decay, this.pressure.write);
    this.pressure.swap();

    // a single pressure iteration where a real solver does dozens
    this.m.pressure.uniforms.uDivergence.value = this.divergence.texture;
    this.m.pressure.uniforms.uPressure.value = this.pressure.read.texture;
    this.blit(this.m.pressure, this.pressure.write);
    this.pressure.swap();

    this.m.gradient.uniforms.uPressure.value = this.pressure.read.texture;
    this.m.gradient.uniforms.uVelocity.value = this.velocity.read.texture;
    this.blit(this.m.gradient, this.velocity.write);
    this.velocity.swap();

    this.renderer.setRenderTarget(prev);
  }

  dispose() {
    this.velocity.dispose();
    this.pressure.dispose();
    this.divergence.dispose();
    Object.values(this.m).forEach((m) => m.dispose());
    this.quad.geometry.dispose();
  }
}
