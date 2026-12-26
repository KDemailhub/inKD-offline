/**
 * Find anything in the space and fly to it: slides by title or wording, courses,
 * planets, notes, and library media by name or tag wherever it is used.
 * With nothing typed it offers what is related to the slide you are on.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Box, FileText, Globe2, Image as ImageIcon, Music, Presentation, Search, Sparkles, StickyNote, Video } from 'lucide-react';
import type { Course } from '@/hooks/useCourses';
import type { MediaItem } from '@/hooks/useMedia';
import { SearchModeToggle } from '@/components/ui/search-mode-toggle';
import { matchesSearch, type SearchMode } from '@/lib/searchUtils';
import type { SpaceObject } from '@/lib/space/model';
import { mediaKind, nameOf } from '@/lib/space/describe';
import { cn } from '@/lib/utils';

/** Where a result leads. `mediaId` = open this once you are there. */
export interface Destination { objectId: string; courseId: string; mediaId?: string }
interface Entry { key: string; title: string; detail: string; icon: typeof Box; fields: string[]; to: Destination }

const strip = (html: string) => html.replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');
const mediaIcon = (type: string) => (type === 'model' || type === 'lesson' ? Box : type === 'video' ? Video : type === 'image' ? ImageIcon : type === 'audio' ? Music : FileText);

