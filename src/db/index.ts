/**
 * Embedded PostgreSQL (PGlite) for the offline edition.
 *
 * PGlite is real Postgres running in-process, so the SQL in the routers is
 * unchanged. It has a single connection, so `pool` below reproduces the small
 * part of node-postgres' Pool the routers use and keeps a transaction opened
 * through `connect()` from being interleaved with other queries.
 */
import fs from 'node:fs';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import * as schema from './schema.ts';
import { DATA_DIR } from '../server/localEnv.ts';

export interface QueryResultLike {
  rows: any[];
  rowCount: number;
}

let client: PGlite | null = null;

function getClient(): PGlite {
  if (!client) {
    if (DATA_DIR) {
      fs.mkdirSync(path.join(DATA_DIR, 'db'), { recursive: true });
      client = new PGlite(path.join(DATA_DIR, 'db'));
    } else {
      client = new PGlite();
    }
  }
  return client;
}

// --- Exclusive access -------------------------------------------------------
let tail: Promise<void> = Promise.resolve();

function acquire(): Promise<() => void> {
  let release!: () => void;
  const next = new Promise<void>((r) => (release = r));
  const ready = tail.then(() => release);
  tail = tail.then(() => next);
  return ready;
}

async function rawQuery(text: string, params?: unknown[], options?: any): Promise<any> {
  return getClient().query(text, params as any[], options);
}

async function exclusiveQuery(text: string, params?: unknown[], options?: any): Promise<any> {
  const release = await acquire();
  try {
    return await rawQuery(text, params, options);
  } finally {
    release();
  }
}

const toResult = (r: any): QueryResultLike => ({
  rows: r.rows,
  rowCount: r.affectedRows || r.rows.length,
});

export const pool = {
  async query(text: string, params?: unknown[]): Promise<QueryResultLike> {
    return toResult(await exclusiveQuery(text, params));
  },
  async connect() {
    const release = await acquire();
    let released = false;
    return {
      query: async (text: string, params?: unknown[]) => toResult(await rawQuery(text, params)),
      release: () => {
        if (!released) {
          released = true;
          release();
        }
      },
    };
  },
};

// Drizzle only needs `query` (the app never calls db.transaction()).
export const db = drizzle(
  { query: exclusiveQuery, exec: (sql: string) => getClient().exec(sql) } as unknown as PGlite,
  { schema },
);

export async function initDatabase(migrationsFolder: string): Promise<void> {
  await getClient().waitReady;
  await migrate(drizzle(getClient(), { schema }), { migrationsFolder });
}

/** Flush to disk so the data folder can be copied safely. */
export async function withDatabasePaused<T>(work: () => Promise<T>): Promise<T> {
  const release = await acquire();
  try {
    await getClient().exec('CHECKPOINT');
    return await work();
  } finally {
    release();
  }
}

export async function closeDatabase(): Promise<void> {
  const release = await acquire();
  try {
    await client?.close();
    client = null;
  } finally {
    release();
  }
}
