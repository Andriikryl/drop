import * as THREE from 'three';
import type { DemoMount } from '../../lib/demos';
import { Backdrop } from './backdrop';
import { Fluid } from './fluid';
import {
  BAR_HEIGHT, COUNT, HALF_LENGTH, RADIUS, createBarGeometry, createBarMaterial, createBarUniforms, createGradientTexture,
  createInstances,
} from './glass';
import { createSound } from './sound';

/* the helix */
const HELIX_RADIUS = 5.4;
const TURNS = 1.9; // a little under two full turns across the 64 bars
const THETA_STEP = (TURNS * Math.PI * 2) / COUNT;
const THETA_OFFSET = 0;
const TILT_FALLOFF = 1; // flattens (> 1) or raises (< 1) the lean of the bars
// each bar leans into the climb, like the handrail of a spiral staircase: rise over run
const TILT_X = Math.atan2(BAR_HEIGHT, HELIX_RADIUS * THETA_STEP * TILT_FALLOFF);
const HALF_HEIGHT = (COUNT * BAR_HEIGHT) / 2;

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
/** The recycling trick: a bar that leaves at one end reappears at the other. */
const wrap = (a: number, n: number) => ((a % n) + n) % n;

const BACKDROP_VERT = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.999, 1.0); }`;
const BACKDROP_FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D uTex;
void main() { gl_FragColor = vec4(texture2D(uTex, vUv).rgb, 1.0); }`;

