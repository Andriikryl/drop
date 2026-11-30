/**
 * Takes a real screenshot of every live demo and saves it as the tile poster.
 *
 *   pnpm dev            (in another terminal, port 4321)
 *   node scripts/capture-posters.mjs [slug ...]
 *
 * It drives Google Chrome over the DevTools protocol (no extra packages): open the standalone
 * demo page, hide the site chrome, wait for the scene to settle, grab a JPEG.
 */
import { spawn } from 'node:child_process';
import { mkdtemp, writeFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const ORIGIN = process.env.ORIGIN ?? 'http://localhost:4321';
const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const PORT = 9333;
const W = 1440;
const H = 900;

// how long each scene needs (ms) and, optionally, a pointer sweep to wake up interaction-driven ones
const sweep = (y, from, to, steps = 24) => ({ y, from, to, steps });
const DEMOS = [
  { slug: 'bubbles', wait: 6000 },
  { slug: 'cloth-posters', wait: 9000 },
  { slug: 'glass-grid', wait: 7000 },
  { slug: 'unwoven', wait: 7000 },
  { slug: 'light-tubes', wait: 9000 },
  { slug: 'xylophone', wait: 7000, sweep: sweep(450, 500, 950) },
  { slug: 'curve-gallery', wait: 9000 },
  { slug: 'depth-gallery', wait: 9000 },
  { slug: 'goo', wait: 6000 },
  { slug: 'infinite-canvas', wait: 9000 },
];

const only = process.argv.slice(2);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const profile = await mkdtemp(join(tmpdir(), 'poster-chrome-'));
const chrome = spawn(CHROME, [
  '--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`,
  '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl',
  '--hide-scrollbars', '--mute-audio', `--window-size=${W},${H}`, '--force-device-scale-factor=1', 'about:blank',
], { stdio: 'ignore' });

async function waitForChrome() {
  for (let i = 0; i < 50; i++) {
    try {
      return await (await fetch(`http://127.0.0.1:${PORT}/json/version`)).json();
    } catch {
      await sleep(200);
    }
  }
  throw new Error('Chrome did not start');
}

try {
  await waitForChrome();
  const target = await (await fetch(`http://127.0.0.1:${PORT}/json/new?about:blank`, { method: 'PUT' })).json();
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  let id = 0;
  const pending = new Map();
  ws.onmessage = (m) => {
    const msg = JSON.parse(m.data);
    if (msg.id && pending.has(msg.id)) {
      pending.get(msg.id)(msg);
      pending.delete(msg.id);
    }
  };
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const myId = ++id;
      pending.set(myId, (msg) => (msg.error ? reject(new Error(msg.error.message)) : resolve(msg.result)));
      ws.send(JSON.stringify({ id: myId, method, params }));
    });

  await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
  await mkdir('public/media', { recursive: true });

  for (const d of DEMOS) {
    if (only.length && !only.includes(d.slug)) continue;
    await send('Page.navigate', { url: `${ORIGIN}/demos/${d.slug}` });
    await sleep(1500);
    await send('Runtime.evaluate', {
      expression: `(() => { const s = document.createElement('style'); s.textContent = 'header,astro-dev-toolbar,.demo-hint,.demo-bar,.demo-toggle,.depth-label,.preloader{display:none!important}'; document.head.append(s); })()`,
    });
    if (d.sweep) {
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: d.sweep.from, y: d.sweep.y });
      for (let i = 0; i <= d.sweep.steps; i++) {
        const x = d.sweep.from + ((d.sweep.to - d.sweep.from) * i) / d.sweep.steps;
        await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y: d.sweep.y });
        await sleep(30);
      }
    }
    await sleep(d.wait);
    const { data } = await send('Page.captureScreenshot', { format: 'jpeg', quality: 84 });
    await writeFile(`public/media/${d.slug}.jpg`, Buffer.from(data, 'base64'));
    console.log('captured', d.slug);
  }
  ws.close();
} finally {
  chrome.kill();
}
