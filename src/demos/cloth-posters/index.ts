import type { DemoMount } from '../../lib/demos';
import { Cloth, NX, NY } from './sim';
import { makePosters } from './posters';
import { createScroll } from './scroll';

/* layout and look */
const YAW = 0.5; // the sheets are turned across the strip, so scrolling pulls them face first
const GAP = 0.2; // gap between posters, as a share of poster width
const OVERSCAN = 2.2; // posters this far past the screen edge are still simulated
const FOV = 22;
const BG = 0xe9e2d6;
/** Soft shadow = the same surface drawn a few times, offset from the light, very transparent. [x, y, opacity] */
const SHADOWS: [number, number, number][] = [
  [30, -38, 0.07],
  [36, -46, 0.06],
  [24, -30, 0.06],
  [44, -56, 0.04],
];
const SHADOW_Z = -140;

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

type Three = typeof import('three/webgpu');

/** Procedural weave: a tiny tile of small bumps used as a normal map, repeated across the sheet. */
function makeWeave(THREE: Three) {
  const S = 32;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(S, S);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const fx = (x / S) * Math.PI * 2 * 4;
      const fy = (y / S) * Math.PI * 2 * 4;
      // height = cos(fx) * cos(fy); the normal leans against its gradient
      let nx = Math.sin(fx) * Math.cos(fy) * 0.9;
      let ny = Math.cos(fx) * Math.sin(fy) * 0.9;
      let nz = 1;
      const l = Math.hypot(nx, ny, nz);
      nx /= l;
      ny /= l;
      nz /= l;
      const k = (y * S + x) * 4;
      img.data[k] = (nx * 0.5 + 0.5) * 255;
      img.data[k + 1] = (ny * 0.5 + 0.5) * 255;
      img.data[k + 2] = (nz * 0.5 + 0.5) * 255;
      img.data[k + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

interface Slide {
  cloth: Cloth;
  geometry: InstanceType<Three['BufferGeometry']>;
  meshes: InstanceType<Three['Mesh']>[];
  material: InstanceType<Three['MeshPhysicalMaterial']>;
  visible: boolean;
}

async function start(container: HTMLElement): Promise<() => void> {
  const THREE = await import('three/webgpu');
  const posters = await makePosters();

  const renderer = new THREE.WebGPURenderer({ antialias: true });
  await renderer.init(); // throws when neither WebGPU nor WebGL2 is available

  // Full-screen page (position: fixed) or embedded in a project hero?
  const standalone = getComputedStyle(container).position === 'fixed';
  // embedded: vertical swipes keep scrolling the page, sideways drags drive the strip
  container.style.touchAction = standalone ? 'none' : 'pan-y';
  container.style.overflow = 'hidden';
  container.style.background = `#${BG.toString(16).padStart(6, '0')}`;
  const canvas = renderer.domElement;
  Object.assign(canvas.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', display: 'block' });
  container.append(canvas);

  const hint = document.createElement('div');
  // embedded in a project hero, the bottom-left corner belongs to the project labels
  hint.className = standalone ? 'label demo-hint' : 'label demo-hint demo-hint--right';
  hint.textContent = standalone ? 'Scroll or drag' : 'Drag or swipe sideways';
  container.append(hint);

  renderer.setClearColor(BG, 1);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(FOV, 1, 10, 8000);
  const key = new THREE.DirectionalLight(0xfff1de, 2.6);
  key.position.set(-400, 700, 900);
  scene.add(key, new THREE.AmbientLight(0xffffff, 1));

  const textures = posters.map((c) => {
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  });
  const weave = makeWeave(THREE);
  weave.anisotropy = 8;
  const shadowMaterials = SHADOWS.map(
    ([, , opacity]) =>
      new THREE.MeshBasicMaterial({ color: 0x3a2a1a, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide }),
  );

  /* static geometry data shared by every sheet: uv + triangles */
  const uv = new Float32Array(NX * NY * 2);
  const index: number[] = [];
  for (let j = 0; j < NY; j++) {
    for (let i = 0; i < NX; i++) {
      uv[(j * NX + i) * 2] = i / (NX - 1);
      uv[(j * NX + i) * 2 + 1] = 1 - j / (NY - 1);
      if (i + 1 < NX && j + 1 < NY) {
        const a = j * NX + i;
        const b = a + 1;
        const c = a + NX;
        const d = c + 1;
        index.push(a, c, b, b, c, d);
      }
    }
  }
  const indexArray = Uint16Array.from(index);

  let vw = 1;
  let vh = 1;
  let W = 300;
  let pitch = 360;
  let slides: Slide[] = [];
  let dirty = true;

  const scroll = createScroll(container, () => pitch, standalone);

  function clear() {
    for (const s of slides) {
      for (const m of s.meshes) scene.remove(m);
      s.geometry.dispose();
      s.material.dispose();
    }
    slides = [];
  }

  function build() {
    clear();
    W = clamp(Math.min(vw * 0.3, vh * 0.68 * 0.75), 170, 360);
    const H = (W * 4) / 3;
    pitch = W * (1 + GAP);
    weave.repeat.set(W / 10, H / 10);

    slides = textures.map((map) => {
      const cloth = new Cloth(W, YAW);
      const geometry = new THREE.BufferGeometry();
      const position = new THREE.BufferAttribute(cloth.pos, 3);
      const normal = new THREE.BufferAttribute(cloth.normals, 3);
      position.setUsage(THREE.DynamicDrawUsage);
      normal.setUsage(THREE.DynamicDrawUsage);
      geometry.setAttribute('position', position);
      geometry.setAttribute('normal', normal);
      geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      geometry.setIndex(new THREE.BufferAttribute(indexArray, 1));

      const material = new THREE.MeshPhysicalMaterial({
        map,
        normalMap: weave,
        normalScale: new THREE.Vector2(0.35, 0.35),
        roughness: 0.88,
        metalness: 0,
        sheen: 1, // cloth glows at glancing angles
        sheenRoughness: 0.45,
        sheenColor: new THREE.Color(0xffffff),
        side: THREE.DoubleSide,
      });
      const cloth3d = new THREE.Mesh(geometry, material);
      cloth3d.frustumCulled = false;
      const shadows = SHADOWS.map(([x, y], k) => {
        const m = new THREE.Mesh(geometry, shadowMaterials[k]);
        m.position.set(x, y, SHADOW_Z);
        m.renderOrder = -1;
        m.frustumCulled = false;
        return m;
      });
      const meshes = [...shadows, cloth3d];
      for (const m of meshes) {
        m.visible = false;
        scene.add(m);
      }
      return { cloth, geometry, meshes, material, visible: false };
    });
    dirty = true;
  }

  function resize() {
    vw = Math.max(1, container.clientWidth);
    vh = Math.max(1, container.clientHeight);
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
    renderer.setSize(vw, vh, false);
    camera.aspect = vw / vh;
    camera.position.set(0, 0, vh / 2 / Math.tan((FOV * Math.PI) / 360)); // 1 world unit = 1 px at z = 0
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();
    build();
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

    const { value, moving } = scroll.tick(dt);
    const total = slides.length * pitch;
    let awake = moving || dirty;

    slides.forEach((s, i) => {
      let x = i * pitch - value;
      x -= total * Math.round(x / total); // wrap: nothing is cloned, one cloth per slide
      const on = Math.abs(x) < vw / 2 + W * OVERSCAN;

      if (!on) {
        if (s.visible) {
          s.visible = false;
          for (const m of s.meshes) m.visible = false;
        }
        return;
      }
      if (!s.visible) {
        s.visible = true;
        s.cloth.reset(x, 0);
        for (const m of s.meshes) m.visible = true;
        s.geometry.attributes.position.needsUpdate = true;
        s.geometry.attributes.normal.needsUpdate = true;
        awake = true;
      }
      if (s.cloth.step(dt, x, 0)) {
        s.geometry.attributes.position.needsUpdate = true;
        s.geometry.attributes.normal.needsUpdate = true;
        awake = true;
      }
    });

    if (!awake) return; // at rest the page makes zero draw calls
    dirty = false;
    renderer.render(scene, camera);
  };
  raf = requestAnimationFrame(frame);

  return () => {
    cancelAnimationFrame(raf);
    ro.disconnect();
    scroll.dispose();
    clear();
    textures.forEach((t) => t.dispose());
    weave.dispose();
    shadowMaterials.forEach((m) => m.dispose());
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
      console.warn('[cloth-posters] could not start', err);
      if (!disposed) showMessage(container);
    });

  return () => {
    disposed = true;
    teardown?.();
  };
};

export default mount;
