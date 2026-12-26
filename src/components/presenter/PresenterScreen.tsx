/**
 * What only the person presenting sees: the page on screen, what comes next,
 * their notes and the time. The audience's window shows nothing of it.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import { ArrowLeft, ArrowLeftRight, ArrowRight, EyeOff, Minus, Pause, Pencil, Play, Plus, RotateCcw, X } from 'lucide-react';
import type { Course, Topic } from '@/hooks/useCourses';
import { useCourses } from '@/hooks/useCourses';
import { useMedia, type MediaItem } from '@/hooks/useMedia';
import { MediaThumb } from '@/components/presentation/SlideBody';
import { PageCard } from '@/components/space/PageCard';
import { CARD_H, CARD_W } from '@/lib/space/card';
import { useSlideLooks } from '@/components/space/useSlideLooks';
import { clockText } from '@/lib/presenter/advance';
import { pace, plannedMinutes } from '@/lib/teach/pace';
import { Desk as DeskView } from '@/lib/teach/useTeach';
import { cn } from '@/lib/utils';
import { glassOf, readColour } from '@/lib/space/glass';
import { OwnWindow } from './OwnWindow';
import type { ScreenControl } from './usePresenterScreen';

export type Scene =
  | { kind: 'page'; topic: Topic; course: Course; media: MediaItem[] }
  | { kind: 'media'; item: MediaItem }
  | { kind: 'title'; title: string; detail?: string };

interface Props {
  screen: ScreenControl;
  course: Course;
  now: Scene;
  next: Scene;
  /** The page whose notes are shown. */
  topic: Topic | null;
  place: string;
  canEdit: boolean;
  resolveHtml: (html: string) => string;
  onNext: () => void;
  onBack: () => void;
  onEnd: () => void;
  /** The film that is open in the show. */
  film: RefObject<HTMLVideoElement> | null;
}

const KINDS: Record<string, string> = { image: 'Picture', video: 'Film', audio: 'Sound', model: '3D model', lesson: '3D lesson' };
const kindOf = (s: Scene) => (s.kind === 'page' ? 'Page' : s.kind === 'media' ? KINDS[s.item.type] ?? 'Document' : s.detail ?? '');
const nameOf = (s: Scene) => (s.kind === 'page' ? s.topic.title : s.kind === 'media' ? s.item.display_name : s.title);

const quiet = 'inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-white/[0.07] px-4 text-sm text-white/85 transition-colors hover:bg-white/[0.14] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 aria-pressed:bg-amber-300 aria-pressed:text-black disabled:opacity-40';

export function PresenterScreen(props: Props) {
  const { screen } = props;
  // Keys pressed here do what they do in the show.
  const onKey = useCallback((e: KeyboardEvent) => {
    const own = (e.target as Element | null)?.closest?.('button, input');
    if (own && (e.key === ' ' || e.key === 'Enter') && own.matches(':focus-visible')) return;
    if (/^(Tab|Shift|Control|Alt|Meta|F\d+)$/.test(e.key) && e.key !== 'F5') return;
    e.preventDefault();
    window.dispatchEvent(new KeyboardEvent('keydown', { key: e.key, code: e.code, shiftKey: e.shiftKey, ctrlKey: e.ctrlKey, altKey: e.altKey, metaKey: e.metaKey, bubbles: true, cancelable: true }));
  }, []);
  return (
    <OwnWindow address="/presenter-screen.html" name="inkd-presenter" features="popup,width=1240,height=780" onClosed={screen.close} onKey={onKey}>
      <DeskView.Provider value={true}><Desk {...props} /></DeskView.Provider>
    </OwnWindow>
  );
}

