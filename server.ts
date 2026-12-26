import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Server } from 'node:http';
import { closeDatabase, initDatabase, withDatabasePaused } from './src/db/index.ts';
import { clearOldVoices } from './src/server/voiceFiles.ts';
import { dbRouter } from './src/server/dbRouter.ts';
import { storageRouter } from './src/server/storageRouter.ts';
import { privacyRouter } from './src/server/privacyRouter.ts';
import { lessonRouter } from './src/server/lessonRouter.ts';
import { functionsRouter } from './src/server/functionsRouter.ts';
import { realtimeRouter } from './src/server/realtimeRouter.ts';
import { localRouter, resetOwnerAccessCode } from './src/server/localRouter.ts';
import { clearIncomingBlobs } from './src/server/blobFiles.ts';
import { ensureSystemDefaults } from './src/server/bootstrap.ts';
import { DATA_DIR } from './src/server/localEnv.ts';
import { disposeAi } from './src/server/localAi.ts';
import { automaticBackup, makeBackup } from './src/server/backup.ts';

const here = path.dirname(fileURLToPath(import.meta.url));
// Bundled: <app>/dist-server/server.mjs. From source: <repo>/server.ts.
const ROOT = path.basename(here) === 'dist-server' ? path.dirname(here) : here;
const HOST = '127.0.0.1';

async function listen(app: express.Express, firstPort: number): Promise<{ server: Server; port: number }> {
  for (let port = firstPort; port < firstPort + 20; port++) {
    const server = await new Promise<Server | null>((resolve, reject) => {
      const s = app.listen(port, HOST);
      s.once('listening', () => resolve(s));
      s.once('error', (err: NodeJS.ErrnoException) =>
        err.code === 'EADDRINUSE' || err.code === 'EACCES' ? resolve(null) : reject(err),
      );
    });
    if (server) return { server, port };
  }
  throw new Error(`No free port between ${firstPort} and ${firstPort + 19}.`);
}

async function startServer() {
  if (!DATA_DIR) throw new Error('INKD_DATA_DIR must point at the data folder.');
  await initDatabase(path.join(ROOT, 'drizzle'));
  await clearIncomingBlobs();
  await ensureSystemDefaults();
  // Opening the app comes first.
  setTimeout(() => void clearOldVoices().catch((err) => console.error('[voices]', err)), 90_000).unref();

  const app = express();
  app.disable('x-powered-by');

  // Only this laptop, addressed as this laptop: stops web pages from reaching
  // the app through DNS rebinding.
  app.use((req, res, next) => {
    if (req.hostname === HOST || req.hostname === 'localhost') next();
    else res.status(403).end();
  });

  // Uploads are streamed by their own route.
  app.use((req, res, next) => {
    if (req.path.startsWith('/api/storage/') && req.path.includes('/upload/')) {
      next();
      return;
    }
    express.json({ limit: '50mb' })(req, res, next);
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, timestamp: new Date().toISOString() });
  });

  app.use('/api', localRouter);
  app.use('/api', dbRouter);
  app.use('/api', storageRouter);
  app.use('/api', privacyRouter);
  app.use('/api', lessonRouter);
  app.use('/api', functionsRouter);
  app.use('/api', realtimeRouter);
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Not found' });
  });

  const distDir = path.join(ROOT, 'dist');
  app.use(express.static(distDir, { index: false }));
  app.get('/{*splat}', (_req, res) => {
    res.sendFile(path.join(distDir, 'index.html'));
  });

  const { server, port } = await listen(app, Number(process.env['PORT'] || 47615));
  console.log(`inKD ready on http://${HOST}:${port}`);
  return { server, port };
}

function backupTo(folder: string): Promise<string> {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  return makeBackup({ source: DATA_DIR!, dest: path.join(folder, `inKD backup ${stamp}`), pause: withDatabasePaused });
}

// The desktop shell runs this file as a utility process and talks over a port.
const parent = (process as any).parentPort as
  | { postMessage(m: unknown): void; on(e: 'message', cb: (e: { data: any }) => void): void }
  | undefined;

startServer()
  .then(({ server, port }) => {
    let stopping = false;
    const stop = async () => {
      if (stopping) return;
      stopping = true;
      server.close();
      server.closeAllConnections();
      await disposeAi().catch(() => {});
      await closeDatabase().catch(() => {});
      process.exit(0);
    };
    process.on('SIGINT', stop);
    process.on('SIGTERM', stop);

    parent?.on('message', async ({ data }) => {
      const reply = (body: object) => parent.postMessage({ replyTo: data.id, ...body });
      try {
        if (data.type === 'stop') await stop();
        else if (data.type === 'backup') reply({ result: await backupTo(data.folder) });
        else if (data.type === 'auto-backup') reply({ result: await automaticBackup({ source: DATA_DIR!, folder: data.folder, keep: data.keep, pause: withDatabasePaused }) });
        else if (data.type === 'reset-owner-code') reply({ result: await resetOwnerAccessCode() });
      } catch (err: any) {
        reply({ error: err?.message || String(err) });
      }
    });
    parent?.postMessage({ type: 'ready', port });
  })
  .catch((err) => {
    console.error('Fatal server startup error:', err);
    parent?.postMessage({ type: 'fatal', message: err?.message || String(err) });
    setTimeout(() => process.exit(1), 200);
  });
