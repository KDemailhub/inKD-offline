/**
 * Reads single files out of a .zip on disk without unpacking the rest.
 *
 * Sizes are taken from the archive's own directory and enforced while
 * inflating, so a damaged or hostile archive is refused, never expanded.
 */
import fsp from 'node:fs/promises';
import { promisify } from 'node:util';
import zlib from 'node:zlib';

const inflateRaw = promisify(zlib.inflateRaw) as (b: Buffer, o: zlib.ZlibOptions) => Promise<Buffer>;

const MAX_ENTRIES = 5000;
const MAX_DIRECTORY_BYTES = 8 * 1024 * 1024;
const MAX_ENTRY_BYTES = 200 * 1024 * 1024;

export class ZipError extends Error {}

export interface ZipEntry {
  name: string;
  method: number;
  crc: number;
  compressedSize: number;
  size: number;
  offset: number;
}

async function readAt(fh: fsp.FileHandle, position: number, length: number): Promise<Buffer> {
  const buf = Buffer.alloc(length);
  const { bytesRead } = await fh.read(buf, 0, length, position);
  if (bytesRead !== length) throw new ZipError('The archive is cut short.');
  return buf;
}

export async function readZipDirectory(file: string): Promise<Map<string, ZipEntry>> {
  const fh = await fsp.open(file, 'r');
  try {
    const { size } = await fh.stat();
    if (size < 22) throw new ZipError('This is not a zip file.');
    const tail = await readAt(fh, Math.max(0, size - 65557), Math.min(size, 65557));
    const end = tail.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
    if (end < 0 || end + 22 > tail.length) throw new ZipError('This is not a zip file.');
    const count = tail.readUInt16LE(end + 10);
    const dirSize = tail.readUInt32LE(end + 12);
    const dirStart = tail.readUInt32LE(end + 16);
    if (count > MAX_ENTRIES || dirSize > MAX_DIRECTORY_BYTES || dirStart + dirSize > size) {
      throw new ZipError('This zip file is too large or damaged.');
    }
    const dir = await readAt(fh, dirStart, dirSize);
    const entries = new Map<string, ZipEntry>();
    let at = 0;
    for (let i = 0; i < count; i += 1) {
      if (at + 46 > dir.length || dir.readUInt32LE(at) !== 0x02014b50) throw new ZipError('The archive is damaged.');
      const nameLen = dir.readUInt16LE(at + 28);
      const next = at + 46 + nameLen + dir.readUInt16LE(at + 30) + dir.readUInt16LE(at + 32);
      const name = dir.toString('utf8', at + 46, at + 46 + nameLen).replace(/\\/g, '/');
      const encrypted = (dir.readUInt16LE(at + 8) & 1) === 1;
      if (!encrypted && !name.endsWith('/')) {
        entries.set(name, {
          name,
          method: dir.readUInt16LE(at + 10),
          crc: dir.readUInt32LE(at + 16),
          compressedSize: dir.readUInt32LE(at + 20),
          size: dir.readUInt32LE(at + 24),
          offset: dir.readUInt32LE(at + 42),
        });
      }
      at = next;
    }
    return entries;
  } finally {
    await fh.close();
  }
}

export async function readZipEntry(file: string, entry: ZipEntry): Promise<Buffer> {
  if (entry.size > MAX_ENTRY_BYTES) throw new ZipError('A file inside the archive is too large.');
  const fh = await fsp.open(file, 'r');
  try {
    const { size } = await fh.stat();
    const head = await readAt(fh, entry.offset, 30);
    if (head.readUInt32LE(0) !== 0x04034b50) throw new ZipError('The archive is damaged.');
    const start = entry.offset + 30 + head.readUInt16LE(26) + head.readUInt16LE(28);
    if (start + entry.compressedSize > size) throw new ZipError('The archive is cut short.');
    const raw = await readAt(fh, start, entry.compressedSize);
    let out: Buffer;
    if (entry.method === 0) out = raw;
    else if (entry.method === 8) {
      out = await inflateRaw(raw, { maxOutputLength: Math.max(1, entry.size) }).catch(() => {
        throw new ZipError('A file inside the archive is damaged.');
      });
    } else throw new ZipError('The archive uses a compression type that is not supported.');
    if (out.length !== entry.size) throw new ZipError('A file inside the archive is damaged.');
    return out;
  } finally {
    await fh.close();
  }
}

/**
 * Folder that holds the lesson's `index.html`: the top of the archive, or the
 * one folder everything was zipped in. Null when there is none.
 */
export function lessonRoot(names: Iterable<string>): string | null {
  const real = [...names].filter((n) => !n.startsWith('__MACOSX/') && !/(^|\/)\.DS_Store$/.test(n));
  if (real.includes('index.html')) return '';
  const tops = new Set(real.map((n) => n.slice(0, n.indexOf('/') + 1)));
  const [top] = tops;
  return tops.size === 1 && top && real.includes(`${top}index.html`) ? top : null;
}