function Desk({ screen, course, now, next, topic, place, canEdit, resolveHtml, onNext, onBack, onEnd, film }: Props) {
  const lookOf = useSlideLooks();
  const { mediaItems } = useMedia();
  const library = useMemo(() => new Map<string, MediaItem>(mediaItems.map((m: MediaItem) => [m.id, m])), [mediaItems]);
  const [black, setBlack] = useState(false);
  useEffect(() => {
    const on = (e: Event) => setBlack(!!(e as CustomEvent).detail?.blackout);
    window.addEventListener('presenter-overlay-state', on);
    return () => window.removeEventListener('presenter-overlay-state', on);
  }, []);
  const view = (s: Scene) => <SceneView scene={s} look={s.kind === 'page' ? lookOf(s.topic.id) : ''} resolveHtml={resolveHtml} library={library} />;
  const lone = screen.info?.count === 1;
  return (
    <div className="flex h-full select-none flex-col bg-[#0a0f1c] text-white" onMouseUp={(e) => { const b = (e.target as Element).closest?.('button'); if (b && !b.matches(':focus-visible')) (b as HTMLElement).blur(); }}>
      <header className="flex h-16 shrink-0 items-center gap-6 px-6">
        <div className="min-w-0 flex-1">
          <p className="truncate text-base font-semibold">{course.title}</p>
          <p className="text-sm tabular-nums text-white/60">{place || 'Overview'}</p>
        </div>
        <PageTime course={course} topic={topic} screen={screen} />
        <Clock screen={screen} />
      </header>
      {lone && (
        <p role="status" className="mx-6 mb-2 rounded-xl bg-amber-300/15 px-4 py-2.5 text-sm text-amber-100">
          One screen found. Connect the projector, press Windows + P and choose Extend; the show then moves there by itself and this window stays with you.
        </p>
      )}
      <main className="grid min-h-0 flex-1 grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)] gap-6 px-6 pb-4">
        <section aria-label="On screen now" className="flex min-h-0 flex-col">
          <Label kind="On screen now" detail={kindOf(now)} name={nameOf(now)} />
          <Frame dim={black}>{view(now)}</Frame>
          {black && <p className="mt-3 text-sm text-amber-200">The audience sees a black screen.</p>}
        </section>
        <section className="flex min-h-0 flex-col">
          <Label kind="Next" detail={kindOf(next)} name={nameOf(next)} />
          <div className="w-[72%]"><Frame>{view(next)}</Frame></div>
          <Notes key={topic?.id ?? 'none'} topic={topic} canEdit={canEdit} />
        </section>
      </main>
      <footer className="flex shrink-0 flex-wrap items-center gap-3 border-t border-white/10 px-6 py-4">
        <button onClick={onBack} className={cn(quiet, 'h-14 px-5')}><ArrowLeft className="h-5 w-5" /> Back</button>
        <button onClick={onNext} className="inline-flex h-14 min-w-[200px] items-center justify-center gap-2 rounded-xl bg-cyan-500 px-6 text-base font-semibold text-black transition-colors hover:bg-cyan-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white">Next <ArrowRight className="h-5 w-5" /></button>
        {film && <FilmButton film={film} />}
        <button onClick={() => window.dispatchEvent(new CustomEvent('presenter-toggle-blackout'))} aria-pressed={black} className={quiet} title="Black screen (B)"><EyeOff className="h-4 w-4" /> Black screen</button>
        <span className="flex-1" />
        {!!screen.info && screen.info.count > 1 && (
          <button onClick={screen.swap} className={quiet} title="The show and this window change places"><ArrowLeftRight className="h-4 w-4" /> Swap screens</button>
        )}
        <label className="flex h-11 cursor-pointer items-center gap-2 text-sm text-white/70">
          <input type="checkbox" checked={screen.auto} onChange={(e) => screen.setAuto(e.target.checked)} className="h-4 w-4 accent-cyan-500" />
          Open with a second screen
        </label>
        <button onClick={onEnd} className={quiet} title="End the show (Esc)"><X className="h-4 w-4" /> End show</button>
      </footer>
    </div>
  );
}

const Label = ({ kind, detail, name }: { kind: string; detail: string; name: string }) => (
  <div className="mb-2 flex h-6 items-baseline gap-2 text-sm">
    <span className="shrink-0 font-semibold">{kind}</span>
    <span className="min-w-0 truncate text-white/60">{[detail, name].filter(Boolean).join(' · ')}</span>
  </div>
);

const Frame = ({ children, dim }: { children: ReactNode; dim?: boolean }) => (
  <div className="relative aspect-video w-full max-h-full overflow-hidden rounded-2xl bg-[#121a2c] ring-1 ring-white/10" style={{ opacity: dim ? 0.35 : 1 }}>{children}</div>
);

