import { createServerFn } from '@tanstack/react-start';
import { getRequest } from '@tanstack/react-start/server';
import { z } from 'zod';
import { and, count, eq, gt, sql } from 'drizzle-orm';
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

export const submitEnquiry = createServerFn({ method: 'POST' }).validator(input).handler(async ({ data }) => {
  const request = getRequest();
  if (request.headers.get('Origin') !== new URL(request.url).origin) return { accepted: false };
  if (data.website) return { accepted: false };
  const { website: _honeypot, ...contact } = data;
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(contact)));
  const requestKey = [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  return withDatabase((db) => db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${contact.email}))`);
    const [duplicate] = await tx.select({ id: enquiries.id }).from(enquiries).where(eq(enquiries.requestKey, requestKey));
    if (duplicate) return { accepted: true };
    const [recent] = await tx.select({ total: count() }).from(enquiries)
      .where(and(eq(enquiries.email, contact.email), gt(enquiries.createdAt, new Date(Date.now() - 3600000))));
    if (recent.total >= 5) return { accepted: false };
    if (contact.productId) {
      const [product] = await tx.select({ id: products.id }).from(products)
        .where(and(eq(products.id, contact.productId), eq(products.publication, 'published')));
      if (!product) return { accepted: false };
    }
    await tx.insert(enquiries).values({
      ...contact, id: crypto.randomUUID(), requestKey, phone: contact.phone || null, country: contact.country || null,
    });
    return { accepted: true };
  }));
});
