import fs from 'node:fs';

const HELD = new Set(['EPERM', 'EBUSY', 'EACCES']);

/**
 * Moves a file or folder. Windows refuses while anything still holds a file in
 * it, such as the virus scanner just after the database closed; that passes by
 * itself, so this waits for it instead of giving up.
 */
export async function moveWhenFree(from, to, patience = 20_000) {
  const until = Date.now() + patience;
  for (;;) {
    try {
      fs.renameSync(from, to);
      return;
    } catch (err) {
      if (!HELD.has(err.code) || Date.now() > until) throw err;
      await new Promise((r) => setTimeout(r, 200));
    }
  }
}
