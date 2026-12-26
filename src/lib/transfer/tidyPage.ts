/**
 * Pages written in another editor, made to look right on a slide here.
 *
 * Nothing a person wrote is changed. What goes is left-over editor chrome and
 * text colours that only worked on the page they were typed on, such as pale
 * grey letters meant for a black screen: they now follow the slide.
 */
const parse = (css: string): [number, number, number] | null => {
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(css.trim());
  if (hex) {
    const h = hex[1].length === 3 ? [...hex[1]].map((c) => c + c).join('') : hex[1];
    return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number];
  }
  const rgb = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/i.exec(css.trim());
  if (rgb) return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])];
  const named: Record<string, [number, number, number]> = { white: [255, 255, 255], black: [0, 0, 0], gray: [128, 128, 128], grey: [128, 128, 128], windowtext: [0, 0, 0], yellow: [255, 255, 0], cyan: [0, 255, 255] };
  return named[css.trim().toLowerCase()] ?? null;
};

/** `null`: let the slide decide. Otherwise the colour to use, strong enough to read on light and dark. */
export function readableColor(css: string): string | null {
  const c = parse(css);
  if (!c) return css;
  const [hi, lo] = [Math.max(...c), Math.min(...c)];
  if (hi - lo <= 30 || hi <= 70 || lo >= 215) return null;
  const light = (hi + lo) / 510;
  if (light >= 0.35 && light <= 0.6) return css;
  const to = light > 0.6 ? 0.45 : 0.5;
  // Same tint, moved to the middle.
  const mid = (hi + lo) / 2;
  const spread = (1 - Math.abs(2 * light - 1)) || 0.01;
  const wanted = (1 - Math.abs(2 * to - 1)) * 0.85;
  const k = Math.min(wanted / spread, 2.5);
  return `rgb(${c.map((v) => Math.round(Math.min(255, Math.max(0, to * 255 + (v - mid) * k)))).join(', ')})`;
}

export interface TidyOptions {
  /** New address for a picture, or null to keep the one it has. */
  picture?: (src: string, index: number) => string | null;
  /** The page was made here: its colours are as they were meant. */
  own?: boolean;
}

export function tidyPage(html: string, { picture, own: madeHere = false }: TidyOptions = {}): string {
  if (!html) return html;
  const doc = new DOMParser().parseFromString(html, 'text/html');
  doc.querySelectorAll<HTMLElement>('.img-resize-wrap').forEach((el) => {
    el.classList.remove('is-selected');
    if (/dashed/.test(el.style.border || el.getAttribute('style') || '')) el.style.border = '';
  });
  doc.querySelectorAll('.is-selected').forEach((el) => el.classList.remove('is-selected'));
  const own = new Set<Element>();
  if (!madeHere) doc.querySelectorAll<HTMLElement>('[style]').forEach((el) => {
    const c = parse(el.style.backgroundColor);
    // White boxes copied along from a web page or Word are not part of the design.
    if (c && Math.min(...c) >= 235) { el.style.background = ''; el.style.backgroundColor = ''; } else if (c) own.add(el);
  });
  const onOwnPaper = (el: Element | null) => { for (let e = el; e; e = e.parentElement) if (own.has(e)) return true; return false; };
  if (!madeHere) doc.querySelectorAll<HTMLElement>('[style], font[color]').forEach((el) => {
    if (onOwnPaper(el)) return;
    if (el.style.color) { const next = readableColor(el.style.color); if (next !== el.style.color) el.style.color = next ?? ''; }
    const tag = el.getAttribute('color');
    if (tag) { const next = readableColor(tag); if (next === null) el.removeAttribute('color'); else if (next !== tag) { el.removeAttribute('color'); el.style.color = next; } }
  });
  doc.querySelectorAll('[style=""]').forEach((el) => el.removeAttribute('style'));
  if (picture) doc.querySelectorAll('img').forEach((img, i) => { const to = picture(img.getAttribute('src') ?? '', i); if (to) img.setAttribute('src', to); });
  return doc.body.innerHTML;
}
