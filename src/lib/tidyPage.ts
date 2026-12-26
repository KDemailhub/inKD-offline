/**
 * "Tidy my pages": a written page, often pasted from somewhere else, laid out
 * the same way as every other page of its course.
 *
 * What a page says is never touched. Only its dress changes: borrowed fonts,
 * sizes and colours go, the title and the text get one size, and the pictures
 * get even boxes. If a single word would be lost, the page stays as it was.
 */
import type { MediaItem } from '@/hooks/useMedia';
import { placedClass, placedId, placedPicture } from '@/lib/placedMedia';
import { canonicalizeHtmlMedia, storagePathFromUrl } from '@/lib/mediaUrl';
import { sanitizeHtml } from '@/lib/sanitizeHtml';
import { isStageHtml, serializeStage, type StageItem } from '@/components/editor/StagePlacementLayer';

export interface TidyPicture { src: string; alt: string; cls?: string }
export interface TidyBlock { kind: 'lead' | 'text' | 'note'; html: string }
/** Pixels, as the picture itself has them. */
export interface PictureSize { w: number; h: number }
/** Height in px of some HTML on a 1600 px wide page, in a box `width` % wide, at `fs` times the normal size. */
export type MeasureText = (html: string, width: number, fs: number) => number;

/** Why a page was left alone. */
export type Kept = 'placed' | 'empty' | 'long' | 'unsure';
export type Tidied = { html: string; kept?: undefined } | { html?: undefined; kept: Kept };

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const BLOCKS = 'p,div,h1,h2,h3,h4,h5,h6,ul,ol,li,blockquote,pre,table,hr';
const BULLET = /^\s*[•▪●◦‣]\s*/;
/** Everything that can be read, without the spaces between. */
const letters = (s: string) => s.replace(/[\s\u00a0\u200b•▪●◦‣]+/g, '');
const lettersOf = (html: string) => letters(new DOMParser().parseFromString(html, 'text/html').body.textContent ?? '');

