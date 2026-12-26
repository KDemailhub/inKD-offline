/**
 * StagePlacementLayer — Prezi/PowerPoint style free placement for topic
 * content. Items (text blocks and images/GIFs) are dragged and resized inside
 * a 16:9 stage; positions are stored in percentages directly inside the topic
 * HTML as:
 *
 *   <div class="inkd-stage">
 *     <div class="inkd-stage-item" style="left:6%;top:8%;width:50%;height:30%;z-index:1">…</div>
 *   </div>
 *
 * Because the geometry lives in the HTML itself, Presenter, Cinematic, Podcast
 * and the offline export render it unchanged — they already output sanitized
 * topic HTML, and `.inkd-stage` styling ships in the global stylesheet.
 */
import { createPortal } from 'react-dom';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Image as ImageIcon, Loader2, Plus, Trash2, ChevronUp, ChevronDown } from 'lucide-react';
import { sanitizeHtml } from '@/lib/sanitizeHtml';
import { cn } from '@/lib/utils';
import { STAGE_BASE_H, STAGE_BASE_W } from '@/components/presentation/StageSlide';
import { shouldIgnoreShortcut } from '@/lib/keyboard';
import { EMPTY_PIXEL, useHtmlMediaResolver, useSignedUrls } from '@/hooks/useSignedMediaUrl';
import { applyStageLayout, snapStageMove, STAGE_LAYOUTS, type StageLayout } from '@/lib/stageAuthoring';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';


export interface StageItem {
  id: string;
  type: 'text' | 'image';
  /** Inner HTML for text items, image src for image items. */
  html: string;
  alt?: string;
  /** Image items that stand for a library item carry its id here. */
  cls?: string;
  x: number; y: number; w: number; h: number; z: number;
  /**
   * Text size for this box, as a multiple of the stage's own text size.
   * Stored as an inline `font-size:Xem` on the item, so Presenter, Canvas,
   * Podcast and the offline viewer inherit it with no extra code.
   */
  fs?: number;
}

const uid = () => `s${Math.random().toString(36).slice(2, 9)}`;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const num = (raw: string | null, fallback: number) => {
  const v = parseFloat(raw || '');
  return Number.isFinite(v) ? v : fallback;
};

export function isStageHtml(html: string) {
  return /class="[^"]*inkd-stage[^"]*"/.test(html || '');
}

/** Parse topic HTML into stage items. Non-stage HTML becomes one text item. */
export function parseStage(html: string): StageItem[] {
  const doc = new DOMParser().parseFromString(sanitizeHtml(html || ''), 'text/html');
  const stage = doc.querySelector('.inkd-stage');
  if (!stage) {
    // Flowing text becoming free placement must not lose or clip anything.
    // Picture-only blocks become their own movable items; every remaining
    // block stays together in one full-height text item.
    const body = doc.body;
    const blocks = Array.from(body.children) as HTMLElement[];
    const images: Array<{ src: string; alt: string; cls?: string }> = [];
    const textParts: string[] = [];
    blocks.forEach((el) => {
      const img = el.matches('img') ? (el as HTMLImageElement) : el.matches('.inkd-compare') ? null : el.querySelector('img');
      if (img && !(el.textContent || '').trim()) {
        images.push({ src: img.getAttribute('src') || '', alt: img.getAttribute('alt') || '', cls: img.className || undefined });
        return;
      }
      textParts.push(el.outerHTML);
    });
    const textHtml = (textParts.join('') || (blocks.length ? '' : body.innerHTML || '')).trim();
    const hasText = !!textHtml.replace(/<[^>]*>/g, '').trim() || images.length === 0;
    const items: StageItem[] = [];
    let z = 1;
    if (hasText) {
      items.push({
        id: uid(),
        type: 'text',
        html: textHtml || '<p>New text</p>',
        x: 5, y: 6, w: images.length ? 50 : 90, h: 88, z: z++,
      });
    }
    images.forEach((im, i) => {
      const col = hasText ? 0 : i % 2;
      const row = hasText ? i : Math.floor(i / 2);
      items.push({
        id: uid(),
        type: 'image',
        html: im.src,
        alt: im.alt,
        cls: im.cls,
        x: hasText ? 58 : 6 + col * 46,
        y: clamp(6 + row * 30, 0, 70),
        w: hasText ? 37 : 42,
        h: 28,
        z: z++,
      });
    });
    return items;
  }
  return Array.from(stage.querySelectorAll<HTMLElement>('.inkd-stage-item')).map((el, i) => {
    const img = el.querySelector('.inkd-compare') ? null : el.querySelector('img');
    const fsRaw = el.style.fontSize;
    const fs = fsRaw.endsWith('em') ? num(fsRaw.replace('em', ''), 1) : undefined;
    return {
      id: uid(),
      type: img ? 'image' : 'text',
      html: img ? img.getAttribute('src') || '' : el.innerHTML,
      alt: img?.getAttribute('alt') || '',
      ...(img?.className ? { cls: img.className } : {}),
      x: num(el.style.left, 5),
      y: num(el.style.top, 5),
      w: num(el.style.width, 40),
      h: num(el.style.height, 25),
      z: Number(el.style.zIndex) || i + 1,
      fs,
    };
  });
}

