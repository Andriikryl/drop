/**
 * The bars: one instanced draw call, and glass faked entirely in the shader.
 *
 * MeshPhysicalMaterial transmission cannot work here: all 64 bars are one draw call and Three.js cannot depth-sort
 * instances against each other, so they stay opaque. Instead every optical cue is faked:
 *   screen-space refraction of a blurred backdrop, Fresnel, a cosine-palette "iridescence", and a fluid mask
 *   that decides how much of each bar's own colour is visible.
 */
import * as THREE from 'three';

export const COUNT = 64;
export const RADIUS = 0.46; // capsule radius: also half the bar's bounding-box height
export const LENGTH = 4.4; // straight part of the capsule
export const BAR_HEIGHT = RADIUS * 2; // vertical spacing: exactly one bounding-box height, so bars stack flush
export const HALF_LENGTH = LENGTH / 2 + RADIUS;

export interface Instances {
  positions: Float32Array;
  rotations: Float32Array;
  tintOffsets: Float32Array;
  strikeTimes: Float32Array;
}

export function createInstances(): Instances {
  const tintOffsets = new Float32Array(COUNT);
  // each bar carries ONE permanent number: its slot in the row, 0 at the bottom to 1 at the top
  for (let i = 0; i < COUNT; i++) tintOffsets[i] = i / (COUNT - 1);
  return {
    positions: new Float32Array(COUNT * 3),
    rotations: new Float32Array(COUNT * 4),
    tintOffsets,
    strikeTimes: new Float32Array(COUNT).fill(-1000), // "struck very long ago": the swing has decayed to zero
  };
}

export function createBarGeometry(inst: Instances) {
  // a capsule lying along Z (the helix tangent), like a rounded xylophone key
  const base = new THREE.CapsuleGeometry(RADIUS, LENGTH, 8, 24);
  base.rotateX(Math.PI / 2);

  const g = new THREE.InstancedBufferGeometry();
  g.index = base.index;
  g.setAttribute('position', base.getAttribute('position'));
  g.setAttribute('normal', base.getAttribute('normal'));
  g.setAttribute('uv', base.getAttribute('uv'));
  const dynamic = (data: Float32Array, size: number) => {
    const a = new THREE.InstancedBufferAttribute(data, size);
    a.setUsage(THREE.DynamicDrawUsage);
    return a;
  };
  g.setAttribute('aPos', dynamic(inst.positions, 3));
  g.setAttribute('aRot', dynamic(inst.rotations, 4));
  g.setAttribute('aTintOffset', new THREE.InstancedBufferAttribute(inst.tintOffsets, 1));
  g.setAttribute('aStrikeTime', dynamic(inst.strikeTimes, 1));
  g.instanceCount = COUNT;
  return g;
}

/** A prism ramp built at runtime: red, magenta, violet, blue, cyan. */
export function createGradientTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 1;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 256, 0);
  grad.addColorStop(0.0, '#ff0033');
  grad.addColorStop(0.3, '#ff00d4');
  grad.addColorStop(0.5, '#6a00ff');
  grad.addColorStop(0.8, '#0090ff');
  grad.addColorStop(1.0, '#00ffe1');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 1);
  const t = new THREE.CanvasTexture(canvas);
  t.wrapS = THREE.RepeatWrapping;
  return t;
}

const VERT = /* glsl */ `
attribute vec3 aPos;
attribute vec4 aRot;
attribute float aTintOffset;
attribute float aStrikeTime;

uniform float u_time;
uniform float u_swingScale;   // 0 turns the motion off (reduced motion) and changes nothing else
uniform vec3 u_swingAxis;
uniform float u_pivot;        // the bar swings about its end, at local z = u_pivot

varying vec3 vNormalV;
varying vec3 vViewV;
varying float vTintOffset;

const float SWING_DECAY = 3.0;
const float SWING_AMP = 0.38;
const float SWING_FREQ = 13.0;

vec3 qrot(vec4 q, vec3 v) {
  return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v);
}

void main() {
  // A damped pendulum written out in one line: give it the time since the strike, it returns an angle.
  // The CPU only ever notes WHEN each bar was hit, so 64 bars swing independently and it never knows.
  float dt = u_time - aStrikeTime;
  float env = step(0.0, dt) * exp(-dt * SWING_DECAY);
  float ang = env * SWING_AMP * sin(dt * SWING_FREQ) * u_swingScale;
  vec4 swing = vec4(normalize(u_swingAxis) * sin(ang * 0.5), cos(ang * 0.5));

  // swing first, in the bar's own frame and about its end, THEN place it on the helix:
  // the other order would make every bar orbit the centre of the helix
  vec3 p = qrot(swing, position - vec3(0.0, 0.0, u_pivot)) + vec3(0.0, 0.0, u_pivot);
  vec3 n = qrot(swing, normal);
  p = qrot(aRot, p) + aPos;
  n = qrot(aRot, n);

  vec4 world = modelMatrix * vec4(p, 1.0);
  vec4 view = viewMatrix * world;
  vNormalV = normalize(mat3(viewMatrix) * mat3(modelMatrix) * n);
  vViewV = normalize(-view.xyz);
  vTintOffset = aTintOffset;
  gl_Position = projectionMatrix * view;
}
`;

