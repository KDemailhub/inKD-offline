/**
 * Covering names and faces in pictures.
 *
 * A cover is painted into the picture file itself, under the same address, so
 * it holds everywhere at once: pages, the 3D space, the podcast, thumbnails and
 * saved files. The untouched original waits in a bucket that no link can reach.
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';
import { Router } from 'express';
import { pool } from '../db/index.ts';
import { requireAuth, type AuthRequest } from '../middleware/auth.ts';
import { LOOK_VERSION, judge, type Box, type Looked, type Privacy } from '../lib/privacy/found.ts';
import { blobFilePath, commitBlob, deleteBlob, discardTempBlob, writeTempBlob } from './blobFiles.ts';
import { canWriteTable } from './rbac.ts';
import { buildWriteVisibilityClauses } from './visibility.ts';
import { buildSignedObjectUrl } from './storageRouter.ts';

export const ORIGINALS = 'originals';
const here = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.basename(here) === 'dist-server' ? path.dirname(here) : path.resolve(here, '../..');
const SCRIPT = path.join(ROOT, 'electron', 'picture-look.ps1');
const canLook = process.platform === 'win32' && fs.existsSync(SCRIPT);

export const privacyRouter = Router();

interface Row { id: string; storage_path: string; metadata: Record<string, unknown> | null }
async function writable(req: AuthRequest, where: string, values: unknown[]): Promise<Row[]> {
  const actor = req.actor!;
  if (!canWriteTable(actor, 'media_items', 'update')) return [];
  const params = [...values];
  const mine = buildWriteVisibilityClauses(actor, 'media_items', new Set(['admin_name', 'id']), params);
  const { rows } = await pool.query(
    `SELECT "id", "storage_path", "metadata" FROM "media_items" WHERE ${[where, ...mine].join(' AND ')}`, params);
  return rows as Row[];
}
/** Changes some keys of the metadata and leaves everything else as it is. */
async function note(id: string, patch: Record<string, unknown>, drop: string[] = [], size?: number) {
  const { rows } = await pool.query(
    `UPDATE "media_items" SET "metadata" = ((CASE WHEN jsonb_typeof("metadata") = 'object' THEN "metadata" ELSE '{}'::jsonb END) - $3::text[]) || $2::jsonb,
       "file_size" = COALESCE($4, "file_size"), "updated_at" = NOW() WHERE "id" = $1 RETURNING "metadata", "file_size"`,
    [id, JSON.stringify(patch), drop, size ?? null]);
  return rows[0] as { metadata: Record<string, unknown>; file_size: number };
}

/** Reads a batch of pictures with what Windows has built in. Pictures it cannot open are simply left out. */
async function look(files: string[]): Promise<Map<string, Looked>> {
  const list = path.join(os.tmpdir(), `inkd-look-${process.pid}-${Date.now()}.txt`);
  await fsp.writeFile(list, files.join('\r\n'), 'utf8');
  const out = new Map<string, Looked>();
  try {
    await new Promise<void>((resolve) => {
      const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', SCRIPT, list], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
      const late = setTimeout(() => child.kill(), 20_000 + files.length * 3_000);
      readline.createInterface({ input: child.stdout }).on('line', (text) => {
        try { const r = JSON.parse(text); if (r.p && !r.e) out.set(r.p, { lines: r.lines ?? [], faces: r.faces ?? [] }); } catch { /* not ours */ }
      });
      child.on('error', () => { clearTimeout(late); resolve(); });
      child.on('close', () => { clearTimeout(late); resolve(); });
    });
  } finally {
    await fsp.rm(list, { force: true });
  }
  return out;
}

let looking: Promise<unknown> = Promise.resolve();

/** Looks at pictures nobody has looked at yet, a few at a time. The screen asks again while `left` is above zero. */
privacyRouter.post('/privacy/look', requireAuth, async (req: AuthRequest, res) => {
  if (!canLook) { res.json({ supported: false, looked: [], left: 0 }); return; }
  const work = looking.then(async () => {
    const rows = await writable(req, `"type" = 'image' AND "is_deleted" = FALSE AND "file_missing" = FALSE
      AND "storage_path" !~* '\\.(svg|gif)$' AND COALESCE(("metadata"->'privacy'->>'v')::int, 0) < ${LOOK_VERSION}`, []);
    const batch = rows.slice(0, 40);
    const byFile = new Map(batch.map((r) => [blobFilePath('media', r.storage_path), r]));
    const seen = batch.length ? await look([...byFile.keys()]) : new Map<string, Looked>();
    const looked: { id: string; metadata: unknown }[] = [];
    // Nothing at all came back: Windows refused, so try again another day instead of calling everything fine.
    if (batch.length && !seen.size) return { supported: false, looked, left: 0 };
    for (const [file, row] of byFile) {
      const s = seen.get(file);
      const privacy: Privacy = { v: LOOK_VERSION, found: s ? judge(s) : [] };
      looked.push({ id: row.id, metadata: (await note(row.id, { privacy })).metadata });
    }
    return { supported: true, looked, left: rows.length - batch.length };
  });
  looking = work.catch(() => {});
  try { res.json(await work); } catch (err: any) {
    console.error('[privacy] look failed:', err);
    res.status(500).json({ error: err?.message || 'The pictures could not be checked' });
  }
});

