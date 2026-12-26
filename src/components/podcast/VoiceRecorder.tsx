import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronLeft, ChevronRight, Loader2, Mic, Pause, Play, RotateCcw, Square, X } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import type { Course, Topic } from '@/hooks/useCourses';
import type { MediaItem } from '@/hooks/useMedia';
import { useWindowKeys } from '@/hooks/useWindowKeys';
import { shouldIgnoreShortcut } from '@/lib/keyboard';
import { isPodcastEligible } from '@/lib/podcast/playbackMode';
import { parseSentences } from '@/lib/podcast/sentences';
import { finishRecording, RATE, scriptMark, voiceOf, wavOf, type OwnVoice } from '@/lib/podcast/ownVoice';
import { extrasOf } from '@/lib/teach/steps';
import { clockText } from '@/lib/presenter/advance';
import { PagePicture } from '@/components/space/PagePicture';
import { cn } from '@/lib/utils';

interface Props {
  course: Course;
  start: string;
  save: (page: Topic, changes: Record<string, unknown>) => Promise<void>;
  upload: (file: File) => Promise<any>;
  patchMedia: (id: string, patch: Partial<MediaItem>) => void;
  onClose: () => void;
}
type Stage = 'ready' | 'on' | 'paused' | 'working' | 'check' | 'saving';
const key = 'tap-press inline-flex h-12 items-center justify-center gap-2 squircle px-5 text-sm font-medium transition-colors disabled:opacity-40';
const quiet = `${key} bg-white/10 text-white hover:bg-white/20`;
const main = `${key} bg-primary text-primary-foreground hover:bg-primary/90`;

