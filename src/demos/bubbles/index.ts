import type { DemoMount } from '../../lib/demos';
import { FRAG, MAX_POPS, MAX_SHAPES, VERT } from './shader';

/* ---------- constants ---------- */

const REF_W = 1440;
const REF_H = 900;
const BG: [number, number, number] = [0.957, 0.937, 0.902];
const INK: [number, number, number] = [0.1, 0.09, 0.08];
const STROKE = 1;
const BLEND = 8; // px: width of the smooth-minimum blending region
const REVEAL_MS = 900;
const REVEAL_STAGGER_MS = 170;
const RAMP_MS = 2600;
const POP_MS = 170;
const SPRING_MS = 760;
const AMBIENT_FRAME_MS = 1000 / 30;

/** Circle compositions as [x, y, radius] around the centre of a 1440x900 reference viewport (y up). */
const COMPOSITIONS: [number, number, number][][] = [
  [[-430, -110, 250], [-120, -230, 140], [110, 40, 290], [-260, 210, 120], [420, -190, 170], [520, 210, 230], [-620, 130, 130], [20, -400, 120], [300, 320, 110]],
  [[-300, -180, 300], [150, -120, 180], [420, 120, 260], [-120, 230, 170], [-560, 220, 150], [40, 420, 130], [640, -250, 150], [250, -380, 110]],
  [[0, 0, 340], [-380, -200, 160], [380, -220, 190], [-330, 260, 210], [420, 300, 140], [-640, 40, 120], [640, 60, 130], [0, -440, 130], [10, 400, 100]],
];

/* ---------- types ---------- */

interface Kick {
  start: number;
  ox: number; // offset direction (px at spring = 1)
  oy: number;
  scale: number; // scale gain at spring = 1
}

interface Shape {
  wx: number; // world centre (reference units, y up)
  wy: number;
  wr: number;
  ax: number; // drift amplitude (px)
  ay: number;
  px: number; // drift period (s)
  py: number;
  phx: number;
  phy: number;
  born: number; // ms, reveal start
  kick: Kick | null;
}

interface Pop {
  x: number; // centered screen px, y up
  y: number;
  r: number;
  dx: number;
  dy: number;
  start: number;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  start: number;
  life: number;
  size: number;
}

/* ---------- helpers ---------- */

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);
const smooth = (t: number) => t * t * (3 - 2 * t);

function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Decaying sine used for every little spring response. */
function springValue(elapsedMs: number) {
  const s = Math.max(0, elapsedMs - 48) / 1000;
  return Math.exp(-6.5 * s) * Math.sin(23 * s);
}

function compile(gl: WebGL2RenderingContext, type: number, src: string) {
  const sh = gl.createShader(type)!;
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh) ?? 'shader error');
  return sh;
}

/* ---------- demo ---------- */