const FRAG = /* glsl */ `
precision highp float;

uniform sampler2D u_tBackdrop;   // blurred background
uniform sampler2D u_tFluid;      // fluid velocity: used only as a mask
uniform sampler2D u_tGradient;
uniform vec2 u_resolution;
uniform float u_refractStrength;
uniform float u_transmission;
uniform float u_fluidStrength;
uniform float u_tintWrap;

varying vec3 vNormalV;
varying vec3 vViewV;
varying float vTintOffset;

// three-stop ramp from ground to horizon to sky: stands in for an environment map, which would only
// matter at grazing angles, where a real HDR and a gradient are indistinguishable
vec3 skyRamp(vec3 n) {
  vec3 ground = vec3(0.70, 0.72, 0.80);
  vec3 horizon = vec3(0.97, 0.97, 1.00);
  vec3 sky = vec3(0.72, 0.85, 1.00);
  vec3 c = mix(ground, horizon, smoothstep(-0.9, 0.0, n.y));
  return mix(c, sky, smoothstep(0.0, 0.9, n.y));
}

void main() {
  vec2 screenUv = gl_FragCoord.xy / u_resolution;
  vec3 N = normalize(vNormalV);
  vec3 V = normalize(vViewV);

  // Every bar owns its colour. The fluid only decides how much of it you may see, sampled at THIS pixel,
  // so the reveal follows the shape of the swirl as it drifts and decays.
  float velocity = smoothstep(0.0, 0.2, length(texture2D(u_tFluid, screenUv).xy));
  float reveal = clamp(velocity * u_fluidStrength, 0.0, 1.0);
  vec3 tint = texture2D(u_tGradient, vec2(fract(vTintOffset * u_tintWrap), 0.5)).rgb;

  vec3 body = vec3(0.96, 0.97, 1.0);   // near-white at rest

  // transmission is one texture read; nudging it by the normal bends the background at the edges
  vec2 buv = screenUv + N.xy * u_refractStrength;
  vec3 trans = texture2D(u_tBackdrop, buv).rgb;
  trans = mix(trans, tint, reveal);
  // where colour is being revealed, let less milky backdrop through so it stays vivid
  vec3 frosted = mix(body, trans, u_transmission * (1.0 - 0.6 * reveal));

  // Fresnel: more sky at grazing angles gives the edges definition and lifts each bar off the background
  float fresnel = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 3.0);
  frosted = mix(frosted, skyRamp(N), fresnel * 0.6);

  // iridescence: a cosine palette standing in for thin-film interference; the phase depends on the normal,
  // acting as fake thickness variation so the interior is not one flat hue
  float phase = dot(N, V) * 2.4 + N.x * 0.8 + vTintOffset * 2.0;
  vec3 irid = 0.5 + 0.5 * cos(6.28318 * (phase + vec3(0.0, 0.33, 0.67)));
  frosted += irid * (0.05 + 0.12 * fresnel);

  // a cheap stand-in for contact shadow: bars shade the ones below them
  frosted *= 0.88 + 0.12 * smoothstep(-1.0, 0.6, N.y);

  gl_FragColor = vec4(frosted, 1.0);
}
`;

export interface BarUniforms {
  [key: string]: { value: unknown };
}

export function createBarUniforms(
  backdrop: InstanceType<typeof THREE.Texture>,
  fluid: InstanceType<typeof THREE.Texture>,
  gradient: InstanceType<typeof THREE.Texture>,
): BarUniforms {
  return {
    u_time: { value: 0 },
    u_swingScale: { value: 1 },
    u_swingAxis: { value: new THREE.Vector3(0, 1, 0) },
    u_pivot: { value: HALF_LENGTH },
    u_tBackdrop: { value: backdrop },
    u_tFluid: { value: fluid },
    u_tGradient: { value: gradient },
    u_resolution: { value: new THREE.Vector2(1, 1) },
    u_refractStrength: { value: 0.07 },
    u_transmission: { value: 0.8 },
    u_fluidStrength: { value: 2.4 },
    u_tintWrap: { value: 10 },
  };
}

export function createBarMaterial(uniforms: BarUniforms) {
  return new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: uniforms as never });
}
