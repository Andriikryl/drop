/**
 * Liquid glass, faked in one TSL material. Each card is a flat plane; there are no lights and no render targets.
 *
 *   2D SDF of a rounded box  ->  height map (the glass "thickness")  ->  normal from finite differences
 *   -> refraction of the card's own picture (one tap per colour channel = dispersion)
 *   -> reflection of an environment map, weighted by Fresnel  ->  rim light at the edge
 */
type Three = typeof import('three/webgpu');
type Tsl = typeof import('three/tsl');

export interface GlassOptions {
  cardWidth: number;
  cardHeight: number;
  cornerRadius?: number;
  bevelWidth?: number;
  bevelPower?: number;
  thickness?: number;
  ior?: number;
  dispersion?: number;
  refractStrength?: number;
  fresnelF0?: number;
  envIntensity?: number;
  rimWidth?: number;
  rimIntensity?: number;
}

/** Shared uniforms: tweak one value and every card changes. */
export function createGlassUniforms(THREE: Three, TSL: Tsl, o: GlassOptions) {
  const { uniform } = TSL;
  return {
    planeSize: uniform(new THREE.Vector2(o.cardWidth, o.cardHeight)),
    cornerRadius: uniform(o.cornerRadius ?? 0.3),
    bevelWidth: uniform(o.bevelWidth ?? 0.26),
    bevelPower: uniform(o.bevelPower ?? 2.4),
    thickness: uniform(o.thickness ?? 0.4),
    ior: uniform(o.ior ?? 1.45),
    dispersion: uniform(o.dispersion ?? 0.07),
    refractStrength: uniform(o.refractStrength ?? 1.2),
    fresnelF0: uniform(o.fresnelF0 ?? 0.04),
    envIntensity: uniform(o.envIntensity ?? 1.1),
    rimWidth: uniform(o.rimWidth ?? 0.07),
    rimIntensity: uniform(o.rimIntensity ?? 0.9),
    rimColor: uniform(new THREE.Color(0x9fc4ff)),
    rimColorTop: uniform(new THREE.Color(0xfff0dc)),
    tint: uniform(new THREE.Color(0xffffff)),
  };
}

export type GlassUniforms = ReturnType<typeof createGlassUniforms>;

export function createGlassMaterial(
  THREE: Three,
  TSL: Tsl,
  map: InstanceType<Three['Texture']>,
  env: InstanceType<Three['Texture']>,
  u: GlassUniforms,
) {
  const {
    Fn, float, vec2, vec3, vec4, uv, texture, min, max, abs, length, clamp, smoothstep, mix, pow, dot,
    normalize, refract, reflect, equirectUV, saturate, positionLocal, positionWorld, cameraPosition,
    modelWorldMatrix, modelWorldMatrixInverse, transformDirection,
  } = TSL;

  const halfSize = u.planeSize.mul(0.5);

  // Signed distance to a rounded rectangle: negative inside, positive outside.
  const roundedBoxDistance = Fn(([point]: any[]) => {
    const radius = min(u.cornerRadius, min(halfSize.x, halfSize.y));
    const q = abs(point).sub(halfSize).add(radius);
    return length(max(q, vec2(0))).add(min(max(q.x, q.y), float(0))).sub(radius);
  });

  // Thickness of the glass: flat in the middle, a superellipse curve down to zero at the edge.
  const bevelHeight = Fn(([distance]: any[]) => {
    const edge = clamp(float(1).add(distance.div(max(u.bevelWidth, float(0.001)))), 0, 1);
    const power = max(u.bevelPower, float(1));
    const profile = pow(max(float(1).sub(pow(edge, power)), float(0)), float(1).div(power));
    return profile.mul(u.thickness);
  });

  const material = new THREE.MeshBasicNodeMaterial();

  const point = positionLocal.xy;
  const distance = roundedBoxDistance(point);

  // Surface slope from the height map: sample a tiny step left/right/up/down (like normals from a terrain).
  const eps = float(0.012);
  const dx = vec2(eps, 0);
  const dy = vec2(0, eps);
  const hx = bevelHeight(roundedBoxDistance(point.add(dx))).sub(bevelHeight(roundedBoxDistance(point.sub(dx))));
  const hy = bevelHeight(roundedBoxDistance(point.add(dy))).sub(bevelHeight(roundedBoxDistance(point.sub(dy))));
  const normal = normalize(vec3(hx.div(eps.mul(2)).negate(), hy.div(eps.mul(2)).negate(), 1));

  // View direction in the card's own space (the card is tilted on the sphere).
  const viewWorld = normalize(cameraPosition.sub(positionWorld));
  const viewDir = transformDirection(viewWorld, modelWorldMatrixInverse);

  // Refraction: one tap per colour channel with a slightly different index of refraction = dispersion.
  // This is a plain JS loop: TSL unrolls it into the shader, so the tap count is a quality knob.
  const baseUv = uv();
  const taps = [
    { offset: -1, weight: [1, 0, 0] },
    { offset: 0, weight: [0, 1, 0] },
    { offset: 1, weight: [0, 0, 1] },
  ];
  let refracted: any = vec3(0);
  for (const tap of taps) {
    const eta = float(1).div(max(u.ior.add(u.dispersion.mul(tap.offset)), float(1.0001)));
    const ray = refract(viewDir.negate(), normal, eta);
    const travel = u.thickness.div(max(abs(ray.z), float(0.05)));
    const displaced = baseUv.add(ray.xy.mul(travel).mul(u.refractStrength).div(u.planeSize));
    refracted = refracted.add(texture(map, displaced).rgb.mul(vec3(tap.weight[0], tap.weight[1], tap.weight[2])));
  }

  // Reflection of the environment, weighted by Fresnel (little head-on, a lot at grazing angles).
  const normalWorld = transformDirection(normal, modelWorldMatrix);
  const reflection = reflect(viewWorld.negate(), normalWorld);
  const environment = texture(env, equirectUV(reflection)).rgb;
  const fresnel = u.fresnelF0.add(float(1).sub(u.fresnelF0).mul(pow(saturate(float(1).sub(dot(normal, viewDir))), 5)));

  // Rim light: a thin band hugging the edge, tinted with a top-to-bottom gradient.
  const rim = smoothstep(u.rimWidth.negate(), float(0), distance).mul(u.rimIntensity);
  const rimColor = mix(u.rimColor, u.rimColorTop, uv().y);

  const finished = mix(refracted.mul(u.tint), environment, saturate(fresnel.mul(u.envIntensity))).add(rimColor.mul(rim));

  material.colorNode = vec4(finished, 1);
  // Soft cut at the rounded edge: the plane's corners outside the rounded box become transparent.
  material.opacityNode = float(1).sub(smoothstep(float(-0.004), float(0.012), distance));
  material.transparent = true;
  return material;
}