/** What a page consists of, without anybody's fonts, colours and sizes. */
export function readPage(html: string): { blocks: TidyBlock[]; pictures: TidyPicture[] } {
  const doc = new DOMParser().parseFromString(sanitizeHtml(html || ''), 'text/html');
  const pictures: TidyPicture[] = [];
  const parts: { tag: 'p' | 'h' | 'li' | 'html' | 'note'; html: string }[] = [];

  const inline = (node: Node): string => {
    if (node.nodeType === Node.TEXT_NODE) return esc(node.textContent ?? '');
    if (!(node instanceof Element)) return '';
    const tag = node.tagName.toLowerCase();
    if (tag === 'img') {
      const src = node.getAttribute('src') ?? '';
      if (src) pictures.push({ src, alt: node.getAttribute('alt') ?? '', cls: placedId(node.className) ? node.className : undefined });
      return '';
    }
    if (tag === 'br') return '<br>';
    // A formula is a drawing made of letters; it only works as a whole.
    if (node.classList.contains('katex')) return node.outerHTML;
    const inner = [...node.childNodes].map(inline).join('');
    if (!inner.trim()) return inner;
    if (tag === 'a' && node.getAttribute('href')) return `<a href="${esc(node.getAttribute('href')!)}" target="_blank" rel="noopener noreferrer">${inner}</a>`;
    const style = (node as HTMLElement).style;
    const bold = tag === 'strong' || tag === 'b' || (tag === 'span' && (style?.fontWeight === 'bold' || Number(style?.fontWeight) >= 600));
    const slanted = tag === 'em' || tag === 'i' || (tag === 'span' && style?.fontStyle === 'italic');
    let out = inner;
    if (tag === 'u' || tag === 's' || tag === 'code') out = `<${tag}>${out}</${tag}>`;
    if (slanted) out = `<em>${out}</em>`;
    if (bold) out = `<strong>${out}</strong>`;
    return out;
  };
  const neat = (s: string) => s.replace(/(?:&nbsp;|\u00a0|\s)+/g, ' ').replace(/^(?:\s|<br>)+|(?:\s|<br>)+$/g, '');
  const list = (el: Element): string => {
    const tag = el.tagName.toLowerCase() === 'ol' ? 'ol' : 'ul';
    const items = [...el.children].map((li) => {
      const nested = [...li.children].filter((c) => /^(UL|OL)$/.test(c.tagName));
      const own = neat([...li.childNodes].filter((c) => !nested.includes(c as Element)).map((c) => inlineBlock(c)).join(''));
      return own || nested.length ? `<li>${own}${nested.map(list).join('')}</li>` : '';
    }).join('');
    return items ? `<${tag}>${items}</${tag}>` : '';
  };
  /** Paragraphs inside a list item or a cell follow each other on lines of their own. */
  const inlineBlock = (c: Node): string => (c instanceof Element && c.matches('p,div') ? `${[...c.childNodes].map(inlineBlock).join('')}<br>` : inline(c));
  const table = (el: Element) => `<table style="width:100%;border-collapse:collapse;text-align:left">${[...el.querySelectorAll('tr')].map((tr) => `<tr>${[...tr.children].map((c) => {
    const head = c.tagName === 'TH';
    const span = ['colspan', 'rowspan'].map((a) => (c.getAttribute(a) ? ` ${a}="${esc(c.getAttribute(a)!)}"` : '')).join('');
    return `<${head ? 'th' : 'td'}${span} style="padding:0.4em 0.8em 0.4em 0;vertical-align:top;${head ? 'font-weight:600' : 'border-top:1px solid rgba(80,110,125,0.35)'}">${neat([...c.childNodes].map(inlineBlock).join(''))}</${head ? 'th' : 'td'}>`;
  }).join('')}</tr>`).join('')}</table>`;

  const walk = (root: Node, into: 'p' | 'h' | 'note' = 'p') => {
    let run = '';
    const flush = () => {
      for (const line of run.split(/(?:<br>\s*){2,}/)) {
        const s = neat(line);
        if (!s.replace(/<[^>]*>/g, '').trim()) continue;
        if (into === 'p' && BULLET.test(s.replace(/^(?:<[^>]+>)+/, ''))) parts.push({ tag: 'li', html: s.replace(/^((?:<[^>]+>)*)\s*[•▪●◦‣]\s*/, '$1') });
        else parts.push({ tag: into, html: s });
      }
      run = '';
    };
    root.childNodes.forEach((c) => {
      if (!(c instanceof Element) || !(c.matches(BLOCKS) || c.querySelector(BLOCKS))) { run += inline(c); return; }
      flush();
      const tag = c.tagName.toLowerCase();
      // Questions and comparisons are made of parts that belong together.
      if (c.matches('.inkd-quiz, .inkd-compare')) { parts.push({ tag: 'html', html: c.outerHTML }); return; }
      if (tag === 'hr') return;
      if (tag === 'ul' || tag === 'ol') { const l = list(c); if (l) parts.push({ tag: 'html', html: l }); }
      else if (tag === 'li') { const s = neat([...c.childNodes].map(inlineBlock).join('')); if (s) parts.push({ tag: 'li', html: s }); }
      else if (tag === 'table') parts.push({ tag: 'html', html: table(c) });
      else if (tag === 'pre') parts.push({ tag: 'html', html: `<pre>${esc(c.textContent ?? '')}</pre>` });
      else walk(c, tag === 'blockquote' || into === 'note' ? 'note' : /^h[1-6]$/.test(tag) ? 'h' : 'p');
    });
    flush();
  };
  walk(doc.body);

  const blocks: TidyBlock[] = [];
  const add = (kind: TidyBlock['kind'], piece: string) => {
    const last = blocks[blocks.length - 1];
    if (last && last.kind === kind && kind !== 'lead') last.html += piece; else blocks.push({ kind, html: piece });
  };
  parts.forEach((part, i) => {
    const plain = part.html.replace(/<[^>]*>/g, '');
    const strong = /^<strong>(?:(?!<\/?strong>).)*<\/strong>$/.test(part.html);
    if (i === 0 && (((part.tag === 'p' || part.tag === 'note') && strong) || part.tag === 'h') && plain.length <= 170) add('lead', `<h3>${part.html.replace(/<\/?strong>/g, '')}</h3>`);
    else if (part.tag === 'h') add('text', `<h3>${part.html.replace(/<\/?strong>/g, '')}</h3>`);
    else if (part.tag === 'note') add('note', `<p>${part.html}</p>`);
    // "Key line — …": a remark the author already set apart from the rest.
    else if (part.tag === 'p' && /^<em>[^<]{2,24}<\/em>\s*[—–:-]/.test(part.html)) add('note', `<p>${part.html}</p>`);
    else if (part.tag === 'li') {
      const last = blocks[blocks.length - 1];
      if (parts[i - 1]?.tag === 'li' && last?.kind === 'text') last.html = last.html.replace(/<\/ul>$/, `<li>${part.html}</li></ul>`);
      else add('text', `<ul><li>${part.html}</li></ul>`);
    } else add('text', part.tag === 'html' ? part.html : `<p>${part.html}</p>`);
  });
  return { blocks, pictures };
}

