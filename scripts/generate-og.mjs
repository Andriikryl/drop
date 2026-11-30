// Generates social preview images and icons from vector sources.
// Run: pnpm og
import sharp from 'sharp';
import { writeFile } from 'node:fs/promises';

const BG = '#f4efe6';
const INK = '#1a1714';
const FONT = "Menlo, 'DejaVu Sans Mono', 'Courier New', monospace";

const compositions = {
  a: [[-430, -110, 250], [-120, -230, 140], [110, 40, 290], [-260, 210, 120], [420, -190, 170], [520, 210, 230], [-620, 130, 130], [20, -400, 120], [300, 320, 110]],
  b: [[-300, -180, 300], [150, -120, 180], [420, 120, 260], [-120, 230, 170], [-560, 220, 150], [40, 420, 130], [640, -250, 150], [250, -380, 110]],
};

/** Thin rings with heavier nodes where they cross, like the Bubbles demo. */
function rings(comp, W, H, scale) {
  const sx = (x) => W / 2 + x * scale;
  const sy = (y) => H / 2 - y * scale;
  let out = `<g fill="none" stroke="${INK}" stroke-width="1.4">`;
  for (const [x, y, r] of comp) out += `<circle cx="${sx(x)}" cy="${sy(y)}" r="${r * scale}"/>`;
  out += `</g><g fill="${INK}">`;
  for (let i = 0; i < comp.length; i++) {
    for (let j = i + 1; j < comp.length; j++) {
      const [x0, y0, r0] = comp[i];
      const [x1, y1, r1] = comp[j];
      const d = Math.hypot(x1 - x0, y1 - y0);
      if (d > r0 + r1 || d < Math.abs(r0 - r1) || d === 0) continue;
      const a = (r0 * r0 - r1 * r1 + d * d) / (2 * d);
      const h = Math.sqrt(Math.max(r0 * r0 - a * a, 0));
      const xm = x0 + (a * (x1 - x0)) / d;
      const ym = y0 + (a * (y1 - y0)) / d;
      for (const s of [1, -1]) {
        out += `<circle cx="${sx(xm + (s * h * (y1 - y0)) / d)}" cy="${sy(ym - (s * h * (x1 - x0)) / d)}" r="3.2"/>`;
      }
    }
  }
  return out + '</g>';
}

/** Label pills in the site's style: black, white mono text, optional round / grey. */
function pills(rows, x, y) {
  const fs = 26, h = 44, pad = 14, cw = fs * 0.602;
  let out = '';
  rows.forEach((row, ri) => {
    let cx = x;
    for (const { text, round, grey } of row) {
      const w = Math.ceil(text.length * cw + pad * 2);
      out += `<rect x="${cx}" y="${y + ri * (h + 3)}" width="${w}" height="${h}" rx="${round ? h / 2 : 0}" fill="${grey ? '#767676' : '#000'}"/>`;
      out += `<text x="${cx + pad}" y="${y + ri * (h + 3) + h / 2 + fs * 0.34}" font-family="${FONT}" font-size="${fs}" fill="#fff">${text}</text>`;
      cx += w + 3;
    }
  });
  return out;
}

const card = (comp, rows) => `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
<rect width="1200" height="630" fill="${BG}"/>
${rings(comp, 1200, 630, 0.833)}
${pills(rows, 56, 56)}
</svg>`;

const png = (svg, file) => sharp(Buffer.from(svg)).png({ compressionLevel: 9 }).toFile(file);

await png(
  card(compositions.a, [
    [{ text: 'ANDRII KRYLIUK' }, { text: 'FRONT-END DEVELOPER', round: true }],
    [{ text: 'ODESSA, UA', grey: true }],
  ]),
  'public/og/default.png',
);
await png(
  card(compositions.b, [
    [{ text: 'BUBBLES' }, { text: 'WEBGL', round: true }, { text: '2026' }],
    [{ text: 'ANDRII KRYLIUK', grey: true }],
  ]),
  'public/og/bubbles.png',
);

