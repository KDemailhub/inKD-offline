/** Side panels of the 3D space: library drawer, presenting order, properties. */
import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Eye, EyeOff, Navigation, Orbit, Play, Search, Trash2, Undo2, Upload, Wand2 } from 'lucide-react';
import type { Course } from '@/hooks/useCourses';
import type { MediaItem } from '@/hooks/useMedia';
import { MediaThumb } from '@/components/presentation/SlideBody';
import { SearchModeToggle } from '@/components/ui/search-mode-toggle';
import { matchesSearch, type SearchMode } from '@/lib/searchUtils';
import { fromAngles, pathCandidates, toAngles, type Arrangement, type Arrival, type Backdrop, type Quat, type SpaceObject } from '@/lib/space/model';
import { nameOf } from '@/lib/space/describe';
import { ACCEPTED_FILES } from '@/lib/media/acceptedFiles';
import { cn } from '@/lib/utils';
import { isMuseum } from '@/lib/space/hall';
import { DEFAULT_WALL } from '@/lib/space/walls';
import type { Wall } from '@/lib/space/walls';
import { AtmospherePicker } from './AtmospherePicker';
import { LiveRange, WallpaperPicker } from './WallpaperPicker';

export const MEDIA_DRAG_TYPE = 'application/x-inkd-media';

const field = 'h-9 w-full min-w-0 squircle-sm border border-border bg-background px-2 text-sm';
const smallButton = 'inline-flex min-h-[36px] items-center justify-center gap-1.5 squircle-sm tap-press border border-border px-3 text-xs font-medium hover:bg-muted disabled:opacity-40';

const TYPES = [['all', 'All'], ['image', 'Pictures'], ['video', 'Video'], ['3d', '3D'], ['audio', 'Audio'], ['document', 'Files']] as const;

