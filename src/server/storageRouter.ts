import { Router } from 'express';
import crypto from 'node:crypto';
import { and, eq, like } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { media_blobs } from '../db/schema.ts';
import { requireAuth, optionalAuth, type AuthRequest } from '../middleware/auth.ts';
import { canWriteTable, sanitizeStoragePath } from './rbac.ts';
import { canActorSeeStoragePath, filterVisibleStoragePaths } from './visibility.ts';
import { capSignedUrlTtl } from './accessCode.ts';
import { deriveKey } from './localEnv.ts';
import {
  BlobTooLargeError,
  blobFilePath,
  commitBlob,
  deleteBlob,
  discardTempBlob,
  writeTempBlob,
} from './blobFiles.ts';

const SIGNING_SECRET = deriveKey('inkd-media-signing-v1');

const ALLOWED_BUCKETS = new Set(['media', 'assets', 'exports']);

export function signObjectToken(bucket: string, objectPath: string, expiresAtSec: number): string {
  return crypto
    .createHmac('sha256', SIGNING_SECRET)
    .update(`${bucket}:${objectPath}:${expiresAtSec}`)
    .digest('base64url');
}

export function verifyObjectToken(
  bucket: string,
  objectPath: string,
  token: string,
  expStr: string,
): boolean {
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || exp * 1000 < Date.now()) return false;
  const expected = signObjectToken(bucket, objectPath, exp);
  const a = Buffer.from(token);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function buildSignedObjectUrl(bucket: string, objectPath: string, expiresInSec = 60 * 60 * 8): string {
  const exp = Math.floor(Date.now() / 1000) + Math.min(Math.max(60, expiresInSec), 60 * 60 * 24 * 7);
  const token = signObjectToken(bucket, objectPath, exp);
  const encodedPath = objectPath
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/');
  return `/api/storage/${encodeURIComponent(bucket)}/object/${encodedPath}?token=${token}&exp=${exp}`;
}

export function buildCanonicalObjectUrl(bucket: string, objectPath: string): string {
  const encodedPath = objectPath
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/');
  return `/api/storage/${encodeURIComponent(bucket)}/object/${encodedPath}`;
}

export const storageRouter = Router();

// Uploads stream straight to a file on this laptop (up to 2 GB each).
storageRouter.post(
  '/storage/:bucket/upload/*objectPath',
  requireAuth,
  async (req: AuthRequest, res) => {
    const bucket = String(req.params['bucket'] ?? '');
    if (!ALLOWED_BUCKETS.has(bucket)) {
      res.status(400).json({ error: { message: 'Invalid storage bucket' } });
      return;
    }
    const actor = req.actor!;
    if (!canWriteTable(actor, 'media_items', 'insert')) {
      res.status(403).json({ error: { message: 'Permission denied to upload media' } });
      return;
    }

    const rawPathParam = Array.isArray(req.params['objectPath'])
      ? req.params['objectPath'].join('/')
      : String(req.params['objectPath'] ?? '');
    const objectPath = sanitizeStoragePath(rawPathParam);
    if (!objectPath) {
      res.status(400).json({ error: { message: 'Invalid storage object path' } });
      return;
    }

    const upsert = req.headers['x-upsert'] === 'true' || req.query['upsert'] === 'true';
    const contentType =
      String(req.headers['x-content-type'] || req.headers['content-type'] || 'application/octet-stream')
        .split(';')[0]
        .trim();

    let tmp: string | null = null;
    try {
      const written = await writeTempBlob(req);
      tmp = written.tmp;
      const fields = {
        content_type: contentType,
        size_bytes: written.size,
        owner_uid: actor.uid,
        updated_at: new Date().toISOString(),
      };
      const insert = db.insert(media_blobs).values({ bucket, path: objectPath, ...fields });

      if (!upsert) {
        const inserted = await insert
          .onConflictDoNothing({ target: [media_blobs.bucket, media_blobs.path] })
          .returning({ path: media_blobs.path });
        if (inserted.length === 0) {
          await discardTempBlob(tmp);
          res.status(409).json({ error: { message: 'The resource already exists', statusCode: 409 } });
          return;
        }
        try {
          await commitBlob(tmp, bucket, objectPath);
        } catch (err) {
          // Never leave an index row pointing at a file that was not saved.
          await db
            .delete(media_blobs)
            .where(and(eq(media_blobs.bucket, bucket), eq(media_blobs.path, objectPath)));
          throw err;
        }
      } else {
        await commitBlob(tmp, bucket, objectPath);
        await insert.onConflictDoUpdate({
          target: [media_blobs.bucket, media_blobs.path],
          set: fields,
        });
      }
      tmp = null;

      const signedTtl = capSignedUrlTtl(
        60 * 60 * 8,
        actor.isSuperAdmin ? null : actor.accessExpiresAt,
      );

      res.json({
        data: {
          path: objectPath,
          fullPath: `${bucket}/${objectPath}`,
          publicUrl: buildCanonicalObjectUrl(bucket, objectPath),
          signedUrl: signedTtl > 0 ? buildSignedObjectUrl(bucket, objectPath, signedTtl) : null,
        },
        error: null,
      });
    } catch (err: any) {
      if (tmp) await discardTempBlob(tmp).catch(() => {});
      if (req.destroyed && !req.complete) return; // the upload was cancelled
      console.error('[storage] upload failed:', err);
      res.status(err instanceof BlobTooLargeError ? 413 : 500).json({ error: { message: err?.message || 'Upload failed' } });
    }
  },
);