// Cloth Posters: three draped posters. One drawing feeds both the home tile and the social card.
function clothArt(W, H) {
  const posters = [
    { cx: 0.24, color: '#6d2e6f', accent: '#ff9e7d', rot: -6, skew: 7 },
    { cx: 0.5, color: '#f2a900', accent: '#e4572e', rot: 3, skew: -5 },
    { cx: 0.76, color: '#14213d', accent: '#fca311', rot: -3, skew: 6 },
  ];
  const pw = H * 0.4;
  const ph = (pw * 4) / 3;
  let out = `<defs><filter id="soft" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="${H * 0.018}"/></filter>
  <linearGradient id="fold" x1="0" y1="0" x2="1" y2="0.35">
    <stop offset="0" stop-color="#fff" stop-opacity="0.28"/><stop offset="0.35" stop-color="#000" stop-opacity="0"/>
    <stop offset="0.55" stop-color="#000" stop-opacity="0.22"/><stop offset="0.8" stop-color="#fff" stop-opacity="0.12"/><stop offset="1" stop-color="#000" stop-opacity="0.18"/>
  </linearGradient></defs>`;
  for (const p of posters) {
    const x = W * p.cx;
    const y = H * 0.56;
    const t = `translate(${x} ${y}) rotate(${p.rot}) skewY(${p.skew})`;
    // wavy outline: the sheet bulges a little, like cloth under air
    const a = -pw / 2, b = pw / 2, c = -ph / 2, d = ph / 2;
    const path = `M${a} ${c} C${a * 0.3} ${c - ph * 0.04} ${b * 0.3} ${c + ph * 0.05} ${b} ${c} C${b + pw * 0.05} ${c * 0.3} ${b - pw * 0.04} ${d * 0.4} ${b} ${d} C${b * 0.3} ${d + ph * 0.05} ${a * 0.3} ${d - ph * 0.04} ${a} ${d} C${a - pw * 0.04} ${d * 0.4} ${a + pw * 0.05} ${c * 0.3} ${a} ${c}Z`;
    out += `<g transform="${t}"><g transform="translate(${H * 0.03} ${H * 0.045})" filter="url(#soft)" opacity="0.5"><path d="${path}" fill="#3a2a1a"/></g>`;
    out += `<path d="${path}" fill="${p.color}"/>`;
    out += `<circle cx="0" cy="${-ph * 0.1}" r="${pw * 0.26}" fill="${p.accent}"/>`;
    out += `<path d="${path}" fill="url(#fold)"/></g>`;
  }
  return out;
}

const clothSvg = (W, H, extra = '') => `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice">
<rect width="${W}" height="${H}" fill="#e9e2d6"/>
${clothArt(W, H)}
${extra}
</svg>`;

await writeFile('public/media/cloth-posters.svg', clothSvg(1440, 900));
await png(
  clothSvg(1200, 630, pills([[{ text: 'CLOTH POSTERS' }, { text: 'WEBGPU', round: true }, { text: '2026' }], [{ text: 'ANDRII KRYLIUK', grey: true }]], 56, 56)),
  'public/og/cloth-posters.png',
);

