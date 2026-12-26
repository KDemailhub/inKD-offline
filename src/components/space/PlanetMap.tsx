/**
 * Where you are, drawn small: the pages of a planet as they hang round you, or
 * the planets of a course when you are among the stars. The wedge is what you
 * see; it turns with you, without React taking part in it.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import type { SpaceObject } from '@/lib/space/model';
import type { SpaceEngine } from './engine';
import { cn } from '@/lib/utils';

const SIZE = 132;
const MID = SIZE / 2;
interface Dot { id: string; x: number; y: number; name: string; r: number }

/** What the map shows for the place you are at. Exported for its test. */
export function mapOf(objects: SpaceObject[], currentId: string | null): { title: string; dots: Dot[]; ring: boolean; planet: SpaceObject | null } | null {
  const here = objects.find((o) => o.id === currentId);
  if (!here) return null;
  const planet = here.kind === 'planet' ? here : objects.find((o) => o.id === here.parentId && o.kind === 'planet') ?? null;
  const pages = planet && here.kind !== 'planet' ? objects.filter((o) => o.kind === 'slide' && o.parentId === planet.id && !o.hidden).sort((a, b) => a.order - b.order) : [];
  const inside = pages.length > 0;
  const shown = inside ? pages : objects.filter((o) => o.courseId === here.courseId && !o.hidden && (o.kind === 'planet' || (o.kind === 'slide' && !o.parentId)));
  if (shown.length < 2) return null;
  // Seen from above; what lies ahead when you enter is at the top.
  const flat = shown.map((o) => [o.pos[0], inside ? o.pos[2] : o.pos[2] * 0.6 - o.pos[1]]);
  const centre = inside ? [0, 0] : [0, 1].map((k) => (Math.min(...flat.map((p) => p[k])) + Math.max(...flat.map((p) => p[k]))) / 2);
  const reach = Math.max(1e-6, ...flat.map((p) => Math.hypot(p[0] - centre[0], p[1] - centre[1])));
  const high = Math.max(...shown.map((o) => o.pos[1]), 1e-6);
  return {
    title: inside ? planet!.label : objects.find((o) => o.kind === 'galaxy' && o.courseId === here.courseId)?.label ?? '',
    ring: inside, planet,
    dots: shown.map((o, i) => {
      // Pages that go on above the first round are drawn a little further in.
      const k = ((MID - 17) / reach) * (inside && high > o.size ? 1 - 0.42 * (o.pos[1] / high) : 1);
      return { id: o.id, x: MID + (flat[i][0] - centre[0]) * k, y: MID + (flat[i][1] - centre[1]) * k, name: o.label || 'Untitled', r: inside ? 3.2 : 4.4 };
    }),
  };
}

export function PlanetMap({ objects, currentId, engine, seen, onGo, awake, className }: {
  objects: SpaceObject[]; currentId: string | null; engine: React.MutableRefObject<SpaceEngine | null>;
  /** Pages already visited, shown brighter. */
  seen?: Set<string>;
  onGo?: (id: string) => void;
  /** False while nobody needs it: it stays a moment after a move and then goes. Always there when left out. */
  awake?: boolean; className?: string;
}) {
  const map = useMemo(() => mapOf(objects, currentId), [objects, currentId]);
  const wedge = useRef<SVGGElement>(null);
  const inside = !!map?.ring;
  const [shown, setShown] = useState(true);
  useEffect(() => {
    if (awake !== false) { setShown(true); return; }
    const t = window.setTimeout(() => setShown(false), 1600);
    return () => clearTimeout(t);
  }, [awake]);
  useEffect(() => {
    if (!inside) return;
    let raf = 0; let last = '';
    const step = () => {
      raf = requestAnimationFrame(step);
      const at = engine.current?.whereInside();
      if (!at || !wedge.current) return;
      const key = `${at.turn.toFixed(1)}|${at.x.toFixed(3)}|${at.z.toFixed(3)}`;
      if (key === last) return;
      last = key;
      const k = MID - 17;
      wedge.current.setAttribute('transform', `translate(${(MID + at.x * k).toFixed(2)} ${(MID + at.z * k).toFixed(2)}) rotate(${at.turn.toFixed(1)})`);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [inside, engine, map?.planet?.id]);
  if (!map) return null;
  const now = map.dots.findIndex((d) => d.id === currentId);
  return (
    <div data-planet-map="1" onMouseDown={(e) => e.preventDefault()} className={cn('select-none text-white transition-opacity duration-500', shown ? 'pointer-events-auto opacity-100' : 'pointer-events-none opacity-0', className)} style={{ width: SIZE }}>
      <svg width={SIZE} height={SIZE} viewBox={`0 0 ${SIZE} ${SIZE}`} role="group" aria-label={inside ? `Map of ${map.title || 'this planet'}` : 'Map of this course'} className="block drop-shadow-[0_6px_18px_rgb(0_0_0/0.35)]">
        <circle cx={MID} cy={MID} r={MID - 3} fill="rgb(8 14 28 / 0.62)" stroke="rgb(255 255 255 / 0.16)" />
        {inside && <circle cx={MID} cy={MID} r={MID - 17} fill="none" stroke="rgb(255 255 255 / 0.12)" />}
        {inside && (
          <g ref={wedge} transform={`translate(${MID} ${MID})`}>
            <defs><radialGradient id="map-view" cx="0" cy="0" r="46" gradientUnits="userSpaceOnUse"><stop offset="0" stopColor="#7dd3fc" stopOpacity="0.55" /><stop offset="1" stopColor="#7dd3fc" stopOpacity="0" /></radialGradient></defs>
            <path d="M0 0 L-31 -38 A49 49 0 0 1 31 -38 Z" fill="url(#map-view)" />
            <circle r="2.6" fill="#fff" />
          </g>
        )}
        <polyline points={map.dots.map((d) => `${d.x.toFixed(1)},${d.y.toFixed(1)}`).join(' ')} fill="none" stroke="rgb(255 255 255 / 0.20)" strokeWidth="1" strokeLinejoin="round" />
        {map.dots.map((d, i) => {
          const on = i === now;
          return (
            <g key={d.id} role={onGo ? 'button' : undefined} tabIndex={onGo ? 0 : undefined} aria-label={d.name} aria-current={on || undefined} onClick={onGo ? (e) => { e.stopPropagation(); onGo(d.id); } : undefined} onKeyDown={onGo ? (e) => { if (e.key === 'Enter') { e.stopPropagation(); onGo(d.id); } } : undefined} className={cn('outline-none', onGo && 'cursor-pointer [&:hover>circle:last-child]:fill-white')}>
              <title>{d.name}</title>
              <circle cx={d.x} cy={d.y} r="9" fill="transparent" />
              {on && <circle cx={d.x} cy={d.y} r={d.r + 4} fill="none" stroke="#7dd3fc" strokeWidth="1.5" />}
              <circle cx={d.x} cy={d.y} r={on ? d.r + 0.8 : d.r} fill={on ? '#7dd3fc' : seen?.has(d.id) ? 'rgb(255 255 255 / 0.85)' : 'rgb(255 255 255 / 0.42)'} />
            </g>
          );
        })}
      </svg>
      <p className="mx-auto mt-1.5 w-fit max-w-full truncate rounded-full bg-[rgb(8_14_28/0.62)] px-2.5 py-1 text-[11px] leading-tight text-white/90 empty:hidden">{now >= 0 && inside ? `${now + 1} of ${map.dots.length}` : ''}{now >= 0 && inside && map.title ? ' · ' : ''}{map.title}</p>
    </div>
  );
}
