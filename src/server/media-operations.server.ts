import { and, asc, eq, inArray, lt, ne, or, sql } from 'drizzle-orm';
import { withDatabase, type openDatabase } from '../db/database.server';
import { audit, banners, brands, categories, media, mediaSources, productImages, products, settings, uploadTickets } from '../db/schema';
import { AdminProblem } from './admin-http.server';
import { adminErrorStatus, type AdminErrorCode, type MediaUsage } from '../types/admin';
import { deleteImage, findImageFile, ImageVerificationError, uploadImage, verifyImage } from './imagekit.server';

export type AdminDatabase = ReturnType<typeof openDatabase>['db'];
export type AdminTransaction = Parameters<Parameters<AdminDatabase['transaction']>[0]>[0];

// Attachments, replacement, and deletion take media locks before parent row locks.
export async function lockMedia(tx: AdminTransaction, ids: readonly (string | null | undefined)[]) {
  const keys = [...new Set(ids.filter((id): id is string => !!id))].sort();
  if (!keys.length) return new Map<string, typeof media.$inferSelect>();
  const rows = await tx.select().from(media).where(inArray(media.id, keys)).orderBy(asc(media.id)).for('update');
  return new Map(rows.map((row) => [row.id, row]));
}

export function requireActiveImages(
  locked: ReadonlyMap<string, typeof media.$inferSelect>,
  ids: readonly (string | null | undefined)[],
) {
  if (ids.some((id) => id && locked.get(id)?.lifecycle !== 'active')) throw new AdminProblem('INVALID_MEDIA_REFERENCE');
}

type StoredMedia = typeof media.$inferSelect;
type Ticket = typeof uploadTickets.$inferSelect;
type ProviderAsset = Awaited<ReturnType<typeof verifyImage>>;

const usageKinds = ['products', 'categories', 'brands', 'banners', 'aliases', 'settings'] as const;

export async function mediaUsage(db: AdminDatabase | AdminTransaction, asset: StoredMedia): Promise<MediaUsage> {
  const result = await db.execute<{
    usageRevision: string;
    counts: Partial<MediaUsage['counts']>;
    references: MediaUsage['references'];
  }>(sql`
    with dependencies as (
      select 'products' as kind, pi.product_id as id, p.reference as label, pi.position::text as slot
        from product_images pi join products p on p.id = pi.product_id where pi.media_id = ${asset.id}
      union all select 'categories', id, name->>'en', '' from categories where image_id = ${asset.id}
      union all select 'brands', id, name, '' from brands where logo_id = ${asset.id}
      union all select 'banners', id, title->>'en', '' from banners where image_id = ${asset.id}
      union all select 'aliases', path, path, '' from media_sources where media_id = ${asset.id}
      union all select 'settings', s.key, s.key || ' (' || loc.language || ')', loc.language
        from company_settings s, lateral (values ('en', s.value->>'en'), ('ja', s.value->>'ja')) loc(language, url)
        where s.key in ('logo', 'favicon') and loc.url = ${asset.url}
    )
    select
      encode(sha256(convert_to(coalesce((select string_agg(jsonb_build_array(kind, id, slot)::text, E'\\n'
        order by kind, id, slot) from dependencies), ''), 'UTF8')), 'hex') as "usageRevision",
      coalesce((select jsonb_object_agg(kind, total) from
        (select kind, count(distinct id) as total from dependencies group by kind) as counts), '{}'::jsonb) as counts,
      coalesce((select jsonb_agg(jsonb_build_object('type', kind, 'id', id, 'label', coalesce(label, id))
        order by kind, id, slot) from (select * from dependencies order by kind, id, slot limit 50) as refs), '[]'::jsonb) as "references"
  `);
  const row = result.rows[0];
  const counts = Object.fromEntries(usageKinds.map((kind) => [kind, Number(row.counts[kind] ?? 0)])) as MediaUsage['counts'];
  return { usageRevision: row.usageRevision, counts, references: row.references, protected: !!asset.sourcePath };
}