export function MediaDrawer({ items, hint, canUpload, uploading, onPick, onUpload }: {
  items: MediaItem[]; hint: string; canUpload: boolean; uploading: boolean;
  onPick: (item: MediaItem) => void; onUpload: (files: File[]) => void;
}) {
  const [query, setQuery] = useState('');
  const [mode, setMode] = useState<SearchMode>('flexible');
  const [type, setType] = useState<(typeof TYPES)[number][0]>('all');
  const [count, setCount] = useState(48);
  const file = useRef<HTMLInputElement>(null);
  useEffect(() => { setCount(48); }, [query, mode, type]);
  const found = useMemo(() => items.filter((m) => !(m as any).is_deleted
    && (type === 'all' || (type === '3d' ? m.type === 'model' || m.type === 'lesson' : m.type === type))
    && matchesSearch(query, { mode, fields: [m.display_name, m.name, ...(m.tags ?? [])] })), [items, query, mode, type]);
  return (
    <div className="flex h-full min-h-0 flex-col gap-2 p-3">
      <div className="flex gap-1.5">
        <div className="relative flex-1">
          <Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search the library" aria-label="Search the library" className={cn(field, 'pl-8')} />
        </div>
        <SearchModeToggle mode={mode} onModeChange={setMode} size="sm" />
      </div>
      <div className="flex flex-wrap gap-1">
        {TYPES.map(([id, label]) => (
          <button key={id} onClick={() => setType(id)} aria-pressed={type === id} className={cn('rounded-full px-2.5 py-1 text-xs', type === id ? 'bg-primary text-primary-foreground' : 'bg-muted hover:bg-muted/70')}>{label}</button>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">{hint}</p>
      <div className="min-h-0 flex-1 overflow-y-auto scrollbar-thin">
        <div className="grid grid-cols-2 gap-2">
          {found.slice(0, count).map((m) => (
            <button
              key={m.id}
              draggable
              onDragStart={(e) => { e.dataTransfer.setData(MEDIA_DRAG_TYPE, m.id); e.dataTransfer.effectAllowed = 'copy'; }}
              onClick={() => onPick(m)}
              title={m.display_name}
              className="group cursor-grab overflow-hidden rounded-lg border border-border bg-card text-left hover:border-primary"
            >
              <span className="pointer-events-none block aspect-video overflow-hidden bg-muted"><MediaThumb item={m} /></span>
              <span className="block truncate px-1.5 py-1 text-xs">{m.display_name}</span>
            </button>
          ))}
        </div>
        {found.length === 0 && <p className="py-8 text-center text-sm text-muted-foreground">{items.length ? 'Nothing matches this search.' : 'The library is empty.'}</p>}
        {found.length > count && <button onClick={() => setCount((c) => c + 60)} className={cn(smallButton, 'my-3 w-full')}>Show more ({found.length - count})</button>}
      </div>
      {canUpload && (
        <>
          <input ref={file} type="file" multiple accept={ACCEPTED_FILES} className="hidden" aria-label="Add files to the library" onChange={(e) => { onUpload(Array.from(e.target.files ?? [])); e.target.value = ''; }} />
          <button onClick={() => file.current?.click()} disabled={uploading} className={smallButton}><Upload className="h-4 w-4" />{uploading ? 'Adding…' : 'Add files from this computer'}</button>
        </>
      )}
    </div>
  );
}

export function PathPanel({ course, objects, media, canEdit, currentId, onGo, onReorder, onToggle, onRestore }: {
  course: Course | undefined; objects: SpaceObject[]; media: Map<string, MediaItem>; canEdit: boolean; currentId: string | null;
  onGo: (o: SpaceObject) => void; onReorder: (ids: string[]) => void; onToggle: (o: SpaceObject) => void; onRestore: (o: SpaceObject) => void;
}) {
  const list = useMemo(() => (course ? pathCandidates(objects, course.id) : []), [objects, course]);
  const removed = objects.filter((o) => o.courseId === course?.id && o.hidden && (o.kind === 'slide' || o.kind === 'planet'));
  const [dragging, setDragging] = useState<string | null>(null);
  const move = (id: string, to: number) => {
    const ids = list.map((o) => o.id);
    const from = ids.indexOf(id);
    if (from < 0 || to < 0 || to >= ids.length || from === to) return;
    ids.splice(to, 0, ids.splice(from, 1)[0]);
    onReorder(ids);
  };
  let n = 0;
  if (!course) return <p className="p-4 text-sm text-muted-foreground">Fly to a course to see its order.</p>;
  return (
    <div className="flex h-full min-h-0 flex-col p-3">
      <p className="mb-2 text-xs text-muted-foreground">The presentation of “{course.title}” flies from top to bottom, then on to the next course.</p>
      <ol className="min-h-0 flex-1 space-y-1 overflow-y-auto scrollbar-thin">
        {list.map((o, i) => {
          if (o.inPath) n += 1;
          const topic = course.topics?.find((t) => t.id === o.topicId);
          return (
            <li
              key={o.id}
              draggable={canEdit}
              onDragStart={(e) => { setDragging(o.id); e.dataTransfer.effectAllowed = 'move'; }}
              onDragOver={(e) => { if (dragging) e.preventDefault(); }}
              onDrop={(e) => { if (dragging) { e.preventDefault(); move(dragging, i); setDragging(null); } }}
              onDragEnd={() => setDragging(null)}
              className={cn('flex items-center gap-1 rounded-md border px-1.5 py-1', currentId === o.id ? 'border-primary bg-primary/10' : 'border-transparent hover:bg-muted', !o.inPath && 'opacity-55')}
            >
              <span className="w-5 flex-shrink-0 text-right text-xs tabular-nums text-muted-foreground">{o.inPath ? n : '–'}</span>
              <button onClick={() => onGo(o)} className="min-w-0 flex-1 truncate px-1 py-1 text-left text-sm" title={nameOf(o, media)}>
                {nameOf(o, media)}
                {o.kind !== 'slide' && nameOf(o, media) !== 'Planet' && <span className="ml-1.5 text-xs text-muted-foreground">{o.kind === 'planet' ? 'planet' : 'floating'}</span>}
                {topic && (topic as any).status === 'draft' && <span className="ml-1.5 text-xs text-muted-foreground" title="Drafts show here and when you present from this page, but not in the Presenter tab until you publish them">draft</span>}
              </button>
              {canEdit && (
                <>
                  <button onClick={() => move(o.id, i - 1)} disabled={i === 0} aria-label="Move earlier" className="rounded p-1 hover:bg-background disabled:opacity-30"><ArrowUp className="h-3.5 w-3.5" /></button>
                  <button onClick={() => move(o.id, i + 1)} disabled={i === list.length - 1} aria-label="Move later" className="rounded p-1 hover:bg-background disabled:opacity-30"><ArrowDown className="h-3.5 w-3.5" /></button>
                  <button onClick={() => onToggle(o)} aria-label={o.inPath ? 'Skip when presenting' : 'Include when presenting'} title={o.inPath ? 'Skip when presenting' : 'Include when presenting'} className="rounded p-1 hover:bg-background">{o.inPath ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}</button>
                </>
              )}
            </li>
          );
        })}
        {list.length === 0 && <li className="py-6 text-center text-sm text-muted-foreground">No pages yet. Use “Page” above to add one.</li>}
      </ol>
      {removed.length > 0 && (
        <div className="mt-2 max-h-40 overflow-y-auto border-t border-border pt-2 scrollbar-thin">
          <p className="mb-1 text-xs font-medium">Taken out of the space</p>
          {removed.map((o) => (
            <div key={o.id} className="flex items-center gap-1 text-sm">
              <span className="min-w-0 flex-1 truncate">{nameOf(o, media)}</span>
              {canEdit && <button onClick={() => onRestore(o)} className={smallButton}><Undo2 className="h-3.5 w-3.5" />Put back</button>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** A number that is applied on Enter or when you leave the field. */
export function NumberField({ label, value, onCommit, disabled, min, suffix, className }: { label: string; value: number; onCommit: (v: number) => void; disabled?: boolean; min?: number; suffix?: string; className?: string }) {
  const shown = String(+value.toFixed(Math.abs(value) < 10 && !suffix ? 2 : 0));
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    if (draft === null) return;
    const v = Number(draft.replace(',', '.'));
    setDraft(null);
    if (draft.trim() && Number.isFinite(v) && draft !== shown) onCommit(min === undefined ? v : Math.max(min, v));
  };
  return (
    <label className={cn('block min-w-0 text-[11px] text-muted-foreground', className)}>
      {label}
      <input
        inputMode="decimal" disabled={disabled} value={draft ?? shown}
        onFocus={(e) => e.target.select()}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => { if (e.key === 'Enter') { commit(); (e.target as HTMLInputElement).blur(); } if (e.key === 'Escape') setDraft(null); }}
        className={cn(field, 'mt-0.5 h-8 text-foreground tabular-nums')}
      />
    </label>
  );
}

function Angles({ quat, onChange, disabled }: { quat: Quat; onChange: (q: Quat) => void; disabled?: boolean }) {
  const a = toAngles(quat);
  const set = (k: 'yaw' | 'pitch' | 'roll', v: number) => { const n = { ...a, [k]: v }; onChange(fromAngles(n.yaw, n.pitch, n.roll)); };
  return (
    <div className="grid grid-cols-3 gap-1.5">
      <NumberField label="Yaw °" suffix="°" value={a.yaw} disabled={disabled} onCommit={(v) => set('yaw', v)} />
      <NumberField label="Pitch °" suffix="°" value={a.pitch} disabled={disabled} onCommit={(v) => set('pitch', v)} />
      <NumberField label="Roll °" suffix="°" value={a.roll} disabled={disabled} onCommit={(v) => set('roll', v)} />
    </div>
  );
}

/** One slider: solid on the left, glass on the right. */
function SeeThrough({ value, onMove, onCommit }: { value: number; onMove: (v: number) => void; onCommit: (v: number) => void }) {
  const [v, setV] = useState(value);
  const commit = () => { if (v !== value) onCommit(v); };
  return (
    <label className="block text-xs font-medium">
      <span className="flex justify-between"><span>See-through</span><span className="tabular-nums text-muted-foreground">{v ? `${Math.round(v * 100)}%` : 'Solid'}</span></span>
      <input type="range" min={0} max={1} step={0.05} value={v} onChange={(e) => { const n = Number(e.target.value); setV(n); onMove(n); }} onPointerUp={commit} onKeyUp={commit} onBlur={commit} className="mt-1 w-full accent-primary" />
    </label>
  );
}

const ARRIVALS: [Arrival, string][] = [['auto', 'Automatic'], ['glide', 'Gentle glide'], ['wormhole', 'Wormhole'], ['blackhole', 'Black hole']];
function Arriving({ value, onChange, onTry }: { value: Arrival; onChange: (a: Arrival) => void; onTry: () => void }) {
  return (
    <div>
      <p className="mb-1 text-xs font-medium">How you arrive here when presenting</p>
      <div className="flex gap-1.5">
        <select aria-label="How you arrive here" value={value} onChange={(e) => onChange(e.target.value as Arrival)} className={field}>{ARRIVALS.map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select>
        <button onClick={onTry} className={cn(smallButton, 'flex-shrink-0')}><Play className="h-3.5 w-3.5" />Try it</button>
      </div>
      {value === 'auto' && <p className="mt-1 text-[11px] text-muted-foreground">A glide from a neighbour, a wormhole from another course.</p>}
    </div>
  );
}

const ARRANGEMENTS: [Arrangement, string][] = [['museum', 'Museum inside'], ['halo', 'Halo'], ['orbit', 'Orbit ring'], ['wall', 'Curved wall'], ['helix', 'Spiral stair'], ['sphere', 'All around']];
const BACKDROPS: [Backdrop, string][] = [['space', 'Stars'], ['fabric', 'Grid'], ['light', 'Light'], ['wallpaper', 'Wallpaper']];

const clearness = (v: number) => (v ? `${Math.round(v * 100)}%` : 'Solid');
/** How far pages let the background through, with a way back to the course's choice. */
function PageGlass({ value, given, whole, onMove, onChange }: { value: number | null; given: number; whole?: boolean; onMove: (v: number | null) => void; onChange: (v: number | null) => void }) {
  return (
    <div>
      <LiveRange label={whole ? 'See-through pages' : 'See-through page'} value={value ?? given} say={clearness} onMove={onMove} onCommit={(v) => { onMove(null); onChange(v); }} />
      {!whole && (value === null
        ? <p className="mt-1 text-[11px] text-muted-foreground">As the whole course.</p>
        : <button onClick={() => onChange(null)} className="mt-1 text-[11px] text-primary hover:underline">Same as the whole course</button>)}
      {whole && <p className="mt-1 text-[11px] leading-snug text-muted-foreground">The background stays in view through the page. Letters turn light or dark on their own so they stay easy to read.</p>}
    </div>
  );
}

export function Inspector({ object: o, objects, media, course, canEdit, onChange, onFly, onFaceMe, onOpenSlide, onArrange, onRemove, onRename, onMakeSlide, onPutOnSlide, onResetLayout, onTidy, onVary, onSeeing, onTryArrival, onOpenLesson, onWall, onGlass, onAddPicture, onClose }: {
  object: SpaceObject; objects: SpaceObject[]; media: Map<string, MediaItem>; course: Course | undefined; canEdit: boolean;
  onChange: (label: string, patch: Partial<SpaceObject>) => void; onFly: () => void; onFaceMe: () => void; onOpenSlide: () => void;
  onArrange: (a: Arrangement) => void; onRemove: () => void; onRename: (name: string) => void; onMakeSlide: () => void; onPutOnSlide: (topicId: string) => void;
  onResetLayout: () => void; onTidy: () => void; onVary: () => void; onSeeing: (see: number) => void; onTryArrival: () => void; onOpenLesson: () => void; onClose: () => void;
  onWall: (w: Wall | null) => void; onGlass: (v: number | null) => void; onAddPicture?: (f: File) => Promise<string | null>;
}) {
  const [name, setName] = useState(o.label);
  useEffect(() => { setName(o.label); }, [o.id, o.label]);
  const pictures = useMemo(() => [...media.values()].filter((m) => m.type === 'image' && !(m as any).is_deleted), [media]);
  const course3d = objects.find((x) => x.kind === 'galaxy' && x.courseId === o.courseId);
  const ownBackgrounds = o.kind === 'galaxy' && objects.some((x) => x.kind === 'planet' && x.courseId === o.courseId && !x.hidden && (x.look || o.look));
  const item = o.mediaId ? media.get(o.mediaId) : undefined;
  const around = objects.filter((x) => x.kind === 'slide' && x.parentId === o.id && !x.hidden).length;
  const title = { galaxy: 'Course (galaxy)', planet: 'Topic (planet)', slide: 'Page (slide)', star: 'Floating media', note: 'Note' }[o.kind];
  const commitName = () => { if (name.trim() !== o.label && (name.trim() || o.kind === 'planet')) onRename(name.trim()); else setName(o.label); };
  return (
    <div className="flex h-full min-h-0 flex-col gap-3 overflow-y-auto p-3 scrollbar-thin [&>*]:flex-shrink-0" data-space-inspector="1">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold">{title}</h2>
        <button onClick={onClose} className="rounded px-2 py-1 text-xs hover:bg-muted">Close</button>
      </div>
      {o.kind === 'star' ? <p className="truncate text-sm">{nameOf(o, media)}</p> : o.kind === 'note' ? (
        <textarea aria-label="Note text" value={name} disabled={!canEdit} onChange={(e) => setName(e.target.value)} onBlur={commitName} rows={4} className="w-full rounded-md border border-border bg-background p-2 text-sm" />
      ) : (
        <input aria-label="Name" value={name} disabled={!canEdit} onChange={(e) => setName(e.target.value)} onBlur={commitName} onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} className={field} />
      )}
      <div className="flex flex-wrap gap-1.5">
        <button onClick={onFly} className={smallButton}><Navigation className="h-3.5 w-3.5" />Fly here</button>
        {o.kind === 'slide' && <button onClick={onOpenSlide} className={cn(smallButton, 'border-primary text-primary')}>{canEdit ? 'Edit slide' : 'Open slide'}</button>}
        {item?.type === 'lesson' && <button onClick={onOpenLesson} className={cn(smallButton, 'border-primary text-primary')}>Open lesson</button>}
        {canEdit && o.kind !== 'galaxy' && o.kind !== 'note' && <button onClick={onFaceMe} className={smallButton} title="Turn it to face you, exactly as you are looking now">Face me</button>}
      </div>
      {canEdit && o.kind !== 'note' && o.kind !== 'galaxy' && <Angles quat={o.quat} onChange={(quat) => onChange('Turn', { quat })} />}
      {canEdit && (
        <div className="grid grid-cols-3 gap-1.5">
          <NumberField label="X" value={o.pos[0]} onCommit={(v) => onChange('Move', { pos: [v, o.pos[1], o.pos[2]] })} />
          <NumberField label="Y" value={o.pos[1]} onCommit={(v) => onChange('Move', { pos: [o.pos[0], v, o.pos[2]] })} />
          <NumberField label="Z" value={o.pos[2]} onCommit={(v) => onChange('Move', { pos: [o.pos[0], o.pos[1], v] })} />
          {o.kind !== 'galaxy' && <NumberField label="Size" min={0.05} value={o.size} onCommit={(v) => onChange('Resize', { size: v })} />}
        </div>
      )}
      {canEdit && o.kind === 'slide' && o.own && isMuseum(objects.find((x) => x.id === o.parentId)) && <button onClick={() => onChange('Hang it again', { own: false })} className={smallButton}>Hang it with the others again</button>}
      {canEdit && ['slide', 'star', 'planet'].includes(o.kind) && (
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={o.inPath} onChange={(e) => onChange(e.target.checked ? 'Add to path' : 'Leave out of path', { inPath: e.target.checked })} />A stop in the presentation</label>
      )}
      {canEdit && o.kind === 'planet' && (
        <>
          <label className="block text-[11px] text-muted-foreground">What it is
            <select value={o.mediaId ?? ''} onChange={(e) => onChange('Change planet', { mediaId: e.target.value || null })} className={cn(field, 'mt-0.5 text-foreground')}>
              <option value="">Plain planet</option>
              {[...media.values()].filter((m) => ['model', 'lesson', 'image', 'video'].includes(m.type) || m.id === o.mediaId).map((m) => <option key={m.id} value={m.id}>{{ model: '3D: ', lesson: 'Live lesson: ', video: 'Film: ' }[m.type as string] ?? 'Picture: '}{m.display_name}</option>)}
            </select>
          </label>
          {!item && <label className="flex items-center justify-between text-sm">Colour<input type="color" aria-label="Planet colour" value={o.color ?? '#0e7490'} onChange={(e) => onChange('Colour', { color: e.target.value })} className="h-8 w-14 rounded border border-border bg-background" /></label>}
          {<AtmospherePicker value={o.look} inherited={course3d?.look} onChange={(look) => onChange('Atmosphere', { look, color: look ? null : o.color })} />}
          {o.look && !o.wall && course3d?.backdrop === 'wallpaper' && !course3d.wall?.skies && <p className="text-[11px] leading-snug text-muted-foreground">It gives the planet its face. Its sky waits behind the wallpaper of the course; the course settings can let it show.</p>}
          <details open={!!o.wall} key={o.id + (o.wall ? '1' : '0')} className="rounded-xl border border-border p-2">
            <summary className="cursor-pointer text-xs font-medium">{o.wall ? 'Its own wallpaper' : 'Or a wallpaper of its own'}</summary>
            <div className="mt-2 space-y-2">
              <WallpaperPicker key={o.id} value={o.wall} pictures={pictures} onPreview={onWall} onAdd={onAddPicture} onChange={(wall) => onChange('Wallpaper', { wall })} />
              {o.wall && <button onClick={() => onChange('No wallpaper', { wall: null })} className={cn(smallButton, 'w-full')}>Take it down</button>}
            </div>
          </details>
          <SeeThrough key={`${o.id}|${o.see}`} value={o.see} onMove={onSeeing} onCommit={(see) => onChange('See-through', { see })} />
          <Arriving value={o.arrive} onChange={(arrive) => onChange('How you arrive', { arrive })} onTry={onTryArrival} />
          <div>
            <p className="mb-1 flex items-center gap-1.5 text-xs font-medium"><Orbit className="h-3.5 w-3.5" />Arrange its {around} slide{around === 1 ? '' : 's'}</p>
            <div className="flex flex-wrap gap-1.5">{ARRANGEMENTS.map(([id, label]) => <button key={id} disabled={!around} aria-pressed={id === 'museum' ? o.inside !== 'free' : undefined} onClick={() => onArrange(id)} className={cn(smallButton, id === 'museum' && o.inside !== 'free' && 'border-primary text-primary')}>{label}</button>)}</div>
            <p className="mt-1 text-[11px] leading-snug text-muted-foreground">{o.inside === 'free' ? 'The pages stand round the planet.' : 'You go into the planet, and its pages hang round you under its sky. Move a page by hand and it stays where you put it.'}</p>
          </div>
        </>
      )}
      {canEdit && item?.type === 'model' && (
        <div>
          <p className="mb-1 text-xs font-medium">Turn the model only</p>
          <Angles quat={o.modelQuat} onChange={(modelQuat) => onChange('Turn model', { modelQuat })} />
        </div>
      )}
      {canEdit && o.kind === 'star' && item?.type === 'model' && <SeeThrough key={`${o.id}|${o.see}`} value={o.see} onMove={onSeeing} onCommit={(see) => onChange('See-through', { see })} />}
      {canEdit && o.kind === 'star' && item && (
        <div className="space-y-1.5">
          <button onClick={onMakeSlide} className={cn(smallButton, 'w-full')}>Make a slide from this</button>
          {!!course?.topics?.length && (
            <select value="" onChange={(e) => { if (e.target.value) onPutOnSlide(e.target.value); }} aria-label="Put on a slide" className={field}>
              <option value="">Put on a slide…</option>
              {course.topics.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
            </select>
          )}
        </div>
      )}
      {canEdit && (o.kind === 'slide' || o.kind === 'galaxy') && <PageGlass whole={o.kind === 'galaxy'} value={o.glass} given={o.kind === 'slide' ? objects.find((x) => x.id === o.parentId)?.glass ?? course3d?.glass ?? 0 : 0} onMove={onGlass} onChange={(glass) => onChange('See-through pages', { glass })} />}
      {canEdit && o.kind === 'galaxy' && (
        <>
          <button onClick={onTidy} title="One size for titles and text, even picture boxes; shown first, with Undo" className={smallButton}><Wand2 className="h-3.5 w-3.5" />Tidy pages…</button>
          <div>
            <p className="mb-1 text-xs font-medium">Surroundings</p>
            <div className="grid grid-cols-2 gap-1.5">{BACKDROPS.map(([id, label]) => <button key={id} aria-pressed={o.backdrop === id} onClick={() => onChange('Surroundings', { backdrop: id, ...(id === 'wallpaper' && !o.wall ? { wall: DEFAULT_WALL } : {}) })} className={cn(smallButton, 'rounded-lg', o.backdrop === id && 'border-primary text-primary')}>{label}</button>)}</div>
          </div>
          {o.backdrop === 'wallpaper' && (
            <div className="space-y-2 rounded-xl border border-border p-2">
              <WallpaperPicker key={o.id} value={o.wall} pictures={pictures} onPreview={onWall} onAdd={onAddPicture} onChange={(wall) => onChange('Wallpaper', { wall })} />
              {ownBackgrounds && o.wall && <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={o.wall.skies} onChange={(e) => onChange('Wallpaper', { wall: { ...o.wall!, skies: e.target.checked } })} />Planets show their own sky when you are there</label>}
            </div>
          )}
          {o.backdrop !== 'wallpaper' && <AtmospherePicker forCourse value={o.look} onChange={(look) => onChange('Atmosphere', { look })} onVary={objects.some((x) => x.kind === 'planet' && x.courseId === o.courseId && !x.hidden) ? onVary : undefined} />}
          <Arriving value={o.arrive} onChange={(arrive) => onChange('How you arrive', { arrive })} onTry={onTryArrival} />
          <button onClick={onResetLayout} className={smallButton}>Lay out all pages again</button>
        </>
      )}
      {canEdit && o.kind !== 'galaxy' && (
        <button onClick={onRemove} className={cn(smallButton, 'mt-auto text-destructive')}><Trash2 className="h-3.5 w-3.5" />{o.kind === 'slide' ? 'Take out of the space' : 'Remove'}</button>
      )}
    </div>
  );
}
