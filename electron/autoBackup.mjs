/** When the daily backup is due, and where it goes. Kept apart from the window so it can be tested. */
import fs from 'node:fs';
import path from 'node:path';

export const KEEP = 7;
const pad = (n) => String(n).padStart(2, '0');
export const dayOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** Once a day; after a failure again an hour later. */
export function isDue({ on, lastAt, failedAt }, now) {
  if (!on) return false;
  if (lastAt && dayOf(new Date(lastAt)) === dayOf(now)) return false;
  return !failedAt || Math.abs(now - new Date(failedAt)) > 3_600_000;
}

/** A quiet moment: never in front of an audience; if nobody pauses for half an hour, then anyway. */
export const isQuiet = ({ presenting, idleSeconds, waitedMs }) => !presenting && (idleSeconds >= 45 || waitedMs > 1_800_000);

export function whenText(iso, now = new Date()) {
  if (!iso) return 'none yet';
  const d = new Date(iso);
  const time = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const days = Math.round((new Date(dayOf(now)) - new Date(dayOf(d))) / 86_400_000);
  return days === 0 ? `today ${time}` : days === 1 ? `yesterday ${time}` : `${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })} ${time}`;
}

/** Beside the data folder: what empties or damages that folder leaves the copies alone. */
export const defaultFolder = (dataDir) => path.join(path.dirname(dataDir), `${path.basename(dataDir)} backups`);

export const isInside = (folder, parent) => {
  const rel = path.relative(path.resolve(parent), path.resolve(folder));
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
};

export function readSettings(file, dataDir) {
  let s = {};
  try { s = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { /* first start */ }
  return { on: s.on !== false, folder: typeof s.folder === 'string' ? s.folder : defaultFolder(dataDir), lastAt: s.lastAt ?? null, failedAt: s.failedAt ?? null, problem: s.problem ?? null };
}

export function writeSettings(file, s) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(`${file}.new`, JSON.stringify(s, null, 2));
  fs.renameSync(`${file}.new`, file);
}
