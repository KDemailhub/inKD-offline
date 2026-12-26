/** Shows a Word (.docx) file inside the app, converted on this laptop. */
import { useEffect, useState } from 'react';
import DOMPurify from 'dompurify';
import { Loader2 } from 'lucide-react';
import { fetchMediaBlob } from '@/lib/mediaBytes';

type State = { kind: 'loading' } | { kind: 'ready'; html: string } | { kind: 'error'; message: string };

export function WordDocumentPreview({ media }: { media: any }) {
  const [state, setState] = useState<State>({ kind: 'loading' });

  useEffect(() => {
    let cancelled = false;
    setState({ kind: 'loading' });
    (async () => {
      try {
        if (!/\.docx$/i.test(media.name || '')) {
          throw new Error('Older .doc files cannot be previewed. Download the file to open it in Word.');
        }
        const [{ default: mammoth }, blob] = await Promise.all([import('mammoth'), fetchMediaBlob(media)]);
        const { value } = await mammoth.convertToHtml({ arrayBuffer: await blob.arrayBuffer() });
        if (!cancelled) setState({ kind: 'ready', html: DOMPurify.sanitize(value) });
      } catch (err: any) {
        if (!cancelled) setState({ kind: 'error', message: err?.message || 'This document could not be previewed.' });
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [media.url, media.name]);

  return (
    <div className="w-[80vw] h-[78vh] rounded-lg bg-white text-slate-900 overflow-y-auto">
      {state.kind === 'loading' && (
        <div className="h-full flex items-center justify-center">
          <Loader2 className="h-6 w-6 animate-spin text-slate-500" />
        </div>
      )}
      {state.kind === 'error' && (
        <div className="h-full flex items-center justify-center p-8 text-center text-slate-600">{state.message}</div>
      )}
      {state.kind === 'ready' && (
        <div className="prose prose-slate max-w-3xl mx-auto px-8 py-10" dangerouslySetInnerHTML={{ __html: state.html }} />
      )}
    </div>
  );
}
