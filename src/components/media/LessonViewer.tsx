/**
 * Shows a 3D lesson inside a sealed frame.
 *
 * The lesson runs its own code, so it is kept apart: `sandbox` without
 * `allow-same-origin` gives it an origin of its own, and the server adds the
 * matching policy (see src/server/lessonRouter.ts). The two sides only talk
 * through short messages, and every one from the lesson is checked here.
 *
 * While the drawing tools are open the lesson is frozen. The app cannot read
 * pixels out of a sealed frame, so the lesson hands over a photograph of
 * itself; it sits behind the frame, marked `data-capture-media`, where the
 * drawing exporter already looks.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, ExternalLink, Loader2, Maximize2, RotateCcw } from 'lucide-react';
import { signMediaUrl, storagePathFromUrl } from '@/lib/mediaUrl';

export interface LessonViewerProps {
  /** Signed media address of the lesson's .zip. */
  url: string;
  name: string;
  posterUrl?: string | null;
  /** The drawing tools are open: hold the lesson still. */
  frozen?: boolean;
  /** Not on screen yet: load, work everything out, then hold still until it is wanted. */
  waiting?: boolean;
  /** Presenting: hand on the keys that turn pages, so a clicker works inside a lesson. */
  turns?: boolean;
  className?: string;
  /** Called with a still of the lesson when it has no thumbnail yet. */
  onPoster?: (blob: Blob) => void;
}

