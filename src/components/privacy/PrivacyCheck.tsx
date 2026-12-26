import { useEffect, useRef, useState } from 'react';
import { Check, Loader2, ShieldCheck } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { useMedia, type MediaItem } from '@/hooks/useMedia';
import { useLicense } from '@/contexts/LicenseContext';
import { useToastContext } from '@/hooks/useToast.tsx';
import { lookAtPictures, saveCovers, sayFine } from '@/lib/privacy/api';
import { LOOK_VERSION, canCover, coversOf, privacyOf, toCheck } from '@/lib/privacy/found';
import { CoverEditor } from './CoverEditor';
import { showAsIs, useAsk } from './checkFirst';

const presenting = () => !!document.querySelector('[data-presenting]');

/** Looks at new pictures in quiet moments, so that the answer is there before anybody presses Present. */
function useQuietLook() {
  const { mediaItems, patchMedia } = useMedia();
  const { canManageMedia } = useLicense();
  const off = useRef(false);
  const busy = useRef(false);
  const waiting = canManageMedia && mediaItems.some((m) => canCover(m) && (privacyOf(m)?.v ?? 0) < LOOK_VERSION);
  useEffect(() => {
    if (!waiting) return;
    let gone = false, t: ReturnType<typeof setTimeout>;
    const round = async () => {
      if (gone || off.current) return;
      if (busy.current || presenting() || document.hidden) { t = setTimeout(round, 5000); return; }
      busy.current = true;
      try {
        const { supported, looked, left } = await lookAtPictures();
        if (!supported) off.current = true;
        for (const { id, metadata } of looked) patchMedia(id, { metadata });
        if (!looked.length) off.current = true; // nothing here is ours to look at
        else if (left && !gone) t = setTimeout(round, 1500);
      } catch { off.current = true; } finally { busy.current = false; }
    };
    t = setTimeout(round, 4000);
    return () => { gone = true; clearTimeout(t); };
  }, [waiting, patchMedia]);
}

export function PrivacyCheck() {
  useQuietLook();
  const { ask, close } = useAsk();
  const { mediaItems, patchMedia } = useMedia();
  const { addToast } = useToastContext();
  const [editing, setEditing] = useState<MediaItem | null>(null);
  const [working, setWorking] = useState<string | null>(null);
  if (!ask) return null;

  const pictures = ask.ids.map((id) => mediaItems.find((m) => m.id === id)).filter((m): m is MediaItem => !!m);
  const open = pictures.filter(toCheck);
  const act = async (label: string, work: () => Promise<void>) => {
    setWorking(label);
    try { await work(); } catch (e: any) { addToast(e.message, 'error'); } finally { setWorking(null); }
  };
  const cover = async (m: MediaItem) => patchMedia(m.id, await saveCovers(m, privacyOf(m)!.found.map((f) => f.box)) as Partial<MediaItem>);
  const coverAll = () => act('all', async () => { for (const m of open) await cover(m); });
  const go = () => { showAsIs(open.map((m) => m.id)); close(); ask.go?.(); };

  return <>
    <Dialog open={!editing} onOpenChange={(o) => { if (!o && !working) close(); }}>
      <DialogContent className="max-w-3xl gap-5" aria-describedby="privacy-why">
        <DialogHeader>
          <DialogTitle>{open.length ? `${open.length === 1 ? 'One picture' : `${open.length} pictures`} may show who a patient is` : 'All pictures are checked'}</DialogTitle>
          <DialogDescription id="privacy-why">
            {open.length ? 'A name, a date or an open face was found. A cover hides it everywhere, and you can take it off again.' : 'Nothing else needs a look.'}
          </DialogDescription>
        </DialogHeader>
        <div className="-mx-1 grid max-h-[52vh] grid-cols-2 gap-3 overflow-y-auto p-1 sm:grid-cols-3">
          {pictures.map((m) => {
            const wait = toCheck(m);
            return (
              <div key={m.id} data-check={m.id} className="flex flex-col gap-2">
                <button type="button" disabled={!!working} onClick={() => setEditing(m)} title="Look closer" className="tap-press relative flex aspect-[4/3] items-center justify-center overflow-hidden squircle bg-slate-950">
                  <span className="relative block max-h-full max-w-full">
                    <img src={m.url} alt={m.display_name} className="block max-h-40 max-w-full" />
                    {wait && privacyOf(m)!.found.map(({ box: [x, y, w, h] }, i) => <span key={i} className="absolute rounded-[3px] ring-2 ring-amber-400" style={{ left: `${x * 100}%`, top: `${y * 100}%`, width: `${w * 100}%`, height: `${h * 100}%` }} />)}
                  </span>
                </button>
                {wait
                  ? <div className="flex gap-2">
                      <Button size="sm" variant="secondary" className="flex-1" disabled={!!working} onClick={() => act(m.id, () => cover(m))}>{working === m.id ? <Loader2 className="animate-spin" /> : 'Cover'}</Button>
                      <Button size="sm" variant="ghost" className="flex-1" disabled={!!working} onClick={() => act(m.id, async () => patchMedia(m.id, { metadata: (await sayFine(m.id)).metadata }))}>It's fine</Button>
                    </div>
                  : <p className="flex h-9 items-center justify-center gap-1.5 text-sm text-muted-foreground"><Check className="h-4 w-4 text-primary" />{coversOf(m).length ? 'Covered' : 'Fine as it is'}</p>}
              </div>
            );
          })}
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2">
          {open.length > 1 && <Button variant="secondary" className="mr-auto" disabled={!!working} onClick={coverAll}>{working === 'all' ? <Loader2 className="animate-spin" /> : <ShieldCheck />}Cover all</Button>}
          {ask.go
            ? <Button variant={open.length ? 'outline' : 'default'} disabled={!!working} onClick={go}>{open.length ? `${ask.action} as it is` : ask.action}</Button>
            : <Button variant={open.length ? 'outline' : 'default'} disabled={!!working} onClick={close}>Done</Button>}
        </div>
      </DialogContent>
    </Dialog>
    {editing && <CoverEditor media={editing} onDone={() => setEditing(null)} />}
  </>;
}
