import * as THREE from 'three';

/** Minimal renderer/loop/resize boilerplate shared by demos. */
export function createApp(container: HTMLElement) {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 100);
  camera.position.z = 4;

  const resize = () => {
    const { clientWidth: w, clientHeight: h } = container;
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  const ro = new ResizeObserver(resize);
  ro.observe(container);
  resize();

  const clock = new THREE.Clock();
  const update = new Set<(dt: number, t: number) => void>();
  renderer.setAnimationLoop(() => {
    const dt = clock.getDelta();
    update.forEach((fn) => fn(dt, clock.elapsedTime));
    renderer.render(scene, camera);
  });

  const dispose = () => {
    renderer.setAnimationLoop(null);
    ro.disconnect();
    renderer.dispose();
    renderer.domElement.remove();
  };

  return { THREE, renderer, scene, camera, update, dispose };
}