const one = async (req: AuthRequest) => (await writable(req, '"id" = $1', [String(req.params['id'] ?? '')]))[0];
const readBoxes = (text: unknown): Box[] | null => {
  try {
    const b = JSON.parse(String(text));
    return Array.isArray(b) && b.length > 0 && b.length <= 200 && b.every((x) => Array.isArray(x) && x.length === 4 && x.every((n) => Number.isFinite(n) && n >= 0 && n <= 1)) ? b : null;
  } catch { return null; }
};
const exists = (file: string) => fsp.access(file).then(() => true, () => false);

/** The picture as it was before any cover: only for somebody who may change it. */
privacyRouter.get('/privacy/original/:id', requireAuth, async (req: AuthRequest, res) => {
  const row = await one(req);
  if (!row) { res.status(404).json({ error: 'Picture not found' }); return; }
  const kept = blobFilePath(ORIGINALS, row.storage_path);
  res.setHeader('Content-Type', 'application/octet-stream');
  res.sendFile((await exists(kept)) ? kept : blobFilePath('media', row.storage_path), { dotfiles: 'allow', headers: { 'Cache-Control': 'no-store' }, cacheControl: false }, (err: any) => {
    if (err && !res.headersSent) res.status(404).json({ error: 'Picture not found' });
  });
});

privacyRouter.post('/privacy/fine/:id', requireAuth, async (req: AuthRequest, res) => {
  const row = await one(req);
  if (!row) { res.status(404).json({ error: 'Picture not found' }); return; }
  const now = (row.metadata?.['privacy'] ?? { v: LOOK_VERSION, found: [] }) as Privacy;
  res.json(await note(row.id, { privacy: { ...now, fine: req.body?.fine !== false } }));
});

privacyRouter.post('/privacy/cover/:id', requireAuth, async (req: AuthRequest, res) => {
  const row = await one(req);
  const boxes = readBoxes(req.query['boxes']);
  if (!row || !boxes || !String(req.headers['content-type']).startsWith('image/')) { res.status(row ? 400 : 404).json({ error: 'The covers could not be saved' }); return; }
  let tmp: string | null = null;
  try {
    const written = await writeTempBlob(req);
    tmp = written.tmp;
    if (written.size < 100) throw new Error('The covered picture came out empty');
    const kept = blobFilePath(ORIGINALS, row.storage_path);
    // The first cover keeps the original; later ones never touch it.
    if (!(await exists(kept))) {
      await fsp.mkdir(path.dirname(kept), { recursive: true });
      await fsp.copyFile(blobFilePath('media', row.storage_path), `${kept}.part`);
      await fsp.rename(`${kept}.part`, kept);
    }
    await commitBlob(tmp, 'media', row.storage_path);
    tmp = null;
    await pool.query('UPDATE "media_blobs" SET "size_bytes" = $1, "content_type" = $2, "updated_at" = NOW() WHERE "bucket" = \'media\' AND "path" = $3', [written.size, String(req.headers['content-type']).split(';')[0], row.storage_path]);
    const saved = await note(row.id, { covers: { boxes, at: new Date().toISOString() } }, [], written.size);
    res.json({ ...saved, url: `${buildSignedObjectUrl('media', row.storage_path)}&v=${Date.now()}` });
  } catch (err: any) {
    if (tmp) await discardTempBlob(tmp).catch(() => {});
    console.error('[privacy] cover failed:', err);
    res.status(500).json({ error: err?.message || 'The covers could not be saved' });
  }
});

/** Takes every cover off again. */
privacyRouter.delete('/privacy/cover/:id', requireAuth, async (req: AuthRequest, res) => {
  const row = await one(req);
  const kept = row && blobFilePath(ORIGINALS, row.storage_path);
  if (!row || !kept || !(await exists(kept))) { res.status(404).json({ error: 'The original picture is not here any more' }); return; }
  try {
    const { size } = await fsp.stat(kept);
    const type = await sniff(kept);
    await commitBlob(kept, 'media', row.storage_path);
    await pool.query('UPDATE "media_blobs" SET "size_bytes" = $1, "content_type" = COALESCE($2, "content_type"), "updated_at" = NOW() WHERE "bucket" = \'media\' AND "path" = $3', [size, type, row.storage_path]);
    const saved = await note(row.id, {}, ['covers'], size);
    res.json({ ...saved, url: `${buildSignedObjectUrl('media', row.storage_path)}&v=${Date.now()}` });
  } catch (err: any) {
    console.error('[privacy] restore failed:', err);
    res.status(500).json({ error: err?.message || 'The original could not be brought back' });
  }
});

async function sniff(file: string): Promise<string | null> {
  const f = await fsp.open(file);
  try {
    const { buffer } = await f.read(Buffer.alloc(12), 0, 12, 0);
    const s = buffer.toString('latin1');
    return s.startsWith('\xff\xd8') ? 'image/jpeg' : s.startsWith('\x89PNG') ? 'image/png' : s.startsWith('RIFF') && s.slice(8) === 'WEBP' ? 'image/webp' : null;
  } finally { await f.close(); }
}

/** When a picture is deleted for good, its original goes too. */
export const forgetOriginal = (objectPath: string) => deleteBlob(ORIGINALS, objectPath).catch(() => {});
