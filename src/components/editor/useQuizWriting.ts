import { useEffect } from 'react';
import { shapeCompare } from '@/lib/teach/steps';

/** While writing a question: a press on the letter marks the right answer, and a new line starts as an ordinary choice. */
export function useQuizWriting(on: boolean) {
  useEffect(() => {
    if (!on) return;
    const tell = (li: Element) => li.closest<HTMLElement>('[contenteditable="true"]')?.dispatchEvent(new InputEvent('input', { bubbles: true }));
    const choice = (n: EventTarget | null) => (n as Element | null)?.closest?.('.inkd-choices > li') as HTMLElement | null;
    const click = (e: MouseEvent) => {
      const li = choice(e.target);
      if (!li || !li.isContentEditable) return;
      const r = li.getBoundingClientRect();
      const letter = (parseFloat(getComputedStyle(li).paddingLeft) / li.offsetWidth) * r.width;
      if (e.clientX - r.left > letter) return;
      e.preventDefault();
      li.classList.toggle('inkd-right');
      tell(li);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Enter' || e.shiftKey) return;
      const at = document.getSelection()?.anchorNode;
      const li = choice(at instanceof Element ? at : at?.parentElement ?? null);
      if (li?.isContentEditable && !li.textContent?.trim() && li.classList.contains('inkd-right') && li.previousElementSibling?.classList.contains('inkd-right')) { li.classList.remove('inkd-right'); tell(li); }
    };
    const loaded = (e: Event) => shapeCompare(e.target);
    document.addEventListener('load', loaded, true);
    document.querySelectorAll('.inkd-compare > img').forEach(shapeCompare);
    document.addEventListener('click', click, true);
    document.addEventListener('keyup', key, true);
    return () => { document.removeEventListener('load', loaded, true); document.removeEventListener('click', click, true); document.removeEventListener('keyup', key, true); };
  }, [on]);
}
