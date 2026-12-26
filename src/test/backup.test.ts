import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { autoName, automaticBackup, makeBackup } from '@/server/backup';
import { defaultFolder, isDue, isInside, isQuiet, readSettings, whenText, writeSettings } from '../../electron/autoBackup.mjs';
import { deskBounds, placeScreens } from '../../electron/screens.mjs';

let root = '', source = '', folder = '';
const pause = async <T,>(work: () => Promise<T>) => work();
const put = (rel: string, text: string) => { const f = path.join(source, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); };
const read = (dir: string, rel: string) => fs.readFileSync(path.join(dir, rel), 'utf8');
const day = (n: number) => new Date(2026, 0, n, 9, 30, 0);
const run = (n: number, more = {}) => automaticBackup({ source, folder, pause, keep: 3, now: day(n), spare: 0, ...more });

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'inkd-backup-'));
  source = path.join(root, 'inKD Data');
  folder = path.join(root, 'copies');
  put('db/PG_VERSION', '17'); put('db/base/1', 'rows'); put('secret.key', 'k'); put('files/aa/one', 'picture');
  put('models/big.gguf', 'x'); put('logs/server.log', 'x'); put('window/Cache', 'x'); put('Before restore 2025/db/PG_VERSION', '17');
});
afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

describe('automatic backup', () => {
  it('is complete, without the parts that are not user data', async () => {
    const { dest } = await run(1);
    expect(read(dest, 'db/base/1')).toBe('rows');
    expect(read(dest, 'files/aa/one')).toBe('picture');
    expect(read(dest, 'secret.key')).toBe('k');
    for (const no of ['models', 'logs', 'window', 'Before restore 2025']) expect(fs.existsSync(path.join(dest, no))).toBe(false);
  });
  it('shares unchanged media, copies changed media, and an older copy stays as it was', async () => {
    const a = await run(1);
    put('files/aa/one', 'another picture'); put('files/bb/two', 'new');
    const b = await run(2);
    const c = await run(3);
    expect(read(a.dest, 'files/aa/one')).toBe('picture');
    expect(read(b.dest, 'files/aa/one')).toBe('another picture');
    expect(fs.statSync(path.join(c.dest, 'files/bb/two')).ino).toBe(fs.statSync(path.join(b.dest, 'files/bb/two')).ino);
    expect(fs.statSync(path.join(c.dest, 'files/bb/two')).ino).not.toBe(fs.statSync(path.join(source, 'files/bb/two')).ino);
  });
  it('keeps the last few; what is left is still whole', async () => {
    for (let n = 1; n <= 6; n += 1) await run(n);
    expect(fs.readdirSync(folder).sort()).toEqual([4, 5, 6].map((n) => autoName(day(n))));
    expect(read(path.join(folder, autoName(day(4))), 'files/aa/one')).toBe('picture');
  });
  it('never touches anything that is not its own', async () => {
    const other = path.join(folder, autoName(day(1)));
    fs.mkdirSync(other, { recursive: true });
    fs.writeFileSync(path.join(other, 'inkd-backup.json'), JSON.stringify({ kind: 'automatic', library: 'another laptop', finished: true }));
    fs.mkdirSync(path.join(folder, 'inKD backup by hand'));
    fs.mkdirSync(path.join(folder, 'Holiday pictures'));
    for (let n = 2; n <= 7; n += 1) await run(n);
    const left = fs.readdirSync(folder);
    expect(left).toContain(autoName(day(1))); expect(left).toContain('inKD backup by hand'); expect(left).toContain('Holiday pictures');
    expect(left).toHaveLength(6);
  });
  it('a failed one leaves nothing half done and removes no good copy', async () => {
    for (let n = 1; n <= 3; n += 1) await run(n);
    await expect(run(4, { pause: async () => { throw new Error('no'); } })).rejects.toThrow('no');
    await expect(run(5, { spare: Number.MAX_SAFE_INTEGER })).rejects.toThrow(/not enough room/);
    expect(fs.readdirSync(folder)).toHaveLength(3);
  });
  it('clears away what a power cut left behind', async () => {
    const { dest } = await run(1);
    fs.cpSync(dest, path.join(folder, `${autoName(day(2))}.part`), { recursive: true });
    await run(3);
    expect(fs.readdirSync(folder).some((n) => n.endsWith('.part'))).toBe(false);
  });
  it('media added while copying is in the copy', async () => {
    const { dest } = await run(1, { pause: async (w: () => Promise<unknown>) => { put('files/cc/late', 'late'); return w(); } });
    expect(read(dest, 'files/cc/late')).toBe('late');
  });
  it('a backup by hand still works', async () => {
    const dest = await makeBackup({ source, dest: path.join(root, 'inKD backup x'), pause, spare: 0 });
    expect(read(dest, 'db/PG_VERSION')).toBe('17');
  });
});

