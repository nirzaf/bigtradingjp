import { and, asc, sql, count, desc, eq, gte, ilike, inArray, lt, notInArray, or } from 'drizzle-orm';
import { hashPassword } from 'better-auth/crypto';
import { z } from 'zod';
import { withDatabase } from '../db/database.server';
import { accounts, audit, banners, brands, categories, content, enquiries, enquiryActivity, media, productImages, products, sessions, settings, users } from '../db/schema';
import { staffSession } from './auth.server';
import { businessDefaults, currencyMinorDigits, editableContent } from '../utils/business';
import { csvRows } from '../utils/inventoryCsv';
import { validateAdminSearch, type AdminFieldError, type AdminImportPreview, type AdminReferenceSuggestion, type AdminSearch } from '../types/admin';
import {
  AdminProblem, adminError, adminFailure, adminPage, adminResponse as response, literalSearch,
  pageNumber, pageSize, readAdminJson, validationError,
} from './admin-http.server';
import { lockMedia, requireActiveImages, type AdminDatabase, type AdminTransaction } from './media-operations.server';

const id = z.string().trim().min(1).max(100);
const expectedRevision = z.number().int().min(1).max(2147483647).optional();
const localized = z.object({
  en: z.string().max(20000).refine((value) => !!value.trim(), 'EN_REQUIRED'),
  ja: z.string().max(20000).optional(),
});
const state = z.enum(['draft', 'published', 'archived']);
const stock = z.enum(['unknown', 'available', 'reserved', 'sold']);
const nullable = z.string().trim().max(120).nullable();
const integer = z.number().int().min(0).max(2147483647).nullable();
const invalidUrl = (value: string) => Array.from(value).some((char) =>
  char === '\\' || char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127);
function validBannerLink(value: string) {
  if (invalidUrl(value)) return false;
  try {
    const base = 'https://same-origin.invalid';
    const url = new URL(value, base);
    if (value.startsWith('/')) return !value.startsWith('//') && url.origin === base;
    return /^https:\/\//i.test(value) && url.protocol === 'https:' && !url.username && !url.password;
  } catch {
    return false;
  }
}

function validSettingImage(value: string) {
  if (invalidUrl(value) || value.length > 2048) return false;
  if (/^\/images\/[a-zA-Z0-9_.% -]+$/.test(value)) return true;
  if (!value.startsWith('https://ik.imagekit.io/') || !URL.canParse(value)) return false;
  const url = new URL(value);
  return !url.hash && /^\/[a-zA-Z0-9_/%.-]+$/.test(url.pathname);
}

const product = z.object({
  action: z.literal('product'), id: id.optional(), expectedRevision,
  reference: id, title: localized, description: localized.nullable(), make: nullable, model: nullable,
  year: z.number().int().min(1800).max(2200).nullable(), mileageKm: integer, operatingHours: integer,
  transmission: nullable, fuelType: nullable, color: nullable, bodyType: nullable, condition: nullable,
  categoryId: id.nullable(), brandId: id.nullable(), publication: state, stock,
  featured: z.boolean(), previouslyTraded: z.boolean(), quotation: z.boolean(),
  priceMinor: integer, currency: z.string().regex(/^[A-Z]{3}$/).nullable(),
  specifications: z.record(z.string().max(100).refine((key) => !!key.trim()), z.string().max(300))
    .refine((value) => Object.keys(value).length <= 100, 'SPECIFICATION_LIMIT')
    .refine((value) => new Set(Object.keys(value).map((key) => key.normalize('NFC').trim().toLowerCase())).size === Object.keys(value).length),
  features: z.array(localized).max(30),
  seoTitle: localized.nullable(), seoDescription: localized.nullable(),
  gallery: z.array(z.object({ mediaId: id, alt: localized.nullable() })).max(30)
    .refine((images) => new Set(images.map(({ mediaId }) => mediaId)).size === images.length, 'DUPLICATE_MEDIA'),
}).refine((value) => (value.priceMinor === null) === (value.currency === null), { path: ['currency'] });