// Liquid Glass Grid: a few glass cards on a dark ground. One drawing feeds the tile and the social card.
function glassArt(W, H, rowsY = [0.2, 0.5, 0.8]) {
  const palettes = [
    ['#5bc0be', '#3a506b'], ['#00b4d8', '#0077b6'], ['#ff5a1f', '#9d0208'], ['#c77dff', '#5a189a'], ['#ff3cac', '#2b86c5'],
    ['#a7c957', '#386641'], ['#b8c0ff', '#7b8cff'], ['#e9b872', '#8c3b1e'],
  ];
  const cols = [0.12, 0.31, 0.5, 0.69, 0.88];
  const cw = W * 0.15;
  const ch = cw * 1.26;
  let defs = '';
  let body = '';
  rowsY.forEach((ry, r) => {
    cols.forEach((cx, c) => {
      const id = `g${r}${c}`;
      const [a, b] = palettes[(c * 3 + r * 5) % palettes.length];
      // cards shrink toward the edges, as if they curved away on a sphere
      const far = Math.hypot((cx - 0.5) * 2, (ry - 0.5) * 1.4);
      const s = 1 - 0.16 * far * far;
      const w = cw * s, h = ch * s, x = W * cx - w / 2, y = H * ry - h / 2, rx = w * 0.13;
      defs += `<linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`;
      body += `<g>
        <rect x="${x - 2}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="none" stroke="#ff4d6d" stroke-opacity="0.5" stroke-width="3"/>
        <rect x="${x + 2}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="none" stroke="#4da3ff" stroke-opacity="0.5" stroke-width="3"/>
        <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="url(#${id})"/>
        <rect x="${x + 3}" y="${y + 3}" width="${w - 6}" height="${h - 6}" rx="${rx - 2}" fill="none" stroke="url(#rim)" stroke-width="3.5"/>
        <rect x="${x + w * 0.22}" y="${y + h * 0.18}" width="${w * 0.56}" height="${h * 0.04}" rx="${h * 0.02}" fill="#fff" fill-opacity="0.85"/>
      </g>`;
    });
  });
  return `<defs><linearGradient id="rim" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff0dc"/><stop offset="1" stop-color="#9fc4ff"/></linearGradient>
  <radialGradient id="ground" cx="0.5" cy="0.5" r="0.75"><stop offset="0" stop-color="#14182a"/><stop offset="1" stop-color="#07080c"/></radialGradient>${defs}</defs>
  <rect width="${W}" height="${H}" fill="url(#ground)"/>${body}`;
}

const glassSvg = (W, H, rows, extra = '') => `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice">
${glassArt(W, H, rows)}
${extra}
</svg>`;

await writeFile('public/media/glass-grid.svg', glassSvg(1440, 900));
await png(
  glassSvg(1200, 630, [0.5, 0.88], pills([[{ text: 'LIQUID GLASS GRID' }, { text: 'WEBGPU', round: true }, { text: '2026' }], [{ text: 'ANDRII KRYLIUK', grey: true }]], 56, 56)),
  'public/og/glass-grid.png',
);

// Unwoven: a card that is flush in the middle and comes apart into ribbons at both sides.
// Each ribbon is a slice of the card's own picture, pushed outward and stretched, like in the shader.
function unwovenArt(W, H, { scale = 0.7, dy = 0 } = {}) {
  const THREADS = 26;
  const ch = H * scale;
  const cw = ch * 0.8;
  const x0 = W / 2 - cw / 2;
  const y0 = H / 2 - ch / 2 + dy;
  const th = ch / THREADS;
  const flush = 0.2; // outer share of the card that comes apart on each side
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

  const hills = [
    ['#5a2748', 0.58, 28], ['#3b1c32', 0.68, 34], ['#2a1030', 0.78, 40], ['#160a22', 0.88, 46],
  ].map(([color, base, amp], k) => {
    let d = `M${x0} ${y0 + ch}`;
    for (let x = 0; x <= cw; x += 8) d += ` L${x0 + x} ${y0 + ch * base + Math.sin(x * 0.014 * (1 + k * 0.4) + k * 2) * amp * (ch / 460)}`;
    return `<path d="${d} L${x0 + cw} ${y0 + ch} Z" fill="${color}"/>`;
  }).join('');

  const scene = `<g id="scene">
    <rect x="${x0}" y="${y0}" width="${cw}" height="${ch}" fill="url(#sky)"/>
    <circle cx="${x0 + cw * 0.45}" cy="${y0 + ch * 0.4}" r="${cw * 0.1}" fill="#ffe2b8"/>
    ${hills}
  </g>`;

  let clips = '';
  let ribbons = '';
  for (let t = 0; t < THREADS; t++) {
    const yt = y0 + t * th;
    const centre = (t + 0.5) / THREADS - 0.5;
    for (const side of [-1, 1]) {
      const sliceW = cw * flush;
      const xs = side === 1 ? x0 + cw - sliceW : x0;           // the outer slice of this ribbon
      const id = `c${t}_${side}`;
      clips += `<clipPath id="${id}"><rect x="${xs}" y="${yt + th * 0.12}" width="${sliceW}" height="${th * 0.76}"/></clipPath>`;
      // The ribbon grows out of the edge of the flush middle: its slice is stretched outward from that edge.
      // Longer ribbons splay further and fade more, like the nearer-the-edge threads in the shader.
      const stretch = 1.5 + rnd() * 5;
      const splay = centre * ch * 0.22 * (stretch / 8);
      const anchor = side === 1 ? xs : xs + sliceW;               // inner end of the slice
      const fade = 1 - Math.min(1, (stretch - 1) / 8) * 0.78;
      ribbons += `<g transform="translate(0 ${splay.toFixed(1)}) translate(${anchor} 0) scale(${stretch.toFixed(2)} 1) translate(${-anchor} 0)" opacity="${fade.toFixed(2)}"><g clip-path="url(#${id})"><use href="#scene"/></g></g>`;
    }
  }
  // the flush middle of the card
  const mid = `<clipPath id="mid"><rect x="${x0 + cw * flush}" y="${y0}" width="${cw * (1 - 2 * flush)}" height="${ch}"/></clipPath><g clip-path="url(#mid)"><use href="#scene"/></g>`;

  // the scene lives in <defs>: it is drawn only through <use>, once per ribbon slice and once for the flush middle
  return `<defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#2b1055"/><stop offset="0.55" stop-color="#ff7e5f"/><stop offset="1" stop-color="#feb47b"/></linearGradient>${clips}${scene}</defs>
  <rect width="${W}" height="${H}" fill="#ffffff"/>${ribbons}${mid}`;
}

