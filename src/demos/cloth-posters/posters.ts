/** Procedural poster artwork (no image files needed). Swap these canvases for real images when you have them. */

export const POSTER_W = 600;
export const POSTER_H = 800;

type Shape = 'sun' | 'moon' | 'waves' | 'dunes' | 'dots' | 'rings' | 'stripes';
interface Spec {
  title: string;
  bg: string;
  fg: string;
  accent: string;
  shape: Shape;
}

export const SPECS: Spec[] = [
  { title: 'Sun', bg: '#f2a900', fg: '#1a1209', accent: '#e4572e', shape: 'sun' },
  { title: 'Moon', bg: '#14213d', fg: '#f2efe6', accent: '#fca311', shape: 'moon' },
  { title: 'Tide', bg: '#2a9d8f', fg: '#06231f', accent: '#f4f1de', shape: 'waves' },
  { title: 'Dune', bg: '#d9a27a', fg: '#2b1608', accent: '#8c3b1e', shape: 'dunes' },
  { title: 'Grain', bg: '#efe6d2', fg: '#1b1b1b', accent: '#c1121f', shape: 'dots' },
  { title: 'Haze', bg: '#b8c0ff', fg: '#10123b', accent: '#ffd6ff', shape: 'rings' },
  { title: 'Ember', bg: '#2b0a07', fg: '#ffd9b3', accent: '#ff5a1f', shape: 'sun' },
  { title: 'Frost', bg: '#dff3f8', fg: '#0b3041', accent: '#3a86a8', shape: 'stripes' },
  { title: 'Moss', bg: '#4b5d3a', fg: '#eef2dc', accent: '#c6d96b', shape: 'dots' },
  { title: 'Dusk', bg: '#6d2e6f', fg: '#ffe3f4', accent: '#ff9e7d', shape: 'moon' },
];

function art(ctx: CanvasRenderingContext2D, s: Spec) {
  const W = POSTER_W;
  const cx = W / 2;
  const cy = 330;
  ctx.lineWidth = 3;
  ctx.strokeStyle = s.fg;
  ctx.fillStyle = s.accent;

  switch (s.shape) {
    case 'sun':
      ctx.beginPath();
      ctx.arc(cx, cy, 170, 0, Math.PI * 2);
      ctx.fill();
      for (let r = 200; r <= 280; r += 20) {
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.stroke();
      }
      break;
    case 'moon':
      ctx.beginPath();
      ctx.arc(cx, cy, 175, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = s.bg;
      ctx.beginPath();
      ctx.arc(cx + 90, cy - 40, 150, 0, Math.PI * 2);
      ctx.fill();
      break;
    case 'waves':
      for (let k = 0; k < 14; k++) {
        ctx.beginPath();
        for (let x = 0; x <= W; x += 8) {
          const y = 110 + k * 26 + Math.sin(x / 55 + k * 0.7) * 22;
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = k % 3 === 0 ? s.accent : s.fg;
        ctx.stroke();
      }
      break;
    case 'dunes':
      for (let k = 0; k < 4; k++) {
        ctx.fillStyle = k % 2 ? s.fg : s.accent;
        ctx.globalAlpha = 0.35 + k * 0.2;
        ctx.beginPath();
        ctx.moveTo(0, 520);
        ctx.bezierCurveTo(150, 200 + k * 60, 350, 480 - k * 20, W, 220 + k * 70);
        ctx.lineTo(W, 560);
        ctx.lineTo(0, 560);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      break;
    case 'dots':
      for (let y = 70; y < 560; y += 26) {
        for (let x = 40; x < W; x += 26) {
          const d = Math.hypot(x - cx, y - cy);
          const r = Math.max(0.5, 11 - d / 28);
          ctx.beginPath();
          ctx.arc(x, y, r, 0, Math.PI * 2);
          ctx.fillStyle = d < 170 ? s.accent : s.fg;
          ctx.fill();
        }
      }
      break;
    case 'rings':
      for (let r = 30; r < 290; r += 26) {
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.lineWidth = 10;
        ctx.strokeStyle = (r / 26) % 2 ? s.accent : s.fg;
        ctx.stroke();
      }
      break;
    case 'stripes':
      ctx.save();
      ctx.rect(0, 60, W, 500);
      ctx.clip();
      for (let x = -400; x < W + 400; x += 34) {
        ctx.beginPath();
        ctx.moveTo(x, 560);
        ctx.lineTo(x + 420, 60);
        ctx.lineWidth = 14;
        ctx.strokeStyle = (x / 34) % 3 ? s.accent : s.fg;
        ctx.stroke();
      }
      ctx.restore();
      break;
  }
}

export async function makePosters(): Promise<HTMLCanvasElement[]> {
  try {
    await document.fonts.load('400 22px "Geist Mono"');
  } catch {
    /* falls back to the system monospace font */
  }
  return SPECS.map((spec, i) => {
    const c = document.createElement('canvas');
    c.width = POSTER_W;
    c.height = POSTER_H;
    const ctx = c.getContext('2d')!;

    ctx.fillStyle = spec.bg;
    ctx.fillRect(0, 0, POSTER_W, POSTER_H);
    art(ctx, spec);

    ctx.fillStyle = spec.fg;
    ctx.textBaseline = 'alphabetic';
    ctx.font = '700 200px "Helvetica Neue", Arial, sans-serif';
    // @ts-expect-error letterSpacing is not in every lib.dom version
    ctx.letterSpacing = '-8px';
    ctx.fillText(spec.title, 36, 700);

    // @ts-expect-error see above
    ctx.letterSpacing = '0px';
    ctx.font = '400 22px "Geist Mono", ui-monospace, monospace';
    ctx.fillText(`NO. ${String(i + 1).padStart(2, '0')} / ${SPECS.length}`, 40, 60);
    ctx.fillText('CLOTH POSTER SERIES', 40, 756);
    ctx.textAlign = 'right';
    ctx.fillText('2026', POSTER_W - 40, 756);
    return c;
  });
}
