/**
 * Tiny virtual scroll: the page never scrolls natively. Wheel, drag and arrow keys all become deltas
 * on one eased value, so a drag gets the same easing and momentum as the wheel.
 *
 * `captureVerticalWheel`: a full-screen demo owns the whole wheel. When the demo sits inside a normal page
 * (a project hero) a vertical wheel must keep scrolling that page, so only sideways wheel/trackpad,
 * drag and arrow keys drive the strip.
 */
export function createScroll(el: HTMLElement, pitch: () => number, captureVerticalWheel = true) {
  let target = 0;
  let value = 0;
  let dragging = false;
  let lastX = 0;
  let lastT = 0;
  let dragVel = 0; // px/s of the last drag moves

  const push = (d: number) => {
    target += d;
  };

  const onWheel = (e: WheelEvent) => {
    const sideways = Math.abs(e.deltaX) > Math.abs(e.deltaY);
    if (!sideways && !captureVerticalWheel) return; // let the page scroll
    e.preventDefault();
    // in full-screen mode a vertical wheel drives the horizontal strip too
    const d = sideways ? e.deltaX : e.deltaY;
    push(d * (e.deltaMode === 1 ? 32 : 1));
  };

  const onDown = (e: PointerEvent) => {
    dragging = true;
    lastX = e.clientX;
    lastT = performance.now();
    dragVel = 0;
    el.setPointerCapture(e.pointerId);
  };
  const onMove = (e: PointerEvent) => {
    if (!dragging) return;
    const now = performance.now();
    const dx = lastX - e.clientX; // dragging left moves the strip forward
    push(dx);
    const dt = Math.max(1, now - lastT) / 1000;
    dragVel = dragVel * 0.6 + (dx / dt) * 0.4;
    lastX = e.clientX;
    lastT = now;
  };
  const onUp = () => {
    if (!dragging) return;
    dragging = false;
    // momentum after release
    if (performance.now() - lastT < 80) push(dragVel * 0.22);
  };

  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') push(pitch());
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') push(-pitch());
  };

  el.addEventListener('wheel', onWheel, { passive: false });
  el.addEventListener('pointerdown', onDown);
  el.addEventListener('pointermove', onMove);
  el.addEventListener('pointerup', onUp);
  el.addEventListener('pointercancel', onUp);
  addEventListener('keydown', onKey);

  return {
    /** Advance the eased value. Returns the value and whether it is still moving. */
    tick(dt: number) {
      value += (target - value) * (1 - Math.exp(-dt * 7));
      const moving = Math.abs(target - value) > 0.05 || dragging;
      if (!moving) value = target;
      return { value, moving };
    },
    dispose() {
      el.removeEventListener('wheel', onWheel);
      el.removeEventListener('pointerdown', onDown);
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerup', onUp);
      el.removeEventListener('pointercancel', onUp);
      removeEventListener('keydown', onKey);
    },
  };
}
