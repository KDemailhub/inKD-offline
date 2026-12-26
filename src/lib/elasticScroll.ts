/**
 * Scrolling past the end gives a little and springs back, on every scrolling
 * list in the app. Only the content moves; the panel around it stays put.
 */
const LIMIT = 64;

function scrollerFor(target: EventTarget | null, dy: number): HTMLElement | null {
  let el = target instanceof Element ? target : null;
  for (; el && el !== document.body; el = el.parentElement) {
    if (!(el instanceof HTMLElement)) continue;
    // Surfaces that use the wheel themselves, and text being typed.
    if (el.matches('[data-space-stage], [data-no-elastic], canvas, textarea, iframe, [contenteditable="true"]')) return null;
    const room = el.scrollHeight - el.clientHeight;
    if (room < 2 || el.clientHeight < 160) continue;
    if (!/auto|scroll/.test(getComputedStyle(el).overflowY)) continue;
    const atEnd = dy > 0 ? el.scrollTop >= room - 1 : el.scrollTop <= 0;
    // Still able to scroll: this is an ordinary scroll, nothing to add.
    return atEnd ? el : null;
  }
  return null;
}

export function installElasticScroll(): () => void {
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return () => {};
  let el: HTMLElement | null = null;
  let y = 0;
  let v = 0;
  let last = 0;
  let raf = 0;
  /** When the scroller reached its end; a wheel turn that only just got there does not bounce. */
  let lastScroll = 0;

  const show = () => { if (el) { el.classList.toggle('inkd-elastic', y !== 0); if (y) el.style.setProperty('--give', `${y.toFixed(1)}px`); else el.style.removeProperty('--give'); } };
  const stop = () => { y = 0; v = 0; show(); el = null; raf = 0; };
  const step = (now: number) => {
    const dt = Math.min(0.034, Math.max(0, now - last) / 1000) / 4;
    last = now;
    for (let i = 0; i < 4; i++) { v += (-190 * y - 25 * v) * dt; y += v * dt; }
    if (!el?.isConnected || (Math.abs(y) < 0.3 && Math.abs(v) < 6)) { stop(); return; }
    show();
    raf = requestAnimationFrame(step);
  };
  const wheel = (e: WheelEvent) => {
    if (e.defaultPrevented || e.ctrlKey || e.shiftKey || Math.abs(e.deltaY) < Math.abs(e.deltaX)) return;
    const hit = scrollerFor(e.target, e.deltaY);
    if (!hit || performance.now() - lastScroll < 60) return;
    if (el && el !== hit) { cancelAnimationFrame(raf); stop(); }
    el = hit;
    // The further it is pulled, the harder it pulls back.
    const push = Math.max(-120, Math.min(120, e.deltaMode === 1 ? e.deltaY * 32 : e.deltaY));
    v -= push * 6 * Math.max(0, 1 - Math.abs(y) / LIMIT);
    if (!raf) { last = performance.now(); raf = requestAnimationFrame(step); }
  };
  const scrolled = () => { lastScroll = performance.now(); };
  document.addEventListener('wheel', wheel, { passive: true });
  document.addEventListener('scroll', scrolled, { passive: true, capture: true });
  return () => {
    document.removeEventListener('wheel', wheel);
    document.removeEventListener('scroll', scrolled, { capture: true });
    cancelAnimationFrame(raf);
    stop();
  };
}