function writeMediaAudit(tx: AdminTransaction, actorId: string, action: string, targetId: string) {
  return tx.insert(audit).values({ id: crypto.randomUUID(), actorId, action, target: 'media', targetId });
}

async function deletionCompleted(tx: AdminTransaction, id: string) {
  const [done] = await tx.select({ id: audit.id }).from(audit)
    .where(and(eq(audit.target, 'media'), eq(audit.targetId, id), inArray(audit.action, ['delete', 'delete_completed']))).limit(1);
  return !!done;
}

function assertDeletable(usage: MediaUsage) {
  if (usage.protected) throw new AdminProblem('MEDIA_PROTECTED');
  if (Object.values(usage.counts).some(Boolean)) throw new AdminProblem('MEDIA_IN_USE');
}

function reconciliationFailure(operation: string) {
  const correlationId = crypto.randomUUID();
  console.error('Media recovery required', { operation, correlationId });
  return new AdminProblem('MEDIA_RECONCILIATION_REQUIRED', { correlationId });
}

export async function deleteMedia(id: string, actorId: string) {
  const asset = await withDatabase((db) => db.transaction(async (tx) => {
    const current = (await lockMedia(tx, [id])).get(id);
    if (!current) {
      if (await deletionCompleted(tx, id)) return null;
      throw new AdminProblem('NOT_FOUND');
    }
    assertDeletable(await mediaUsage(tx, current));
    if (current.lifecycle === 'active') {
      const now = new Date();
      await tx.update(media).set({
        lifecycle: 'pending_delete', deletionRequestedAt: now, deletionRequestedBy: actorId, updatedAt: now,
      }).where(eq(media.id, id));
      await writeMediaAudit(tx, actorId, 'delete_requested', id);
    }
    return current;
  }));
  if (!asset) return { ok: true };
  try {
    if (asset.providerFileId) await deleteImage(asset.providerFileId);
    await withDatabase((db) => db.transaction(async (tx) => {
      const pending = (await lockMedia(tx, [id])).get(id);
      if (!pending && await deletionCompleted(tx, id)) return;
      if (pending?.lifecycle !== 'pending_delete') throw new Error('Missing deletion intent');
      assertDeletable(await mediaUsage(tx, pending));
      await tx.delete(media).where(eq(media.id, id));
      await writeMediaAudit(tx, actorId, 'delete_completed', id);
    }));
  } catch {
    throw reconciliationFailure('delete');
  }
  return { ok: true };
}