const importFields = { rows: csvRows, convertPublishedToDraft: z.boolean().optional() };
const commandSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('import'), ...importFields }),
  z.object({ action: z.literal('import-preview'), ...importFields }),
  product,
  z.object({ action: z.literal('category'), id: id.optional(), expectedRevision, slug: z.string().regex(/^[a-z0-9-]+$/).max(80),
    filter: id, name: localized, description: localized.nullable(), imageId: id.nullable(),
    visible: z.boolean(), sortOrder: z.number().int().min(0).max(9999) }),
  z.object({ action: z.literal('brand'), id: id.optional(), expectedRevision, name: id, description: localized.nullable(),
    logoId: id.nullable(), visible: z.boolean() }),
  z.object({ action: z.literal('banner'), id: id.optional(), expectedRevision, title: localized, imageId: id.nullable(),
    href: z.string().max(500).refine(validBannerLink, 'INVALID_URL').nullable(),
    publication: state, sortOrder: z.number().int().min(0).max(9999) }),
  z.object({ action: z.literal('enquiry'), id, expectedRevision, status: z.enum(['new', 'contacted', 'in-progress', 'resolved', 'closed']),
    note: z.string().max(3000).optional(), assigneeId: id.nullable() }),
  z.object({ action: z.literal('content'), key: id.refine(editableContent), value: localized, publish: z.boolean(),
    expectedRevision, create: z.literal(true).optional() }),
  z.object({ action: z.literal('setting'), key: id.refine((key) => Object.prototype.hasOwnProperty.call(businessDefaults, key)), value: localized,
    expectedRevision, create: z.literal(true).optional() }).refine(({ key, value }) => {
      const valid = (text: string) => {
        if (key === 'email') return z.email().safeParse(text).success;
        if (key === 'phone' || key === 'whatsapp') return /^\+?[0-9 .()-]{7,25}$/.test(text);
        if (key === 'instagram') return /^https:\/\/www\.instagram\.com\/[a-zA-Z0-9_.]+\/?$/.test(text);
        if (key === 'logo' || key === 'favicon') return validSettingImage(text);
        return text.length <= 1000;
      };
      return valid(value.en) && (!value.ja || valid(value.ja));
    }, { path: ['value'] }),
  z.object({ action: z.literal('user'), id: id.optional(), expectedRevision, name: id, email: z.email().max(254),
    role: z.enum(['admin', 'staff']), enabled: z.boolean(), password: z.string().min(12).max(128).optional(),
    revoke: z.boolean().optional() }).refine((value) => !!value.id || !!value.password, { path: ['password'] }),
  z.object({ action: z.literal('bulk'), items: z.array(z.object({ id, expectedRevision: z.number().int().positive() })).min(1).max(100)
    .refine((items) => new Set(items.map((item) => item.id)).size === items.length),
    publication: state.optional(), stock: stock.optional() })
    .refine((value) => value.publication !== undefined || value.stock !== undefined, { path: ['publication'] }),
]);

type Command = z.infer<typeof commandSchema>;
const privilegedViews = new Set(['content', 'settings', 'banners', 'audit', 'users']);
const recordViews = new Set([
  ...privilegedViews, 'dashboard', 'products', 'product', 'reference-available', 'reference-suggestion',
  'categories', 'brands', 'staff-options', 'enquiry', 'enquiries', 'enquiry-activity', 'session',
]);
const privilegedActions = new Set(['banner', 'content', 'setting', 'user']);
const userColumns = { id: users.id, name: users.name, email: users.email, role: users.role, banned: users.banned, revision: users.revision };
const activeUser = (user: { role: string; banned: boolean | null }) =>
  user.banned !== true && (user.role === 'admin' || user.role === 'staff');
const activeStaff = () => and(sql`${users.banned} is not true`, inArray(users.role, ['admin', 'staff']));

function idsFrom(params: URLSearchParams) {
  const parsed = z.array(id).min(1).max(100).safeParse(params.getAll('id'));
  if (!parsed.success) throw new AdminProblem('INVALID_INPUT', { fieldErrors: { id: 'INVALID_VALUE' } });
  return [...new Set(parsed.data)];
}

async function galleryFor(db: AdminDatabase, rows: (typeof products.$inferSelect)[], includeAssets?: boolean) {
  const gallery = rows.length ? await db.select({ image: productImages, asset: media }).from(productImages)
    .innerJoin(media, eq(productImages.mediaId, media.id))
    .where(inArray(productImages.productId, rows.map((row) => row.id)))
    .orderBy(asc(productImages.productId), asc(productImages.position)) : [];
  const groups = new Map<string, typeof gallery>();
  for (const item of gallery) {
    const group = groups.get(item.image.productId);
    if (group) group.push(item);
    else groups.set(item.image.productId, [item]);
  }
  return rows.map((row) => {
    const images = groups.get(row.id) ?? [];
    return {
      ...row, coverUrl: images[0]?.asset.url ?? null,
      gallery: images.map(({ image, asset }) => includeAssets ? { ...image, asset: asset.lifecycle === 'active' ? asset : null } : image),
    };
  });
}

const missingPhoto = () => sql`not exists (
  select 1 from product_images image join media asset on asset.id = image.media_id
  where image.product_id = ${products.id} and asset.lifecycle = 'active'
)`;
const untranslated = () => sql`coalesce(btrim(${products.title}->>'ja'), '') = ''`;

function dateBounds(search: AdminSearch) {
  if (search.from && search.to && search.from > search.to) {
    throw new AdminProblem('INVALID_INPUT', { fieldErrors: { to: 'INVALID_VALUE' } });
  }
  return {
    start: search.from ? new Date(search.from + 'T00:00:00+09:00') : undefined,
    end: search.to ? new Date(Date.parse(search.to + 'T00:00:00+09:00') + 86_400_000) : undefined,
  };
}

