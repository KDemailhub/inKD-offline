/** Recordings that were replaced or removed stay for a month, so Undo and an older page still work, and then go. */
import { pool } from '../db/index.ts';
import { deleteBlob } from './blobFiles.ts';

export async function clearOldVoices(): Promise<number> {
  const old = await pool.query(`
    SELECT m."id", m."storage_path" FROM "media_items" m
    WHERE m."metadata"->>'voice_of' IS NOT NULL
      AND m."created_at" < NOW() - INTERVAL '30 days'
      AND NOT EXISTS (SELECT 1 FROM "topics" t WHERE t."extras"->'voice'->>'media' = m."id")
      AND NOT EXISTS (SELECT 1 FROM "topic_media" l WHERE l."media_id" = m."id")
      AND NOT EXISTS (SELECT 1 FROM "sentence_media_links" s WHERE s."media_id" = m."id")
      AND NOT EXISTS (SELECT 1 FROM "album_media" a WHERE a."media_id" = m."id")`);
  for (const row of old.rows as { id: string; storage_path: string }[]) {
    await pool.query('DELETE FROM "media_items" WHERE "id" = $1', [row.id]);
    const shared = await pool.query('SELECT 1 FROM "media_items" WHERE "storage_path" = $1 LIMIT 1', [row.storage_path]);
    if (shared.rows.length) continue;
    await pool.query('DELETE FROM "media_blobs" WHERE "bucket" = \'media\' AND "path" = $1', [row.storage_path]);
    await deleteBlob('media', row.storage_path);
  }
  return old.rows.length;
}
