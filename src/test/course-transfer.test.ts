import { Blob as RealBlob } from 'node:buffer';
import { describe, expect, it, vi } from 'vitest';
import { readZip, writeZip } from '@/lib/transfer/zip';
import { readableColor, tidyPage } from '@/lib/transfer/tidyPage';
import { fileFinder, mediaUsedBy, parseCourseData, picturesIn } from '@/lib/transfer/courseTransfer';

// The test browser's Blob cannot be read back; the real one can.
vi.stubGlobal('Blob', RealBlob);
const file = (name: string) => ({ name, size: 1, blob: async () => new Blob(['x']) });
const page = 'https://abc.supabase.co/storage/v1/object/public/media/kdx/u/1-a%20b.gif';

describe('ZIP files', () => {
  it('come back as they went in', async () => {
    async function* files() { yield { name: 'courses.json', blob: new Blob(['{}']) }; yield { name: 'media/kdx/ü é.gif', blob: new Blob([new Uint8Array([0, 1, 2, 255])]) }; }
    const got = await readZip(await writeZip(files()));
    expect(got.map((e) => e.name)).toEqual(['courses.json', 'media/kdx/ü é.gif']);
    expect([...new Uint8Array(await (await got[1].blob()).arrayBuffer())]).toEqual([0, 1, 2, 255]);
  });
  it('refuses something else in plain words', async () => { await expect(readZip(new Blob(['hello']))).rejects.toThrow('not a ZIP'); });
});

describe('finding the file that belongs to a stored address', () => {
  const find = fileFinder([file('bucket-media-files/1-a_b.gif'), file('media/kdx/u/2-c.png')]);
  it('works by full path, by name and after a small rename', () => {
    expect(find('kdx/u/2-c.png')?.name).toBe('media/kdx/u/2-c.png');
    expect(find('kdx/u/1-a b.gif')?.name).toBe('bucket-media-files/1-a_b.gif');
    expect(find('kdx/u/9.png')).toBeUndefined();
  });
});

describe('what a course uses', () => {
  const data = parseCourseData(JSON.stringify({
    courses: [{ id: 'c' }], topics: [{ id: 't', course_id: 'c', content: `<img src="${page}">` }, { id: 'gone', course_id: 'c', deleted_at: '2026' }],
    mediaItems: [{ id: 'm1', storage_path: 'kdx/u/1-a b.gif' }, { id: 'm2', storage_path: 'x' }, { id: 'm3', storage_path: 'y' }],
    topicMedia: [{ topic_id: 't', media_id: 'm2' }, { topic_id: 'gone', media_id: 'm3' }],
  }))!;
  it('counts linked media and pictures in the text, not what was deleted', () => { expect([...mediaUsedBy(data, new Set(['c']))].sort()).toEqual(['m1', 'm2']); });
  it('reads picture addresses', () => { expect(picturesIn(`<p><img alt="" src="${page}"></p>`)).toEqual(['kdx/u/1-a b.gif']); });
  it('knows a course file from any other JSON', () => { expect(parseCourseData('{"a":1}')).toBeNull(); expect(parseCourseData('nope')).toBeNull(); });
});

describe('pages from another editor', () => {
  it('lets text meant for a black screen follow the slide', () => {
    const out = tidyPage('<p style="background: white; color: rgb(204, 204, 204)">a</p><font size="5" color="#cccccc">b</font><font color="#66ccff">c</font>');
    expect(out).not.toMatch(/204|cccccc|white/); expect(out).toContain('size="5"'); expect(out).toMatch(/color: rgb\(/);
  });
  it('keeps colours that sit on their own background', () => { expect(tidyPage('<span style="background-color: rgb(0, 0, 255); color: rgb(255, 255, 255)">x</span>')).toContain('color: rgb(255, 255, 255)'); });
  it('takes away the editor’s dashed frame and points pictures at the new file', () => {
    const out = tidyPage(`<span class="img-resize-wrap is-selected" style="width: 50%; border: 1px dashed transparent;"><img src="${page}"></span>`, { picture: () => '/here.gif' });
    expect(out).not.toMatch(/dashed|is-selected/); expect(out).toContain('width: 50%'); expect(out).toContain('src="/here.gif"');
  });
  it('leaves middle tones alone and moves extremes', () => {
    expect(readableColor('#cc3333')).toBe('#cc3333'); expect(readableColor('#000')).toBeNull(); expect(readableColor('#ffff66')).toMatch(/^rgb/); expect(readableColor('var(--x)')).toBe('var(--x)');
  });
});
