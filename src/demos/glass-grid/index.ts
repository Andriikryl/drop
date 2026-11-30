import type { DemoMount } from '../../lib/demos';
import { ART_COUNT, makeArt, makeEnvironment } from './art';
import { createGlassMaterial, createGlassUniforms } from './glass';
import { createDrag } from './drag';

/* grid on a sphere */
// Both are multiples of the picture pattern's period (10), so neighbours differ even across the wrap seam.
const COLS = 20;
const ROWS = 10;
const CARD_W = 2.3;
const CARD_H = 2.9;
const PITCH_X = 2.7; // card + gap
const PITCH_Y = 3.3;
const RADIUS = 12; // sphere radius: grid distances are treated as distances walked along it
const FOV = 38;
const MIN_DISTANCE = 12;
const BG = 0x07080c;

/* liquid: every card follows the drag through its own slightly underdamped spring */
const SPRING = 130; // 1/s^2
const DAMPING_RATIO = 0.5; // below 1 = overshoot and ripple
const MAX_LAG = 0.5; // world units: how far a card may trail behind (soft limit)

const TOTAL_X = COLS * PITCH_X;
const TOTAL_Y = ROWS * PITCH_Y;

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
/** Wrap a distance into [-total/2, total/2]: a card leaving one edge re-enters at the other. */
const wrap = (x: number, total: number) => x - total * Math.round(x / total);

interface Card {
  ci: number;
  cj: number;
  mesh: InstanceType<typeof import('three/webgpu')['Mesh']>;
  px: number; // spring state (follows the camera position)
  py: number;
  vx: number;
  vy: number;
  gx: number; // last wrapped grid position, used to pick the spring stiffness
  gy: number;
}

