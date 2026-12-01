import { Pool } from '@neondatabase/serverless';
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
