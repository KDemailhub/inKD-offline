import { Music } from 'lucide-react';
import { cn } from '@/lib/utils';

/** A sound file, opened: its name and the usual play controls. */
export function AudioPlayer({ url, name, autoPlay = true, className }: { url: string; name: string; autoPlay?: boolean; className?: string }) {
  return (
    <div data-audio-player="1" className={cn('flex w-[min(640px,85vw)] flex-col items-center gap-6 rounded-xl bg-neutral-900 px-8 py-10 text-white shadow-2xl', className)}>
      <Music className="h-20 w-20 text-pink-300" />
      <p className="max-w-full truncate text-lg font-medium">{name}</p>
      <audio key={url} src={url} controls autoPlay={autoPlay} className="w-full" />
    </div>
  );
}
