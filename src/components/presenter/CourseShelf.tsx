import { Download, FileText, MoreHorizontal, Play, ShieldAlert } from 'lucide-react';
import type { Course, Topic } from '@/hooks/useCourses';
import { useMedia, type MediaItem } from '@/hooks/useMedia';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { ResilientMediaImage } from '@/components/media/ResilientMediaImage';
import { picturesToCheck, useAsk } from '@/components/privacy/checkFirst';
import { useLicense } from '@/contexts/LicenseContext';
import { lastPlaces } from '@/lib/presenter/lastPlace';
import { lengthText, plannedMinutes } from '@/lib/teach/pace';
import { cn } from '@/lib/utils';

const TINTS = [['#0e7490', '#1e3a8a'], ['#7c3aed', '#1e1b4b'], ['#b45309', '#7f1d1d'], ['#047857', '#164e63'], ['#be185d', '#4c1d95'], ['#334155', '#0f172a']];
const tint = (id: string) => { const [a, b] = TINTS[[...id].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7) % TINTS.length]; return `radial-gradient(120% 120% at 20% 0%, ${a}, ${b})`; };

interface Props {
  courses: Course[];
  onPresent: (c: Course) => void;
  onContinue: (c: Course, page: Topic) => void;
  onHandout: (c: Course) => void;
  onSaveFile: (c: Course) => void;
  working?: { id: string | null; text: string } | null;
}

/** The courses as covers. One press presents. */
export function CourseShelf({ courses, onPresent, onContinue, onHandout, onSaveFile, working }: Props) {
  const { mediaItems, getMediaForTopic } = useMedia();
  const { canManageMedia } = useLicense();
  const ask = useAsk((s) => s.open);
  const places = lastPlaces();
  const last = places.map((p) => { const c = courses.find((x) => x.id === p.course); const i = c?.topics?.findIndex((t) => t.id === p.page) ?? -1; return c && i > 0 ? { c, page: c.topics![i], i } : null; }).find(Boolean);
  const cover = (c: Course): MediaItem | undefined => {
    for (const t of (c.topics ?? []).slice(0, 12)) { const m = getMediaForTopic(t.id).find((x: MediaItem) => x.type === 'image' && x.url); if (m) return m; }
    return undefined;
  };
  const face = (c: Course, className: string) => {
    const m = cover(c);
    return <span className={cn('relative block overflow-hidden', className)} style={{ background: tint(c.id) }}>{m && <ResilientMediaImage src={m.url} alt="" className="h-full w-full object-cover" />}<span className="absolute inset-0 bg-gradient-to-t from-black/45 via-transparent to-transparent" /></span>;
  };
  const about = (c: Course) => { const n = c.topics?.length ?? 0, min = plannedMinutes(c.topics ?? []); return `${n} page${n === 1 ? '' : 's'}${min ? ` · ${lengthText(min)}` : ''}`; };
  const full = courses.filter((c) => c.topics?.length);
  return (
    <div className="mx-auto w-full max-w-6xl space-y-7 px-2 py-8" data-shelf="1">
      {last && (
        <button onClick={() => onContinue(last.c, last.page)} aria-label={`Continue ${last.c.title}`} className="tap-press card-lift group flex w-full max-w-2xl items-center gap-4 squircle-lg border border-border/60 bg-card p-3 text-left">
          {face(last.c, 'h-20 w-36 shrink-0 squircle')}
          <span className="min-w-0 flex-1">
            <span className="block text-xs text-muted-foreground">Continue where you left off</span>
            <span className="block truncate font-semibold">{last.c.title}</span>
            <span className="block truncate text-sm text-muted-foreground">Page {last.i + 1}: {last.page.title}</span>
          </span>
          <span className="mr-2 flex h-11 w-11 items-center justify-center squircle-sm bg-primary text-primary-foreground"><Play className="h-5 w-5" /></span>
        </button>
      )}
      <div className="grid gap-5 [grid-template-columns:repeat(auto-fill,minmax(248px,1fr))]">
        {full.map((c) => {
          const check = canManageMedia ? picturesToCheck([c], mediaItems) : [];
          return (
            <div key={c.id} className="card-lift relative squircle-lg border border-border/60 bg-card">
              <button onClick={() => onPresent(c)} aria-label={`Present — ${c.title}`} className="tap-press group block w-full p-2.5 text-left">
                <span className="relative block">
                  {face(c, 'aspect-video w-full squircle')}
                  <span className="absolute inset-0 flex items-center justify-center opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"><span className="flex h-14 w-14 items-center justify-center squircle bg-white text-slate-900 shadow-xl"><Play className="h-6 w-6" /></span></span>
                </span>
                <span className="block truncate px-1.5 pt-3 font-semibold" title={c.title}>{c.title}</span>
                <span className="block px-1.5 pb-1 pr-10 text-sm text-muted-foreground">{working?.id === c.id ? working.text : about(c)}</span>
              </button>
              {check.length > 0 && (
                <button onClick={() => ask({ ids: check.map((m) => m.id), go: null, action: '' })} title={`${check.length} picture${check.length === 1 ? '' : 's'} may show who a patient is`} className="tap-press absolute left-5 top-5 flex h-8 items-center gap-1.5 squircle-sm bg-amber-300 px-2.5 text-xs font-semibold text-black shadow"><ShieldAlert className="h-4 w-4" />Check {check.length}</button>
              )}
              <DropdownMenu>
                <DropdownMenuTrigger asChild><button aria-label={`More for ${c.title}`} className="tap-press absolute bottom-2.5 right-2.5 flex h-9 w-9 items-center justify-center squircle-sm text-muted-foreground hover:bg-muted"><MoreHorizontal className="h-4 w-4" /></button></DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-64">
                  <DropdownMenuItem onSelect={() => onHandout(c)}><FileText className="mr-2 h-4 w-4" />Handout as PDF</DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => onSaveFile(c)}><Download className="mr-2 h-4 w-4" />Save to show without inKD</DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          );
        })}
      </div>
      {!full.length && <p className="py-16 text-center text-muted-foreground">No course has pages to present yet.</p>}
    </div>
  );
}
