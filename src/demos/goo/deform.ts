import * as THREE from 'three';

export interface DeformOptions {
  baseRadius: number;
  bumpScale: number; // organic surface amplitude, scroll lowers it
  spread: number; // multiplies lobe size
  lobeStrength: number;
  surfaceBoost: number; // music: extra surface noise
  rippleShift: number; // music: high-frequency ripples
  kick: number; // music: whole-body push
  limb: number; // music: lobes stretching out
  flow: number; // time multiplier
  morph: number; // 0 blob, 1 cube
  maxRadius: number;
  bands: number[]; // eased spectrum, one value per lobe
  bandGain: number; // how hard each lobe follows its band
}

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Evenly spread directions on the sphere (Fibonacci lattice): one lobe per spectrum band. */
const LOBES = Array.from({ length: 8 }, (_, i) => {
  const y = 1 - (i + 0.5) * (2 / 8);
  const rad = Math.sqrt(1 - y * y);
  const a = i * 2.399963;
  return new THREE.Vector3(Math.cos(a) * rad, y, Math.sin(a) * rad);
});
const lobeDir = new THREE.Vector3();

/** Pulls a unit direction onto a cube of half-size r: scale until the largest axis touches the face. */
function cubePoint(dx: number, dy: number, dz: number, r: number, out: THREE.Vector3) {
  const m = Math.max(Math.abs(dx), Math.abs(dy), Math.abs(dz)) || 1;
  return out.set((dx / m) * r, (dy / m) * r, (dz / m) * r);
}
const cube = new THREE.Vector3();

/**
 * Rewrites every vertex from its stored unit direction: organic blob blended into a cube by `morph`.
 * `dirs` holds the original unit directions, so nothing accumulates from frame to frame.
 */
export function deformBlob(geometry: THREE.BufferGeometry, dirs: Float32Array, t: number, o: DeformOptions) {
  const pos = geometry.attributes.position as THREE.BufferAttribute;
  const organicMix = 1 - smoothstep(0.55, 0.98, o.morph);
  const cubeMix = smoothstep(0.68, 0.995, o.morph);
  const time = t * o.flow;

  // lobes wander slowly, so the shape never repeats
  const lobes = LOBES.map((l, i) =>
    lobeDir.set(l.x + Math.sin(time * 0.31 + i * 1.7) * 0.18, l.y + Math.cos(time * 0.27 + i * 2.3) * 0.18, l.z + Math.sin(time * 0.23 + i) * 0.18).normalize().clone(),
  );
  const amps = lobes.map((_, i) => (0.1 + o.limb * 0.3 + (o.bands[i] ?? 0) * o.bandGain) * o.spread * o.lobeStrength * organicMix);

  for (let i = 0; i < pos.count; i++) {
    const dx = dirs[i * 3];
    const dy = dirs[i * 3 + 1];
    const dz = dirs[i * 3 + 2];

    const n =
      0.5 * Math.sin(dx * 2.3 + time * 0.7) +
      0.35 * Math.sin(dy * 3.1 - time * 0.55 + dz * 1.7) +
      0.25 * Math.sin(dz * 4.2 + time * 0.9 + dx * 2.1);
    const ripple = Math.sin((dx * 3 + dy * 2 + dz * 2.4) * 3.2 - time * 3) * (0.35 + o.rippleShift);

    let lobe = 0;
    for (let k = 0; k < lobes.length; k++) {
      const l = lobes[k];
      const c = Math.max(0, dx * l.x + dy * l.y + dz * l.z);
      const c2 = c * c;
      lobe += c2 * c2 * c2 * c2 * amps[k]; // a narrow pointed bump (c^8), scaled by its band
    }

    let r = o.baseRadius;
    r *= 1 + (n * 0.1 * o.bumpScale + lobe + (ripple * (o.surfaceBoost * 0.35 + 0.012) * o.bumpScale)) * organicMix;
    r *= 1 + o.kick * 0.1 * organicMix;
    // soft clamp: growth slows near the limit instead of flattening into a ball
    const knee = o.maxRadius * 0.78;
    if (r > knee) r = knee + (o.maxRadius - knee) * Math.tanh((r - knee) / (o.maxRadius - knee));

    // the base form is a stretched, slightly flattened body rather than a sphere
    let px = dx * r * (1 + 0.16 * organicMix);
    let py = dy * r * (1 - 0.14 * organicMix);
    let pz = dz * r * (1 + 0.04 * organicMix);
    if (cubeMix > 0) {
      const cr = o.baseRadius * (1 - 0.1 * o.morph) * (1 + o.kick * 0.1);
      cubePoint(dx, dy, dz, cr * 0.82, cube);
      px += (cube.x - px) * cubeMix;
      py += (cube.y - py) * cubeMix;
      pz += (cube.z - pz) * cubeMix;
    }
    pos.setXYZ(i, px, py, pz);
  }
  pos.needsUpdate = true;
  geometry.computeVertexNormals();
}
