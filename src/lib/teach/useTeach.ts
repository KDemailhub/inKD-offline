import { createContext, useContext, useLayoutEffect, type RefObject } from 'react';
import type { Topic } from '@/hooks/useCourses';
import { applySteps, clearSteps, extrasOf, shapeCompare, stepsOf, type Step } from './steps';
import { useShow } from './show';

/** On the presenter's own screen, what is still to come is faint, not hidden. */
export const Desk = createContext(false);

/** Gives a page on screen its presses, its slider and its questions. */
export function useTeach(root: RefObject<HTMLElement>, topic: Topic, html: string) {
  const desk = useContext(Desk);
  const on = useShow((s) => s.on);
  const done = useShow((s) => (s.on ? s.done[topic.id] ?? 0 : -1));
  const reveal = !!extrasOf(topic).reveal;
  const teaches = reveal || /inkd-(quiz|compare)/.test(html);

  useLayoutEffect(() => {
    const el = root.current;
    if (!el || !teaches) return;
    if (!on) { clearSteps(el); return; }
    applySteps(el, stepsOf(el, reveal), done, true);
    el.classList.toggle('inkd-desk', desk);
  }, [root, teaches, on, done, reveal, html, desk]);

  useLayoutEffect(() => {
    const el = root.current;
    if (!el || !html.includes('inkd-compare')) return;
    const loaded = (e: Event) => shapeCompare(e.target);
    el.querySelectorAll('.inkd-compare > img').forEach(shapeCompare);
    el.addEventListener('load', loaded, true);
    return () => el.removeEventListener('load', loaded, true);
  }, [root, html]);

  useLayoutEffect(() => {
    const el = root.current;
    if (!el || desk || !/inkd-(quiz|compare)/.test(html)) return;
    const stop = new AbortController();
    const opt = { signal: stop.signal };
    el.querySelectorAll<HTMLElement>('.inkd-compare').forEach((box) => {
      box.classList.add('inkd-alive');
      let held = false;
      const put = (e: PointerEvent) => {
        box.getAnimations().forEach((a) => a.cancel());
        box.style.setProperty('--cut', `${Math.min(100, Math.max(0, (e.offsetX / box.offsetWidth) * 100)).toFixed(2)}%`);
      };
      box.addEventListener('pointerdown', (e) => { if (e.button) return; e.stopPropagation(); e.preventDefault(); held = true; box.setPointerCapture(e.pointerId); put(e); }, opt);
      box.addEventListener('pointermove', (e) => { if (held) { e.stopPropagation(); put(e); } }, opt);
      const end = (e: Event) => { if (held) e.stopPropagation(); held = false; };
      box.addEventListener('pointerup', end, opt);
      box.addEventListener('pointercancel', end, opt);
      box.addEventListener('click', (e) => { e.stopPropagation(); e.preventDefault(); }, opt);
    });
    el.querySelectorAll<HTMLElement>('.inkd-quiz').forEach((quiz) => {
      quiz.addEventListener('click', (e) => {
        const li = (e.target as Element).closest?.('.inkd-choices > li');
        if (!li || quiz.classList.contains('inkd-told')) return;
        e.stopPropagation(); e.preventDefault();
        li.classList.add('inkd-picked');
        const show = useShow.getState();
        const steps: Step[] = show.on ? stepsOf(el, reveal) : [];
        const at = steps.findIndex((s) => s.answer === quiz);
        if (at >= 0) show.set(topic.id, Math.max(show.done[topic.id] ?? 0, at + 1)); else quiz.classList.add('inkd-told');
      }, opt);
      // A press on a choice answers; it does not turn the space.
      quiz.addEventListener('pointerdown', (e) => { if ((e.target as Element).closest?.('.inkd-choices > li')) e.stopPropagation(); }, opt);
    });
    return () => { stop.abort(); el.querySelectorAll('.inkd-alive, .inkd-picked').forEach((e) => e.classList.remove('inkd-alive', 'inkd-picked')); };
  }, [root, html, desk, topic.id, reveal]);
}