const LEFT = 5;
const WIDE = 90;
const FOOT = 95;
const GAP = 2.6;
/** The one text size of all pages, and how far a full page may go below it. */
const SIZES = [1.2, 1.1, 1, 0.92, 0.84, 0.76, 0.68, 0.6];
/** Height of the row of small pictures at the foot. */
const ROW = 13;
const PANEL = 'background-color:#dff3f6;color:#0b3a47;border-radius:22px;padding:0.75em 0.95em';
const dress = (b: TidyBlock, two = false) => (b.kind === 'note' ? `<div style="${PANEL}">${b.html}</div>` : two && b.kind === 'text' && !b.html.includes('<table') ? `<div style="columns:2;column-gap:2.4em">${b.html}</div>` : b.html);

type Box = { x: number; y: number; w: number; h: number };
/** Even boxes for some pictures, as large as the space allows. */
function boxes(sizes: PictureSize[], area: Box): { at: Box[]; covers: number } {
  let best: { at: Box[]; covers: number } = { at: [], covers: -1 };
  const n = sizes.length;
  for (let cols = 1; cols <= Math.min(n, 4); cols += 1) {
    const rows = Math.ceil(n / cols);
    const cw = (area.w - (cols - 1) * GAP) / cols;
    const ch = (area.h - (rows - 1) * GAP) / rows;
    if (cw < 8 || ch < 10) continue;
    let covers = 0;
    const at = sizes.map((s, i) => {
      const ratio = (s.w / s.h) * (9 / 16);
      // Small pictures are not blown up until they blur.
      const w = Math.min(cw, ch * ratio, (s.w * 2.4) / 16);
      const h = w / ratio;
      covers += w * h;
      const inRow = i >= (rows - 1) * cols ? n - (rows - 1) * cols : cols;
      const indent = ((cols - inRow) * (cw + GAP)) / 2;
      return { x: area.x + indent + (i % cols) * (cw + GAP) + (cw - w) / 2, y: area.y + Math.floor(i / cols) * (ch + GAP) + (ch - h) / 2, w, h };
    });
    if (covers > best.covers) best = { at, covers };
  }
  return best;
}

