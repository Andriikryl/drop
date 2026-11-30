/**
 * Two shaders do the whole effect.
 *
 * `tear` is one number per vertex: 0 in the middle of the screen, 1 at the left/right edge.
 * Everything else (sliding, splaying, fluttering, gaps, whitening, fading) is a function of tear
 * and of a random number derived from the ribbon's index.
 */
export const VERTEX = /* glsl */ `
attribute float rim;        // -1 on one edge of the ribbon, +1 on the other
attribute float threadId;   // which ribbon: used as a random seed

uniform float uHalf;        // half the viewport width in px (the camera is 1 unit = 1 px)
uniform float uZone;        // width of the tear zone at each edge, px
uniform float uSeed;        // different per card, so cards do not tear identically
uniform float uTime;
uniform float uThreads;
uniform float uMotion;      // 0 = no flutter (reduced motion)

varying vec2 vUv;
varying float vRim;
varying float vTear;

float hash(float n) {
  return fract(sin(n * 127.1 + 311.7) * 43758.5453);
}

void main() {
  vUv = uv;
  vRim = rim;

  vec4 world = modelMatrix * vec4(position, 1.0);

  // how close to an edge of the screen is this vertex: 0 in the middle, 1 at the edge
  float tear = max(
    1.0 - smoothstep(-uHalf, -uHalf + uZone, world.x),
    smoothstep(uHalf - uZone, uHalf, world.x)
  );
  vTear = tear;

  float rnd = hash(threadId + uSeed);
  float direction = world.x < 0.0 ? -1.0 : 1.0;           // away from the middle

  // every ribbon slides out at its own speed: this difference IS the effect
  world.x += direction * pow(tear, 1.4) * (60.0 + rnd * 420.0);

  // splay apart vertically: shift the whole ribbon (same amount for both of its edges)
  float centre = (threadId + 0.5) / uThreads - 0.5;       // -0.5 .. 0.5 across the card
  world.y += centre * pow(tear, 1.5) * 150.0;

  // flutter, plus a little twist so the ribbon tilts
  float phase = uTime * (1.6 + rnd * 1.8) + threadId * 1.7 + world.x * 0.012;
  world.y += sin(phase) * tear * (4.0 + rnd * 16.0) * uMotion;
  world.y += rim * sin(phase * 1.3) * tear * rnd * 7.0 * uMotion;

  gl_Position = projectionMatrix * viewMatrix * world;
}
`;

export const FRAGMENT = /* glsl */ `
uniform sampler2D uMap;

varying vec2 vUv;
varying float vRim;
varying float vTear;

void main() {
  float tear = vTear;
  vec3 color = texture2D(uMap, vUv).rgb;    // uv still spans the whole card: each ribbon shows its own slice

  float edge = abs(vRim);                   // 0 at the ribbon's middle, 1 at its edge
  float width = mix(0.8, 0.2, tear);        // visible width: nearly all, then only a thin core
  float alpha = 1.0 - smoothstep(width, width + 0.06, edge);

  // exactly 1 while the card is mid-screen, so a woven card is identical to a plain photo
  alpha = mix(1.0, alpha, smoothstep(0.03, 0.30, tear));

  // whiten first, then fade: fading alone leaves see-through coloured lines
  color = mix(color, vec3(1.0), smoothstep(0.55, 1.0, tear) * 0.8);
  alpha *= 1.0 - smoothstep(0.75, 1.0, tear) * 0.65;

  gl_FragColor = vec4(color, alpha);
}
`;
