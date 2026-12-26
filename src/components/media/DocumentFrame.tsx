import { WordDocumentPreview } from '@/components/media/WordDocumentPreview';
import { isWordName } from '@/lib/media/acceptedFiles';

/** A document opened while presenting: Word is converted here, a PDF uses the built-in reader. */
export function DocumentFrame({ url, title, fileName, className }: { url: string; title: string; fileName?: string | null; className?: string }) {
  if (isWordName(fileName)) return <WordDocumentPreview media={{ url, name: fileName }} />;
  return <iframe src={url} title={title} className={className} style={{ border: 'none' }} />;
}