/** Title, text and pictures at their places, or null when the text cannot be shown at a readable size. */
export function layOut(title: string, blocks: TidyBlock[], pictures: (TidyPicture & PictureSize)[], measure: MeasureText, rest: (TidyPicture & PictureSize)[] = []): StageItem[] | null {
  const pc = (px: number) => (px / 900) * 100;
  const foot = rest.length ? FOOT - ROW - GAP : FOOT;
  const head = `<h1>${esc(title)}</h1>`;
  // One size for every title; only one that would run over three lines steps down.
  const titleFs = pc(measure(head, WIDE, 1)) <= 26 ? 1 : 0.8;
  const titleH = pc(measure(head, WIDE, titleFs)) + 0.4;
  const top = 5 + titleH + 1.6;
  const room = foot - top;
  const stack = (width: number, fs: number, two = false) => {
    const hs = blocks.map((b) => pc(measure(dress(b, two), width, fs)) + 0.6);
    return { hs, all: hs.reduce((a, h) => a + h, 0) + Math.max(0, blocks.length - 1) * (GAP - 1) };
  };
  type Plan = { fs: number; width: number; hs: number[]; y: number; pics: Box[]; covers: number; two?: boolean };
  const plans: Plan[] = [];
  const offer = (p: Plan) => { plans.push(p); };
  const sizes = pictures.map(({ w, h }) => ({ w: w || 16, h: h || 9 }));

  if (!blocks.length) offer({ fs: 1, width: WIDE, hs: [], y: top, pics: boxes(sizes, { x: LEFT, y: top, w: WIDE, h: room }).at, covers: 1 });
  else for (const fs of SIZES) {
    if (!sizes.length) {
      const s = stack(WIDE, fs);
      if (s.all <= room) { offer({ fs, width: WIDE, hs: s.hs, y: top, pics: [], covers: 1 }); break; }
      continue;
    }
    for (const width of [47, 38, 58]) {
      const s = stack(width, fs);
      if (s.all > room) continue;
      const area = { x: LEFT + width + 3, y: top, w: WIDE - width - 3, h: room };
      const pics = boxes(sizes, area);
      // Text and pictures start level, at the same height on every page.
      const up = Math.min(...pics.at.map((b) => b.y)) - top;
      offer({ fs, width, hs: s.hs, y: top, pics: pics.at.map((b) => ({ ...b, y: b.y - up })), covers: pics.covers });
    }
    const s = stack(WIDE, fs);
    const left = room - s.all - GAP;
    if (left >= 24) {
      const pics = boxes(sizes, { x: LEFT, y: top + s.all + GAP, w: WIDE, h: left });
      offer({ fs, width: WIDE, hs: s.hs, y: top, pics: pics.at, covers: pics.covers });
    }
  }
  // A long list of short lines reads better in two columns than in tiny letters.
  if (blocks.length && !plans.some((p) => p.fs >= 0.76)) for (const fs of SIZES) {
    const s = stack(WIDE, fs, true);
    const left = room - s.all - GAP;
    if (sizes.length ? left < 24 : s.all > room) continue;
    const pics = sizes.length ? boxes(sizes, { x: LEFT, y: top + s.all + GAP, w: WIDE, h: left }) : { at: [], covers: 1 };
    offer({ fs, width: WIDE, hs: s.hs, y: top, pics: pics.at, covers: pics.covers, two: true });
    if (!sizes.length) break;
  }
  // The usual size, unless it would leave the pictures much smaller than they could be.
  const sound = plans.filter((p) => p.pics.length === pictures.length);
  const most = Math.max(0, ...sound.filter((p) => p.fs >= 0.84).map((p) => p.covers));
  const good = sound.filter((p) => p.covers >= most * 0.6);
  const fs = Math.max(...good.map((p) => p.fs));
  const plan = good.filter((p) => p.fs === fs).sort((a, b) => b.covers - a.covers)[0];
  if (!plan || plan.pics.length !== pictures.length) return null;

  const items: StageItem[] = [{ id: 'title', type: 'text', html: head, x: LEFT, y: 5, w: WIDE, h: titleH, z: 1, fs: titleFs }];
  let y = plan.y;
  blocks.forEach((b, i) => {
    items.push({ id: `t${i}`, type: 'text', html: dress(b, plan.two), x: LEFT, y, w: plan.width, h: plan.hs[i], z: items.length + 1, fs: plan.fs });
    y += plan.hs[i] + GAP - 1;
  });
  pictures.forEach((p, i) => items.push({ id: `p${i}`, type: 'image', html: p.src, alt: p.alt, cls: p.cls, ...plan.pics[i], z: items.length + 1 }));
  // What else belongs to the page stays in sight, small, in one row.
  if (rest.length) {
    const gap = Math.min(1.4, 14 / rest.length);
    const slot = Math.min(16, (WIDE - gap * (rest.length - 1)) / rest.length);
    let x = LEFT;
    rest.forEach((p, i) => {
      const ratio = ((p.w || 16) / (p.h || 9)) * (9 / 16);
      const w = Math.min(slot, ROW * ratio);
      const h = w / ratio;
      items.push({ id: `r${i}`, type: 'image', html: p.src, alt: p.alt, cls: p.cls, x, y: FOOT - h, w, h, z: items.length + 1 });
      x += w + gap;
    });
  }
  return items;
}

export interface TidyTools {
  measure: MeasureText;
  sizeOf: (src: string) => Promise<PictureSize>;
  /** Everything attached to the page, in its order. */
  attached: MediaItem[];
  /** The whole library, to know a picture again that is not attached. */
  library?: MediaItem[];
}

const asPicture = (m: MediaItem): TidyPicture => ({ src: placedPicture(m) ?? '', alt: m.display_name, cls: placedClass(m) });

