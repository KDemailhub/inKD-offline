import { useEffect, useRef, useState } from 'react';
import { Mic, Pause, Play } from 'lucide-react';
import type { Course, Topic } from '@/hooks/useCourses';
import type { MediaItem } from '@/hooks/useMedia';
import { parseSentences } from '@/lib/podcast/sentences';
import { scriptMark, voiceOf } from '@/lib/podcast/ownVoice';
import { extrasOf } from '@/lib/teach/steps';
import { clockText } from '@/lib/presenter/advance';
import { VoiceRecorder } from './VoiceRecorder';

interface Props {
  course: Course;
  page: Topic;
  voices: MediaItem[];
  save: (page: Topic, changes: Record<string, unknown>) => Promise<void>;
  upload: (file: File) => Promise<any>;
  patchMedia: (id: string, patch: Partial<MediaItem>) => void;
  say: (text: string, kind?: any, options?: any) => void;
}
const small = 'tap-press inline-flex h-9 items-center gap-1.5 squircle-sm px-3 text-sm font-medium';

/** Who speaks this page: its author, or the computer. */
export function PageVoice({ course, page, voices, save, upload, patchMedia, say }: Props) {
  const [recording, setRecording] = useState(false);
  const [playing, setPlaying] = useState(false);
  const sound = useRef<HTMLAudioElement | null>(null);
  const voice = voiceOf(page);
  const file = voice && voices.find((m) => m.id === voice.media);
  useEffect(() => () => { sound.current?.pause(); sound.current = null; setPlaying(false); }, [page.id, file?.id]);
  const listen = () => {
    if (playing) { sound.current?.pause(); setPlaying(false); return; }
    const a = sound.current ?? new Audio(file!.url);
    sound.current = a;
    a.onended = () => setPlaying(false);
    a.play().then(() => setPlaying(true), () => say('This recording could not be played', 'error'));
  };
  const stale = voice && voice.script !== scriptMark(parseSentences((page as any).podcast_script || ''));
  const remove = async () => {
    sound.current?.pause(); sound.current = null; setPlaying(false);
    const before = extrasOf(page);
    const { voice: _gone, ...rest } = before as Record<string, unknown>;
    await save(page, { extras: Object.keys(rest).length ? rest : null });
    say('The computer reads this page again', 'success', { actionLabel: 'Undo', durationMs: 12000, onAction: () => void save(page, { extras: before }) });
  };
  return (
    <div className="mb-4 flex flex-wrap items-center gap-2 squircle border border-border/60 bg-card p-3">
      <div className="mr-auto min-w-[200px]">
        <p className="text-sm font-semibold">{voice ? 'Your voice' : 'The computer reads this page'}</p>
        <p className="text-xs text-muted-foreground">{voice ? (stale ? 'The words have changed since you recorded.' : `Recorded, ${clockText(voice.seconds * 1000)}`) : 'You can record it in your own voice instead.'}</p>
      </div>
      {file && <button type="button" onClick={listen} className={`${small} bg-secondary hover:bg-secondary/80`}>{playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}{playing ? 'Stop' : 'Listen'}</button>}
      {voice && <button type="button" onClick={() => void remove()} className={`${small} text-muted-foreground hover:bg-muted hover:text-foreground`}>Use the computer</button>}
      <button type="button" onClick={() => { sound.current?.pause(); setPlaying(false); setRecording(true); }} className={`${small} ${voice ? 'bg-secondary hover:bg-secondary/80' : 'bg-primary text-primary-foreground hover:bg-primary/90'}`}><Mic className="h-4 w-4" />{voice ? 'Record again' : 'Record'}</button>
      {recording && <VoiceRecorder course={course} start={page.id} save={save} upload={upload} patchMedia={patchMedia} onClose={() => setRecording(false)} />}
    </div>
  );
}