/** Say a page in your own words or read its script, listen back, keep it, and go on to the next page. */
export function VoiceRecorder({ course, start, save, upload, patchMedia, onClose }: Props) {
  const pages = course.topics ?? [];
  const [pageId, setPageId] = useState(start);
  const at = Math.max(0, pages.findIndex((t) => t.id === pageId));
  const page = pages[at];
  const words = useMemo(() => parseSentences((page as any)?.podcast_script || ''), [page]);
  const [stage, setStage] = useState<Stage>('ready');
  const [problem, setProblem] = useState<string | null>(null);
  const [time, setTime] = useState(0);
  const [mics, setMics] = useState<MediaDeviceInfo[]>([]);
  const [micId, setMicId] = useState(() => localStorage.getItem('inkd.mic') ?? '');
  const [ready, setReady] = useState(false);
  const [quietMic, setQuietMic] = useState(false);
  const [playing, setPlaying] = useState(false);
  const stream = useRef<MediaStream | null>(null);
  const tape = useRef<MediaRecorder | null>(null);
  const result = useRef<{ blob: Blob; url: string; seconds: number; pauses: [number, number][] } | null>(null);
  const player = useRef<HTMLAudioElement | null>(null);
  const meter = useRef<HTMLDivElement>(null);
  const stageNow = useRef(stage);
  stageNow.current = stage;

  // The microphone is open only while this window is.
  useEffect(() => {
    let gone = false, frame = 0, ctx: AudioContext | null = null;
    setReady(false);
    (async () => {
      try {
        const s = await navigator.mediaDevices.getUserMedia({ audio: { deviceId: micId ? { ideal: micId } : undefined, channelCount: 1, echoCancellation: false, noiseSuppression: true, autoGainControl: true } });
        if (gone) { s.getTracks().forEach((t) => t.stop()); return; }
        stream.current = s;
        setMics((await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audioinput' && d.deviceId !== 'communications'));
        setProblem(null); setReady(true);
        ctx = new AudioContext();
        const hear = ctx.createAnalyser();
        hear.fftSize = 1024;
        ctx.createMediaStreamSource(s).connect(hear);
        const data = new Float32Array(hear.fftSize);
        let level = 0, last = performance.now(), said = last;
        const look = (now: number) => {
          frame = requestAnimationFrame(look);
          hear.getFloatTimeDomainData(data);
          let sum = 0; for (const v of data) sum += v * v;
          const loud = Math.min(1, Math.sqrt(sum / data.length) * 7);
          level = Math.max(loud, level - (now - last) / 500); last = now;
          if (loud > 0.03 || stageNow.current !== 'on') said = now;
          setQuietMic(now - said > 6000);
          if (meter.current) meter.current.style.transform = `scaleX(${level.toFixed(3)})`;
        };
        frame = requestAnimationFrame(look);
        s.getAudioTracks()[0].onended = () => { if (!gone) { setProblem('The microphone was unplugged.'); setReady(false); if (tape.current?.state !== 'inactive') tape.current?.stop(); } };
      } catch (e) {
        if (gone) return;
        const name = (e as Error)?.name;
        setProblem(name === 'NotAllowedError' ? 'Windows does not let inKD use the microphone. Open Windows Settings, Privacy and security, Microphone, and switch on “Let desktop apps access your microphone”.'
          : name === 'NotFoundError' ? 'No microphone was found. Plug one in and open this window again.' : 'The microphone could not be opened. Another program may be using it.');
      }
    })();
    return () => { gone = true; cancelAnimationFrame(frame); void ctx?.close(); stream.current?.getTracks().forEach((t) => t.stop()); stream.current = null; };
  }, [micId]);

  useEffect(() => {
    if (stage !== 'on') return;
    const from = performance.now() - time * 1000;
    const t = window.setInterval(() => setTime((performance.now() - from) / 1000), 200);
    return () => window.clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage]);

  const forget = useCallback(() => {
    player.current?.pause(); player.current = null; setPlaying(false);
    if (result.current) URL.revokeObjectURL(result.current.url);
    result.current = null;
  }, []);
  useEffect(() => () => { forget(); if (tape.current && tape.current.state !== 'inactive') { tape.current.onstop = null; tape.current.stop(); } }, [forget]);

  const begin = () => {
    if (!stream.current) return;
    forget(); setProblem(null); setTime(0);
    const parts: Blob[] = [];
    const rec = new MediaRecorder(stream.current, { audioBitsPerSecond: 128_000 });
    rec.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); };
    rec.onstop = async () => {
      setStage('working');
      try {
        const heard = await new OfflineAudioContext(1, RATE, RATE).decodeAudioData(await new Blob(parts, { type: rec.mimeType }).arrayBuffer());
        const done = finishRecording(heard.getChannelData(0));
        if (!done) { setProblem('Nothing could be heard. Check that the right microphone is chosen.'); setStage('ready'); return; }
        const blob = wavOf(done.samples);
        result.current = { blob, url: URL.createObjectURL(blob), seconds: done.seconds, pauses: done.pauses };
        setTime(done.seconds); setStage('check');
      } catch { setProblem('This recording could not be read. Please try again.'); setStage('ready'); }
    };
    tape.current = rec;
    rec.start(1000);
    setStage('on');
  };
  const end = () => { if (tape.current && tape.current.state !== 'inactive') tape.current.stop(); };
  const hold = () => {
    if (stage === 'on') { tape.current?.pause(); setStage('paused'); } else { tape.current?.resume(); setStage('on'); }
  };
  const listen = () => {
    if (playing) { player.current?.pause(); setPlaying(false); return; }
    if (!result.current) return;
    const a = player.current ?? new Audio(result.current.url);
    player.current = a;
    a.onended = () => setPlaying(false);
    void a.play(); setPlaying(true);
  };
  const go = (to: number) => { if (!pages[to]) return; forget(); setTime(0); setStage('ready'); setProblem(null); setPageId(pages[to].id); };

  const keep = async (then: 'next' | 'close') => {
    const r = result.current;
    if (!r || !page) return;
    player.current?.pause(); setPlaying(false); setStage('saving');
    try {
      const done = await upload(new File([r.blob], `Voice ${page.id.slice(0, 8)} ${Date.now()}.wav`, { type: 'audio/wav' }));
      const file = done?.data as MediaItem | undefined;
      if (!done?.ok || !file) throw new Error(done?.error?.message);
      const metadata = { ...((file as any).metadata ?? {}), voice_of: page.id };
      const display_name = `Voice: ${page.title}`;
      const { error } = await (supabase as any).from('media_items').update({ metadata, display_name }).eq('id', file.id);
      if (error) throw error;
      patchMedia(file.id, { metadata, display_name } as Partial<MediaItem>);
      const voice: OwnVoice = { media: file.id, seconds: r.seconds, pauses: r.pauses, script: scriptMark(words) };
      const flags = page.podcast_mode && isPodcastEligible(page as any) ? {} : { podcast_mode: true, podcast_regular_enabled: true, podcast_canvas_enabled: true };
      await save(page, { ...flags, extras: { ...extrasOf(page), voice } });
      if (then === 'next' && pages[at + 1]) go(at + 1); else onClose();
    } catch (e) { setProblem(`The recording was not saved. ${(e as Error)?.message ?? ''}`); setStage('check'); }
  };

  const leave = () => { if (stage === 'on' || stage === 'paused') end(); else if (stage !== 'working' && stage !== 'saving') onClose(); };
  useWindowKeys((e) => {
    e.stopImmediatePropagation();
    if (e.key === 'Escape') { e.preventDefault(); leave(); return; }
    if (shouldIgnoreShortcut(e) || (e.key !== ' ' && e.key !== 'Enter')) return;
    // A focused button keeps its own press.
    if ((e.target as Element)?.closest?.('button, select') && e.key === 'Enter') return;
    e.preventDefault();
    if (e.repeat) return;
    if (stage === 'ready') begin(); else if (stage === 'on' || stage === 'paused') end(); else if (stage === 'check') { if (e.key === ' ') listen(); else void keep(pages[at + 1] ? 'next' : 'close'); }
  }, true, true);

  if (!page) return null;
  const moving = stage === 'on' || stage === 'paused' || stage === 'working' || stage === 'saving';
  const wide = Math.min(520, window.innerWidth * 0.36);
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label="Record your voice" className="fixed inset-0 z-[80] flex flex-col bg-[#0b101c] text-white">
      <div className="flex items-center gap-3 px-6 py-4">
        <button type="button" aria-label="Previous page" disabled={moving || at === 0} onClick={() => go(at - 1)} className={cn(quiet, 'h-10 w-10 px-0')}><ChevronLeft className="h-5 w-5" /></button>
        <button type="button" aria-label="Next page" disabled={moving || at >= pages.length - 1} onClick={() => go(at + 1)} className={cn(quiet, 'h-10 w-10 px-0')}><ChevronRight className="h-5 w-5" /></button>
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold">{page.title}</p>
          <p className="truncate text-sm text-white/60">{course.title} · page {at + 1} of {pages.length}{voiceOf(page) && stage === 'ready' ? ' · already recorded' : ''}</p>
        </div>
        {mics.length > 1 && (
          <select aria-label="Microphone" value={micId || mics[0].deviceId} disabled={moving} onChange={(e) => { localStorage.setItem('inkd.mic', e.target.value); setMicId(e.target.value); }} className="h-10 max-w-[240px] squircle-sm border border-white/15 bg-[#161d2e] px-3 text-sm">
            {mics.map((m) => <option key={m.deviceId} value={m.deviceId}>{m.label || 'Microphone'}</option>)}
          </select>
        )}
        <button type="button" aria-label="Close" disabled={stage === 'working' || stage === 'saving'} onClick={leave} className={cn(quiet, 'h-10 w-10 px-0')}><X className="h-5 w-5" /></button>
      </div>
      <div className="flex min-h-0 flex-1 items-start justify-center gap-10 overflow-hidden px-8 pb-4">
        <PagePicture course={course} topic={page} width={words.length ? wide : Math.min(860, window.innerWidth * 0.62)} className="shrink-0 squircle ring-1 ring-white/10" />
        {words.length > 0 && (
          <div className="scrollbar-thin h-full min-w-0 max-w-3xl flex-1 overflow-y-auto pb-24 pr-4">
            {words.map((s, i) => <p key={i} className="mb-4 text-[26px] leading-[1.5]">{s}</p>)}
          </div>
        )}
      </div>
      <div className="flex flex-col items-center gap-3 border-t border-white/10 bg-[#0e1524] px-6 pb-6 pt-4">
        <p role="status" className={cn('min-h-[20px] max-w-3xl text-center text-sm', problem || quietMic ? 'text-amber-200' : 'text-white/60')}>
          {problem ?? (stage === 'on' ? (quietMic ? 'inKD hears nothing. Is the right microphone chosen?' : 'Recording. Pause between sentences; pictures follow your pauses.')
            : stage === 'paused' ? 'Paused' : stage === 'working' ? 'One moment…' : stage === 'saving' ? 'Saving…' : stage === 'check' ? 'Listen back, then keep it or say it again.'
              : words.length ? 'Read the words, or say them your own way.' : 'This page has no script. Just talk about what you see.')}
        </p>
        <div className="h-1.5 w-72 overflow-hidden rounded-full bg-white/10"><div ref={meter} className={cn('h-full w-full origin-left', stage === 'on' ? 'bg-red-400' : 'bg-cyan-400')} style={{ transform: 'scaleX(0)' }} /></div>
        <div className="flex items-center gap-3">
          <span className="w-16 text-right text-lg font-semibold tabular-nums">{clockText(time * 1000)}</span>
          {stage === 'ready' && <button type="button" disabled={!ready} onClick={begin} className={cn(key, 'bg-red-500 px-7 text-white hover:bg-red-600')}><Mic className="h-5 w-5" />Record</button>}
          {(stage === 'on' || stage === 'paused') && <>
            <button type="button" onClick={end} className={cn(key, 'bg-white px-7 text-slate-900 hover:bg-white/90')}><Square className="h-4 w-4 fill-current" />Done</button>
            <button type="button" onClick={hold} className={quiet}>{stage === 'on' ? <><Pause className="h-4 w-4" />Pause</> : <><Mic className="h-4 w-4" />Go on</>}</button>
          </>}
          {(stage === 'working' || stage === 'saving') && <span className="flex h-12 items-center px-7"><Loader2 className="h-5 w-5 animate-spin" /></span>}
          {stage === 'check' && <>
            <button type="button" onClick={listen} className={quiet}>{playing ? <><Pause className="h-4 w-4" />Stop</> : <><Play className="h-4 w-4" />Listen</>}</button>
            <button type="button" onClick={begin} disabled={!ready} className={quiet}><RotateCcw className="h-4 w-4" />Again</button>
            <button type="button" onClick={() => void keep('close')} className={pages[at + 1] ? quiet : main}><Check className="h-4 w-4" />Keep</button>
            {pages[at + 1] && <button type="button" onClick={() => void keep('next')} className={main}>Keep, next page<ChevronRight className="h-4 w-4" /></button>}
          </>}
          <span className="w-16" />
        </div>
      </div>
    </div>, document.body);
}