// Mint a single signed URL (enforces hierarchical can_see_media / tenant visibility)
storageRouter.post('/storage/:bucket/sign', requireAuth, async (req: AuthRequest, res) => {
  const bucket = String(req.params['bucket'] ?? '');
  if (!ALLOWED_BUCKETS.has(bucket)) {
    res.status(400).json({ data: null, error: { message: 'Invalid storage bucket' } });
    return;
  }
  const objectPath = sanitizeStoragePath(String(req.body?.path ?? ''));
  if (!objectPath) {
    res.status(400).json({ data: null, error: { message: 'Invalid storage path' } });
    return;
  }
  const allowed = await canActorSeeStoragePath(req.actor!, bucket, objectPath);
  if (!allowed) {
    res.status(403).json({ data: null, error: { message: 'Permission denied to access this media file' } });
    return;
  }
  const requestedTtl = Number(req.body?.expiresIn ?? 60 * 60 * 8);
  const expiresIn = capSignedUrlTtl(
    requestedTtl,
    req.actor!.isSuperAdmin ? null : req.actor!.accessExpiresAt,
  );
  if (expiresIn <= 0) {
    res.status(403).json({ data: null, error: { message: 'Access period has expired' } });
    return;
  }
  res.json({
    data: { signedUrl: buildSignedObjectUrl(bucket, objectPath, expiresIn) },
    error: null,
  });
});

// Mint multiple signed URLs in batch (silently omits unauthorized paths just like Supabase Storage)
storageRouter.post('/storage/:bucket/sign-batch', requireAuth, async (req: AuthRequest, res) => {
  const bucket = String(req.params['bucket'] ?? '');
  if (!ALLOWED_BUCKETS.has(bucket)) {
    res.status(400).json({ data: null, error: { message: 'Invalid storage bucket' } });
    return;
  }
  const paths = Array.isArray(req.body?.paths) ? (req.body.paths as string[]) : [];
  const requestedTtl = Number(req.body?.expiresIn ?? 60 * 60 * 8);
  const expiresIn = capSignedUrlTtl(
    requestedTtl,
    req.actor!.isSuperAdmin ? null : req.actor!.accessExpiresAt,
  );
  if (expiresIn <= 0) {
    res.status(403).json({ data: null, error: { message: 'Access period has expired' } });
    return;
  }
  const cleanedEntries: Array<{ raw: string; clean: string }> = [];
  for (const p of paths) {
    const clean = sanitizeStoragePath(String(p ?? ''));
    if (clean) cleanedEntries.push({ raw: p, clean });
  }
  const visibleSet = await filterVisibleStoragePaths(
    req.actor!,
    bucket,
    cleanedEntries.map((e) => e.clean),
  );
  const out = cleanedEntries.map((entry) =>
    visibleSet.has(entry.clean)
      ? {
          path: entry.raw,
          signedUrl: buildSignedObjectUrl(bucket, entry.clean, expiresIn),
          error: null,
        }
      : {
          path: entry.raw,
          signedUrl: null,
          error: 'Permission denied',
        },
  );
  res.json({ data: out, error: null });
});

