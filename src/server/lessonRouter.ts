/**
 * Serves 3D lessons: small web pages packed in a .zip, kept in the media
 * library like any other file and opened inside a sealed frame.
 *
 * The seal is set here, by the server, so it does not depend on the page that
 * shows the lesson:
 *   - `sandbox allow-scripts` gives the lesson an origin of its own, so it can
 *     never read inKD's sign-in, storage or pages.
 *   - every address other than the lesson's own files is refused: no internet,
 *     and no inKD data.
 *
 * The address carries the same signature as any other media link, placed in the
 * path (not the query) so the lesson's relative links keep working.
 */
import { Router } from 'express';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { blobFilePath } from './blobFiles.ts';
import { LESSON_BRIDGE } from './lessonBridge.ts';
import { verifyObjectToken } from './storageRouter.ts';
import { ZipError, lessonRoot, readZipDirectory, readZipEntry, type ZipEntry } from './zipReader.ts';

interface OpenLesson {
  stamp: string;
  root: string;
  entries: Map<string, ZipEntry>;
}

const opened = new Map<string, OpenLesson>();
const MAX_OPENED = 8;

async function openLesson(file: string): Promise<OpenLesson | null> {
  const stat = await fsp.stat(file);
  const stamp = `${stat.mtimeMs.toString(36)}-${stat.size.toString(36)}`;
  const hit = opened.get(file);
  if (hit?.stamp === stamp) return hit;
  const entries = await readZipDirectory(file);
  const root = lessonRoot(entries.keys());
  if (root === null) return null;
  const lesson = { stamp, root, entries };
  opened.delete(file);
  opened.set(file, lesson);
  if (opened.size > MAX_OPENED) opened.delete(opened.keys().next().value!);
  return lesson;
}

export function lessonPolicy(own: string): string {
  return [
    "default-src 'none'",
    `script-src ${own} 'unsafe-inline' 'unsafe-eval' blob: data:`,
    `style-src ${own} 'unsafe-inline' blob: data:`,
    `img-src ${own} blob: data:`,
    `media-src ${own} blob: data:`,
    `font-src ${own} blob: data:`,
    `connect-src ${own} blob: data:`,
    `worker-src ${own} blob: data:`,
    "frame-src 'none'",
    "object-src 'none'",
    "form-action 'none'",
    "base-uri 'none'",
    "frame-ancestors 'self'",
    'sandbox allow-scripts allow-pointer-lock',
  ].join('; ');
}

/** The bridge has to run before any script of the lesson itself. */
export function withBridge(html: string): string {
  const tag = `<script>${LESSON_BRIDGE}</script>`;
  const at =
    /<head(?:\s[^>]*)?>/i.exec(html) ?? /<html(?:\s[^>]*)?>/i.exec(html) ?? /^\s*<!doctype[^>]*>/i.exec(html);
  const cut = at ? at.index + at[0].length : 0;
  return html.slice(0, cut) + tag + html.slice(cut);
}

export const lessonRouter = Router();

lessonRouter.get('/lesson/:key/{*file}', async (req, res) => {
  const key = String(req.params['key']);
  const [exp = '', token = '', encoded = ''] = key.split('.');
  const objectPath = Buffer.from(encoded, 'base64url').toString('utf8');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  if (!objectPath || !verifyObjectToken('media', objectPath, token, exp)) {
    res.status(401).type('txt').send('This lesson link has expired. Close the lesson and open it again.');
    return;
  }
  const own = `${req.protocol}://${req.get('host')}/api/lesson/${key}/`;
  res.setHeader('Content-Security-Policy', lessonPolicy(own));
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), display-capture=(), usb=(), serial=(), hid=(), midi=()');
  // The sealed page has no origin, so its own files count as cross-origin.
  res.setHeader('Access-Control-Allow-Origin', '*');

  const parts = (req.params as Record<string, unknown>)['file'];
  const wanted = (Array.isArray(parts) ? parts.join('/') : String(parts ?? '')) || 'index.html';
  try {
    const file = blobFilePath('media', objectPath);
    const lesson = await openLesson(file);
    const entry = lesson?.entries.get(lesson.root + wanted);
    if (!lesson || !entry) {
      res.status(404).type('txt').send('Not in this lesson.');
      return;
    }
    const isPage = /\.html?$/i.test(entry.name);
    if (!isPage) {
      res.setHeader('ETag', `"${lesson.stamp}-${entry.crc.toString(36)}"`);
      res.setHeader('Cache-Control', 'private, no-cache');
      if (req.fresh) {
        res.status(304).end();
        return;
      }
    } else {
      res.setHeader('Cache-Control', 'no-store');
    }
    const body = await readZipEntry(file, entry);
    res.type(isPage ? 'html' : path.extname(entry.name) || 'application/octet-stream');
    res.send(isPage ? withBridge(body.toString('utf8').replace(/^\uFEFF/, '')) : body);
  } catch (err: any) {
    if (err?.code === 'ENOENT') res.status(404).type('txt').send('The lesson file is missing.');
    else if (err instanceof ZipError) res.status(422).type('txt').send(err.message);
    else {
      console.error('[lesson] read failed:', err);
      res.status(500).type('txt').send('The lesson could not be read.');
    }
  }
});