export async function replaceMedia(id: string, replacementId: string, usageRevision: string, actorId: string) {
  if (id === replacementId) throw new AdminProblem('INVALID_INPUT');
  return withDatabase((db) => db.transaction(async (tx) => {
    const locked = await lockMedia(tx, [id, replacementId]);
    const previous = locked.get(id);
    const replacement = locked.get(replacementId);
    if (!previous || !replacement) throw new AdminProblem('NOT_FOUND');
    requireActiveImages(locked, [id, replacementId]);
    const usage = await mediaUsage(tx, previous);
    if (usageRevision !== usage.usageRevision) throw new AdminProblem('MEDIA_USAGE_CHANGED');
    if (!Object.values(usage.counts).some(Boolean)) return { ok: true };

    const sourceEntries = await tx.selectDistinct({ productId: productImages.productId }).from(productImages)
      .where(eq(productImages.mediaId, id)).orderBy(asc(productImages.productId));
    const productIds = sourceEntries.map((entry) => entry.productId);
    const productRows = productIds.length ? await tx.select({ id: products.id, reference: products.reference }).from(products)
      .where(inArray(products.id, productIds)).orderBy(asc(products.id)).for('update') : [];
    if (productRows.length) {
      const duplicates = await tx.select({ id: productImages.productId })
        .from(productImages).where(and(inArray(productImages.productId, productIds), inArray(productImages.mediaId, [id, replacementId])))
        .groupBy(productImages.productId).having(sql`count(*) > 1`);
      if (duplicates.length) {
        const conflict = new Set(duplicates.map((row) => row.id));
        throw new AdminProblem('MEDIA_REPLACEMENT_CONFLICT', {
          affectedIds: [...conflict].slice(0, 100),
          references: productRows.filter((row) => conflict.has(row.id)).slice(0, 100).map((row) => row.reference),
        });
      }
    }

    const categoryRows = await tx.select({ id: categories.id }).from(categories)
      .where(eq(categories.imageId, id)).orderBy(asc(categories.id)).for('update');
    const brandRows = await tx.select({ id: brands.id }).from(brands)
      .where(eq(brands.logoId, id)).orderBy(asc(brands.id)).for('update');
    const bannerRows = await tx.select({ id: banners.id }).from(banners)
      .where(eq(banners.imageId, id)).orderBy(asc(banners.id)).for('update');
    const settingRows = await tx.select().from(settings)
      .where(and(inArray(settings.key, ['logo', 'favicon']), or(
        sql`${settings.value}->>'en' = ${previous.url}`, sql`${settings.value}->>'ja' = ${previous.url}`,
      ))).orderBy(asc(settings.key)).for('update');

    const updatedAt = new Date();
    if (productRows.length) {
      await tx.update(productImages).set({ mediaId: replacementId }).where(eq(productImages.mediaId, id));
      await tx.update(products).set({ updatedAt, revision: sql`${products.revision} + 1` })
        .where(inArray(products.id, productIds));
    }
    if (categoryRows.length) await tx.update(categories)
      .set({ imageId: replacementId, updatedAt, revision: sql`${categories.revision} + 1` })
      .where(inArray(categories.id, categoryRows.map((row) => row.id)));
    if (brandRows.length) await tx.update(brands)
      .set({ logoId: replacementId, updatedAt, revision: sql`${brands.revision} + 1` })
      .where(inArray(brands.id, brandRows.map((row) => row.id)));
    if (bannerRows.length) await tx.update(banners)
      .set({ imageId: replacementId, updatedAt, revision: sql`${banners.revision} + 1` })
      .where(inArray(banners.id, bannerRows.map((row) => row.id)));
    for (const row of settingRows) {
      const value = { ...row.value };
      if (value.en === previous.url) value.en = replacement.url;
      if (value.ja === previous.url) value.ja = replacement.url;
      await tx.update(settings).set({ value, updatedAt, revision: sql`${settings.revision} + 1` }).where(eq(settings.key, row.key));
    }
    await tx.update(mediaSources).set({ mediaId: replacementId }).where(eq(mediaSources.mediaId, id));
    await writeMediaAudit(tx, actorId, 'replace', id);
    return { ok: true };
  }));
}

const issueLifetime = 5 * 60_000;
const leaseLifetime = 2 * 60_000;
const completionRetention = 24 * 60 * 60_000;

const uploadStatus = (ticket: Ticket, asset: StoredMedia | null = null) => ({
  state: ticket.state,
  expiresAt: ticket.expiresAt,
  leaseExpiresAt: ticket.leaseExpiresAt,
  errorCode: ticket.lastError && Object.prototype.hasOwnProperty.call(adminErrorStatus, ticket.lastError)
    ? ticket.lastError as AdminErrorCode : null,
  asset,
});

async function completedAsset(db: AdminDatabase | AdminTransaction, id: string, actorId: string) {
  const [row] = await db.select({ asset: media }).from(media)
    .innerJoin(audit, and(eq(audit.targetId, media.id), eq(audit.target, 'media'), eq(audit.action, 'upload')))
    .where(and(eq(media.id, id), eq(audit.actorId, actorId), eq(media.lifecycle, 'active'))).limit(1);
  return row?.asset ?? null;
}

