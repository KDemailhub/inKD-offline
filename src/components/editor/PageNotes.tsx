/** What to say with this page. Shown only on the presenter's own screen. */
import { useEffect, useRef, useState } from 'react';
import { ChevronRight, NotebookPen } from 'lucide-react';

export function PageNotes({ pageId, value, canEdit, onSave }: { pageId: string; value: string; canEdit: boolean; onSave: (pageId: string, text: string) => Promise<unknown> }) {
  const [text, setText] = useState(value);
  const [open, setOpen] = useState(!!value);
  const kept = useRef(value);
  const latest = useRef({ text, onSave });
  latest.current = { text, onSave };
  const save = () => {
    const t = latest.current.text;
    if (t === kept.current) return;
    const before = kept.current;
    kept.current = t;
    // Not stored: the app's own "not saved" notice says so; the next change tries again.
    latest.current.onSave(pageId, t).catch(() => { kept.current = before; });
  };
  useEffect(() => {
    if (text === kept.current) return;
    const t = window.setTimeout(save, 700);
    return () => window.clearTimeout(t);
  }, [text]); // eslint-disable-line react-hooks/exhaustive-deps
  // Written somewhere else, such as on the presenter's screen.
  useEffect(() => { if (value !== kept.current && latest.current.text === kept.current) { kept.current = value; setText(value); } }, [value]);
  useEffect(() => () => save(), []); // eslint-disable-line react-hooks/exhaustive-deps
  if (!canEdit && !value) return null;
  return (
    <section className="mt-4 rounded-2xl border border-border/60 bg-muted/30">
      <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} className="flex min-h-11 w-full items-center gap-2 px-4 text-left text-sm font-medium">
        <ChevronRight className={`h-4 w-4 transition-transform ${open ? 'rotate-90' : ''}`} />
        <NotebookPen className="h-4 w-4 text-primary" />
        Presenter notes
        <span className="truncate font-normal text-muted-foreground">{open ? 'Only you see them, on the presenter screen' : text.trim().split('\n')[0] || 'What to say with this page'}</span>
      </button>
      {open && (
        <textarea
          aria-label="Presenter notes"
          value={text}
          readOnly={!canEdit}
          onChange={(e) => setText(e.target.value)}
          rows={Math.min(14, Math.max(4, text.split('\n').length + 1))}
          placeholder="What to say with this page…"
          className="block w-full resize-y rounded-b-2xl bg-transparent px-4 pb-4 pt-1 text-base leading-relaxed outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/40"
        />
      )}
    </section>
  );
}