async function readRecords(db: AdminDatabase, params: URLSearchParams) {
  const view = params.get('view');
  const page = pageNumber(params.get('page'));
  const paged = params.get('format') === 'page';
  const exporting = params.get('format') === 'export';
  if (exporting && view !== 'products' && view !== 'enquiries') return adminError('INVALID_INPUT');
  const pattern = literalSearch(params.get('q'));
  const search = validateAdminSearch(Object.fromEntries(params));
  const dates = dateBounds(search);
  const limit = exporting ? 1001 : paged ? pageSize + 1 : 100;
  const offset = paged ? page * pageSize : 0;
  const collection = <T>(rows: T[]) => response(paged ? adminPage(rows, page) : rows);
  function exportRows<T>(rows: T[]) {
    if (rows.length > 1000 || new TextEncoder().encode(JSON.stringify(rows)).length > 4_000_000) {
      throw new AdminProblem('PAYLOAD_TOO_LARGE');
    }
    return response({ rows });
  }
  switch (view) {
    case 'products': {
      const where = and(
        pattern !== '%%' ? or(ilike(products.reference, pattern), ilike(products.make, pattern), ilike(products.model, pattern),
          ilike(sql`${products.title}->>'en'`, pattern), ilike(sql`${products.title}->>'ja'`, pattern)) : undefined,
        search.stock ? eq(products.stock, search.stock) : undefined,
        search.publication ? eq(products.publication, search.publication) : undefined,
        search.categoryId ? eq(products.categoryId, search.categoryId) : undefined,
        search.brandId ? eq(products.brandId, search.brandId) : undefined,
        dates.start ? gte(products.updatedAt, dates.start) : undefined,
        dates.end ? lt(products.updatedAt, dates.end) : undefined,
        search.missingPhoto ? missingPhoto() : undefined,
        search.untranslated ? untranslated() : undefined,
      );
      const sort = search.sort === 'reference' ? products.reference
        : search.sort === 'title' ? sql`lower(${products.title}->>'en')`
        : search.sort === 'year' ? products.year : products.updatedAt;
      const direction = search.direction ?? (!search.sort || search.sort === 'updated' ? 'desc' : 'asc');
      const order = [direction === 'asc' ? asc(sort) : desc(sort), asc(products.id)] as const;
      if (exporting) {
        const currentPage = params.get('scope') === 'page';
        const rows = await db.select({
          reference: products.reference, title: products.title, make: products.make, model: products.model,
          year: products.year, stock: products.stock, publication: products.publication,
        }).from(products).where(where).orderBy(...order).limit(currentPage ? pageSize : limit).offset(currentPage ? page * pageSize : 0);
        return exportRows(rows);
      }
      const compact = params.get('summary') === '1';
      if (compact || params.get('projection') === 'summary') {
        const results = await db.select({
          id: products.id, revision: products.revision, reference: products.reference, title: products.title,
          stock: products.stock, publication: products.publication,
          ...(compact ? {} : { make: products.make, model: products.model, year: products.year,
            categoryId: products.categoryId, brandId: products.brandId, updatedAt: products.updatedAt }),
        }).from(products).where(where).orderBy(...order).limit(pageSize + 1).offset(page * pageSize);
        const result = adminPage(results, page);
        const covers = result.rows.length ? await db.selectDistinctOn([productImages.productId], {
          id: productImages.productId, url: media.url,
        }).from(productImages).innerJoin(media, eq(productImages.mediaId, media.id))
          .where(inArray(productImages.productId, result.rows.map(({ id }) => id)))
          .orderBy(asc(productImages.productId), asc(productImages.position)) : [];
        const urls = new Map(covers.map(({ id, url }) => [id, url]));
        return response({ ...result, rows: result.rows.map((row) => ({ ...row, coverUrl: urls.get(row.id) ?? null })) });
      }
      const results = await db.select().from(products).where(where).orderBy(...order).limit(pageSize + 1).offset(page * pageSize);
      const result = adminPage(results, page);
      return response({ ...result, rows: await galleryFor(db, result.rows) });
    }
    case 'product': {
      const [productId] = idsFrom(params);
      const [row] = await db.select({
        product: products,
        category: { id: categories.id, name: categories.name, visible: categories.visible },
        brand: { id: brands.id, name: brands.name, visible: brands.visible },
      }).from(products).leftJoin(categories, eq(categories.id, products.categoryId))
        .leftJoin(brands, eq(brands.id, products.brandId)).where(eq(products.id, productId));
      if (!row) return adminError('NOT_FOUND');
      const [detail] = await galleryFor(db, [row.product], true);
      return response({ ...detail, category: row.category, brand: row.brand });
    }
    case 'reference-available': {
      const reference = id.safeParse(params.get('reference'));
      if (!reference.success) return adminError('INVALID_INPUT', { fieldErrors: { reference: 'INVALID_VALUE' } });
      const [existing] = await db.select({ id: products.id }).from(products).where(eq(products.reference, reference.data)).limit(1);
      return response({ available: !existing });
    }
    case 'reference-suggestion': {
      const reference = id.safeParse(params.get('reference'));
      if (!reference.success) return adminError('INVALID_INPUT', { fieldErrors: { reference: 'INVALID_VALUE' } });
      const candidates = Array.from({ length: 12 }, (_, index) => {
        const suffix = index === 0 ? '-copy' : '-copy-' + (index + 1);
        return reference.data.slice(0, 100 - suffix.length) + suffix;
      });
      const matches = await db.select({ reference: products.reference }).from(products).where(inArray(products.reference, candidates));
      const occupied = new Set(matches.map((row) => row.reference));
      const suggested = candidates.find((candidate) => !occupied.has(candidate));
      if (!suggested) return adminError('DUPLICATE_REFERENCE');
      return response({ reference: suggested } satisfies AdminReferenceSuggestion);
    }
    case 'categories': {
      const lookup = params.get('format') === 'by-id';
      return collection(await db.select().from(categories)
        .where(lookup ? inArray(categories.id, idsFrom(params)) : paged ? or(
          ilike(sql`${categories.name}->>'en'`, pattern), ilike(sql`${categories.name}->>'ja'`, pattern), ilike(categories.slug, pattern),
        ) : undefined).orderBy(asc(categories.sortOrder), asc(categories.id)).limit(limit).offset(offset));
    }
    case 'brands': {
      const lookup = params.get('format') === 'by-id';
      return collection(await db.select().from(brands)
        .where(lookup ? inArray(brands.id, idsFrom(params)) : paged ? ilike(brands.name, pattern) : undefined)
        .orderBy(asc(brands.name), asc(brands.id)).limit(limit).offset(offset));
    }
    case 'staff-options': {
      if (params.get('format') === 'by-id') {
        return response(await db.select({ id: users.id, name: users.name }).from(users)
          .where(and(activeStaff(), inArray(users.id, idsFrom(params)))).orderBy(asc(users.id)));
      }
      const rows = await db.select({ id: users.id, name: users.name }).from(users)
        .where(and(activeStaff(), ilike(users.name, pattern))).orderBy(asc(users.name), asc(users.id))
        .limit(pageSize + 1).offset(page * pageSize);
      return response(adminPage(rows, page));
    }
    case 'banners': return collection(await db.select().from(banners).where(paged ? or(
      ilike(sql`${banners.title}->>'en'`, pattern), ilike(sql`${banners.title}->>'ja'`, pattern),
    ) : undefined).orderBy(asc(banners.sortOrder), asc(banners.id)).limit(limit).offset(offset));
    case 'content':
    case 'settings': {
      const table = params.get('view') === 'content' ? content : settings;
      if (params.get('format') === 'by-key') {
        const key = id.safeParse(params.get('key'));
        if (!key.success) return adminError('INVALID_INPUT', { fieldErrors: { key: 'INVALID_VALUE' } });
        const [row] = await db.select().from(table).where(eq(table.key, key.data));
        return response(row ?? null);
      }
      return collection(await db.select().from(table).where(paged ? ilike(table.key, pattern) : undefined)
        .orderBy(asc(table.key)).limit(limit).offset(offset));
    }
    case 'users': return collection(await db.select(userColumns).from(users)
      .where(paged ? or(ilike(users.name, pattern), ilike(users.email, pattern)) : undefined)
      .orderBy(asc(users.name), asc(users.id)).limit(limit).offset(offset));
    case 'audit': {
      const action = params.get('action')?.slice(0, 40);
      const target = params.get('target')?.slice(0, 40);
      const actor = params.get('actor')?.slice(0, 100);
      const rows = await db.select({ entry: audit, actorName: users.name, targetReference: products.reference }).from(audit)
        .leftJoin(users, eq(users.id, audit.actorId)).leftJoin(products, and(eq(audit.target, 'product'), eq(audit.targetId, products.id)))
        .where(and(
          paged && pattern !== '%%' ? or(ilike(audit.targetId, pattern), ilike(users.name, pattern), ilike(products.reference, pattern)) : undefined,
          action ? eq(audit.action, action) : undefined, target ? eq(audit.target, target) : undefined,
          actor ? eq(audit.actorId, actor) : undefined,
          dates.start ? gte(audit.createdAt, dates.start) : undefined, dates.end ? lt(audit.createdAt, dates.end) : undefined,
        )).orderBy(desc(audit.createdAt), asc(audit.id)).limit(limit).offset(offset);
      return collection(rows.map(({ entry, ...extra }) => ({ ...entry, ...extra })));
    }
    case 'enquiry':
    case 'enquiries': {
      const byId = params.get('view') === 'enquiry';
      const [enquiryId] = byId ? idsFrom(params) : [];
      const matches = await db.select({ enquiry: enquiries, id: users.id, name: users.name, role: users.role, banned: users.banned }).from(enquiries)
        .leftJoin(users, eq(users.id, enquiries.assigneeId)).where(and(
          byId ? eq(enquiries.id, enquiryId) : undefined,
          pattern !== '%%' ? or(ilike(enquiries.subject, pattern), ilike(enquiries.email, pattern), ilike(enquiries.name, pattern)) : undefined,
          search.enquiryStatus ? eq(enquiries.status, search.enquiryStatus) : undefined,
          search.openOnly ? notInArray(enquiries.status, ['resolved', 'closed']) : undefined,
          search.assigneeId ? eq(enquiries.assigneeId, search.assigneeId) : undefined,
        )).orderBy(desc(enquiries.createdAt), asc(enquiries.id)).limit(byId ? 1 : limit).offset(byId ? 0 : offset);
      const rows = matches.map(({ enquiry, id: userId, name, role, banned }) => ({
        ...enquiry, assignee: userId && name && role ? { id: userId, name, active: activeUser({ role, banned }) } : null,
      }));
      if (byId || paged || exporting) {
        const safe = rows.map(({ requestKey: _key, payloadDigest: _digest, ...row }) => row);
        if (byId) return safe[0] ? response(safe[0]) : adminError('NOT_FOUND');
        return exporting ? exportRows(safe) : collection(safe);
      }
      const notes = rows.length ? await db.select().from(enquiryActivity)
        .where(inArray(enquiryActivity.enquiryId, rows.map((row) => row.id)))
        .orderBy(asc(enquiryActivity.createdAt), asc(enquiryActivity.id)).limit(500) : [];
      const staff = await db.select({ id: users.id, name: users.name }).from(users)
        .where(activeStaff()).orderBy(asc(users.name), asc(users.id)).limit(100);
      return response({ rows: rows.map(({ payloadDigest: _digest, ...row }) => row), notes, staff });
    }
    case 'enquiry-activity': {
      const parsed = id.safeParse(params.get('enquiryId'));
      if (!parsed.success) return adminError('INVALID_INPUT', { fieldErrors: { enquiryId: 'INVALID_VALUE' } });
      const [owner] = await db.select({ id: enquiries.id }).from(enquiries).where(eq(enquiries.id, parsed.data));
      if (!owner) return adminError('NOT_FOUND');
      const rows = await db.select({ activity: enquiryActivity, actorName: users.name }).from(enquiryActivity)
        .leftJoin(users, eq(users.id, enquiryActivity.actorId)).where(eq(enquiryActivity.enquiryId, parsed.data))
        .orderBy(desc(enquiryActivity.createdAt), asc(enquiryActivity.id)).limit(pageSize + 1).offset(page * pageSize);
      return response(adminPage(rows.map(({ activity, actorName }) => ({ ...activity, actorName })), page));
    }
    case null:
    case 'dashboard': {
      const draft = eq(products.publication, 'draft');
      const open = notInArray(enquiries.status, ['resolved', 'closed']);
      const [groups, latest] = await Promise.all([
        db.select({
          publication: products.publication, stock: products.stock, total: count(),
          missing: sql`count(*) filter (where ${draft} and ${missingPhoto()})`.mapWith(Number),
          untranslated: sql`count(*) filter (where ${draft} and ${untranslated()})`.mapWith(Number),
        }).from(products).groupBy(products.publication, products.stock).orderBy(asc(products.publication), asc(products.stock)),
        db.select({
          id: enquiries.id, subject: enquiries.subject, status: enquiries.status, createdAt: enquiries.createdAt,
          unresolved: sql`count(*) filter (where ${open}) over ()`.mapWith(Number),
        })
          .from(enquiries).orderBy(desc(enquiries.createdAt), asc(enquiries.id)).limit(5),
      ]);
      return response({
        inventory: groups.map(({ publication, stock, total }) => ({ publication, stock, total })),
        unresolved: latest[0]?.unresolved ?? 0,
        recent: latest.map(({ id, subject, status, createdAt }) => ({ id, subject, status, createdAt })),
        missingPhotoDrafts: groups.reduce((total, group) => total + group.missing, 0),
        untranslatedDrafts: groups.reduce((total, group) => total + group.untranslated, 0),
      });
    }
    default:
      return adminError('NOT_FOUND');
  }
}

