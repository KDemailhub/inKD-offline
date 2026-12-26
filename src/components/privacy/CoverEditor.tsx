import { useCallback, useEffect, useRef, useState, type PointerEvent as Press } from 'react';
import { createPortal } from 'react-dom';
import { Loader2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useMedia, type MediaItem } from '@/hooks/useMedia';
import { useToastContext } from '@/hooks/useToast.tsx';
import { useWindowKeys } from '@/hooks/useWindowKeys';
import { shouldIgnoreShortcut } from '@/lib/keyboard';
import { openOriginal, paintCovers, saveCovers } from '@/lib/privacy/api';
import { coversOf, privacyOf, toCheck, type Box } from '@/lib/privacy/found';

const SMALLEST = 0.008;
const within = (n: number, most = 1) => Math.min(most, Math.max(0, n));

type Drag = { kind: 'new' | 'move' | 'size'; at: number; x: number; y: number; from: Box; corner?: [number, number] };

/** Drag over a name or a face and it is covered: on pages, in the 3D space, in the podcast and in saved files. */
export function CoverEditor({ media, onDone }: { media: MediaItem; onDone: (saved: boolean) => void }) {
  const { patchMedia } = useMedia();
  const { addToast } = useToastContext();
  const before = useRef(coversOf(media));
  const [boxes, setBoxes] = useState<Box[]>(() => (before.current.length ? before.current : toCheck(media) ? privacyOf(media)!.found.map((f) => f.box) : []));
  const [picked, setPicked] = useState<number | null>(null);
  const [picture, setPicture] = useState<ImageBitmap | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const drag = useRef<Drag | null>(null);

  useEffect(() => {
    let mine: ImageBitmap | null = null, gone = false;
    openOriginal(media.id).then((p) => { if (gone) p.close(); else { mine = p; setPicture(p); } }, (e) => !gone && setProblem(e.message));
    return () => { gone = true; mine?.close(); };
  }, [media.id]);

  // What you see is what is saved: the same painting, only smaller.
  useEffect(() => {
    const c = canvas.current;
    if (!c || !picture) return;
    const k = Math.min(1, 1800 / Math.max(picture.width, picture.height));
    const [w, h] = [Math.round(picture.width * k), Math.round(picture.height * k)];
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    const g = c.getContext('2d')!;
    g.imageSmoothingQuality = 'high';
    g.drawImage(picture, 0, 0, w, h);
    paintCovers(g, picture, w, h, boxes);
  }, [picture, boxes]);

  const place = (e: Press) => {
    const r = canvas.current!.getBoundingClientRect();
    return [within((e.clientX - r.left) / r.width), within((e.clientY - r.top) / r.height)] as const;
  };
  const start = (e: Press, kind: Drag['kind'], at = boxes.length, corner?: [number, number]) => {
    if (busy || !picture || e.button) return;
    e.stopPropagation(); e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    (e.currentTarget as HTMLElement).focus?.({ preventScroll: true });
    const [x, y] = place(e);
    drag.current = { kind, at, x, y, from: boxes[at] ?? [x, y, 0, 0], corner };
    setPicked(kind === 'new' ? null : at);
  };
  const move = (e: Press) => {
    const d = drag.current;
    if (!d) return;
    const [x, y] = place(e);
    const [fx, fy, fw, fh] = d.from;
    let box: Box;
    if (d.kind === 'move') box = [within(fx + x - d.x, 1 - fw), within(fy + y - d.y, 1 - fh), fw, fh];
    else {
      const [ax, ay] = d.kind === 'new' ? [d.x, d.y] : [d.corner![0] ? fx : fx + fw, d.corner![1] ? fy : fy + fh];
      box = [Math.min(ax, x), Math.min(ay, y), Math.abs(x - ax), Math.abs(y - ay)];
    }
    setBoxes((all) => { const next = [...all]; next[d.at] = box; return next; });
  };
  const end = () => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    // A click without dragging is not a cover.
    setBoxes((all) => all.filter((b, i) => i !== d.at || (b[2] >= SMALLEST && b[3] >= SMALLEST)));
    if (d.kind === 'new') setPicked(d.at);
  };
  const remove = useCallback((i: number) => { setBoxes((all) => all.filter((_, n) => n !== i)); setPicked(null); }, []);

  useWindowKeys((e) => {
    e.stopImmediatePropagation();
    if (busy) return;
    if (e.key === 'Escape') { e.preventDefault(); onDone(false); }
    else if ((e.key === 'Delete' || e.key === 'Backspace') && picked !== null && !shouldIgnoreShortcut(e)) { e.preventDefault(); remove(picked); }
  }, true, true);

  const changed = JSON.stringify(boxes) !== JSON.stringify(before.current);
  const save = async () => {
    setBusy(true); setProblem(null);
    try {
      patchMedia(media.id, await saveCovers(media, boxes, picture ?? undefined) as Partial<MediaItem>);
      addToast(boxes.length ? 'Covered everywhere this picture is used' : 'The original picture is back', 'success');
      onDone(true);
    } catch (e: any) { setProblem(e.message); setBusy(false); }
  };

  return createPortal(
    <div role="dialog" aria-modal="true" aria-label="Cover names and faces" className="fixed inset-0 z-[10080] flex select-none flex-col bg-slate-950 text-white animate-in fade-in-0 duration-200" onClick={(e) => e.stopPropagation()}>
      <div className="flex items-center gap-4 px-5 py-3">
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-semibold">Cover names and faces</h2>
          <p className="truncate text-sm text-white/65">{boxes.length ? 'Drag a cover to move it, or its corner to resize it.' : 'Drag over anything that shows who the patient is.'}</p>
        </div>
        {boxes.length > 0 && <Button variant="ghost" className="text-white hover:bg-white/10 hover:text-white" disabled={busy} onClick={() => { setBoxes([]); setPicked(null); }}>Clear all</Button>}
        <Button variant="ghost" className="bg-white/10 text-white hover:bg-white/20 hover:text-white" disabled={busy} onClick={() => onDone(false)}>Cancel</Button>
        <Button disabled={busy || !changed || !picture} onClick={save} className="min-w-[6rem]">{busy ? <Loader2 className="animate-spin" /> : 'Save'}</Button>
      </div>
      {problem && <p role="alert" className="mx-5 mb-2 squircle-sm bg-red-500/20 px-4 py-2 text-sm">{problem}</p>}
      <div className="flex min-h-0 flex-1 items-center justify-center px-5 pb-5">
        {!picture && !problem && <Loader2 className="h-6 w-6 animate-spin text-white/60" />}
        {picture && (
          <div className="relative cursor-crosshair touch-none" style={{ aspectRatio: `${picture.width} / ${picture.height}`, width: `min(100%, calc((100dvh - 6.5rem) * ${picture.width / picture.height}))` }}
            onPointerDown={(e) => start(e, 'new')} onPointerMove={move} onPointerUp={end} onPointerCancel={end}>
            <canvas ref={canvas} className="h-full w-full rounded-lg" />
            {boxes.map(([x, y, w, h], i) => (
              <div key={i} tabIndex={0} role="group" aria-label={`Cover ${i + 1}`} data-cover={i}
                onPointerDown={(e) => start(e, 'move', i)} onPointerMove={move} onPointerUp={end} onPointerCancel={end} onFocus={() => setPicked(i)}
                className={`absolute cursor-move rounded-[24%/24%] outline outline-2 outline-offset-1 transition-[outline-color] ${picked === i ? 'z-10 outline-sky-400' : 'outline-white/60 hover:outline-white'}`}
                style={{ left: `${x * 100}%`, top: `${y * 100}%`, width: `${w * 100}%`, height: `${h * 100}%`, borderRadius: 6 }}>
                {picked === i && <>
                  {([[0, 0], [1, 0], [0, 1], [1, 1]] as [number, number][]).map((c) => (
                    <span key={c.join()} data-corner={c.join('')} onPointerDown={(e) => start(e, 'size', i, c)} onPointerMove={move} onPointerUp={end} onPointerCancel={end}
                      className={`absolute flex h-7 w-7 -translate-x-1/2 -translate-y-1/2 items-center justify-center ${c[0] === c[1] ? 'cursor-nwse-resize' : 'cursor-nesw-resize'}`} style={{ left: `${c[0] * 100}%`, top: `${c[1] * 100}%` }}>
                      <span className="h-3 w-3 rounded-full bg-white shadow ring-2 ring-sky-500" />
                    </span>
                  ))}
                  <button type="button" aria-label={`Remove cover ${i + 1}`} onPointerDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); remove(i); }}
                    className={`absolute left-1/2 flex h-8 w-8 -translate-x-1/2 items-center justify-center rounded-full bg-white text-slate-900 shadow-lg ${y > 0.08 ? '-top-11' : '-bottom-11'}`}><X className="h-4 w-4" /></button>
                </>}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>, document.body);
}
