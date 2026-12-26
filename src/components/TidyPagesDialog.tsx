/** "Tidy pages": every written page of a course in one even layout, seen before it is done. */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Loader2, Undo2, Wand2 } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useMedia, type MediaItem } from '@/hooks/useMedia';
import type { Course, Topic } from '@/hooks/useCourses';
import { useHtmlMediaResolver } from '@/hooks/useSignedMediaUrl';
import { useSlideLooks } from '@/components/space/useSlideLooks';
import { useHistoryContext } from '@/contexts/HistoryContext';
import { PageCard } from '@/components/space/PageCard';
import { CARD_H, CARD_W } from '@/components/space/engine';
import { signMediaUrl, storagePathFromUrl } from '@/lib/mediaUrl';
import { pictureSize, textMeter, tidyPage, type Kept, type TidyTools } from '@/lib/tidyPage';
import { fetchBefore, forget, keepBefore, putBackable, remember } from '@/lib/tidyRecord';
import { useToastContext } from '@/hooks/useToast.tsx';
import { cn } from '@/lib/utils';

/** Everything `tidyPage` needs to know about the real page. Call `end` when finished. */
export function tidyTools() {
  const meter = textMeter();
  const sizes = new Map<string, ReturnType<typeof pictureSize>>();
  const sizeOf: TidyTools['sizeOf'] = (src) => {
    let s = sizes.get(src);
    if (!s) { const path = storagePathFromUrl(src); s = (path ? signMediaUrl(path).then((u) => pictureSize(u ?? src)) : pictureSize(src)); sizes.set(src, s); }
    return s;
  };
  return { measure: meter.measure, sizeOf, end: meter.end };
}

interface Found { topic: Topic; html: string }
const WHY: Record<Kept, [string, string]> = {
  placed: ['page is laid out already', 'pages are laid out already'],
  empty: ['page has nothing on it', 'pages have nothing on them'],
  long: ['page has too much on it for one screen', 'pages have too much on them for one screen'],
  unsure: ['page is built in a way I could not take apart safely', 'pages are built in a way I could not take apart safely'],
};
const pagesOf = (n: number) => `${n} page${n === 1 ? '' : 's'}`;

