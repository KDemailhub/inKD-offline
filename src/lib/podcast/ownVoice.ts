import type { Topic } from '@/hooks/useCourses';
import { extrasOf } from '@/lib/teach/steps';

/** A page spoken by its author. The pauses let pictures follow the words, even after the script is edited. */
export interface OwnVoice {
  /** The sound file in the library. */
  media: string;
  seconds: number;
  /** Silences between the words: [start, length], in seconds. */
  pauses: [number, number][];
  /** The script it was read from, as a short mark. */
  script: string;
}
export const RATE = 24_000;
export const voiceOf = (t: Topic | null | undefined): OwnVoice | null => {
  const v = (extrasOf(t) as { voice?: OwnVoice }).voice;
  return v?.media && v.seconds > 0 ? v : null;
};
/** Changes when the words change, not when only their looks do. */
export function scriptMark(sentences: string[]): string {
  let h = 5381;
  for (const c of sentences.join(' ').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()) h = ((h * 33) ^ c.codePointAt(0)!) >>> 0;
  return h.toString(36);
}

const FRAME = RATE / 50;
function loudness(x: Float32Array): Float32Array {
  const out = new Float32Array(Math.floor(x.length / FRAME));
  for (let f = 0; f < out.length; f++) { let s = 0; for (let i = f * FRAME, e = i + FRAME; i < e; i++) s += x[i] * x[i]; out[f] = Math.sqrt(s / FRAME); }
  return out;
}

/** Takes off the silence at both ends, brings the voice to an even level and notes its pauses. Null when nobody spoke. */
export function finishRecording(x: Float32Array): { samples: Float32Array; seconds: number; pauses: [number, number][] } | null {
  const loud = loudness(x);
  if (!loud.length) return null;
  const sorted = Float32Array.from(loud).sort();
  const voice = sorted[Math.floor(sorted.length * 0.95)];
  if (voice < 0.004) return null;
  const floor = Math.max(sorted[Math.floor(sorted.length * 0.05)] * 2, voice * 0.09, 0.0015);
  const heard = (f: number) => loud[f] > floor;
  let a = 0, b = loud.length - 1;
  while (a < b && !heard(a)) a++;
  while (b > a && !heard(b)) b--;
  const from = Math.max(0, a - 12), to = Math.min(loud.length, b + 20);
  const samples = x.slice(from * FRAME, to * FRAME);
  let sum = 0, n = 0, peak = 0;
  for (let f = a; f <= b; f++) if (heard(f)) { sum += loud[f] * loud[f]; n++; }
  for (const s of samples) peak = Math.max(peak, Math.abs(s));
  const gain = Math.min(8, 0.1 / Math.sqrt(sum / Math.max(1, n)), 0.95 / peak);
  for (let i = 0; i < samples.length; i++) samples[i] *= gain;
  const edge = Math.min(samples.length >> 1, RATE / 100);
  for (let i = 0; i < edge; i++) { samples[i] *= i / edge; samples[samples.length - 1 - i] *= i / edge; }
  const pauses: [number, number][] = [];
  for (let f = a, quiet = 0; f <= b; f++) {
    if (!heard(f)) { quiet++; continue; }
    if (quiet >= 11) pauses.push([+((f - quiet - from) / 50).toFixed(2), +(quiet / 50).toFixed(2)]);
    quiet = 0;
  }
  return { samples, seconds: +(samples.length / RATE).toFixed(2), pauses };
}

/** When each sentence starts. Its length gives the rough place, the nearest good pause the exact one. */
export function sentenceStarts(sentences: string[], v: Pick<OwnVoice, 'seconds' | 'pauses'>): number[] {
  const n = sentences.length;
  if (n <= 1) return n ? [0] : [];
  const weight = sentences.map((s) => Math.max(4, s.length));
  const all = weight.reduce((p, c) => p + c, 0);
  let gone = 0;
  const spots = v.pauses.map(([at, len]) => { const spoken = at - gone; gone += len; return { spoken, len, next: at + len }; });
  const talk = Math.max(0.1, v.seconds - gone);
  const reach = Math.max(1.2, talk * 0.09);
  let sum = 0;
  const due = weight.slice(0, -1).map((w) => ((sum += w) / all) * talk);
  const real = (spoken: number) => { let t = spoken; for (const s of spots) if (s.spoken < spoken) t += s.len; return t; };
  // Two ordered lists, matched so that the whole lies closest.
  const p = spots.length, m = due.length, SKIP = 1.4;
  const cost = Array.from({ length: m + 1 }, () => new Float64Array(p + 1).fill(Infinity));
  const took = Array.from({ length: m + 1 }, () => new Uint8Array(p + 1));
  cost[0].fill(0);
  for (let k = 1; k <= m; k++) for (let j = 0; j <= p; j++) {
    cost[k][j] = cost[k - 1][j] + SKIP; took[k][j] = 1;
    if (!j) continue;
    if (cost[k][j - 1] < cost[k][j]) { cost[k][j] = cost[k][j - 1]; took[k][j] = 2; }
    const s = spots[j - 1];
    const c = cost[k - 1][j - 1] + ((s.spoken - due[k - 1]) / reach) ** 2 - Math.min(1, s.len) * 0.9;
    if (c < cost[k][j]) { cost[k][j] = c; took[k][j] = 3; }
  }
  const starts = new Array<number>(n).fill(0);
  for (let k = m, j = p; k > 0;) {
    const t = took[k][j];
    if (t === 2) { j--; continue; }
    starts[k] = t === 3 ? Math.max(0, spots[j - 1].next - 0.12) : real(due[k - 1]);
    if (t === 3) j--;
    k--;
  }
  for (let k = 1; k < n; k++) starts[k] = +Math.max(starts[k], starts[k - 1] + 0.05).toFixed(2);
  return starts;
}

/** Plain WAV: opens on every device, now and later. */
export function wavOf(x: Float32Array, rate = RATE): Blob {
  const d = new DataView(new ArrayBuffer(44 + x.length * 2));
  const text = (at: number, s: string) => { for (let i = 0; i < s.length; i++) d.setUint8(at + i, s.charCodeAt(i)); };
  text(0, 'RIFF'); d.setUint32(4, 36 + x.length * 2, true); text(8, 'WAVEfmt '); d.setUint32(16, 16, true); d.setUint16(20, 1, true); d.setUint16(22, 1, true);
  d.setUint32(24, rate, true); d.setUint32(28, rate * 2, true); d.setUint16(32, 2, true); d.setUint16(34, 16, true); text(36, 'data'); d.setUint32(40, x.length * 2, true);
  for (let i = 0; i < x.length; i++) d.setInt16(44 + i * 2, Math.max(-1, Math.min(1, x[i])) * 32767, true);
  return new Blob([d.buffer], { type: 'audio/wav' });
}
/** Recordings live with their page, not among the files. */
export const isVoiceFile = (m: { metadata?: unknown }) => !!(m.metadata as Record<string, unknown> | null)?.voice_of;
