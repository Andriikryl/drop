/**
 * A tube whose geometry is never rebuilt.
 *
 * What is uploaded is not a tube but a grid that does not know its shape:
 *   progress  how far along the curve this ring sits, 0 -> 1
 *   angle     where around the cross-section this vertex sits, 0 -> 2PI
 * The shape appears at render time: the material evaluates a curve function (a TSL function t -> vec3)
 * and derives tangent, frame and normal per vertex. Because only `positionNode` and `normalNode` are
 * overridden, it is still a normal PBR material: lights, roughness, metalness and shadows keep working.
 */
type Three = typeof import('three/webgpu');
type Tsl = typeof import('three/tsl');

export interface TubeGridOptions {
  tubularSegments: number; // rings along the curve
  radialSegments: number; // vertices around each ring
  instances: number; // how many strands one draw call renders
}

export function createTubeGeometry(THREE: Three, o: TubeGridOptions) {
  const progress: number[] = [];
  const angle: number[] = [];
  const index: number[] = [];
  const ring = o.radialSegments + 1; // the seam vertex is duplicated

  for (let i = 0; i <= o.tubularSegments; i++) {
    const t = i / o.tubularSegments;
    for (let j = 0; j <= o.radialSegments; j++) {
      progress.push(t);
      angle.push((j / o.radialSegments) * Math.PI * 2);
    }
  }
  // quads stitched between neighbouring rings
  for (let i = 0; i < o.tubularSegments; i++) {
    for (let j = 0; j < o.radialSegments; j++) {
      const a = i * ring + j;
      const b = a + ring;
      index.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }

  const geometry = new THREE.InstancedBufferGeometry();
  // positions carry no meaning (zeros keep the pipeline happy), the shader decides where everything goes
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(progress.length * 3), 3));
  geometry.setAttribute('aProgress', new THREE.Float32BufferAttribute(progress, 1));
  geometry.setAttribute('aAngle', new THREE.Float32BufferAttribute(angle, 1));
  geometry.setIndex(index);
  geometry.instanceCount = o.instances;
  return geometry;
}

export interface TubeMaterialOptions {
  /** TSL function: progress (node) -> position (vec3 node). Everything else is derived from it. */
  sampleCurve: (t: any) => any;
  /** Radius as a function: (progress, angle) -> radius node. Handy for animation, e.g. a reveal. */
  radius: (progress: any, angle: any) => any;
  /** Half a ring spacing, used for the central difference. */
  epsilon: number;
  /** The reference axis of the cross-section frame. Strand-like content runs mostly vertically, so +Z. */
  upAxis?: [number, number, number];
  roughness?: number;
  metalness?: number;
}

export function createTubeMaterial(THREE: Three, TSL: Tsl, o: TubeMaterialOptions) {
  const { Fn, attribute, float, vec3, cross, normalize, max, cos, sin, clamp, length, varyingProperty, transformNormalToView } = TSL;

  const aProgress = attribute('aProgress', 'float');
  const aAngle = attribute('aAngle', 'float');
  const vTubeNormal = varyingProperty('vec3', 'vTubeNormal');
  const eps = float(o.epsilon);
  const up = vec3(...(o.upAxis ?? [0, 0, 1]));

  const sample = (t: any) => o.sampleCurve(clamp(t, 0, 1));

  const material = new THREE.MeshStandardNodeMaterial({ roughness: o.roughness ?? 0.4, metalness: o.metalness ?? 0.2 });

  material.positionNode = Fn(() => {
    const P = sample(aProgress);
    const Pnext = sample(aProgress.add(eps));
    const Pprev = sample(aProgress.sub(eps));

    // central difference gives the tangent, without ever storing one
    const delta = Pnext.sub(Pprev);
    const tangent = delta.div(max(length(delta), float(1e-6)));

    // a frame around the tangent: ONE fixed reference axis. It is singular only where the curve runs
    // exactly parallel to that axis (two points of the sphere of directions), never along a whole plane.
    const N = normalize(cross(up, tangent));
    const B = cross(tangent, N);

    // sweep the ring: the radial direction IS the surface normal
    const radial = N.mul(cos(aAngle)).add(B.mul(sin(aAngle)));
    vTubeNormal.assign(radial);
    return P.add(radial.mul(o.radius(aProgress, aAngle)));
  })();

  material.normalNode = Fn(() => transformNormalToView(normalize(vTubeNormal)))();
  return { material, aProgress, aAngle };
}