export async function authorizeUploads(actorId: string, count: number) {
  return withDatabase((db) => db.transaction(async (tx) => {
    const now = new Date();
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${actorId}))`);
    await tx.delete(uploadTickets).where(and(eq(uploadTickets.actorId, actorId), eq(uploadTickets.state, 'issued'), lt(uploadTickets.expiresAt, now)));
    await tx.delete(uploadTickets).where(and(eq(uploadTickets.actorId, actorId), eq(uploadTickets.state, 'complete'),
      lt(uploadTickets.updatedAt, new Date(now.getTime() - completionRetention))));
    const current = await tx.select({ id: uploadTickets.id }).from(uploadTickets)
      .where(and(eq(uploadTickets.actorId, actorId), ne(uploadTickets.state, 'complete'))).limit(20);
    if (current.length + count > 20) throw new AdminProblem('RATE_LIMITED');
    const expiresAt = new Date(now.getTime() + issueLifetime);
    const rows = Array.from({ length: count }, () => ({ id: crypto.randomUUID(), actorId, expiresAt }));
    await tx.insert(uploadTickets).values(rows);
    return rows.map((row) => row.id);
  }));
}

export async function readUpload(id: string, actorId: string) {
  return withDatabase(async (db) => {
    const [ticket] = await db.select().from(uploadTickets)
      .where(and(eq(uploadTickets.id, id), eq(uploadTickets.actorId, actorId)));
    if (ticket && ticket.state !== 'complete') return uploadStatus(ticket);
    const asset = await completedAsset(db, id, actorId);
    if (!asset) throw new AdminProblem('NOT_FOUND');
    return { state: 'complete' as const, expiresAt: null, leaseExpiresAt: null, errorCode: null, asset };
  });
}

export async function resumeUpload(id: string, actorId: string) {
  return withDatabase((db) => db.transaction(async (tx) => {
    const [ticket] = await tx.select().from(uploadTickets)
      .where(and(eq(uploadTickets.id, id), eq(uploadTickets.actorId, actorId))).for('update');
    if (!ticket) throw new AdminProblem('UPLOAD_EXPIRED');
    if (ticket.state !== 'retryable') throw new AdminProblem('MEDIA_RECONCILIATION_REQUIRED');
    const now = new Date();
    if (ticket.expiresAt > now) return uploadStatus(ticket);
    const [renewed] = await tx.update(uploadTickets).set({ expiresAt: new Date(now.getTime() + issueLifetime), updatedAt: now })
      .where(eq(uploadTickets.id, id)).returning();
    return uploadStatus(renewed);
  }));
}

async function claimUpload(
  id: string, actorId: string,
  payload: { path: string; digest: string; size: number } | null,
) {
  return withDatabase((db) => db.transaction(async (tx) => {
    const [ticket] = await tx.select().from(uploadTickets).where(eq(uploadTickets.id, id)).for('update');
    if (payload && (!ticket || ticket.actorId !== actorId || ticket.state === 'complete')) {
      if (!ticket || ticket.actorId !== actorId) throw new AdminProblem('UPLOAD_EXPIRED');
      if (ticket.payloadDigest !== payload.digest || ticket.expectedPath !== payload.path || ticket.expectedSize !== payload.size) {
        throw new AdminProblem('UPLOAD_INVALID_FILE');
      }
      const asset = await completedAsset(tx, id, actorId);
      if (!asset) throw new AdminProblem('UPLOAD_EXPIRED');
      return { asset } as const;
    }
    if (!ticket) throw new AdminProblem('NOT_FOUND');
    const now = new Date();
    if (!payload && ticket.state === 'complete') {
      const asset = await completedAsset(tx, id, ticket.actorId);
      if (!asset) throw new AdminProblem('NOT_FOUND');
      return { asset } as const;
    }
    if (ticket.state === 'processing' && ticket.leaseExpiresAt && ticket.leaseExpiresAt > now) {
      throw new AdminProblem('UPLOAD_IN_PROGRESS');
    }
    if (payload) {
      if (ticket.state === 'processing' || ticket.state === 'reconcile') throw new AdminProblem('MEDIA_RECONCILIATION_REQUIRED');
      if (ticket.expiresAt <= now) throw new AdminProblem('UPLOAD_EXPIRED');
      if (ticket.payloadDigest && (payload.digest !== ticket.payloadDigest || payload.path !== ticket.expectedPath || payload.size !== ticket.expectedSize)) {
        throw new AdminProblem('UPLOAD_INVALID_FILE');
      }
    } else if (!ticket.expectedPath || !ticket.expectedSize || !['processing', 'reconcile'].includes(ticket.state)) {
      return { status: uploadStatus(ticket) } as const;
    }
    const [claimed] = await tx.update(uploadTickets).set({
      state: 'processing', attemptId: crypto.randomUUID(), leaseExpiresAt: new Date(now.getTime() + leaseLifetime),
      ...(payload ? { expectedPath: payload.path, payloadDigest: payload.digest, expectedSize: payload.size } : {}),
      lastError: null, updatedAt: now,
    }).where(eq(uploadTickets.id, id)).returning();
    return { ticket: claimed, previouslyAttempted: ticket.state !== 'issued' } as const;
  }));
}

const attemptMatches = (ticket: Ticket) => and(
  eq(uploadTickets.id, ticket.id), eq(uploadTickets.state, 'processing'), eq(uploadTickets.attemptId, ticket.attemptId ?? ''),
);

async function recordUploadOutcome(ticket: Ticket, state: 'retryable' | 'reconcile', lastError: AdminErrorCode | null) {
  try {
    const [row] = await withDatabase((db) => db.update(uploadTickets).set({
      state, attemptId: null, leaseExpiresAt: null, lastError, updatedAt: new Date(),
    }).where(attemptMatches(ticket)).returning());
    if (!row) throw new Error('Upload lease changed');
    return uploadStatus(row);
  } catch {
    throw reconciliationFailure('upload state');
  }
}

async function finalizeUpload(ticket: Ticket, details: ProviderAsset) {
  try {
    return await withDatabase((db) => db.transaction(async (tx) => {
      const [claim] = await tx.select({ id: uploadTickets.id }).from(uploadTickets).where(attemptMatches(ticket)).for('update');
      if (!claim) throw new Error('Upload lease changed');
      const [asset] = await tx.insert(media).values({ id: ticket.id, ...details }).onConflictDoNothing().returning();
      if (!asset) {
        const existing = await completedAsset(tx, ticket.id, ticket.actorId);
        if (!existing || existing.providerFileId !== details.providerFileId || existing.filePath !== details.filePath) {
          throw new Error('Media identity conflict');
        }
        await tx.update(uploadTickets).set({
          state: 'complete', attemptId: null, leaseExpiresAt: null, lastError: null, updatedAt: new Date(),
        }).where(attemptMatches(ticket));
        return existing;
      }
      await writeMediaAudit(tx, ticket.actorId, 'upload', ticket.id);
      await tx.update(uploadTickets).set({
        state: 'complete', attemptId: null, leaseExpiresAt: null, lastError: null, updatedAt: new Date(),
      }).where(attemptMatches(ticket));
      return asset;
    }));
  } catch {
    await recordUploadOutcome(ticket, 'reconcile', 'MEDIA_RECONCILIATION_REQUIRED');
    throw reconciliationFailure('upload finalization');
  }
}

async function findTicketAsset(ticket: Ticket) {
  if (!ticket.expectedPath || !ticket.expectedSize) throw new Error('Upload metadata missing');
  const fileId = await findImageFile(ticket.expectedPath);
  return fileId ? verifyImage(fileId, ticket.expectedPath, ticket.expectedSize, ticket.expectedSize) : null;
}

async function handleInvalidUpload(ticket: Ticket, error: ImageVerificationError): Promise<never> {
  if (error.ownedFileId) {
    try {
      // Fence cleanup just like finalization. No provider request holds a DB lock.
      const [claim] = await withDatabase((db) => db.update(uploadTickets)
        .set({ leaseExpiresAt: new Date(Date.now() + leaseLifetime), updatedAt: new Date() })
        .where(and(attemptMatches(ticket), sql`not exists (select 1 from ${media} where ${media.providerFileId} = ${error.ownedFileId})`))
        .returning({ id: uploadTickets.id }));
      if (!claim) throw new Error('Upload lease changed');
      await deleteImage(error.ownedFileId);
      await recordUploadOutcome(ticket, 'retryable', 'UPLOAD_INVALID_FILE');
    } catch {
      await recordUploadOutcome(ticket, 'reconcile', 'MEDIA_RECONCILIATION_REQUIRED');
      throw reconciliationFailure('upload cleanup');
    }
    throw new AdminProblem('UPLOAD_INVALID_FILE');
  }
  await recordUploadOutcome(ticket, 'reconcile', 'MEDIA_RECONCILIATION_REQUIRED');
  throw new AdminProblem('MEDIA_RECONCILIATION_REQUIRED');
}

export async function transferUpload(
  id: string, actorId: string, payload: { path: string; digest: string; size: number }, file: File, signal: AbortSignal,
) {
  const claim = await claimUpload(id, actorId, payload);
  if (claim.asset) return { asset: claim.asset, created: false };
  const ticket = claim.ticket;
  if (!ticket) throw new AdminProblem('MEDIA_RECONCILIATION_REQUIRED');
  let metadata: ProviderAsset | null = null;
  try {
    if (claim.previouslyAttempted) metadata = await findTicketAsset(ticket);
    if (!metadata) metadata = await uploadImage(file, payload.path, signal);
  } catch (error) {
    if (error instanceof ImageVerificationError) return handleInvalidUpload(ticket, error);
    if (error instanceof AdminProblem && error.code === 'PROVIDER_UNAVAILABLE') {
      await recordUploadOutcome(ticket, 'retryable', error.code);
      throw error;
    }
    // The upload may have reached ImageKit even when the client saw a timeout or abort.
    try {
      metadata = await findTicketAsset(ticket);
    } catch (lookupError) {
      if (lookupError instanceof ImageVerificationError) return handleInvalidUpload(ticket, lookupError);
    }
    if (!metadata) {
      await recordUploadOutcome(ticket, 'reconcile', 'MEDIA_RECONCILIATION_REQUIRED');
      throw new AdminProblem('MEDIA_RECONCILIATION_REQUIRED');
    }
  }
  return { asset: await finalizeUpload(ticket, metadata), created: true };
}

export async function reconcileUpload(id: string, actorId: string) {
  const claim = await claimUpload(id, actorId, null);
  if (claim.asset) return { state: 'complete', expiresAt: null, leaseExpiresAt: null, errorCode: null, asset: claim.asset };
  if (claim.status) return claim.status;
  const ticket = claim.ticket;
  if (!ticket) throw new AdminProblem('NOT_FOUND');
  let metadata: ProviderAsset | null;
  try {
    metadata = await findTicketAsset(ticket);
  } catch (error) {
    if (error instanceof ImageVerificationError) return handleInvalidUpload(ticket, error);
    await recordUploadOutcome(ticket, 'reconcile', 'MEDIA_RECONCILIATION_REQUIRED');
    throw new AdminProblem('MEDIA_RECONCILIATION_REQUIRED');
  }
  if (!metadata) return recordUploadOutcome(ticket, 'retryable', null);
  const asset = await finalizeUpload(ticket, metadata);
  return { ...uploadStatus(ticket, asset), state: 'complete', leaseExpiresAt: null };
}
