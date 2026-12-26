import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { saveAs } from 'file-saver';
import { Loader2 } from 'lucide-react';
import type { Course, Topic } from '@/hooks/useCourses';
import { useToastContext } from '@/hooks/useToast.tsx';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { PagePicture } from '@/components/space/PagePicture';
import { cn } from '@/lib/utils';

export type Sheet = 'lines' | 'notes' | 'pages';
const SHEETS: { id: Sheet; name: string; about: string; draw: string }[] = [
  { id: 'lines', name: 'Handout', about: 'Four pages a sheet, with lines to write on', draw: 'M6 5h11v6H6zM6 13h11v6H6zM6 21h11v6H6zM6 29h11v6H6zM20 6h10M20 10h10M20 14h10M20 18h10M20 22h10M20 26h10M20 30h10M20 34h10' },
  { id: 'notes', name: 'With your notes', about: 'One page a sheet, your notes below', draw: 'M6 6h24v14H6zM6 24h24M6 28h24M6 32h16' },
  { id: 'pages', name: 'Pages only', about: 'Every page across a whole sheet', draw: 'M3 9h30v20H3z' },
];
type Shell = { pdf?: (o: { landscape: boolean }) => Promise<Uint8Array | null> };

/** A course on paper: what the audience takes home. */
export function HandoutDialog({ course, onClose }: { course: Course | null; onClose: () => void }) {
  const { addToast } = useToastContext();
  const [sheet, setSheet] = useState<Sheet>('lines');
  const [answers, setAnswers] = useState(false);
  const [making, setMaking] = useState(false);
  const pages = (course?.topics ?? []).filter((t) => (t as any).status !== 'draft');
  const quiz = pages.some((t) => /inkd-quiz/.test(t.content ?? ''));

  const ready = async () => {
    try {
      const shell = (window as any).inkdShell as Shell | undefined;
      if (shell?.pdf) {
        const pdf = await shell.pdf({ landscape: sheet === 'pages' });
        if (!pdf) throw new Error();
        saveAs(new Blob([pdf as BlobPart], { type: 'application/pdf' }), `${(course!.title || 'Course').replace(/[\\/:*?"<>|]+/g, ' ').trim()}.pdf`);
        addToast('The handout is ready', 'success');
      } else window.print();
      onClose();
    } catch { addToast('The handout could not be made. Please try again.', 'error'); }
    setMaking(false);
  };
  return <>
    <Dialog open={!!course} onOpenChange={(o) => { if (!o && !making) onClose(); }}>
      <DialogContent className="max-w-xl gap-5">
        <DialogHeader>
          <DialogTitle>Handout as PDF</DialogTitle>
          <DialogDescription>{course?.title} · {pages.length} page{pages.length === 1 ? '' : 's'}</DialogDescription>
        </DialogHeader>
        <div role="radiogroup" aria-label="Kind of handout" className="grid grid-cols-3 gap-3">
          {SHEETS.map((s) => (
            <button key={s.id} type="button" role="radio" aria-checked={sheet === s.id} disabled={making} onClick={() => setSheet(s.id)}
              className={cn('tap-press flex flex-col items-center gap-2 squircle border p-3 text-center', sheet === s.id ? 'border-primary bg-primary/10' : 'border-border hover:bg-muted')}>
              <svg viewBox="0 0 36 39" className={cn('h-16', sheet === s.id ? 'text-primary' : 'text-muted-foreground')} fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" strokeLinecap="round" aria-hidden><rect x={s.id === 'pages' ? 0.7 : 2.7} y={s.id === 'pages' ? 6 : 1} width={s.id === 'pages' ? 34.6 : 30.6} height={s.id === 'pages' ? 26 : 37} rx="2.5" opacity="0.5" /><path d={s.draw} /></svg>
              <span className="text-sm font-medium">{s.name}</span>
              <span className="text-xs leading-snug text-muted-foreground">{s.about}</span>
            </button>
          ))}
        </div>
        {quiz && (
          <label className="flex items-center justify-between gap-3 text-sm">
            <span>Show the answers to questions</span>
            <Switch checked={answers} disabled={making} onCheckedChange={setAnswers} />
          </label>
        )}
        <div className="flex items-center justify-end gap-2">
          <Button variant="ghost" disabled={making} onClick={onClose}>Cancel</Button>
          <Button disabled={making || !pages.length} onClick={() => setMaking(true)} className="min-w-[8.5rem]">{making ? <><Loader2 className="animate-spin" />Preparing…</> : 'Save as PDF'}</Button>
        </div>
      </DialogContent>
    </Dialog>
    {making && course && <Sheets course={course} pages={pages} sheet={sheet} answers={answers} onReady={ready} />}
  </>;
}

/** The sheets themselves. They stand beside the screen and are what the printer sees. */
function Sheets({ course, pages, sheet, answers, onReady }: { course: Course; pages: Topic[]; sheet: Sheet; answers: boolean; onReady: () => void }) {
  const root = useRef<HTMLDivElement>(null);
  const told = useRef(onReady);
  told.current = onReady;
  useEffect(() => {
    let gone = false;
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
    void (async () => {
      await wait(900); // addresses of private pictures and page colours arrive
      const el = root.current;
      if (!el) return;
      const until = Date.now() + 25_000;
      const open = () => [...el.querySelectorAll('img')].some((i) => !i.complete) || [...el.querySelectorAll('video')].some((v) => v.readyState < 2 && !v.error);
      while (!gone && open() && Date.now() < until) await wait(150);
      await Promise.all([...el.querySelectorAll('img')].map((i) => i.decode?.().catch(() => {})));
      await document.fonts?.ready;
      await wait(250);
      if (!gone) told.current();
    })();
    return () => { gone = true; };
  }, []);
  const width = sheet === 'pages' ? 1046 : sheet === 'notes' ? 690 : 330;
  const card = (t: Topic) => <PagePicture topic={t} course={course} width={width} className="handout-page" />;
  const sheets: Topic[][] = [];
  const each = sheet === 'lines' ? 4 : 1;
  for (let i = 0; i < pages.length; i += each) sheets.push(pages.slice(i, i + each));
  return createPortal(
    <div id="handout" ref={root} aria-hidden data-answers={answers ? '1' : '0'} className={`handout-${sheet}`}>
      <style>{`@page { size: A4 ${sheet === 'pages' ? 'landscape' : 'portrait'}; margin: 0; }`}</style>
      {sheets.map((list, n) => (
        <section key={n} className="handout-sheet">
          {sheet !== 'pages' && <header><strong>{course.title}</strong><span>{n + 1} / {sheets.length}</span></header>}
          {list.map((t) => (
            <article key={t.id}>
              {card(t)}
              {sheet === 'lines' && <div className="handout-write">{Array.from({ length: 7 }, (_, i) => <i key={i} />)}</div>}
              {sheet === 'notes' && <div className="handout-said">{t.presenter_notes || ''}</div>}
            </article>
          ))}
        </section>
      ))}
    </div>, document.body);
}
