import gsap from 'gsap';
import { CustomEase } from 'gsap/CustomEase';
import { jumpTo, setScrollLocked } from './smooth';

gsap.registerPlugin(CustomEase);
CustomEase.create('numbers', '0.76,0,0.24,1');

const root = document.documentElement;
const app = document.getElementById('app')!;
const home = app.querySelector<HTMLElement>('.home')!;
const demoLoaders = import.meta.glob<{ default: (el: HTMLElement) => (() => void) | void }>('../demos/*/index.ts');
const demoDisposers = new Map<string, () => void>();

/** Start the live demo inside a project hero, if the project has one. */
async function mountDemo(slug: string) {
  const page = pages.get(slug);
  const host = page?.querySelector<HTMLElement>('[data-demo]');
  if (!host || demoDisposers.has(slug)) return;
  const load = demoLoaders[`../demos/${host.dataset.demo}/index.ts`];
  if (!load) return;
  demoDisposers.set(slug, () => {}); // guard against double mounting while loading
  const mod = await load();
  const dispose = mod.default(host);
  demoDisposers.set(slug, dispose ?? (() => {}));
}

function unmountDemo(slug: string) {
  demoDisposers.get(slug)?.();
  demoDisposers.delete(slug);
}

const pages = new Map(
  [...app.querySelectorAll<HTMLElement>('.project')].map((el) => [el.dataset.slug!, el]),
);

let current: string | null = app.dataset.initial || null;
let busy = false;
let homeScroll = 0;
let homeRevealed = false;

/* ---------- live preview on tile hover ---------- */

interface LiveTile {
  tile: HTMLElement;
  el: HTMLElement;
  dispose: (() => void) | null;
  cancelled: boolean;
  timer: number;
  idle: number;
}
let live: LiveTile | null = null;
const canHover = matchMedia('(hover: hover) and (pointer: fine)').matches && !matchMedia('(prefers-reduced-motion: reduce)').matches;

function stopLive(l: LiveTile | null) {
  if (!l) return;
  l.cancelled = true;
  clearTimeout(l.timer);
  clearTimeout(l.idle);
  l.dispose?.();
  l.el.replaceChildren();
  l.el.classList.remove('is-on');
  if (live === l) live = null;
}

async function startLive(l: LiveTile) {
  const load = demoLoaders[`../demos/${l.tile.dataset.demo}/index.ts`];
  if (!load) return;
  const mod = await load();
  if (l.cancelled) return;
  l.dispose = mod.default(l.el) ?? (() => {});
  // fade the scene in once it has a canvas and a few frames on it; the screenshot stays underneath until then
  const started = performance.now();
  const poll = () => {
    if (l.cancelled) return;
    if (l.el.querySelector('canvas') && performance.now() - started > 500) l.el.classList.add('is-on');
    else if (performance.now() - started < 4000) requestAnimationFrame(poll);
  };
  poll();
}

if (canHover) {
  home.addEventListener('pointerover', (e) => {
    if (e.pointerType !== 'mouse' || busy || current) return;
    const tile = (e.target as HTMLElement).closest<HTMLElement>('a.tile[data-demo]');
    if (!tile) return;
    if (live?.tile === tile) {
      // came back before the fade finished: keep the same scene running
      clearTimeout(live.idle);
      live.el.classList.add('is-on');
      return;
    }
    stopLive(live);
    const el = tile.querySelector<HTMLElement>('.tile__live');
    if (!el) return;
    const l: LiveTile = { tile, el, dispose: null, cancelled: false, timer: 0, idle: 0 };
    live = l;
    l.timer = window.setTimeout(() => startLive(l), 220); // ignore a pointer that is just passing through
  });
  home.addEventListener('pointerout', (e) => {
    const tile = (e.target as HTMLElement).closest<HTMLElement>('a.tile[data-demo]');
    if (!tile || !live || live.tile !== tile) return;
    if (tile.contains(e.relatedTarget as Node | null)) return;
    const l = live;
    l.el.classList.remove('is-on');
    l.idle = window.setTimeout(() => stopLive(l), 600); // dispose after the fade-out
  });
}

/* ---------- reveal on load ---------- */

