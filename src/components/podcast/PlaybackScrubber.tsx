import { cn } from '@/lib/utils';
import { ScrubLine } from '@/components/ui/scrub-line';

interface PlaybackScrubberProps {
  /** Number of narration segments in the current topic. */
  total: number;
  /** Index of the segment currently playing (-1 before playback starts). */
  current: number;
  onSeek: (index: number) => void;
  /** Left-hand caption, usually the topic title. */
  label?: string;
  /** Right-hand counter, e.g. "10 / 16". */
  counter?: string;
  className?: string;
}

/**
 * Segmented seek bar for podcast playback: press a segment or drag through.
 * Deliberately shows no narration text — scripts must never be visible to the
 * audience.
 */
export function PlaybackScrubber({ total, current, onSeek, label, counter, className }: PlaybackScrubberProps) {
  if (total <= 0) return null;
  return (
    <div className={cn('select-none', className)}>
      <ScrubLine count={total} current={current} onPick={onSeek} say={(i) => `${i + 1} of ${total}`} label="Playback position" />
      <div className="flex items-center justify-between text-[11px] opacity-75">
        <span className="truncate max-w-[55%]">{label}</span>
        <span className="tabular-nums">{counter}</span>
      </div>
    </div>
  );
}
