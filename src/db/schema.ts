import { sql } from 'drizzle-orm';
import { bigint, boolean, check, index, integer, jsonb, pgEnum, pgTable, primaryKey, text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core';

const createdAt = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow();
const updatedAt = () => timestamp('updated_at', { withTimezone: true }).notNull().defaultNow();
const revision = () => integer().notNull().default(1);
export type Bilingual = { en: string; ja?: string };

export const users = pgTable('user', {
  id: text().primaryKey(), name: text().notNull(), email: text().notNull().unique(),
  emailVerified: boolean('email_verified').notNull().default(false), image: text(),
  role: text().notNull().default('staff'), banned: boolean().notNull().default(false),
  banReason: text('ban_reason'), banExpires: timestamp('ban_expires', { withTimezone: true }),
  createdAt: createdAt(), updatedAt: updatedAt(), revision: revision(),
}, (t) => [check('user_role_supported', sql`${t.role} in ('admin', 'staff')`)]);
export const sessions = pgTable('session', {
  id: text().primaryKey(), token: text().notNull().unique(),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  ipAddress: text('ip_address'), userAgent: text('user_agent'), impersonatedBy: text('impersonated_by'),
  createdAt: createdAt(), updatedAt: updatedAt(),
}, (t) => [index().on(t.userId)]);
export const accounts = pgTable('account', {
  id: text().primaryKey(), accountId: text('account_id').notNull(), providerId: text('provider_id').notNull(),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  password: text(), accessToken: text('access_token'), refreshToken: text('refresh_token'), idToken: text('id_token'),
  accessTokenExpiresAt: timestamp('access_token_expires_at', { withTimezone: true }),
  refreshTokenExpiresAt: timestamp('refresh_token_expires_at', { withTimezone: true }),
  scope: text(), createdAt: createdAt(), updatedAt: updatedAt(),
}, (t) => [uniqueIndex().on(t.providerId, t.accountId), index().on(t.userId)]);
export const verifications = pgTable('verification', {
  id: text().primaryKey(), identifier: text().notNull(), value: text().notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(), createdAt: createdAt(), updatedAt: updatedAt(),
}, (t) => [index().on(t.identifier)]);

export const mediaLifecycle = pgEnum('media_lifecycle', ['active', 'pending_delete']);
export const media = pgTable('media', {
  id: text().primaryKey(), providerFileId: text('provider_file_id').unique(), url: text().notNull().unique(),
  fileName: text('file_name').notNull(), filePath: text('file_path'), sourcePath: text('source_path').unique(),
  mimeType: text('mime_type'), size: integer(),
  width: integer(), height: integer(), alt: jsonb().$type<Bilingual>(),
  lifecycle: mediaLifecycle().notNull().default('active'),
  deletionRequestedAt: timestamp('deletion_requested_at', { withTimezone: true }),
  deletionRequestedBy: text('deletion_requested_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt: createdAt(), updatedAt: updatedAt(),
}, (t) => [index('media_created_at_id_index').on(t.createdAt.desc().nullsFirst(), t.id.desc().nullsFirst())]);
export const categories = pgTable('categories', {
  id: text().primaryKey(), slug: text().notNull().unique(), filter: text().notNull().unique(),
  name: jsonb().$type<Bilingual>().notNull(), description: jsonb().$type<Bilingual>(),
  imageId: text('image_id').references(() => media.id), visible: boolean().notNull().default(true),
  sortOrder: integer('sort_order').notNull().default(0), createdAt: createdAt(), updatedAt: updatedAt(), revision: revision(),
});
export const brands = pgTable('brands', {
  id: text().primaryKey(), name: text().notNull().unique(), description: jsonb().$type<Bilingual>(),
  logoId: text('logo_id').references(() => media.id), visible: boolean().notNull().default(true),
  createdAt: createdAt(), updatedAt: updatedAt(), revision: revision(),
});
export const publication = pgEnum('publication', ['draft', 'published', 'archived']);
export const stock = pgEnum('stock', ['unknown', 'available', 'reserved', 'sold']);
export const products = pgTable('products', {
  id: text().primaryKey(), reference: text().notNull().unique(),
  categoryId: text('category_id').references(() => categories.id), brandId: text('brand_id').references(() => brands.id),
  title: jsonb().$type<Bilingual>().notNull(), description: jsonb().$type<Bilingual>(),
  make: text(), model: text(), year: integer(), condition: text(), mileageKm: integer('mileage_km'),
  operatingHours: integer('operating_hours'), transmission: text(), fuelType: text('fuel_type'), color: text(),
  bodyType: text('body_type'), specifications: jsonb().$type<Record<string, string>>().notNull().default({}),
  features: jsonb().$type<Bilingual[]>().notNull().default([]),
  priceMinor: integer('price_minor'), currency: text(), quotation: boolean().notNull().default(true),
  publication: publication().notNull().default('draft'), stock: stock().notNull().default('unknown'),
  featured: boolean().notNull().default(false), previouslyTraded: boolean('previously_traded').notNull().default(false),
  seoTitle: jsonb('seo_title').$type<Bilingual>(), seoDescription: jsonb('seo_description').$type<Bilingual>(),
  createdAt: createdAt(), updatedAt: updatedAt(), revision: revision(),
}, (t) => [
  index().on(t.publication, t.categoryId), index().on(t.brandId), index().on(t.stock),
  index('products_updated_at_id_index').on(t.updatedAt.desc().nullsFirst(), t.id.asc()),
  check('products_nonnegative_measurements', sql`${t.mileageKm} >= 0 and ${t.operatingHours} >= 0 and ${t.priceMinor} >= 0`),
  check('products_price_currency_pair', sql`(${t.priceMinor} is null) = (${t.currency} is null)`),
]);
export const productImages = pgTable('product_images', {
  productId: text('product_id').notNull().references(() => products.id, { onDelete: 'cascade' }),
  mediaId: text('media_id').notNull().references(() => media.id), position: integer().notNull(),
  alt: jsonb().$type<Bilingual>(),
}, (t) => [primaryKey({ columns: [t.productId, t.position] }), index().on(t.mediaId)]);
export const enquiryStatus = pgEnum('enquiry_status', ['new', 'contacted', 'in-progress', 'resolved', 'closed']);
export const enquiries = pgTable('enquiries', {
  id: text().primaryKey(), name: text().notNull(), email: text().notNull(), phone: text(), country: text(),
  subject: text().notNull(), message: text().notNull(),
  productId: text('product_id').references(() => products.id),
  assigneeId: text('assignee_id').references(() => users.id, { onDelete: 'set null' }),
  status: enquiryStatus().notNull().default('new'),
  requestKey: text('request_key').notNull().unique(), payloadDigest: text('payload_digest'),
  createdAt: createdAt(), updatedAt: updatedAt(), revision: revision(),
}, (t) => [index().on(t.status, t.createdAt), index().on(t.productId), index().on(t.email, t.createdAt), index().on(t.payloadDigest, t.createdAt)]);
export const enquiryActivity = pgTable('enquiry_activity', {
  id: text().primaryKey(), enquiryId: text('enquiry_id').notNull().references(() => enquiries.id, { onDelete: 'cascade' }),
  actorId: text('actor_id').references(() => users.id, { onDelete: 'set null' }), kind: text().notNull(),
  note: text(), createdAt: createdAt(),
}, (t) => [index().on(t.enquiryId, t.createdAt)]);
export const content = pgTable('website_content', {
  key: text().primaryKey(), published: jsonb().$type<Bilingual>(), draft: jsonb().$type<Bilingual>(),
  createdAt: createdAt(), updatedAt: updatedAt(), revision: revision(),
});
export const settings = pgTable('company_settings', {
  key: text().primaryKey(), value: jsonb().$type<Bilingual>().notNull(), updatedAt: updatedAt(), revision: revision(),
});
export const banners = pgTable('banners', {
  id: text().primaryKey(), title: jsonb().$type<Bilingual>().notNull(), imageId: text('image_id').references(() => media.id),
  href: text(), publication: publication().notNull().default('draft'),
  sortOrder: integer('sort_order').notNull().default(0), createdAt: createdAt(), updatedAt: updatedAt(), revision: revision(),
});
export const audit = pgTable('audit_log', {
  id: text().primaryKey(), actorId: text('actor_id').references(() => users.id, { onDelete: 'set null' }),
  action: text().notNull(), target: text().notNull(), targetId: text('target_id').notNull(),
  createdAt: createdAt(),
}, (t) => [index().on(t.createdAt)]);

export const uploadState = pgEnum('upload_state', ['issued', 'processing', 'retryable', 'reconcile', 'complete']);
export const uploadTickets = pgTable('upload_ticket', {
  id: text().primaryKey(), actorId: text('actor_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  state: uploadState().notNull().default('issued'),
  payloadDigest: text('payload_digest'), expectedPath: text('expected_path'), expectedSize: integer('expected_size'),
  attemptId: text('attempt_id'), leaseExpiresAt: timestamp('lease_expires_at', { withTimezone: true }),
  lastError: text('last_error'), updatedAt: updatedAt(),
}, (t) => [index().on(t.expiresAt)]);

export const mediaSources = pgTable('media_sources', {
  path: text().primaryKey(),
  mediaId: text('media_id').notNull().references(() => media.id),
}, (t) => [index().on(t.mediaId)]);

export const rateLimits = pgTable('rateLimit', {
  id: text().primaryKey(), key: text().notNull().unique(), count: integer().notNull(),
  lastRequest: bigint('last_request', { mode: 'number' }).notNull(),
});