function requireRevision(row: { revision: number } | undefined, expected: number | undefined, targetId: string, create?: true) {
  if (!row) {
    if (expected !== undefined) throw new AdminProblem('NOT_FOUND', { affectedIds: [targetId] });
    return;
  }
  if (create) throw new AdminProblem('REVISION_CONFLICT', { affectedIds: [targetId] });
  if (expected === undefined) throw new AdminProblem('REVISION_REQUIRED', { affectedIds: [targetId] });
  if (row.revision !== expected) throw new AdminProblem('REVISION_CONFLICT', { affectedIds: [targetId] });
}

function savedRevision(row: { revision: number } | undefined, targetId: string) {
  if (!row) throw new AdminProblem('REVISION_CONFLICT', { affectedIds: [targetId] });
  return row.revision;
}

// JSONB does not preserve object key order. Compare values while retaining array order.
function equalValue(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return false;
  const left = a as Record<string, unknown>;
  const right = b as Record<string, unknown>;
  const keys = Object.keys(left).filter((key) => left[key] !== undefined);
  return keys.length === Object.values(right).filter((value) => value !== undefined).length &&
    keys.every((key) => Object.prototype.hasOwnProperty.call(right, key) && equalValue(left[key], right[key]));
}

const unchanged = <T extends object>(before: T, changes: Partial<T>) =>
  Object.entries(changes).every(([key, value]) => equalValue(before[key as keyof T], value));

