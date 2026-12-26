import type { Topic } from '@/hooks/useCourses';

/** What a page can do in front of a room, besides standing there. */
export interface PageExtras {
  /** Show the points one press at a time. */
  reveal?: boolean;
  /** Planned time for this page. */
  minutes?: number;
}
export const extrasOf = (t: Topic | null | undefined): PageExtras => ((t as any)?.extras as PageExtras | null) ?? {};
export const withExtras = (t: Topic, change: Partial<PageExtras>): PageExtras | null => {
  const next = Object.fromEntries(Object.entries({ ...extrasOf(t), ...change }).filter(([, v]) => v !== undefined && v !== null && v !== false && v !== 0));
  return Object.keys(next).length ? next : null;
};

/** One press: things that appear, a question that is answered, or a picture that changes from before to after. */
export interface Step { show?: Element[]; answer?: Element; sweep?: Element }

const HEAD = /^H[1-6]$/;
const BLOCK = 'p,h1,h2,h3,h4,h5,h6,ul,ol,blockquote,pre,table,div';
const SEEN = 'img,video,audio,table,hr,svg,.katex';
const full = (e: Element) => !!(e.textContent ?? '').replace(/[\s\u00a0\u200b]/g, '') || e.matches(SEEN) || !!e.querySelector(SEEN);

/**
 * The presses a page needs, in reading order. Works on the page on screen and
 * on a parsed copy alike, so the count and the picture always agree.
 */
export function stepsOf(root: Element, reveal: boolean): Step[] {
  const steps: Step[] = [];
  if (!reveal) {
    root.querySelectorAll('.inkd-quiz, .inkd-compare').forEach((e) => {
      if (e.matches('.inkd-compare')) { if (e.querySelectorAll('img').length > 1) steps.push({ sweep: e }); }
      else steps.push({ answer: e });
    });
    return steps;
  }
  let heads: Element[] = [];
  const put = (...show: Element[]) => { steps.push({ show: [...heads, ...show] }); heads = []; };
  const walk = (e: Element) => {
    if (!full(e)) return;
    if (e.matches('.inkd-quiz')) { put(e); steps.push({ answer: e }); return; }
    if (e.matches('.inkd-compare')) { put(e); steps.push({ sweep: e }); return; }
    if (HEAD.test(e.tagName)) { heads.push(e); return; }
    if (/^(UL|OL)$/.test(e.tagName)) { [...e.children].filter(full).forEach((li) => put(li)); return; }
    const inner = e.tagName === 'DIV' ? [...e.children].filter((c) => c.matches(BLOCK) || c.querySelector('ul,ol,.inkd-quiz,.inkd-compare')) : [];
    const loose = [...e.childNodes].some((n) => n.nodeType === 3 && !!n.textContent?.trim());
    if (inner.length && !loose && !boxed(e)) [...e.children].forEach(walk); else put(e);
  };
  const stage = root.matches('.inkd-stage') ? root : root.querySelector('.inkd-stage');
  if (stage) {
    const at = (e: Element) => { const s = (e as HTMLElement).style; return { y: parseFloat(s.top) || 0, x: parseFloat(s.left) || 0 }; };
    const items = [...stage.children].map((e) => ({ e, ...at(e) })).sort((a, b) => (Math.abs(a.y - b.y) > 7 ? a.y - b.y : a.x - b.x));
    items.forEach(({ e }, i) => {
      // The title, or whatever comes first, greets the room.
      const kids = [...e.children];
      if (i === 0) {
        if (kids.length > 1 && !e.querySelector(':scope > img')) kids.slice(1).forEach(walk);
        return;
      }
      if (e.querySelector(':scope > img') || kids.length === 0) { if (full(e)) put(e); } else kids.forEach(walk);
      if (heads.length) put();
    });
  } else [...root.children].forEach(walk);
  if (heads.length) put();
  return steps;
}
/** A coloured box appears as one, or its colour would stand there empty. */
const boxed = (e: Element) => /background(-color)?\s*:/.test((e as HTMLElement).getAttribute('style') ?? '');

