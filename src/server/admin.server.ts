import { and, asc, sql, count, desc, eq, ilike, inArray, notInArray, or } from 'drizzle-orm';
import { hashPassword } from 'better-auth/crypto';
import { z } from 'zod';
import { withDatabase } from '../db/database.server';
import { accounts, audit, banners, brands, categories, content, enquiries, enquiryActivity, media, productImages, products, sessions, settings, users } from '../db/schema';
import { staffSession } from './auth.server';
import { businessDefaults, editableContent } from '../utils/business';
import { csvRows } from '../utils/inventoryCsv';

const id = z.string().trim().min(1).max(100);
const localized = z.object({ en: z.string().trim().min(1).max(20000), ja: z.string().trim().max(20000).optional() });
const state = z.enum(['draft', 'published', 'archived']);
const stock = z.enum(['unknown', 'available', 'reserved', 'sold']);
const nullable = z.string().trim().max(120).nullable();
const integer = z.number().int().min(0).max(2147483647).nullable();
const product = z.object({
  action: z.literal('product'), id: id.optional(),
  reference: id, title: localized, description: localized.nullable(), make: nullable, model: nullable,
  year: z.number().int().min(1800).max(2200).nullable(), mileageKm: integer, operatingHours: integer,
  transmission: nullable, fuelType: nullable, color: nullable, bodyType: nullable, condition: nullable,
  categoryId: id.nullable(), brandId: id.nullable(), publication: state, stock,
  featured: z.boolean(), previouslyTraded: z.boolean(), quotation: z.boolean(),
  priceMinor: integer, currency: z.string().regex(/^[A-Z]{3}$/).nullable(),
  specifications: z.record(z.string().max(100), z.string().max(300)),
  features: z.array(localized).max(30),
  seoTitle: localized.nullable(), seoDescription: localized.nullable(),
  gallery: z.array(z.object({ mediaId: id, alt: localized.nullable() })).max(30),
}).refine((value) => (value.priceMinor === null) === (value.currency === null), 'Price and currency must be supplied together');
const commandSchema = z.union([
  z.object({ action: z.literal('import'), rows: csvRows }),
  product,
  z.object({ action: z.literal('category'), id: id.optional(), slug: z.string().regex(/^[a-z0-9-]+$/).max(80),
    filter: id, name: localized, description: localized.nullable(), imageId: id.nullable(),
    visible: z.boolean(), sortOrder: z.number().int().min(0).max(9999) }),
  z.object({ action: z.literal('brand'), id: id.optional(), name: id, description: localized.nullable(), logoId: id.nullable(), visible: z.boolean() }),
  z.object({ action: z.literal('banner'), id: id.optional(), title: localized, imageId: id.nullable(),
    href: z.string().max(500).refine((value) => /^\/(?![\\/])[^\\]*$/.test(value) || /^https:\/\//.test(value)).nullable(),
    publication: state, sortOrder: z.number().int().min(0).max(9999) }),
  z.object({ action: z.literal('enquiry'), id, status: z.enum(['new', 'contacted', 'in-progress', 'resolved', 'closed']),
    note: z.string().trim().max(3000).optional(), assigneeId: id.nullable() }),
  z.object({ action: z.literal('content'), key: id.refine(editableContent), value: localized, publish: z.boolean() }),
  z.object({ action: z.literal('setting'), key: id.refine((key) => Object.prototype.hasOwnProperty.call(businessDefaults, key)), value: localized })
    .refine(({ key, value }) => {
      const valid = (text: string) => {
        if (key === 'email') return z.email().safeParse(text).success;
        if (key === 'phone' || key === 'whatsapp') return /^\+?[0-9 .()-]{7,25}$/.test(text);
        if (key === 'instagram') return /^https:\/\/www\.instagram\.com\/[a-zA-Z0-9_.]+\/?$/.test(text);
        if (key === 'logo' || key === 'favicon') return /^\/images\/[a-zA-Z0-9_.% -]+$/.test(text) || /^https:\/\/ik\.imagekit\.io\/[a-zA-Z0-9_/%.-]+$/.test(text);
        return text.length <= 1000;
      };
      return valid(value.en) && (!value.ja || valid(value.ja));
    }),
  z.object({ action: z.literal('user'), id: id.optional(), name: id, email: z.email().max(254),
    role: z.enum(['admin', 'staff']), enabled: z.boolean(), password: z.string().min(12).max(128).optional(),
    revoke: z.boolean().optional() }).refine((value) => !!value.id || !!value.password),
  z.object({ action: z.literal('bulk'), ids: z.array(id).min(1).max(100), publication: state.optional(), stock: stock.optional() })
    .refine((value) => value.publication !== undefined || value.stock !== undefined),
]);

function response(data: unknown, status = 200) {
  return Response.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } });
}