function auditChange(tx: AdminTransaction, actorId: string, action: string, target: string, targetId: string) {
  return tx.insert(audit).values({ id: crypto.randomUUID(), actorId, action, target, targetId });
}

function publicationAction(before: string | undefined, after: string) {
  if (after !== before && after === 'published') return 'publish';
  if (after !== before && after === 'archived') return 'archive';
  return before ? 'update' : 'create';
}

const photoRequired = (field: string, ids?: string[]) =>
  new AdminProblem('INVALID_INPUT', { fieldErrors: { [field]: 'PHOTO_REQUIRED' }, affectedIds: ids });

async function writeRecord(tx: AdminTransaction, command: Command, actorId: string, passwordHash: string | null) {
  const targetId = 'id' in command ? command.id ?? crypto.randomUUID() : 'key' in command ? command.key : crypto.randomUUID();
  const updatedAt = new Date();
  let action = 'create';
  let revision = 1;
  const noChange = (existing: { revision: number }) => response({ id: targetId, revision: existing.revision });
  switch (command.action) {
    case 'import-preview':
    case 'import': {
      const counts = new Map<string, number>();
      for (const { reference } of command.rows) counts.set(reference, (counts.get(reference) ?? 0) + 1);
      const existing = new Set((await tx.select({ reference: products.reference }).from(products)
        .where(inArray(products.reference, [...counts.keys()]))).map(({ reference }) => reference));
      const fields: Record<string, AdminFieldError> = {};
      command.rows.forEach((row, index) => {
        if (existing.has(row.reference) || (counts.get(row.reference) ?? 0) > 1) {
          fields['rows.' + index + '.reference'] = 'CSV_DUPLICATE';
        }
        if (row.publication === 'published' && !command.convertPublishedToDraft) {
          fields['rows.' + index + '.publication'] = 'PUBLISHED_IMPORT_REQUIRES_DRAFT';
        }
      });
      if (command.action === 'import-preview') return response({ count: command.rows.length, fieldErrors: fields } satisfies AdminImportPreview);
      if (Object.keys(fields).length) return adminError(Object.values(fields).includes('CSV_DUPLICATE') ? 'DUPLICATE_REFERENCE' : 'INVALID_INPUT', { fieldErrors: fields });
      const inserted = await tx.insert(products).values(command.rows.map(({ reference, titleEn, titleJa, make, model, year, stock, publication }) => ({
        id: crypto.randomUUID(), reference, title: { en: titleEn, ja: titleJa || undefined },
        make: make || null, model: model || null, year: year ? Number(year) : null, stock,
        publication: publication === 'published' ? 'draft' : publication,
      }))).returning({ id: products.id });
      for (const row of inserted) await auditChange(tx, actorId, 'import', 'product', row.id);
      return response({ id: String(inserted.length), count: inserted.length, references: command.rows.map((row) => row.reference) });
    }
    case 'product': {
      const { action: _action, gallery, id: existingId, expectedRevision: expected, ...values } = command;
      const oldImages = existingId ? await tx.select().from(productImages)
        .where(eq(productImages.productId, existingId)).orderBy(asc(productImages.position)) : [];
      const locked = await lockMedia(tx, [...oldImages.map((image) => image.mediaId), ...gallery.map((image) => image.mediaId)]);
      const [current] = existingId ? await tx.select().from(products).where(eq(products.id, existingId)).for('update') : [];
      requireRevision(current, expected, targetId);
      if (values.currency && currencyMinorDigits(values.currency) === undefined &&
        (current?.currency !== values.currency || current.priceMinor !== values.priceMinor)) {
        return adminError('INVALID_INPUT', { fieldErrors: { currency: 'INVALID_VALUE' } });
      }
      requireActiveImages(locked, gallery.map((image) => image.mediaId));
      if (values.publication === 'published' && !gallery.length && (current?.publication !== 'published' || oldImages.length > 0)) {
        throw photoRequired('gallery', [targetId]);
      }
      const sameGallery = equalValue(oldImages.map(({ mediaId, alt }) => ({ mediaId, alt })), gallery);
      action = publicationAction(current?.publication, values.publication);
      if (current) {
        if (unchanged(current, values) && sameGallery) return noChange(current);
        const [saved] = await tx.update(products).set({ ...values, updatedAt, revision: sql`${products.revision} + 1` })
          .where(and(eq(products.id, targetId), eq(products.revision, current.revision))).returning({ revision: products.revision });
        revision = savedRevision(saved, targetId);
      } else {
        await tx.insert(products).values({ ...values, id: targetId });
      }
      if (!sameGallery) {
        await tx.delete(productImages).where(eq(productImages.productId, targetId));
        if (gallery.length) await tx.insert(productImages).values(gallery.map((image, position) => ({ ...image, productId: targetId, position })));
      }
      break;
    }
    case 'category': {
      const { action: _action, id: existingId, expectedRevision: expected, ...values } = command;
      const [before] = existingId ? await tx.select({ imageId: categories.imageId }).from(categories).where(eq(categories.id, existingId)) : [];
      const locked = await lockMedia(tx, [before?.imageId, values.imageId]);
      const [current] = existingId ? await tx.select().from(categories).where(eq(categories.id, existingId)).for('update') : [];
      requireRevision(current, expected, targetId);
      requireActiveImages(locked, [values.imageId]);
      if (current) {
        if (current.filter !== values.filter) return adminError('INVALID_INPUT', { fieldErrors: { filter: 'IMMUTABLE_FILTER' } });
        if (unchanged(current, values)) return noChange(current);
        const [saved] = await tx.update(categories).set({ ...values, updatedAt, revision: sql`${categories.revision} + 1` })
          .where(and(eq(categories.id, targetId), eq(categories.revision, current.revision))).returning({ revision: categories.revision });
        revision = savedRevision(saved, targetId);
        action = 'update';
      } else await tx.insert(categories).values({ ...values, id: targetId });
      break;
    }
    case 'brand': {
      const { action: _action, id: existingId, expectedRevision: expected, ...values } = command;
      const [before] = existingId ? await tx.select({ logoId: brands.logoId }).from(brands).where(eq(brands.id, existingId)) : [];
      const locked = await lockMedia(tx, [before?.logoId, values.logoId]);
      const [current] = existingId ? await tx.select().from(brands).where(eq(brands.id, existingId)).for('update') : [];
      requireRevision(current, expected, targetId);
      requireActiveImages(locked, [values.logoId]);
      if (current) {
        if (unchanged(current, values)) return noChange(current);
        const [saved] = await tx.update(brands).set({ ...values, updatedAt, revision: sql`${brands.revision} + 1` })
          .where(and(eq(brands.id, targetId), eq(brands.revision, current.revision))).returning({ revision: brands.revision });
        revision = savedRevision(saved, targetId);
        action = 'update';
      } else await tx.insert(brands).values({ ...values, id: targetId });
      break;
    }
    case 'banner': {
      const { action: _action, id: existingId, expectedRevision: expected, ...values } = command;
      const [before] = existingId ? await tx.select({ imageId: banners.imageId }).from(banners).where(eq(banners.id, existingId)) : [];
      const locked = await lockMedia(tx, [before?.imageId, values.imageId]);
      const [current] = existingId ? await tx.select().from(banners).where(eq(banners.id, existingId)).for('update') : [];
      requireRevision(current, expected, targetId);
      requireActiveImages(locked, [values.imageId]);
      if (values.publication === 'published' && !values.imageId && (current?.publication !== 'published' || current.imageId)) {
        throw photoRequired('imageId', [targetId]);
      }
      action = publicationAction(current?.publication, values.publication);
      if (current) {
        if (unchanged(current, values)) return noChange(current);
        const [saved] = await tx.update(banners).set({ ...values, updatedAt, revision: sql`${banners.revision} + 1` })
          .where(and(eq(banners.id, targetId), eq(banners.revision, current.revision))).returning({ revision: banners.revision });
        revision = savedRevision(saved, targetId);
      } else await tx.insert(banners).values({ ...values, id: targetId });
      break;
    }
    case 'enquiry': {
      const [assignee] = command.assigneeId ? await tx.select({ role: users.role, banned: users.banned }).from(users)
        .where(eq(users.id, command.assigneeId)).for('share') : [];
      const [current] = await tx.select().from(enquiries).where(eq(enquiries.id, targetId)).for('update');
      requireRevision(current, command.expectedRevision, targetId);
      if (command.assigneeId && current.assigneeId !== command.assigneeId && (!assignee || !activeUser(assignee))) {
        return adminError('INVALID_INPUT', { fieldErrors: { assigneeId: 'ACTIVE_ASSIGNEE_REQUIRED' } });
      }
      const changes = { status: command.status, assigneeId: command.assigneeId };
      const note = command.note?.trim() ? command.note : null;
      if (unchanged(current, changes) && !note) return noChange(current);
      const [saved] = await tx.update(enquiries).set({ ...changes, updatedAt, revision: sql`${enquiries.revision} + 1` })
        .where(and(eq(enquiries.id, targetId), eq(enquiries.revision, current.revision))).returning({ revision: enquiries.revision });
      revision = savedRevision(saved, targetId);
      await tx.insert(enquiryActivity).values({
        id: crypto.randomUUID(), enquiryId: targetId, actorId, kind: unchanged(current, changes) ? 'note' : command.status, note,
      });
      action = 'update';
      break;
    }
    case 'content': {
      const [current] = await tx.select().from(content).where(eq(content.key, targetId)).for('update');
      requireRevision(current, command.expectedRevision, targetId, command.create);
      if (!current && !command.create) return adminError('REVISION_REQUIRED');
      const changes = { draft: command.value, ...(command.publish ? { published: command.value } : {}) };
      if (current) {
        if (unchanged(current, changes)) return noChange(current);
        const [saved] = await tx.update(content).set({ ...changes, updatedAt, revision: sql`${content.revision} + 1` })
          .where(and(eq(content.key, targetId), eq(content.revision, current.revision))).returning({ revision: content.revision });
        revision = savedRevision(saved, targetId);
      } else {
        const [created] = await tx.insert(content).values({ key: targetId, ...changes }).onConflictDoNothing().returning({ revision: content.revision });
        revision = savedRevision(created, targetId);
      }
      action = command.publish ? 'publish' : current ? 'update' : 'create';
      break;
    }
    case 'setting': {
      let locked: Awaited<ReturnType<typeof lockMedia>> | undefined;
      if (command.key === 'logo' || command.key === 'favicon') {
        const [before] = await tx.select({ value: settings.value }).from(settings).where(eq(settings.key, targetId));
        const nextUrls = [...new Set(Object.values(command.value).filter((value) => value.startsWith('https://')))];
        const urls = [...new Set([...nextUrls, ...Object.values(before?.value ?? {}).filter((value) => value.startsWith('https://'))])];
        const matches = urls.length ? await tx.select({ id: media.id }).from(media).where(inArray(media.url, urls)) : [];
        locked = await lockMedia(tx, matches.map((item) => item.id));
      }
      const [current] = await tx.select().from(settings).where(eq(settings.key, targetId)).for('update');
      requireRevision(current, command.expectedRevision, targetId, command.create);
      if (!current && !command.create) return adminError('REVISION_REQUIRED');
      if (locked && (['en', 'ja'] as const).some((language) => {
        const url = command.value[language];
        return url?.startsWith('https://') && current?.value[language] !== url &&
          ![...locked.values()].some((item) => item.url === url && item.lifecycle === 'active');
      })) return adminError('INVALID_MEDIA_REFERENCE');
      if (current) {
        if (equalValue(current.value, command.value)) return noChange(current);
        const [saved] = await tx.update(settings).set({ value: command.value, updatedAt, revision: sql`${settings.revision} + 1` })
          .where(and(eq(settings.key, targetId), eq(settings.revision, current.revision))).returning({ revision: settings.revision });
        revision = savedRevision(saved, targetId);
        action = 'update';
      } else {
        const [created] = await tx.insert(settings).values({ key: targetId, value: command.value }).onConflictDoNothing().returning({ revision: settings.revision });
        revision = savedRevision(created, targetId);
      }
      break;
    }
    case 'user': {
      await tx.execute(sql`select pg_advisory_xact_lock(53617001)`);
      const [actor] = await tx.select(userColumns).from(users).where(eq(users.id, actorId)).for('update');
      if (!actor || !activeUser(actor) || actor.role !== 'admin') return adminError('FORBIDDEN');
      const values = { name: command.name, email: command.email.toLowerCase(), role: command.role, banned: !command.enabled };
      if (!command.id) {
        if (!passwordHash) return adminError('INVALID_INPUT', { fieldErrors: { password: 'INVALID_VALUE' } });
        await tx.insert(users).values({ ...values, id: targetId, emailVerified: true });
        await tx.insert(accounts).values({ id: crypto.randomUUID(), userId: targetId, accountId: targetId, providerId: 'credential', password: passwordHash });
        break;
      }
      const [current] = await tx.select(userColumns).from(users).where(eq(users.id, targetId)).for('update');
      requireRevision(current, command.expectedRevision, targetId);
      if (current.role === 'admin' && activeUser(current) && (!command.enabled || command.role !== 'admin')) {
        const [active] = await tx.select({ total: count() }).from(users)
          .where(and(eq(users.role, 'admin'), sql`${users.banned} is not true`));
        if (active.total <= 1) return adminError('LAST_ACTIVE_ADMIN');
      }
      if (unchanged({ ...current, banned: current.banned === true }, values) && !passwordHash && !command.revoke) return noChange(current);
      const [saved] = await tx.update(users).set({ ...values, updatedAt, revision: sql`${users.revision} + 1` })
        .where(and(eq(users.id, targetId), eq(users.revision, current.revision))).returning({ revision: users.revision });
      revision = savedRevision(saved, targetId);
      if (passwordHash) {
        const [credential] = await tx.update(accounts).set({ password: passwordHash, updatedAt })
          .where(and(eq(accounts.userId, targetId), eq(accounts.providerId, 'credential'))).returning({ id: accounts.id });
        if (!credential) throw new AdminProblem('NOT_FOUND', { fieldErrors: { password: 'INVALID_VALUE' } });
      }
      if (command.revoke || passwordHash || !command.enabled || current.role !== command.role || current.email !== values.email) {
        await tx.delete(sessions).where(eq(sessions.userId, targetId));
      }
      action = 'update';
      break;
    }
    case 'bulk': {
      const expected = new Map(command.items.map((item) => [item.id, item.expectedRevision]));
      const ids = [...expected.keys()].sort();
      const photos = command.publication === 'published' ? await tx.select().from(productImages)
        .where(inArray(productImages.productId, ids)) : [];
      const locked = await lockMedia(tx, photos.map((image) => image.mediaId));
      const rows = await tx.select().from(products).where(inArray(products.id, ids)).orderBy(asc(products.id)).for('update');
      const found = new Map(rows.map((row) => [row.id, row]));
      const stale = ids.filter((item) => found.get(item)?.revision !== expected.get(item));
      if (stale.length) return adminError('REVISION_CONFLICT', { affectedIds: stale });
      const ready = new Set(photos.filter((image) => locked.get(image.mediaId)?.lifecycle === 'active').map((image) => image.productId));
      const incomplete = command.publication === 'published'
        ? rows.filter((row) => row.publication !== 'published' && !ready.has(row.id)).map((row) => row.id)
        : [];
      if (incomplete.length) throw photoRequired('gallery', incomplete);
      const changed: string[] = [];
      for (const row of rows) {
        const values = { publication: command.publication ?? row.publication, stock: command.stock ?? row.stock };
        if (unchanged(row, values)) continue;
        const [saved] = await tx.update(products).set({ ...values, updatedAt, revision: sql`${products.revision} + 1` })
          .where(and(eq(products.id, row.id), eq(products.revision, row.revision))).returning({ revision: products.revision });
        savedRevision(saved, row.id);
        await auditChange(tx, actorId, publicationAction(row.publication, values.publication), 'product', row.id);
        changed.push(row.id);
      }
      return response({ affected: changed.length, ids: changed });
    }
  }
  await auditChange(tx, actorId, action, command.action, targetId);
  return response({ id: targetId, revision });
}

