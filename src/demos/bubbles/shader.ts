export const MAX_SHAPES = 32;
export const MAX_POPS = 5;

export const VERT = /* glsl */ `#version 300 es
void main() {
  // One triangle that covers the screen, no vertex buffers.
  float x = float((gl_VertexID << 1) & 2);
  float y = float(gl_VertexID & 2);
  gl_Position = vec4(x * 2.0 - 1.0, y * 2.0 - 1.0, 0.0, 1.0);
}`;

export const FRAG = /* glsl */ `#version 300 es
precision highp float;

#define MAX_SHAPES ${MAX_SHAPES}
#define MAX_POPS ${MAX_POPS}

uniform vec2 uSize;      // CSS px
uniform float uScale;    // drawing buffer px per CSS px
uniform int uCount;
uniform vec4 uShape[MAX_SHAPES];     // cx, cy, rx, ry (centered, y up, CSS px)
uniform int uPopCount;
uniform vec4 uPopShape[MAX_POPS];
uniform vec3 uPopState[MAX_POPS];    // progress 0..1, dir.x, dir.y
uniform float uStroke;
uniform float uBlend;
uniform vec3 uBg;
uniform vec3 uInk;
uniform float uTime;   // seconds, drives the slow colour drift of the film
uniform float uFilm;   // soap-film strength 0..1

out vec4 outColor;

float sdEllipse(vec2 p, vec2 halfSize) {
  vec2 s = max(halfSize, vec2(0.001));
  return (length(p / s) - 1.0) * min(s.x, s.y);
}

float smoothMinimum(float a, float b, float k) {
  float h = max(k - abs(a - b), 0.0) / max(k, 0.0001);
  return min(a, b) - h * h * k * 0.25;
}

void main() {
  vec2 p = gl_FragCoord.xy / uScale - uSize * 0.5;
  float halfStroke = uStroke * 0.5;
  float dist = 1e5;
  float filmBand = 0.0;   // how strongly this pixel is lit by the nearest rim
  float filmDepth = 0.0;  // distance inside that rim, drives the hue

  for (int i = 0; i < MAX_SHAPES; i++) {
    if (i >= uCount) break;
    vec4 s = uShape[i];
    float rim = sdEllipse(p - s.xy, s.zw);        // signed: negative inside the bubble
    float ring = abs(rim) - halfStroke;
    dist = smoothMinimum(dist, ring, uBlend);

    float inner = -rim;                           // depth inside the bubble
    if (inner > 0.0 && inner < 160.0) {
      float b = smoothstep(0.0, 3.0, inner) * exp(-inner / 30.0);
      if (b > filmBand) { filmBand = b; filmDepth = inner; }
    }
  }

  // Bursting copies: same ring, with an uneven bite cut out of it.
  for (int j = 0; j < MAX_POPS; j++) {
    if (j >= uPopCount) break;
    vec4 s = uPopShape[j];
    vec3 st = uPopState[j];
    float t = st.x;
    if (t >= 1.0) continue;

    float grow = 1.0 + 0.022 * min(t * 170.0 / 24.0, 1.0);
    vec2 h = s.zw * grow;
    float ring = abs(sdEllipse(p - s.xy, h)) - halfStroke;

    float r = min(h.x, h.y);
    vec2 dir = st.yz;
    vec2 tang = vec2(-dir.y, dir.x);
    float reach = r * (1.0 - 0.55 * t);
    float b0 = length(p - (s.xy + dir * reach)) - r * (0.15 + 0.95 * t);
    float b1 = length(p - (s.xy + dir * reach * 0.9 + tang * r * 0.35)) - r * (0.08 + 0.70 * t);
    float b2 = length(p - (s.xy + dir * reach * 0.9 - tang * r * 0.40)) - r * (0.10 + 0.80 * t);
    float biteDistance = min(b0, min(b1, b2));
    ring = max(ring, -biteDistance);

    dist = smoothMinimum(dist, ring, uBlend);
  }

  float antialias = max(fwidth(dist), 0.72);
  float ink = 1.0 - smoothstep(-antialias, antialias, dist);

  // Thin-film look: a cosine palette whose phase follows the depth inside the rim, drifting slowly.
  vec3 film = 0.55 + 0.45 * cos(6.28318 * (filmDepth * 0.012 + uTime * 0.035 + vec3(0.0, 0.33, 0.67)));
  vec3 base = mix(uBg, film, filmBand * uFilm);
  outColor = vec4(mix(base, uInk, ink), 1.0);
}`;
