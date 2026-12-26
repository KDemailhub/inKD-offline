/** How the pages and what is behind them look, right now, for whoever presents. */
import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Check, Layers } from 'lucide-react';
import { shouldIgnoreShortcut } from '@/lib/keyboard';
import { cn } from '@/lib/utils';
import { LiveRange } from './WallpaperPicker';

const STEPS: [string, number][] = [['Solid', 0], ['Milk', 0.35], ['Glass', 0.6], ['Clear', 0.85]];
/** The next step up from here, and round again: what the G key does. */
export const nextGlass = (now: number) => (STEPS.find(([, v]) => v > now + 0.02) ?? STEPS[0])[1];

export function LookMenu({ glass, onGlass, onKeep, kept, focus, onFocus, air, onAir, map, onMap, down }: {
  glass: number;
  onGlass: (v: number) => void;
  /** Make it the setting of the course. Missing when this person may not change the course. */
  onKeep?: () => void;
  /** What the course says already. */
  kept: boolean;
  focus: boolean;
  onFocus: () => void;
  map: boolean;
  onMap: () => void;
  /** Null when nothing in this course has a sky. */
  air: boolean | null;
  onAir: () => void;
  /** Opens downwards, from a bar at the top right. */
  down?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const calm = useReducedMotion();
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape' && (root.current?.contains(e.target as Node) || !shouldIgnoreShortcut(e))) { e.stopPropagation(); e.preventDefault(); setOpen(false); } };
    window.addEventListener('pointerdown', away, true);
    window.addEventListener('keydown', esc, true);
    return () => { window.removeEventListener('pointerdown', away, true); window.removeEventListener('keydown', esc, true); };
  }, [open]);
  const row = (label: string, value: boolean, press: () => void) => (
    <button tabIndex={-1} role="switch" aria-checked={value} onClick={press} className="flex min-h-[36px] w-full items-center justify-between rounded-lg px-2 text-left text-xs hover:bg-white/10">
      <span>{label}</span>
      <span className={cn('relative h-5 w-9 rounded-full transition-colors', value ? 'bg-cyan-500' : 'bg-white/25')}><motion.span layout={!calm} transition={{ type: 'spring', stiffness: 520, damping: 32 }} className={cn('absolute top-0.5 h-4 w-4 rounded-full bg-white shadow', value ? 'right-0.5' : 'left-0.5')} /></span>
    </button>
  );
  return (
    <div ref={root} className="relative" onMouseDown={(e) => { if ((e.target as HTMLElement).tagName !== 'INPUT') e.preventDefault(); }}>
      <button tabIndex={-1} aria-expanded={open} aria-label="Look of the pages" title="Look: see-through pages, focus, skies (G)" onClick={() => setOpen((v) => !v)} className="dock-key"><Layers /></button>
      <AnimatePresence>
        {open && (
          <motion.div
            data-look-menu="1"
            initial={calm ? { opacity: 0 } : { opacity: 0, scale: 0.35 }} animate={{ opacity: 1, scale: 1 }} exit={calm ? { opacity: 0 } : { opacity: 0, scale: 0.5, transition: { duration: 0.13 } }}
            transition={calm ? { duration: 0.12 } : { type: 'spring', stiffness: 520, damping: 34, opacity: { duration: 0.12 } }}
            style={{ transformOrigin: down ? '92% 0%' : '50% 100%' }}
            className={cn('dock-menu absolute z-[90] w-64 space-y-2 !p-3', down ? 'right-0 top-full mt-2' : 'bottom-full left-1/2 -ml-32 mb-4')}
          >
            <LiveRange dark label="See-through page" value={glass} say={(v) => (v ? `${Math.round(v * 100)}%` : 'Solid')} onMove={onGlass} onCommit={onGlass} />
            <div className="flex gap-1">
              {STEPS.map(([name, v]) => (
                <button key={name} tabIndex={-1} aria-pressed={Math.abs(glass - v) < 0.03} onClick={() => onGlass(v)} className={cn('min-h-[32px] flex-1 rounded-lg text-xs transition-colors', Math.abs(glass - v) < 0.03 ? 'bg-cyan-500/85 font-medium text-black' : 'bg-white/10 hover:bg-white/20')}>{name}</button>
              ))}
            </div>
            <p className="text-[11px] leading-snug text-white/60">Letters turn light or dark by themselves.</p>
            <div className="border-t border-white/10 pt-1">
              {row('Soft background', focus, onFocus)}
              {air !== null && row('Skies and weather', air, onAir)}
              {row('Map', map, onMap)}
            </div>
            {onKeep && (kept
              ? <p className="flex items-center gap-1.5 px-2 text-[11px] text-white/60"><Check className="h-3.5 w-3.5" />Saved with this course</p>
              : <button tabIndex={-1} onClick={onKeep} className="min-h-[36px] w-full rounded-lg bg-white/10 text-xs hover:bg-white/20">Keep for this course</button>)}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
