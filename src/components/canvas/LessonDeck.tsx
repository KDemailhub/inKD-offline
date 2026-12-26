/**
 * 3D lessons, ready before you get to them.
 *
 * A lesson lives in a frame, and a frame that is taken out of the page or moved
 * within it starts again from nothing. So the open lesson and the next one or
 * two stand here in one place all the time; opening one only makes it visible.
 * Those that wait are held still and cost nothing while you present.
 */
import { useEffect, useMemo, useState } from 'react';
import { LessonViewer } from '@/components/media/LessonViewer';
import { lessonsToKeep, type Ahead } from '@/lib/presenter/advance';

interface Props {
  open: Ahead | null;
  coming: Ahead[];
  /** The camera stands still: a good moment to load something. */
  calm: boolean;
  frozen: boolean;
  caption: boolean;
}

export function LessonDeck({ open, coming, calm, frozen, caption }: Props) {
  const [kept, setKept] = useState<Ahead[]>([]);
  const wanted = useMemo(() => lessonsToKeep(open, coming), [open, coming]);
  const sign = wanted.map((l) => l.key).join('|');
  useEffect(() => {
    // Never during a flight; and what is no longer wanted leaves after it has faded.
    const t = window.setTimeout(() => {
      const keys = new Set(sign.split('|'));
      setKept((was) => (calm ? wanted : was.filter((l) => keys.has(l.key))));
    }, 600);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sign, calm]);
  const shown = useMemo(() => lessonsToKeep(open, kept, 3), [open, kept]);
  return (
    <>
      {shown.map((l) => {
        const on = l.key === open?.key;
        return (
          <div
            key={l.key}
            data-lesson-waiting={on ? undefined : '1'}
            aria-hidden={!on}
            {...(on ? {} : { inert: '' as unknown as boolean })}
            className="pointer-events-none absolute inset-0 z-[41] flex items-center justify-center transition-opacity duration-500"
            style={{ opacity: on ? 1 : 0 }}
          >
            <div
              {...(on ? { 'data-drawing-capture-target': 'active' } : {})}
              className={`relative flex max-h-[82vh] max-w-[85vw] flex-col items-center justify-center ${on ? 'pointer-events-auto' : ''}`}
            >
              <LessonViewer
                url={l.url}
                name={l.name}
                posterUrl={l.posterUrl ?? null}
                frozen={on && frozen}
                waiting={!on}
                turns
                className="h-[78vh] w-[85vw] rounded-xl bg-neutral-900 shadow-2xl"
              />
              {caption && <p className="mt-3 text-center text-sm text-white/80">{l.name}</p>}
            </div>
          </div>
        );
      })}
    </>
  );
}
