/**
 * Pages of glass: how a see-through page is tinted, and which letters stay
 * easy to read on it, whatever is behind.
 */
import type { Tone } from './walls';

export type RGB = [number, number, number];
const channel = (v: number) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
/** Brightness as the eye sees it, 0–1. */
export const luma = ([r, g, b]: RGB) => 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
export const contrast = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
export const mix = (a: RGB, b: RGB, k: number): RGB => [0, 1, 2].map((i) => a[i] + (b[i] - a[i]) * k) as RGB;
export const css = (c: RGB, a = 1) => `rgb(${c.map(Math.round).join(' ')} / ${Number(a.toFixed(3))})`;

export function toHsl([r, g, b]: RGB): [number, number, number] {
  const [x, y, z] = [r / 255, g / 255, b / 255];
  const [hi, lo] = [Math.max(x, y, z), Math.min(x, y, z)];
  const l = (hi + lo) / 2;
  if (hi === lo) return [0, 0, l];
  const d = hi - lo;
  const h = hi === x ? (y - z) / d + (y < z ? 6 : 0) : hi === y ? (z - x) / d + 2 : (x - y) / d + 4;
  return [h * 60, l > 0.5 ? d / (2 - hi - lo) : d / (hi + lo), l];
}
export function fromHsl([h, s, l]: [number, number, number]): RGB {
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => { const k = (n + h / 30) % 12; return (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))) * 255; };
  return [f(0), f(8), f(4)];
}
/** `rgb()`, `rgba()` in either notation, `#hex` or `hsl(...)` as the browser reports it; null for anything else. */
export function readColour(text: string): { c: RGB; a: number } | null {
  const hex = /^#([\da-f]{3,8})$/i.exec(text.trim());
  if (hex) {
    const h = hex[1].length < 6 ? [...hex[1]].map((x) => x + x).join('') : hex[1];
    return { c: [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as RGB, a: h.length === 8 ? parseInt(h.slice(6), 16) / 255 : 1 };
  }
  const m = /^(rgb|hsl)a?\(([^)]+)\)$/i.exec(text.trim());
  if (!m) return null;
  const n = m[2].split(/[\s,/]+/).filter(Boolean).map((x) => (x.endsWith('%') && m[1] !== 'hsl' ? parseFloat(x) * 2.55 : parseFloat(x)));
  if (n.length < 3 || n.some((x) => !Number.isFinite(x))) return null;
  const last = m[2].split(/[\s,/]+/).filter(Boolean)[3];
  const a = last === undefined ? 1 : last.endsWith('%') ? parseFloat(last) / 100 : parseFloat(last);
  return { c: m[1].toLowerCase() === 'hsl' ? fromHsl([((n[0] % 360) + 360) % 360, n[1] / 100, n[2] / 100]) : [n[0], n[1], n[2]], a };
}

/** The same colour, lighter or darker, until it can be read on `on` (a brightness). */
export function readable(c: RGB, on: number, least = 4.5): RGB {
  if (contrast(luma(c), on) >= least) return c;
  const [h, s, l] = toHsl(c);
  const up = contrast(1, on) >= contrast(0, on);
  for (let i = 1; i <= 24; i++) {
    const k = i / 24;
    const next = fromHsl([h, s * (1 - k * 0.35), up ? l + (1 - l) * k : l * (1 - k)]);
    if (contrast(luma(next), on) >= least) return next;
  }
  return up ? [255, 255, 255] : [10, 14, 22];
}

export interface Glass {
  dark: boolean;
  tint: RGB;
  alpha: number;
  /** Brightness behind the letters: glass and background together, at its least helpful. */
  behind: number;
  ink: RGB;
  soft: RGB;
  /** 0–1: how much help the letters need from a shade of their own. */
  halo: number;
}

/**
 * `see` 0 = paper, 1 = nothing but letters. The glass takes the side of the
 * background: dark behind gives smoked glass with light letters, bright behind
 * gives milk glass with dark ones. A page's own colour keeps its hue.
 */
export function glassOf(paper: RGB, tone: Tone, see: number): Glass {
  const middle = (tone.low + tone.high) / 2;
  const dark = see <= 0 ? luma(paper) < 0.3 : contrast(1, middle) >= contrast(0.01, middle);
  const [h, s, l] = toHsl(paper);
  // Paper turns to glass within the first steps of the slider, so nothing jumps.
  const tint = see <= 0 || (dark ? luma(paper) < 0.09 : luma(paper) > 0.6) ? paper : fromHsl(dark ? [h, Math.min(s, 0.42), Math.min(l, 0.1)] : [h, Math.min(s, 0.5), Math.max(l, 0.95)]);
  const alpha = 1 - Math.min(1, Math.max(0, see));
  const worst = dark ? tone.high : tone.low;
  const g = luma(tint);
  // Mixed the way the screen mixes them, on the scale the eye uses.
  const curve = (v: number) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
  const back = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  const behind = back(curve(worst) * (1 - alpha) + curve(g) * alpha);
  const ink: RGB = dark ? [244, 247, 252] : [14, 22, 36];
  const reach = contrast(luma(ink), behind);
  const halo = see <= 0 ? 0 : Math.min(1, Math.max(0.12, (9 - reach) / 6));
  // The shade round the letters darkens what is behind them, so colours are judged with it.
  const shaded = back(curve(behind) * (1 - halo * 0.45) + curve(g) * halo * 0.45);
  return { dark, tint, alpha, behind: shaded, ink, soft: dark ? [198, 208, 224] : [62, 74, 94], halo };
}

