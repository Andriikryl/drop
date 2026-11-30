import * as THREE from 'three';
import type { DemoMount } from '../../lib/demos';

/* tuning: names follow the article */
const CHUNK_SIZE = 50;
const RENDER_DISTANCE = 1; // chunks around the camera chunk: 1 means a 3x3x3 block, 27 chunks
const CHUNK_FADE_MARGIN = 1;
const DEPTH_FADE_START = 38;
const DEPTH_FADE_END = 105;
const INVIS_THRESHOLD = 0.01;
const PLANES_PER_CHUNK = 5;
const INITIAL_CAMERA_Z = 70;
const VELOCITY_LERP = 0.16;
const VELOCITY_DECAY = 0.9;
const BG = 0x0e0d0c;

const MEDIA = [
  { seed: 'ic-1', aspect: 0.8 }, { seed: 'ic-2', aspect: 1.25 }, { seed: 'ic-3', aspect: 0.75 }, { seed: 'ic-4', aspect: 1 },
  { seed: 'ic-5', aspect: 1.33 }, { seed: 'ic-6', aspect: 0.8 }, { seed: 'ic-7', aspect: 1.25 }, { seed: 'ic-8', aspect: 0.75 },
  { seed: 'ic-9', aspect: 1 }, { seed: 'ic-10', aspect: 0.8 }, { seed: 'ic-11', aspect: 1.33 }, { seed: 'ic-12', aspect: 0.75 },
  { seed: 'ic-13', aspect: 1.25 }, { seed: 'ic-14', aspect: 0.8 }, { seed: 'ic-15', aspect: 1 }, { seed: 'ic-16', aspect: 0.75 },
  { seed: 'ic-17', aspect: 1.33 }, { seed: 'ic-18', aspect: 0.8 }, { seed: 'ic-19', aspect: 1.25 }, { seed: 'ic-20', aspect: 1 },
];

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/* deterministic randomness: the same chunk coordinates always give the same layout */
function hashString(str: string) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
function seededRandom(seed: number) {
  let t = (seed + 0x6d2b79f5) | 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

interface PlaneData {
  x: number;
  y: number;
  z: number;
  size: number;
  media: number;
}

const MAX_PLANE_CACHE = 256;
const planeCache = new Map<string, PlaneData[]>();

function generateChunkPlanes(cx: number, cy: number, cz: number): PlaneData[] {
  const planes: PlaneData[] = [];
  const seed = hashString(`${cx},${cy},${cz}`);
  for (let i = 0; i < PLANES_PER_CHUNK; i++) {
    const s = seed + i * 1000;
    const r = (n: number) => seededRandom(s + n);
    planes.push({
      x: cx * CHUNK_SIZE + r(0) * CHUNK_SIZE,
      y: cy * CHUNK_SIZE + r(1) * CHUNK_SIZE,
      z: cz * CHUNK_SIZE + r(2) * CHUNK_SIZE,
      size: 12 + r(4) * 8,
      media: Math.floor(r(5) * 1_000_000),
    });
  }
  return planes;
}

/** LRU cache: revisiting a chunk costs nothing. */
function generateChunkPlanesCached(cx: number, cy: number, cz: number) {
  const key = `${cx},${cy},${cz}`;
  const cached = planeCache.get(key);
  if (cached) {
    planeCache.delete(key);
    planeCache.set(key, cached);
    return cached;
  }
  const planes = generateChunkPlanes(cx, cy, cz);
  planeCache.set(key, planes);
  while (planeCache.size > MAX_PLANE_CACHE) {
    const first = planeCache.keys().next().value;
    if (first) planeCache.delete(first);
  }
  return planes;
}

interface Slot {
  mesh: InstanceType<typeof THREE.Mesh>;
  material: InstanceType<typeof THREE.MeshBasicMaterial>;
  chunk: [number, number, number];
  opacity: number;
}

function start(container: HTMLElement): () => void {
  const standalone = getComputedStyle(container).position === 'fixed';
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const touch = matchMedia('(pointer: coarse)').matches;

  const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' }); // throws without WebGL
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, touch ? 1.25 : 1.5)); // stable frame time over soft edges
  renderer.setClearColor(BG, 1);
  container.style.overflow = 'hidden';
  container.style.background = '#' + BG.toString(16).padStart(6, '0');
  container.style.touchAction = standalone ? 'none' : 'pan-y';
  const canvas = renderer.domElement;
  Object.assign(canvas.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', display: 'block', cursor: 'grab' });
  container.append(canvas);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(60, 1, 1, 300);
  camera.position.set(0, 0, INITIAL_CAMERA_Z);

  /* shared resources: one geometry, one lazily loaded texture per picture */
  const geometry = new THREE.PlaneGeometry(1, 1);
  const textures: (InstanceType<typeof THREE.Texture> | null)[] = MEDIA.map(() => null);
  let disposed = false;
  function textureFor(index: number, onReady: (t: InstanceType<typeof THREE.Texture>) => void) {
    const existing = textures[index];
    if (existing) return onReady(existing);
    const m = MEDIA[index];
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    img.onload = () => {
      if (disposed) return;
      const tex = new THREE.Texture(img);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.needsUpdate = true;
      textures[index] = tex;
      onReady(tex);
    };
    const w = Math.round(480 * Math.min(1, m.aspect));
    img.src = `https://picsum.photos/seed/${m.seed}/${w}/${Math.round(w / m.aspect)}`;
  }
  const pending = new Map<number, Array<(t: InstanceType<typeof THREE.Texture>) => void>>();
  function requestTexture(index: number, cb: (t: InstanceType<typeof THREE.Texture>) => void) {
    const ready = textures[index];
    if (ready) return cb(ready);
    const list = pending.get(index);
    if (list) return void list.push(cb);
    pending.set(index, [cb]);
    textureFor(index, (t) => {
      pending.get(index)?.forEach((fn) => fn(t));
      pending.delete(index);
    });
  }

  /* chunks: a map of live groups, rebuilt around the camera chunk */
  const live = new Map<string, Slot[]>();
  const CHUNK_OFFSETS: number[][] = [];
  for (let dx = -RENDER_DISTANCE; dx <= RENDER_DISTANCE; dx++)
    for (let dy = -RENDER_DISTANCE; dy <= RENDER_DISTANCE; dy++)
      for (let dz = -RENDER_DISTANCE; dz <= RENDER_DISTANCE; dz++) CHUNK_OFFSETS.push([dx, dy, dz]);

  function buildChunk(cx: number, cy: number, cz: number) {
    const slots: Slot[] = generateChunkPlanesCached(cx, cy, cz).map((p) => {
      const index = p.media % MEDIA.length;
      const material = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false });
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(p.x, p.y, p.z);
      mesh.scale.set(p.size * MEDIA[index].aspect, p.size, 1);
      mesh.visible = false;
      scene.add(mesh);
      requestTexture(index, (tex) => {
        if (disposed) return;
        material.map = tex; // the texture is shared, only the material is ours
        material.needsUpdate = true;
      });
      return { mesh, material, chunk: [cx, cy, cz] as [number, number, number], opacity: 0 };
    });
    return slots;
  }
  function destroyChunk(slots: Slot[]) {
    for (const s of slots) {
      scene.remove(s.mesh);
      s.material.dispose();
    }
  }
  function syncChunks(ucx: number, ucy: number, ucz: number) {
    const wanted = new Set<string>();
    for (const [dx, dy, dz] of CHUNK_OFFSETS) {
      const cx = ucx + dx;
      const cy = ucy + dy;
      const cz = ucz + dz;
      const key = `${cx},${cy},${cz}`;
      wanted.add(key);
      if (!live.has(key)) live.set(key, buildChunk(cx, cy, cz));
    }
    for (const [key, slots] of live) {
      if (!wanted.has(key)) {
        destroyChunk(slots);
        live.delete(key);
      }
    }
  }

  /* controller state: input accumulates into targetVel, velocity eases toward it, basePos integrates */
  const s = {
    basePos: new THREE.Vector3(CHUNK_SIZE * 0.5, CHUNK_SIZE * 0.5, INITIAL_CAMERA_Z),
    velocity: new THREE.Vector3(),
    targetVel: new THREE.Vector3(),
    dragging: false,
    last: { x: 0, y: 0 },
    pinch: 0,
    cx: NaN,
    cy: NaN,
    cz: NaN,
    pending: null as null | [number, number, number],
    lastChunkUpdate: 0,
  };
  const pointers = new Map<number, { x: number; y: number }>();
  const keys = new Set<string>();

  const onDown = (e: PointerEvent) => {
    if ((e.target as HTMLElement).closest('.demo-bar')) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    container.setPointerCapture(e.pointerId);
    s.dragging = true;
    s.last = { x: e.clientX, y: e.clientY };
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      s.pinch = Math.hypot(a.x - b.x, a.y - b.y);
    }
    canvas.style.cursor = 'grabbing';
  };
  const onMove = (e: PointerEvent) => {
    if (!pointers.has(e.pointerId)) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 2) {
      // pinch: spreading the fingers moves the camera forward
      const [a, b] = [...pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      s.targetVel.z -= (d - s.pinch) * 0.05;
      s.pinch = d;
      return;
    }
    if (!s.dragging) return;
    s.targetVel.x -= (e.clientX - s.last.x) * 0.025;
    s.targetVel.y += (e.clientY - s.last.y) * 0.025;
    s.last = { x: e.clientX, y: e.clientY };
  };
  const onUp = (e: PointerEvent) => {
    pointers.delete(e.pointerId);
    if (pointers.size === 0) {
      s.dragging = false;
      canvas.style.cursor = 'grab';
    }
  };
  const onWheel = (e: WheelEvent) => {
    if (!standalone) return; // inside a page the wheel keeps scrolling the page
    e.preventDefault();
    s.targetVel.z += clamp(e.deltaY, -120, 120) * 0.006;
  };
  const onKey = (e: KeyboardEvent) => {
    if (!standalone) return;
    const k = e.key.toLowerCase();
    if (['arrowleft', 'arrowright', 'arrowup', 'arrowdown', 'a', 'd', 'w', 's', 'q', 'e'].includes(k)) {
      if (e.type === 'keydown') keys.add(k);
      else keys.delete(k);
      e.preventDefault();
    }
  };
  container.addEventListener('pointerdown', onDown);
  container.addEventListener('pointermove', onMove);
  container.addEventListener('pointerup', onUp);
  container.addEventListener('pointercancel', onUp);
  container.addEventListener('wheel', onWheel, { passive: false });
  window.addEventListener('keydown', onKey);
  window.addEventListener('keyup', onKey);

  /* zoom buttons: the only zoom when the wheel belongs to the page */
  const bar = document.createElement('div');
  bar.className = 'demo-bar';
  const zoom = (dir: number) => {
    s.targetVel.z += dir * 1.2;
  };
  for (const [label, dir] of [['Forward', -1], ['Back', 1]] as const) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'label';
    b.textContent = label;
    b.addEventListener('click', () => zoom(dir));
    bar.append(b);
  }
  container.append(bar);

  const hint = document.createElement('div');
  hint.className = 'label demo-hint demo-hint--right';
  hint.style.bottom = 'calc(var(--s) + 21px)';
  hint.textContent = standalone ? (touch ? 'Drag to pan, pinch to move' : 'Drag to pan, scroll to move, WASD / arrows') : 'Drag to pan, use Forward / Back';
  container.append(hint);

  function resize() {
    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  const ro = new ResizeObserver(resize);
  ro.observe(container);
  resize();

  let onScreen = true;
  const io = new IntersectionObserver(([e]) => (onScreen = e.isIntersecting));
  io.observe(container);

  let raf = 0;
  let last = performance.now();
  let time = 0;
  const frame = (now: number) => {
    raf = requestAnimationFrame(frame);
    const dt = clamp((now - last) / 1000, 0.001, 1 / 20);
    last = now;
    if (!onScreen) return;
    if (!reduced) time += dt;
    const f = dt * 60; // frame-rate independent: the constants are written for 60 fps

    // keyboard feeds the same target velocity as the mouse
    if (keys.size) {
      const kx = (keys.has('d') || keys.has('arrowright') ? 1 : 0) - (keys.has('a') || keys.has('arrowleft') ? 1 : 0);
      const ky = (keys.has('w') || keys.has('arrowup') ? 1 : 0) - (keys.has('s') || keys.has('arrowdown') ? 1 : 0);
      const kz = (keys.has('e') ? 1 : 0) - (keys.has('q') ? 1 : 0);
      s.targetVel.x += kx * 0.1 * f;
      s.targetVel.y += ky * 0.1 * f;
      s.targetVel.z -= kz * 0.1 * f;
    }

    // inertia: velocity eases toward the target, the target decays
    const k = 1 - Math.pow(1 - VELOCITY_LERP, f);
    s.velocity.lerp(s.targetVel, k);
    s.basePos.addScaledVector(s.velocity, f);
    s.targetVel.multiplyScalar(Math.pow(VELOCITY_DECAY, f));
    const drift = reduced ? 0 : 1;
    camera.position.set(s.basePos.x + Math.sin(time * 0.13) * 1.6 * drift, s.basePos.y + Math.cos(time * 0.11) * 1.2 * drift, s.basePos.z);

    // which chunk is the camera in? rebuild the neighbourhood when it changes, throttled while zooming fast
    const cx = Math.floor(s.basePos.x / CHUNK_SIZE);
    const cy = Math.floor(s.basePos.y / CHUNK_SIZE);
    const cz = Math.floor(s.basePos.z / CHUNK_SIZE);
    if (cx !== s.cx || cy !== s.cy || cz !== s.cz) s.pending = [cx, cy, cz];
    if (s.pending) {
      const zooming = Math.abs(s.velocity.z) > 0.05;
      const throttle = zooming ? clamp(80 + Math.abs(s.velocity.z) * 60, 80, 220) : 0;
      if (now - s.lastChunkUpdate >= throttle || Number.isNaN(s.cx)) {
        [s.cx, s.cy, s.cz] = s.pending;
        s.pending = null;
        s.lastChunkUpdate = now;
        syncChunks(s.cx, s.cy, s.cz);
      }
    }

    // fade planes by chunk distance and depth; fully transparent ones are hidden and stop costing anything
    for (const slots of live.values()) {
      for (const slot of slots) {
        const [chx, chy, chz] = slot.chunk;
        const dist = Math.max(Math.abs(chx - s.cx), Math.abs(chy - s.cy), Math.abs(chz - s.cz));
        const absDepth = Math.abs(slot.mesh.position.z - camera.position.z);
        const gridFade = dist <= RENDER_DISTANCE ? 1 : Math.max(0, 1 - (dist - RENDER_DISTANCE) / CHUNK_FADE_MARGIN);
        const depthFade = absDepth <= DEPTH_FADE_START ? 1 : Math.max(0, 1 - (absDepth - DEPTH_FADE_START) / (DEPTH_FADE_END - DEPTH_FADE_START));
        // planes right at the lens (or behind it) would fill the screen: fade them out before they get there
        const nearFade = clamp((camera.position.z - slot.mesh.position.z - 5) / 12, 0, 1);
        const target = Math.min(gridFade, depthFade * depthFade) * nearFade;
        slot.opacity = target < INVIS_THRESHOLD && slot.opacity < INVIS_THRESHOLD ? 0 : lerp(slot.opacity, target, 1 - Math.pow(1 - 0.18, f));
        const opaque = slot.opacity > 0.99;
        slot.material.opacity = opaque ? 1 : slot.opacity;
        slot.material.depthWrite = opaque;
        slot.mesh.visible = slot.opacity > INVIS_THRESHOLD && !!slot.material.map;
      }
    }

    renderer.render(scene, camera);
  };
  raf = requestAnimationFrame(frame);

  return () => {
    disposed = true;
    cancelAnimationFrame(raf);
    ro.disconnect();
    io.disconnect();
    container.removeEventListener('pointerdown', onDown);
    container.removeEventListener('pointermove', onMove);
    container.removeEventListener('pointerup', onUp);
    container.removeEventListener('pointercancel', onUp);
    container.removeEventListener('wheel', onWheel);
    window.removeEventListener('keydown', onKey);
    window.removeEventListener('keyup', onKey);
    for (const slots of live.values()) destroyChunk(slots);
    live.clear();
    geometry.dispose();
    textures.forEach((t) => t?.dispose());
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
    console.warn('[infinite-canvas] could not start', err);
    showMessage(container);
  }
};

export default mount;
