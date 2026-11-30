/** 12 procedural square "pictures" (no image files). Swap for real photos with TextureLoader when you have them. */
export const TEX_VARIANTS = 12;
const SIZE = 512;

const PALETTES: [string, string, string][] = [
  ['#ff5e62', '#ff9966', '#fff1c1'],
  ['#2193b0', '#6dd5ed', '#e6fbff'],
  ['#8e2de2', '#4a00e0', '#f3c6ff'],
  ['#11998e', '#38ef7d', '#eafff2'],
  ['#f7971e', '#ffd200', '#fff7d6'],
  ['#ee0979', '#ff6a00', '#ffe3ef'],
  ['#232526', '#414345', '#d9d9d9'],
  ['#4568dc', '#b06ab3', '#f0e3ff'],
  ['#0f2027', '#2c5364', '#9be7ff'],
  ['#c31432', '#240b36', '#ffd0d8'],
  ['#56ab2f', '#a8e063', '#f4ffe0'],
  ['#fc4a1a', '#f7b733', '#fff2cf'],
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

export function makeArt(): HTMLCanvasElement[] {
  return PALETTES.map(([a, b, c], i) => {
    const rand = mulberry32(i * 211 + 5);
    const cv = document.createElement('canvas');
    cv.width = cv.height = SIZE;
    const ctx = cv.getContext('2d')!;

    const g = ctx.createLinearGradient(0, 0, SIZE, SIZE);
    g.addColorStop(0, a);
    g.addColorStop(1, b);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, SIZE, SIZE);

    // a few big shapes, different for every picture
    const shape = i % 4;
    ctx.fillStyle = c;
    ctx.globalAlpha = 0.9;
    if (shape === 0) {
      ctx.beginPath();
      ctx.arc(SIZE * (0.35 + rand() * 0.3), SIZE * (0.35 + rand() * 0.3), 150 + rand() * 60, 0, Math.PI * 2);
      ctx.fill();
    } else if (shape === 1) {
      for (let k = 0; k < 6; k++) ctx.fillRect(0, k * 90 + rand() * 20, SIZE, 34 + rand() * 24);
    } else if (shape === 2) {
      ctx.beginPath();
      ctx.moveTo(SIZE * 0.5, SIZE * 0.12);
      ctx.lineTo(SIZE * 0.9, SIZE * 0.85);
      ctx.lineTo(SIZE * 0.1, SIZE * 0.85);
      ctx.closePath();
      ctx.fill();
    } else {
      for (let k = 0; k < 5; k++) {
        ctx.beginPath();
        ctx.arc(SIZE * rand(), SIZE * rand(), 40 + rand() * 90, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;

    ctx.strokeStyle = 'rgba(255,255,255,0.7)';
    ctx.lineWidth = 6;
    ctx.strokeRect(28, 28, SIZE - 56, SIZE - 56);
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    ctx.font = '700 70px "Helvetica Neue", Arial, sans-serif';
    ctx.fillText(String(i + 1).padStart(2, '0'), 56, SIZE - 64);
    return cv;
  });
}
