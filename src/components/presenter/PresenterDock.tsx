import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { ChevronLeft, ChevronRight, Circle, Maximize, Minimize, MonitorPlay, MoreHorizontal, MousePointer2, Pencil, Pin, Search, Square, SkipBack, SkipForward, Sun, Timer, X, ZoomIn } from 'lucide-react';
import { shouldIgnoreShortcut } from '@/lib/keyboard';
import { cn } from '@/lib/utils';

type Tools = { laser?: boolean; spotlight?: boolean; blackout?: boolean; whiteout?: boolean; magnifier?: boolean };
const tool = (name: string) => window.dispatchEvent(new CustomEvent(`presenter-toggle-${name}`));

export interface DockProps {
  slidesOnly: boolean; onView: (slidesOnly: boolean) => void;
  canBack: boolean; canNext: boolean; onBack: () => void; onNext: () => void;
  onStart: () => void; onEnd: () => void;
  onFind: () => void;
  drawing: boolean; onDraw: () => void;
  screen: boolean; onScreen: () => void;
  full: boolean; onFull: () => void;
  auto: boolean; onAuto: () => void; autoSecs: number; onAutoSecs: (n: number) => void;
  pinned: boolean; onPin: () => void;
  onExit: () => void;
  /** The look of the pages, with a menu of its own. */
  look: ReactNode;
}

/** Everything a speaker needs, in one bar. What is used once an hour lives behind the dots. */
export function PresenterDock(p: DockProps) {
  const [more, setMore] = useState(false);
  const [on, setOn] = useState<Tools>({});
  const root = useRef<HTMLDivElement>(null);
  const calm = useReducedMotion();
  useEffect(() => {
    const hear = (e: Event) => setOn((e as CustomEvent).detail ?? {});
    window.addEventListener('presenter-overlay-state', hear);
    return () => window.removeEventListener('presenter-overlay-state', hear);
  }, []);
  useEffect(() => {
    if (!more) return;
    const away = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) setMore(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape' && !shouldIgnoreShortcut(e)) { e.stopPropagation(); e.preventDefault(); setMore(false); } };
    window.addEventListener('pointerdown', away, true);
    window.addEventListener('keydown', esc, true);
    return () => { window.removeEventListener('pointerdown', away, true); window.removeEventListener('keydown', esc, true); };
  }, [more]);

  const key = (label: string, icon: ReactNode, run: () => void, active = false, off = false) => (
    <button tabIndex={-1} type="button" title={label} aria-label={label} aria-pressed={active || undefined} disabled={off} onClick={run} className="dock-key">{icon}</button>
  );
  const row = (label: string, hint: string, icon: ReactNode, run: () => void, active = false, stay = false) => (
    <button tabIndex={-1} type="button" role="menuitemcheckbox" aria-checked={active} onClick={() => { run(); if (!stay) setMore(false); }} className="dock-row">
      {icon}<span className="flex-1 text-left">{label}</span><kbd>{hint}</kbd>
    </button>
  );
  return (
    <div className="absolute inset-x-0 bottom-4 z-[70] flex justify-center pointer-events-none" onMouseDown={(e) => { if ((e.target as HTMLElement).tagName !== 'INPUT') e.preventDefault(); }}>
      <div ref={root} data-dock="1" role="toolbar" aria-label="Presenting" className="dock pointer-events-auto">
        <div className="flex">
          {([[false, 'Space', 'Fly through the space (V)'], [true, 'Slides', 'One full-screen slide after another (V)']] as const).map(([only, name, title]) => (
            <button key={name} tabIndex={-1} type="button" aria-pressed={p.slidesOnly === only} onClick={() => p.onView(only)} title={title} className="dock-key relative !bg-transparent">
              {p.slidesOnly === only && <motion.span layoutId="inkd-space-view" transition={calm ? { duration: 0 } : { type: 'spring', stiffness: 420, damping: 32 }} className="dock-pill absolute inset-0" />}
              <span className="relative">{name}</span>
            </button>
          ))}
        </div>
        <i />
        {key('Back (←)', <ChevronLeft />, p.onBack, false, !p.canBack)}
        {key('Next (→ or Space)', <ChevronRight />, p.onNext, false, !p.canNext)}
        <i />
        {key('Draw (D)', <Pencil />, p.onDraw, p.drawing)}
        {key('Laser pointer (L)', <MousePointer2 />, () => tool('laser'), on.laser)}
        {key('Find a page (/)', <Search />, p.onFind)}
        {p.look}
        <i />
        {key('Presenter screen: notes, next page and time (P)', <MonitorPlay />, p.onScreen, p.screen)}
        <div className="relative">
          <button tabIndex={-1} type="button" aria-haspopup="menu" aria-expanded={more} title="More" aria-label="More" onClick={() => setMore(!more)} className="dock-key"><MoreHorizontal /></button>
          <AnimatePresence>
            {more && (
              <motion.div role="menu" data-dock-more="1"
                initial={calm ? { opacity: 0 } : { opacity: 0, scale: 0.6 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: calm ? 1 : 0.8, transition: { duration: 0.12 } }}
                transition={calm ? { duration: 0.12 } : { type: 'spring', stiffness: 520, damping: 34, opacity: { duration: 0.12 } }}
                style={{ transformOrigin: '80% 100%' }} className="dock-menu absolute bottom-full right-[-52px] z-[90] mb-4 max-h-[70dvh] w-64 overflow-y-auto">
                {row('Spotlight', 'S', <Sun />, () => tool('spotlight'), on.spotlight)}
                {row('Magnifier', 'M', <ZoomIn />, () => tool('magnifier'), on.magnifier)}
                {row('Black screen', 'B', <Square fill="currentColor" />, () => tool('blackout'), on.blackout)}
                {row('White screen', 'W', <Circle />, () => tool('whiteout'), on.whiteout)}
                <hr />
                {row('First page', 'Home', <SkipBack />, p.onStart)}
                {row('Last page', 'End', <SkipForward />, p.onEnd)}
                {row('Move on by itself', '', <Timer />, p.onAuto, p.auto, true)}
                {p.auto && (
                  <label className="dock-row cursor-default hover:!bg-transparent"><span className="w-4" /><span className="flex-1">Seconds per page</span>
                    <input type="number" min={2} max={120} value={p.autoSecs} onChange={(e) => p.onAutoSecs(Math.max(2, Math.min(120, parseInt(e.target.value || '6', 10))))} className="h-8 w-14 squircle-sm bg-white/10 text-center tabular-nums outline-none focus:bg-white/20" />
                  </label>
                )}
                <hr />
                {row('Full screen', 'F', p.full ? <Minimize /> : <Maximize />, p.onFull, p.full)}
                {row('Keep this bar visible', '', <Pin />, p.onPin, p.pinned, true)}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
        {key('End (Esc)', <X />, p.onExit)}
      </div>
    </div>
  );
}