/** Serialize stage items back into topic HTML. */
export function serializeStage(items: StageItem[]): string {
  const body = items
    .map((it) => {
      const fs = it.type === 'text' && it.fs && Math.abs(it.fs - 1) > 0.001 ? `;font-size:${it.fs.toFixed(2)}em` : '';
      const style = `left:${it.x.toFixed(2)}%;top:${it.y.toFixed(2)}%;width:${it.w.toFixed(2)}%;height:${it.h.toFixed(2)}%;z-index:${it.z}${fs}`;
      const inner =
        it.type === 'image'
          ? `<img${it.cls ? ` class="${it.cls}"` : ''} src="${it.html}" alt="${(it.alt || '').replace(/"/g, '&quot;')}" style="width:100%;height:100%;object-fit:contain;display:block" />`
          : it.html;
      return `<div class="inkd-stage-item" style="${style}">${inner}</div>`;
    })
    .join('');
  return `<div class="inkd-stage">${body}</div>`;
}

interface Props {
  content: string;
  onChange: (html: string) => void;
  disabled?: boolean;
  /** Uploads a dropped/picked file and resolves to a public URL. */
  onUploadImage?: (file: File) => Promise<string | null>;
  /** Opens the media library picker and resolves to a picked image, if any. */
  onPickFromLibrary?: () => Promise<{ url: string; alt?: string } | null>;
  /** Something dropped on the page, from the library or this computer. Resolves false when it was not for the page. */
  onDropHere?: (data: DataTransfer, at: { x: number; y: number }) => boolean;
  /** The page itself, elsewhere on screen: it is edited there and only the tools stay here. */
  host?: HTMLElement | null;
}

