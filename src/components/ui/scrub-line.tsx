/**
 * A line you can drag through: sentences of a narration, stops of a
 * presentation. While the finger is down a small sign says where letting go
 * will land; beyond either end the knob gives like a rubber band.
 */
import { useRef, useState } from 'react';
import { cn } from '@/lib/utils';

interface Props {
  count: number;
  /** -1 before anything has started. */
  current: number;
  onPick: (index: number) => void;
  /** What stands at `index`, shown while dragging and on hover. */
  say: (index: number) => string;
  /** Stops that deserve a dot of their own, such as topic planets. */
  big?: (index: number) => boolean;
  label: string;
  dark?: boolean;
  className?: string;
}

/** The further you pull, the less it gives. */
export const rubber = (past: number, most = 26) => Math.sign(past) * most * (1 - 1 / (Math.abs(past) / 60 + 1));

export function ScrubLine({ count, current, onPick, say, big, label, dark, className }: Props) {
  const line = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<{ x: number; over: number; at: number } | null>(null);
  const [hover, setHover] = useState<number | null>(null);
  if (count <= 0) return null;
  const spot = (clientX: number) => {
    const r = line.current!.getBoundingClientRect();
    const raw = clientX - r.left;
    const x = Math.min(r.width, Math.max(0, raw));
    return { x: x / Math.max(1, r.width), over: rubber(raw - x), at: Math.min(count - 1, Math.floor((x / Math.max(1, r.width)) * count)) };
  };
  const at = drag ? drag.at : current;
  const knob = drag ? drag.x : current < 0 ? 0 : (current + 0.5) / count;
  const sign = drag ? drag.at : hover;
  const step = (d: number) => onPick(Math.min(count - 1, Math.max(0, current + d)));
  const fine = count > 90;
  return (
    <div
      ref={line}
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={1}
      aria-valuemax={count}
      aria-valuenow={Math.max(1, current + 1)}
      aria-valuetext={current >= 0 ? say(current) : undefined}
      onKeyDown={(e) => {
        const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
        if (d) { e.preventDefault(); e.stopPropagation(); step(d); }
      }}
      // Keys keep their meaning for the whole screen after a drag; Tab still reaches the line.
      onMouseDown={(e) => e.preventDefault()}
      onPointerDown={(e) => { if (e.button) return; e.currentTarget.setPointerCapture(e.pointerId); setDrag(spot(e.clientX)); }}
      onPointerMove={(e) => { const s = spot(e.clientX); if (drag) setDrag(s); else setHover(s.at); }}
      onPointerUp={() => { if (!drag) return; setDrag(null); setHover(null); onPick(drag.at); }}
      onPointerCancel={() => setDrag(null)}
      onPointerLeave={() => setHover(null)}
      className={cn('group relative flex h-5 cursor-pointer touch-none select-none items-center outline-none', className)}
    >
      <div className="flex h-full w-full items-center gap-[2px]">
        {fine
          ? <span className={cn('relative block h-[3px] w-full overflow-hidden rounded-full transition-[height] group-hover:h-[5px]', dark ? 'bg-white/25' : 'bg-foreground/20')}><span className="absolute inset-y-0 left-0 bg-primary" style={{ width: `${knob * 100}%` }} /></span>
          : Array.from({ length: count }, (_, i) => (
            <span key={i} className={cn('block min-w-[2px] flex-1 rounded-full transition-[height,background-color] duration-200', big?.(i) ? 'h-[6px]' : 'h-[3px] group-hover:h-[5px]', i <= at ? 'bg-primary' : dark ? 'bg-white/25' : 'bg-foreground/20')} />
          ))}
      </div>
      <span
        aria-hidden
        className={cn('pointer-events-none absolute top-1/2 h-3.5 w-3.5 rounded-full bg-primary shadow-[0_1px_6px_hsl(var(--primary)/0.55)] ring-2 ring-white', drag ? 'scale-125' : 'transition-[left,transform,opacity] duration-500 [transition-timing-function:cubic-bezier(0.3,1.35,0.5,1)] motion-reduce:transition-none', !drag && 'opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100')}
        style={{ left: `calc(${knob * 100}% + ${drag?.over ?? 0}px - 7px)`, marginTop: -7 }}
      />
      {sign !== null && (
        <span
          aria-hidden
          className="pointer-events-none absolute bottom-full z-10 mb-1 max-w-[46vw] truncate whitespace-nowrap rounded-lg bg-[#0d1322] px-2.5 py-1 text-xs font-medium text-white shadow-lg animate-fade-in"
          style={{ left: `${((sign + 0.5) / count) * 100}%`, transform: `translateX(-${Math.round(((sign + 0.5) / count) * 100)}%)` }}
        >{say(sign)}</span>
      )}
    </div>
  );
}
