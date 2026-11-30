import * as THREE from 'three';
import gsap from 'gsap';
import { Observer } from 'gsap/Observer';
import type { DemoMount } from '../../lib/demos';

gsap.registerPlugin(Observer);

/* tuning: the names follow the article */
const PLANE_GAP = 2.5; // distance between planes along Z
const CAMERA_START_Z = 3.4; // the camera sits this far in front of the first plane
const SCROLL_TO_WORLD = 0.012; // wheel/drag pixels to world units
const SCROLL_SMOOTHING = 3.2; // higher = the camera follows scroll more tightly (per second)
const VELOCITY_DAMPING = 5; // how long the "breath" lasts after the user stops
const VELOCITY_MAX = 1;
const VELOCITY_STOP = 0.002;
const PARALLAX = 0.18;
const DRIFT = 0.22;
const BREATH_TILT = 0.22;
const BREATH_SCALE = 0.06;

interface Item {
  seed: string;
  x: number;
  aspect: number; // width / height
  mood: { background: string; blob1: string; blob2: string }; // placeholder until the photo gives its own
  word: string;
  line: string;
}

const H = 1.3;
const ITEMS: Item[] = [
  { seed: 'depth-1', x: -1.1, aspect: 0.8, word: 'amber', line: 'slow light', mood: { background: '#fbe8cd', blob1: '#ffd56d', blob2: '#5d816a' } },
  { seed: 'depth-2', x: 1.0, aspect: 1.25, word: 'moss', line: 'quiet ground', mood: { background: '#e3ecdc', blob1: '#a8c48e', blob2: '#e9b872' } },
  { seed: 'depth-3', x: -0.8, aspect: 0.75, word: 'dusk', line: 'last colour', mood: { background: '#e6def0', blob1: '#b69be0', blob2: '#f2a98c' } },
  { seed: 'depth-4', x: 1.15, aspect: 0.8, word: 'coral', line: 'warm tide', mood: { background: '#fbe0da', blob1: '#f4907d', blob2: '#8ab9c9' } },
  { seed: 'depth-5', x: -1.0, aspect: 1.2, word: 'tide', line: 'cold glass', mood: { background: '#dcebf1', blob1: '#7fb8cf', blob2: '#f1d49a' } },
  { seed: 'depth-6', x: 0.7, aspect: 0.75, word: 'clay', line: 'dry earth', mood: { background: '#efe0d2', blob1: '#c98e66', blob2: '#8fa383' } },
];

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const smooth = (t: number) => t * t * (3 - 2 * t);

const BG_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 1.0, 1.0); // always fills the screen, behind everything
}`;

const BG_FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform vec3 uBgColor;
uniform vec3 uBlob1Color;
uniform vec3 uBlob2Color;
uniform float uTime;
uniform float uAspect;
uniform float uVelocityIntensity;
const float uBlobRadius = 0.75;
const float uBlobRadiusSecondary = 0.65;
const float uBlobStrength = 0.9;
const float uNoiseStrength = 0.05;

float random(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }

void main() {
  vec2 uv = vec2(vUv.x * uAspect, vUv.y);
  vec3 color = uBgColor;
  // two soft blobs drifting slowly with time
  vec2 c1 = vec2((0.28 + 0.12 * sin(uTime * 0.21)) * uAspect, 0.68 + 0.1 * cos(uTime * 0.17));
  vec2 c2 = vec2((0.74 + 0.1 * cos(uTime * 0.15)) * uAspect, 0.3 + 0.12 * sin(uTime * 0.23));
  float b1 = smoothstep(uBlobRadius, 0.0, distance(uv, c1));
  float b2 = smoothstep(uBlobRadiusSecondary, 0.0, distance(uv, c2));
  vec3 s1 = mix(uBlob1Color, uBgColor, 0.35);
  vec3 s2 = mix(uBlob2Color, uBgColor, 0.35);
  color = mix(color, s1, b1 * uBlobStrength);
  color = mix(color, s2, b2 * uBlobStrength);
  // fast scroll lifts the brightness slightly
  color += uVelocityIntensity * 0.10;
  // film grain
  color += (random(vUv * vec2(1387.13, 947.91)) - 0.5) * uNoiseStrength;
  gl_FragColor = vec4(color, 1.0);
}`;

