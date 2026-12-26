/** Choose what hangs behind a course or a planet, and see it change at once. */
import { useEffect, useMemo, useRef, useState } from 'react';
import { ImagePlus, Loader2, Search } from 'lucide-react';
import type { MediaItem } from '@/hooks/useMedia';
import { MediaThumb } from '@/components/presentation/SlideBody';
import { CLOTHS, DEFAULT_WALL, WALL_SHAPES, clothOf, type Wall } from '@/lib/space/walls';
import { matchesSearch } from '@/lib/searchUtils';
import { cn } from '@/lib/utils';
import { paintCloth } from './wallpaper';

const stills = new Map<string, string>();
const still = (id: string) => {
  const c = clothOf(`cloth:${id}`)!;
  if (!stills.has(id)) stills.set(id, paintCloth(c, 240, 135).toDataURL('image/webp', 0.85));
  return stills.get(id)!;
};

/** A slider that shows its effect while it moves and is saved once it is let go. */
export function LiveRange({ label, value, max = 1, onMove, onCommit, say, dark }: { label: string; value: number; max?: number; onMove: (v: number) => void; onCommit: (v: number) => void; say?: (v: number) => string; /** On a dark bar. */ dark?: boolean }) {
  const [v, setV] = useState(value);
  useEffect(() => { setV(value); }, [value]);
  const commit = () => { if (v !== value) onCommit(v); };
  return (
    <label className="block text-xs font-medium">
      <span className="flex justify-between"><span>{label}</span><span className={cn('tabular-nums', dark ? 'text-white/65' : 'text-muted-foreground')}>{say ? say(v) : `${Math.round(v * 100)}%`}</span></span>
      <input
        type="range" min={0} max={max} step={0.05} value={v}
        onChange={(e) => { const n = Number(e.target.value); setV(n); onMove(n); }}
        onPointerUp={commit} onKeyUp={commit} onBlur={commit}
        className="inkd-range mt-1 w-full" style={{ '--at': `${(v / max) * 100}%`, ...(dark ? { '--foreground': '0 0% 100%' } : {}) } as React.CSSProperties}
      />
    </label>
  );
}

export function WallpaperPicker({ value, pictures, onPreview, onChange, onAdd }: {
  value: Wall | null;
  pictures: MediaItem[];
  /** While a slider moves; null puts the saved one back. */
  onPreview: (w: Wall | null) => void;
  onChange: (w: Wall) => void;
  /** Bring in a picture from the computer; returns its id in the library. */
  onAdd?: (file: File) => Promise<string | null>;
}) {
  const wall = value ?? DEFAULT_WALL;
  const own = !wall.src.startsWith('cloth:');
  const [tab, setTab] = useState<'cloths' | 'pictures'>(own ? 'pictures' : 'cloths');
  const [query, setQuery] = useState('');
  const [count, setCount] = useState(18);
  const [adding, setAdding] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const found = useMemo(() => pictures.filter((m) => matchesSearch(query, { mode: 'flexible', fields: [m.display_name, m.name, ...(m.tags ?? [])] })), [pictures, query]);
  const latest = useRef(onPreview);
  latest.current = onPreview;
  useEffect(() => () => latest.current(null), []);

  const pick = (src: string) => onChange({ ...wall, src });
  const tile = (src: string, name: string, picture: React.ReactNode) => (
    <button key={src} onClick={() => pick(src)} aria-pressed={wall.src === src} title={name} className={cn('overflow-hidden rounded-xl border text-left transition-colors hover:border-primary', wall.src === src ? 'border-primary ring-1 ring-primary' : 'border-border')}>
      <span className="pointer-events-none block aspect-video overflow-hidden bg-muted bg-cover">{picture}</span>
      <span className="block truncate px-1.5 py-1 text-[11px]">{name}</span>
    </button>
  );
  const slide = (key: 'depth' | 'dim', label: string, say: (v: number) => string, max = 1) => (
    <LiveRange label={label} value={wall[key]} max={max} say={say} onMove={(v) => onPreview({ ...wall, [key]: v })} onCommit={(v) => { onPreview(null); onChange({ ...wall, [key]: v }); }} />
  );
  return (
    <div data-wallpaper-picker="1" className="space-y-2.5">
      <div className="flex gap-1 rounded-xl bg-muted p-1 text-xs">
        {([['cloths', 'Ready-made'], ['pictures', 'My pictures']] as const).map(([id, name]) => (
          <button key={id} onClick={() => setTab(id)} aria-pressed={tab === id} className={cn('min-h-[32px] flex-1 rounded-lg px-2 transition-colors', tab === id ? 'bg-background font-medium shadow-sm' : 'text-muted-foreground hover:text-foreground')}>{name}</button>
        ))}
      </div>
      {tab === 'cloths' ? (
        <div className="grid grid-cols-3 gap-1.5">{CLOTHS.map((c) => tile(`cloth:${c.id}`, c.name, <img src={still(c.id)} alt="" className="h-full w-full object-cover" />))}</div>
      ) : (
        <div className="space-y-2">
          <div className="flex gap-1.5">
            <div className="relative min-w-0 flex-1">
              <Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
              <input value={query} onChange={(e) => { setQuery(e.target.value); setCount(18); }} placeholder="Search pictures" aria-label="Search pictures" className="h-9 w-full rounded-lg border border-border bg-background pl-8 pr-2 text-sm" />
            </div>
            {onAdd && (
              <button disabled={adding} onClick={() => file.current?.click()} title="Add a picture from this computer" className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-border px-2.5 text-xs hover:bg-muted disabled:opacity-60">
                {adding ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImagePlus className="h-4 w-4" />}Add
              </button>
            )}
            <input ref={file} type="file" accept="image/*" className="hidden" onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (!f || !onAdd) return;
              setAdding(true);
              try { const id = await onAdd(f); if (id) pick(id); } finally { setAdding(false); }
            }} />
          </div>
          {found.length ? (
            <div className="grid grid-cols-3 gap-1.5">{found.slice(0, count).map((m) => tile(m.id, m.display_name, <MediaThumb item={m} />))}</div>
          ) : <p className="rounded-lg bg-muted/60 p-3 text-xs text-muted-foreground">{query ? 'No picture with that name.' : 'No pictures in the library yet. Add one from this computer.'}</p>}
          {found.length > count && <button onClick={() => setCount((n) => n + 24)} className="w-full rounded-lg py-1.5 text-xs text-primary hover:bg-muted">Show more</button>}
          <p className="text-[11px] leading-snug text-muted-foreground">Wide pictures of 1920 pixels or more look best. A panorama goes all the way round you.</p>
        </div>
      )}
      <div>
        <p className="mb-1 text-xs font-medium">Surface</p>
        <div className="flex gap-1.5">{WALL_SHAPES.map(([id, name]) => <button key={id} aria-pressed={wall.shape === id} onClick={() => onChange({ ...wall, shape: id })} className={cn('inline-flex min-h-[36px] flex-1 items-center justify-center rounded-lg border px-1.5 text-xs hover:bg-muted', wall.shape === id ? 'border-primary text-primary' : 'border-border')}>{name}</button>)}</div>
      </div>
      {slide('depth', 'Depth', (v) => (v ? `${Math.round(v * 100)}%` : 'Flat'))}
      {slide('dim', 'Darker', (v) => (v ? `${Math.round(v * 100)}%` : 'As it is'), 0.8)}
    </div>
  );
}
