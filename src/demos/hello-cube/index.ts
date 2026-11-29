import gsap from 'gsap';
import { createApp } from '../../lib/three-app';
import type { DemoMount } from '../../lib/demos';

const mount: DemoMount = (container) => {
  const { THREE, scene, update, dispose } = createApp(container);

  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(1.5, 1.5, 1.5),
    new THREE.MeshNormalMaterial(),
  );
  scene.add(mesh);
  update.add((dt) => { mesh.rotation.y += dt * 0.5; });

  const tween = gsap.to(mesh.scale, { x: 1.3, y: 1.3, z: 1.3, duration: 1.5, yoyo: true, repeat: -1, ease: 'sine.inOut' });

  return () => {
    tween.kill();
    mesh.geometry.dispose();
    (mesh.material as THREE.Material).dispose();
    dispose();
  };
};

export default mount;