/** A palette read from the photo itself: tinted background, the most vivid colour, and a turned-hue accent. */
function paletteFromImage(img: HTMLImageElement) {
  const c = document.createElement('canvas');
  c.width = c.height = 16;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0, 16, 16);
  const d = ctx.getImageData(0, 0, 16, 16).data;
  const avg = new THREE.Color(0, 0, 0);
  let best = new THREE.Color();
  let bestS = -1;
  const hsl = { h: 0, s: 0, l: 0 };
  for (let i = 0; i < d.length; i += 4) {
    const col = new THREE.Color().setRGB(d[i] / 255, d[i + 1] / 255, d[i + 2] / 255, THREE.SRGBColorSpace);
    avg.r += col.r; avg.g += col.g; avg.b += col.b;
    col.getHSL(hsl);
    const score = hsl.s * (1 - Math.abs(hsl.l - 0.55));
    if (score > bestS) { bestS = score; best = col; }
  }
  const n = d.length / 4;
  avg.setRGB(avg.r / n, avg.g / n, avg.b / n);
  const bg = avg.clone().lerp(new THREE.Color(1, 1, 1), 0.78);
  const b1 = best.clone().lerp(new THREE.Color(1, 1, 1), 0.2);
  const b2 = new THREE.Color();
  best.getHSL(hsl);
  b2.setHSL((hsl.h + 0.5) % 1, clamp(hsl.s, 0.25, 0.7), 0.62);
  return { bg, b1, b2 };
}

