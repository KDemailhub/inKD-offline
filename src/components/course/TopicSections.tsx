import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { ChevronRight, Globe2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { sectionsInOrder, type OutlineGroup } from '@/lib/space/outline';

interface TopicSectionsProps<T extends { id: string }> {
  /** The pages on offer, in the order they play. */
  pages: T[];
  groups: OutlineGroup[] | undefined;
  /** The page that is playing; its topic opens by itself. */
  currentId?: string | null;
  small?: boolean;
  className?: string;
  children: (page: T) => ReactNode;
}

/** Pages under their topic headings, for lists that play rather than edit. */
export function TopicSections<T extends { id: string }>({ pages, groups, currentId, small, className, children }: TopicSectionsProps<T>) {
  const sections = useMemo(() => sectionsInOrder(pages, groups ?? []), [pages, groups]);
  const [closed, setClosed] = useState<Set<string>>(new Set());
  const current = sections.find((s) => s.pages.some((p) => p.id === currentId))?.key;

  useEffect(() => {
    if (current) setClosed((was) => (was.has(current) ? new Set([...was].filter((k) => k !== current)) : was));
  }, [current, currentId]);

  const toggle = (key: string) => setClosed((was) => {
    const next = new Set(was);
    if (!next.delete(key)) next.add(key);
    return next;
  });

  return (
    <>
      {sections.map((s) => {
        if (!s.label) return <div key={s.key} className={className}>{s.pages.map(children)}</div>;
        const open = !closed.has(s.key);
        return (
          <div key={s.key} className={className}>
            <button type="button" data-topic-section onClick={() => toggle(s.key)} aria-expanded={open} title={s.label}
              className={cn('tree-item w-full min-h-[44px] pl-1 text-left font-medium text-foreground', small && 'text-xs')}>
              <ChevronRight className={cn('h-4 w-4 flex-shrink-0 transition-transform duration-200', open && 'rotate-90')} />
              {s.planet && <Globe2 className="h-4 w-4 flex-shrink-0 text-primary" style={s.planet.color ? { color: s.planet.color } : undefined} />}
              <span className="line-clamp-2 flex-1 break-words leading-snug">{s.label}</span>
              <span className="text-xs font-normal tabular-nums text-muted-foreground" title={`${s.pages.length} page${s.pages.length === 1 ? '' : 's'}`}>{s.pages.length}</span>
            </button>
            {open && <div className={cn('ml-3 border-l border-border/60 pl-1', className)}>{s.pages.map(children)}</div>}
          </div>
        );
      })}
    </>
  );
}
