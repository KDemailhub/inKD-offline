import { useCallback, useEffect, useRef, useState } from 'react';
import { useTTS } from './useTTS';
import { parseSentences } from '@/lib/podcast/sentences';
import { sentenceStarts, type OwnVoice } from '@/lib/podcast/ownVoice';

export type Recording = Pick<OwnVoice, 'seconds' | 'pauses'> & { url: string };
type Speak = ReturnType<typeof useTTS>['speak'];
type Args = Parameters<Speak>;

/**
 * One narrator for the podcast: the author's own recording where a page has
 * one, the computer's voice everywhere else. Both answer to the same controls
 * and report the same sentences, so pictures, points and page turns follow either.
 */
export function useNarration() {
  const tts = useTTS();
  const [own, setOwn] = useState<{ total: number; paused: boolean; index: number; share: number; busy: boolean } | null>(null);
  const sound = useRef<HTMLAudioElement | null>(null);
  const run = useRef<{ id: number; starts: number[]; seconds: number; index: number; say: Args[2]; end: Args[3]; timer: number } | null>(null);
  const runs = useRef(0);
  const { rate, volume } = tts.settings;
  const live = useRef({ rate, volume });
  live.current = { rate, volume };
  useEffect(() => { const a = sound.current; if (a) { a.playbackRate = rate; a.volume = volume; } }, [rate, volume]);

  const endOwn = useCallback(() => {
    if (run.current) window.clearInterval(run.current.timer);
    run.current = null;
    const a = sound.current;
    sound.current = null;
    if (a) { a.onended = a.onerror = a.onplaying = null; a.pause(); a.removeAttribute('src'); a.load(); }
    setOwn(null);
  }, []);
  useEffect(() => endOwn, [endOwn]);

  const { speak: compute, stop: stopComputer } = tts;
  const speak = useCallback((text: Args[0], from?: Args[1], say?: Args[2], end?: Args[3], recording?: Recording | null) => {
    endOwn();
    if (!recording) { compute(text, from, say, end); return; }
    stopComputer();
    const sentences = Array.isArray(text) ? text : parseSentences(text);
    const starts = sentenceStarts(sentences.length ? sentences : [''], recording);
    const id = ++runs.current;
    const a = new Audio();
    a.preload = 'auto';
    a.src = recording.url;
    a.preservesPitch = true;
    a.playbackRate = live.current.rate;
    a.volume = live.current.volume;
    const first = Math.min(Math.max(0, from ?? 0), starts.length - 1);
    const r = { id, starts, seconds: recording.seconds, index: -1, say, end, timer: 0 };
    sound.current = a;
    run.current = r;
    setOwn({ total: starts.length, paused: false, index: first, share: 0, busy: true });
    const mine = () => run.current === r;
    const follow = () => {
      if (!mine() || a.paused || a.seeking) return;
      const t = a.currentTime + 0.03;
      let i = r.index;
      while (i + 1 < starts.length && starts[i + 1] <= t) i++;
      const share = Math.min(1, Math.round((t / r.seconds) * 50) / 50);
      setOwn((o) => (o && (o.index !== Math.max(0, i) || o.share !== share || o.busy) ? { ...o, index: Math.max(0, i), share, busy: false } : o));
      if (i !== r.index) { r.index = i; say?.(i); }
    };
    a.onplaying = follow;
    a.onended = () => { if (!mine()) return; endOwn(); end?.(); };
    // A recording that cannot be read must not silence the page.
    a.onerror = () => { if (!mine()) return; endOwn(); if (sentences.length) compute(text, from, say, end); else end?.(); };
    r.index = first - 1;
    if (first > 0) a.currentTime = starts[first];
    r.timer = window.setInterval(follow, 80);
    void a.play().catch((e) => { if (mine() && (e as Error)?.name === 'NotAllowedError') setOwn((o) => o && { ...o, paused: true, busy: false }); });
  }, [compute, stopComputer, endOwn]);

  const stop = useCallback(() => { endOwn(); stopComputer(); }, [endOwn, stopComputer]);
  const jump = useCallback((i: number) => {
    const r = run.current, a = sound.current;
    if (!r || !a) return;
    const to = Math.min(Math.max(0, i), r.starts.length - 1);
    r.index = to - 1;
    a.currentTime = r.starts[to];
    setOwn((o) => o && { ...o, index: to, paused: false });
    void a.play().catch(() => {});
  }, []);

  // Whoever holds on to these from before the voice changed still reaches the one that speaks.
  const computer = useRef(tts);
  computer.current = tts;
  const pause = useCallback(() => {
    if (!run.current) { computer.current.pause(); return; }
    sound.current?.pause();
    setOwn((o) => o && { ...o, paused: true, busy: false });
  }, []);
  const resume = useCallback(() => {
    if (!run.current) { computer.current.resume(); return; }
    void sound.current?.play().catch(() => {});
    setOwn((o) => o && { ...o, paused: false });
  }, []);
  const place = () => Math.max(0, run.current?.index ?? 0);
  const jumpToSentence = useCallback((i: number) => { if (run.current) jump(i); else computer.current.jumpToSentence(i); }, [jump]);
  const nextSentence = useCallback(() => { if (run.current) jump(place() + 1); else computer.current.nextSentence(); }, [jump]);
  const previousSentence = useCallback(() => { if (run.current) jump(place() - 1); else computer.current.previousSentence(); }, [jump]);
  const controls = { speak, stop, pause, resume, jumpToSentence, nextSentence, previousSentence };

  if (!own) return { ...tts, ...controls, ownVoice: false as boolean, share: null as number | null };
  return {
    ...tts, ...controls,
    ownVoice: true as boolean,
    share: own.share as number | null,
    isSpeaking: true,
    isPaused: own.paused,
    recovering: false,
    error: null,
    status: (own.busy ? 'starting' : own.paused ? 'paused' : 'playing') as typeof tts.status,
    currentSentenceIndex: own.index,
    totalSentences: own.total,
    voiceAvailable: true,
  };
}
