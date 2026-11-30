/** Procedural landscape "photographs" (no image files). Horizons and ridges read well when sliced into threads. */

export const ART_W = 640;
export const ART_H = 800;

interface Scene {
  name: string;
  sky: [string, string, string];
  hills: string[]; // back to front
  sun: string;
  stars?: boolean;
}

export const SCENES: Scene[] = [
  { name: 'Sunset', sky: ['#2b1055', '#ff7e5f', '#feb47b'], hills: ['#5a2748', '#3b1c32', '#2a1030', '#160a22'], sun: '#ffe2b8' },
  { name: 'Tide', sky: ['#0f2027', '#2c5364', '#7dd3fc'], hills: ['#1d6178', '#164e63', '#0e3a4a', '#082a35'], sun: '#e6f8ff' },
  { name: 'Dune', sky: ['#6d3b1a', '#e9a45a', '#ffe2b0'], hills: ['#d28a4a', '#b8652d', '#8c4720', '#5a2c12'], sun: '#fff3d6' },
  { name: 'Pines', sky: ['#0b1f1a', '#3a6b5a', '#b7d7c4'], hills: ['#2c6a54', '#1f4d3c', '#143a2d', '#0b261e'], sun: '#f4ffe9' },
  { name: 'Violet', sky: ['#1a0b2e', '#6b3fa0', '#f4a6d7'], hills: ['#5b34a0', '#3b1f66', '#2a1450', '#1a0b36'], sun: '#ffe4f6', stars: true },
  { name: 'Ice', sky: ['#0b1d3a', '#4a7fb5', '#d9ecff'], hills: ['#a9c9ea', '#cfe3f6', '#e9f4ff', '#ffffff'], sun: '#ffffff' },
  { name: 'Ember', sky: ['#200808', '#a4230f', '#ff9a3c'], hills: ['#6b1a10', '#4a0f0a', '#2e0a07', '#190503'], sun: '#ffd9a0' },
  { name: 'Mist', sky: ['#232526', '#6b7a8f', '#cfd9df'], hills: ['#7f93a3', '#566b7a', '#3c4f5d', '#26343f'], sun: '#f4f8fa' },
];

function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export async function makeScenes(): Promise<HTMLCanvasElement[]> {
  try {
    await document.fonts.load('400 22px "Geist Mono"');
  } catch {
    /* falls back to the system monospace font */
  }
  return SCENES.map((s, i) => {
    const rand = mulberry32(i * 131 + 7);
    const c = document.createElement('canvas');
    c.width = ART_W;
    c.height = ART_H;
    const ctx = c.getContext('2d')!;

    const sky = ctx.createLinearGradient(0, 0, 0, ART_H * 0.72);
    sky.addColorStop(0, s.sky[0]);
    sky.addColorStop(0.55, s.sky[1]);
    sky.addColorStop(1, s.sky[2]);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, ART_W, ART_H);

    if (s.stars) {
      ctx.fillStyle = 'rgba(255,255,255,0.8)';
      for (let k = 0; k < 90; k++) ctx.fillRect(rand() * ART_W, rand() * ART_H * 0.5, 2, 2);
    }

    // sun with a soft glow
    const sx = ART_W * (0.3 + rand() * 0.4);
    const sy = ART_H * (0.34 + rand() * 0.12);
    const glow = ctx.createRadialGradient(sx, sy, 0, sx, sy, 230);
    glow.addColorStop(0, s.sun + 'ee');
    glow.addColorStop(0.25, s.sun + '66');
    glow.addColorStop(1, s.sun + '00');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, ART_W, ART_H);
    ctx.fillStyle = s.sun;
    ctx.beginPath();
    ctx.arc(sx, sy, 56, 0, Math.PI * 2);
    ctx.fill();

    // layered ridges, back to front
    s.hills.forEach((color, k) => {
      const base = ART_H * (0.5 + k * 0.1);
      const phase = rand() * 10;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(0, ART_H);
      for (let x = 0; x <= ART_W; x += 8) {
        const y =
          base +
          Math.sin(x * 0.011 * (1 + k * 0.45) + phase) * (28 + k * 12) +
          Math.sin(x * 0.027 + phase * 2) * 12;
        ctx.lineTo(x, y);
      }
      ctx.lineTo(ART_W, ART_H);
      ctx.closePath();
      ctx.fill();
    });

    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.font = '400 22px "Geist Mono", ui-monospace, monospace';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(`NO. ${String(i + 1).padStart(2, '0')}  —  ${s.name.toUpperCase()}`, 36, ART_H - 36);
    return c;
  });
}
