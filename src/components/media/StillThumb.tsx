import { Box, FileText, Music } from 'lucide-react';
import { cn } from '@/lib/utils';
import { isWordName } from '@/lib/media/acceptedFiles';

/** Thumbnail for files without a picture of their own: sound and documents. */
export function FileThumb({ item, className }: { item: { type: string; name?: string | null }; className?: string }) {
  const sound = item.type === 'audio';
  const Icon = sound ? Music : FileText;
  return (
    <div className={cn('flex h-full w-full flex-col items-center justify-center gap-1 bg-muted text-muted-foreground', className)}>
      <Icon className={cn('h-7 w-7', sound ? 'text-pink-500' : 'text-primary/60')} />
      <span className="text-[11px]">{sound ? 'Audio' : isWordName(item.name) ? 'Word' : 'PDF'}</span>
    </div>
  );
}

/** Thumbnail for things that only come alive when opened: 3D models and lessons. */
export function StillThumb({ item, className }: {
  item: { type: string; display_name?: string; poster_url?: string | null };
  className?: string;
}) {
  return (
    <div className={cn('relative w-full h-full bg-neutral-900 flex items-center justify-center', className)}>
      <Box className="h-6 w-6 text-emerald-400" />
      {item.poster_url && (
        <img
          src={item.poster_url}
          alt={item.display_name || ''}
          loading="lazy"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover"
          onError={(e) => { e.currentTarget.style.display = 'none'; }}
        />
      )}
      <span className="absolute bottom-0.5 right-0.5 rounded bg-black/70 px-1 text-[11px] text-white">
        {item.type === 'lesson' ? '3D lesson' : '3D'}
      </span>
    </div>
  );
}
