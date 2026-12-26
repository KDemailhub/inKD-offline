import { useEffect, type RefObject } from 'react';

/**
 * Gives a slide that has come to rest some depth: its pictures and headings
 * lift off the page one after another and shift slightly with the pointer, and
 * a full-page picture drifts slowly closer. Nothing disappears or reappears,
 * so the slide you were flying towards is the slide you arrive at.
 *
 * `flat` puts everything back in place, for drawing and for looking closely.
 */
export function useSlideDepth(ref: RefObject<HTMLElement>, key: string | null, flat: boolean) {
  useEffect(() => {
    const root = ref.current;
    if (!root || !key || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const page = root.getBoundingClientRect();
    const area = Math.max(1, page.width * page.height);
    const picked = root.querySelectorAll<HTMLElement>('.inkd-stage-item, .inkd-slide-face-tile, .inkd-slide-content > :is(h1, h2, h3, p, ul, ol, blockquote, figure, table), h1');
    const seen: HTMLElement[] = [];
    picked.forEach((el) => {
      if (seen.some((s) => s.contains(el))) return;
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) return;
      const picture = el.classList.contains('inkd-slide-face-tile') || !!el.querySelector('img, video');
      seen.push(el);
      if (picture && (r.width * r.height) / area > 0.62) { el.classList.add('inkd-drift'); return; }
      el.style.setProperty('--d', picture ? '1' : /^H\d$/.test(el.tagName) || el.querySelector('h1, h2, h3') ? '0.55' : '0.22');
      el.style.setProperty('--i', String(Math.min(8, seen.length - 1)));
      el.classList.add('inkd-depth');
      if (picture) el.classList.add('inkd-depth-picture');
    });
    const raise = requestAnimationFrame(() => root.classList.toggle('is-lifted', !flat));

    // The page follows the pointer on a soft spring; it stops drawing once still.
    const at = { x: 0, y: 0, vx: 0, vy: 0, tx: 0, ty: 0 };
    let raf = 0;
    let last = 0;
    const step = (now: number) => {
      const dt = Math.min(0.034, Math.max(0, now - last) / 1000) / 4;
      last = now;
      for (let i = 0; i < 4; i++) {
        at.vx += (60 * (at.tx - at.x) - 14 * at.vx) * dt; at.x += at.vx * dt;
        at.vy += (60 * (at.ty - at.y) - 14 * at.vy) * dt; at.y += at.vy * dt;
      }
      const still = Math.hypot(at.tx - at.x, at.ty - at.y) < 0.002 && Math.hypot(at.vx, at.vy) < 0.004;
      root.style.setProperty('--px', at.x.toFixed(4));
      root.style.setProperty('--py', at.y.toFixed(4));
      raf = still ? 0 : requestAnimationFrame(step);
    };
    const go = () => { if (!raf) { last = performance.now(); raf = requestAnimationFrame(step); } };
    const move = (e: PointerEvent) => {
      at.tx = -((e.clientX / window.innerWidth) * 2 - 1);
      at.ty = -((e.clientY / window.innerHeight) * 2 - 1);
      go();
    };
    if (!flat) window.addEventListener('pointermove', move, { passive: true });
    return () => {
      cancelAnimationFrame(raise);
      cancelAnimationFrame(raf);
      window.removeEventListener('pointermove', move);
      root.classList.remove('is-lifted');
      root.style.removeProperty('--px');
      root.style.removeProperty('--py');
      seen.forEach((el) => el.classList.remove('inkd-depth', 'inkd-depth-picture', 'inkd-drift'));
    };
  }, [ref, key, flat]);
}
