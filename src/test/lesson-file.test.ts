import { describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import { looksLikeLessonName, prepareLesson, webCodeIn } from '@/lib/media/lessonFile';
import { lessonAddress } from '@/components/media/LessonViewer';

// jsdom's File has no text(); every browser does.
File.prototype.text ??= function text(this: File) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = reject;
    r.readAsText(this);
  });
};

const zipOf = async (files: Record<string, string>, name = 'lesson.zip') => {
  const zip = new JSZip();
  Object.entries(files).forEach(([n, text]) => zip.file(n, text));
  return new File([await zip.generateAsync({ type: 'arraybuffer' })], name);
};
const refused = async (file: File) => {
  const r = await prepareLesson(file);
  return r.ok === false ? r.error : null;
};

describe('3D lesson import', () => {
  it('recognises lesson files by name', () => {
    expect(['a.zip', 'B.HTML', 'c.htm'].every(looksLikeLessonName)).toBe(true);
    expect(['a.glb', 'zip', 'a.html.png'].some(looksLikeLessonName)).toBe(false);
  });

  it('accepts a self-contained zip, at the top or inside one folder', async () => {
    expect(await refused(await zipOf({ 'index.html': '<script src="three.min.js"></script>', 'three.min.js': '// https://threejs.org' }))).toBeNull();
    expect(await refused(await zipOf({ 'skull/index.html': '<b>hi</b>', 'skull/app.js': '', '__MACOSX/._x': '' }))).toBeNull();
  });

  it('turns a single web page into a zip', async () => {
    const r = await prepareLesson(new File(['<!DOCTYPE html><canvas></canvas>'], 'Jaw.html'));
    if (r.ok === false) throw new Error(r.error);
    expect(r.file.name).toBe('Jaw.zip');
    expect(r.file.type).toBe('application/zip');
  });

  it('refuses things that are not lessons', async () => {
    expect(await refused(await zipOf({ 'scan1.dcm': '' }))).toMatch(/no index\.html/);
    expect(await refused(new File(['nonsense'], 'x.zip'))).toMatch(/could not be opened/);
    expect(await refused(new File(['just words'], 'x.html'))).toMatch(/not a web page/);
  });

  it('refuses lessons that load code from the internet, and says from where', async () => {
    const cdn = 'https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js';
    expect(await refused(new File([`<html><script src="${cdn}"></script>`], 'x.html'))).toMatch(/three\.min\.js from cdnjs\.cloudflare\.com/);
    expect(await refused(await zipOf({ 'index.html': '<p>', 'app.js': 'import * as T from "https://esm.sh/three"' }))).toMatch(/esm\.sh/);
  });

  it('finds every way of loading code, and ignores links, comments and fonts', () => {
    const page = (s: string) => webCodeIn('index.html', s);
    expect(page('<script type="importmap">{"imports":{"three":"https://unpkg.com/three"}}</script>')).toEqual(['https://unpkg.com/three']);
    expect(page('<link rel="stylesheet" href="//cdn.example/x.css">')).toEqual(['//cdn.example/x.css']);
    expect(page('<script>const a = await import("https://a.example/m.js")</script>')).toEqual(['https://a.example/m.js']);
    expect(page('<a href="https://doi.org/1">source</a><!-- <script src="https://a.example/x.js"></script> -->')).toEqual([]);
    expect(page('<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Figtree">')).toEqual([]);
  });

  it('builds the sealed address from the signed media link', () => {
    const a = lessonAddress('/api/storage/media/object/inkd/u1/How%20it%20grows.zip?token=T_-1&exp=99');
    expect(a).toMatch(/^\/api\/lesson\/99\.T_-1\.[\w-]+\/index\.html$/);
    expect(Buffer.from(a!.split('/')[3].split('.')[2], 'base64url').toString()).toBe('inkd/u1/How it grows.zip');
    expect(lessonAddress('/api/storage/media/object/x.zip')).toBeNull();
  });
});
