import { useState } from 'react';
import { ChevronDown, Loader2, Plus } from 'lucide-react';
import { useCourses, type Course } from '@/hooks/useCourses';
import { useToastContext } from '@/hooks/useToast.tsx';
import { hasScript, isPodcastEligible } from '@/lib/podcast/playbackMode';
import { scriptFromPage } from '@/lib/podcast/pageScript';
import { cn } from '@/lib/utils';

const ON = { podcast_mode: true, podcast_regular_enabled: true, podcast_canvas_enabled: true };

/** Courses that cannot be heard yet, and one press that makes them ready. */
export function AddToPodcast({ courses, onAdded }: { courses: Course[]; onAdded?: (courseId: string) => void }) {
  const { updateTopic } = useCourses();
  const { addToast } = useToastContext();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  if (!courses.length) return null;

  const add = async (course: Course) => {
    const pages = course.topics ?? [];
    setBusy(course.id);
    const before = pages.map((t: any) => [t.id, {
      podcast_mode: !!t.podcast_mode, podcast_regular_enabled: t.podcast_regular_enabled ?? null, podcast_canvas_enabled: t.podcast_canvas_enabled ?? null, podcast_script: t.podcast_script ?? null,
    }] as const);
    try {
      // Words already written for the voice are never replaced.
      for (const t of pages) await updateTopic(t.id, (hasScript(t as any) ? ON : { ...ON, podcast_script: scriptFromPage(t.content) }) as any);
      addToast(`${course.title} is ready to listen to`, 'success', {
        actionLabel: 'Undo', durationMs: 12000,
        onAction: async () => { for (const [id, was] of before) await updateTopic(id, was as any); },
      });
      onAdded?.(course.id);
    } catch { addToast('This course could not be added. Please try again.', 'error'); }
    setBusy(null);
  };

  return (
    <div className="mt-2 border-t border-border/50 pt-2">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="tree-item min-h-[44px] w-full text-muted-foreground">
        <ChevronDown className={cn('h-4 w-4 shrink-0 transition-transform', !open && '-rotate-90')} />
        <span className="flex-1 text-left">{courses.length === 1 ? '1 more course' : `${courses.length} more courses`}</span>
      </button>
      {open && <>
        <p className="px-3 pb-2 text-xs leading-relaxed text-muted-foreground">Add a course and the voice reads the words on its pages. You can change what it says in the editor, under Podcast.</p>
        {courses.map((c) => (
          <div key={c.id} className="flex min-h-[44px] items-center gap-2 pl-3 pr-1">
            <span className="min-w-0 flex-1 truncate text-sm" title={c.title}>{c.title}</span>
            <button type="button" disabled={!!busy} onClick={() => add(c)} aria-label={`Add ${c.title} to the podcast`} className="tap-press inline-flex h-9 items-center gap-1.5 squircle-sm bg-secondary px-3 text-sm font-medium hover:bg-secondary/80 disabled:opacity-50">
              {busy === c.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}Add
            </button>
          </div>
        ))}
      </>}
    </div>
  );
}

/** Courses with pages, none of which can be heard. */
export const notInPodcast = (courses: Course[]) =>
  courses.filter((c) => c.topics?.length && !c.topics.some((t) => isPodcastEligible(t as any)));
