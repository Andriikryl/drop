import * as THREE from 'three';
import gsap from 'gsap';
import { Observer } from 'gsap/Observer';
import type { DemoMount } from '../../lib/demos';
import { PATHS } from './paths';
import { TEX_VARIANTS, makeArt } from './art';

gsap.registerPlugin(Observer);

/* scene constants (the names are the article's) */
const SCALE = 1; // the exported curve is in Blender units, this puts it at a consistent size in the scene
const TOTAL = 500; // planes along the curve
const CAM_Z = 10; // the camera rides slightly in front of the curve, so it never flies through the planes
const FOCUS_DIST = 5.5; // distance from the camera at which a plane starts to scale up
const MAX_SCALE = 14; // the biggest enlargement, for the plane right in front of the camera
const Z_GATE = 11; // skip planes too far away in depth, to avoid pointless work
const FOCUS_T_GATE = 0.06; // skip planes too far away ALONG the curve (cheap test before the distance maths)
const LATERAL_OFFSET_RANGE = [-1, 1];
const DEPTH_OFFSET_RANGE = [-0.75, 0.75];
const SIZE_RANGE = [0.18, 0.4];
const AUTO_SPEED = 0.012; // curve-lengths per second when auto-scroll is on
const SWITCH_SECONDS = 1.6;

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Position and the local normal at progress t. The normal is the tangent turned 90 degrees in the XY plane. */
function getCurveFrame(curve: InstanceType<typeof THREE.CatmullRomCurve3>, t: number) {
  const pos = curve.getPoint(t);
  const tangent = curve.getTangent(t);
  return { pos, nx: -tangent.y, ny: tangent.x };
}

/** Shrinks to 1 away from the camera and grows to maxScale right in front of it. */
function computeFocusScale(distance: number, maxDistance: number, maxScale: number) {
  const f = 1 - distance / maxDistance; // 1 directly in front, 0 at the edge of the focus zone
  return 1 + f ** 3 * (maxScale - 1); // cubed: only a plane that is really close grows a lot
}

interface Plane {
  mesh: InstanceType<typeof THREE.Mesh>;
  t: number;
  lateral: number;
  depth: number;
  size: number;
  proxy: { value: number }; // GSAP animates this, the mesh scale is copied from it
  setFocus: (v: number) => void;
  lastTarget: number;
  from: InstanceType<typeof THREE.Vector3>;
  to: InstanceType<typeof THREE.Vector3>;
}

