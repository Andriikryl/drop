import * as THREE from 'three';
import type { DemoMount } from '../../lib/demos';
import { makeScenes } from './art';
import { FRAGMENT, VERTEX } from './shaders';

/* layout and look */
const THREADS = 26; // ribbons per card
const SEGMENTS = 21; // quads along each ribbon
const GAP = 28; // px between cards
const CARD_ASPECT = 0.8; // width / height
const BASE_SPEED = 70; // px/s, the strip drifts left on its own
const BG = '#ffffff';

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
/** Wrap into [-total/2, total/2]: a card leaving the left comes back at the right. */
const wrap = (x: number, total: number) => x - total * Math.round(x / total);

/**
 * One card as 26 independent ribbons. Each ribbon owns its vertices: in one big subdivided plane,
 * neighbouring strips would share vertices and could not move apart (you would get a rubbery membrane).
 */
function buildCardGeometry(width: number, height: number) {
  const position: number[] = [];
  const uv: number[] = [];
  const rim: number[] = [];
  const threadId: number[] = [];
  const index: number[] = [];

  for (let t = 0; t < THREADS; t++) {
    for (let row = 0; row < 2; row++) {
      // top and bottom edge of this ribbon
      const v = (t + row) / THREADS;
      for (let c = 0; c <= SEGMENTS; c++) {
        const u = c / SEGMENTS;
        position.push((u - 0.5) * width, (v - 0.5) * height, 0);
        uv.push(u, v); // still spans the whole card
        rim.push(row === 0 ? -1 : 1); // which edge of the ribbon
        threadId.push(t); // used as a random seed
      }
    }
    const base = t * 2 * (SEGMENTS + 1);
    for (let c = 0; c < SEGMENTS; c++) {
      const a = base + c;
      const b = a + 1;
      const d = a + SEGMENTS + 1;
      const e = d + 1;
      index.push(a, d, b, b, d, e);
    }
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('rim', new THREE.Float32BufferAttribute(rim, 1));
  g.setAttribute('threadId', new THREE.Float32BufferAttribute(threadId, 1));
  g.setIndex(index);
  return g;
}

async function start(container: HTMLElement): Promise<() => void> {
  const scenes = await makeScenes();

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true }); // throws without WebGL
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  // Full-screen page (position: fixed) or embedded in a project hero?
  const standalone = getComputedStyle(container).position === 'fixed';

  container.style.background = BG;
  container.style.overflow = 'hidden';
  // embedded: vertical swipes keep scrolling the page, sideways drags drive the strip
  container.style.touchAction = standalone ? 'none' : 'pan-y';
  const canvas = renderer.domElement;
  Object.assign(canvas.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', display: 'block' });
  container.append(canvas);

  const hint = document.createElement('div');
  hint.className = standalone ? 'label demo-hint' : 'label demo-hint demo-hint--right';
  hint.textContent = standalone ? 'Drag or scroll' : 'Drag sideways';
  container.append(hint);

  renderer.setClearColor(0xffffff, 0);
  const scene = new THREE.Scene();
  // orthographic, 1 world unit = 1 css px, so every distance in the shaders is in pixels
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -1000, 1000);
  camera.position.z = 10;

  const textures = scenes.map((c) => {
    const t = new THREE.CanvasTexture(c);
    t.anisotropy = 4;
    return t;
  });

  interface Card {
    mesh: InstanceType<typeof THREE.Mesh>;
    material: InstanceType<typeof THREE.ShaderMaterial>;
  }
  let cards: Card[] = [];
  let geometry: InstanceType<typeof THREE.BufferGeometry> | null = null;
  let vw = 1;
  let vh = 1;
  let cardW = 300;
  let pitch = 330;

  function clear() {
    for (const c of cards) {
      scene.remove(c.mesh);
      c.material.dispose();
    }
    geometry?.dispose();
    cards = [];
    geometry = null;
  }

  function build() {
    clear();
    const cardH = clamp(vh * 0.64, 220, 640);
    cardW = cardH * CARD_ASPECT;
    pitch = cardW + GAP;
    geometry = buildCardGeometry(cardW, cardH);
    const zone = vw * 0.26; // how much of each screen edge unravels

    cards = textures.map((map, i) => {
      const material = new THREE.ShaderMaterial({
        vertexShader: VERTEX,
        fragmentShader: FRAGMENT,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        uniforms: {
          uMap: { value: map },
          uHalf: { value: vw / 2 },
          uZone: { value: zone },
          uSeed: { value: i * 17.3 },
          uTime: { value: 0 },
          uThreads: { value: THREADS },
          uMotion: { value: reduced ? 0 : 1 },
        },
      });
      const mesh = new THREE.Mesh(geometry!, material);
      mesh.frustumCulled = false; // vertices are moved in the shader, so the bounding box lies
      scene.add(mesh);
      return { mesh, material };
    });
  }

  function resize() {
    vw = Math.max(1, container.clientWidth);
    vh = Math.max(1, container.clientHeight);
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
    renderer.setSize(vw, vh, false);
    camera.left = -vw / 2;
    camera.right = vw / 2;
    camera.top = vh / 2;
    camera.bottom = -vh / 2;
    camera.updateProjectionMatrix();
    build();
  }
  const ro = new ResizeObserver(resize);
  ro.observe(container);
  resize();

  /* --- the strip: it drifts on its own, drag/wheel adds speed that fades back --- */
  let offset = 0;
  let boost = 0; // extra px/s from the user
  let dragging = false;
  let lastX = 0;
  let lastT = 0;
  let dragVel = 0;

  const onDown = (e: PointerEvent) => {
    dragging = true;
    lastX = e.clientX;
    lastT = performance.now();
    dragVel = 0;
    boost = 0;
    container.setPointerCapture(e.pointerId);
  };
  const onMove = (e: PointerEvent) => {
    if (!dragging) return;
    const now = performance.now();
    const dx = e.clientX - lastX;
    offset += dx; // the strip follows the finger
    dragVel = dragVel * 0.6 + (dx / (Math.max(1, now - lastT) / 1000)) * 0.4;
    lastX = e.clientX;
    lastT = now;
  };
  const onUp = () => {
    if (!dragging) return;
    dragging = false;
    if (performance.now() - lastT < 80) boost = dragVel; // fling
  };
  const onWheel = (e: WheelEvent) => {
    const sideways = Math.abs(e.deltaX) > Math.abs(e.deltaY);
    if (!sideways && !standalone) return; // inside a page, vertical wheel scrolls the page
    e.preventDefault();
    boost -= (sideways ? e.deltaX : e.deltaY) * 1.2;
  };
  container.addEventListener('pointerdown', onDown);
  container.addEventListener('pointermove', onMove);
  container.addEventListener('pointerup', onUp);
  container.addEventListener('pointercancel', onUp);
  container.addEventListener('wheel', onWheel, { passive: false });

  /* only draw while the demo is on screen */
  let onScreen = true;
  const io = new IntersectionObserver(([entry]) => (onScreen = entry.isIntersecting));
  io.observe(container);

  let raf = 0;
  let last = performance.now();
  let time = 0;
  const frame = (now: number) => {
    raf = requestAnimationFrame(frame);
    const dt = clamp((now - last) / 1000, 0, 1 / 20);
    last = now;
    if (!onScreen) return;

    const drift = reduced ? 0 : -BASE_SPEED;
    if (!dragging) {
      offset += (drift + boost) * dt;
      boost *= Math.exp(-dt * 2.6); // the user's push fades, the drift stays
      if (Math.abs(boost) < 0.5) boost = 0;
    }
    time += dt;

    const total = cards.length * pitch;
    cards.forEach((c, i) => {
      const x = wrap(i * pitch + offset, total);
      c.mesh.position.x = x;
      c.mesh.visible = Math.abs(x) < vw / 2 + cardW; // off screen: skip
      c.material.uniforms.uTime.value = time;
    });

    // reduced motion: draw only while something moves
    if (reduced && !dragging && boost === 0) return;
    renderer.render(scene, camera);
  };
  raf = requestAnimationFrame(frame);

  return () => {
    cancelAnimationFrame(raf);
    ro.disconnect();
    io.disconnect();
    container.removeEventListener('pointerdown', onDown);
    container.removeEventListener('pointermove', onMove);
    container.removeEventListener('pointerup', onUp);
    container.removeEventListener('pointercancel', onUp);
    container.removeEventListener('wheel', onWheel);
    clear();
    textures.forEach((t) => t.dispose());
    renderer.dispose();
    canvas.remove();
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
  let disposed = false;
  let teardown: (() => void) | null = null;

  start(container)
    .then((stop) => {
      if (disposed) stop();
      else teardown = stop;
    })
    .catch((err) => {
      console.warn('[unwoven] could not start', err);
      if (!disposed) showMessage(container);
    });

  return () => {
    disposed = true;
    teardown?.();
  };
};

export default mount;
