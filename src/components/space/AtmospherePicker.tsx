/** Choose a sky by looking at it. */
import { useState } from 'react';
import { CloudSun, Shuffle } from 'lucide-react';
import { ATMOSPHERES, OPEN_SPACE, atmosphere } from '@/lib/space/atmospheres';
import { cn } from '@/lib/utils';
import { stillOf } from './ambience';

const GROUPS = ['Earth', 'Planets', 'Deep space'] as const;
const STARS = 'radial-gradient(1px 1px at 20% 30%, #fff, transparent), radial-gradient(1px 1px at 70% 22%, #fff, transparent), radial-gradient(1px 1px at 48% 68%, #fff, transparent), radial-gradient(1px 1px at 85% 74%, #fff, transparent), linear-gradient(#0a1020, #04060c)';
const MIXED = `linear-gradient(90deg, #6fa6d6 0 25%, #b5673c 25% 50%, #2b6f86 50% 75%, #2a1b4a 75%)`;

export function AtmospherePicker({ value, inherited, forCourse, onChange, onVary }: {
  value: string | null;
  /** What the course gives this planet when it has none of its own. */
  inherited?: string | null;
  forCourse?: boolean;
  onChange: (look: string | null) => void;
  /** Give every planet of the course a different one. */
  onVary?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const given = inherited === OPEN_SPACE ? undefined : atmosphere(inherited);
  const own = value === OPEN_SPACE ? undefined : atmosphere(value);
  const label = own?.name ?? (value === OPEN_SPACE ? 'Open space' : given ? `${given.name} (from the course)` : inherited === OPEN_SPACE ? 'Open space (from the course)' : forCourse ? 'A different one for each' : 'Chosen for you');
  const shown = own ?? (value === OPEN_SPACE ? undefined : given);
  const tile = (id: string | null, name: string, picture?: string) => (
    <button
      key={id ?? 'none'} onClick={() => onChange(id)} aria-pressed={value === id} title={name}
      className={cn('overflow-hidden rounded-lg border text-left transition-colors hover:border-primary', value === id ? 'border-primary ring-1 ring-primary' : 'border-border')}
    >
      <span className="block aspect-video bg-muted bg-cover bg-center" style={{ backgroundImage: picture ? `url(${picture})` : id === OPEN_SPACE ? STARS : id === null ? MIXED : undefined }} />
      <span className="block truncate px-1.5 py-1 text-[11px]">{name}</span>
    </button>
  );
  return (
    <div data-atmosphere-picker="1">
      <p className="mb-1 flex items-center gap-1.5 text-xs font-medium"><CloudSun className="h-3.5 w-3.5" />{forCourse ? 'Atmosphere of its planets' : 'Atmosphere'}</p>
      <button onClick={() => setOpen((v) => !v)} aria-expanded={open} className="flex w-full items-center gap-2 rounded-lg border border-border p-1.5 text-left hover:bg-muted">
        <span className="h-9 w-16 flex-shrink-0 rounded bg-cover bg-center" style={{ backgroundImage: shown ? `url(${stillOf(shown.id)})` : value === OPEN_SPACE || inherited === OPEN_SPACE ? STARS : MIXED }} />
        <span className="min-w-0 flex-1 truncate text-sm">{label}</span>
        <span className="text-xs text-primary">{open ? 'Done' : 'Change'}</span>
      </button>
      {open && (
        <div className="mt-2 space-y-2">
          <div className="grid grid-cols-3 gap-1.5">
            {tile(null, forCourse ? 'One for each' : given || inherited === OPEN_SPACE ? 'As the course' : 'Automatic', given ? stillOf(given.id) : undefined)}
            {tile(OPEN_SPACE, 'Open space')}
          </div>
          {GROUPS.map((g) => (
            <div key={g}>
              <p className="mb-1 text-[11px] text-muted-foreground">{g}</p>
              <div className="grid grid-cols-3 gap-1.5">{ATMOSPHERES.filter((a) => a.group === g).map((a) => tile(a.id, a.name, stillOf(a.id)))}</div>
            </div>
          ))}
        </div>
      )}
      {onVary && <button onClick={onVary} className="mt-1.5 inline-flex min-h-[36px] w-full items-center justify-center gap-1.5 rounded-md border border-border px-2.5 text-xs hover:bg-muted"><Shuffle className="h-3.5 w-3.5" />A different one for each planet</button>}
    </div>
  );
}
