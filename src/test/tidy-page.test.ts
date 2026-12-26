import { describe, expect, it } from 'vitest';
import { parseStage } from '@/components/editor/StagePlacementLayer';
import { layOut, readPage, tidyPage, type MeasureText, type TidyTools } from '@/lib/tidyPage';

/** Letters of one width, lines of one height: enough to check the arithmetic. */
const measure: MeasureText = (html, width, fs) => {
  const px = 38 * fs * (/<h1>/.test(html) ? 2 : 1);
  const perLine = Math.max(1, Math.floor((width * 16) / (px * 0.5)));
  return html.split(/<\/(?:p|li|h\d|tr)>/).filter((s) => s.replace(/<[^>]*>/g, '').trim()).reduce((a, s) => a + Math.ceil(s.replace(/<[^>]*>/g, '').length / perLine) * px * 1.5 + 10, 30);
};
const tools = (over: Partial<TidyTools> = {}): TidyTools => ({ measure, sizeOf: async () => ({ w: 1600, h: 900 }), attached: [], ...over });
const words = (html: string) => (new DOMParser().parseFromString(html, 'text/html').body.textContent ?? '').replace(/\s+/g, '');
const picture = (n: number) => `<span class="img-resize-wrap is-selected" style="display:block;width:480px;height:${100 * n}px"><img src="https://x.test/${n}.png" alt="p${n}" style="width:100%"></span>`;

