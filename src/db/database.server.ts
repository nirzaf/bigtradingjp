import { Pool } from '@neondatabase/serverless';
import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/neon-serverless';
import * as schema from './schema';

export function openDatabase(url = process.env.DATABASE_URL) {
  if (!url) throw new Error('DATABASE_URL is required');
  const pool = new Pool({ connectionString: url, max: 1, connectionTimeoutMillis: 10_000 });
  return { db: drizzle(pool, { schema }), close: () => pool.end() };
}

export async function withDatabase<T>(run: (db: ReturnType<typeof openDatabase>['db']) => Promise<T>) {
  const connection = openDatabase();
  try {
    return await run(connection.db);
  } finally {
    await connection.close();
  }
}

export class DatabaseTargetError extends Error {}

export async function openScriptDatabase() {
  const direct = process.env.DATABASE_URL_DIRECT;
  if (!direct) throw new DatabaseTargetError('Set DATABASE_URL_DIRECT to the verified direct connection.');
  const target = process.env.BTJ_TARGET_ENV;
  if (target !== 'isolated' && target !== 'production') {
    throw new DatabaseTargetError('Set BTJ_TARGET_ENV to isolated or production.');
  }
  let url: URL;
  try { url = new URL(direct); }
  catch { throw new DatabaseTargetError('The direct database connection URL is invalid.'); }
  const host = url.hostname.split('.')[0];
  if (!['postgresql:', 'postgres:'].includes(url.protocol) || !host || host.endsWith('-pooler')) {
    throw new DatabaseTargetError('Use an unpooled PostgreSQL connection URL.');
  }
  const expectedDatabase = target === 'isolated' ? process.env.BTJ_ISOLATED_DB : process.env.BTJ_DATABASE_NAME;
  const expectedHost = target === 'isolated' ? process.env.BTJ_ISOLATED_ENDPOINT : process.env.BTJ_DATABASE_HOST;
  const actualHost = target === 'isolated' ? host : url.hostname;
  if (!expectedDatabase || !expectedHost || !/^[A-Za-z0-9_-]+$/.test(expectedDatabase) ||
      actualHost !== expectedHost || url.pathname !== '/' + expectedDatabase) {
    throw new DatabaseTargetError('The connection does not match the independently verified database and host.');
  }

  const connection = openDatabase(direct);
  try {
    const { rows } = await connection.db.execute<{ name: string }>(sql`select current_database() as name`);
    if (rows[0]?.name === expectedDatabase) return { ...connection, target };
  } catch {
    // Driver exceptions can include connection details.
  }
  await connection.close();
  throw new DatabaseTargetError('Unable to verify the database through its direct connection.');
}