export function TidyPagesDialog({ course, onClose }: { course: Course; onClose: () => void }) {
  const { getMediaForTopic, mediaItems } = useMedia();
  const { rewritePages } = useHistoryContext();
  const { addToast } = useToastContext();
  const lookOf = useSlideLooks();
  const topics = useMemo(() => (course.topics ?? []).slice().sort((a, b) => a.sort_order - b.sort_order), [course.topics]);
  const [found, setFound] = useState<Found[] | null>(null);
  const [kept, setKept] = useState<Partial<Record<Kept, number>>>({});
  const [done, setDone] = useState(0);
  const [without, setWithout] = useState<ReadonlySet<string>>(new Set());
  const [after, setAfter] = useState(true);
  const [busy, setBusy] = useState(false);
  const media = useRef(getMediaForTopic);
  media.current = getMediaForTopic;
  const all = useRef(mediaItems);
  all.current = mediaItems;
  const back = useMemo(() => putBackable(course.id, topics), [course.id, topics]);

  // Worked out once, for the pages as they were when this was opened.
  const start = useRef(topics);
  useEffect(() => {
    let gone = false;
    const tools = tidyTools();
    void (async () => {
      // Widths of letters are only right once the letters are there.
      await document.fonts?.ready;
      const out: Found[] = []; const left: Partial<Record<Kept, number>> = {};
      for (const topic of start.current) {
        if (gone) return;
        const r = await tidyPage(topic.title, topic.content ?? '', { ...tools, attached: media.current(topic.id), library: all.current }).catch(() => ({ kept: 'unsure' as const, html: undefined }));
        if (r.html) out.push({ topic, html: r.html }); else if (r.kept) left[r.kept] = (left[r.kept] ?? 0) + 1;
        if (!gone) setDone((n) => n + 1);
        await new Promise((next) => setTimeout(next));
      }
      if (!gone) { setKept(left); setFound(out); }
    })().finally(tools.end);
    return () => { gone = true; };
  }, []);

  const resolveHtml = useHtmlMediaResolver(useMemo(() => (found ?? []).flatMap((f) => [f.html, f.topic.content ?? '']), [found]));
  const library = useMemo(() => new Map<string, MediaItem>(mediaItems.map((m) => [m.id, m])), [mediaItems]);
  const chosen = (found ?? []).filter((f) => !without.has(f.topic.id));
  const flip = (id: string) => setWithout((s) => { const n = new Set(s); if (!n.delete(id)) n.add(id); return n; });

  const run = async () => {
    // A page that was changed while this was open keeps its change.
    const now = new Map(topics.map((t) => [t.id, t.content ?? '']));
    const list = chosen.filter((f) => now.get(f.topic.id) === (f.topic.content ?? ''));
    if (!list.length) return onClose();
    setBusy(true);
    try {
      const revisions = await keepBefore(list.map((f) => f.topic as any));
      const written = await rewritePages(course.title, list.map((f) => ({ id: f.topic.id, before: f.topic.content ?? '', after: f.html })), `${pagesOf(list.length)} tidied`);
      remember(course.id, written.map((p) => ({ id: p.id, content: p.after })), revisions);
      onClose();
    } catch (err) {
      console.error('[tidy]', err);
      addToast('The old pages could not be kept, so nothing was changed', 'error');
      setBusy(false);
    }
  };
  const putBack = async () => {
    if (!back) return;
    setBusy(true);
    try {
      const old = await fetchBefore(back.pages);
      const now = new Map(topics.map((t) => [t.id, t.content ?? '']));
      await rewritePages(course.title, old.map((p) => ({ id: p.id, before: now.get(p.id) ?? '', after: p.content })), `${pagesOf(old.length)} put back as before`);
      forget(course.id);
      onClose();
    } catch (err) { console.error('[tidy]', err); addToast('The old pages could not be read', 'error'); setBusy(false); }
  };

  const stay = (Object.entries(kept) as [Kept, number][]).map(([k, n]) => `${n} ${WHY[k][n === 1 ? 0 : 1]}`);
  return (
    <Dialog open onOpenChange={(o) => { if (!o && !busy) onClose(); }}>
      <DialogContent className="flex max-h-[92dvh] max-w-5xl flex-col gap-4 overflow-hidden">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><Wand2 className="h-4 w-4 text-primary" />Tidy pages</DialogTitle>
          <DialogDescription>One size for titles and text, even picture boxes, no borrowed fonts or colours. Your words stay exactly as they are.</DialogDescription>
        </DialogHeader>
        {!found ? (
          <div className="flex h-64 flex-col items-center justify-center gap-3 text-sm text-muted-foreground"><Loader2 className="h-5 w-5 animate-spin text-primary" />Looking at page {Math.min(done + 1, topics.length)} of {topics.length}</div>
        ) : (
          <>
            {found.length > 0 && (
              <div className="flex items-center gap-3 text-sm">
                <div className="flex rounded-xl border border-border p-0.5" role="group" aria-label="Show">
                  {([[false, 'Before'], [true, 'After']] as const).map(([v, name]) => <button key={name} aria-pressed={after === v} onClick={() => setAfter(v)} className={cn('tap-press rounded-[10px] px-3 py-1', after === v ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground')}>{name}</button>)}
                </div>
                <button onClick={() => setWithout(without.size ? new Set() : new Set(found.map((f) => f.topic.id)))} className="text-xs text-primary hover:underline">{without.size ? 'Choose all' : 'Choose none'}</button>
              </div>
            )}
            <div className="-mx-1 grid min-h-0 flex-1 grid-cols-2 gap-4 overflow-y-auto px-1 pb-1 md:grid-cols-3">
              {found.map((f) => {
                const on = !without.has(f.topic.id);
                return (
                  <button key={f.topic.id} role="checkbox" aria-checked={on} aria-label={f.topic.title} onClick={() => flip(f.topic.id)} className={cn('group text-left transition-opacity', !on && 'opacity-45')} style={{ contentVisibility: 'auto', containIntrinsicSize: '300px 200px' }}>
                    <Preview><PageCard topic={{ ...f.topic, content: after ? f.html : f.topic.content }} course={course} media={getMediaForTopic(f.topic.id)} look={lookOf(f.topic.id)} glass={null} resolveHtml={resolveHtml} library={library} /></Preview>
                    <span className="mt-1.5 flex items-center gap-2 text-xs"><span className={cn('flex h-4 w-4 flex-shrink-0 items-center justify-center rounded border', on ? 'border-primary bg-primary text-primary-foreground' : 'border-border')}>{on && <Check className="h-3 w-3" />}</span><span className="truncate">{f.topic.title}</span></span>
                  </button>
                );
              })}
              {!found.length && <p className="col-span-full py-10 text-center text-sm text-muted-foreground">There is nothing to tidy in this course.</p>}
            </div>
            {stay.length > 0 && <p className="text-xs text-muted-foreground">Left as they are: {stay.join('; ')}.</p>}
            <div className="flex flex-wrap items-center justify-end gap-2">
              {back && <button disabled={busy} onClick={() => void putBack()} className="tap-press mr-auto flex items-center gap-1.5 rounded-xl border border-border px-3 py-2 text-sm hover:bg-muted disabled:opacity-50"><Undo2 className="h-4 w-4" />Put {pagesOf(back.pages.length)} back as before</button>}
              <button disabled={busy} onClick={onClose} className="tap-press rounded-xl px-3 py-2 text-sm hover:bg-muted disabled:opacity-50">Cancel</button>
              {found.length > 0 && <button disabled={busy || !chosen.length} onClick={() => void run()} className="tap-press flex items-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50">{busy && <Loader2 className="h-4 w-4 animate-spin" />}Tidy {pagesOf(chosen.length)}</button>}
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** A full-size page, shown small. */
function Preview({ children }: { children: React.ReactNode }) {
  const box = useRef<HTMLSpanElement>(null);
  const [scale, setScale] = useState(0.18);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setScale(el.clientWidth / CARD_W));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <span ref={box} className="pointer-events-none relative block w-full overflow-hidden rounded-xl border border-border shadow-sm" style={{ aspectRatio: `${CARD_W} / ${CARD_H}` }}>
      <span className="absolute left-0 top-0 block origin-top-left" style={{ transform: `scale(${scale})`, width: CARD_W, height: CARD_H }}>{children}</span>
    </span>
  );
}
