/**
 * Upload helpers: shrink very large pictures before they are stored, run work
 * with a concurrency cap, and shape progress bars.
 *
 * This file was missing from the repository although the uploader, canvas,
 * library and zip export import it. It is rebuilt from those callers and from
 * mediaOptimize.test.ts.
 */

const RASTER = /^image\/(png|jpe?g|webp|bmp|x-ms-bmp|avif)$/i;
const RASTER_EXT = /\.(png|jpe?g|webp|bmp|avif)$/i;

export function shouldOptimizeImageFile(name: string, type: string, size: number, minBytes: number): boolean {
  if (size < minBytes) return false;
  return type ? RASTER.test(type) : RASTER_EXT.test(name);
}

export function computeTargetDimensions(width: number, height: number, maxDimension: number) {
  if (!(width > 0) || !(height > 0)) return { width: 1, height: 1 };
  const scale = Math.min(1, maxDimension / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/** Re-encoding keeps only the first frame, so moving pictures are left alone. */
async function isAnimated(file: File): Promise<boolean> {
  const head = new TextDecoder('latin1').decode(await file.slice(0, 64 * 1024).arrayBuffer());
  if (head.startsWith('\x89PNG')) return head.includes('acTL');
  if (head.startsWith('RIFF')) return head.includes('ANIM');
  return head.slice(4, 12) === 'ftypavis';
}

export interface OptimizeOptions {
  maxDimension: number;
  quality: number;
  minBytesToOptimize: number;
}

/** Never throws: if anything goes wrong the original file is uploaded. */
export async function optimizeUploadFile(
  file: File,
  { maxDimension, quality, minBytesToOptimize }: OptimizeOptions,
): Promise<{ file: File; optimized: boolean }> {
  const original = { file, optimized: false };
  if (!shouldOptimizeImageFile(file.name, file.type, file.size, minBytesToOptimize)) return original;
  let bitmap: ImageBitmap | null = null;
  try {
    if (await isAnimated(file)) return original;
    bitmap = await createImageBitmap(file); // applies the camera's rotation
    const { width, height } = computeTargetDimensions(bitmap.width, bitmap.height, maxDimension);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return original;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bitmap, 0, 0, width, height);
    // JPEG stays JPEG; everything else may be transparent, so it becomes WebP.
    const jpeg = /jpe?g$/i.test(file.type || file.name);
    const type = jpeg ? 'image/jpeg' : 'image/webp';
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));
    if (!blob || blob.type !== type || blob.size === 0 || blob.size >= file.size) return original;
    const name = jpeg ? file.name : `${file.name.replace(/\.[^/.]+$/, '')}.webp`;
    return { file: new File([blob], name, { type, lastModified: file.lastModified }), optimized: true };
  } catch (err) {
    console.warn('[mediaOptimize] keeping the original file:', err);
    return original;
  } finally {
    bitmap?.close();
  }
}

/** Like Promise.all(items.map(work)), with at most `limit` running at once. */
export async function runWithConcurrency<T, R>(
  items: readonly T[],
  limit: number,
  work: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await work(items[index], index);
    }
  };
  await Promise.all(Array.from({ length: Math.min(Math.max(1, limit), items.length) }, worker));
  return results;
}

/** Accelerates towards the end and reaches 1 only when the work is done. */
export function honestProgressRatio(completed: number, total: number): number {
  if (!(total > 0) || !(completed > 0)) return 0;
  if (completed >= total) return 1;
  const x = completed / total;
  return 0.7 * x + 0.3 * x * x;
}