export async function adminRequest(request: Request) {
  try {
    const url = new URL(request.url);
    if (request.method === 'POST' && request.headers.get('Origin') !== url.origin) return adminError('FORBIDDEN');
    const member = await staffSession(request.headers);
    if (!member) return adminError('AUTH_REQUIRED');
    const administrator = member.user.role === 'admin';
    if (request.method === 'GET') {
      const view = url.searchParams.get('view');
      if (view !== null && !recordViews.has(view)) return adminError('NOT_FOUND');
      if (view !== null && privilegedViews.has(view) && !administrator) return adminError('FORBIDDEN');
      if (view === 'session') return response({ active: true, id: member.user.id, role: member.user.role });
      return await withDatabase((db) => readRecords(db, url.searchParams));
    }

    const input = await readAdminJson(request);
    if (input && typeof input === 'object' && 'action' in input) {
      if (!administrator && privilegedActions.has(String(input.action))) return adminError('FORBIDDEN');
      if (input.action === 'bulk' && 'ids' in input && !('items' in input)) return adminError('REVISION_REQUIRED');
    }
    const parsed = commandSchema.safeParse(input);
    if (!parsed.success) return validationError(parsed.error);
    const command = parsed.data;
    if ('id' in command && command.id && command.expectedRevision === undefined) return adminError('REVISION_REQUIRED');
    if ('expectedRevision' in command && command.expectedRevision !== undefined &&
      (('id' in command && !command.id) || ('create' in command && command.create))) return adminError('INVALID_INPUT');
    const passwordHash = command.action === 'user' && command.password ? await hashPassword(command.password) : null;
    return await withDatabase((db) => db.transaction((tx) => writeRecord(tx, command, member.user.id, passwordHash)));
  } catch (error) {
    return adminFailure(error, 'records');
  }
}
