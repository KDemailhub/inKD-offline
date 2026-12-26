/**
 * What counts as a 3D lesson: a small web page (often made in Claude) that
 * carries everything it needs. Accepted as one .html file, or as a .zip with
 * an index.html. A lesson that would load code from the internet is refused
 * at import, in plain words, instead of failing in front of a class.
 *
 * Stored lessons are always a .zip; `lessonRouter.ts` serves them.
 */
import type JSZipType from 'jszip';

export const MAX_LESSON_BYTES = 50 * 1024 * 1024;
const MAX_FILES = 2000;
const MAX_SCAN_CHARS = 8 * 1024 * 1024;

export type LessonCheck =
  | { ok: true; file: File; cover: Blob | null }
  | { ok: false; error: string };

export function looksLikeLessonName(name: string): boolean {
  return /\.(zip|html?)$/i.test(name.trim());
}

/** Opened inside the app as a live thing, and shown elsewhere as a still. */
export function isLive3d(type: string | null | undefined): boolean {
  return type === 'model' || type === 'lesson';
}

const FONT_HOSTS = /^(fonts\.googleapis\.com|fonts\.gstatic\.com|fonts\.bunny\.net|use\.typekit\.net)$/i;

function hostOf(url: string): string {
  try { return new URL(url, 'https://x.invalid').hostname; } catch { return ''; }
}

/** Addresses this page or script would load code or styling from. Fonts are left out: the page falls back to a built-in one. */
export function webCodeIn(name: string, text: string): string[] {
  const found = new Set<string>();
  const add = (u: string) => { if (!FONT_HOSTS.test(hostOf(u))) found.add(u); };
  let code = text;
  if (/\.html?$/i.test(name)) {
    code = text.replace(/<!--[\s\S]*?-->/g, '');
    for (const m of code.matchAll(/<script\b[^>]*?\bsrc\s*=\s*["']?\s*((?:https?:)?\/\/[^"'\s>]+)/gi)) add(m[1]);
    for (const m of code.matchAll(/<link\b[^>]*>/gi)) {
      const href = /\bhref\s*=\s*["']?\s*((?:https?:)?\/\/[^"'\s>]+)/i.exec(m[0]);
      if (href && /\brel\s*=\s*["']?[^"'>]*(stylesheet|modulepreload)/i.test(m[0])) add(href[1]);
    }
    for (const m of code.matchAll(/<script\b[^>]*type\s*=\s*["']?importmap["']?[^>]*>([\s\S]*?)<\/script>/gi)) {
      for (const u of m[1].matchAll(/https?:\/\/[^"'\s]+/g)) add(u[0]);
    }
  }
  const imports = /(?:\bfrom\s*|\bimport\s*\(?\s*|\bimportScripts\s*\(\s*)["'`](https?:\/\/[^"'`\s]+)["'`]/g;
  for (const m of code.matchAll(imports)) add(m[1]);
  return [...found];
}

function rootOf(names: string[]): string | null {
  if (names.includes('index.html')) return '';
  const tops = new Set(names.map((n) => n.slice(0, n.indexOf('/') + 1)));
  const [top] = tops;
  return tops.size === 1 && top && names.includes(`${top}index.html`) ? top : null;
}

function needsWeb(urls: string[]): string {
  const file = urls[0].split(/[?#]/)[0].split('/').filter(Boolean).pop() || 'a file';
  const more = urls.length > 1 ? ` and ${urls.length - 1} more` : '';
  return `This lesson needs the internet: it loads ${file} from ${hostOf(urls[0])}${more}. `
    + 'In Claude, ask: "Make this one offline HTML file with every library inside it", then add that file.';
}

/** Check an import and return the .zip to store. Never changes the original. */
export async function prepareLesson(file: File): Promise<LessonCheck> {
  if (file.size > MAX_LESSON_BYTES) {
    return { ok: false, error: `This lesson is ${Math.round(file.size / 1024 / 1024)} MB. The limit is ${MAX_LESSON_BYTES / 1024 / 1024} MB.` };
  }
  const { default: JSZip } = await import('jszip');

  if (/\.html?$/i.test(file.name)) {
    const text = await file.text();
    if (!/<(!doctype|html|head|body|script|canvas|div)\b/i.test(text)) {
      return { ok: false, error: 'This file is named .html but is not a web page.' };
    }
    const web = webCodeIn('index.html', text);
    if (web.length) return { ok: false, error: needsWeb(web) };
    const zip = new JSZip();
    zip.file('index.html', text);
    const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
    return { ok: true, cover: null, file: new File([blob], file.name.replace(/\.html?$/i, '.zip'), { type: 'application/zip' }) };
  }

  let zip: JSZipType;
  try {
    zip = await JSZip.loadAsync(file);
  } catch {
    return { ok: false, error: 'This .zip file could not be opened. It may be damaged or password-protected.' };
  }
  const names = Object.keys(zip.files).filter(
    (n) => !zip.files[n].dir && !n.startsWith('__MACOSX/') && !/(^|\/)\.DS_Store$/.test(n),
  );
  if (names.length > MAX_FILES) return { ok: false, error: `This lesson has more than ${MAX_FILES} files inside.` };
  const root = rootOf(names);
  if (root === null) {
    return { ok: false, error: 'This .zip is not a 3D lesson: it has no index.html at the top.' };
  }
  const web: string[] = [];
  for (const n of names) {
    if (!/\.(html?|m?js)$/i.test(n)) continue;
    const text = await zip.files[n].async('string');
    if (text.length <= MAX_SCAN_CHARS) web.push(...webCodeIn(n, text));
  }
  if (web.length) return { ok: false, error: needsWeb(web) };

  const coverName = names.find((n) => /^cover\.(png|jpe?g|webp)$/i.test(n.slice(root.length)));
  let cover: Blob | null = null;
  if (coverName) {
    const ext = coverName.split('.').pop()!.toLowerCase();
    cover = new Blob([await zip.files[coverName].async('arraybuffer')], { type: `image/${ext === 'jpg' ? 'jpeg' : ext}` });
  }
  return { ok: true, cover, file: new File([file], file.name, { type: 'application/zip' }) };
}
