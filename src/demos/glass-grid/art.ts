/** Procedural card artwork and the reflection environment (no image files needed). */

export const ART_W = 512;
export const ART_H = 640;

const CARDS = [
  { title: 'Aurora', base: '#0b132b', blobs: ['#5bc0be', '#6fffe9', '#3a506b'] },
  { title: 'Tide', base: '#03045e', blobs: ['#00b4d8', '#90e0ef', '#0077b6'] },
  { title: 'Ember', base: '#250902', blobs: ['#ff5a1f', '#ffb703', '#9d0208'] },
  { title: 'Moss', base: '#0d1b0e', blobs: ['#6a994e', '#a7c957', '#386641'] },
  { title: 'Dusk', base: '#1a0b2e', blobs: ['#c77dff', '#ff9e7d', '#5a189a'] },
  { title: 'Haze', base: '#10123b', blobs: ['#b8c0ff', '#ffd6ff', '#7b8cff'] },
  { title: 'Frost', base: '#0a2540', blobs: ['#a8dadc', '#f1faee', '#457b9d'] },
  { title: 'Dune', base: '#2b1608', blobs: ['#e9b872', '#c8553d', '#8c3b1e'] },
  { title: 'Prism', base: '#12001f', blobs: ['#ff3cac', '#784ba0', '#2b86c5'] },
  { title: 'Orbit', base: '#0a0a0a', blobs: ['#f2f2f2', '#ff4d4d', '#4d79ff'] },
];

export const ART_COUNT = CARDS.length;

/** Text stays this far from the edge: the glass bevel bends everything near the rim. */
const M = 78;

function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export async function makeArt(): Promise<HTMLCanvasElement[]> {
  try {
    await document.fonts.load('400 22px "Geist Mono"');
  } catch {
    /* falls back to the system monospace font */
  }
  return CARDS.map((card, i) => {
    const rand = mulberry32(i * 97 + 11);
    const c = document.createElement('canvas');
    c.width = ART_W;
    c.height = ART_H;
    const ctx = c.getContext('2d')!;

    ctx.fillStyle = card.base;
    ctx.fillRect(0, 0, ART_W, ART_H);

    // soft colour blobs: a still "mesh gradient"
    for (let k = 0; k < 7; k++) {
      const x = rand() * ART_W;
      const y = rand() * ART_H;
      const r = 180 + rand() * 260;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      const color = card.blobs[k % card.blobs.length];
      g.addColorStop(0, color + 'cc');
      g.addColorStop(1, color + '00');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, ART_W, ART_H);
    }

    // a thin ring, so the refraction has fine detail to bend
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(ART_W * (0.3 + rand() * 0.4), ART_H * (0.3 + rand() * 0.25), 110 + rand() * 60, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.font = '400 22px "Geist Mono", ui-monospace, monospace';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(`NO. ${String(i + 1).padStart(2, '0')}`, M, 96);
    ctx.font = '700 84px "Helvetica Neue", Arial, sans-serif';
    ctx.fillText(card.title, M - 4, ART_H - 104);
    ctx.font = '400 20px "Geist Mono", ui-monospace, monospace';
    ctx.fillText('GLASS SERIES  /  2026', M, ART_H - 70);
    return c;
  });
}

/** Equirectangular "studio": a sky gradient and a few bright softboxes for the glass to reflect. */
export function makeEnvironment(): HTMLCanvasElement {
  const W = 1024;
  const H = 512;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d')!;

  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#b9cbe6');
  g.addColorStop(0.45, '#4a5568');
  g.addColorStop(0.55, '#1c1f26');
  g.addColorStop(1, '#3b2a20');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  const boxes: [number, number, number, number, string][] = [
    [0.12, 0.2, 0.1, 0.16, '#ffffff'],
    [0.38, 0.14, 0.16, 0.1, '#fff4e0'],
    [0.62, 0.24, 0.08, 0.2, '#ffffff'],
    [0.82, 0.18, 0.14, 0.1, '#cfe3ff'],
    [0.5, 0.62, 0.2, 0.06, '#ffb27a'],
  ];
  try {
    ctx.filter = 'blur(5px)';
  } catch {
    /* no canvas filter support: harder-edged softboxes, still fine */
  }
  for (const [x, y, w, h, color] of boxes) {
    ctx.fillStyle = color;
    ctx.fillRect(x * W, y * H, w * W, h * H);
  }
  return c;
}
