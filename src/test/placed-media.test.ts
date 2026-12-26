import { describe, expect, it, vi } from 'vitest';
vi.mock('@/lib/media/modelStill', () => ({ modelStill: async () => null }));
import { openList, placedId, placedIds, placedPicture, putOnPage, titlePage, wakePlaced } from '@/lib/placedMedia';
import { isStageHtml, parseStage, serializeStage } from '@/components/editor/StagePlacementLayer';
import { sanitizeHtml } from '@/lib/sanitizeHtml';
import { tidyPage } from '@/lib/transfer/tidyPage';

/* eslint-disable @typescript-eslint/no-explicit-any */
const media = (type: string, more = {}) => ({ id: '1a-2b', type, name: `a.${type}`, display_name: 'A <b> "name"', url: '/a', poster_url: null, storage_path: 'a', ...more }) as any;

describe('dropping something on a page', () => {
  it('puts it where it was dropped, with its own shape, inside the page', () => {
    const items = parseStage(putOnPage(titlePage('T'), 'T', media('image'), 16 / 9, { x: 99, y: 50 }));
    expect(items).toHaveLength(2);
    const it0 = items[1];
    expect(it0.x + it0.w).toBeLessThanOrEqual(100.01); expect(it0.y + it0.h / 2).toBeCloseTo(50, 0); expect(it0.w).toBeCloseTo(it0.h, 1);
  });
  it('keeps the library item through saving, cleaning and opening again', () => {
    const html = sanitizeHtml(serializeStage(parseStage(putOnPage('', 'New page', media('model'), 1, null))));
    expect(isStageHtml(html)).toBe(true); expect(html).toContain('New page'); expect([...placedIds(html)]).toEqual(['1a-2b']);
    expect(parseStage(html)[1].cls).toContain('inkd-media-3d');
  });
  it('goes beside the text or between paragraphs on a written page', () => {
    const page = '<p>one</p><p>two</p><p>three</p>';
    const doc = (html: string) => [...new DOMParser().parseFromString(html, 'text/html').body.children].map((e) => e.tagName);
    expect(doc(putOnPage(page, '', media('image'), 1.5, { x: 50, y: 50, block: 1 }))).toEqual(['P', 'SPAN', 'P', 'P']);
    expect(doc(putOnPage(page, '', media('image'), 1.5, { x: 50, y: 99, block: null }))).toEqual(['P', 'P', 'P', 'SPAN']);
    expect(putOnPage(page, '', media('image'), 1.5, { x: 90, y: 50, block: 1 })).toMatch(/float: ?right/);
  });
  it('shows a card with the name, written safely, when there is no picture', () => {
    const src = decodeURIComponent(placedPicture(media('audio')));
    expect(src).toContain('A &lt;b&gt; &quot;name&quot;'); expect(placedId('x inkd-m-1a-2b y')).toBe('1a-2b'); expect(placedId('plain')).toBeNull();
  });
});

describe('the page in front of the audience', () => {
  const library = new Map([['1a-2b', media('video', { poster_url: '/p.jpg' })]]);
  it('turns films into players and leaves pictures and unknown items as they are', () => {
    const html = putOnPage('', 'T', media('video'), 1.7, null);
    expect(wakePlaced(html, library)).toMatch(/<video[^>]*src="\/a"/);
    expect(wakePlaced(html, new Map())).toBe(new DOMParser().parseFromString(html, 'text/html').body.innerHTML);
  });
  it('opens the live thing, not its picture', () => {
    const img = document.createElement('img'); img.className = 'inkd-m-1a-2b inkd-media-3d'; img.setAttribute('src', '/still.png');
    const plain = document.createElement('img'); plain.setAttribute('src', '/x.png');
    expect(openList([img, plain], (id) => (id === '1a-2b' ? media('model') : undefined)).map((i) => [i.type, i.url])).toEqual([['model', '/a'], ['image', '/x.png']]);
  });
});

it('pages made in this app come back with their own colours', () => {
  const html = '<div style="background-color: rgb(250, 250, 250); color: rgb(16, 49, 63);">x</div>';
  expect(tidyPage(html, { own: true })).toBe(html); expect(tidyPage(html)).not.toContain('250');
});
