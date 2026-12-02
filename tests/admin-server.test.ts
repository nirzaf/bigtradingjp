// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { and, asc, desc, eq, inArray, or, sql } from 'drizzle-orm';
import { audit, banners, brands, categories, content, enquiries, media, mediaSources, productImages, products, settings, uploadTickets, users } from '../src/db/schema';
import { adminRequest } from '../src/server/admin.server';
import { mediaRequest } from '../src/server/media.server';
import { ImageVerificationError } from '../src/server/imagekit.server';
import { readCatalog, readCatalogCards } from '../src/server/catalog.server';

const { staffSession, withDatabase, provider } = vi.hoisted(() => ({
  staffSession: vi.fn(),
  withDatabase: vi.fn(),
  provider: { deleteImage: vi.fn(), uploadImage: vi.fn(), findImageFile: vi.fn(), verifyImage: vi.fn() },
}));
vi.mock('../src/server/auth.server', () => ({ staffSession }));
vi.mock('../src/db/database.server', () => ({ withDatabase }));
vi.mock('../src/server/imagekit.server', async (original) => ({
  ...await original<typeof import('../src/server/imagekit.server')>(),
  ...provider,
}));

const origin = 'http://localhost:5186';
function request(path = '/api/admin/records', data?: unknown, requestOrigin = origin) {
  return new Request(origin + path, data === undefined ? {} : {
    method: 'POST', headers: { Origin: requestOrigin, 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
}
function actor(role = 'admin') {
  staffSession.mockResolvedValue({ user: { id: 'test-actor', role } });
}
async function expectCode(response: Response, status: number, code: string) {
  expect(response.status).toBe(status);
  expect(response.headers.get('Cache-Control')).toBe('private, no-store');
  expect(await response.json()).toMatchObject({ code, error: expect.any(String) });
}

beforeEach(() => {
  vi.resetAllMocks();
  withDatabase.mockRejectedValue(new Error('Unexpected database access'));
});

describe('admin preservation boundaries', () => {
  it('returns a typed authentication error for anonymous record and media lookups', async () => {
    await expectCode(await adminRequest(request()), 401, 'AUTH_REQUIRED');
    await expectCode(await adminRequest(request('/api/admin/records?view=dashboard')), 401, 'AUTH_REQUIRED');
    await expectCode(await adminRequest(request('/api/admin/records?view=reference-suggestion&reference=fixture')), 401, 'AUTH_REQUIRED');
    await expectCode(await mediaRequest(request('/api/admin/media?view=by-id&id=older')), 401, 'AUTH_REQUIRED');
    expect(withDatabase).not.toHaveBeenCalled();
  });

  it('returns a private 404 for any unsupported explicit record view', async () => {
    actor('staff');
    for (const suffix of ['?view=unknown', '?view=', '?view=unknown&format=export']) {
      await expectCode(await adminRequest(request('/api/admin/records' + suffix)), 404, 'NOT_FOUND');
    }
    expect(withDatabase).not.toHaveBeenCalled();
  });

  it('blocks cross-origin mutations and privileged staff access', async () => {
    actor('staff');
    await expectCode(await adminRequest(request('/api/admin/records', {}, 'https://other.example')), 403, 'FORBIDDEN');
    await expectCode(await adminRequest(request('/api/admin/records?view=users&format=page')), 403, 'FORBIDDEN');
    await expectCode(await mediaRequest(request('/api/admin/media?format=page&lifecycle=pending_delete')), 403, 'FORBIDDEN');
    expect(withDatabase).not.toHaveBeenCalled();
  });

  it('rejects revisionless writes before touching any record', async () => {
    actor();
    const payload = { action: 'brand', id: 'older', name: 'Old brand', description: null, logoId: 'older-image', visible: true };
    await expectCode(await adminRequest(request('/api/admin/records', payload)), 409, 'REVISION_REQUIRED');
    await expectCode(await adminRequest(request('/api/admin/records', { action: 'bulk', ids: ['older'], stock: 'sold' })), 409, 'REVISION_REQUIRED');
    expect(withDatabase).not.toHaveBeenCalled();
  });

  it('rejects ambiguous banner URLs with a field error', async () => {
    actor();
    for (const href of ['//other.example/', '/\\other.example/', 'https://user:secret@example.test/', 'https://example.test/\npath']) {
      const result = await adminRequest(request('/api/admin/records', {
        action: 'banner', title: { en: 'Banner' }, imageId: null, href, publication: 'draft', sortOrder: 0,
      }));
      expect(result.status).toBe(400);
      expect(await result.json()).toMatchObject({ code: 'INVALID_INPUT', fieldErrors: { href: 'INVALID_URL' } });
    }
    expect(withDatabase).not.toHaveBeenCalled();
  });
});

describe('bounded requests', () => {
  it('rejects an oversized JSON stream even without Content-Length', async () => {
    actor();
    const body = new ReadableStream({ start(controller) {
      controller.enqueue(new Uint8Array(512_001));
      controller.close();
    } });
    const oversized = new Request(origin + '/api/admin/records', {
      method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' },
      body, duplex: 'half',
    } as RequestInit);
    await expectCode(await adminRequest(oversized), 413, 'PAYLOAD_TOO_LARGE');
    expect(withDatabase).not.toHaveBeenCalled();
  });

  it('rejects malformed and disguised image uploads before a provider or database call', async () => {
    actor();
    const id = crypto.randomUUID();
    const headers = { Origin: origin, 'X-Upload-Ticket': id };
    const malformed = new Request(origin + '/api/admin/media', {
      method: 'POST', headers: { ...headers, 'Content-Type': 'multipart/form-data; boundary=fixture' }, body: 'not multipart',
    });
    await expectCode(await mediaRequest(malformed), 422, 'UPLOAD_INVALID_FILE');
    const form = new FormData();
    form.set('file', new File(['spoofed'], 'spoof.png', { type: 'image/png' }));
    await expectCode(await mediaRequest(new Request(origin + '/api/admin/media', { method: 'POST', headers, body: form })), 422, 'UPLOAD_INVALID_FILE');
    expect(provider.uploadImage).not.toHaveBeenCalled();
    expect(withDatabase).not.toHaveBeenCalled();
  });

  it('caps an upload stream without a declared length before multipart parsing', async () => {
    actor();
    vi.stubEnv('IMAGEKIT_MAX_UPLOAD_BYTES', '1024');
    try {
      const body = new ReadableStream({ start(controller) { controller.enqueue(new Uint8Array(40_000)); controller.close(); } });
      const stream = new Request(origin + '/api/admin/media', {
        method: 'POST', body, duplex: 'half', headers: { Origin: origin, 'Content-Type': 'multipart/form-data; boundary=sample', 'X-Upload-Ticket': crypto.randomUUID() },
      } as RequestInit);
      await expectCode(await mediaRequest(stream), 413, 'PAYLOAD_TOO_LARGE');
      expect(provider.uploadImage).not.toHaveBeenCalled();
      expect(withDatabase).not.toHaveBeenCalled();
    } finally { vi.unstubAllEnvs(); }
  });
});

const isolated = process.env.BTJ_ISOLATED_DB === 'btj_review_upgrade';
describe.skipIf(!isolated)('disposable Neon transactions with a mocked provider', () => {
  let real: typeof import('../src/db/database.server').withDatabase;
  let adminId: string;
  let failNext: boolean;
  beforeEach(async () => {
    const url = new URL(process.env.DATABASE_URL ?? 'http://missing.invalid/');
    expect(url.username).toBe('btj_review_owner');
    expect(url.pathname).toBe('/btj_review_upgrade');
    expect(url.hostname.split('.')[0].replace(/-pooler$/, '')).toBe(process.env.BTJ_ISOLATED_ENDPOINT);
    expect(process.env.IMAGEKIT_PRIVATE_KEY).toBeUndefined();
    real = (await vi.importActual<typeof import('../src/db/database.server')>('../src/db/database.server')).withDatabase;
    const identity = await real((db) => db.execute<{ database: string }>(sql`select current_database() as database`));
    expect(identity.rows[0].database).toBe(process.env.BTJ_ISOLATED_DB);
    [adminId] = await real(async (db) => (await db.select({ id: users.id }).from(users)
      .where(eq(users.email, 'admin+review@example.test'))).map((row) => row.id));
    expect(adminId).toBeTruthy();
    staffSession.mockResolvedValue({ user: { id: adminId, role: 'admin' } });
    failNext = false;
    withDatabase.mockImplementation((callback) => {
      if (failNext) { failNext = false; return Promise.reject(new Error('Injected commit failure')); }
      return real(callback);
    });
  });

  it('serves the same dashboard counts and recent rows to staff with either view format', async () => {
    staffSession.mockResolvedValue({ user: { id: adminId, role: 'staff' } });
    const [inventory, contacts, assets] = await real(async (db) => Promise.all([
      db.select({ id: products.id, stock: products.stock, publication: products.publication, title: products.title }).from(products),
      db.select({ id: enquiries.id, subject: enquiries.subject, status: enquiries.status, createdAt: enquiries.createdAt }).from(enquiries)
        .orderBy(desc(enquiries.createdAt), asc(enquiries.id)),
      db.selectDistinct({ id: productImages.productId }).from(productImages).innerJoin(media, eq(productImages.mediaId, media.id))
        .where(eq(media.lifecycle, 'active')),
    ]));
    const hasPhoto = new Set(assets.map(({ id }) => id));
    const drafts = inventory.filter((row) => row.publication === 'draft');
    const counts: Record<string, number> = {};
    for (const row of inventory) {
      const key = row.publication + ':' + row.stock;
      counts[key] = (counts[key] ?? 0) + 1;
    }
    const explicit = await adminRequest(request('/api/admin/records?view=dashboard'));
    expect(explicit.status).toBe(200);
    expect(explicit.headers.get('Cache-Control')).toBe('private, no-store');
    const dashboard = await explicit.json();
    expect(dashboard).toMatchObject({
      unresolved: contacts.filter(({ status }) => status !== 'resolved' && status !== 'closed').length,
      recent: contacts.slice(0, 5).map((row) => ({ ...row, createdAt: row.createdAt.toISOString() })),
      missingPhotoDrafts: drafts.filter(({ id }) => !hasPhoto.has(id)).length,
      untranslatedDrafts: drafts.filter(({ title }) => !title.ja?.trim()).length,
    });
    expect(Object.fromEntries(dashboard.inventory.map((row: { publication: string; stock: string; total: number }) =>
      [row.publication + ':' + row.stock, row.total]))).toEqual(counts);
    const legacy = await adminRequest(request());
    expect(legacy.status).toBe(200);
    expect(await legacy.json()).toEqual(dashboard);
  }, 20_000);

  it('suggests the first free bounded reference and still rejects a later collision at save', async () => {
    const endpoint = '/api/admin/records';
    const original = `suggestion-${crypto.randomUUID()}`.padEnd(100, 'x');
    const candidates = ['-copy', '-copy-2', '-copy-3'].map((suffix) => original.slice(0, 100 - suffix.length) + suffix);
    const ids = candidates.map(() => crypto.randomUUID());
    const fixture = (index: number) => ({ id: ids[index], reference: candidates[index], title: { en: 'Disposable collision fixture' } });
    await real((db) => db.insert(products).values([fixture(0), fixture(1)]));
    try {
      const suggestion = await adminRequest(request(endpoint + '?' + new URLSearchParams({ view: 'reference-suggestion', reference: original })));
      expect(suggestion.status).toBe(200);
      expect(suggestion.headers.get('Cache-Control')).toBe('private, no-store');
      expect(await suggestion.json()).toEqual({ reference: candidates[2] });
      await real((db) => db.insert(products).values(fixture(2)));
      const source = await (await adminRequest(request(endpoint + '?view=product&id=fixture-product'))).json();
      await expectCode(await adminRequest(request(endpoint, {
        ...source, id: undefined, action: 'product', reference: candidates[2], publication: 'draft', stock: 'unknown',
      })), 409, 'DUPLICATE_REFERENCE');
      expect(await real((db) => db.select({ id: products.id }).from(products).where(eq(products.reference, candidates[2]))))
        .toEqual([{ id: ids[2] }]);
    } finally {
      await real((db) => db.delete(products).where(inArray(products.id, ids)));
    }
  }, 20_000);

  it('matches the full public catalog’s ordering, localized data and cover without serializing details', async () => {
    const excavatorIds = await real((db) => db.select({ id: products.id }).from(products)
      .leftJoin(categories, eq(products.categoryId, categories.id)).where(and(eq(products.publication, 'published'),
        or(eq(products.bodyType, 'Excavator'), eq(products.fuelType, 'Excavator'), eq(categories.filter, 'Excavator'))))
      .orderBy(asc(products.createdAt), asc(products.id)).limit(25));
    expect(excavatorIds.length).toBeGreaterThan(0);
    for (const language of ['en', 'ja'] as const) {
      const [full, first, second, excavators] = await Promise.all([
        readCatalog(language), readCatalogCards(language, 0), readCatalogCards(language, 24), readCatalogCards(language, 0, 'Excavator'),
      ]);
      const card = (row: (typeof full)[number]) => ({
        id: row.id, title: row.title || `${row.make} ${row.model}`, description: row.description,
        year: row.year, mileage: row.mileage, operatingHours: row.operatingHours, fuelType: row.fuelType,
        stock: row.stock, image: row.images.main, imageAlt: row.imageAlt?.[0] ?? '',
      });
      expect(first).toEqual(full.slice(0, 25).map(card));
      expect(second).toEqual(full.slice(24, 49).map(card));
      expect(excavators.map(({ id }) => ({ id }))).toEqual(excavatorIds);
      const [detail] = await readCatalog(language, excavatorIds[0].id);
      expect(excavators[0]).toEqual(card(detail));
    }
  }, 20_000);

  it('preserves old associated records and rejects stale gallery writes and stale bulk edits', async () => {
    const productId = 'fixture-product';
    const detail = () => adminRequest(request('/api/admin/records?view=product&id=' + productId)).then((result) => result.json());
    const before = await detail();
    expect(before.categoryId).toBe('fixture-category-0');
    expect(before.brandId).toBe('fixture-brand-0');
    expect(before.category).toMatchObject({ id: before.categoryId, visible: false });
    expect(before.brand).toMatchObject({ id: before.brandId, visible: false });
    expect(before.gallery[0].asset.id).toBe('fixture-media-0');
    await expectCode(await adminRequest(request('/api/admin/records?view=product&id=missing-fixture')), 404, 'NOT_FOUND');
    const unpaged = await (await mediaRequest(request('/api/admin/media'))).json();
    expect(unpaged.some((asset: { id: string }) => asset.id === 'fixture-media-0')).toBe(false);
    const byId = await (await mediaRequest(request('/api/admin/media?view=by-id&id=fixture-media-0'))).json();
    expect(byId[0].id).toBe('fixture-media-0');
    const oldCategory = await (await adminRequest(request('/api/admin/records?view=categories&format=by-id&id=fixture-category-0'))).json();
    expect(oldCategory[0].visible).toBe(false);

    const fields = { ...before, action: 'product', expectedRevision: before.revision, condition: 'local regression fixture' };
    try {
      const saved = await adminRequest(request('/api/admin/records', fields));
      expect(saved.status).toBe(200);
      const committed = await detail();
      expect(committed.revision).toBe(before.revision + 1);
      expect(committed.gallery).toEqual(before.gallery);
      expect(committed.categoryId).toBe(before.categoryId);
      expect(committed.brandId).toBe(before.brandId);
      const stale = await adminRequest(request('/api/admin/records', { ...fields, gallery: [] }));
      await expectCode(stale, 409, 'REVISION_CONFLICT');
      const bulk = await adminRequest(request('/api/admin/records', {
        action: 'bulk', items: [{ id: productId, expectedRevision: committed.revision }, { id: 'absent', expectedRevision: 1 }], stock: 'sold',
      }));
      await expectCode(bulk, 409, 'REVISION_CONFLICT');
      expect(await detail()).toEqual(committed);
      const duplicate = await adminRequest(request('/api/admin/records', {
        ...fields, expectedRevision: committed.revision, gallery: [committed.gallery[0], committed.gallery[0]],
      }));
      expect(duplicate.status).toBe(400);
      expect((await duplicate.json()).fieldErrors.gallery).toBe('DUPLICATE_MEDIA');
      expect(await detail()).toEqual(committed);
    } finally {
      await real((db) => db.update(products).set({ condition: before.condition, updatedAt: new Date(before.updatedAt), revision: before.revision })
        .where(eq(products.id, productId)));
    }
  }, 30_000);

  it('preserves an inactive assignee and does not allow a new inactive assignment', async () => {
    const endpoint = '/api/admin/records';
    const [row] = await real((db) => db.select().from(enquiries).where(eq(enquiries.id, 'fixture-enquiry')));
    const [listed] = (await (await adminRequest(request(endpoint + '?view=enquiries&q=preview-contact'))).json()).rows;
    expect(listed.assignee).toMatchObject({ id: 'fixture-inactive', active: false });
    try {
      const retained = await adminRequest(request(endpoint, { action: 'enquiry', id: row.id, expectedRevision: row.revision,
        status: 'contacted', assigneeId: 'fixture-inactive' }));
      expect(retained.status).toBe(200);
      const { revision } = await retained.json();
      const cleared = await adminRequest(request(endpoint, { action: 'enquiry', id: row.id, expectedRevision: revision,
        status: 'contacted', assigneeId: null }));
      expect(cleared.status).toBe(200);
      const invalid = await adminRequest(request(endpoint, { action: 'enquiry', id: row.id,
        expectedRevision: (await cleared.json()).revision, status: 'contacted', assigneeId: 'fixture-inactive' }));
      expect(invalid.status).toBe(400);
      expect((await invalid.json()).fieldErrors.assigneeId).toBe('ACTIVE_ASSIGNEE_REQUIRED');
    } finally {
      await real((db) => db.update(enquiries).set({ status: row.status, assigneeId: row.assigneeId, revision: row.revision, updatedAt: row.updatedAt })
        .where(eq(enquiries.id, row.id)));
    }
  }, 30_000);

  it('serializes simultaneous administrator disables and emits one successful audit outcome', async () => {
    const endpoint = '/api/admin/records';
    const peer = crypto.randomUUID();
    const original = await real(async (db) => (await db.select().from(users).where(eq(users.id, adminId)))[0]);
    const since = new Date();
    await real((db) => db.insert(users).values({ id: peer, name: 'Disposable second admin', email: peer + '@example.test', role: 'admin' }));
    const disable = (row: Pick<typeof original, 'id' | 'revision' | 'name' | 'email'>) => adminRequest(request(endpoint, {
      action: 'user', id: row.id, expectedRevision: row.revision, name: row.name, email: row.email, role: 'admin', enabled: false,
    }));
    try {
      const outcomes = await Promise.all([disable(original), disable({ id: peer, revision: 1, name: 'Disposable second admin', email: peer + '@example.test' })]);
      expect(outcomes.filter((result) => result.status === 200)).toHaveLength(1);
      expect(outcomes.some((result) => [403, 409].includes(result.status))).toBe(true);
      const active = await real((db) => db.select({ id: users.id }).from(users).where(and(eq(users.role, 'admin'), eq(users.banned, false))));
      expect(active).toHaveLength(1);
      const logged = await real((db) => db.select().from(audit).where(sql`${audit.target} = 'user' and ${audit.createdAt} >= ${since.toISOString()}::timestamptz and ${audit.targetId} in (${adminId}, ${peer})`));
      expect(logged).toHaveLength(1);
    } finally {
      await real((db) => db.update(users).set({ banned: original.banned, revision: original.revision, updatedAt: original.updatedAt }).where(eq(users.id, adminId)));
      await real((db) => db.delete(audit).where(sql`${audit.target} = 'user' and ${audit.createdAt} >= ${since.toISOString()}::timestamptz and ${audit.targetId} in (${adminId}, ${peer})`));
      await real((db) => db.delete(users).where(eq(users.id, peer)));
    }
  }, 35_000);

  it('keeps orphan recovery visible when verified upload cleanup fails', async () => {
    const endpoint = '/api/admin/media';
    const { tickets: [id] } = await (await mediaRequest(request(endpoint, { action: 'authorize', count: 1 }))).json();
    const payload = new FormData();
    payload.set('file', new File([Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10, 12, 34)], 'fixture.png', { type: 'image/png' }));
    provider.uploadImage.mockRejectedValue(new ImageVerificationError(id));
    provider.deleteImage.mockRejectedValueOnce(new Error('Provider cleanup failed'));
    provider.findImageFile.mockResolvedValue(null);
    try {
      await expectCode(await mediaRequest(new Request(origin + endpoint, {
        method: 'POST', headers: { Origin: origin, 'X-Upload-Ticket': id }, body: payload,
      })), 503, 'MEDIA_RECONCILIATION_REQUIRED');
      const queue = await (await mediaRequest(request(endpoint + '?view=upload-recovery&format=page'))).json();
      expect(queue.rows.find((row: { id: string }) => row.id === id)).toMatchObject({ state: 'reconcile', owned: true });
      expect(provider.deleteImage).toHaveBeenCalledOnce();
      expect(provider.deleteImage).toHaveBeenCalledWith(id);
      const recovered = await mediaRequest(request(endpoint, { action: 'reconcile-upload', id }));
      expect(await recovered.json()).toMatchObject({ state: 'retryable', asset: null });
      expect(provider.uploadImage).toHaveBeenCalledOnce();
    } finally { await real((db) => db.delete(uploadTickets).where(eq(uploadTickets.id, id))); }
  }, 30_000);

  it('returns stable bounded pages and a summary on the scaled isolated dataset', async (context) => {
    const [fixture] = await real((db) => db.select({ id: products.id }).from(products).where(eq(products.id, 'scale-product-1050')));
    if (!fixture) return context.skip();
    const page = (view: string, page: number, q = '', more = '') => adminRequest(request('/api/admin/records?' + new URLSearchParams({
      view, page: String(page), q, format: 'page', ...Object.fromEntries(new URLSearchParams(more)),
    }))).then((result) => result.json());
    const [first, following, last, copy, content, usersPage, notesPage, exportLimit] = await Promise.all([
      page('products', 0, 'scale-inventory-', 'projection=summary'), page('products', 1, 'scale-inventory-', 'projection=summary'),
      page('products', 41, 'scale-inventory-', 'projection=summary'), page('products', 0, 'scale-inventory-', 'projection=summary'),
      page('content', 5), page('users', 5), page('enquiry-activity', 20, '', 'enquiryId=fixture-enquiry'),
      adminRequest(request('/api/admin/records?view=products&format=export&q=scale-inventory-')),
    ]);
    expect(first).toEqual(copy);
    expect(first.rows).toHaveLength(25);
    expect(first.rows[0]).toMatchObject({ coverUrl: expect.any(String) });
    expect(first.rows[0]).not.toHaveProperty('priceMinor');
    expect(first.rows[0]).not.toHaveProperty('gallery');
    const [compact, legacy, exportedPage] = await Promise.all([
      page('products', 1, 'scale-inventory-', 'summary=1'), page('products', 1, 'scale-inventory-'),
      page('products', 1, 'scale-inventory-', 'format=export&scope=page'),
    ]);
    expect(compact).toMatchObject({ page: 1, more: true });
    expect(compact.rows.map((row: { id: string }) => row.id)).toEqual(following.rows.map((row: { id: string }) => row.id));
    expect(Object.keys(compact.rows[0]).sort()).toEqual(['coverUrl','id','publication','reference','revision','stock','title']);
    expect(legacy.rows[0]).toHaveProperty('gallery');
    expect(JSON.stringify(compact).length).toBeLessThan(JSON.stringify(following).length);
    expect(exportedPage.rows.map((row: { reference: string }) => row.reference)).toEqual(compact.rows.map((row: { reference: string }) => row.reference));
    expect(first.rows.every((row: { id: string }) => !following.rows.some((other: { id: string }) => row.id === other.id))).toBe(true);
    expect(last).toMatchObject({ page: 41, more: false });
    expect(last.rows).toHaveLength(25);
    expect(content.rows).toHaveLength(6);
    expect(usersPage.rows.length).toBeGreaterThan(0);
    expect(usersPage.rows[0]).not.toHaveProperty('password');
    expect(notesPage.rows.length).toBeGreaterThan(0);
    expect(notesPage.rows[0].actorName).toBeTruthy();
    await expectCode(exportLimit, 413, 'PAYLOAD_TOO_LARGE');
    const assets = await (await mediaRequest(request('/api/admin/media?format=page&q=scale-photo-&page=143'))).json();
    expect(assets.rows).toHaveLength(25);
    expect(assets.more).toBe(false);
  }, 40_000);

  it('previews CSV without writes and rejects an entire import if a reference becomes unavailable', async () => {
    const endpoint = '/api/admin/records';
    const reference = 'csv-' + crypto.randomUUID();
    const race = reference + '-race';
    const rows = [{ reference, titleEn: 'クレーン', titleJa: 'クレーン', publication: 'published' }, { reference: race, titleEn: 'Fixture' }];
    const post = (action: string, convertPublishedToDraft = false) => adminRequest(request(endpoint, { action, rows, convertPublishedToDraft }));
    const matching = () => real((db) => db.select().from(products).where(sql`${products.reference} like ${reference + '%'}`));
    try {
      const preview = await post('import-preview');
      expect(preview.status).toBe(200);
      expect(await preview.json()).toMatchObject({ count: 2, fieldErrors: { 'rows.0.publication': 'PUBLISHED_IMPORT_REQUIRES_DRAFT' } });
      expect(await matching()).toEqual([]);
      const approved = await post('import-preview', true);
      expect(await approved.json()).toMatchObject({ fieldErrors: {} });
      await real((db) => db.insert(products).values({ id: race, reference: race, title: { en: 'Concurrent insert' } }));
      const denied = await post('import', true);
      expect(denied.status).toBe(409);
      expect(await denied.json()).toMatchObject({ code: 'DUPLICATE_REFERENCE', fieldErrors: { 'rows.1.reference': 'CSV_DUPLICATE' } });
      expect((await matching()).map((row) => row.id)).toEqual([race]);
      await real((db) => db.delete(products).where(eq(products.id, race)));
      const saved = await post('import', true);
      expect(saved.status).toBe(200);
      expect(await saved.json()).toMatchObject({ count: 2, references: [reference, race] });
      expect((await matching()).every((row) => row.publication === 'draft')).toBe(true);
    } finally {
      await real((db) => db.execute(sql`delete from audit_log where target = 'product' and action = 'import' and target_id in (select id from products where reference like ${reference + '%'})`));
      await real((db) => db.delete(products).where(sql`${products.reference} like ${reference + '%'}`));
    }
  }, 45_000);

  it('keeps staff writes available and applies publication rules to draft, bulk and archived products', async () => {
    const id = crypto.randomUUID();
    const endpoint = '/api/admin/records';
    const subject = 'Scope fixture ' + id;
    const [template] = await real((db) => db.select().from(products).where(eq(products.id, 'fixture-product')));
    const refs: { category?: string; brand?: string; product?: string; banner?: string } = {};
    const post = (data: unknown) => adminRequest(request(endpoint, data));
    await real((db) => db.insert(enquiries).values({ id, name: 'Fixture', email: 'test-' + id + '@example.test', subject, message: 'Fixture only', requestKey: id }));
    try {
      staffSession.mockResolvedValue({ user: { id: adminId, role: 'staff' } });
      const [category, brand, enquiry] = await Promise.all([
        post({ action: 'category', slug: id, filter: id, name: { en: subject }, description: null, imageId: null, visible: false, sortOrder: 0 }),
        post({ action: 'brand', name: subject, description: null, logoId: null, visible: false }),
        post({ action: 'enquiry', id, expectedRevision: 1, status: 'contacted', assigneeId: null, note: 'Fixture follow-up' }),
      ]);
      if (category.ok) refs.category = (await category.json()).id;
      if (brand.ok) refs.brand = (await brand.json()).id;
      expect([category.status, brand.status, enquiry.status]).toEqual([200, 200, 200]);
      const input = { ...template, id: undefined, reference: id, title: { en: subject }, action: 'product',
        categoryId: refs.category, brandId: refs.brand, publication: 'draft', gallery: [] };
      const publishedWithoutPhoto = await post({ ...input, publication: 'published' });
      expect(await publishedWithoutPhoto.json()).toMatchObject({ code: 'INVALID_INPUT', fieldErrors: { gallery: 'PHOTO_REQUIRED' } });
      const draft = await post(input);
      expect(draft.status).toBe(200);
      const { id: product, revision } = await draft.json();
      refs.product = product;
      const denied = await post({ action: 'bulk', items: [{ id: product, expectedRevision: revision }], publication: 'published' });
      expect(await denied.json()).toMatchObject({ code: 'INVALID_INPUT', fieldErrors: { gallery: 'PHOTO_REQUIRED' } });
      const image = await post({ ...input, id: product, expectedRevision: revision, gallery: [{ mediaId: 'fixture-media-0', alt: { en: 'Fixture' } }] });
      expect(image.status).toBe(200);
      const added = await image.json();
      const bulk = await post({ action: 'bulk', items: [{ id: product, expectedRevision: added.revision }], publication: 'published' });
      expect(await bulk.json()).toEqual({ affected: 1, ids: [product] });
      const archived = await post({ action: 'bulk', items: [{ id: product, expectedRevision: added.revision + 1 }], publication: 'archived' });
      expect(await archived.json()).toEqual({ affected: 1, ids: [product] });

      staffSession.mockResolvedValue({ user: { id: adminId, role: 'admin' } });
      const banner = { action: 'banner', title: { en: subject }, imageId: null, href: '/vehicles', sortOrder: 0 };
      const draftBanner = await post({ ...banner, publication: 'draft' });
      expect(draftBanner.status).toBe(200);
      const savedBanner = await draftBanner.json();
      refs.banner = savedBanner.id;
      const failedBanner = await post({ ...banner, id: savedBanner.id, expectedRevision: savedBanner.revision, publication: 'published' });
      expect(await failedBanner.json()).toMatchObject({ code: 'INVALID_INPUT', fieldErrors: { imageId: 'PHOTO_REQUIRED' } });
    } finally {
      await real((db) => db.transaction(async (tx) => {
        await tx.delete(products).where(eq(products.reference, id));
        if (refs.banner) await tx.delete(banners).where(eq(banners.id, refs.banner));
        if (refs.category) await tx.delete(categories).where(eq(categories.id, refs.category));
        if (refs.brand) await tx.delete(brands).where(eq(brands.id, refs.brand));
        await tx.delete(enquiries).where(eq(enquiries.id, id));
        for (const ref of [id, ...Object.values(refs)]) if (ref) await tx.delete(audit).where(eq(audit.targetId, ref));
      }));
    }
  }, 55_000);

  it('keeps published site copy and rejects stale content and enquiry edits', async () => {
    const endpoint = '/api/admin/records';
    const id = crypto.randomUUID();
    const key = 'company.fixture-' + id;
    const first = { en: 'Published fixture', ja: '公開中のテスト' };
    const draft = { en: 'Edited draft', ja: '下書き' };
    const post = (data: unknown) => adminRequest(request(endpoint, data));
    await real((db) => db.insert(enquiries).values({ id, name: 'Fixture', email: id + '@example.test', subject: 'Test only', message: 'Fixture', requestKey: id }));
    try {
      const create = await post({ action: 'content', key, value: first, publish: true, create: true });
      expect(create.status).toBe(200);
      const changed = await post({ action: 'content', key, value: draft, publish: false, expectedRevision: 1 });
      expect(changed.status).toBe(200);
      await expectCode(await post({ action: 'content', key, value: draft, publish: true, expectedRevision: 1 }), 409, 'REVISION_CONFLICT');
      const [copy] = await real((db) => db.select().from(content).where(eq(content.key, key)));
      expect(copy).toMatchObject({ published: first, draft, revision: 2 });
      const updated = await post({ action: 'enquiry', id, expectedRevision: 1, assigneeId: null, status: 'contacted' });
      expect(updated.status).toBe(200);
      const stale = await post({ action: 'enquiry', id, expectedRevision: 1, assigneeId: null, status: 'closed' });
      await expectCode(stale, 409, 'REVISION_CONFLICT');
    } finally {
      await real((db) => db.transaction(async (tx) => {
        await tx.delete(content).where(eq(content.key, key));
        await tx.delete(enquiries).where(eq(enquiries.id, id));
        await tx.delete(audit).where(sql`${audit.targetId} in (${id}, ${key})`);
      }));
    }
  }, 40_000);

  it('rejects a changed usage revision and a duplicate gallery before replacing aliases', async () => {
    const source = 'fixture-media-0';
    const target = 'fixture-media-1';
    const endpoint = '/api/admin/media';
    const usage = await (await mediaRequest(request(endpoint + '?view=usage&id=' + source))).json();
    expect(usage.counts).toMatchObject({ products: 1, categories: 1, brands: 1, aliases: 1 });
    await expectCode(await mediaRequest(request(endpoint, { action: 'replace', id: source, replacementId: target,
      expectedUsageRevision: '0'.repeat(64) })), 409, 'MEDIA_USAGE_CHANGED');
    await expectCode(await mediaRequest(request(endpoint, { action: 'replace', id: source, replacementId: target,
      expectedUsageRevision: usage.usageRevision })), 409, 'MEDIA_REPLACEMENT_CONFLICT');
    const [alias] = await real((db) => db.select().from(mediaSources).where(eq(mediaSources.path, '/images/fixture-original.jpg')));
    expect(alias.mediaId).toBe(source);
    expect(provider.deleteImage).not.toHaveBeenCalled();
  }, 30_000);

  it('preserves exact versioned provider links, aliases and bilingual gallery alt text through replacement', async () => {
    const unique = crypto.randomUUID();
    const productId = unique + '-item';
    const original = unique + '-before';
    const replacement = unique + '-after';
    const url = (id: string) => 'https://ik.imagekit.io/fixture/' + id + '.png?updatedAt=1';
    const alias = '/images/fixture-' + unique + '.png';
    const alt = { en: 'Lift | detail', ja: '部品\n写真' };
    const [logo] = await real((db) => db.select().from(settings).where(eq(settings.key, 'logo')));
    await real((db) => db.transaction(async (tx) => {
      await tx.insert(media).values([original, replacement].map((id) => ({ id, providerFileId: id, fileName: id + '.png', url: url(id) })));
      await tx.insert(products).values({ id: productId, reference: productId, title: { en: 'Fixture' } });
      await tx.insert(productImages).values({ productId, position: 0, mediaId: original, alt });
      await tx.insert(mediaSources).values({ path: alias, mediaId: original });
    }));
    try {
      const exactLookup = await mediaRequest(request('/api/admin/media?' + new URLSearchParams({ view: 'by-url', url: url(original) })));
      expect(await exactLookup.json()).toMatchObject([{ id: original, url: url(original) }]);
      const setting = await adminRequest(request('/api/admin/records', {
        action: 'setting', key: 'logo', ...(logo ? { expectedRevision: logo.revision } : { create: true }),
        value: { en: url(original), ja: url(original) },
      }));
      expect(setting.status).toBe(200);
      const { revision } = await setting.json();
      const usage = await (await mediaRequest(request('/api/admin/media?view=usage&id=' + original))).json();
      expect(usage.counts).toMatchObject({ products: 1, aliases: 1, settings: 1 });
      expect(usage.references.filter((entry: { type: string }) => entry.type === 'settings')).toEqual([
        { type: 'settings', id: 'logo', label: 'logo (en)' }, { type: 'settings', id: 'logo', label: 'logo (ja)' },
      ]);
      const changed = await mediaRequest(request('/api/admin/media', {
        action: 'replace', id: original, replacementId: replacement, expectedUsageRevision: usage.usageRevision,
      }));
      expect(changed.status).toBe(200);
      const after = await (await adminRequest(request('/api/admin/records?view=product&id=' + productId))).json();
      expect(after).toMatchObject({ revision: 2, coverUrl: url(replacement), gallery: [{ mediaId: replacement, position: 0, alt }] });
      const [newAlias] = await real((db) => db.select().from(mediaSources).where(eq(mediaSources.path, alias)));
      expect(newAlias.mediaId).toBe(replacement);
      const [newLogo] = await real((db) => db.select().from(settings).where(eq(settings.key, 'logo')));
      expect(newLogo).toMatchObject({ revision: revision + 1, value: { en: url(replacement), ja: url(replacement) } });
      expect(provider.deleteImage).not.toHaveBeenCalled();
    } finally {
      await real((db) => db.transaction(async (tx) => {
        if (logo) await tx.update(settings).set(logo).where(eq(settings.key, 'logo'));
        else await tx.delete(settings).where(eq(settings.key, 'logo'));
        await tx.delete(mediaSources).where(eq(mediaSources.path, alias));
        await tx.delete(products).where(eq(products.id, productId));
        await tx.delete(audit).where(eq(audit.targetId, original));
        await tx.delete(media).where(sql`${media.id} in (${original}, ${replacement})`);
      }));
    }
  }, 40_000);

  it('keeps a deleted provider object pending after DB finalization fails and retries exactly once in metadata', async () => {
    const id = crypto.randomUUID();
    const endpoint = '/api/admin/media';
    await real((db) => db.insert(media).values({ id, fileName: 'fixture.png', url: '/images/logo.png?' + id, providerFileId: id }));
    provider.deleteImage.mockImplementationOnce(() => { failNext = true; return Promise.resolve(); }).mockResolvedValue(undefined);
    try {
      const remove = () => mediaRequest(request(endpoint, { action: 'delete', id }));
      await expectCode(await remove(), 503, 'MEDIA_RECONCILIATION_REQUIRED');
      const pending = await (await mediaRequest(request(endpoint + '?format=page&lifecycle=pending_delete'))).json();
      expect(pending.rows.some((asset: { id: string }) => asset.id === id)).toBe(true);
      const illegal = await adminRequest(request('/api/admin/records', { action: 'category', slug: 'fixture-' + id,
        filter: 'fixture-' + id, name: { en: 'Fixture' }, description: null, imageId: id, visible: false, sortOrder: 0 }));
      await expectCode(illegal, 409, 'INVALID_MEDIA_REFERENCE');
      expect((await remove()).status).toBe(200);
      expect((await remove()).status).toBe(200);
      expect(provider.deleteImage).toHaveBeenCalledTimes(2);
      const events = await real((db) => db.select().from(audit).where(eq(audit.targetId, id)));
      expect(events.map((entry) => entry.action).sort()).toEqual(['delete_completed','delete_requested']);
    } finally {
      await real((db) => db.delete(media).where(eq(media.id, id)));
    }
  }, 35_000);

  it('recovers a lost upload response and failed DB finalization without a second provider write', async () => {
    const endpoint = '/api/admin/media';
    const issued = await (await mediaRequest(request(endpoint, { action: 'authorize', count: 1 }))).json();
    const [id] = issued.tickets;
    const imageBytes = Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10, 12, 34]);
    const payload = (bytes = imageBytes) => {
      const form = new FormData();
      form.set('file', new File([bytes], 'fixture.png', { type: 'image/png' }));
      return new Request(origin + endpoint, { method: 'POST', headers: { Origin: origin, 'X-Upload-Ticket': id }, body: form });
    };
    const detail = {
      providerFileId: id, filePath: '/bigtradingjp/uploads/' + id + '.png',
      url: 'https://ik.imagekit.io/fixture/' + id + '.png', fileName: id + '.png',
      mimeType: 'image/png', size: imageBytes.length, width: 1, height: 1,
    };
    provider.uploadImage.mockRejectedValue(new Error('Lost provider response'));
    provider.findImageFile.mockResolvedValue(id);
    provider.verifyImage.mockImplementationOnce(() => { failNext = true; return Promise.resolve(detail); }).mockResolvedValue(detail);
    try {
      await expectCode(await mediaRequest(payload()), 503, 'MEDIA_RECONCILIATION_REQUIRED');
      const state = await (await mediaRequest(request(endpoint + '?view=upload&id=' + id))).json();
      expect(state.state).toBe('reconcile');
      const reconciled = await mediaRequest(request(endpoint, { action: 'reconcile-upload', id }));
      expect(reconciled.status).toBe(200);
      expect((await reconciled.json()).asset.id).toBe(id);
      expect((await mediaRequest(payload())).status).toBe(200);
      const changed = imageBytes.slice();
      changed[9] = 0;
      await expectCode(await mediaRequest(payload(changed)), 422, 'UPLOAD_INVALID_FILE');
      expect(provider.uploadImage).toHaveBeenCalledTimes(1);
      const uploads = await real((db) => db.select().from(audit).where(and(eq(audit.targetId, id), eq(audit.action, 'upload'))));
      expect(uploads).toHaveLength(1);
    } finally {
      await real(async (db) => {
        await db.delete(uploadTickets).where(eq(uploadTickets.id, id));
        await db.delete(media).where(eq(media.id, id));
      });
    }
  }, 35_000);
});