describe('when it runs', () => {
  const at = (h: number, d = 5) => new Date(2026, 0, d, h);
  it('once a day, and after a failure again an hour later', () => {
    expect(isDue({ on: true, lastAt: null }, at(9))).toBe(true);
    expect(isDue({ on: true, lastAt: at(8).toISOString() }, at(23))).toBe(false);
    expect(isDue({ on: true, lastAt: at(23, 4).toISOString() }, at(1))).toBe(true);
    expect(isDue({ on: true, lastAt: null, failedAt: at(9).toISOString() }, new Date(+at(9) + 60_000))).toBe(false);
    expect(isDue({ on: true, lastAt: null, failedAt: at(9).toISOString() }, at(11))).toBe(true);
    expect(isDue({ on: false, lastAt: null }, at(9))).toBe(false);
  });
  it('never while presenting', () => {
    expect(isQuiet({ presenting: true, idleSeconds: 9999, waitedMs: 9e9 })).toBe(false);
    expect(isQuiet({ presenting: false, idleSeconds: 60, waitedMs: 0 })).toBe(true);
    expect(isQuiet({ presenting: false, idleSeconds: 0, waitedMs: 0 })).toBe(false);
    expect(isQuiet({ presenting: false, idleSeconds: 0, waitedMs: 1_900_000 })).toBe(true);
  });
  it('settings survive, and a damaged file means the defaults', () => {
    const f = path.join(root, 'w', 'auto.json');
    writeSettings(f, { on: false, folder: 'E:\\copies', lastAt: 'x' });
    expect(readSettings(f, source)).toMatchObject({ on: false, folder: 'E:\\copies' });
    fs.writeFileSync(f, '{');
    expect(readSettings(f, source)).toMatchObject({ on: true, folder: `${source} backups`, lastAt: null });
  });
  it('the folder is beside the library, never inside it', () => {
    expect(isInside(defaultFolder(source), source)).toBe(false);
    expect(isInside(path.join(source, 'x'), source)).toBe(true);
    expect(isInside(source, source)).toBe(true);
  });
  it('says when', () => {
    expect(whenText(at(9).toISOString(), at(12))).toBe('today 09:00');
    expect(whenText(at(9, 4).toISOString(), at(1))).toBe('yesterday 09:00');
    expect(whenText(null)).toBe('none yet');
  });
});

describe('two screens', () => {
  const laptop = { id: 1, internal: true }, beamer = { id: 2, internal: false }, third = { id: 3, internal: false };
  it('the laptop is for the presenter, the projector for the show; swapping exchanges them', () => {
    expect(placeScreens([beamer, laptop], 2)).toEqual({ presenter: laptop, show: beamer });
    expect(placeScreens([beamer, laptop], 2, 1)).toEqual({ presenter: beamer, show: laptop });
    expect(placeScreens([beamer, laptop], 2, 2)).toEqual({ presenter: laptop, show: beamer });
    expect(placeScreens([laptop], 1)).toBeNull();
  });
  it('without a known laptop screen the main one is the presenter\'s; with three, swapping reaches each', () => {
    const two = [{ id: 7 }, { id: 8 }];
    expect(placeScreens(two, 8)).toEqual({ presenter: two[1], show: two[0] });
    expect(new Set([0, 1, 2, 3, 4, 5].map((t) => placeScreens([laptop, beamer, third], 1, t).show.id))).toEqual(new Set([1, 2, 3]));
  });
  it('the window stays within its screen', () => {
    const area = { x: 1920, y: 0, width: 1280, height: 720 };
    const b = deskBounds(area);
    expect(b.x >= 1920 && b.x + b.width <= 3200 && b.height <= 720).toBe(true);
  });
});