function start(container: HTMLElement): () => void {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  // Full-screen page (position: fixed) or embedded in a project hero?
  const standalone = getComputedStyle(container).position === 'fixed';

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false }); // throws without WebGL
  renderer.autoClear = true;
  container.style.touchAction = 'none';
  container.style.overflow = 'hidden';
  container.style.background = '#f4f2fb';
  const canvas = renderer.domElement;
  Object.assign(canvas.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', display: 'block' });
  container.append(canvas);

  /* overlay: a sound toggle (audio needs a gesture) and a hint */
  const sound = createSound();
  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.className = 'label demo-toggle';
  toggle.setAttribute('aria-label', 'Turn sound on or off');
  toggle.textContent = 'Sound: off';
  const onToggle = async () => {
    await sound.enable(!sound.enabled);
    toggle.textContent = sound.enabled ? 'Sound: on' : 'Sound: off';
  };
  toggle.addEventListener('click', onToggle);
  container.append(toggle);

  const hint = document.createElement('div');
  hint.className = 'label demo-hint demo-hint--right';
  hint.style.bottom = 'calc(var(--s) + 21px)';
  hint.textContent = standalone ? 'Sweep across the bars, scroll to climb' : 'Sweep across the bars';
  container.append(hint);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 200);
  camera.position.set(0, 0, 40);

  /* layers of the effect */
  const backdrop = new Backdrop(renderer);
  const fluid = new Fluid(renderer, 128);
  const gradient = createGradientTexture();
  const inst = createInstances();
  const geometry = createBarGeometry(inst);
  const uniforms = createBarUniforms(backdrop.blurred, fluid.texture, gradient);
  uniforms.u_swingScale.value = reduced ? 0 : 1; // multiply the swing by zero: the bar still lights up and rings
  const material = createBarMaterial(uniforms);

  // the sharp background drawn behind everything (the same render that was blurred)
  const bgMaterial = new THREE.ShaderMaterial({
    vertexShader: BACKDROP_VERT,
    fragmentShader: BACKDROP_FRAG,
    uniforms: { uTex: { value: backdrop.sharp.texture } },
    depthTest: false,
    depthWrite: false,
  });
  const bg = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), bgMaterial);
  bg.frustumCulled = false;
  bg.renderOrder = -10;
  scene.add(bg);

  const bars = new THREE.Mesh(geometry, material);
  bars.frustumCulled = false; // positions live in the shader and in instance buffers
  // the whole helix is tilted and rolled so it enters top-left and leaves bottom-right, then scaled to fit
  bars.rotation.set(0.35, 0, 0.5);
  bars.scale.setScalar(0.82);
  scene.add(bars);

  /* ---- layout: the whole helix from ONE number (phase, in bar-index units) ---- */
  const euler = new THREE.Euler(0, 0, 0, 'YXZ'); // global turn first, then the lean on the bar's own X
  const quat = new THREE.Quaternion();
  function layout(phase: number) {
    for (let i = 0; i < COUNT; i++) {
      const s = wrap(i + phase, COUNT);
      const theta = s * THETA_STEP + THETA_OFFSET;
      inst.positions[i * 3] = HELIX_RADIUS * Math.cos(theta);
      inst.positions[i * 3 + 1] = s * BAR_HEIGHT - HALF_HEIGHT;
      inst.positions[i * 3 + 2] = HELIX_RADIUS * Math.sin(theta);
      euler.set(TILT_X, -theta, 0);
      quat.setFromEuler(euler);
      inst.rotations[i * 4] = quat.x;
      inst.rotations[i * 4 + 1] = quat.y;
      inst.rotations[i * 4 + 2] = quat.z;
      inst.rotations[i * 4 + 3] = quat.w;
    }
    geometry.getAttribute('aPos').needsUpdate = true;
    geometry.getAttribute('aRot').needsUpdate = true;
  }

  /* ---- picking: ray against each bar's box, with the ray pushed into the bar's local space ---- */
  const raycaster = new THREE.Raycaster();
  const ray = new THREE.Ray();
  const local = new THREE.Matrix4();
  const world = new THREE.Matrix4();
  const inverse = new THREE.Matrix4();
  const barPos = new THREE.Vector3();
  const barQuat = new THREE.Quaternion();
  const unit = new THREE.Vector3(1, 1, 1);
  const box = new THREE.Box3(new THREE.Vector3(-RADIUS, -RADIUS, -HALF_LENGTH), new THREE.Vector3(RADIUS, RADIUS, HALF_LENGTH));
  const hit = new THREE.Vector3();
  const ndcPoint = new THREE.Vector2();

  function pick(ndcX: number, ndcY: number): number {
    ndcPoint.set(ndcX, ndcY);
    raycaster.setFromCamera(ndcPoint, camera);
    bars.updateMatrixWorld();
    let best = -1;
    let bestDistance = Infinity;
    for (let i = 0; i < COUNT; i++) {
      barPos.set(inst.positions[i * 3], inst.positions[i * 3 + 1], inst.positions[i * 3 + 2]);
      barQuat.set(inst.rotations[i * 4], inst.rotations[i * 4 + 1], inst.rotations[i * 4 + 2], inst.rotations[i * 4 + 3]);
      local.compose(barPos, barQuat, unit);
      world.multiplyMatrices(bars.matrixWorld, local);
      inverse.copy(world).invert();
      ray.copy(raycaster.ray).applyMatrix4(inverse);
      if (ray.intersectBox(box, hit)) {
        const d = ray.origin.distanceTo(hit);
        if (d < bestDistance) {
          bestDistance = d;
          best = i;
        }
      }
    }
    return best;
  }

  /* ---- state ---- */
  const t0 = performance.now();
  let time = 0;
  let phase = 0;
  let phaseTarget = 0;
  let layoutPhase = Number.NaN;
  let dirty = true;
  let lastStrike = -1000;
  let lastHit = -1;
  let lastInput = -1e9;
  let fluidWasActive = false;
  let width = 1;
  let height = 1;

  const pointer = { ndcX: 0, ndcY: 0, u: 0, v: 0, on: false, t: performance.now() };
  let dragging = false;
  let lastDragY = 0;

  function strike(i: number) {
    inst.strikeTimes[i] = time; // the CPU only notes when the bar was hit, the shader does the swinging
    geometry.getAttribute('aStrikeTime').needsUpdate = true;
    lastStrike = time;
    sound.play(i, COUNT);
  }

  function pickAndStrike() {
    const i = pick(pointer.ndcX, pointer.ndcY);
    // notes fire when the cursor ENTERS a bar rather than while it sits there, like a real xylophone
    if (i >= 0 && i !== lastHit) strike(i);
    lastHit = i;
  }

  const toPointer = (e: PointerEvent) => {
    const r = container.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width;
    const y = (e.clientY - r.top) / r.height;
    return { ndcX: x * 2 - 1, ndcY: -(y * 2 - 1), u: x, v: 1 - y };
  };

  const onMove = (e: PointerEvent) => {
    const p = toPointer(e);
    const now = performance.now();
    const dt = Math.max(0.004, (now - pointer.t) / 1000);
    if (pointer.on) {
      // stir the fluid along the stroke from the previous position to this one
      let vx = (p.u - pointer.u) / dt;
      let vy = (p.v - pointer.v) / dt;
      const speed = Math.hypot(vx, vy);
      if (speed > 4) {
        vx *= 4 / speed;
        vy *= 4 / speed;
      }
      fluid.splat(pointer.u, pointer.v, p.u, p.v, vx, vy);
    }
    pointer.ndcX = p.ndcX;
    pointer.ndcY = p.ndcY;
    pointer.u = p.u;
    pointer.v = p.v;
    pointer.t = now;
    pointer.on = true;
    lastInput = now;

    if (dragging) {
      phaseTarget += (e.clientY - lastDragY) * 0.02;
      lastDragY = e.clientY;
    }
    pickAndStrike();
  };
  const onDown = (e: PointerEvent) => {
    dragging = true;
    lastDragY = e.clientY;
    container.setPointerCapture(e.pointerId);
  };
  const onUp = () => {
    dragging = false;
  };
  const onLeave = () => {
    pointer.on = false;
    lastHit = -1;
  };
  const onWheel = (e: WheelEvent) => {
    if (!standalone) return; // inside a page the wheel keeps scrolling the page
    e.preventDefault();
    phaseTarget += e.deltaY * 0.012;
    lastInput = performance.now();
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowRight') phaseTarget += 2;
    else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') phaseTarget -= 2;
  };
  container.addEventListener('pointermove', onMove);
  container.addEventListener('pointerdown', onDown);
  container.addEventListener('pointerup', onUp);
  container.addEventListener('pointercancel', onUp);
  container.addEventListener('pointerleave', onLeave);
  container.addEventListener('wheel', onWheel, { passive: false });
  addEventListener('keydown', onKey);

  function resize() {
    width = Math.max(1, container.clientWidth);
    height = Math.max(1, container.clientHeight);
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    // keep the whole helix in frame on tall (phone) and wide screens
    camera.position.z = Math.max(40, 40 * (1.25 / camera.aspect));
    camera.updateProjectionMatrix();
    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    uniforms.u_resolution.value.copy(size);
    fluid.aspect = camera.aspect;
    backdrop.resize(size.x, size.y); // static, so it only re-renders on resize
    layoutPhase = Number.NaN;
    dirty = true;
  }
  const ro = new ResizeObserver(resize);
  ro.observe(container);
  resize();

  /* only draw while the demo is on screen */
  let onScreen = true;
  const io = new IntersectionObserver(([entry]) => (onScreen = entry.isIntersecting));
  io.observe(container);

  let raf = 0;
  let last = performance.now();
  const frame = (now: number) => {
    raf = requestAnimationFrame(frame);
    const dt = clamp((now - last) / 1000, 0, 1 / 20);
    last = now;
    if (!onScreen) return;
    time = (now - t0) / 1000;

    // scroll: damp, not lerp, so it settles at the same speed on 60 Hz and 120 Hz screens
    phase = THREE.MathUtils.damp(phase, phaseTarget, 5, dt);
    if (Math.abs(phaseTarget - phase) < 0.0005) phase = phaseTarget;
    const scrolled = phase !== layoutPhase;
    if (scrolled) {
      layout(phase); // buffers are rewritten only when the eased phase has actually moved
      layoutPhase = phase;
      if (pointer.on && !dragging) pickAndStrike(); // bars sliding under a resting cursor ring too
    }

    // idle gating: skip the fluid solve and the whole frame when nothing is happening
    const fluidActive = now - lastInput < 3000;
    const swinging = time - lastStrike < 2.6;
    if (fluidWasActive && !fluidActive) {
      fluid.clear(); // nothing left to show: start the next sweep from a clean field
      dirty = true;
    }
    fluidWasActive = fluidActive;
    if (!(scrolled || fluidActive || swinging || dirty)) return;
    dirty = false;

    uniforms.u_time.value = time;
    if (fluidActive) fluid.step(dt);
    uniforms.u_tFluid.value = fluid.texture;
    renderer.setRenderTarget(null);
    renderer.render(scene, camera);
  };
  raf = requestAnimationFrame(frame);

  return () => {
    cancelAnimationFrame(raf);
    ro.disconnect();
    io.disconnect();
    container.removeEventListener('pointermove', onMove);
    container.removeEventListener('pointerdown', onDown);
    container.removeEventListener('pointerup', onUp);
    container.removeEventListener('pointercancel', onUp);
    container.removeEventListener('pointerleave', onLeave);
    container.removeEventListener('wheel', onWheel);
    removeEventListener('keydown', onKey);
    toggle.removeEventListener('click', onToggle);
    sound.dispose();
    fluid.dispose();
    backdrop.dispose();
    gradient.dispose();
    geometry.dispose();
    material.dispose();
    bgMaterial.dispose();
    bg.geometry.dispose();
    renderer.dispose();
    canvas.remove();
    toggle.remove();
    hint.remove();
  };
}

function showMessage(container: HTMLElement) {
  const msg = document.createElement('div');
  msg.className = 'label demo-message';
  msg.textContent = 'This demo needs WebGL, which this browser does not provide.';
  container.append(msg);
}

const mount: DemoMount = (container) => {
  try {
    return start(container);
  } catch (err) {
    console.warn('[xylophone] could not start', err);
    showMessage(container);
  }
};

export default mount;
