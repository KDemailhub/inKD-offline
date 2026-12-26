/** Words on a page, turned into something a voice can read: one sentence per line of the page. */
export function scriptFromPage(html: string | null | undefined): string {
  if (!html) return '';
  const doc = new DOMParser().parseFromString(html, 'text/html');
  doc.querySelectorAll('script, style, table, figure figcaption, .inkd-compare').forEach((e) => e.remove());
  const blocks = [...doc.body.querySelectorAll('h1, h2, h3, h4, h5, h6, p, li, blockquote')].filter((e) => !e.querySelector('p, li, blockquote'));
  const lines = (blocks.length ? blocks : [doc.body])
    .map((e) => (e.textContent ?? '').replace(/\s+/g, ' ').trim())
    .filter((t) => /[\p{L}\p{N}]/u.test(t))
    .map((t) => (/[.!?।]["'”’)]?$/.test(t) ? t : `${t.replace(/[\s,:;–—-]+$/, '')}.`));
  const box = doc.createElement('div');
  for (const t of lines) { const p = doc.createElement('p'); p.textContent = t; box.append(p); }
  return box.innerHTML;
}