function start(container: HTMLElement): () => void {
  // Full-screen page (position: fixed) or embedded in a project hero?
  const standalone = getComputedStyle(container).position === 'fixed';

  const renderer = new THREE.WebGLRenderer({ antialias: true }); // throws without WebGL
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  container.style.background = '#ffffff';
  container.style.overflow = 'hidden';
  // embedded: vertical swipes keep scrolling the page, only sideways ones drive the gallery
  container.style.touchAction = standalone ? 'none' : 'pan-y';
  const canvas = renderer.domElement;
  Object.assign(canvas.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', display: 'block' });
  container.append(canvas);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xffffff);
  // fog is not essential, but it fades distant images into the page and reinforces the depth
  scene.fog = new THREE.Fog(0xffffff, 10, 40);
  const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 200);

  /* curves, rebuilt from the exported point lists */
  const curves = PATHS.map(
    (p) =>
      new THREE.CatmullRomCurve3(
        p.points.map(([x, y, z]) => new THREE.Vector3(x * SCALE, y * SCALE, z * SCALE)),
        true, // closed: the camera can loop forever
        'catmullrom', // smooth, and passes through every point
        0.5, // tension
      ),
  );
  let active = 0;

  /* textures are loaded once and shared by all 500 planes */
  const textures = makeArt().map((c) => {
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  });
  /* real photos replace the procedural pictures as they arrive (CORS is open on Picsum, so WebGL may sample them) */
  const photoStart = (): void => {
    textures.forEach((tex, i) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.decoding = 'async';
      img.onload = () => {
        if (disposedFlag) return;
        (tex as unknown as { image: HTMLImageElement }).image = img; // CanvasTexture is typed for canvases only
        tex.needsUpdate = true;
        dirty = true;
      };
      // the seed makes every variant a stable photo; a failed load simply keeps the placeholder
      img.src = `https://picsum.photos/seed/curve-${i}/512/512`;
    });
  };
  let disposedFlag = false;
  const materials = textures.map((map) => new THREE.MeshBasicMaterial({ map, side: THREE.DoubleSide }));
  const geometry = new THREE.PlaneGeometry(1, 1); // one unit plane; the size is applied through scale

  const rand = mulberry32(42);
  const between = (range: number[]) => range[0] + rand() * (range[1] - range[0]);

  /* ---- 500 planes, spread along the curve ---- */
  const planes: Plane[] = [];
  for (let i = 0; i < TOTAL; i++) {
    const t = i / TOTAL; // evenly spaced from start to finish: no clusters, no gaps
    const mesh = new THREE.Mesh(geometry, materials[Math.floor(rand() * TEX_VARIANTS)]);
    const size = between(SIZE_RANGE);
    const proxy = { value: 1 };
    // gsap.quickTo returns a reusable setter: it retargets ONE tween instead of creating 500 new ones per frame
    const setFocus = gsap.quickTo(proxy, 'value', {
      duration: 0.4,
      ease: 'power3.out',
      onUpdate: () => mesh.scale.setScalar(size * proxy.value),
    });
    const plane: Plane = {
      mesh, t, size, proxy, setFocus,
      lateral: between(LATERAL_OFFSET_RANGE),
      depth: between(DEPTH_OFFSET_RANGE),
      lastTarget: 1,
      from: new THREE.Vector3(),
      to: new THREE.Vector3(),
    };
    // randomness only in lateral offset, depth offset and size: an organic layout without clusters
    const { pos, nx, ny } = getCurveFrame(curves[active], t);
    mesh.position.set(pos.x + nx * plane.lateral, pos.y + ny * plane.lateral, pos.z + plane.depth);
    mesh.scale.setScalar(size);
    planes.push(plane);
    scene.add(mesh);
  }

  /* ---- UI: path buttons and auto-scroll ---- */
  const bar = document.createElement('div');
  bar.className = 'demo-bar';
  const pathButtons = PATHS.map((p, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'label' + (i === 0 ? ' is-active' : '');
    b.textContent = p.name;
    b.addEventListener('click', () => switchPath(i));
    bar.append(b);
    return b;
  });
  const autoButton = document.createElement('button');
  autoButton.type = 'button';
  autoButton.className = 'label';
  autoButton.textContent = 'Auto: off';
  autoButton.addEventListener('click', () => {
    auto = !auto;
    autoButton.textContent = auto ? 'Auto: on' : 'Auto: off';
    autoButton.classList.toggle('is-active', auto);
    lastInput = performance.now();
  });
  bar.append(autoButton);
  container.append(bar);

  const hint = document.createElement('div');
  hint.className = 'label demo-hint demo-hint--right';
  hint.style.bottom = 'calc(var(--s) + 21px)';
  hint.textContent = standalone ? 'Scroll or drag to travel along the path' : 'Drag sideways to travel';
  container.append(hint);

  /* ---- camera: one parameter t along the curve, smoothed ---- */
  const camProxy = { t: 0 };
  const setCamT = gsap.quickTo(camProxy, 't', { duration: 1, ease: 'power3.out' });
  let targetT = 0; // updated at once by input; camProxy.t is the smoothed copy
  let auto = false;
  let lastInput = performance.now();
  let dirty = true;
  let switching = false;
  let blend = 0;
  let switchTo = 0;
  let sensitivity = 1 / (innerHeight * 4);

  // Observer unifies wheel, touch and pointer behind one normalised delta
  const observer = Observer.create({
    target: container,
    type: 'wheel,touch,pointer',
    onChange: (self) => {
      let delta = self.deltaY;
      if (!standalone) delta = Math.abs(self.deltaX) > Math.abs(self.deltaY) ? self.deltaX : 0; // vertical belongs to the page
      if (delta === 0) return;
      targetT += delta * sensitivity;
      setCamT(targetT);
      lastInput = performance.now();
    },
  });

  /** All planes glide to their place on another path, and the camera glides along with them. */
  function switchPath(next: number) {
    if (switching || next === active) return;
    switching = true;
    switchTo = next;
    lastInput = performance.now();
    pathButtons.forEach((b, i) => b.classList.toggle('is-active', i === next));
    for (const p of planes) {
      const { pos, nx, ny } = getCurveFrame(curves[next], p.t);
      p.from.copy(p.mesh.position);
      p.to.set(pos.x + nx * p.lateral, pos.y + ny * p.lateral, pos.z + p.depth);
    }
    const state = { k: 0 };
    gsap.to(state, {
      k: 1,
      duration: SWITCH_SECONDS,
      ease: 'power3.inOut',
      onUpdate: () => {
        blend = state.k;
        for (const p of planes) p.mesh.position.lerpVectors(p.from, p.to, blend);
      },
      onComplete: () => {
        active = next; // from now on the camera follows the new curve
        blend = 0;
        switching = false;
      },
    });
  }

  function resize() {
    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    // scrolling the full height of the viewport advances the camera by about the same amount on any screen
    sensitivity = 1 / (h * 4);
    dirty = true;
  }
  const ro = new ResizeObserver(resize);
  ro.observe(container);
  resize();

  /* only draw while the demo is on screen */
  let onScreen = true;
  const io = new IntersectionObserver(([entry]) => (onScreen = entry.isIntersecting));
  io.observe(container);

  photoStart();

  const tick = (_time: number, deltaMs: number) => {
    if (!onScreen) return;
    const dt = Math.min(deltaMs, 50) / 1000;

    if (auto) {
      targetT += dt * AUTO_SPEED; // the same smoothing applies: an autonomous dolly shot
      setCamT(targetT);
    }
    // idle gating: after the input stops, the eases settle within about two seconds; then nothing is drawn
    const awake = auto || switching || dirty || performance.now() - lastInput < 2500;
    if (!awake) return;
    dirty = false;

    // t runs backwards so that scrolling down moves forward; the double modulo handles negative values
    const t = (((1 - camProxy.t) % 1) + 1) % 1;
    const base = curves[active].getPoint(t);
    if (switching) base.lerp(curves[switchTo].getPoint(t), blend);
    camera.position.set(base.x, base.y, base.z + CAM_Z);

    for (const plane of planes) {
      const dx = camera.position.x - plane.mesh.position.x;
      const dy = camera.position.y - plane.mesh.position.y;
      const dz = Math.abs(camera.position.z - plane.mesh.position.z);
      const distXY = Math.sqrt(dx * dx + dy * dy);

      // the curve is closed, so t = 0 and t = 1 are the same place: always measure the shortest way round
      let dT = Math.abs(plane.t - t);
      if (dT > 0.5) dT = 1 - dT;

      const inFocusZone = dT < FOCUS_T_GATE && dz < Z_GATE && distXY < FOCUS_DIST;
      const target = inFocusZone ? computeFocusScale(distXY, FOCUS_DIST, MAX_SCALE) : 1;
      // while a plane stays at scale 1 there is nothing to retarget: skip the call
      if (target !== plane.lastTarget) {
        plane.lastTarget = target;
        plane.setFocus(target);
      }
    }

    renderer.render(scene, camera);
  };
  gsap.ticker.add(tick);

  return () => {
    disposedFlag = true;
    gsap.ticker.remove(tick);
    observer.kill();
    ro.disconnect();
    io.disconnect();
    for (const p of planes) gsap.killTweensOf(p.proxy);
    gsap.killTweensOf(camProxy);
    geometry.dispose();
    materials.forEach((m) => m.dispose());
    textures.forEach((t) => t.dispose());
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
    console.warn('[curve-gallery] could not start', err);
    showMessage(container);
  }
};

export default mount;
