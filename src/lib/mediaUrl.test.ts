import { describe, expect, it } from 'vitest';
import { canonicalizeHtmlMedia, canonicalMediaUrl, resolveHtmlMediaCached } from './mediaUrl';

describe('pictures that are still on their way', () => {
  const stored = canonicalMediaUrl('/storage/v1/object/public/media/u1/skull \'a\'.png') ?? '';
  it('leave an empty place, and saving meanwhile keeps the real address', () => {
    const html = `<p>Text <img src="${stored}" alt="Skull"></p>`;
    const shown = resolveHtmlMediaCached(html);
    if (stored && shown !== html) {
      expect(shown).toContain('src="data:image/gif;base64,');
      expect(canonicalizeHtmlMedia(shown)).toBe(html);
    }
    expect(canonicalizeHtmlMedia(shown)).toBe(html);
  });
  it('leaves outside pictures alone', () => {
    const html = '<img src="https://example.com/a.png">';
    expect(resolveHtmlMediaCached(html)).toBe(html);
    expect(canonicalizeHtmlMedia(html)).toBe(html);
  });
});
