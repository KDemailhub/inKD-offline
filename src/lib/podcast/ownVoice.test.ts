import { describe, expect, it } from 'vitest';
import { finishRecording, RATE, scriptMark, sentenceStarts, voiceOf, wavOf } from './ownVoice';

/** Sound for each length, with silence between. */
const talk = (parts: number[], gap: number, loud = 0.05) => {
  const total = parts.reduce((a, b) => a + b, 0) + gap * (parts.length + 1);
  const x = new Float32Array(Math.round(total * RATE));
  let t = gap;
  for (const p of parts) { for (let i = Math.round(t * RATE); i < (t + p) * RATE; i++) x[i] = Math.sin(i / 9) * loud; t += p + gap; }
  return x;
};

describe('own voice', () => {
  it('takes silence off the ends, evens the level and finds the pauses', () => {
    const r = finishRecording(talk([2, 3, 1], 0.8))!;
    expect(r.seconds).toBeGreaterThan(7.4); expect(r.seconds).toBeLessThan(8.4);
    expect(r.pauses).toHaveLength(2);
    expect(r.pauses[0][1]).toBeCloseTo(0.8, 1);
    expect(r.samples.reduce((a, b) => Math.max(a, b), 0)).toBeGreaterThan(0.1);
  });
  it('knows when nobody spoke', () => { expect(finishRecording(new Float32Array(RATE))).toBeNull(); expect(finishRecording(new Float32Array(10))).toBeNull(); });
  it('finds each sentence at its pause, not at a breath inside it', () => {
    const s = ['x'.repeat(40), 'x'.repeat(80), 'x'.repeat(40)];
    const at = sentenceStarts(s, { seconds: 13, pauses: [[2.6, 0.8], [6, 0.25], [9.2, 0.9]] });
    expect(at[1]).toBeCloseTo(3.28, 1); expect(at[2]).toBeCloseTo(9.98, 1);
  });
  it('still spreads the sentences when there are no pauses, always forwards', () => {
    const at = sentenceStarts(['aaaaaaaaaa', 'bbbbbbbbbb', 'cccccccccc', 'dddddddddd'], { seconds: 8, pauses: [] });
    expect(at).toEqual([0, 2, 4, 6]);
    const many = sentenceStarts(Array(30).fill('some words here'), { seconds: 20, pauses: [[1, 0.5], [2, 0.5], [19, 0.4]] });
    many.forEach((t, i) => i && expect(t).toBeGreaterThan(many[i - 1]));
    expect(sentenceStarts([], { seconds: 3, pauses: [] })).toEqual([]);
  });
  it('sees changed words, not changed looks', () => {
    expect(scriptMark(['Hello,  World.'])).toBe(scriptMark(['hello world']));
    expect(scriptMark(['hello world'])).not.toBe(scriptMark(['hello there']));
  });
  it('writes a WAV and reads what a page holds', async () => {
    expect(wavOf(new Float32Array(100)).size).toBe(244);
    expect(voiceOf({ extras: { voice: { media: 'm', seconds: 3, pauses: [], script: 'a' } } } as any)?.media).toBe('m');
    expect(voiceOf({ extras: null } as any)).toBeNull();
  });
});