describe('tidying a page', () => {
  it('takes borrowed fonts, colours and sizes off and keeps what the author meant', () => {
    const { blocks } = readPage('<p class="MsoNormal"><b><span style="font-family:Arial"><font size="5" color="#cccccc"><u>First point</u></font></span></b></p><p><font color="#66ccff">Plain <em>and slanted</em></font></p><hr><blockquote>Remember this</blockquote>');
    expect(blocks.map((b) => b.kind)).toEqual(['lead', 'text', 'note']);
    expect(blocks[0].html).toBe('<h3><u>First point</u></h3>');
    expect(blocks[1].html).toBe('<p>Plain <em>and slanted</em></p>');
    expect(JSON.stringify(blocks)).not.toMatch(/font|color:|Arial|size=/);
  });

  it('never loses or adds a word, whatever the page is made of', async () => {
    const pages = [
      '<p><strong>Lead</strong></p><hr><p><em>Key line</em> — the rest of it</p>',
      'Loose text<div>line one</div><div>line two<br><br>line three</div>',
      '<ul><li><p>one</p><p>more</p></li><li>two<ul><li>nested</li></ul></li></ul>',
      '<li><p>stray</p></li><li><p>points</p></li><table><tr><th>A</th><td>B</td></tr></table>',
      '<p>• dot one</p><p>• dot two</p><h2>Head</h2><p>a &lt; b &amp; c</p>',
    ];
    for (const html of pages) {
      const r = await tidyPage('Title', html, tools());
      expect(r.kept).toBeUndefined();
      expect(words(r.html!).replace(/•/g, '')).toBe(`Title${words(html).replace(/•/g, '')}`);
    }
  });

  it('gives titles and text the same size and place on every page', async () => {
    const a = parseStage((await tidyPage('One', '<p>Short</p>', tools())).html!);
    const b = parseStage((await tidyPage('Two', `<p>Rather longer than that</p>${picture(1)}`, tools())).html!);
    expect([a[0].x, a[0].y, a[0].fs]).toEqual([b[0].x, b[0].y, b[0].fs]);
    expect(a[1].fs ?? 1).toBe(b[1].fs ?? 1);
  });

  it('gives pictures even boxes inside the page that touch nothing', async () => {
    for (const n of [1, 2, 3, 4, 6]) {
      const html = `<p>Some words beside them.</p>${Array.from({ length: n }, (_, i) => picture(i + 1)).join('')}`;
      const items = parseStage((await tidyPage('Pictures', html, tools())).html!);
      const pics = items.filter((i) => i.type === 'image');
      expect(pics).toHaveLength(n);
      expect(new Set(pics.map((p) => p.w.toFixed(1))).size).toBe(1);
      for (const i of items) { expect(i.x).toBeGreaterThanOrEqual(0); expect(i.x + i.w).toBeLessThanOrEqual(95.1); expect(i.y + i.h).toBeLessThanOrEqual(95.7); }
      for (const p of items) for (const q of items) if (p !== q) expect(p.x + p.w <= q.x + 0.1 || q.x + q.w <= p.x + 0.1 || p.y + p.h <= q.y + 0.1 || q.y + q.h <= p.y + 0.1).toBe(true);
    }
  });

  it('writes smaller only when it must, and leaves a page alone that would be too small to read', async () => {
    const long = (n: number) => `<p>${'word '.repeat(n)}</p>`;
    const some = parseStage((await tidyPage('T', long(170), tools())).html!);
    expect(some[1].fs ?? 1).toBeLessThan(1);
    expect((await tidyPage('T', long(3000), tools())).kept).toBe('long');
  });

  it('sets a long list in two columns', async () => {
    const columns: MeasureText = (html, width, fs) => measure(html, width, fs) / (/columns:2/.test(html) ? 2 : 1);
    const html = `<ul>${'<li>short line</li>'.repeat(22)}</ul>`;
    expect((await tidyPage('T', html, tools({ measure: columns }))).html).toContain('columns:2');
    expect((await tidyPage('T', `<table>${'<tr><td>a</td><td>b</td></tr>'.repeat(14)}</table>`, tools({ measure: columns }))).html ?? '').not.toContain('columns:2');
    expect((await tidyPage('T', '<ul><li>one</li></ul>', tools({ measure: columns }))).html).not.toContain('columns:2');
  });

  it('leaves pages alone that were placed by hand or have nothing on them', async () => {
    expect((await tidyPage('T', '<div class="inkd-stage"><div class="inkd-stage-item">x</div></div>', tools())).kept).toBe('placed');
    expect((await tidyPage('T', '<p><br></p>', tools())).kept).toBe('empty');
  });

  it('knows an attached picture again, and brings attached ones onto a page without any', async () => {
    const m = { id: 'abc-1', type: 'image', display_name: 'Arch', name: 'arch.png', storage_path: 'k/arch.png', url: '/api/storage/media/object/k/arch.png?t=1' } as any;
    const own = await tidyPage('T', '<p>Text</p><img src="/api/storage/media/object/k/arch.png?t=2" alt="">', tools({ attached: [m] }));
    expect(own.html!.match(/inkd-m-abc-1/g)).toHaveLength(1);
    const none = await tidyPage('T', '<p>Text</p>', tools({ attached: [m, { ...m, id: 's', type: 'audio' }] }));
    expect(none.html!.match(/<img/g)).toHaveLength(2);
    expect(none.html).toContain('inkd-m-abc-1');
  });

  it('keeps everything attached in sight, but not the same file twice', async () => {
    const m = (id: string, size: number, type = 'image') => ({ id, type, display_name: id, name: id, storage_path: `k/${id}.png`, file_size: size, url: `/api/storage/media/object/k/${id}.png` }) as any;
    const r = await tidyPage('T', '<p>Text</p><img src="/api/storage/media/object/k/a.png">', tools({ attached: [m('a', 10), m('copy', 10), m('b', 20), m('c', 30, 'video')] }));
    expect([...r.html!.matchAll(/inkd-m-(\w+)/g)].map((x) => x[1])).toEqual(['a', 'b', 'c']);
    const many = await tidyPage('T', '<p>Text</p>', tools({ attached: Array.from({ length: 16 }, (_, i) => m(`n${i}`, i + 1)) }));
    const items = parseStage(many.html!);
    expect(items.filter((i) => i.type === 'image')).toHaveLength(16);
    for (const i of items) { expect(i.x + i.w).toBeLessThanOrEqual(95.2); expect(i.y + i.h).toBeLessThanOrEqual(95.7); }
  });

  it('does not say the title twice', async () => {
    const r = await tidyPage('Bolton ratio', '<h2>Bolton ratio</h2><p>Text</p>', tools());
    expect(r.html!.match(/Bolton ratio/g)).toHaveLength(1);
  });

  it('makes a small picture no larger than it can bear', () => {
    const items = layOut('T', [], [{ src: 'a', alt: '', w: 200, h: 100 }], measure)!;
    expect((items[1].w / 100) * 1600).toBeLessThanOrEqual(481);
  });
});
