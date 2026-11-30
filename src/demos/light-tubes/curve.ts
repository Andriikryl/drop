/**
 * The strands. A strand is a function t -> position, written in TSL, so it runs per vertex on the GPU:
 * animating it costs nothing on the CPU, a uniform changes and every vertex re-derives its own shape.
 * Each strand is told apart by `instanceIndex`, hashed into a few random numbers.
 */
type Three = typeof import('three/webgpu');
type Tsl = typeof import('three/tsl');

export function createStrandUniforms(THREE: Three, TSL: Tsl) {
  const { uniform } = TSL;
  return {
    time: uniform(0),
    reveal: uniform(0), // 0 -> 1: strands grow out of their start point
    aspect: uniform(1),
    pointer: uniform(new THREE.Vector2(9, 9)), // pointer in NDC; far away means no brush
    pointerPush: uniform(new THREE.Vector3()), // world-space push, already scaled by the pointer's velocity
    shockAge: uniform(99), // seconds since the last click; one clock read by several shaders
    shockOrigin: uniform(new THREE.Vector3()),
    spread: uniform(1),
    height: uniform(3.6),
  };
}

export type StrandUniforms = ReturnType<typeof createStrandUniforms>;

export function createStrands(TSL: Tsl, u: StrandUniforms) {
  const {
    Fn, float, vec2, vec3, vec4, sin, cos, pow, exp, hash, instanceIndex, normalize, length, max, mix, dot, smoothstep, step,
    cameraProjectionMatrix, cameraViewMatrix, varyingProperty,
  } = TSL;

  const vWave = varyingProperty('float', 'vWave'); // shockwave strength at this vertex, for the emissive flash

  /** A few stable random numbers per strand, different for every k. */
  const rand = (k: number) => hash(instanceIndex.add(k * 1009));

  const strandPosition = Fn(([t]: any[]) => {
    const s1 = rand(1);
    const s2 = rand(2);
    const s3 = rand(3);
    const s4 = rand(4);

    // a slim spindle: strands start and end at a point, bulge in the middle and twist around the axis
    const spindle = pow(sin(t.mul(Math.PI)), float(1.3)); // exponent > 1 keeps the ends vertical
    const R = u.spread.mul(spindle).mul(float(0.25).add(s2.mul(0.9)));
    const breathe = sin(u.time.mul(0.25).add(s4.mul(6.2832))).mul(0.25);
    const angle = s1.mul(Math.PI * 2).add(t.mul(float(3).add(s3.mul(4)))).add(breathe);

    // slow flowing wobble along the strand
    const w = t.mul(7).add(s4.mul(20)).add(u.time.mul(0.9));
    const x = R.mul(cos(angle)).add(sin(w).mul(0.07).mul(spindle));
    const y = t.sub(0.5).mul(u.height).add(cos(w.mul(0.7)).mul(0.05));
    const z = R.mul(sin(angle)).add(cos(w).mul(0.07).mul(spindle));
    const base = vec3(x, y, z);

    // brush in SCREEN space: project the point, measure its distance to the cursor on screen, so the brush
    // sits under the mouse from any camera angle. The push follows the pointer's velocity.
    const clip = cameraProjectionMatrix.mul(cameraViewMatrix).mul(vec4(base, 1));
    const ndc = clip.xy.div(clip.w);
    const diff = ndc.sub(u.pointer).mul(vec2(u.aspect, 1));
    const brush = exp(dot(diff, diff).div(-0.07));
    const brushed = base.add(u.pointerPush.mul(brush));

    // click shockwave: a ring that travels outward and fades
    const toP = brushed.sub(u.shockOrigin);
    const dist = max(length(toP), float(1e-4));
    const ring = u.shockAge.mul(3.4);
    const k = dist.sub(ring).div(0.45);
    const wave = exp(k.mul(k).negate()).mul(exp(u.shockAge.mul(-1.2)));
    vWave.assign(wave);
    return brushed.add(toP.div(dist).mul(wave).mul(0.45));
  });

  /* ---- appearance ---- */
  const palette = (h: any) => {
    const cyan = vec3(0.35, 0.85, 1.0);
    const magenta = vec3(1.0, 0.35, 0.8);
    const warm = vec3(1.0, 0.78, 0.45);
    return mix(mix(cyan, magenta, step(0.33, h)), warm, step(0.66, h));
  };
  const accent = step(rand(11), float(0.14)); // about 14% of strands glow

  const colorNode = () => mix(vec3(0.86, 0.9, 1.0), palette(rand(12)), accent.mul(0.8));

  const emissiveNode = (progress: any) => {
    // bright packets running along the accented strands: a sharpened sine of progress and time
    const packets = pow(max(sin(progress.mul(46).sub(u.time.mul(3.2)).add(rand(13).mul(30))), float(0)), float(14));
    const glow = accent.mul(packets.mul(3).add(0.3));
    // the shockwave lights the strands it passes through; kept gentle, many overlapping bright lines add up quickly
    return palette(rand(12)).mul(glow.add(vWave.mul(0.5)));
  };

  /** Strands grow out of their start: radius is zero ahead of the sweeping front. No opacity, no sorting. */
  const radius = (base: number) => (progress: any) =>
    float(base).mul(float(0.7).add(rand(14).mul(0.6))).mul(smoothstep(float(0), float(0.1), u.reveal.mul(1.2).sub(progress)));

  return { strandPosition, colorNode, emissiveNode, radius, vWave };
}
