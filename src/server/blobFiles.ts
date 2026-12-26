/** Uploaded media is stored as ordinary files; `media_blobs` keeps the index. */
import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { Transform, type Readable } from 'node:stream';
import { dataPath } from './localEnv.ts';

/** Matches the app's own 2 GB upload cap (and the integer size column). */
export const MAX_BLOB_BYTES = 2 * 1024 * 1024 * 1024 - 1;

export class BlobTooLargeError extends Error {}

/** Hashed names avoid Windows' reserved names, length and case-folding rules. */
export function blobFilePath(bucket: string, objectPath: string): string {
  const name = crypto.createHash('sha256').update(`${bucket}:${objectPath}`).digest('hex');
  return dataPath('files', name.slice(0, 2), name);
}

export async function writeTempBlob(source: Readable): Promise<{ tmp: string; size: number }> {
  await fsp.mkdir(dataPath('files', 'incoming'), { recursive: true });
  const tmp = dataPath('files', 'incoming', crypto.randomUUID());
  let size = 0;
  const meter = new Transform({
    transform(chunk, _enc, cb) {
      size += chunk.length;
      cb(size > MAX_BLOB_BYTES ? new BlobTooLargeError('File exceeds the 2 GB upload limit.') : null, chunk);
    },
  });
  try {
    await pipeline(source, meter, fs.createWriteStream(tmp));
    return { tmp, size };
  } catch (err) {
    await fsp.rm(tmp, { force: true });
    throw err;
  }
}

export async function commitBlob(tmp: string, bucket: string, objectPath: string): Promise<void> {
  const dest = blobFilePath(bucket, objectPath);
  await fsp.mkdir(path.dirname(dest), { recursive: true });
  await fsp.rename(tmp, dest);
}

export async function discardTempBlob(tmp: string): Promise<void> {
  await fsp.rm(tmp, { force: true });
}

export async function deleteBlob(bucket: string, objectPath: string): Promise<void> {
  await fsp.rm(blobFilePath(bucket, objectPath), { force: true });
}

/** Leftovers from uploads interrupted by a crash or power loss. */
export async function clearIncomingBlobs(): Promise<void> {
  await fsp.rm(dataPath('files', 'incoming'), { recursive: true, force: true });
}
