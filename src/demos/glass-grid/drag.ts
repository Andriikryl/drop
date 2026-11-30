/**
 * Two-axis drag/wheel input with easing and momentum. The grid never scrolls natively.
 * (x, y) is where the "camera" is in grid space, in world units.
 *
 * Full-screen demos own the whole wheel. Inside a normal page (a project hero) the wheel keeps scrolling the page.
 */
export function createDrag(el: HTMLElement, unitsPerPx: () => number, pitch: () => { x: number; y: number }, captureWheel: boolean) {
  const target = { x: 0, y: 0 };
  const value = { x: 0, y: 0 };
  let dragging = false;
  let lastX = 0;
  let lastY = 0;
  let lastT = 0;
  const vel = { x: 0, y: 0 }; // px/s of the last drag moves

  const onWheel = (e: WheelEvent) => {
    if (!captureWheel) return;
    e.preventDefault();
    const k = unitsPerPx() * (e.deltaMode === 1 ? 32 : 1);
    target.x += e.deltaX * k;
    target.y -= e.deltaY * k; // wheel down = camera moves down, the content moves up
  };

  const onDown = (e: PointerEvent) => {
    dragging = true;
    lastX = e.clientX;
    lastY = e.clientY;
    lastT = performance.now();
    vel.x = vel.y = 0;
    el.setPointerCapture(e.pointerId);
  };
  const onMove = (e: PointerEvent) => {
    if (!dragging) return;
    const now = performance.now();
    const dx = e.clientX - lastX;
    const dy = e.clientY - lastY;
    const k = unitsPerPx();
    target.x -= dx * k; // the content follows the finger, so the camera goes the other way
    target.y += dy * k;
    const dt = Math.max(1, now - lastT) / 1000;
    vel.x = vel.x * 0.6 + ((-dx * k) / dt) * 0.4;
    vel.y = vel.y * 0.6 + ((dy * k) / dt) * 0.4;
    lastX = e.clientX;
    lastY = e.clientY;
    lastT = now;
  };
  const onUp = () => {
    if (!dragging) return;
    dragging = false;
    if (performance.now() - lastT < 80) {
      target.x += vel.x * 0.25; // momentum
      target.y += vel.y * 0.25;
    }
  };
  const onKey = (e: KeyboardEvent) => {
    const p = pitch();
    if (e.key === 'ArrowRight') target.x += p.x;
    else if (e.key === 'ArrowLeft') target.x -= p.x;
    else if (e.key === 'ArrowUp') target.y += p.y;
    else if (e.key === 'ArrowDown') target.y -= p.y;
  };

  el.addEventListener('wheel', onWheel, { passive: false });
  el.addEventListener('pointerdown', onDown);
  el.addEventListener('pointermove', onMove);
  el.addEventListener('pointerup', onUp);
  el.addEventListener('pointercancel', onUp);
  addEventListener('keydown', onKey);

  return {
    tick(dt: number) {
      const k = 1 - Math.exp(-dt * 8);
      value.x += (target.x - value.x) * k;
      value.y += (target.y - value.y) * k;
      const moving = dragging || Math.abs(target.x - value.x) > 0.0005 || Math.abs(target.y - value.y) > 0.0005;
      if (!moving) {
        value.x = target.x;
        value.y = target.y;
      }
      return { x: value.x, y: value.y, moving };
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