export async function adminRequest(request: Request) {
  if (request.method === 'POST' && request.headers.get('Origin') !== new URL(request.url).origin) return response({}, 403);
  const member = await staffSession(request.headers);
  if (!member) return response({ error: 'Sign in required' }, 401);
  const administrator = member.user.role === 'admin';
  const params = new URL(request.url).searchParams;
  if (request.method === 'GET') {
    const view = params.get('view');
    if (view && ['content', 'settings', 'banners', 'audit', 'users'].includes(view) && !administrator) return response({}, 403);
    return withDatabase(async (db) => {
      switch (view) {
        case 'products': {
          const term = String(params.get('q') ?? '').trim().slice(0, 100);
          const rawPage = Number(params.get('page') ?? 0);
          const page = Number.isSafeInteger(rawPage) ? Math.min(1000, Math.max(0, rawPage)) : 0;
          const pattern = '%' + term + '%';
          const where = term ? or(
            ilike(products.reference, pattern), ilike(products.make, pattern), ilike(products.model, pattern),
            ilike(sql`${products.title}->>'en'`, pattern), ilike(sql`${products.title}->>'ja'`, pattern),
          ) : undefined;
          const matches = await db.select().from(products).where(where)
            .orderBy(desc(products.updatedAt), asc(products.id)).limit(26).offset(page * 25);
          const rows = matches.slice(0, 25);
          const gallery = rows.length ? await db.select({ image: productImages, url: media.url }).from(productImages)
            .innerJoin(media, eq(productImages.mediaId, media.id))
            .where(inArray(productImages.productId, rows.map(({ id }) => id))).orderBy(asc(productImages.position)) : [];
          return response({
            rows: rows.map((row) => {
              const images = gallery.filter(({ image }) => image.productId === row.id);
              return { ...row, coverUrl: images[0]?.url ?? null, gallery: images.map(({ image }) => image) };
            }),
            more: matches.length > rows.length,
          });
        }
        case 'categories': return response(await db.select().from(categories).orderBy(asc(categories.sortOrder)).limit(100));
        case 'brands': return response(await db.select().from(brands).orderBy(asc(brands.name)).limit(100));
        case 'banners': return response(await db.select().from(banners).orderBy(asc(banners.sortOrder)).limit(100));
        case 'content': return response(await db.select().from(content).orderBy(asc(content.key)).limit(100));
        case 'settings': return response(await db.select().from(settings).orderBy(asc(settings.key)).limit(100));
        case 'users': return response(await db.select({ id: users.id, name: users.name, email: users.email, role: users.role, banned: users.banned }).from(users).orderBy(asc(users.name)).limit(100));
        case 'audit': return response(await db.select().from(audit).orderBy(desc(audit.createdAt)).limit(100));
        case 'enquiries': {
          const term = String(params.get('q') ?? '').trim().slice(0,100);
          const rows = await db.select().from(enquiries).where(term ? or(ilike(enquiries.subject,'%'+term+'%'),ilike(enquiries.email,'%'+term+'%')) : undefined).orderBy(desc(enquiries.createdAt)).limit(100);
          const notes = rows.length ? await db.select().from(enquiryActivity).where(inArray(enquiryActivity.enquiryId, rows.map(({id}) => id))).orderBy(asc(enquiryActivity.createdAt)).limit(500) : [];
          const staff = await db.select({id:users.id,name:users.name}).from(users).where(eq(users.banned,false)).limit(100);
          return response({ rows, notes, staff });
        }
        default: {
          const [inventory, open, recent] = await Promise.all([
            db.select({ publication: products.publication, stock: products.stock, total: count() }).from(products).groupBy(products.publication, products.stock),
            db.select({ total: count() }).from(enquiries).where(notInArray(enquiries.status, ['resolved', 'closed'])),
            db.select({ id: enquiries.id, subject: enquiries.subject, status: enquiries.status, createdAt: enquiries.createdAt })
              .from(enquiries).orderBy(desc(enquiries.createdAt)).limit(5),
          ]);
          return response({ inventory, unresolved: open[0].total, recent });
        }
      }
    });
  }

  const parsed = commandSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return response({ error: 'Check the required fields and format' }, 400);
  const command = parsed.data;
  if (['banner', 'content', 'setting', 'user'].includes(command.action) && !administrator) return response({}, 403);
  try {
    const passwordHash = command.action === 'user' && command.password ? await hashPassword(command.password) : null;
    return await withDatabase((db) => db.transaction(async (tx) => {
      let targetId = 'id' in command ? command.id ?? crypto.randomUUID() : 'key' in command ? command.key : crypto.randomUUID();
      const updatedAt = new Date();
      switch (command.action) {
        case 'import': {
          await tx.insert(products).values(command.rows.map(({ reference, titleEn, titleJa, make, model, year, stock, publication }) => ({
            id: crypto.randomUUID(), reference, title: { en: titleEn, ja: titleJa || undefined },
            make: make || null, model: model || null, year: year ? Number(year) : null, stock, publication,
          })));
          targetId = String(command.rows.length);
          break;
        }
        case 'product': {
          const { action: _action, gallery, id: existingId, ...values } = command;
          if (existingId) {
            const [updated] = await tx.update(products).set({ ...values, updatedAt }).where(eq(products.id, existingId)).returning({ id: products.id });
            if (!updated) return response({}, 404);
          } else await tx.insert(products).values({ ...values, id: targetId });
          await tx.delete(productImages).where(eq(productImages.productId, targetId));
          if (gallery.length) {
            const ids = gallery.map(({mediaId}) => mediaId);
            const files = await tx.select({ id: media.id }).from(media).where(inArray(media.id, ids)).for('key share');
            if (files.length !== new Set(ids).size) throw new Error('Invalid media reference');
            await tx.insert(productImages).values(gallery.map((image, position) => ({ ...image, productId: targetId, position })));
          }
          break;
        }
        case 'category': {
          const { action: _action, id: existingId, ...values } = command;
          if (existingId) {
            const [existing] = await tx.select({ filter: categories.filter }).from(categories).where(eq(categories.id, existingId));
            if (!existing || existing.filter !== values.filter) return response({ error: 'The existing category filter key must be preserved' }, 400);
            await tx.update(categories).set({ ...values, updatedAt }).where(eq(categories.id, existingId));
          }
          else await tx.insert(categories).values({ ...values, id: targetId });
          break;
        }
        case 'brand': {
          const { action: _action, id: existingId, ...values } = command;
          if (existingId) await tx.update(brands).set({ ...values, updatedAt }).where(eq(brands.id, existingId));
          else await tx.insert(brands).values({ ...values, id: targetId });
          break;
        }
        case 'banner': {
          const { action: _action, id: existingId, ...values } = command;
          if (existingId) await tx.update(banners).set({ ...values, updatedAt }).where(eq(banners.id, existingId));
          else await tx.insert(banners).values({ ...values, id: targetId });
          break;
        }
        case 'enquiry': {
          const [updated] = await tx.update(enquiries).set({ status: command.status, assigneeId: command.assigneeId, updatedAt })
            .where(eq(enquiries.id, command.id)).returning({ id: enquiries.id });
          if (!updated) return response({}, 404);
          await tx.insert(enquiryActivity).values({ id: crypto.randomUUID(), enquiryId: command.id, actorId: member.user.id, kind: command.status, note: command.note || null });
          break;
        }
        case 'content': {
          const changes = { draft: command.value, ...(command.publish ? { published: command.value } : {}) };
          await tx.insert(content).values({ key: command.key, ...changes }).onConflictDoUpdate({
            target: content.key, set: { ...changes, updatedAt },
          });
          break;
        }
        case 'setting':
          if (command.key === 'logo' || command.key === 'favicon') {
            const urls = new Set(Object.values(command.value).filter((value) => value.startsWith('https://')));
            if (urls.size) {
              const refs = await tx.select({ id: media.id }).from(media).where(inArray(media.url, [...urls])).for('key share');
              if (refs.length !== urls.size) return response({ error: 'Select a verified image from the media library' }, 400);
            }
          }
          await tx.insert(settings).values({ key: command.key, value: command.value }).onConflictDoUpdate({
            target: settings.key, set: { value: command.value, updatedAt },
          });
          break;
        case 'user': {
          await tx.execute(sql`select pg_advisory_xact_lock(53617001)`);
          if (!command.id) {
            if (!passwordHash) return response({}, 400);
            await tx.insert(users).values({ id: targetId, name: command.name, email: command.email.toLowerCase(), emailVerified: true, role: command.role, banned: !command.enabled });
            await tx.insert(accounts).values({ id: crypto.randomUUID(), userId: targetId, accountId: targetId, providerId: 'credential', password: passwordHash });
            break;
          }
          const [current] = await tx.select().from(users).where(eq(users.id, command.id));
          if (!current) return response({}, 404);
          if (current.role === 'admin' && !current.banned && (!command.enabled || command.role !== 'admin')) {
            const [active] = await tx.select({ total: count() }).from(users).where(and(eq(users.role, 'admin'), eq(users.banned, false)));
            if (active.total <= 1) return response({ error: 'Keep at least one active administrator' }, 409);
          }
          await tx.update(users).set({ name: command.name, email: command.email.toLowerCase(), role: command.role, banned: !command.enabled, updatedAt }).where(eq(users.id, command.id));
          if (passwordHash) await tx.update(accounts).set({ password: passwordHash, updatedAt }).where(and(eq(accounts.userId, command.id), eq(accounts.providerId, 'credential')));
          if (command.revoke || passwordHash || !command.enabled || current.role !== command.role || current.email !== command.email.toLowerCase()) {
            await tx.delete(sessions).where(eq(sessions.userId, command.id));
          }
          break;
        }
        case 'bulk':
          targetId = command.ids.join(',');
          await tx.update(products).set({ publication: command.publication, stock: command.stock, updatedAt }).where(inArray(products.id, command.ids));
          break;
      }
      await tx.insert(audit).values({ id: crypto.randomUUID(), actorId: member.user.id, action: 'update', target: command.action, targetId });
      return response({ id: targetId });
    }));
  } catch {
    return response({ error: 'The record could not be saved. Check for duplicate references or unavailable images.' }, 409);
  }
}
