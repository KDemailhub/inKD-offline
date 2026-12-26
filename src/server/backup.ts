/**
 * Copies of the whole library.
 *
 * Media is copied while everything keeps working; the database only pauses for
 * its own small files. Automatic copies share unchanged media with the copy
 * before them (hard links), so seven days take little more room than one, yet
 * every folder is complete and can be restored on its own.
 */
import crypto from 'node:crypto';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

export type Pause = <T>(work: () => Promise<T>) => Promise<T>;
/** Room that always stays free on the disk. */
export const SPARE_BYTES = 2 * 1024 ** 3;
const AUTO_NAME = /^inKD automatic backup \d{4}-\d{2}-\d{2} \d{6}$/;
const NOTE = 'inkd-backup.json';
/** The AI model can be reinstalled, and window state is not user data. */
const NOT_DATA = new Set(['models', 'window', 'logs']);

const two = (n: number) => String(n).padStart(2, '0');
export const autoName = (d: Date) =>
  `inKD automatic backup ${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}${two(d.getMinutes())}${two(d.getSeconds())}`;

/** Two laptops may share one backup drive: each only ever touches its own copies. */
export const libraryId = (source: string) => crypto.createHash('sha256').update(`${os.hostname()}|${path.resolve(source).toLowerCase()}`).digest('hex').slice(0, 16);

const missing = (err: any) => err?.code === 'ENOENT';

async function filesIn(root: string, skip: (top: string) => boolean): Promise<{ rel: string; size: number; time: Date }[]> {
  const out: { rel: string; size: number; time: Date }[] = [];
  const walk = async (rel: string) => {
    for (const e of await fsp.readdir(path.join(root, rel), { withFileTypes: true })) {
      if (!rel && skip(e.name)) continue;
      const next = path.join(rel, e.name);
      if (e.isDirectory()) await walk(next);
      else if (e.isFile()) {
        const s = await fsp.stat(path.join(root, next)).catch((err) => { if (missing(err)) return null; throw err; });
        if (s) out.push({ rel: next, size: s.size, time: s.mtime });
      }
    }
  };
  await walk('');
  return out;
}

async function placeFile(source: string, dest: string, f: { rel: string; size: number; time: Date }, previous: string | null) {
  const to = path.join(dest, f.rel);
  await fsp.mkdir(path.dirname(to), { recursive: true });
  if (previous && (await sameAs(path.join(previous, f.rel), f))) {
    try { await fsp.link(path.join(previous, f.rel), to); return; } catch { /* this drive cannot share files: copy */ }
  }
  try {
    await fsp.copyFile(path.join(source, f.rel), to);
    await fsp.utimes(to, f.time, f.time);
  } catch (err) {
    // Deleted in the app meanwhile, so the library does not refer to it either.
    if (!missing(err)) throw err;
  }
}

async function sameAs(file: string, f: { size: number; time: Date }) {
  const s = await fsp.stat(file).catch(() => null);
  // USB drives keep times to two seconds only.
  return !!s && s.size === f.size && Math.abs(s.mtimeMs - f.time.getTime()) <= 2000;
}

const gb = (n: number) => `${(n / 1024 ** 3).toFixed(1)} GB`;

export interface BackupOptions { source: string; dest: string; pause: Pause; previous?: string | null; automatic?: boolean; spare?: number }

export async function makeBackup({ source, dest, pause, previous = null, automatic = false, spare = automatic ? SPARE_BYTES : 100 * 1024 ** 2 }: BackupOptions): Promise<string> {
  const part = `${dest}.part`;
  // An automatic copy leaves out what an earlier restore set aside.
  const skip = (top: string) => NOT_DATA.has(top) || top === 'db' || (automatic && top.startsWith('Before restore'));
  await fsp.mkdir(path.dirname(dest), { recursive: true });
  const files = await filesIn(source, skip);
  const db = await filesIn(path.join(source, 'db'), () => false);
  let need = db.reduce((n, f) => n + f.size, 0);
  for (const f of files) if (!previous || !(await sameAs(path.join(previous, f.rel), f))) need += f.size;
  const disk = await fsp.statfs(path.dirname(dest)).catch(() => null);
  const free = disk ? Number(disk.bavail) * Number(disk.bsize) : Infinity;
  if (free < need + spare) throw new Error(`There is not enough room on the drive: the backup needs ${gb(need)}${automatic ? ` and leaves ${gb(spare)} free` : ''}, but only ${gb(free)} is free.`);

  await fsp.mkdir(part);
  try {
    const note = { kind: automatic ? 'automatic' : 'manual', library: libraryId(source), made: new Date().toISOString(), finished: false };
    await fsp.writeFile(path.join(part, NOTE), JSON.stringify(note));
    for (const f of files) await placeFile(source, part, f, previous);
    await pause(async () => { await fsp.cp(path.join(source, 'db'), path.join(part, 'db'), { recursive: true }); });
    // Whatever was added while the first files were being copied.
    const have = new Set(files.map((f) => f.rel));
    for (const f of await filesIn(source, skip)) if (!have.has(f.rel)) await placeFile(source, part, f, null);
    for (const must of [path.join('db', 'PG_VERSION'), 'secret.key']) await fsp.access(path.join(part, must));
    await fsp.writeFile(path.join(part, NOTE), JSON.stringify({ ...note, finished: true, files: files.length }));
    // Windows refuses for as long as something, such as the virus scanner, reads a file in it.
    for (let tries = 0; ; tries++) {
      try { await fsp.rename(part, dest); break; } catch (err) {
        if (tries >= 50 || !['EPERM', 'EBUSY', 'EACCES'].includes((err as NodeJS.ErrnoException).code ?? '')) throw err;
        await new Promise((r) => setTimeout(r, 200));
      }
    }
    return dest;
  } catch (err) {
    await fsp.rm(part, { recursive: true, force: true }).catch(() => {});
    throw err;
  }
}

async function ownCopies(folder: string, library: string) {
  const done: string[] = [];
  const halves: string[] = [];
  for (const e of await fsp.readdir(folder, { withFileTypes: true }).catch(() => [])) {
    if (!e.isDirectory()) continue;
    const half = e.name.endsWith('.part');
    if (!AUTO_NAME.test(half ? e.name.slice(0, -5) : e.name)) continue;
    let note: any = null;
    try { note = JSON.parse(await fsp.readFile(path.join(folder, e.name, NOTE), 'utf8')); } catch { continue; }
    if (note?.kind !== 'automatic' || note.library !== library) continue;
    if (half) halves.push(e.name); else if (note.finished) done.push(e.name);
  }
  return { done: done.sort(), halves };
}

/** One more copy; then all but the newest `keep` go. Nothing goes unless the new one is complete. */
export async function automaticBackup({ source, folder, pause, keep = 7, now = new Date(), spare }: { source: string; folder: string; pause: Pause; keep?: number; now?: Date; spare?: number }) {
  const library = libraryId(source);
  await fsp.mkdir(folder, { recursive: true });
  const before = await ownCopies(folder, library);
  for (const name of before.halves) await fsp.rm(path.join(folder, name), { recursive: true, force: true });
  const last = before.done.at(-1);
  const dest = await makeBackup({ source, dest: path.join(folder, autoName(now)), pause, previous: last ? path.join(folder, last) : null, automatic: true, spare });
  const { done } = await ownCopies(folder, library);
  const old = done.filter((n) => n !== path.basename(dest)).slice(0, Math.max(0, done.length - keep));
  for (const name of old) await fsp.rm(path.join(folder, name), { recursive: true, force: true });
  return { dest, kept: done.length - old.length };
}