export function StagePlacementLayer({ content, onChange, disabled, onUploadImage, onPickFromLibrary, onDropHere, host }: Props) {
  const stageRef = useRef<HTMLDivElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  // The stage always lays out at 1600×900 and is scaled to fit, so the editor
  // wraps text exactly like Presenter / Podcast / the offline viewer.
  const [stageScale, setStageScale] = useState(0);
  useLayoutEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    const measure = () => {
      const r = el.getBoundingClientRect();
      if (r.width > 0) setStageScale(r.width / STAGE_BASE_W);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    window.addEventListener('resize', measure);
    return () => { ro.disconnect(); window.removeEventListener('resize', measure); };
  }, [host]);
  const fileRef = useRef<HTMLInputElement>(null);

  const [items, setItems] = useState<StageItem[]>(() => parseStage(content));
  const [selected, setSelected] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [snap, setSnap] = useState<{ v: number | null; h: number | null }>({ v: null, h: null });
  const [snapEnabled, setSnapEnabled] = useState(true);
  const [showGrid, setShowGrid] = useState(false);
  const [activeLayout, setActiveLayout] = useState<StageLayout>(() => parseStage(content).length ? 'blank' : 'comparison');
  const emitRef = useRef(onChange);
  emitRef.current = onChange;
  const hydratedRef = useRef(content);

  // Placed pictures are stored as stable addresses; show them through
  // short-lived viewing links so private files still display.
  const imageAddresses = useMemo(
    () => items.filter((it) => it.type === 'image').map((it) => it.html),
    [items],
  );
  const resolveImage = useSignedUrls(imageAddresses);
  const resolveText = useHtmlMediaResolver(useMemo(() => items.filter((it) => it.type === 'text').map((it) => it.html), [items]));

  // Re-hydrate when the topic changes underneath us (topic switch / restore).
  useEffect(() => {
    if (content !== hydratedRef.current) {
      hydratedRef.current = content;
      setItems(parseStage(content));
      setActiveLayout(parseStage(content).length ? 'blank' : 'comparison');
    }
  }, [content]);

  const commit = useCallback((next: StageItem[]) => {
    setItems(next);
    const html = serializeStage(next);
    hydratedRef.current = html;
    emitRef.current(html);
  }, []);

  const maxZ = useMemo(() => items.reduce((m, i) => Math.max(m, i.z), 0), [items]);

  const startDrag = (e: React.PointerEvent, item: StageItem, mode: 'move' | 'resize') => {
    if (disabled || editingId === item.id) return;
    e.preventDefault();
    e.stopPropagation();
    setSelected(item.id);
    const stage = stageRef.current;
    if (!stage) return;
    const rect = stage.getBoundingClientRect();
    const startX = e.clientX;
    const startY = e.clientY;
    const base = { ...item };
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);

    const onMove = (ev: PointerEvent) => {
      const dx = ((ev.clientX - startX) / rect.width) * 100;
      const dy = ((ev.clientY - startY) / rect.height) * 100;
      setItems((prev) =>
        prev.map((it) => {
          if (it.id !== item.id) return it;
          if (mode === 'move') {
            const position = snapStageMove(base, base.x + dx, base.y + dy, prev, snapEnabled && !ev.altKey);
            setSnap({ v: position.v, h: position.h });
            return { ...it, x: position.x, y: position.y };
          }
          // Pictures keep their shape while resizing (hold Alt to stretch),
          // so a corner drag can never squash a photo out of proportion.
          if (base.type === 'image' && !ev.altKey && base.w > 0 && base.h > 0) {
            const shape = base.h / base.w;
            let w = clamp(base.w + dx, 5, 100 - base.x);
            let h = w * shape;
            if (h > 100 - base.y) {
              h = 100 - base.y;
              w = h / shape;
            }
            if (h < 5) { h = 5; w = h / shape; }
            return { ...it, w, h };
          }
          const w = clamp(base.w + dx, 5, 100 - base.x);
          const h = clamp(base.h + dy, 5, 100 - base.y);
          return { ...it, w, h };
        })
      );
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      setSnap({ v: null, h: null });
      setItems((prev) => { commit(prev); return prev; });
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const addText = () => {
    const item: StageItem = {
      id: uid(), type: 'text', html: '<p>New text</p>',
      x: 10, y: 10, w: 40, h: 20, z: maxZ + 1,
    };
    commit(applyStageLayout([...items, item], activeLayout));
    setSelected(item.id);
  };

  /** Double-click on free page: write right there. */
  const writeHere = (x: number, y: number) => {
    const w = 40;
    const item: StageItem = { id: uid(), type: 'text', html: '<p><br></p>', x: Math.max(0, Math.min(100 - w, x - 1)), y: Math.max(0, Math.min(90, y - 4)), w, h: 10, z: maxZ + 1 };
    setItems([...items, item]);
    setSelected(item.id);
    setEditingId(item.id);
  };

  // Text that is being written has the cursor in it, at the end.
  useEffect(() => {
    if (!editingId) return;
    const el = stageRef.current?.querySelector<HTMLElement>(`[data-write="${editingId}"]`);
    if (!el) return;
    el.focus();
    if (el.contains(document.activeElement)) {
      const range = document.createRange();
      range.selectNodeContents(el);
      range.collapse(false);
      const sel = window.getSelection();
      sel?.removeAllRanges();
      sel?.addRange(range);
    }
  }, [editingId]);

  // Leaving the text by hand saves it; switching it off first would lose the last words.
  const stopWriting = () => {
    const el = document.activeElement as HTMLElement | null;
    if (el?.dataset.write && stageRef.current?.contains(el)) el.blur(); else setEditingId(null);
  };

  /** Done writing: empty boxes go, and a box always shows all of its text. */
  const finishText = (it: StageItem, el: HTMLElement) => {
    const html = sanitizeHtml(el.innerHTML);
    setEditingId(null);
    if (!el.innerText.trim() && !/<img/i.test(html)) { commit(items.filter((x) => x.id !== it.id)); setSelected(null); return; }
    const box = el.parentElement!;
    const need = ((el.scrollHeight + box.offsetHeight - el.clientHeight) / STAGE_BASE_H) * 100;
    const h = el.scrollHeight > el.clientHeight + 1 ? Math.min(100, need) : Math.max(it.h, (box.offsetHeight / STAGE_BASE_H) * 100);
    commit(items.map((x) => (x.id === it.id ? { ...x, html, h, y: Math.min(x.y, 100 - h) } : x)));
  };

  /** Place an image on the stage, sized to its natural aspect ratio. */
  const addImageFromUrl = async (url: string, alt?: string) => {
    const ratio = await new Promise<number>((resolve) => {
      const img = new window.Image();
      img.onload = () => resolve(img.naturalWidth && img.naturalHeight ? img.naturalWidth / img.naturalHeight : 1);
      img.onerror = () => resolve(1);
      img.src = url;
    });
    const w = 40;
    // Stage is 16:9, so a square image occupies 16/9x more height than width.
    const h = clamp((w / ratio) * (STAGE_BASE_W / STAGE_BASE_H), 8, 80);
    const item: StageItem = {
      id: uid(), type: 'image', html: url, alt: alt || 'Image',
      x: 15, y: 15, w, h, z: maxZ + 1,
    };
    commit(applyStageLayout([...items, item], activeLayout));
    setSelected(item.id);
  };

  const pickFromLibrary = async () => {
    if (!onPickFromLibrary) return;
    const picked = await onPickFromLibrary();
    if (picked?.url) await addImageFromUrl(picked.url, picked.alt);
  };

  const addImageFromFile = async (file: File) => {
    if (!onUploadImage) return;
    setUploading(true);
    try {
      const url = await onUploadImage(file);
      if (!url) return;
      const item: StageItem = {
        id: uid(), type: 'image', html: url, alt: file.name,
        x: 15, y: 15, w: 40, h: 40, z: maxZ + 1,
      };
      commit(applyStageLayout([...items, item], activeLayout));
      setSelected(item.id);
    } finally {
      setUploading(false);
    }
  };

  const removeSelected = () => {
    if (!selected) return;
    commit(items.filter((i) => i.id !== selected));
    setSelected(null);
  };

  const bump = (dir: 1 | -1) => {
    if (!selected) return;
    commit(items.map((i) => (i.id === selected ? { ...i, z: Math.max(1, i.z + dir) } : i)));
  };

  const selectedItem = items.find((i) => i.id === selected) || null;

  /** Grow / shrink the selected text box, relative to the slide's own size. */
  const resizeText = (dir: 1 | -1) => {
    if (!selectedItem || selectedItem.type !== 'text') return;
    const next = clamp(Number(((selectedItem.fs ?? 1) + dir * 0.1).toFixed(2)), 0.5, 2.5);
    commit(items.map((i) => (i.id === selectedItem.id ? { ...i, fs: next } : i)));
  };

  // Keyboard nudge / delete while an item is selected and not being typed in.
  useEffect(() => {
    if (!selected || editingId || disabled) return;
    const onKey = (e: KeyboardEvent) => {
      if (shouldIgnoreShortcut(e)) return;
      if (e.key === 'Escape') { setSelected(null); return; }
      const step = e.shiftKey ? 5 : 1;
      const map: Record<string, [number, number]> = {
        ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step],
      };
      if (map[e.key]) {
        e.preventDefault();
        const [dx, dy] = map[e.key];
        commit(items.map((i) => (i.id === selected
          ? { ...i, x: clamp(i.x + dx, 0, 100 - i.w), y: clamp(i.y + dy, 0, 100 - i.h) }
          : i)));
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        removeSelected();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const place = (page: JSX.Element) => (host ? createPortal(page, host) : page);
  return (
    <div className="space-y-2">
      {!disabled && (
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button type="button" className="min-h-[44px] inline-flex items-center gap-1 px-3 rounded-md border border-primary/40 bg-primary/10 text-primary">
                Quick layout <ChevronDown className="h-3.5 w-3.5" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              {STAGE_LAYOUTS.map(layout => (
                <DropdownMenuItem key={layout.id} disabled={layout.id === 'blank' && items.length > 0}
                  onSelect={() => { setActiveLayout(layout.id); commit(applyStageLayout(items, layout.id)); setSelected(null); setEditingId(null); }}>
                  {layout.label}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
          <button type="button" aria-pressed={snapEnabled} onClick={() => setSnapEnabled(v => !v)}
            className={cn('min-h-[44px] px-3 rounded-md border border-border/60', snapEnabled ? 'bg-primary/10 text-primary' : 'bg-muted/60')}>
            Snap {snapEnabled ? 'on' : 'off'}
          </button>
          <button type="button" aria-pressed={showGrid} onClick={() => setShowGrid(v => !v)}
            className={cn('min-h-[44px] px-3 rounded-md border border-border/60', showGrid ? 'bg-primary/10 text-primary' : 'bg-muted/60')}>
            Grid
          </button>
          {editingId && (
            <span className="inline-flex items-center gap-1 rounded-md border border-primary/40 bg-primary/5 p-1" onMouseDown={(e) => e.preventDefault()}>
              {([['Title', 'formatBlock', '<h1>'], ['Heading', 'formatBlock', '<h2>'], ['Text', 'formatBlock', '<p>'], ['B', 'bold', ''], ['I', 'italic', ''], ['• List', 'insertUnorderedList', '']] as const).map(([label, cmd, v]) => (
                <button key={label} type="button" onClick={() => document.execCommand(cmd, false, v)} className={cn('min-h-[30px] rounded px-2 hover:bg-muted', label === 'B' && 'font-bold', label === 'I' && 'italic')}>{label}</button>
              ))}
              {['#0f172a', '#ffffff', '#0e7490', '#b45309', '#b91c1c', '#15803d'].map((c) => (
                <button key={c} type="button" aria-label={`Text colour ${c}`} onClick={() => document.execCommand('foreColor', false, c)} className="h-5 w-5 rounded-full border border-border" style={{ background: c }} />
              ))}
            </span>
          )}
          <button type="button" onClick={addText}
            className="inline-flex items-center gap-1 px-2 py-1.5 rounded-md border border-border/60 bg-muted/60 hover:bg-muted transition-colors">
            <Plus className="h-3.5 w-3.5" /> Text box
          </button>
          <button type="button" onClick={() => fileRef.current?.click()} disabled={uploading}
            className="inline-flex items-center gap-1 px-2 py-1.5 rounded-md border border-border/60 bg-muted/60 hover:bg-muted transition-colors disabled:opacity-50">
            {uploading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ImageIcon className="h-3.5 w-3.5" />}
            Upload image / GIF
          </button>
          {onPickFromLibrary && (
            <button type="button" onClick={pickFromLibrary}
              className="inline-flex items-center gap-1 px-2 py-1.5 rounded-md border border-border/60 bg-muted/60 hover:bg-muted transition-colors">
              <ImageIcon className="h-3.5 w-3.5" /> From library
            </button>
          )}
          <span className="mx-1 h-4 w-px bg-border" />
          <button type="button" onClick={() => bump(1)} disabled={!selected}
            className="inline-flex items-center gap-1 px-2 py-1.5 rounded-md border border-border/60 bg-muted/60 hover:bg-muted disabled:opacity-40">
            <ChevronUp className="h-3.5 w-3.5" /> Forward
          </button>
          <button type="button" onClick={() => bump(-1)} disabled={!selected}
            className="inline-flex items-center gap-1 px-2 py-1.5 rounded-md border border-border/60 bg-muted/60 hover:bg-muted disabled:opacity-40">
            <ChevronDown className="h-3.5 w-3.5" /> Backward
          </button>
          <button type="button" onClick={removeSelected} disabled={!selected}
            className="inline-flex items-center gap-1 px-2 py-1.5 rounded-md border border-destructive/40 text-destructive hover:bg-destructive/10 disabled:opacity-40">
            <Trash2 className="h-3.5 w-3.5" /> Remove
          </button>
          {selectedItem?.type === 'text' && (
            <>
              <span className="mx-1 h-4 w-px bg-border" />
              <button type="button" aria-label="Smaller text" onClick={() => resizeText(-1)}
                className="px-2 py-1.5 rounded-md border border-border/60 bg-muted/60 hover:bg-muted text-[11px]">
                A−
              </button>
              <button type="button" aria-label="Bigger text" onClick={() => resizeText(1)}
                className="px-2 py-1.5 rounded-md border border-border/60 bg-muted/60 hover:bg-muted text-sm">
                A+
              </button>
              <span className="text-muted-foreground tabular-nums">
                {Math.round((selectedItem.fs ?? 1) * 100)}%
              </span>
            </>
          )}
          <span className="text-muted-foreground ml-1">
            {host ? 'Work on the page itself. Double-click anywhere to write, drag to move, pull the corner to resize.' : 'Drag to move · corner to resize (pictures keep their shape) · double-click text to edit · Alt frees snapping and shape'}
          </span>
          <input
            ref={fileRef}
            type="file"
            accept="image/*,image/gif"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) addImageFromFile(f);
              e.target.value = '';
            }}
          />
        </div>
      )}

      {place(<div
        ref={hostRef}
        className={cn('relative w-full overflow-hidden', !host && 'rounded-lg border border-border/60')}
        style={{ aspectRatio: `${STAGE_BASE_W} / ${STAGE_BASE_H}` }}
      >
      <div
        ref={stageRef}
        className="inkd-stage absolute left-0 top-0 origin-top-left overflow-hidden"
        style={{
          // The shared saved-slide CSS must not constrain this fixed-size
          // authoring surface before its one uniform scale is applied.
          position: 'absolute',
          width: STAGE_BASE_W,
          height: STAGE_BASE_H,
          maxWidth: 'none',
          aspectRatio: 'auto',
          transform: `scale(${stageScale || 0.0001})`,
          visibility: stageScale ? 'visible' : 'hidden',
        }}

        onPointerDown={() => { stopWriting(); setSelected(null); }}
        onDoubleClick={(e) => {
          if (disabled || e.target !== e.currentTarget) return;
          const r = e.currentTarget.getBoundingClientRect();
          writeHere(((e.clientX - r.left) / r.width) * 100, ((e.clientY - r.top) / r.height) * 100);
        }}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          const r = e.currentTarget.getBoundingClientRect();
          if (!disabled && onDropHere?.(e.dataTransfer, { x: ((e.clientX - r.left) / r.width) * 100, y: ((e.clientY - r.top) / r.height) * 100 })) return;
          const f = e.dataTransfer.files?.[0];
          if (f && f.type.startsWith('image/')) addImageFromFile(f);
        }}
      >

        {/* Snap guides */}
        {showGrid && !disabled && <div aria-hidden className="pointer-events-none absolute inset-0"
          style={{ backgroundImage: 'linear-gradient(to right, hsl(var(--primary) / 0.12) 1px, transparent 1px), linear-gradient(to bottom, hsl(var(--primary) / 0.12) 1px, transparent 1px)', backgroundSize: '5% 5%' }} />}
        {snap.v !== null && <div aria-hidden className="pointer-events-none absolute top-0 bottom-0 w-px bg-primary/80" style={{ left: `${snap.v}%`, zIndex: maxZ + 1 }} />}
        {snap.h !== null && <div aria-hidden className="pointer-events-none absolute left-0 right-0 h-px bg-primary/80" style={{ top: `${snap.h}%`, zIndex: maxZ + 1 }} />}

        {items.map((it) => {
          const isSel = selected === it.id;
          return (
            <div
              key={it.id}
              className={cn(
                'inkd-stage-item absolute group rounded-sm',
                isSel ? 'outline outline-2 outline-primary' : 'outline outline-1 outline-transparent hover:outline-primary/40',
                editingId === it.id ? 'cursor-text' : 'cursor-move'
              )}

              style={{
                left: `${it.x}%`, top: `${it.y}%`, width: `${it.w}%`, height: `${it.h}%`, zIndex: it.z, touchAction: editingId === it.id ? 'auto' : 'none',
                ...(it.type === 'text' && it.fs ? { fontSize: `${it.fs}em` } : {}),
              }}
              onPointerDown={(e) => startDrag(e, it, 'move')}
              onDoubleClick={() => it.type === 'text' && !disabled && setEditingId(it.id)}
            >
              {it.type === 'image' ? (
                <img
                  src={resolveImage(it.html) ?? EMPTY_PIXEL}
                  alt={it.alt || ''}
                  draggable={false}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-contain pointer-events-none select-none"
                  onError={(e) => { (e.currentTarget as HTMLImageElement).style.opacity = '0.3'; }}
                />
              ) : (
                <div
                  className="h-full w-full overflow-auto focus:outline-none"

                  data-write={it.id}
                  contentEditable={editingId === it.id && !disabled}
                  suppressContentEditableWarning
                  dangerouslySetInnerHTML={{ __html: resolveText(sanitizeHtml(it.html)) }}
                  onBlur={(e) => finishText(it, e.currentTarget)}
                  onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); stopWriting(); } }}
                  onInput={(e) => {
                    // The box grows with what is written.
                    const el = e.currentTarget;
                    const box = el.parentElement!;
                    if (el.scrollHeight > el.clientHeight + 1) box.style.height = `${Math.min(100 - it.y, ((el.scrollHeight + box.offsetHeight - el.clientHeight) / STAGE_BASE_H) * 100)}%`;
                  }}
                  onPointerDown={(e) => { if (editingId === it.id) e.stopPropagation(); }}
                />
              )}

              {isSel && !disabled && (
                <div
                  className="absolute -bottom-1.5 -right-1.5 h-4 w-4 rounded-sm border-2 border-primary bg-background cursor-nwse-resize"
                  onPointerDown={(e) => startDrag(e, it, 'resize')}
                />
              )}
            </div>
          );
        })}

        {items.length === 0 && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-[0.8em] text-muted-foreground">
            Double-click to write, or drop pictures, films, sound and 3D here
          </div>
        )}

      </div>
        {/* Stage frame guide — everything here is exactly what a presenter screen shows */}
        {!host && <div className="pointer-events-none absolute inset-0 rounded-lg border-2 border-primary/30" />}
      </div>)}

      {!host && <p className="text-[11px] text-muted-foreground">
        Free placement stage — this is a full 16:9 presenter screen. Nothing scrolls here; content outside the frame is clipped.
      </p>}
    </div>
  );
}
