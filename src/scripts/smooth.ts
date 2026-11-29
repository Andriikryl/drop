import Lenis from 'lenis';
import 'lenis/dist/lenis.css';

const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Smooth wheel scrolling (touch stays native). Skipped for reduced motion. */
export const lenis = reduced ? null : new Lenis({ lerp: 0.1, wheelMultiplier: 1 });

if (lenis) {
  const raf = (t: number) => {
    lenis.raf(t);
    requestAnimationFrame(raf);
  };
  requestAnimationFrame(raf);
}

/** Jump without animation (page switches, scroll restore). */
export function jumpTo(y: number) {
  if (lenis) lenis.scrollTo(y, { immediate: true, force: true });
  else scrollTo(0, y);
}

export function setScrollLocked(locked: boolean) {
  document.documentElement.style.overflow = locked ? 'hidden' : '';
  if (!lenis) return;
  if (locked) lenis.stop();
  else lenis.start();
}
