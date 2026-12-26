import { describe, expect, it } from 'vitest';
import { applySteps, clearSteps, compareHtml, countSteps, QUIZ, stepsOf, withExtras } from './steps';
import { sanitizeHtml } from '../sanitizeHtml';
import { readPage } from '../tidyPage';

const page = (html: string) => { const d = document.createElement('div'); d.innerHTML = sanitizeHtml(html); return d; };
const words = (html: string) => stepsOf(page(html), true).map((s) => (s.show ? s.show.map((e) => e.textContent?.trim()).join(' + ') : s.answer ? '(answer)' : '(sweep)'));

describe('point by point', () => {
  it('shows a heading together with its first point', () => {
    expect(words('<p>Intro</p><h2>Why</h2><ul><li>One</li><li>Two</li></ul><p>&nbsp;</p><p>End</p>')).toEqual(['Intro', 'Why + One', 'Two', 'End']);
  });
  it('keeps the title of a placed page and goes down the page, left to right', () => {
    const at = (x: number, y: number, inner: string) => `<div class="inkd-stage-item" style="left:${x}%;top:${y}%;width:40%;height:20%">${inner}</div>`;
    expect(words(`<div class="inkd-stage">${at(5, 60, '<p>Below</p>')}${at(5, 5, '<h2>Title</h2>')}${at(55, 32, '<p>Right</p>')}${at(5, 30, '<ul><li>a</li><li>b</li></ul>')}</div>`)).toEqual(['a', 'b', 'Right', 'Below']);
  });
  it('shows a coloured box at once', () => {
    expect(words('<div style="background-color:#dff3f6"><p>a</p><p>b</p></div><div><p>c</p><p>d</p></div>')).toEqual(['ab', 'c', 'd']);
  });
  it('leaves an ordinary page alone', () => {
    expect(countSteps('<p>a</p><ul><li>b</li></ul>', false)).toBe(0);
    expect(countSteps('', true)).toBe(0);
  });
});

describe('questions and comparisons', () => {
  const html = `<p>Case</p>${QUIZ}${compareHtml({ url: '/a.jpg' }, { url: '/b.jpg', alt: 'x"y' })}`;
  it('survives cleaning and needs one press each without point by point', () => {
    expect(countSteps(sanitizeHtml(html), false)).toBe(2);
    expect(words(html).slice(2)).toEqual(['(answer)', page(html).querySelector('.inkd-compare')!.textContent!.trim(), '(sweep)']);
  });
  it('hides the answer until its press, and puts everything back', () => {
    const el = page(html), steps = stepsOf(el, false);
    applySteps(el, steps, 0, true);
    expect(el.querySelector('.inkd-quiz')!.className).toContain('inkd-ask-open');
    expect((el.querySelector('.inkd-compare') as HTMLElement).style.getPropertyValue('--cut')).toBe('100%');
    applySteps(el, steps, 2, true);
    expect(el.querySelector('.inkd-quiz')!.className).toContain('inkd-told');
    expect((el.querySelector('.inkd-compare') as HTMLElement).style.getPropertyValue('--cut')).toBe('50%');
    clearSteps(el);
    expect(el.querySelector('.inkd-wait, .inkd-ask-open')).toBeNull();
  });
});

describe('page settings', () => {
  it('keeps only what is set', () => {
    const t = { extras: { reveal: true, minutes: 3 } } as any;
    expect(withExtras(t, { reveal: false })).toEqual({ minutes: 3 });
    expect(withExtras({ extras: { reveal: true } } as any, { reveal: false })).toBeNull();
  });
});

describe('tidying', () => {
  it('leaves a question and a comparison whole', () => {
    const out = readPage(`<p>Text</p>${QUIZ}${compareHtml({ url: '/a.jpg' }, { url: '/b.jpg' })}`).blocks.map((b) => b.html).join('');
    expect(out).toContain('inkd-choices');
    expect(out).toContain('inkd-compare');
    expect(out).toContain('Why this is the answer.');
  });
});
