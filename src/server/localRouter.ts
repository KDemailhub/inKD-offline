/** Endpoints that exist only in the offline desktop edition. */
import { Router } from 'express';
import crypto from 'node:crypto';
import { z } from 'zod';
import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { profiles, user_roles } from '../db/schema.ts';
import { requireAuth } from '../middleware/auth.ts';
import { ensureAndLoadActor, invalidateActorCache, logAudit } from './bootstrap.ts';
import { generateAccessCode, hashAccessCode, mintAccessSessionToken } from './accessCode.ts';
import { DATA_DIR } from './localEnv.ts';
import { aiStatus, translateSentence } from './localAi.ts';

async function findOwnerId(): Promise<string | null> {
  const rows = await db
    .select({ user_id: user_roles.user_id })
    .from(user_roles)
    .where(eq(user_roles.role, 'super_admin'))
    .limit(1);
  return rows[0]?.user_id ?? null;
}

export const localRouter = Router();

localRouter.get('/local/status', async (_req, res) => {
  res.json({ needsSetup: (await findOwnerId()) === null });
});

localRouter.get('/local/info', requireAuth, (_req, res) => {
  res.json({ dataDir: DATA_DIR, ai: aiStatus() });
});

const SetupSchema = z.object({
  email: z.string().trim().email().max(255).transform((s) => s.toLowerCase()),
  displayName: z.string().trim().min(1).max(80),
  accessCode: z.string().trim().min(6).max(128),
});

let setupRunning = false;

/** First launch only: creates the owner. Refuses once any owner exists. */
localRouter.post('/local/setup', async (req, res) => {
  const parsed = SetupSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: 'Enter your name, a valid email and an access code of at least 6 characters.' });
    return;
  }
  if (setupRunning || (await findOwnerId())) {
    res.status(409).json({ error: 'This app has already been set up. Please sign in.' });
    return;
  }
  setupRunning = true;
  try {
    const { email, displayName, accessCode } = parsed.data;
    const uid = `local:${crypto.randomUUID()}`;
    await ensureAndLoadActor({ uid, email, name: displayName });
    const { hash, salt } = hashAccessCode(accessCode);
    await db
      .update(profiles)
      .set({
        access_code_hash: hash,
        access_code_salt: salt,
        access_code_updated_at: new Date().toISOString(),
      })
      .where(eq(profiles.user_id, uid));
    invalidateActorCache(uid);
    await logAudit({ uid, email }, 'app.setup', 'user', uid, {});
    const { token, expiresAt } = mintAccessSessionToken({ uid, email, ver: 1 });
    res.json({
      access_token: token,
      expires_at: expiresAt,
      user: { id: uid, email, display_name: displayName },
    });
  } catch (err: any) {
    console.error('[local-setup] error:', err);
    res.status(500).json({ error: 'Setup failed. Please try again.' });
  } finally {
    setupRunning = false;
  }
});

const TranslateSchema = z.object({
  text: z.string().max(4000),
  target: z.enum(['fr', 'ru', 'hi']),
});

localRouter.post('/local/translate', requireAuth, async (req, res) => {
  const parsed = TranslateSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: 'Unsupported translation request.' });
    return;
  }
  try {
    res.json({ text: await translateSentence(parsed.data.text, parsed.data.target) });
  } catch (err: any) {
    console.error('[local-translate] error:', err);
    res.status(500).json({ error: err?.message || 'Translation failed' });
  }
});

/**
 * Recovery for a forgotten owner code: `inKD.exe --reset-owner-code`.
 * Not reachable over HTTP; it needs access to this Windows account.
 */
export async function resetOwnerAccessCode(): Promise<{ email: string | null; accessCode: string } | null> {
  const uid = await findOwnerId();
  if (!uid) return null;
  const rows = await db.select().from(profiles).where(eq(profiles.user_id, uid)).limit(1);
  const accessCode = generateAccessCode();
  const { hash, salt } = hashAccessCode(accessCode);
  await db
    .update(profiles)
    .set({
      access_code_hash: hash,
      access_code_salt: salt,
      access_code_updated_at: new Date().toISOString(),
      access_version: (rows[0]?.access_version ?? 1) + 1,
    })
    .where(eq(profiles.user_id, uid));
  invalidateActorCache(uid);
  await logAudit({ uid, email: rows[0]?.email }, 'app.owner_code_reset', 'user', uid, {});
  return { email: rows[0]?.email ?? null, accessCode };
}