const unwovenSvg = (W, H, opts, extra = '') => `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice">
${unwovenArt(W, H, opts)}
${extra}
</svg>`;

await writeFile('public/media/unwoven.svg', unwovenSvg(1440, 900, { scale: 0.7 }));
await png(
  unwovenSvg(1200, 630, { scale: 0.6, dy: 44 }, pills([[{ text: 'UNWOVEN' }, { text: 'WEBGL', round: true }, { text: '2026' }], [{ text: 'ANDRII KRYLIUK', grey: true }]], 56, 56)),
  'public/og/unwoven.png',
);

// Lit Tubes: a twisting spindle of thin glowing strands on a dark ground, the same shape as the demo.
function lightArt(W, H, { scale = 0.84, dy = 0 } = {}) {
  const cx = W / 2;
  const cy = H / 2 + dy;
  const height = H * scale;
  let seed = 11;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const accents = ['#59d9ff', '#ff59cc', '#ffc773'];

  let pale = '';
  let glow = '';
  for (let k = 0; k < 120; k++) {
    const [s1, s2, s3, s4] = [rnd(), rnd(), rnd(), rnd()];
    const accent = rnd() < 0.16;
    let d = '';
    let depth = 0;
    for (let i = 0; i <= 60; i++) {
      const t = i / 60;
      const spindle = Math.pow(Math.sin(Math.PI * t), 1.3);
      const R = height * 0.26 * spindle * (0.25 + s2 * 0.9);
      const ang = s1 * Math.PI * 2 + t * (3 + s3 * 4);
      const w = t * 7 + s4 * 20;
      const x = cx + R * Math.cos(ang) + Math.sin(w) * 0.02 * height * spindle;
      const y = cy + (t - 0.5) * height + Math.cos(w * 0.7) * 0.012 * height;
      depth += Math.sin(ang) * spindle;
      d += `${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)} `;
    }
    const front = 0.5 + 0.5 * Math.tanh(depth / 8);        // strands facing us are brighter
    if (accent) {
      const c = accents[Math.floor(rnd() * accents.length)];
      glow += `<path d="${d}" stroke="${c}" stroke-width="2.2" opacity="0.95"/>`;
    } else {
      pale += `<path d="${d}" stroke="#cdd8ff" stroke-width="1.4" opacity="${(0.22 + front * 0.55).toFixed(2)}"/>`;
    }
  }
  return `<defs><radialGradient id="haze" cx="0.5" cy="0.5" r="0.55"><stop offset="0" stop-color="#2a2f6b" stop-opacity="0.55"/><stop offset="1" stop-color="#05060a" stop-opacity="0"/></radialGradient>
  <filter id="bloom" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="${H * 0.006}"/></filter></defs>
  <rect width="${W}" height="${H}" fill="#05060a"/><rect width="${W}" height="${H}" fill="url(#haze)"/>
  <g fill="none" stroke-linecap="round" stroke-linejoin="round">
    <g>${pale}</g>
    <g filter="url(#bloom)" opacity="0.9">${glow}</g>
    <g>${glow.replace(/stroke-width="2.2"/g, 'stroke-width="1.1"')}</g>
  </g>`;
}