const counts = new Map<string, number>();
export function countSteps(html: string | null | undefined, reveal: boolean): number {
  if (!html || (!reveal && !/inkd-(quiz|compare)/.test(html))) return 0;
  const key = `${reveal}${html}`;
  let n = counts.get(key);
  if (n === undefined) {
    n = stepsOf(new DOMParser().parseFromString(html, 'text/html').body, reveal).length;
    if (counts.size > 400) counts.clear();
    counts.set(key, n);
  }
  return n;
}
export const stepsIn = (t: Topic | null | undefined) => countSteps(t?.content, !!extrasOf(t).reveal);

/** Puts a page into the state it has after `done` presses. */
export function applySteps(root: Element, steps: Step[], done: number, live: boolean) {
  steps.forEach((s, i) => {
    const on = i < done;
    s.show?.forEach((e) => e.classList.toggle('inkd-wait', !on));
    s.answer?.classList.toggle('inkd-ask-open', !on);
    s.answer?.classList.toggle('inkd-told', on);
    if (s.sweep) {
      const was = s.sweep.getAttribute('data-swept');
      const now = on ? '1' : '0';
      if (was === now) return;
      s.sweep.setAttribute('data-swept', now);
      sweep(s.sweep as HTMLElement, on, live && was !== null);
    }
  });
  root.classList.toggle('inkd-stepping', steps.length > 0);
}
export function clearSteps(root: Element) {
  root.querySelectorAll('.inkd-wait, .inkd-ask-open').forEach((e) => e.classList.remove('inkd-wait', 'inkd-ask-open'));
  root.querySelectorAll<HTMLElement>('.inkd-compare[data-swept]').forEach((e) => { e.removeAttribute('data-swept'); e.getAnimations?.().forEach((a) => a.cancel()); e.style.removeProperty('--cut'); });
  root.classList.remove('inkd-stepping');
}

/** Before → all of after → half and half, so the room sees the change first and can compare then. */
function sweep(e: HTMLElement, on: boolean, move: boolean) {
  e.getAnimations?.().forEach((a) => a.cancel());
  e.style.setProperty('--cut', on ? '50%' : '100%');
  const calm = e.ownerDocument.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  if (on && move && !calm && e.animate) {
    e.animate([{ '--cut': '100%' }, { '--cut': '0%', offset: 0.55 }, { '--cut': '0%', offset: 0.75 }, { '--cut': '50%' }] as any, { duration: 2600, easing: 'cubic-bezier(0.45, 0, 0.2, 1)' });
  }
}

/** The pair takes the shape of its first picture, whatever box it stands in. */
export function shapeCompare(img: EventTarget | null) {
  const i = img as HTMLImageElement | null;
  const box = i?.parentElement;
  if (!box?.classList?.contains('inkd-compare') || box.querySelector('img') !== i || !i!.naturalWidth || !i!.naturalHeight || i!.src.startsWith('data:image/gif')) return;
  box.style.setProperty('--r', (i!.naturalWidth / i!.naturalHeight).toFixed(4));
}

export const QUIZ = '<div class="inkd-quiz"><p class="inkd-ask">What would you do?</p><ol class="inkd-choices"><li>First choice</li><li class="inkd-right">Second choice</li><li>Third choice</li></ol><div class="inkd-later"><p>Why this is the answer.</p></div></div>';
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
type Picture = { url: string; alt?: string; id?: string };
const tag = (p: Picture, name: string) => `<img${p.id ? ` class="inkd-m-${p.id}"` : ''} src="${esc(p.url)}" alt="${esc(p.alt || name)}">`;
export const compareHtml = (before: Picture, after: Picture) => `<div class="inkd-compare">${tag(before, 'Before')}${tag(after, 'After')}</div>`;
