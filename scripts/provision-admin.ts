import { hashPassword } from 'better-auth/crypto';
import { and, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { DatabaseTargetError, openScriptDatabase } from '../src/db/database.server';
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
async function provision() {
  if (!input.success) throw new DatabaseTargetError('Provide ADMIN_EMAIL, ADMIN_NAME, and a password of 12–128 characters on stdin.');
  const { email, name, password } = input.data;
  if (process.env.BTJ_TARGET_ENV === 'isolated' && !email.endsWith('.test')) {
    throw new DatabaseTargetError('Use a dedicated .test address for the isolated administrator.');
  }
  const connection = await openScriptDatabase();
  try {
    const hash = await hashPassword(password);
    await connection.db.transaction(async (db) => {
      await db.execute(sql`select pg_advisory_xact_lock(53617001)`);
      const [collision] = await db.select({ id: users.id }).from(users).where(eq(sql`lower(${users.email})`, email)).limit(1);
      if (collision) throw new DatabaseTargetError('The requested email is already assigned.');
      const [existing] = await db.select({ id: users.id }).from(users)
        .where(and(eq(users.role, 'admin'), sql`${users.banned} is not true`)).limit(1);
      if (existing) throw new DatabaseTargetError('An active administrator already exists.');
      const userId = crypto.randomUUID();
      await db.insert(users).values({ id: userId, name, email, emailVerified: true, role: 'admin' });
      await db.insert(accounts).values({
        id: crypto.randomUUID(), userId, accountId: userId, providerId: 'credential', password: hash,
      });
    });
    console.log('Administrator provisioned in the verified ' + connection.target + ' database.');
  } finally {
    await connection.close();
  }
}

try { await provision(); }
catch (failure) {
  console.error(failure instanceof DatabaseTargetError ? failure.message : 'Administrator provisioning failed.');
  process.exitCode = 1;
}