const lightSvg = (W, H, opts, extra = '') => `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice">
${lightArt(W, H, opts)}
${extra}
</svg>`;

await writeFile('public/media/light-tubes.svg', lightSvg(1440, 900));
await png(
  lightSvg(1200, 630, { scale: 0.86, dy: 14 }, pills([[{ text: 'LIT TUBES' }, { text: 'WEBGPU', round: true }, { text: '2026' }], [{ text: 'ANDRII KRYLIUK', grey: true }]], 56, 56)),
  'public/og/light-tubes.png',
);

// Glass Xylophone: frosted capsules climbing an S-shaped helix on a lavender-to-violet gradient,
// a few of them tinted as if a sweep had just passed over them.
function xyloArt(W, H, { scale = 0.96, dy = 0 } = {}) {
  const N = 34;
  const cx = W / 2;
  const top = H * 0.5 - (H * scale) / 2 + dy;
  const rainbow = ['#ff0033', '#ff00d4', '#6a00ff', '#0090ff', '#00ffe1'];
  let bars = '';
  for (let k = 0; k < N; k++) {
    const t = k / (N - 1);
    // the helix seen from the side: x swings left and right, bars lean along the path
    const x = cx + Math.sin(t * Math.PI * 2 * 1.15 + 0.7) * W * 0.17;
    const y = top + t * H * scale;
    const dx = Math.cos(t * Math.PI * 2 * 1.15 + 0.7);
    const len = (0.7 + 0.3 * Math.abs(dx)) * H * 0.2;      // foreshortened where the bar points away
    const h = H * 0.052;
    const angle = (-dx * 14 - 8).toFixed(1);                 // degrees
    const swept = k >= 14 && k <= 21;                         // a stroke of colour, as when you play them
    const tint = rainbow[Math.min(4, Math.floor(((k - 14) / 8) * 5))];
    bars += `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${angle})">
      <rect x="${-len / 2}" y="${-h / 2}" width="${len}" height="${h}" rx="${h / 2}" fill="${swept ? tint : 'url(#frost)'}" fill-opacity="${swept ? 0.78 : 0.9}"/>
      <rect x="${-len / 2}" y="${-h / 2}" width="${len}" height="${h}" rx="${h / 2}" fill="url(#shine)"/>
      <rect x="${-len / 2 + 1}" y="${-h / 2 + 1}" width="${len - 2}" height="${h - 2}" rx="${h / 2 - 1}" fill="none" stroke="url(#iri)" stroke-opacity="0.55" stroke-width="1.6"/>
    </g>`;
  }
  return `<defs>
    <linearGradient id="bgx" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f1eefb"/><stop offset="0.55" stop-color="#a99be0"/><stop offset="1" stop-color="#6f50c4"/></linearGradient>
    <linearGradient id="frost" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#d9d3f5"/></linearGradient>
    <linearGradient id="shine" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="0.65"/><stop offset="0.5" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#fff" stop-opacity="0.25"/></linearGradient>
    <linearGradient id="iri" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#ff9ad5"/><stop offset="0.5" stop-color="#9ad0ff"/><stop offset="1" stop-color="#b6ffd8"/></linearGradient>
  </defs>
  <rect width="${W}" height="${H}" fill="url(#bgx)"/>${bars}`;
}

const xyloSvg = (W, H, opts, extra = '') => `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice">
${xyloArt(W, H, opts)}
${extra}
</svg>`;

