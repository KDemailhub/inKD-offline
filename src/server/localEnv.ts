/**
 * Everything the offline edition stores lives under one folder on this laptop:
 *   <data>/db          embedded PostgreSQL (PGlite)
 *   <data>/files       uploaded media, one file per object
 *   <data>/models      optional replacement AI model (*.gguf)
 *   <data>/secret.key  random key that signs sessions and media links
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const DATA_DIR: string | null = process.env['INKD_DATA_DIR']
  ? path.resolve(process.env['INKD_DATA_DIR'])
  : null;

/** Folder shipped with the installed app that may contain the bundled AI model. */
export const BUNDLED_MODEL_DIR: string | null = process.env['INKD_MODEL_DIR'] || null;

export function dataPath(...parts: string[]): string {
  if (!DATA_DIR) throw new Error('INKD_DATA_DIR is not set.');
  const full = path.join(DATA_DIR, ...parts);
  return full;
}

function loadSecret(): Buffer {
  // Unit tests import the token helpers without a data folder.
  if (!DATA_DIR) return crypto.randomBytes(32);
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const file = path.join(DATA_DIR, 'secret.key');
  try {
    const existing = fs.readFileSync(file);
    if (existing.length === 32) return existing;
  } catch {
    /* first run */
  }
  const fresh = crypto.randomBytes(32);
  fs.writeFileSync(file, fresh, { mode: 0o600 });
  return fresh;
}

const secret = loadSecret();

export function deriveKey(purpose: string): Buffer {
  return crypto.createHmac('sha256', secret).update(purpose).digest();
}