function start(container: HTMLElement): () => void {
  const standalone = getComputedStyle(container).position === 'fixed';
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

  const renderer = new THREE.WebGLRenderer({ antialias: true }); // throws without WebGL
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  container.style.overflow = 'hidden';
  // embedded: vertical swipes keep scrolling the page, only sideways ones move through the gallery
  container.style.touchAction = standalone ? 'none' : 'pan-y';
  const canvas = renderer.domElement;
  Object.assign(canvas.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', display: 'block' });
  container.append(canvas);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 60);

  /* moods: each item owns three colours, the background blends between neighbours */
  const moods = ITEMS.map((it) => ({
    background: new THREE.Color(it.mood.background),
    blob1: new THREE.Color(it.mood.blob1),
    blob2: new THREE.Color(it.mood.blob2),
  }));

  /* background: one full-screen quad driven by a shader */
  const bgUniforms = {
    uBgColor: { value: moods[0].background.clone() },
    uBlob1Color: { value: moods[0].blob1.clone() },
    uBlob2Color: { value: moods[0].blob2.clone() },
    uTime: { value: 0 },
    uAspect: { value: 1 },
    uVelocityIntensity: { value: 0 },
  };
  const bgMaterial = new THREE.ShaderMaterial({ vertexShader: BG_VERT, fragmentShader: BG_FRAG, uniforms: bgUniforms, depthTest: false, depthWrite: false });
  const bg = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), bgMaterial);
  bg.frustumCulled = false;
  bg.renderOrder = -1;
  scene.add(bg);

  /* the planes, stacked along -Z */
  const geometry = new THREE.PlaneGeometry(1, 1);
  const textures: InstanceType<typeof THREE.Texture>[] = [];
  const planes = ITEMS.map((it, i) => {
    const material = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.scale.set(H * it.aspect, H, 1);
    mesh.position.set(it.x, 0, -i * PLANE_GAP);
    scene.add(mesh);
    return { mesh, material, baseX: it.x, scale: new THREE.Vector2(H * it.aspect, H) };
  });

  /* real photos from Picsum; the mood is then read from each photo */
  let disposed = false;
  ITEMS.forEach((it, i) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    img.onload = () => {
      if (disposed) return;
      const tex = new THREE.Texture(img);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;
      tex.needsUpdate = true;
      textures.push(tex);
      planes[i].material.map = tex;
      planes[i].material.needsUpdate = true;
      const p = paletteFromImage(img);
      moods[i].background.copy(p.bg);
      moods[i].blob1.copy(p.b1);
      moods[i].blob2.copy(p.b2);
    };
    const w = Math.round(640 * Math.min(1, it.aspect));
    const h = Math.round(w / it.aspect);
    img.src = `https://picsum.photos/seed/${it.seed}/${w}/${h}`;
  });

  /* editorial label: follows the same depth value as everything else */
  const label = document.createElement('div');
  label.className = 'depth-label';
  const word = document.createElement('div');
  word.className = 'label';
  const line = document.createElement('div');
  line.className = 'label depth-label__line';
  const chip = document.createElement('div');
  chip.className = 'label depth-label__chip';
  label.append(word, line, chip);
  container.append(label);

  const hint = document.createElement('div');
  hint.className = 'label demo-hint demo-hint--right';
  hint.textContent = standalone ? 'Scroll or drag to move through the gallery' : 'Drag sideways to move through';
  container.append(hint);

  /* scroll: raw target, smoothed current, velocity as a reusable signal */
  const maxScroll = (ITEMS.length - 1) * PLANE_GAP;
  let scrollTarget = 0;
  let scrollCurrent = 0;
  let velocity = 0;
  let drift = 0; // -1..1, direction of the last gesture
  let driftCurrent = 0;
  const pointer = { x: 0, y: 0, tx: 0, ty: 0 };

  const observer = Observer.create({
    target: container,
    type: 'wheel,touch,pointer',
    onChange: (self) => {
      let delta = self.deltaY;
      if (!standalone) delta = Math.abs(self.deltaX) > Math.abs(self.deltaY) ? -self.deltaX : 0; // vertical belongs to the page
      if (standalone && self.event.type.startsWith('pointer')) delta = -self.deltaY; // dragging up moves forward
      if (delta === 0) return;
      scrollTarget = clamp(scrollTarget + delta * SCROLL_TO_WORLD, 0, maxScroll);
      drift = clamp(delta / 60, -1, 1);
    },
  });

  const onMove = (e: PointerEvent) => {
    const r = container.getBoundingClientRect();
    pointer.tx = ((e.clientX - r.left) / r.width) * 2 - 1;
    pointer.ty = -(((e.clientY - r.top) / r.height) * 2 - 1);
  };
  const onLeave = () => {
    pointer.tx = pointer.ty = 0;
  };
  container.addEventListener('pointermove', onMove);
  container.addEventListener('pointerleave', onLeave);

  function resize() {
    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    bgUniforms.uAspect.value = w / h;
  }
  const ro = new ResizeObserver(resize);
  ro.observe(container);
  resize();

  let onScreen = true;
  const io = new IntersectionObserver(([e]) => (onScreen = e.isIntersecting));
  io.observe(container);

  const tmpA = new THREE.Color();
  const tmpB = new THREE.Color();
  let lastWord = -1;
  let raf = 0;
  let last = performance.now();
  let time = 0;

  const frame = (now: number) => {
    raf = requestAnimationFrame(frame);
    const dt = clamp((now - last) / 1000, 0.001, 1 / 20);
    last = now;
    if (!onScreen) return;
    if (!reduced) time += dt;

    // smoothed scroll, frame-rate independent
    const prev = scrollCurrent;
    scrollCurrent += (scrollTarget - scrollCurrent) * (1 - Math.exp(-SCROLL_SMOOTHING * dt));
    scrollCurrent = clamp(scrollCurrent, 0, maxScroll);

    // velocity: how fast the camera moved, damped, clamped, snapped to zero at rest
    const raw = (scrollCurrent - prev) / dt / 4; // world units per second, scaled into about 0..1
    velocity += (raw - velocity) * (1 - Math.exp(-VELOCITY_DAMPING * dt));
    velocity = clamp(velocity, -VELOCITY_MAX, VELOCITY_MAX);
    if (Math.abs(velocity) < VELOCITY_STOP) velocity = 0;
    const breath = reduced ? 0 : Math.abs(velocity);

    drift *= Math.exp(-3 * dt); // the gesture fades; the planes float back to centre
    driftCurrent += (drift - driftCurrent) * (1 - Math.exp(-6 * dt));
    pointer.x += (pointer.tx - pointer.x) * (1 - Math.exp(-5 * dt));
    pointer.y += (pointer.ty - pointer.y) * (1 - Math.exp(-5 * dt));

    camera.position.z = CAMERA_START_Z - scrollCurrent;

    /* mood: blend the palettes of the two planes the camera is between */
    const progress = scrollCurrent / PLANE_GAP;
    const i = Math.min(ITEMS.length - 1, Math.floor(progress));
    const j = Math.min(ITEMS.length - 1, i + 1);
    const blend = smooth(progress - i > 1 ? 1 : progress - i);
    bgUniforms.uBgColor.value.copy(tmpA.copy(moods[i].background).lerp(tmpB.copy(moods[j].background), blend));
    bgUniforms.uBlob1Color.value.copy(tmpA.copy(moods[i].blob1).lerp(tmpB.copy(moods[j].blob1), blend));
    bgUniforms.uBlob2Color.value.copy(tmpA.copy(moods[i].blob2).lerp(tmpB.copy(moods[j].blob2), blend));
    bgUniforms.uTime.value = time;
    bgUniforms.uVelocityIntensity.value = breath;

    /* micro motion: parallax (pointer), drift (gesture direction), breath (speed) */
    planes.forEach((p, k) => {
      const dist = Math.abs(progress - k);
      const influence = clamp(1 - dist / 2, 0, 1); // nearby planes move more
      p.mesh.position.x = p.baseX + pointer.x * PARALLAX * (0.4 + influence);
      p.mesh.position.y = pointer.y * PARALLAX * (0.4 + influence) + driftCurrent * DRIFT * influence;
      p.mesh.rotation.x = pointer.y * BREATH_TILT * breath * influence;
      p.mesh.rotation.y = -pointer.x * BREATH_TILT * breath * influence;
      const pulse = 1 + BREATH_SCALE * breath * influence;
      p.mesh.scale.set(p.scale.x * pulse, p.scale.y * pulse, 1);
    });

    /* label follows the nearest plane */
    const near = Math.round(progress);
    if (near !== lastWord) {
      lastWord = near;
      word.textContent = ITEMS[near].word;
      line.textContent = ITEMS[near].line;
    }
    chip.textContent = '#' + tmpA.copy(moods[near].blob1).getHexString().toUpperCase();
    chip.style.setProperty('--chip', '#' + tmpA.getHexString());
    label.style.opacity = String(1 - clamp(Math.abs(progress - near) * 2.2, 0, 1));

    renderer.render(scene, camera);
  };
  raf = requestAnimationFrame(frame);

  return () => {
    disposed = true;
    cancelAnimationFrame(raf);
    observer.kill();
    ro.disconnect();
    io.disconnect();
    container.removeEventListener('pointermove', onMove);
    container.removeEventListener('pointerleave', onLeave);
    geometry.dispose();
    bg.geometry.dispose();
    bgMaterial.dispose();
    planes.forEach((p) => p.material.dispose());
    textures.forEach((t) => t.dispose());
    renderer.dispose();
    canvas.remove();
    label.remove();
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
    console.warn('[depth-gallery] could not start', err);
    showMessage(container);
  }
};

export default mount;