await writeFile('public/media/xylophone.svg', xyloSvg(1440, 900));
await png(
  xyloSvg(1200, 630, { scale: 0.94, dy: 8 }, pills([[{ text: 'GLASS XYLOPHONE' }, { text: 'WEBGL', round: true }, { text: '2026' }], [{ text: 'ANDRII KRYLIUK', grey: true }]], 56, 56)),
  'public/og/xylophone.png',
);

// Curve Gallery: small framed pictures scattered along a wave on white, the one under the camera grown large.
function curveArt(W, H, { scale = 1, dy = 0 } = {}) {
  const cols = ['#6a3df0', '#ff7a59', '#2e9fd8', '#f2b632', '#e85d75', '#2b2f36', '#5fc19a'];
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  let items = '';
  const N = 90;
  for (let i = 0; i < N; i++) {
    const t = i / (N - 1);
    const x = W * (0.02 + 0.96 * t);
    const wave = Math.sin(t * Math.PI * 2 * 1.5) * H * 0.16 * scale;
    const y = H / 2 + dy + wave + (rnd() - 0.5) * H * 0.22 * scale;
    const d = Math.abs(t - 0.5);
    const focus = Math.max(0, 1 - d / 0.14) ** 3;
    const size = (H * 0.035 + rnd() * H * 0.035) * scale * (1 + focus * 7);
    const c = cols[Math.floor(rnd() * cols.length)];
    items += `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)})"><rect x="${-size / 2}" y="${-size / 2}" width="${size}" height="${size}" fill="${c}"/><rect x="${-size / 2 + size * 0.07}" y="${-size / 2 + size * 0.07}" width="${size * 0.86}" height="${size * 0.86}" fill="none" stroke="#fff" stroke-opacity="0.55" stroke-width="${Math.max(1, size * 0.02)}"/><circle cx="${size * 0.1}" cy="${-size * 0.08}" r="${size * 0.22}" fill="#fff" fill-opacity="0.8"/></g>`;
  }
  return `<rect width="${W}" height="${H}" fill="#ffffff"/>${items}`;
}

const curveSvg = (W, H, opts, extra = '') => `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice">
${curveArt(W, H, opts)}
${extra}
</svg>`;

await writeFile('public/media/curve-gallery.svg', curveSvg(1440, 900));
await png(
  curveSvg(1200, 630, { scale: 1, dy: 0 }, pills([[{ text: 'CURVE GALLERY' }, { text: 'WEBGL', round: true }, { text: '2026' }], [{ text: 'ANDRII KRYLIUK', grey: true }]], 56, 56)),
  'public/og/curve-gallery.png',
);

// Depth Gallery: a few cards stacked in depth over a soft two-blob mood background, nearest one largest.
function depthArt(W, H, { scale = 1, dy = 0 } = {}) {
  const cards = [
    { dx: 0.14, dy: -0.1, w: 0.1, c: ['#9db7a2', '#5d816a'], s: 0.55 },
    { dx: -0.12, dy: 0.08, w: 0.14, c: ['#f4a98c', '#e0675a'], s: 0.7 },
    { dx: 0.03, dy: -0.02, w: 0.2, c: ['#ffd56d', '#e89a4a'], s: 1 },
  ];
  let items = '';
  cards.forEach((k, i) => {
    const w = H * k.w * 2.2 * scale;
    const h = w * 1.28;
    const x = W / 2 + k.dx * H * 1.6 * scale - w / 2;
    const y = H / 2 + dy + k.dy * H * scale - h / 2;
    items += `<g opacity="${(0.55 + 0.45 * k.s).toFixed(2)}"><rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" fill="url(#dg${i})"/><circle cx="${(x + w * 0.62).toFixed(1)}" cy="${(y + h * 0.32).toFixed(1)}" r="${(w * 0.16).toFixed(1)}" fill="#fff" fill-opacity="0.75"/><path d="M${x.toFixed(1)} ${(y + h).toFixed(1)} L${(x + w * 0.45).toFixed(1)} ${(y + h * 0.62).toFixed(1)} L${(x + w).toFixed(1)} ${(y + h).toFixed(1)}Z" fill="#000" fill-opacity="0.18"/></g>`;
  });
  return `<defs>
    <radialGradient id="dgb1" cx="0.25" cy="0.3" r="0.7"><stop offset="0" stop-color="#ffd56d"/><stop offset="1" stop-color="#ffd56d" stop-opacity="0"/></radialGradient>
    <radialGradient id="dgb2" cx="0.78" cy="0.78" r="0.7"><stop offset="0" stop-color="#8fc9d6"/><stop offset="1" stop-color="#8fc9d6" stop-opacity="0"/></radialGradient>
    ${cards.map((k, i) => `<linearGradient id="dg${i}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${k.c[0]}"/><stop offset="1" stop-color="${k.c[1]}"/></linearGradient>`).join('')}
  </defs>
  <rect width="${W}" height="${H}" fill="#fbe8cd"/><rect width="${W}" height="${H}" fill="url(#dgb1)"/><rect width="${W}" height="${H}" fill="url(#dgb2)"/>${items}`;
}

