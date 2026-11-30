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