const TURN_KEYS = new Set(['PageDown', 'PageUp', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Enter', ' ']);
const START_TIMEOUT_MS = 20_000;
const PING_EVERY_MS = 4_000;
const SILENT_AFTER_MS = 16_000;
const MAX_STORE_CHARS = 256 * 1024;

/** `/api/storage/media/object/<path>?token&exp` -> `/api/lesson/<key>/index.html` */
export function lessonAddress(signedUrl: string | null | undefined): string | null {
  const path = storagePathFromUrl(signedUrl);
  const query = signedUrl?.split('?')[1];
  if (!path || !query) return null;
  const q = new URLSearchParams(query);
  const token = q.get('token');
  const exp = q.get('exp');
  if (!token || !exp) return null;
  let bin = '';
  new TextEncoder().encode(path).forEach((b) => { bin += String.fromCharCode(b); });
  const encoded = btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `/api/lesson/${exp}.${token}.${encoded}/index.html`;
}

const storeKey = (path: string) => `inkd-lesson:${path}`;

function readStore(path: string | null): Record<string, string> {
  try {
    return path ? JSON.parse(localStorage.getItem(storeKey(path)) || '{}') : {};
  } catch {
    return {};
  }
}

export function LessonViewer({ url, name, posterUrl = null, frozen = false, waiting = false, turns = false, className, onPoster }: LessonViewerProps) {
  const boxRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLIFrameElement>(null);
  const path = storagePathFromUrl(url);
  const [src, setSrc] = useState<string | null>(null);
  const [run, setRun] = useState(0);
  const [phase, setPhase] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [problem, setProblem] = useState<string | null>(null);
  const [link, setLink] = useState<string | null>(null);
  const [still, setStill] = useState<string | null>(null);
  const [ownPoster, setOwnPoster] = useState<string | null>(null);
  const poster = posterUrl ?? ownPoster;
  const [stillState, setStillState] = useState<'none' | 'pending' | 'ready' | 'failed'>('none');
  const askRef = useRef(0);
  const wantRef = useRef<Map<number, 'still' | 'poster'>>(new Map());
  const heardRef = useRef(0);
  const frozenRef = useRef(frozen);
  const waitingRef = useRef(waiting);
  const turnsRef = useRef(turns);
  turnsRef.current = turns;
  const posterRef = useRef({ posterUrl, onPoster });
  useEffect(() => { posterRef.current = { posterUrl, onPoster }; }, [posterUrl, onPoster]);

  // One address per lesson: a refreshed link must not restart a running lesson.
  useEffect(() => {
    let live = true;
    setSrc(null);
    setPhase('loading');
    setProblem(null);
    setLink(null);
    const known = lessonAddress(url);
    if (known) setSrc(known);
    else {
      void signMediaUrl(path).then((signed) => {
        if (!live) return;
        const next = lessonAddress(signed);
        if (next) setSrc(next);
        else { setPhase('failed'); setProblem('This lesson could not be opened. The file may be missing.'); }
      });
    }
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, run]);

  const send = useCallback((message: Record<string, unknown>) => {
    frameRef.current?.contentWindow?.postMessage({ inkdHost: 1, ...message }, '*');
  }, []);

  const askPicture = useCallback((purpose: 'still' | 'poster') => {
    const id = ++askRef.current;
    wantRef.current.set(id, purpose);
    send({ type: 'snapshot', id });
    return id;
  }, [send]);

  const freeze = useCallback(() => {
    send({ type: 'freeze' });
    setStillState('pending');
    const id = askPicture('still');
    window.setTimeout(() => {
      if (wantRef.current.delete(id)) setStillState((s) => (s === 'pending' ? 'failed' : s));
    }, 8000);
  }, [askPicture, send]);

  useEffect(() => {
    if (frozenRef.current === frozen) return;
    frozenRef.current = frozen;
    if (frozen) {
      frameRef.current?.blur();
      if (document.fullscreenElement === frameRef.current) void document.exitFullscreen().catch(() => {});
      freeze();
    } else {
      wantRef.current.forEach((p, id) => { if (p === 'still') wantRef.current.delete(id); });
      setStillState('none');
      setStill(null);
      send({ type: 'resume' });
    }
  }, [frozen, freeze, send]);

  useEffect(() => {
    if (waitingRef.current === waiting) return;
    waitingRef.current = waiting;
    if (waiting) {
      frameRef.current?.blur();
      if (document.fullscreenElement === frameRef.current) void document.exitFullscreen().catch(() => {});
      send({ type: 'freeze' });
    } else if (!frozenRef.current) send({ type: 'resume' });
  }, [waiting, send]);

  useEffect(() => () => { if (still) URL.revokeObjectURL(still); }, [still]);
  useEffect(() => () => { if (ownPoster) URL.revokeObjectURL(ownPoster); }, [ownPoster]);

  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (!frameRef.current || e.source !== frameRef.current.contentWindow) return;
      const d = e.data as any;
      if (!d || d.inkdLesson !== 1) return;
      heardRef.current = Date.now();
      switch (d.type) {
        case 'hello':
          if (frozenRef.current) freeze();
          else if (waitingRef.current) send({ type: 'prepare' });
          break;
        case 'loaded':
          setPhase('ready');
          break;
        case 'settled': {
          setProblem(null);
          const p = posterRef.current;
          if (!p.posterUrl && !waitingRef.current) askPicture('poster');
          break;
        }
        case 'snapshot': {
          const purpose = wantRef.current.get(d.id);
          wantRef.current.delete(d.id);
          const ok = d.blob instanceof Blob && d.blob.type === 'image/png';
          if (purpose === 'poster' && ok) {
            setOwnPoster(URL.createObjectURL(d.blob));
            posterRef.current.onPoster?.(d.blob);
          }
          if (purpose === 'still') {
            setStillState(ok ? 'ready' : 'failed');
            if (ok) setStill(URL.createObjectURL(d.blob));
          }
          break;
        }
        case 'store': {
          if (!path || !d.store || typeof d.store !== 'object') break;
          try {
            const text = JSON.stringify(d.store);
            if (text.length <= MAX_STORE_CHARS) localStorage.setItem(storeKey(path), text);
          } catch { /* storage full: the lesson keeps working, only its settings are not kept */ }
          break;
        }
        case 'key': {
          // Esc hands the keyboard back to inKD; D opens the drawing tools.
          if (frozenRef.current || waitingRef.current) break;
          const box = boxRef.current;
          if (TURN_KEYS.has(d.key)) {
            if (turnsRef.current) box?.dispatchEvent(new KeyboardEvent('keydown', { key: d.key, shiftKey: d.shift === true, bubbles: true, cancelable: true }));
            break;
          }
          frameRef.current.blur();
          box?.focus({ preventScroll: true });
          if (d.key === 'd' || d.key === 'D') {
            box?.dispatchEvent(new KeyboardEvent('keydown', { key: d.key, code: 'KeyD', shiftKey: d.shift === true, bubbles: true }));
          }
          break;
        }
        case 'link':
          if (typeof d.url === 'string' && /^https?:\/\//i.test(d.url)) setLink(d.url.slice(0, 2000));
          break;
        case 'problem':
          console.warn('[lesson]', name, String(d.message).slice(0, 200));
          break;
        default:
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [askPicture, freeze, name, path, send]);

  // A lesson runs in a process of its own, so one that hangs cannot stop
  // inKD. Notice the silence and offer a way back.
  useEffect(() => {
    if (!src) return;
    const started = Date.now();
    heardRef.current = 0;
    const timer = window.setInterval(() => {
      if (document.visibilityState !== 'visible') { if (heardRef.current) heardRef.current = Date.now(); return; }
      send({ type: 'ping' });
      const heard = heardRef.current;
      if (!heard && Date.now() - started > START_TIMEOUT_MS) {
        setPhase('failed');
        setProblem('This lesson did not start.');
      } else if (heard && Date.now() - heard > SILENT_AFTER_MS) {
        setPhase('failed');
        setProblem('This lesson stopped responding. The rest of inKD is not affected.');
      }
    }, PING_EVERY_MS);
    return () => window.clearInterval(timer);
  }, [src, send]);

  // Settings are handed in through the frame's name, readable before any of
  // the lesson's own code runs.
  const frameName = useMemo(
    () => JSON.stringify({ store: readStore(path) }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [path, run, src],
  );

  const restart = () => { setStill(null); setStillState('none'); setRun((r) => r + 1); };

  return (
    <div ref={boxRef} tabIndex={-1} className={className} style={{ outline: 'none', overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
      <div className="relative flex-1 min-h-0" data-lesson-still={stillState}>
        {still && (
          <img src={still} alt={name} data-capture-media="1" className="absolute inset-0 h-full w-full" />
        )}
        {src && phase !== 'failed' && (
          <iframe
            key={`${src}#${run}`}
            ref={frameRef}
            name={frameName}
            src={src}
            title={name}
            sandbox="allow-scripts allow-pointer-lock"
            allow="fullscreen; clipboard-write"
            referrerPolicy="no-referrer"
            data-testid="lesson-frame"
            data-capture-ignore="1"
            className="absolute inset-0 h-full w-full"
            style={{ border: 'none', pointerEvents: frozen ? 'none' : undefined }}
          />
        )}
        {phase === 'loading' && (
          <div data-capture-ignore="1" className="absolute inset-0 flex items-center justify-center bg-neutral-900">
            {poster && <img src={poster} alt="" className="absolute inset-0 h-full w-full object-contain opacity-50" />}
            <span className="relative flex items-center gap-2 rounded-full bg-black/70 px-4 py-2 text-sm text-white">
              <Loader2 className="h-4 w-4 animate-spin" /> Opening lesson…
            </span>
          </div>
        )}
        {phase === 'failed' && (
          <div className="absolute inset-0 flex items-center justify-center bg-neutral-900">
            {poster && <img src={poster} alt={name} data-capture-media="1" className="absolute inset-0 h-full w-full object-contain" />}
            <div role="alert" data-capture-ignore="1" className="absolute bottom-4 flex items-center gap-3 rounded-lg bg-black/85 px-4 py-3 text-sm text-white">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
              <span>{problem}{poster ? ' Showing its picture instead.' : ''}</span>
              <button onClick={restart} className="rounded-md bg-white/15 px-3 py-1 hover:bg-white/25">Try again</button>
            </div>
          </div>
        )}
        {link && !frozen && (
          <div role="alertdialog" aria-label="Open a web link" data-capture-ignore="1" className="absolute inset-x-4 bottom-4 flex items-center gap-3 rounded-lg bg-black/90 px-4 py-3 text-sm text-white ring-1 ring-white/20">
            <ExternalLink className="h-4 w-4 shrink-0" />
            <span className="min-w-0 flex-1 break-all">Open in your browser (needs internet): {link}</span>
            <button onClick={() => { window.open(link, '_blank', 'noopener'); setLink(null); }} className="rounded-md bg-primary px-3 py-1 text-primary-foreground">Open</button>
            <button onClick={() => setLink(null)} className="rounded-md bg-white/15 px-3 py-1 hover:bg-white/25">Cancel</button>
          </div>
        )}
      </div>
      <div data-capture-ignore="1" className="flex h-9 shrink-0 items-center gap-2 bg-neutral-950 px-3 text-xs text-white/75">
        <span className="min-w-0 flex-1 truncate">
          {frozen
            ? 'Held still while you draw. It carries on when you close the drawing tools.'
            : 'Click inside to use it. Esc gives the keyboard back to inKD; D draws.'}
        </span>
        <button disabled={frozen} onClick={restart} className="flex items-center gap-1 rounded px-2 py-1 hover:bg-white/10 disabled:opacity-40">
          <RotateCcw className="h-3.5 w-3.5" /> Start again
        </button>
        <button disabled={frozen || phase !== 'ready'} onClick={() => { void frameRef.current?.requestFullscreen().catch(() => {}); }} className="flex items-center gap-1 rounded px-2 py-1 hover:bg-white/10 disabled:opacity-40">
          <Maximize2 className="h-3.5 w-3.5" /> Full screen
        </button>
      </div>
    </div>
  );
}
