import { hashPassword } from 'better-auth/crypto';
import { and, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { openDatabase } from '../src/db/database.server';
import { accounts, users } from '../src/db/schema';

const input = z.object({
  email: z.email().transform((email) => email.toLowerCase()),
  name: z.string().trim().min(1).max(100),
  password: z.string().min(12).max(128),
}).safeParse({
  email: process.env.ADMIN_EMAIL,
  name: process.env.ADMIN_NAME,
  password: (await Bun.stdin.text()).replace(/\r?\n$/, ''),
});
if (!input.success) throw new Error('Provide ADMIN_EMAIL, ADMIN_NAME, and a password of 12–128 characters on stdin');
const connection = openDatabase(process.env.DATABASE_URL_DIRECT);
try {
  const { email, name, password } = input.data;
  const hash = await hashPassword(password);
  await connection.db.transaction(async (db) => {
    await db.execute(sql`select pg_advisory_xact_lock(53617001)`);
    const [existing] = await db.select({ id: users.id }).from(users)
      .where(and(eq(users.role, 'admin'), eq(users.banned, false))).limit(1);
    if (existing) throw new Error('An active administrator already exists');
    const userId = crypto.randomUUID();
    await db.insert(users).values({ id: userId, name, email, emailVerified: true, role: 'admin' });
    await db.insert(accounts).values({
      id: crypto.randomUUID(), userId, accountId: userId, providerId: 'credential', password: hash,
    });
  });
  console.log('Administrator provisioned');
} finally {
  await connection.close();
}
