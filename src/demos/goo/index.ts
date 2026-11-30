import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import type { DemoMount } from '../../lib/demos';
import { createMusic, BAND_COUNT } from './music';
import { deformBlob } from './deform';

const BG = 0xe9e4dc;
const BASE_RADIUS = 1.64;

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** Frame-rate independent version of lerp(a, b, ease) written for 60 fps. */
const damp = (a: number, b: number, ease: number, dt: number) => lerp(a, b, 1 - Math.pow(1 - ease, dt * 60));

function makeGeometry(detail: number) {
  let g: THREE.BufferGeometry = new THREE.IcosahedronGeometry(1, detail);
  g.deleteAttribute('normal');
  g.deleteAttribute('uv');
  g = mergeVertices(g); // indexed, so computed normals are smooth
  const dirs = Float32Array.from(g.attributes.position.array as Float32Array);
  return { g, dirs };
}

/** The article's mapping from audio bands to separate motion channels, condensed. */
function reactive(s: { isActive: boolean; low: number; mid: number; high: number; midPulse: number; lowPulse: number }) {
  const low = s.isActive ? s.low : 0;
  const lowPulse = s.isActive ? s.lowPulse : 0;
  const mid = s.isActive ? s.mid : 0;
  const midPulse = s.isActive ? s.midPulse : 0;
  const highSoft = Math.min(s.isActive ? s.high : 0, 0.38);
  const midSoft = Math.min(mid, 0.72);
  const crowd = Math.min(1, midSoft * 0.58 + highSoft * 0.86); // busy tracks should not make everything jump
  const lowDominance = Math.min(1, Math.max(0, low - (midSoft * 0.22 + highSoft * 0.32)) * 4.4);
  const kickLift = Math.max(0, lowPulse - (midSoft * 0.12 + highSoft * 0.09));
  const kickHit = Math.min(1, kickLift * 4);
  const dominantKick = kickHit * Math.max(0.45, lowDominance, 1 - crowd * 0.26);
  const highOnly = Math.min(1, Math.max(0, highSoft - midSoft * 0.72) * 3.4); // hats alone stay small
  const clap = midPulse * Math.max(0, midSoft * 1.2 - highOnly * 0.28) * (1 - crowd * 0.34) * 0.54;
  const impact = Math.min(1, dominantKick + clap);
  return {
    impact,
    limb: Math.min(1, dominantKick * 0.8 + clap * 1.2),
    spread: 1 + impact * 0.58,
    surface: midSoft * 0.045 + highSoft * 0.035 + impact * 0.32,
    ripple: highSoft * 0.24 + impact * 0.58,
    flow: 1 + midSoft * 0.015 + highSoft * 0.055 + impact * 0.085,
  };
}

