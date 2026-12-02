import { createServerFn } from '@tanstack/react-start';
import { getRequest } from '@tanstack/react-start/server';
import { z } from 'zod';
import { and, count, eq, gte, or, sql } from 'drizzle-orm';
import { withDatabase } from '../db/database.server';
import { enquiries, products } from '../db/schema';

const input = z.object({
  name: z.string().trim().min(1).max(120),
  email: z.email().max(254).transform((value) => value.toLowerCase()),
  phone: z.string().trim().max(40), country: z.string().trim().max(80),
  subject: z.string().trim().min(1).max(120), message: z.string().trim().min(5).max(4000),
  productId: z.string().max(100).optional(),
  website: z.string().max(200),
});

async function contactDigest(value: object) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(value)));
  return Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export const submitEnquiry = createServerFn({ method: 'POST' }).validator(input).handler(async ({ data }) => {
  const request = getRequest();
  if (request.headers.get('Origin') !== new URL(request.url).origin) return { accepted: false };
  if (data.website) return { accepted: false };
  const { website: _honeypot, ...legacy } = data;
  const contact = {
    name: data.name, email: data.email, phone: data.phone || null, country: data.country || null,
    subject: data.subject, message: data.message, productId: data.productId || null,
  };
  const [digest, legacyKey] = await Promise.all([contactDigest(contact), contactDigest(legacy)]);
  return withDatabase((db) => db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${contact.email}))`);
    const [duplicate] = await tx.select({ id: enquiries.id }).from(enquiries).where(and(
      or(eq(enquiries.payloadDigest, digest), eq(enquiries.requestKey, legacyKey)),
      gte(enquiries.createdAt, sql`now() - interval '10 minutes'`),
    )).limit(1);
    if (duplicate) return { accepted: true };
    const [recent] = await tx.select({ total: count() }).from(enquiries)
      .where(and(eq(enquiries.email, contact.email), gte(enquiries.createdAt, sql`now() - interval '1 hour'`)));
    if (recent.total >= 5) return { accepted: false };
    if (contact.productId) {
      const [product] = await tx.select({ id: products.id }).from(products)
        .where(and(eq(products.id, contact.productId), eq(products.publication, 'published'))).for('share');
      if (!product) return { accepted: false };
    }
    await tx.insert(enquiries).values({
      ...contact, id: crypto.randomUUID(), requestKey: crypto.randomUUID(), payloadDigest: digest,
    });
    return { accepted: true };
  }));
});