const depthSvg = (W, H, opts, extra = '') => `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice">
${depthArt(W, H, opts)}
${extra}
</svg>`;

await writeFile('public/media/depth-gallery.svg', depthSvg(1440, 900));
await png(
  depthSvg(1200, 630, { scale: 1, dy: 0 }, pills([[{ text: 'DEPTH GALLERY' }, { text: 'WEBGL', round: true }, { text: '2026' }], [{ text: 'ANDRII KRYLIUK', grey: true }]], 56, 56)),
  'public/og/depth-gallery.png',
);

// Music Goo: a glassy blob around an orange core on warm grey, with a few lobes pushed out as if by a kick.
function gooArt(W, H, { scale = 1, dy = 0 } = {}) {
  const cx = W / 2;
  const cy = H / 2 + dy;
  const R = H * 0.34 * scale;
  const blob = (r, k) => {
    const pts = [];
    const N = 72;
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2;
      const wob = 1 + 0.07 * Math.sin(a * 3 + k) + 0.05 * Math.sin(a * 5 - k * 2) + 0.16 * Math.max(0, Math.cos(a - 2.4 + k)) ** 3 + 0.12 * Math.max(0, Math.cos(a + 0.6)) ** 4;
      pts.push([cx + Math.cos(a) * r * wob, cy + Math.sin(a) * r * wob]);
    }
    return 'M' + pts.map((q) => q.map((v) => v.toFixed(1)).join(' ')).join(' L') + 'Z';
  };
  return `<defs>
    <radialGradient id="gcore" cx="0.38" cy="0.32" r="0.8"><stop offset="0" stop-color="#ffb08a"/><stop offset="0.55" stop-color="#ff6a2c"/><stop offset="1" stop-color="#e2410f"/></radialGradient>
    <radialGradient id="gshell" cx="0.35" cy="0.3" r="0.9"><stop offset="0" stop-color="#ffffff" stop-opacity="0.75"/><stop offset="0.6" stop-color="#ffffff" stop-opacity="0.18"/><stop offset="1" stop-color="#fff" stop-opacity="0.45"/></radialGradient>
  </defs>
  <rect width="${W}" height="${H}" fill="#e9e4dc"/>
  <path d="${blob(R, 0.3)}" fill="url(#gshell)" stroke="#fff" stroke-opacity="0.8" stroke-width="3"/>
  <path d="${blob(R * 0.56, 1.1)}" fill="url(#gcore)"/>
  <ellipse cx="${(cx - R * 0.16).toFixed(1)}" cy="${(cy - R * 0.2).toFixed(1)}" rx="${(R * 0.09).toFixed(1)}" ry="${(R * 0.05).toFixed(1)}" fill="#fff" fill-opacity="0.85" transform="rotate(-30 ${cx} ${cy})"/>
  <ellipse cx="${(cx - R * 0.5).toFixed(1)}" cy="${(cy - R * 0.5).toFixed(1)}" rx="${(R * 0.12).toFixed(1)}" ry="${(R * 0.04).toFixed(1)}" fill="#fff" fill-opacity="0.9" transform="rotate(-40 ${cx} ${cy})"/>`;
}