// List objects under a prefix
storageRouter.post('/storage/:bucket/list', requireAuth, async (req: AuthRequest, res) => {
  const bucket = String(req.params['bucket'] ?? '');
  if (!ALLOWED_BUCKETS.has(bucket)) {
    res.status(400).json({ data: null, error: { message: 'Invalid storage bucket' } });
    return;
  }
  const rawPrefix = String(req.body?.prefix ?? '').replace(/^\/+|\/+$/g, '');
  const prefix = rawPrefix ? sanitizeStoragePath(rawPrefix) : '';
  if (rawPrefix && !prefix) {
    res.status(400).json({ data: null, error: { message: 'Invalid prefix' } });
    return;
  }
  const limit = Math.min(Math.max(1, Number(req.body?.limit ?? 100)), 1000);
  const offset = Math.max(0, Number(req.body?.offset ?? 0));

  try {
    const rows = prefix
      ? await db
          .select({
            path: media_blobs.path,
            size_bytes: media_blobs.size_bytes,
            content_type: media_blobs.content_type,
            created_at: media_blobs.created_at,
            updated_at: media_blobs.updated_at,
          })
          .from(media_blobs)
          .where(and(eq(media_blobs.bucket, bucket), like(media_blobs.path, `${prefix}/%`)))
      : await db
          .select({
            path: media_blobs.path,
            size_bytes: media_blobs.size_bytes,
            content_type: media_blobs.content_type,
            created_at: media_blobs.created_at,
            updated_at: media_blobs.updated_at,
          })
          .from(media_blobs)
          .where(eq(media_blobs.bucket, bucket));

    const slice = rows.slice(offset, offset + limit).map((r) => ({
      name: prefix ? r.path.slice(prefix.length + 1) : r.path,
      id: r.path,
      created_at: r.created_at,
      updated_at: r.updated_at,
      metadata: { size: r.size_bytes, mimetype: r.content_type },
    }));

    res.json({ data: slice, error: null });
  } catch (err: any) {
    res.status(500).json({ data: null, error: { message: err?.message || 'List failed' } });
  }
});

// Remove objects
storageRouter.post('/storage/:bucket/remove', requireAuth, async (req: AuthRequest, res) => {
  const bucket = String(req.params['bucket'] ?? '');
  if (!ALLOWED_BUCKETS.has(bucket)) {
    res.status(400).json({ data: null, error: { message: 'Invalid storage bucket' } });
    return;
  }
  const actor = req.actor!;
  if (!canWriteTable(actor, 'media_items', 'delete')) {
    res.status(403).json({ data: null, error: { message: 'Permission denied to delete media' } });
    return;
  }
  const paths = Array.isArray(req.body?.paths) ? (req.body.paths as string[]) : [];
  const removed: Array<{ name: string }> = [];
  for (const raw of paths) {
    const clean = sanitizeStoragePath(String(raw ?? ''));
    if (!clean) continue;
    await db
      .delete(media_blobs)
      .where(and(eq(media_blobs.bucket, bucket), eq(media_blobs.path, clean)));
    await deleteBlob(bucket, clean);
    // The picture as it was before names were covered must not outlive it.
    if (bucket === 'media') await deleteBlob('originals', clean);
    removed.push({ name: clean });
  }
  res.json({ data: removed, error: null });
});

// Stream / download object via signed URL OR Bearer auth (supports HTTP Range for video/audio)
storageRouter.get(
  '/storage/:bucket/object/*objectPath',
  optionalAuth,
  async (req: AuthRequest, res) => {
    const bucket = String(req.params['bucket'] ?? '');
    if (!ALLOWED_BUCKETS.has(bucket)) {
      res.status(400).json({ error: 'Invalid bucket' });
      return;
    }
    const rawPathParam = Array.isArray(req.params['objectPath'])
      ? req.params['objectPath'].join('/')
      : String(req.params['objectPath'] ?? '');
    const objectPath = sanitizeStoragePath(rawPathParam);
    if (!objectPath) {
      res.status(400).json({ error: 'Invalid path' });
      return;
    }

    const token = typeof req.query['token'] === 'string' ? req.query['token'] : '';
    const exp = typeof req.query['exp'] === 'string' ? req.query['exp'] : '';
    const hasValidSignedToken = token && exp ? verifyObjectToken(bucket, objectPath, token, exp) : false;

    if (!hasValidSignedToken) {
      if (!req.actor) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
      const canSee = await canActorSeeStoragePath(req.actor, bucket, objectPath);
      if (!canSee) {
        res.status(403).json({ error: 'Forbidden' });
        return;
      }
    }

    try {
      const rows = await db
        .select({ content_type: media_blobs.content_type })
        .from(media_blobs)
        .where(and(eq(media_blobs.bucket, bucket), eq(media_blobs.path, objectPath)))
        .limit(1);
      if (rows.length === 0) {
        res.status(404).json({ error: 'Object not found' });
        return;
      }
      const contentType = rows[0].content_type || 'application/octet-stream';
      res.setHeader('Content-Type', contentType);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      // Prevent active XSS if someone uploads an SVG or HTML file and navigates directly
      if (contentType.includes('html') || contentType.includes('svg')) {
        res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; sandbox");
      }

      // Express handles ranges (seeking in audio/video), ETags and 304s.
      res.sendFile(
        blobFilePath(bucket, objectPath),
        { dotfiles: 'allow', headers: { 'Cache-Control': 'private, max-age=86400' }, cacheControl: false },
        (err: any) => {
          if (!err || res.headersSent) return;
          res.removeHeader('Content-Type');
          res.status(err.statusCode || err.status || 500).json({ error: 'Failed to read object' });
        },
      );
    } catch (err) {
      console.error('[storage] read failed:', err);
      res.status(500).json({ error: 'Failed to read object' });
    }
  },
);
