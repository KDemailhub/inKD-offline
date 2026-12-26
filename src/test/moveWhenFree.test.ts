import { mkdtempSync, mkdirSync, writeFileSync, existsSync, rmSync } from 'node:fs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { moveWhenFree } from '../../electron/moveWhenFree.mjs';

let dir: string;
beforeEach(() => { dir = mkdtempSync(path.join(os.tmpdir(), 'inkd-move-')); mkdirSync(path.join(dir, 'db')); writeFileSync(path.join(dir, 'db', 'a'), '1'); });
afterEach(() => { vi.restoreAllMocks(); rmSync(dir, { recursive: true, force: true }); });
const held = (code: string) => Object.assign(new Error(code), { code });

describe('moving a folder that something still holds', () => {
  it('waits until it is free', async () => {
    const real = fs.renameSync;
    let tries = 0;
    vi.spyOn(fs, 'renameSync').mockImplementation((a, b) => { if (++tries < 3) throw held('EPERM'); return real(a, b); });
    await moveWhenFree(path.join(dir, 'db'), path.join(dir, 'kept'));
    expect(tries).toBe(3);
    expect(existsSync(path.join(dir, 'kept', 'a'))).toBe(true);
  });
  it('gives up in the end and leaves it where it was', async () => {
    vi.spyOn(fs, 'renameSync').mockImplementation(() => { throw held('EBUSY'); });
    await expect(moveWhenFree(path.join(dir, 'db'), path.join(dir, 'kept'), 300)).rejects.toThrow('EBUSY');
    expect(existsSync(path.join(dir, 'db', 'a'))).toBe(true);
  });
  it('does not wait for a mistake that will not pass', async () => {
    const t = Date.now();
    await expect(moveWhenFree(path.join(dir, 'nothing'), path.join(dir, 'kept'))).rejects.toThrow();
    expect(Date.now() - t).toBeLessThan(150);
  });
});