const gooSvg = (W, H, opts, extra = '') => `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice">
${gooArt(W, H, opts)}
${extra}
</svg>`;

await writeFile('public/media/goo.svg', gooSvg(1440, 900));
await png(
  gooSvg(1200, 630, { scale: 1.05, dy: 10 }, pills([[{ text: 'MUSIC GOO' }, { text: 'WEBGL', round: true }, { text: '2026' }], [{ text: 'ANDRII KRYLIUK', grey: true }]], 56, 56)),
  'public/og/goo.png',
);

// Infinite Canvas: framed pictures of different sizes drifting in a dark space, the far ones fading out.
function canvasArt(W, H, { scale = 1, dy = 0 } = {}) {
  const tones = [['#5b7a8c', '#1f3140'], ['#c98e56', '#4a2c18'], ['#6d8a5a', '#1d2b1a'], ['#8d6f9a', '#2c1f36'], ['#d9c9a8', '#6b5a3e'], ['#4f6b7a', '#172229']];
  let seed = 11;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  let items = '';
  const N = 22;
  const list = [];
  for (let i = 0; i < N; i++) list.push({ x: rnd(), y: rnd(), z: rnd(), a: [0.8, 1.25, 1, 0.75][Math.floor(rnd() * 4)], c: tones[Math.floor(rnd() * tones.length)] });
  list.sort((p, q) => q.z - p.z); // far first
  let defs = '';
  list.forEach((p, i) => {
    const h = H * (0.1 + (1 - p.z) * 0.2) * scale;
    const w = h * p.a;
    const x = p.x * W * 1.05 - W * 0.025;
    const y = p.y * H * 1.05 - H * 0.025 + dy;
    const op = (0.25 + (1 - p.z) * 0.75).toFixed(2);
    defs += `<linearGradient id="ic${i}" x1="0" y1="0" x2="0.8" y2="1"><stop offset="0" stop-color="${p.c[0]}"/><stop offset="1" stop-color="${p.c[1]}"/></linearGradient>`;
    items += `<g opacity="${op}"><rect x="${(x - w / 2).toFixed(1)}" y="${(y - h / 2).toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" fill="url(#ic${i})"/><path d="M${(x - w / 2).toFixed(1)} ${(y + h / 2).toFixed(1)} L${(x - w * 0.1).toFixed(1)} ${(y + h * 0.05).toFixed(1)} L${(x + w / 2).toFixed(1)} ${(y + h / 2).toFixed(1)}Z" fill="#000" fill-opacity="0.25"/></g>`;
  });
  return `<defs>${defs}</defs><rect width="${W}" height="${H}" fill="#0e0d0c"/>${items}`;
}

const canvasSvg = (W, H, opts, extra = '') => `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice">
${canvasArt(W, H, opts)}
${extra}
</svg>`;

await writeFile('public/media/infinite-canvas.svg', canvasSvg(1440, 900));
await png(
  canvasSvg(1200, 630, { scale: 1, dy: 0 }, pills([[{ text: 'INFINITE CANVAS' }, { text: 'WEBGL', round: true }, { text: '2026' }], [{ text: 'ANDRII KRYLIUK', grey: true }]], 56, 56)),
  'public/og/infinite-canvas.png',
);

// icons
const iconSvg = await sharp('public/favicon.svg').resize(180, 180).png().toBuffer();
await writeFile('public/apple-touch-icon.png', iconSvg);

// favicon.ico = ICO container holding a 48x48 PNG
const png48 = await sharp('public/favicon.svg').resize(48, 48).png().toBuffer();
const header = Buffer.alloc(22);
header.writeUInt16LE(0, 0); header.writeUInt16LE(1, 2); header.writeUInt16LE(1, 4);
header.writeUInt8(48, 6); header.writeUInt8(48, 7); header.writeUInt8(0, 8); header.writeUInt8(0, 9);
header.writeUInt16LE(1, 10); header.writeUInt16LE(32, 12);
header.writeUInt32LE(png48.length, 14); header.writeUInt32LE(22, 18);
await writeFile('public/favicon.ico', Buffer.concat([header, png48]));

console.log('og images and icons generated');