/** Colour variables of the app for everything on such a page. */
export function glassVars(g: Glass): Record<string, string> {
  const v = (c: RGB) => { const [h, s, l] = toHsl(c); return `${h.toFixed(1)} ${(s * 100).toFixed(1)}% ${(l * 100).toFixed(1)}%`; };
  const vars: Record<string, string> = { '--foreground': v(g.ink), '--muted-foreground': v(g.soft), '--background': v(g.tint), '--card': v(g.tint), '--card-foreground': v(g.ink), '--border': g.dark ? '215 25% 70% / 0.35' : '215 25% 30% / 0.25', color: css(g.ink) };
  if (g.halo > 0) {
    const k = g.halo;
    vars['--page-halo'] = `0 0 0.09em ${css(g.tint, 0.55 * k)}, 0 0 0.45em ${css(g.tint, 0.75 * k)}, 0 0 1.1em ${css(g.tint, 0.55 * k)}`;
  }
  return vars;
}

/**
 * Letters with a colour of their own, given by the author or a template, are
 * nudged until they can be read on the glass. Pale boxes on smoked glass turn
 * to a lighter pane of the same glass; other boxes keep their colour, and the
 * letters are judged against the box they are in.
 *
 * Returns the way back: everything in the colour it had.
 */
export function suitLetters(root: HTMLElement, g: Glass): () => void {
  const back: (() => void)[] = [];
  const boxes = new Map<Element, number | null>();
  if (g.dark && g.alpha < 1) {
    for (const el of root.querySelectorAll<HTMLElement>('*')) {
      const own = readColour(getComputedStyle(el).backgroundColor);
      // A picture or drawing may need the white it stands on.
      if (!own || own.a < 0.5 || luma(own.c) < 0.62 || !el.textContent?.trim() || el.querySelector('img,svg,canvas,video,iframe')) continue;
      const was = el.getAttribute('style');
      const [h, s] = toHsl(own.c);
      el.style.setProperty('background-color', css(fromHsl([h, Math.min(s, 0.7), 0.86]), 0.15), 'important');
      back.push(() => (was === null ? el.removeAttribute('style') : el.setAttribute('style', was)));
    }
  }
  const under = (el: Element): number => {
    if (el === root) return g.behind;
    const known = boxes.get(el);
    if (known !== undefined && known !== null) return known;
    const style = getComputedStyle(el);
    const own = readColour(style.backgroundColor);
    let on: number;
    if (own && own.a > 0.04) on = own.a > 0.96 ? luma(own.c) : luma(own.c) * own.a + under(el.parentElement!) * (1 - own.a);
    else {
      const first = /gradient/.test(style.backgroundImage) ? readColour(/(rgba?\([^)]+\))/.exec(style.backgroundImage)?.[1] ?? '') : null;
      on = first && first.a > 0.5 ? luma(first.c) : under(el.parentElement!);
    }
    boxes.set(el, on);
    return on;
  };
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const seen = new Set<Element>();
  for (let t = walk.nextNode(); t; t = walk.nextNode()) {
    const el = t.parentElement;
    if (!el || !t.nodeValue?.trim() || seen.has(el) || /^(STYLE|SCRIPT)$/.test(el.tagName)) continue;
    seen.add(el);
    const style = getComputedStyle(el);
    const c = readColour(style.color);
    if (!c) continue;
    const on = under(el);
    const large = parseFloat(style.fontSize) >= 30;
    if (contrast(luma(c.c), on) < (large ? 3 : 4.5)) {
      const was = el.getAttribute('style');
      el.style.setProperty('color', css(readable(c.c, on, large ? 3.4 : 5), Math.max(0.92, c.a)), 'important');
      back.push(() => (was === null ? el.removeAttribute('style') : el.setAttribute('style', was)));
    }
    // Letters in a solid box need no shade of their own.
    if (g.halo && Math.abs(on - g.behind) > 0.12) { const was = el.getAttribute('style'); el.style.textShadow = 'none'; back.push(() => (was === null ? el.removeAttribute('style') : el.setAttribute('style', was))); }
  }
  return () => back.reverse().forEach((f) => f());
}
