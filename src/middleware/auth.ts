import type { Request, Response, NextFunction } from 'express';
import { loadActorByUid, type ActorContext, type LocalIdentity } from '../server/bootstrap.ts';
import {
  isAccessExpired,
  isAccessSessionToken,
  verifyAccessSessionToken,
} from '../server/accessCode.ts';

export interface AuthRequest extends Request {
  user?: LocalIdentity;
  actor?: ActorContext;
}

export async function resolveTokenToActor(token: string): Promise<{
  ok: boolean;
  status?: number;
  error?: string;
  code?: string;
  user?: LocalIdentity;
  actor?: ActorContext;
}> {
  if (!token) {
    return { ok: false, status: 401, error: 'Unauthorized: Empty token' };
  }

  // Sessions are signed locally when someone signs in with an access code.
  if (isAccessSessionToken(token)) {
    const payload = verifyAccessSessionToken(token);
    if (!payload) {
      return { ok: false, status: 401, error: 'Session expired or invalid. Please sign in again.' };
    }
    try {
      const actor = await loadActorByUid(payload.uid);
      if (!actor) {
        return { ok: false, status: 401, error: 'Account not found.' };
      }
      // Instant revocation whenever admin changes the user's access code
      if (actor.accessVersion !== payload.ver) {
        return {
          ok: false,
          status: 401,
          error: 'Your access code was updated by an administrator. Please sign in with your new code.',
          code: 'ACCESS_CODE_ROTATED',
        };
      }
      if (!actor.isSuperAdmin && isAccessExpired(actor.accessExpiresAt)) {
        return {
          ok: false,
          status: 403,
          error: 'Your access period has expired. Please contact your administrator.',
          code: 'ACCESS_EXPIRED',
        };
      }
      return {
        ok: true,
        user: { uid: actor.uid, email: actor.email, name: actor.displayName ?? undefined },
        actor,
      };
    } catch (error) {
      console.error('Transient error loading Access Code actor:', error);
      return { ok: false, status: 503, error: 'Temporarily unable to verify session. Please retry.' };
    }
  }

  return { ok: false, status: 401, error: 'Unauthorized: Invalid token' };
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Unauthorized: Missing token' });
      return;
    }

    const token = authHeader.slice('Bearer '.length).trim();
    const resolved = await resolveTokenToActor(token);
    if (!resolved.ok || !resolved.actor) {
      res.status(resolved.status || 401).json({ error: resolved.error || 'Unauthorized', code: resolved.code });
      return;
    }

    req.user = resolved.user;
    req.actor = resolved.actor;
    next();
  } catch (err) {
    console.error('Unhandled error in requireAuth:', err);
    res.status(503).json({ error: 'Temporarily unable to verify session. Please retry.' });
  }
};

export const optionalAuth = async (
  req: AuthRequest,
  _res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const token = authHeader.slice('Bearer '.length).trim();
      if (token) {
        const resolved = await resolveTokenToActor(token);
        if (resolved.ok && resolved.actor) {
          req.user = resolved.user;
          req.actor = resolved.actor;
        }
      }
    }
  } catch (err) {
    console.error('Unhandled error in optionalAuth:', err);
  }
  next();
};
