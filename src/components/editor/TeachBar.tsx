import { useEffect, useState } from 'react';
import { ListChecks, Timer } from 'lucide-react';
import type { Topic } from '@/hooks/useCourses';
import { extrasOf, withExtras, type PageExtras } from '@/lib/teach/steps';
import { cn } from '@/lib/utils';

const shape = 'flex min-h-[40px] flex-shrink-0 items-center gap-1.5 squircle-sm border px-3 text-sm transition-colors';

/** Two settings of a page that matter in front of a room. */
export function TeachBar({ topic, onSave }: { topic: Topic; onSave: (extras: PageExtras | null) => void }) {
  const { reveal, minutes } = extrasOf(topic);
  const [draft, setDraft] = useState<string | null>(null);
  useEffect(() => setDraft(null), [topic.id]);
  const commit = () => {
    if (draft === null) return;
    const n = Math.min(240, Math.max(0, Number(draft.replace(',', '.')) || 0));
    setDraft(null);
    if (n !== (minutes ?? 0)) onSave(withExtras(topic, { minutes: Math.round(n * 2) / 2 }));
  };
  return <>
    <button type="button" aria-pressed={!!reveal} onClick={() => onSave(withExtras(topic, { reveal: !reveal }))}
      title={reveal ? 'Each press shows the next point. Press to show the whole page at once.' : 'Show the points one press at a time, so the room does not read ahead'}
      className={cn(shape, 'tap-press', reveal ? 'border-primary/50 bg-primary/15 text-primary' : 'border-border/50 bg-background/70 hover:bg-background')}>
      <ListChecks className="h-4 w-4" />Point by point
    </button>
    <label className={cn(shape, 'cursor-text border-border/50 bg-background/70 focus-within:border-primary', !minutes && draft === null && 'text-muted-foreground')} title="How long you plan to stay on this page. Your presenter screen counts it down.">
      <Timer className="h-4 w-4" />
      <input inputMode="decimal" aria-label="Planned minutes" placeholder="–" value={draft ?? (minutes ? String(minutes) : '')} onChange={(e) => setDraft(e.target.value)} onBlur={commit}
        onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') setDraft(null); }} className="w-7 bg-transparent text-center tabular-nums outline-none" />min
    </label>
  </>;
}
