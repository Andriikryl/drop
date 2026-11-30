import type { DemoMount } from '../../lib/demos';
import { createTubeGeometry, createTubeMaterial } from './tube';
import { createStrands, createStrandUniforms } from './curve';

/* the tube grid: ONE draw call renders every strand */
const STRANDS = 520;
const TUBULAR = 90; // rings along each strand
const RADIAL = 4; // vertices around each ring: at this thickness lighting sells roundness long before geometry does
const RADIUS = 0.011; // world units

const BG = 0x05060a;
const REVEAL_SECONDS = 3.2;

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

async function start(container: HTMLElement): Promise<() => void> {
  const THREE = await import('three/webgpu');
  const TSL = await import('three/tsl');
  const { bloom } = await import('three/addons/tsl/display/BloomNode.js');

  const renderer = new THREE.WebGPURenderer({ antialias: true });
  await renderer.init(); // throws when neither WebGPU nor WebGL2 is available

  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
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
  hint.textContent = standalone ? 'Drag to orbit, click for a shockwave' : 'Drag to orbit';
  container.append(hint);

  renderer.setClearColor(BG, 1);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(BG);
  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100);

  /* lights: a normal PBR scene, which is the whole point */
  scene.add(new THREE.HemisphereLight(0x6677aa, 0x110818, 0.7));
  const key = new THREE.DirectionalLight(0xffd9b8, 2.4);
  key.position.set(3, 4, 5);
  const rim = new THREE.DirectionalLight(0x66aaff, 3);
  rim.position.set(-4, 2, -4);
  const under = new THREE.DirectionalLight(0xff66cc, 1.2);
  under.position.set(0, -4, 2);
  scene.add(key, rim, under);

  /* the tubes */
  const u = createStrandUniforms(THREE, TSL);
  const strands = createStrands(TSL, u);
  const geometry = createTubeGeometry(THREE, { tubularSegments: TUBULAR, radialSegments: RADIAL, instances: STRANDS });
  const { material, aProgress } = createTubeMaterial(THREE, TSL, {
    sampleCurve: strands.strandPosition,
    radius: strands.radius(RADIUS),
    epsilon: 0.5 / TUBULAR, // half a ring spacing
    upAxis: [0, 0, 1],
    roughness: 0.35,
    metalness: 0.25,
  });
  material.colorNode = strands.colorNode();
  material.emissiveNode = strands.emissiveNode(aProgress);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false; // positions live in the shader, so the CPU-side bounding box is a lie
  scene.add(mesh);

  /* post: bloom reads the bright (emissive) strands, the pale weave stays crisp */
  const post = new THREE.RenderPipeline(renderer);
  const scenePass = TSL.pass(scene, camera);
  const sceneColor = scenePass.getTextureNode('output');
  post.outputNode = sceneColor.add(bloom(sceneColor, 0.9, 0.55, 0.6));

  /* camera: orbit around the origin, every move eased frame-rate independently */
  let yaw = 0.5;
  let pitch = 0.15;
  let dist = 5.6;
  let yawT = yaw;
  let pitchT = pitch;
  let distT = dist;
  let dragging = false;
  let moved = false;
  let downX = 0;
  let downY = 0;
  let lastX = 0;
  let lastY = 0;
  const ndc = { x: 0, y: 0, on: false }; // pointer in normalised device coordinates
  const vel = { x: 0, y: 0 }; // smoothed pointer velocity, NDC per second
  let lastMoveT = performance.now();

  const toNdc = (e: PointerEvent) => {
    const r = container.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * 2 - 1, y: -(((e.clientY - r.top) / r.height) * 2 - 1) };
  };

  const onDown = (e: PointerEvent) => {
    dragging = true;
    moved = false;
    downX = lastX = e.clientX;
    downY = lastY = e.clientY;
    container.setPointerCapture(e.pointerId);
  };
  const onMove = (e: PointerEvent) => {
    const p = toNdc(e);
    const now = performance.now();
    const dt = Math.max(0.001, (now - lastMoveT) / 1000);
    vel.x = vel.x * 0.5 + ((p.x - ndc.x) / dt) * 0.5;
    vel.y = vel.y * 0.5 + ((p.y - ndc.y) / dt) * 0.5;
    lastMoveT = now;
    ndc.x = p.x;
    ndc.y = p.y;
    ndc.on = e.pointerType !== 'touch' || dragging;
    if (dragging) {
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 5) moved = true;
      yawT -= (e.clientX - lastX) * 0.006;
      pitchT = clamp(pitchT + (e.clientY - lastY) * 0.004, -1.2, 1.2);
      lastX = e.clientX;
      lastY = e.clientY;
    }
  };
  const onUp = (e: PointerEvent) => {
    if (!dragging) return;
    dragging = false;
    if (!moved) shock(e);
  };
  const onLeave = () => {
    ndc.on = false;
  };
  const onWheel = (e: WheelEvent) => {
    if (!standalone) return; // inside a page the wheel keeps scrolling the page
    e.preventDefault();
    distT = clamp(distT * Math.exp(e.deltaY * 0.001), 3.2, 9);
  };

  /** A click: the point where the pointer ray crosses the plane through the centre, facing the camera. */
  function shock(e: PointerEvent) {
    const p = toNdc(e);
    const dir = new THREE.Vector3(p.x, p.y, 0.5).unproject(camera).sub(camera.position).normalize();
    const normal = camera.getWorldDirection(new THREE.Vector3());
    const t = camera.position.clone().negate().dot(normal) / dir.dot(normal);
    u.shockOrigin.value.copy(camera.position).addScaledVector(dir, t);
    u.shockAge.value = 0;
  }

  container.addEventListener('pointerdown', onDown);
  container.addEventListener('pointermove', onMove);
  container.addEventListener('pointerup', onUp);
  container.addEventListener('pointercancel', onUp);
  container.addEventListener('pointerleave', onLeave);
  container.addEventListener('wheel', onWheel, { passive: false });

  function resize() {
    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    u.aspect.value = w / h;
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
  let time = 0;
  let reveal = reduced ? 1 : 0;
  const right = new THREE.Vector3();
  const upv = new THREE.Vector3();

  const frame = (now: number) => {
    raf = requestAnimationFrame(frame);
    const dt = clamp((now - last) / 1000, 0, 1 / 20);
    last = now;
    if (!onScreen) return;

    if (!reduced) {
      time += dt;
      reveal = Math.min(1, reveal + dt / REVEAL_SECONDS);
      if (!dragging) yawT += dt * 0.06; // slow idle drift
    }
    u.time.value = time;
    u.reveal.value = reveal;
    u.shockAge.value += dt;

    // frame-rate independent easing: k = 1 - e^(-damping * dt) behaves the same on 60 and 120 Hz screens
    const k = 1 - Math.exp(-dt * 6);
    const hoverYaw = ndc.on && !dragging ? ndc.x * 0.12 : 0;
    const hoverPitch = ndc.on && !dragging ? ndc.y * 0.06 : 0;
    yaw += (yawT + hoverYaw - yaw) * k;
    pitch += (pitchT + hoverPitch - pitch) * k;
    dist += (distT - dist) * k;
    camera.position.set(
      dist * Math.cos(pitch) * Math.sin(yaw),
      dist * Math.sin(pitch),
      dist * Math.cos(pitch) * Math.cos(yaw),
    );
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();

    // the brush: pointer position, and a push along the pointer's velocity in camera space
    u.pointer.value.set(ndc.on ? ndc.x : 9, ndc.on ? ndc.y : 9);
    vel.x *= Math.exp(-dt * 8);
    vel.y *= Math.exp(-dt * 8);
    right.setFromMatrixColumn(camera.matrixWorld, 0);
    upv.setFromMatrixColumn(camera.matrixWorld, 1);
    u.pointerPush.value.copy(right).multiplyScalar(vel.x).addScaledVector(upv, vel.y).multiplyScalar(0.07);
    if (u.pointerPush.value.length() > 0.6) u.pointerPush.value.setLength(0.6);

    post.render();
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
    container.removeEventListener('pointerleave', onLeave);
    container.removeEventListener('wheel', onWheel);
    geometry.dispose();
    material.dispose();
    post.dispose?.();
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
      console.warn('[light-tubes] could not start', err);
      if (!disposed) showMessage(container);
    });

  return () => {
    disposed = true;
    teardown?.();
  };
};

export default mount;