function start(container: HTMLElement): () => void {
  const standalone = getComputedStyle(container).position === 'fixed';
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

  const renderer = new THREE.WebGLRenderer({ antialias: true }); // throws without WebGL
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.setClearColor(BG, 1);
  container.style.overflow = 'hidden';
  container.style.background = '#' + BG.toString(16);
  container.style.touchAction = standalone ? 'none' : 'pan-y'; // embedded: vertical swipes keep scrolling the page
  const canvas = renderer.domElement;
  Object.assign(canvas.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', display: 'block' });
  container.append(canvas);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 50);
  camera.position.set(0, 0, 8);

  // a studio-like environment gives the glass something to refract and reflect
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTexture = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTexture;

  const group = new THREE.Group();
  scene.add(group);

  const shell = makeGeometry(5);
  const shellMaterial = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    transmission: 1,
    thickness: 0.5,
    ior: 1.35,
    roughness: 0.03,
    metalness: 0,
    clearcoat: 1,
    clearcoatRoughness: 0.05,
    attenuationColor: new THREE.Color(0xffc9a0),
    attenuationDistance: 4,
  });
  const shellMesh = new THREE.Mesh(shell.g, shellMaterial);
  shellMesh.frustumCulled = false;

  const core = makeGeometry(4);
  const coreMaterial = new THREE.MeshStandardMaterial({ color: 0xff5a1f, roughness: 0.38, metalness: 0.05, emissive: 0xff3a00, emissiveIntensity: 0.18 });
  const coreMesh = new THREE.Mesh(core.g, coreMaterial);
  coreMesh.frustumCulled = false;
  group.add(coreMesh, shellMesh);

  /* UI */
  const music = createMusic();
  const bar = document.createElement('div');
  bar.className = 'demo-bar';
  const musicButton = document.createElement('button');
  musicButton.type = 'button';
  musicButton.className = 'label';
  musicButton.textContent = 'Music: off';
  const morphButton = document.createElement('button');
  morphButton.type = 'button';
  morphButton.className = 'label';
  morphButton.textContent = 'Shape: blob';
  bar.append(musicButton, morphButton);
  container.append(bar);

  const hint = document.createElement('div');
  hint.className = 'label demo-hint demo-hint--right';
  hint.style.bottom = 'calc(var(--s) + 21px)';
  hint.textContent = standalone ? 'Scroll to morph, drag to turn, press Music' : 'Drag to turn, press Music';
  container.append(hint);

  musicButton.addEventListener('click', async () => {
    if (music.playing) {
      music.stop();
      musicButton.textContent = 'Music: off';
      musicButton.classList.remove('is-active');
    } else {
      try {
        await music.start();
        musicButton.textContent = 'Music: on';
        musicButton.classList.add('is-active');
      } catch (err) {
        console.warn('[goo] audio could not start', err);
      }
    }
  });

  /* scroll morph target, drag rotation */
  let morphTarget = 0;
  let morph = 0;
  const setMorph = (v: number) => {
    morphTarget = clamp(v, 0, 1);
    const cube = morphTarget > 0.5;
    morphButton.textContent = cube ? 'Shape: cube' : 'Shape: blob';
    morphButton.classList.toggle('is-active', cube);
  };
  morphButton.addEventListener('click', () => setMorph(morphTarget > 0.5 ? 0 : 1));

  const onWheel = (e: WheelEvent) => {
    if (!standalone) return; // inside a page the wheel keeps scrolling the page
    e.preventDefault();
    setMorph(morphTarget + e.deltaY * 0.0009);
  };
  container.addEventListener('wheel', onWheel, { passive: false });

  let yaw = 0.4;
  let pitch = 0.15;
  let yawV = 0;
  let pitchV = 0;
  let dragging = false;
  let lastX = 0;
  let lastY = 0;
  const onDown = (e: PointerEvent) => {
    if ((e.target as HTMLElement).closest('.demo-bar')) return;
    dragging = true;
    lastX = e.clientX;
    lastY = e.clientY;
    container.setPointerCapture(e.pointerId);
  };
  const onMove = (e: PointerEvent) => {
    if (!dragging) return;
    yawV = (e.clientX - lastX) * 0.006;
    pitchV = (e.clientY - lastY) * 0.004;
    yaw += yawV;
    pitch = clamp(pitch + pitchV, -1.1, 1.1);
    lastX = e.clientX;
    lastY = e.clientY;
  };
  const onUp = () => (dragging = false);
  container.addEventListener('pointerdown', onDown);
  container.addEventListener('pointermove', onMove);
  container.addEventListener('pointerup', onUp);
  container.addEventListener('pointercancel', onUp);

  function resize() {
    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // keep the whole object in frame on narrow screens
    camera.position.z = w / h < 1 ? 8 / Math.max(0.55, w / h) : 8;
    camera.updateProjectionMatrix();
  }
  const ro = new ResizeObserver(resize);
  ro.observe(container);
  resize();

  let onScreen = true;
  const io = new IntersectionObserver(([entry]) => {
    onScreen = entry.isIntersecting;
    if (onScreen) music.resume();
    else music.suspend();
  });
  io.observe(container);

  /* eased music channels: fast attack, slow release, so the goo has weight */
  let easedImpact = 0;
  let easedLimb = 0;
  let easedSurface = 0;
  let easedRipple = 0;
  let easedSpread = 1;
  let easedFlow = 1;
  const easedBands: number[] = new Array(BAND_COUNT).fill(0);

  let raf = 0;
  let last = performance.now();
  let time = 0;
  const frame = (now: number) => {
    raf = requestAnimationFrame(frame);
    const dt = clamp((now - last) / 1000, 0.001, 1 / 20);
    last = now;
    if (!onScreen) return;
    if (!reduced) time += dt;

    morph = lerp(morph, morphTarget, 1 - Math.exp(-3.2 * dt));
    const state = music.update(dt);
    const r = reactive(state);
    const amount = reduced ? 0.35 : 1;
    easedImpact = damp(easedImpact, r.impact * amount, r.impact > easedImpact ? 0.55 : 0.09, dt);
    easedLimb = damp(easedLimb, r.limb * amount, r.limb > easedLimb ? 0.4 : lerp(0.06, 0.03, easedLimb), dt);
    easedSurface = damp(easedSurface, r.surface * amount, 0.12, dt);
    easedRipple = damp(easedRipple, r.ripple * amount, 0.12, dt);
    for (let b = 0; b < BAND_COUNT; b++) {
      const v = (state.isActive ? state.bands[b] : 0) * amount;
      easedBands[b] = damp(easedBands[b], v, v > easedBands[b] ? 0.6 : 0.1, dt); // quick attack, soft release
    }
    easedSpread = damp(easedSpread, r.spread, 0.14, dt);
    easedFlow = damp(easedFlow, r.flow, 0.1, dt);

    // the shell gets a softer share of the reaction so it stays clear; the core takes the movement
    const bump = lerp(1, 0.3, morph);
    deformBlob(shell.g, shell.dirs, time, {
      baseRadius: BASE_RADIUS,
      bumpScale: bump,
      spread: lerp(1, easedSpread, 0.28),
      lobeStrength: 1,
      surfaceBoost: easedSurface * 0.32,
      rippleShift: easedRipple * 0.36,
      kick: easedImpact * 0.35,
      limb: easedLimb * 0.3,
      flow: easedFlow,
      morph,
      maxRadius: 2.3,
      bands: easedBands,
      bandGain: 0.2,
    });
    deformBlob(core.g, core.dirs, time, {
      baseRadius: BASE_RADIUS * 0.46,
      bumpScale: bump * (1 + easedSurface * 0.8),
      spread: easedSpread,
      lobeStrength: 1 + easedLimb * 0.6,
      surfaceBoost: easedSurface,
      rippleShift: easedRipple,
      kick: easedImpact,
      limb: easedLimb,
      flow: easedFlow,
      morph,
      maxRadius: 1.58, // the core can never push through the shell
      bands: easedBands,
      bandGain: 0.55,
    });

    if (!dragging) {
      yawV *= Math.exp(-3 * dt);
      pitchV *= Math.exp(-3 * dt);
      yaw += yawV + (reduced ? 0 : dt * (0.1 + morph * 0.12));
      pitch = lerp(pitch, 0.15, 1 - Math.exp(-0.8 * dt));
    }
    group.rotation.set(pitch, yaw, 0);
    coreMaterial.emissiveIntensity = 0.18 + easedImpact * 0.5;

    renderer.render(scene, camera);
  };
  raf = requestAnimationFrame(frame);

  return () => {
    cancelAnimationFrame(raf);
    ro.disconnect();
    io.disconnect();
    container.removeEventListener('wheel', onWheel);
    container.removeEventListener('pointerdown', onDown);
    container.removeEventListener('pointermove', onMove);
    container.removeEventListener('pointerup', onUp);
    container.removeEventListener('pointercancel', onUp);
    music.dispose();
    shell.g.dispose();
    core.g.dispose();
    shellMaterial.dispose();
    coreMaterial.dispose();
    envTexture.dispose();
    pmrem.dispose();
    renderer.dispose();
    canvas.remove();
    bar.remove();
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
    console.warn('[goo] could not start', err);
    showMessage(container);
  }
};

export default mount;
