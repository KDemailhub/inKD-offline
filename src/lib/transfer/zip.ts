/**
 * ZIP files of any size, read and written piece by piece.
 *
 * A library of a few hundred pictures and films easily weighs hundreds of
 * megabytes. Only the table of contents is read up front; each file is taken
 * out when it is needed, so nothing large ever sits in memory.
 */
export interface ZipEntry { name: string; size: number; blob: () => Promise<Blob> }

const slice = async (file: Blob, from: number, to: number) => new DataView(await file.slice(from, to).arrayBuffer());

/** The files in a ZIP, folders left out. */
export async function readZip(file: Blob): Promise<ZipEntry[]> {
  const tailFrom = Math.max(0, file.size - 65_557);
  const tail = await slice(file, tailFrom, file.size);
  let end = -1;
  for (let i = tail.byteLength - 22; i >= 0; i -= 1) if (tail.getUint32(i, true) === 0x06054b50) { end = i; break; }
  if (end < 0) throw new Error('This is not a ZIP file, or it was not copied completely.');
  let count = tail.getUint16(end + 10, true);
  let size = tail.getUint32(end + 12, true);
  let start = tail.getUint32(end + 16, true);
  if (count === 0xffff || size === 0xffffffff || start === 0xffffffff) {
    // Very large ZIPs keep these numbers in a second record.
    const at = end - 20;
    if (at < 0 || tail.getUint32(at, true) !== 0x07064b50) throw new Error('This ZIP is damaged. Please make it again.');
    const from = Number(tail.getBigUint64(at + 8, true));
    const big = await slice(file, from, from + 56);
    count = Number(big.getBigUint64(32, true)); size = Number(big.getBigUint64(40, true)); start = Number(big.getBigUint64(48, true));
  }
  const dir = await slice(file, start, start + size);
  const out: ZipEntry[] = [];
  let p = 0;
  for (let n = 0; n < count; n += 1) {
    if (p + 46 > dir.byteLength || dir.getUint32(p, true) !== 0x02014b50) throw new Error('This ZIP is damaged. Please make it again.');
    const flags = dir.getUint16(p + 8, true);
    const method = dir.getUint16(p + 10, true);
    let packed = dir.getUint32(p + 20, true);
    let full = dir.getUint32(p + 24, true);
    const [nameLen, extraLen, noteLen] = [dir.getUint16(p + 28, true), dir.getUint16(p + 30, true), dir.getUint16(p + 32, true)];
    let at = dir.getUint32(p + 42, true);
    const name = new TextDecoder().decode(new Uint8Array(dir.buffer, dir.byteOffset + p + 46, nameLen));
    for (let e = p + 46 + nameLen; e + 4 <= p + 46 + nameLen + extraLen;) {
      const len = dir.getUint16(e + 2, true);
      if (dir.getUint16(e, true) === 1) {
        let q = e + 4;
        const next = () => { const v = Number(dir.getBigUint64(q, true)); q += 8; return v; };
        if (full === 0xffffffff) full = next();
        if (packed === 0xffffffff) packed = next();
        if (at === 0xffffffff) at = next();
      }
      e += 4 + len;
    }
    p += 46 + nameLen + extraLen + noteLen;
    if (name.endsWith('/') || /(^|\/)(__MACOSX|\.DS_Store|Thumbs\.db)/.test(name)) continue;
    out.push({
      name,
      size: full,
      blob: async () => {
        if (flags & 1) throw new Error('is locked with a password');
        const head = await slice(file, at, at + 30);
        const from = at + 30 + head.getUint16(26, true) + head.getUint16(28, true);
        const body = file.slice(from, from + packed);
        if (method === 0) return body;
        if (method !== 8) throw new Error('is packed in a way this app cannot open');
        const blob = await new Response(body.stream().pipeThrough(new DecompressionStream('deflate-raw' as CompressionFormat))).blob();
        if (blob.size !== full) throw new Error('is damaged');
        return blob;
      },
    });
  }
  return out;
}

const TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) { let c = n; for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();
async function crc32(blob: Blob) {
  let c = 0xffffffff;
  for (let from = 0; from < blob.size; from += 8_388_608) {
    const bytes = new Uint8Array(await blob.slice(from, from + 8_388_608).arrayBuffer());
    for (let i = 0; i < bytes.length; i += 1) c = TABLE[(c ^ bytes[i]) & 255] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

/** Files into one ZIP. Pictures and films are already compact, so nothing is squeezed twice. */
export async function writeZip(files: AsyncIterable<{ name: string; blob: Blob }>): Promise<Blob> {
  const parts: BlobPart[] = [];
  const index: Uint8Array[] = [];
  let at = 0;
  let count = 0;
  for await (const { name, blob } of files) {
    const label = new TextEncoder().encode(name);
    const crc = await crc32(blob);
    if (at + blob.size > 0xfffffffe || count >= 0xfffe) throw new Error('This is too large for one file. Export fewer courses at a time, or use File → Back up all data.');
    const head = new DataView(new ArrayBuffer(30));
    head.setUint32(0, 0x04034b50, true);
    head.setUint16(4, 20, true); head.setUint16(6, 0x800, true); head.setUint16(12, 0x21, true);
    head.setUint32(14, crc, true); head.setUint32(18, blob.size, true); head.setUint32(22, blob.size, true); head.setUint16(26, label.length, true);
    parts.push(head.buffer, label, blob);
    const row = new Uint8Array(46 + label.length);
    const v = new DataView(row.buffer);
    v.setUint32(0, 0x02014b50, true); v.setUint16(4, 20, true); v.setUint16(6, 20, true); v.setUint16(8, 0x800, true); v.setUint16(14, 0x21, true);
    v.setUint32(16, crc, true); v.setUint32(20, blob.size, true); v.setUint32(24, blob.size, true); v.setUint16(28, label.length, true); v.setUint32(42, at, true);
    row.set(label, 46);
    index.push(row);
    at += 30 + label.length + blob.size;
    count += 1;
  }
  const size = index.reduce((n, r) => n + r.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, count, true); end.setUint16(10, count, true); end.setUint32(12, size, true); end.setUint32(16, at, true);
  return new Blob([...parts, ...(index as BlobPart[]), end.buffer], { type: 'application/zip' });
}