function SceneView({ scene, look, resolveHtml, library }: { scene: Scene; look: string; resolveHtml: (html: string) => string; library: Map<string, MediaItem> }) {
  const box = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0);
  useLayoutEffect(() => {
    const el = box.current;
    const w = el?.ownerDocument.defaultView;
    if (!el || !w) return;
    const fit = () => setScale(el.clientWidth / CARD_W);
    fit();
    w.addEventListener('resize', fit);
    // The styles of this window may arrive a moment after its content.
    const late = window.setTimeout(fit, 400);
    return () => { w.removeEventListener('resize', fit); window.clearTimeout(late); };
  }, []);
  // A page with a colour of its own has letters to suit it, as in the show.
  const glass = useMemo(() => {
    const own = !look || /url\(|var\(/.test(look) ? null : readColour(look)?.c;
    return own ? glassOf(own, { mean: own, low: 0, high: 1 }, 0) : null;
  }, [look]);
  return (
    <div ref={box} className="pointer-events-none absolute inset-0">
      {scene.kind === 'page' && scale > 0 && (
        <div style={{ width: CARD_W, height: CARD_H, transform: `scale(${scale})`, transformOrigin: '0 0' }}>
          <PageCard topic={scene.topic} course={scene.course} media={scene.media} look={look} glass={glass} resolveHtml={resolveHtml} library={library} />
        </div>
      )}
      {scene.kind === 'media' && <MediaThumb item={scene.item} fit />}
      {scene.kind === 'title' && (
        <div className="flex h-full flex-col items-center justify-center gap-2 px-8 text-center">
          <p className="line-clamp-3 text-2xl font-semibold leading-snug">{scene.title}</p>
          {scene.detail && <p className="text-sm text-white/60">{scene.detail}</p>}
        </div>
      )}
    </div>
  );
}

/** Quiet while there is time; amber when this page has had its share. */
function PageTime({ course, topic, screen }: { course: Course; topic: Topic | null; screen: ScreenControl }) {
  const [, tick] = useState(0);
  useEffect(() => { const t = window.setInterval(() => tick((n) => n + 1), 500); return () => window.clearInterval(t); }, []);
  const total = screen.clock.read();
  const pages = (course.topics ?? []).filter((t) => (t as any).status !== 'draft');
  const spent = useRef(new Map<string, number>());
  const last = useRef(total);
  if (total < last.current) spent.current.clear();
  else if (topic) spent.current.set(topic.id, (spent.current.get(topic.id) ?? 0) + total - last.current);
  last.current = total;
  const planned = plannedMinutes(pages);
  if (!planned) return null;
  const { here, late } = pace(pages, topic?.id ?? null, spent.current.get(topic?.id ?? '') ?? 0, total);
  const over = here !== null && here < 500;
  return (
    <div role="status" className={cn('flex h-11 items-center gap-3 squircle-sm px-4 text-sm tabular-nums', over ? 'bg-amber-300 font-semibold text-black' : 'bg-white/[0.07] text-white/85')}>
      {here !== null && <span>{over ? (here > -1000 ? 'Time for this page is up' : `${clockText(-here)} over on this page`) : `${clockText(here)} left on this page`}</span>}
      {Math.abs(late) >= 60_000 && <span className={over ? 'opacity-70' : late > 0 ? 'text-amber-200' : 'text-white/60'}>{Math.round(Math.abs(late) / 60_000)} min {late > 0 ? 'behind' : 'ahead'}</span>}
      {here === null && Math.abs(late) < 60_000 && <span>On time</span>}
    </div>
  );
}

function Clock({ screen }: { screen: ScreenControl }) {
  const [, tick] = useState(0);
  useEffect(() => { const t = window.setInterval(() => tick((n) => n + 1), 500); return () => window.clearInterval(t); }, []);
  const { clock } = screen;
  return (
    <div className="flex items-center gap-3">
      <span className="text-sm tabular-nums text-white/60">{new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
      <span aria-label="Time since the start" className={cn('min-w-[5.5rem] text-right text-3xl font-semibold tabular-nums', !clock.running && 'text-white/50')}>{clockText(clock.read())}</span>
      <button onClick={clock.toggle} className={cn(quiet, 'w-11 px-0')} aria-label={clock.running ? 'Pause the time' : 'Continue the time'} title={clock.running ? 'Pause the time' : 'Continue the time'}>{clock.running ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}</button>
      <button onClick={clock.restart} className={cn(quiet, 'w-11 px-0')} aria-label="Start the time from zero" title="Start the time from zero"><RotateCcw className="h-4 w-4" /></button>
    </div>
  );
}

function FilmButton({ film }: { film: RefObject<HTMLVideoElement> }) {
  const [playing, setPlaying] = useState(false);
  useEffect(() => { const t = window.setInterval(() => setPlaying(!!film.current && !film.current.paused && !film.current.ended), 300); return () => window.clearInterval(t); }, [film]);
  return (
    <button onClick={() => { const v = film.current; if (v) { if (v.paused) void v.play().catch(() => {}); else v.pause(); } }} className={quiet}>
      {playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />} {playing ? 'Pause film' : 'Play film'}
    </button>
  );
}

const SIZES = [16, 19, 22, 26, 31, 37];
const SIZE = 'inkd.presenter.notes.size';

function Notes({ topic, canEdit }: { topic: Topic | null; canEdit: boolean }) {
  const { updateTopic } = useCourses();
  const [size, setSize] = useState(() => { try { const n = Number(localStorage.getItem(SIZE) ?? 2); return SIZES[n] ? n : 2; } catch { return 2; } });
  const [draft, setDraft] = useState<string | null>(null);
  const [problem, setProblem] = useState(false);
  const change = (d: number) => { const n = Math.min(SIZES.length - 1, Math.max(0, size + d)); setSize(n); try { localStorage.setItem(SIZE, String(n)); } catch { /* lasts for this session only */ } };
  const text = topic?.presenter_notes ?? '';
  // Moving on while writing keeps what was written.
  const latest = useRef({ draft, text, id: topic?.id, updateTopic });
  latest.current = { draft, text, id: topic?.id, updateTopic };
  const save = async () => {
    const l = latest.current;
    if (l.draft === null || !l.id || l.draft === l.text) return true;
    try { await l.updateTopic(l.id, { presenter_notes: l.draft }); return true; } catch { return false; }
  };
  useEffect(() => () => { void save(); }, []);
  const finish = async () => { const ok = await save(); setProblem(!ok); if (ok) setDraft(null); };
  return (
    <div className="mt-4 flex min-h-0 flex-1 flex-col">
      <div className="mb-1 flex h-11 items-center gap-1">
        <h2 className="flex-1 text-sm font-semibold">Your notes</h2>
        <button onClick={() => change(-1)} disabled={size === 0} className={cn(quiet, 'w-11 bg-transparent px-0')} aria-label="Smaller notes" title="Smaller notes"><Minus className="h-4 w-4" /></button>
        <button onClick={() => change(1)} disabled={size === SIZES.length - 1} className={cn(quiet, 'w-11 bg-transparent px-0')} aria-label="Larger notes" title="Larger notes"><Plus className="h-4 w-4" /></button>
        {topic && canEdit && draft === null && <button onClick={() => setDraft(text)} className={cn(quiet, 'bg-transparent')}><Pencil className="h-4 w-4" /> Edit</button>}
        {draft !== null && <button onClick={() => void finish()} className={quiet}>Done</button>}
      </div>
      {problem && <p role="alert" className="mb-2 text-sm text-red-300">The notes could not be saved. Press Done to try again.</p>}
      {draft !== null ? (
        <textarea
          autoFocus
          aria-label="Your notes"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); void finish(); } }}
          className="min-h-0 flex-1 select-text resize-none rounded-2xl bg-white/[0.06] p-4 leading-relaxed text-white outline-none ring-1 ring-white/15 focus:ring-cyan-400"
          style={{ fontSize: SIZES[size] }}
        />
      ) : (
        <div className="min-h-0 flex-1 select-text overflow-y-auto whitespace-pre-wrap leading-relaxed scrollbar-thin" style={{ fontSize: SIZES[size] }}>
          {text || <span className="text-base text-white/50">{topic ? (canEdit ? 'No notes for this page. Press Edit to write some; only you see them.' : 'No notes for this page.') : 'Notes belong to pages. This stop has none.'}</span>}
        </div>
      )}
    </div>
  );
}