export async function tidyPage(title: string, html: string, tools: TidyTools): Promise<Tidied> {
  if (isStageHtml(html)) return { kept: 'placed' };
  const page = readPage(html);
  // A picture that is also attached is the same thing, not a second one.
  const byPath = new Map([...(tools.library ?? []), ...tools.attached].map((m) => [m.storage_path || storagePathFromUrl(m.url), m] as const).filter(([k]) => !!k));
  const pictures: TidyPicture[] = page.pictures.length
    ? page.pictures.map((p) => { const m = p.cls ? undefined : byPath.get(storagePathFromUrl(p.src) ?? ''); return m ? { ...p, cls: placedClass(m) } : p; })
    : tools.attached.filter((m) => m.type !== 'audio').slice(0, 4).map(asPicture);
  // The same file uploaded twice is one picture; everything else attached stays in sight.
  const shown = new Set(pictures.map((p) => placedId(p.cls)));
  const alike = (m: MediaItem) => `${m.type}|${m.file_size || m.id}`;
  const seen = new Set([...byPath.values()].filter((m) => shown.has(m.id)).map(alike));
  const rest = tools.attached.filter((m) => !shown.has(m.id) && !seen.has(alike(m)) && !!seen.add(alike(m))).map(asPicture);
  if (!page.blocks.length && !pictures.length && !rest.length) return { kept: 'empty' };

  const before = lettersOf(sanitizeHtml(html));
  // A heading that only repeats the page's title would stand there twice.
  const first = page.blocks[0];
  const doubled = first?.kind === 'lead' && lettersOf(first.html).toLowerCase() === letters(title).toLowerCase();
  const blocks = doubled ? page.blocks.slice(1) : page.blocks;
  if (letters(page.blocks.map((b) => lettersOf(b.html)).join('')) !== before) return { kept: 'unsure' };

  const size = (list: TidyPicture[]) => Promise.all(list.map(async (p) => ({ ...p, ...(await tools.sizeOf(p.src)) })));
  const [big, small] = [await size(pictures), await size(rest)];
  let items = layOut(title, blocks, big, tools.measure, small);
  // A page full of words keeps them readable; its pictures then stand small at the foot.
  const letter = (list: StageItem[] | null) => list?.find((i) => i.id === 't0')?.fs ?? 0;
  if (big.length && blocks.length && letter(items) < 0.76) {
    const wordy = layOut(title, blocks, [], tools.measure, [...big, ...small]);
    if (letter(wordy) >= letter(items) + 0.15) items = wordy;
  }
  if (!items) return { kept: 'long' };
  return { html: canonicalizeHtmlMedia(serializeStage(items)) };
}

/** Measures in the page itself, with the very styles it will be shown with. */
export function textMeter(): { measure: MeasureText; end: () => void } {
  const host = document.createElement('div');
  host.setAttribute('aria-hidden', 'true');
  host.style.cssText = 'position:fixed;left:-9999px;top:0;width:1600px;height:900px;visibility:hidden;pointer-events:none;contain:strict';
  host.innerHTML = '<div class="inkd-text-template"><div class="inkd-stage"><div class="inkd-stage-item" style="left:0;top:0"></div></div></div>';
  document.body.appendChild(host);
  const box = host.querySelector<HTMLElement>('.inkd-stage-item')!;
  const known = new Map<string, number>();
  return {
    measure: (html, width, fs) => {
      const key = `${width}|${fs}|${html}`;
      let h = known.get(key);
      if (h === undefined) {
        box.style.width = `${width}%`; box.style.fontSize = `${fs}em`; box.style.height = 'auto';
        box.innerHTML = html;
        h = box.getBoundingClientRect().height;
        known.set(key, h);
      }
      return h;
    },
    end: () => host.remove(),
  };
}

export function pictureSize(src: string): Promise<PictureSize> {
  return new Promise((done) => {
    const img = new window.Image();
    const none = { w: 1600, h: 900 };
    const t = window.setTimeout(() => done(none), 5000);
    img.onload = () => { clearTimeout(t); done(img.naturalWidth && img.naturalHeight ? { w: img.naturalWidth, h: img.naturalHeight } : none); };
    img.onerror = () => { clearTimeout(t); done(none); };
    img.src = src;
  });
}