export function SpaceNavigator({ courses, objects, mediaItems, currentTopicId, onGo, onClose }: {
  courses: Course[]; objects: SpaceObject[]; mediaItems: MediaItem[]; currentTopicId?: string | null;
  onGo: (to: Destination) => void; onClose: () => void;
}) {
  const [query, setQuery] = useState('');
  const [mode, setMode] = useState<SearchMode>('flexible');
  const [at, setAt] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => { inputRef.current?.focus(); }, []);

  const entries = useMemo(() => {
    const media = new Map(mediaItems.map((m) => [m.id, m] as [string, MediaItem]));
    const topics = new Map(courses.flatMap((c) => (c.topics ?? []).map((t) => [t.id, { t, c }] as const)));
    const shown = objects.filter((o) => !o.hidden);
    const slides = new Map(shown.filter((o) => o.kind === 'slide' && o.topicId).map((o) => [o.topicId!, o]));
    const out: Entry[] = [];
    for (const c of courses) {
      const g = shown.find((o) => o.kind === 'galaxy' && o.courseId === c.id);
      if (g) out.push({ key: g.id, title: c.title, detail: `Course · ${c.topics?.length ?? 0} pages`, icon: Sparkles, fields: [c.title], to: { objectId: g.id, courseId: c.id } });
    }
    slides.forEach((o, id) => {
      const hit = topics.get(id);
      if (hit) out.push({ key: o.id, title: hit.t.title, detail: hit.c.title, icon: Presentation, fields: [hit.t.title, strip(hit.t.content || '')], to: { objectId: o.id, courseId: hit.c.id } });
    });
    for (const o of shown) {
      const m = media.get(o.mediaId ?? '');
      const where = courses.find((c) => c.id === o.courseId)?.title ?? '';
      if (o.kind === 'planet' && (o.label || m)) out.push({ key: o.id, title: nameOf(o, media), detail: `Planet · ${where}`, icon: Globe2, fields: [o.label, m?.display_name ?? '', ...(m?.tags ?? [])], to: { objectId: o.id, courseId: o.courseId } });
      if (o.kind === 'star' && m) out.push({ key: o.id, title: m.display_name, detail: `${mediaKind(m.type)} · floating in ${where}`, icon: mediaIcon(m.type), fields: [m.display_name, m.name, ...(m.tags ?? [])], to: { objectId: o.id, courseId: o.courseId } });
      if (o.kind === 'note' && o.label) out.push({ key: o.id, title: o.label, detail: `Note · ${where}`, icon: StickyNote, fields: [o.label], to: { objectId: o.id, courseId: o.courseId } });
    }
    for (const m of mediaItems) {
      for (const id of m.topic_ids ?? []) {
        const o = slides.get(id);
        if (o) out.push({ key: `${m.id}@${id}`, title: m.display_name, detail: `${mediaKind(m.type)} on “${topics.get(id)?.t.title ?? ''}”`, icon: mediaIcon(m.type), fields: [m.display_name, m.name, ...(m.tags ?? [])], to: { objectId: o.id, courseId: o.courseId, mediaId: m.id } });
      }
    }
    return out;
  }, [courses, objects, mediaItems]);

  /** Slides that share a file or a tag with the one you are on. */
  const related = useMemo(() => {
    const here = mediaItems.filter((m) => currentTopicId && m.topic_ids?.includes(currentTopicId));
    const tags = new Set(here.flatMap((m) => m.tags ?? []));
    const topicIds = new Set<string>();
    mediaItems.forEach((m) => {
      if (here.includes(m) || m.tags?.some((t) => tags.has(t))) m.topic_ids?.forEach((t) => { if (t !== currentTopicId) topicIds.add(t); });
    });
    const ids = new Set(objects.filter((o) => o.kind === 'slide' && topicIds.has(o.topicId ?? '')).map((o) => o.id));
    return entries.filter((e) => ids.has(e.key));
  }, [mediaItems, currentTopicId, objects, entries]);

  const typed = query.trim();
  const found = useMemo(() => {
    if (!typed) return [...related, ...entries.filter((e) => e.icon === Sparkles)];
    const hits = entries.filter((e) => matchesSearch(typed, { mode, fields: e.fields }));
    // What is called this comes before what merely mentions it.
    const named = new Set(hits.filter((e) => matchesSearch(typed, { mode, fields: [e.title] })).map((e) => e.key));
    return [...hits.filter((e) => named.has(e.key)), ...hits.filter((e) => !named.has(e.key))].slice(0, 60);
  }, [typed, mode, entries, related]);
  useEffect(() => { setAt(0); }, [typed, mode]);
  useEffect(() => { listRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' }); }, [at]);

  return (
    <div className="absolute inset-0 z-[90] flex justify-center bg-black/35 px-4 pt-[12vh]" data-presenter-chrome="1" data-space-navigator="1" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div role="dialog" aria-label="Find in the space" className="flex h-fit max-h-[62vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-cyan-400/40 bg-background/95 text-foreground shadow-2xl backdrop-blur">
        <div className="flex items-center gap-2 border-b border-border p-2.5">
          <Search className="ml-1 h-4 w-4 flex-shrink-0 text-muted-foreground" />
          <input
            ref={inputRef} value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Find a slide, course or media"
            placeholder="Find a slide, course, model, picture, video or tag"
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') { e.preventDefault(); setAt((i) => Math.min(found.length - 1, i + 1)); }
              else if (e.key === 'ArrowUp') { e.preventDefault(); setAt((i) => Math.max(0, i - 1)); }
              else if (e.key === 'Enter') { e.preventDefault(); if (found[at]) onGo(found[at].to); }
              else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose(); }
            }}
            className="h-9 min-w-0 flex-1 bg-transparent text-sm outline-none"
          />
          <SearchModeToggle mode={mode} onModeChange={setMode} size="sm" />
        </div>
        <div ref={listRef} role="listbox" aria-label="Results" className="min-h-0 flex-1 overflow-y-auto p-1.5 scrollbar-thin">
          {!typed && related.length > 0 && <p className="px-2 py-1 text-xs text-muted-foreground">Related to this slide, through shared media and tags</p>}
          {found.map((e, i) => (
            <div key={e.key}>
              {!typed && i === related.length && <p className="px-2 py-1 text-xs text-muted-foreground">Courses</p>}
              <button role="option" aria-selected={i === at} onMouseMove={() => setAt(i)} onClick={() => onGo(e.to)} className={cn('flex w-full items-center gap-2.5 rounded-lg px-2 py-2 text-left', i === at && 'bg-primary/15')}>
                <e.icon className="h-4 w-4 flex-shrink-0 text-primary" />
                <span className="min-w-0 flex-1 truncate text-sm">{e.title}</span>
                <span className="max-w-[45%] truncate text-xs text-muted-foreground">{e.detail}</span>
              </button>
            </div>
          ))}
          {typed && found.length === 0 && <p className="px-2 py-6 text-center text-sm text-muted-foreground">Nothing in the space matches “{typed}”.</p>}
        </div>
      </div>
    </div>
  );
}