async function start(container: HTMLElement): Promise<() => void> {
  const THREE = await import('three/webgpu');
  const TSL = await import('three/tsl');
  const art = await makeArt();

  const renderer = new THREE.WebGPURenderer({ antialias: true });
  await renderer.init(); // throws when neither WebGPU nor WebGL2 is available

  // Full-screen page (position: fixed) or embedded in a project hero?
  const standalone = getComputedStyle(container).position === 'fixed';
  container.style.touchAction = 'none';
  container.style.overflow = 'hidden';
  container.style.background = `#${BG.toString(16).padStart(6, '0')}`;
  const canvas = renderer.domElement;
  Object.assign(canvas.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', display: 'block' });
  container.append(canvas);

  const hint = document.createElement('div');
  hint.className = standalone ? 'label demo-hint' : 'label demo-hint demo-hint--right';
  hint.textContent = standalone ? 'Drag or scroll' : 'Drag to explore';
  container.append(hint);

  renderer.setClearColor(BG, 1);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 200);

  /* textures and one shared set of uniforms: tweak one value and every card changes */
  const textures = art.map((c) => {
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  });
  const envTexture = new THREE.CanvasTexture(makeEnvironment());
  envTexture.colorSpace = THREE.SRGBColorSpace;

  const uniforms = createGlassUniforms(THREE, TSL, { cardWidth: CARD_W, cardHeight: CARD_H });
  const materials = textures.map((t) => createGlassMaterial(THREE, TSL, t, envTexture, uniforms));
  const geometry = new THREE.PlaneGeometry(CARD_W, CARD_H, 1, 1);

  const cards: Card[] = [];
  for (let cj = 0; cj < ROWS; cj++) {
    for (let ci = 0; ci < COLS; ci++) {
      // step 3 along a row, 7 down a column: no two neighbours (also across the wrap) share a picture
      const artIndex = (ci * 3 + cj * 7) % ART_COUNT;
      const mesh = new THREE.Mesh(geometry, materials[artIndex]);
      mesh.rotation.order = 'YXZ';
      mesh.frustumCulled = false;
      scene.add(mesh);
      cards.push({ ci, cj, mesh, px: 0, py: 0, vx: 0, vy: 0, gx: 0, gy: 0 });
    }
  }

  let vw = 1;
  let vh = 1;
  let unitsPerPx = 0.01;
  let dirty = true;
  let warmup = 120; // keep drawing for a moment so slow shader compilation cannot leave a blank frame

  const drag = createDrag(container, () => unitsPerPx, () => ({ x: PITCH_X, y: PITCH_Y }), standalone);

  function resize() {
    vw = Math.max(1, container.clientWidth);
    vh = Math.max(1, container.clientHeight);
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
    renderer.setSize(vw, vh, false);
    const aspect = vw / vh;
    const tanHalf = Math.tan((FOV * Math.PI) / 360);
    // keep a comfortable number of columns in view on wide and on narrow screens
    const halfWidth = clamp(aspect * 3.8, 3.6, 6.2);
    const distance = Math.max(MIN_DISTANCE, halfWidth / (tanHalf * aspect));
    camera.aspect = aspect;
    camera.position.set(0, 0, distance);
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();
    unitsPerPx = (2 * distance * tanHalf) / vh; // world units per CSS px on the centre plane
    dirty = true;
  }
  const ro = new ResizeObserver(resize);
  ro.observe(container);
  resize();

  let raf = 0;
  let last = performance.now();
  const frame = (now: number) => {
    raf = requestAnimationFrame(frame);
    const dt = clamp((now - last) / 1000, 1 / 240, 1 / 30);
    last = now;

    const cam = drag.tick(dt);
    let awake = cam.moving || dirty || warmup > 0;
    if (warmup > 0) warmup--;

    const h = dt / 2; // two substeps keep the stiff springs stable
    for (const c of cards) {
      // outer cards are a little softer, so the wobble ripples outward from the middle
      const r = clamp(Math.hypot(c.gx / 6, c.gy / 5), 0, 1);
      const k = SPRING * (1 - 0.3 * r);
      const damp = 2 * DAMPING_RATIO * Math.sqrt(k);
      for (let s = 0; s < 2; s++) {
        c.vx += (k * (cam.x - c.px) - damp * c.vx) * h;
        c.vy += (k * (cam.y - c.py) - damp * c.vy) * h;
        c.px += c.vx * h;
        c.py += c.vy * h;
      }

      // how far this card trails the camera (soft-limited), then its place on the sphere
      const lagX = MAX_LAG * Math.tanh((cam.x - c.px) / MAX_LAG);
      const lagY = MAX_LAG * Math.tanh((cam.y - c.py) / MAX_LAG);
      const x = wrap((c.ci - (COLS - 1) / 2) * PITCH_X - cam.x + lagX, TOTAL_X);
      const y = wrap((c.cj - (ROWS - 1) / 2) * PITCH_Y - cam.y + lagY, TOTAL_Y);
      c.gx = x;
      c.gy = y;

      const theta = x / RADIUS; // longitude
      const phi = y / RADIUS; // latitude
      const visible = Math.abs(theta) < 1.15 && Math.abs(phi) < 1.0;
      c.mesh.visible = visible;
      if (!visible) continue;

      const cosPhi = Math.cos(phi);
      c.mesh.position.set(RADIUS * Math.sin(theta) * cosPhi, RADIUS * Math.sin(phi), -RADIUS + RADIUS * Math.cos(theta) * cosPhi);
      c.mesh.rotation.set(-phi, theta, 0); // faces outward from the sphere's centre

      if (Math.abs(cam.x - c.px) > 0.002 || Math.abs(cam.y - c.py) > 0.002 || Math.abs(c.vx) > 0.004 || Math.abs(c.vy) > 0.004) awake = true;
    }

    if (!awake) return; // at rest the page makes zero draw calls
    dirty = false;
    renderer.render(scene, camera);
  };
  raf = requestAnimationFrame(frame);

  return () => {
    cancelAnimationFrame(raf);
    ro.disconnect();
    drag.dispose();
    geometry.dispose();
    materials.forEach((m) => m.dispose());
    textures.forEach((t) => t.dispose());
    envTexture.dispose();
    renderer.dispose();
    canvas.remove();
    hint.remove();
  };
}

function showMessage(container: HTMLElement) {
  const msg = document.createElement('div');
  msg.className = 'label demo-message';
  msg.textContent = 'This demo needs WebGPU or WebGL2, which this browser does not provide.';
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
      console.warn('[glass-grid] could not start', err);
      if (!disposed) showMessage(container);
    });

  return () => {
    disposed = true;
    teardown?.();
  };
};

export default mount;