const mount: DemoMount = (container) => {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

  container.style.touchAction = 'none';
  container.style.overflow = 'hidden';
  container.style.background = `rgb(${BG.map((c) => Math.round(c * 255)).join(',')})`;

  const glCanvas = document.createElement('canvas');
  const fxCanvas = document.createElement('canvas');
  for (const c of [glCanvas, fxCanvas]) {
    Object.assign(c.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', display: 'block' });
  }
  fxCanvas.style.pointerEvents = 'none';
  container.append(glCanvas, fxCanvas);

  const gl = glCanvas.getContext('webgl2', { antialias: false, alpha: false });
  const fx = fxCanvas.getContext('2d')!;

  /* --- GL setup (falls back to plain 2D outlines) --- */
  let u: Record<string, WebGLUniformLocation | null> = {};
  let program: WebGLProgram | null = null;
  if (gl) {
    try {
      program = gl.createProgram()!;
      gl.attachShader(program, compile(gl, gl.VERTEX_SHADER, VERT));
      gl.attachShader(program, compile(gl, gl.FRAGMENT_SHADER, FRAG));
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? 'link error');
      gl.useProgram(program);
      for (const name of ['uSize', 'uScale', 'uCount', 'uShape', 'uPopCount', 'uPopShape', 'uPopState', 'uStroke', 'uBlend', 'uBg', 'uInk']) {
        u[name] = gl.getUniformLocation(program, name);
      }
    } catch (err) {
      console.warn('[bubbles] WebGL2 unavailable, using 2D fallback', err);
      program = null;
    }
  }

  /* --- size --- */
  let w = 1;
  let h = 1;
  let dpr = 1;
  let scale = 1; // world -> screen
  let portrait = false;

  const resize = () => {
    w = Math.max(1, container.clientWidth);
    h = Math.max(1, container.clientHeight);
    dpr = Math.min(devicePixelRatio || 1, 2);
    for (const c of [glCanvas, fxCanvas]) {
      c.width = Math.round(w * dpr);
      c.height = Math.round(h * dpr);
    }
    portrait = w < h * 0.9;
    const mobileBoost = portrait ? 1.15 : 1;
    scale = (portrait ? Math.max(w / REF_H, h / REF_W) : Math.max(w / REF_W, h / REF_H)) * mobileBoost;
    gl?.viewport(0, 0, glCanvas.width, glCanvas.height);
    needsFrame = true;
  };

  // centered screen px (y up) <-> world
  const toScreen = (wx: number, wy: number) => (portrait ? { x: wy * scale, y: wx * scale } : { x: wx * scale, y: wy * scale });
  const toWorld = (x: number, y: number) => (portrait ? { x: y / scale, y: x / scale } : { x: x / scale, y: y / scale });

  /* --- scene --- */
  const shapes: Shape[] = [];
  const pops: Pop[] = [];
  const particles: Particle[] = [];
  let drawing: { x: number; y: number; r: number } | null = null;
  let blendPulseStart = -1e9;
  let revealEnd = 0;
  let needsFrame = true;

  const makeShape = (wx: number, wy: number, wr: number, born: number, rand: () => number): Shape => ({
    wx, wy, wr, born, kick: null,
    ax: 4 + rand() * 4,
    ay: 4 + rand() * 4,
    px: 20 + rand() * 12,
    py: 20 + rand() * 12,
    phx: rand() * Math.PI * 2,
    phy: rand() * Math.PI * 2,
  });

  const start = performance.now();
  const comp = COMPOSITIONS[Math.floor(Math.random() * COMPOSITIONS.length)];
  const rand = mulberry32(7);
  comp.forEach(([x, y, r], i) => shapes.push(makeShape(x, y, r, start + (reduced ? -REVEAL_MS : i * REVEAL_STAGGER_MS), rand)));
  revealEnd = reduced ? 0 : start + REVEAL_MS + REVEAL_STAGGER_MS * (comp.length - 1);

  /** Where a shape is drawn right now (centered screen px, y up). */
  function visible(s: Shape, t: number) {
    const base = toScreen(s.wx, s.wy);
    const grow = reduced ? 1 : easeOutCubic(clamp((t - s.born) / REVEAL_MS));
    const ramp = reduced ? 0 : smooth(clamp((t - revealEnd) / RAMP_MS));
    const mobile = portrait ? 0.6 : 1;
    let x = base.x + Math.sin((t / 1000 / s.px) * Math.PI * 2 + s.phx) * s.ax * ramp * mobile;
    let y = base.y + Math.sin((t / 1000 / s.py) * Math.PI * 2 + s.phy) * s.ay * ramp * mobile;
    let r = s.wr * scale * grow;
    if (s.kick) {
      const e = t - s.kick.start;
      if (e > SPRING_MS) s.kick = null;
      else {
        const v = springValue(e);
        x += s.kick.ox * v;
        y += s.kick.oy * v;
        r *= 1 + s.kick.scale * v;
      }
    }
    return { x, y, r };
  }

  /* --- interaction --- */
  const pointer = (e: PointerEvent) => {
    const rect = glCanvas.getBoundingClientRect();
    return { x: e.clientX - rect.left - w / 2, y: h / 2 - (e.clientY - rect.top) };
  };

  function hitTest(x: number, y: number, t: number): Shape | null {
    for (let i = shapes.length - 1; i >= 0; i--) {
      const v = visible(shapes[i], t);
      const reach = v.r + 10; // interior plus a little outside the outline
      if (Math.hypot(x - v.x, y - v.y) <= reach) return shapes[i];
    }
    return null;
  }

  function bounce(s: Shape, t: number) {
    if (reduced) return;
    s.kick = { start: t, ox: 0, oy: 0, scale: 0.05 };
    needsFrame = true;
  }

  function pop(s: Shape, px: number, py: number, t: number) {
    const v = visible(s, t);
    const idx = shapes.indexOf(s);
    if (idx >= 0) shapes.splice(idx, 1);
    if (reduced) {
      needsFrame = true;
      return;
    }

    let dx = px - v.x;
    let dy = py - v.y;
    const len = Math.hypot(dx, dy);
    if (len < 4) {
      dx = Math.cos(0.9);
      dy = Math.sin(0.9);
    } else {
      dx /= len;
      dy /= len;
    }
    pops.push({ x: v.x, y: v.y, r: v.r, dx, dy, start: t });
    if (pops.length > MAX_POPS) pops.shift();
    blendPulseStart = t;

    // particles around the old perimeter
    const count = Math.round(clamp(72 + v.r * 0.35, 72, 180));
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const speed = 40 + Math.random() * 130;
      particles.push({
        x: v.x + Math.cos(a) * v.r,
        y: v.y + Math.sin(a) * v.r,
        vx: Math.cos(a) * speed,
        vy: Math.sin(a) * speed,
        start: t + Math.random() * 60,
        life: 450 + Math.random() * 450,
        size: 0.8 + Math.random() * 1.8,
      });
    }

    // neighbours get pushed and pulsed by distance
    for (const n of shapes) {
      const nv = visible(n, t);
      const ddx = nv.x - v.x;
      const ddy = nv.y - v.y;
      const d = Math.hypot(ddx, ddy) || 1;
      const influence = Math.exp(-Math.max(0, d - v.r) / (v.r * 1.6 + 60));
      n.kick = { start: t, ox: (ddx / d) * 9 * influence, oy: (ddy / d) * 9 * influence, scale: 0.035 * influence };
    }
    needsFrame = true;
  }

  let down: { id: number; x: number; y: number; hit: Shape | null; moved: boolean } | null = null;
  let lastTap: { time: number; x: number; y: number; shape: Shape | null } | null = null;

  const onDown = (e: PointerEvent) => {
    const p = pointer(e);
    down = { id: e.pointerId, x: p.x, y: p.y, hit: hitTest(p.x, p.y, performance.now()), moved: false };
    glCanvas.setPointerCapture(e.pointerId);
  };

  const onMove = (e: PointerEvent) => {
    if (!down || e.pointerId !== down.id) return;
    const p = pointer(e);
    const dist = Math.hypot(p.x - down.x, p.y - down.y);
    if (dist > 6) down.moved = true;
    if (down.moved && shapes.length < MAX_SHAPES) {
      drawing = { x: down.x, y: down.y, r: dist };
      needsFrame = true;
    }
  };

  const onUp = (e: PointerEvent) => {
    if (!down || e.pointerId !== down.id) return;
    const p = pointer(e);
    const t = performance.now();
    const d = down;
    down = null;

    if (drawing) {
      if (drawing.r > 6 && shapes.length < MAX_SHAPES) {
        const wpos = toWorld(drawing.x, drawing.y);
        // Born "already grown": the ring the user just drew must not replay the grow-in animation.
        const ring = makeShape(wpos.x, wpos.y, drawing.r / scale, t - REVEAL_MS, mulberry32(Math.floor(t)));
        // Start the drift at zero offset so the ring does not jump when the drawing preview is replaced.
        ring.phx = -((t / 1000 / ring.px) * Math.PI * 2);
        ring.phy = -((t / 1000 / ring.py) * Math.PI * 2);
        shapes.push(ring);
        revealEnd = Math.min(revealEnd, t); // new rings never delay the drift
      }
      drawing = null;
      needsFrame = true;
      return;
    }
    if (d.moved) return;

    const isDouble =
      lastTap && t - lastTap.time < 320 && Math.hypot(p.x - lastTap.x, p.y - lastTap.y) < 24 && d.hit && lastTap.shape === d.hit;
    if (isDouble && d.hit) {
      pop(d.hit, p.x, p.y, t);
      lastTap = null;
    } else {
      if (d.hit) bounce(d.hit, t);
      lastTap = { time: t, x: p.x, y: p.y, shape: d.hit };
    }
  };

  glCanvas.addEventListener('pointerdown', onDown);
  glCanvas.addEventListener('pointermove', onMove);
  glCanvas.addEventListener('pointerup', onUp);
  glCanvas.addEventListener('pointercancel', onUp);

  /* --- frame --- */
  const shapeData = new Float32Array(MAX_SHAPES * 4);
  const popShapeData = new Float32Array(MAX_POPS * 4);
  const popStateData = new Float32Array(MAX_POPS * 3);

  function drawGL(t: number, list: { x: number; y: number; r: number }[], livePops: Pop[]) {
    if (!gl || !program) return;
    list.forEach((s, i) => shapeData.set([s.x, s.y, s.r, s.r], i * 4));
    livePops.forEach((p, i) => {
      popShapeData.set([p.x, p.y, p.r, p.r], i * 4);
      popStateData.set([clamp((t - p.start) / POP_MS), p.dx, p.dy], i * 3);
    });
    const pulse = 1 + 0.25 * springValue(t - blendPulseStart) * (t - blendPulseStart < SPRING_MS ? 1 : 0);

    gl.uniform2f(u.uSize, w, h);
    gl.uniform1f(u.uScale, dpr);
    gl.uniform1i(u.uCount, list.length);
    gl.uniform4fv(u.uShape, shapeData);
    gl.uniform1i(u.uPopCount, livePops.length);
    gl.uniform4fv(u.uPopShape, popShapeData);
    gl.uniform3fv(u.uPopState, popStateData);
    gl.uniform1f(u.uStroke, STROKE);
    gl.uniform1f(u.uBlend, BLEND * clamp(pulse, 0.4, 1.6));
    gl.uniform3f(u.uBg, ...BG);
    gl.uniform3f(u.uInk, ...INK);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  function drawFx(t: number, list: { x: number; y: number; r: number }[]) {
    fx.setTransform(dpr, 0, 0, dpr, 0, 0);
    fx.clearRect(0, 0, w, h);
    const ink = `rgb(${INK.map((c) => Math.round(c * 255)).join(',')})`;

    if (!program) {
      // fallback: plain outlines
      fx.fillStyle = `rgb(${BG.map((c) => Math.round(c * 255)).join(',')})`;
      fx.fillRect(0, 0, w, h);
      fx.strokeStyle = ink;
      fx.lineWidth = STROKE;
      for (const s of list) {
        fx.beginPath();
        fx.arc(s.x + w / 2, h / 2 - s.y, s.r, 0, Math.PI * 2);
        fx.stroke();
      }
    }

    fx.fillStyle = ink;
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      const e = t - p.start;
      if (e > p.life) {
        particles.splice(i, 1);
        continue;
      }
      if (e < 0) continue;
      const k = e / p.life;
      const ease = 1 - Math.pow(1 - k, 3);
      fx.globalAlpha = 1 - k;
      fx.beginPath();
      fx.arc(p.x + p.vx * ease + w / 2, h / 2 - (p.y + p.vy * ease), p.size * (1 - k * 0.5), 0, Math.PI * 2);
      fx.fill();
    }
    fx.globalAlpha = 1;
  }

  let raf = 0;
  let lastDraw = 0;

  const frame = (t: number) => {
    raf = requestAnimationFrame(frame);

    // retire finished pops
    for (let i = pops.length - 1; i >= 0; i--) if (t - pops[i].start > POP_MS) pops.splice(i, 1);

    const revealing = t < revealEnd + REVEAL_MS;
    const springing = shapes.some((s) => s.kick) || t - blendPulseStart < SPRING_MS;
    const active = needsFrame || revealing || springing || pops.length > 0 || particles.length > 0 || !!drawing;
    if (!active && (reduced || t - lastDraw < AMBIENT_FRAME_MS)) return; // ambient drift is throttled to ~30fps
    lastDraw = t;
    needsFrame = false;

    const list = shapes.map((s) => visible(s, t));
    if (drawing) list.push(drawing);
    drawGL(t, list, pops);
    drawFx(t, list);
  };

  const ro = new ResizeObserver(resize);
  ro.observe(container);
  resize();
  raf = requestAnimationFrame(frame);

  return () => {
    cancelAnimationFrame(raf);
    ro.disconnect();
    glCanvas.removeEventListener('pointerdown', onDown);
    glCanvas.removeEventListener('pointermove', onMove);
    glCanvas.removeEventListener('pointerup', onUp);
    glCanvas.removeEventListener('pointercancel', onUp);
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    glCanvas.remove();
    fxCanvas.remove();
  };
};

export default mount;
