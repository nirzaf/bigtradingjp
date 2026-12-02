import { neon } from '@neondatabase/serverless';
import { drizzle } from 'drizzle-orm/neon-http';
import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { admin } from 'better-auth/plugins';
import { adminAc, userAc } from 'better-auth/plugins/admin/access';
import { accounts, rateLimits, sessions, users, verifications } from '../db/schema';
import { siteOrigin } from '../utils/siteMetadata';

function createAuth() {
  const { DATABASE_URL, BETTER_AUTH_SECRET } = process.env;
  const previewHost = process.env.VERCEL_ENV === 'preview' ? process.env.VERCEL_URL : undefined;
  const baseURL = process.env.BETTER_AUTH_URL ?? (previewHost ? 'https://' + previewHost : undefined);
  if (!DATABASE_URL || !baseURL || !BETTER_AUTH_SECRET || BETTER_AUTH_SECRET.length < 32) {
    throw new Error('Authentication environment is incomplete');
  }
  // Staff can use the public site's admin path if the dedicated hostname is unavailable.
  const authBaseURL = process.env.VERCEL_ENV === 'production' ? {
    allowedHosts: [new URL(baseURL).host, new URL(siteOrigin).host],
    protocol: 'https' as const,
  } : baseURL;
  // A standalone Node server has no trusted ingress that rewrites forwarded headers.
  const hosted = !!process.env.VERCEL_ENV || import.meta.env.MODE === 'cloudflare';
  return betterAuth({
    appName: 'BIG TRADING',
    baseURL: authBaseURL,
    secret: BETTER_AUTH_SECRET,
    database: drizzleAdapter(drizzle(neon(DATABASE_URL)), {
      provider: 'pg',
      schema: { user: users, account: accounts, session: sessions, verification: verifications, rateLimit: rateLimits },
    }),
    emailAndPassword: { enabled: true, disableSignUp: true, minPasswordLength: 12 },
    rateLimit: { enabled: true, storage: 'database', window: 60, max: 10 },
    ...(hosted ? {} : { advanced: { ipAddress: { ipAddressHeaders: [] } } }),
    session: { expiresIn: 60 * 60 * 12, updateAge: 60 * 60 },
    plugins: [admin({ defaultRole: 'staff', adminRoles: ['admin'], roles: { admin: adminAc, staff: userAc } })],
  });
}

let auth: ReturnType<typeof createAuth> | undefined;
export const getAuth = () => auth ??= createAuth();

export async function staffSession(headers: Headers) {
  const session = await getAuth().api.getSession({ headers });
  return session && !session.user.banned && ['admin', 'staff'].includes(session.user.role ?? '') ? session : null;
}