function revealHome() {
  if (homeRevealed) return;
  homeRevealed = true;
  const medias = [...home.querySelectorAll<HTMLElement>('.tile__media')];
  gsap.set(medias, { yPercent: 101 });
  root.classList.add('ready');
  gsap.to(medias, {
    yPercent: 0,
    duration: 1.2,
    ease: 'numbers',
    stagger: { each: 0.05, from: 'start' },
  });
}


/* ---------- preloader (first visit of a session, home only) ---------- */

const preloader = app.querySelector<HTMLElement>('.preloader');

function runPreloader() {
  const text = preloader!.querySelector<HTMLElement>('.preloader__t')!;
  try {
    sessionStorage.setItem('seen', '1');
  } catch {
    /* private mode: preloader simply shows again next time */
  }
  setScrollLocked(true);
  const tl = gsap.timeline({
    onComplete: () => {
      root.classList.remove('preload');
      gsap.set(preloader, { clearProps: 'all' });
      setScrollLocked(false);
    },
  });
  tl.fromTo(text, { yPercent: 110 }, { yPercent: 0, duration: 0.7, ease: 'numbers' })
    .to({}, { duration: 0.35 })
    .to(text, { yPercent: -110, duration: 0.5, ease: 'numbers' })
    .to(preloader, { yPercent: -100, duration: 0.8, ease: 'numbers' }, '-=0.2')
    .add(revealHome, '-=0.5'); // tiles start sliding in while the cover lifts
}

/* ---------- page transitions ---------- */

const lock = setScrollLocked;

async function openProject(slug: string, opts: { push: boolean }) {
  const page = pages.get(slug);
  if (!page || busy) return;
  busy = true;
  stopLive(live); // one WebGL scene at a time: the hero demo takes over
  lock(true);
  homeScroll = scrollY;
  if (opts.push) history.pushState({ slug }, '', `/work/${slug}`);
  document.title = page.dataset.title ?? document.title;

  const slides = [...page.querySelectorAll<HTMLElement>('[data-slide]')];

  // Incoming page sits above home, aligned with the current viewport.
  page.classList.add('is-open', 'is-entering');
  gsap.set(page, { y: homeScroll });
  gsap.set(slides, { y: innerHeight });
  mountDemo(slug);

  await gsap.to(slides, { y: 0, duration: 1.2, ease: 'numbers' });

  // Finish: home is gone, page returns to normal flow, scroll resets without a jump.
  home.classList.add('is-hidden');
  page.classList.remove('is-entering');
  gsap.set([page, ...slides], { clearProps: 'transform' });
  jumpTo(0);

  current = slug;
  lock(false);
  busy = false;
}

async function closeProject(opts: { push: boolean }) {
  if (!current || busy) return;
  const page = pages.get(current)!;
  busy = true;
  lock(true);
  if (opts.push) history.pushState({}, '', '/');
  document.title = app.dataset.homeTitle ?? document.title;

  const s = scrollY;
  home.classList.remove('is-hidden');
  page.classList.remove('is-open');
  page.classList.add('is-leaving');
  page.style.top = `${-s}px`;
  jumpTo(homeScroll);
  revealHome();

  await gsap.to(page, { y: innerHeight + s, duration: 1, ease: 'numbers' });

  page.classList.remove('is-leaving');
  page.style.top = '';
  gsap.set(page, { clearProps: 'transform' });
  unmountDemo(page.dataset.slug!);
  current = null;
  lock(false);
  busy = false;
}

/* ---------- events ---------- */

home.addEventListener('click', (e) => {
  const tile = (e.target as HTMLElement).closest<HTMLElement>('a.tile');
  if (!tile || e.metaKey || e.ctrlKey || e.shiftKey) return;
  e.preventDefault();
  openProject(tile.dataset.slug!, { push: true });
});

app.addEventListener('click', (e) => {
  const homeLink = (e.target as HTMLElement).closest('[data-home]');
  if (!homeLink) return;
  e.preventDefault();
  if (current) closeProject({ push: true });
  else jumpTo(0);
});

addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeProject({ push: true });
});

addEventListener('popstate', () => {
  const slug = location.pathname.match(/^\/work\/([^/]+)/)?.[1] ?? null;
  if (slug && !current) openProject(slug, { push: false });
  else if (!slug && current) closeProject({ push: false });
});

/* ---------- init ---------- */

if (current) {
  root.classList.add('ready'); // opened directly on a project page
  mountDemo(current);
} else if (preloader && root.classList.contains('preload')) {
  runPreloader();
} else {
  revealHome();
}
