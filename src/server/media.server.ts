import { and, desc, eq, ilike, inArray, isNotNull, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { withDatabase } from '../db/database.server';
import { media, uploadTickets } from '../db/schema';
import { staffSession } from './auth.server';
import { imageLimit, multipartOverhead, prepareImage } from './imagekit.server';
import {
  AdminProblem, adminError, adminFailure, adminPage, adminResponse, literalSearch,
  pageNumber, pageSize, readAdminJson, readBoundedBody, validationError,
} from './admin-http.server';
import { authorizeUploads, deleteMedia, mediaUsage, readUpload, reconcileUpload, replaceMedia, resumeUpload, transferUpload } from './media-operations.server';

const id = z.string().trim().min(1).max(100);
const commands = z.discriminatedUnion('action', [
  z.object({ action: z.literal('authorize'), count: z.number().int().min(1).max(10) }),
  z.object({ action: z.literal('delete'), id }),
  z.object({ action: z.literal('replace'), id, replacementId: id, expectedUsageRevision: z.string().regex(/^[a-f0-9]{64}$/) }),
  z.object({ action: z.literal('resume-upload'), id: z.uuid() }),
  z.object({ action: z.literal('reconcile-upload'), id: z.uuid() }),
]);

async function readMedia(params: URLSearchParams, actorId: string, administrator: boolean) {
  const view = params.get('view');
  const lifecycle = params.get('lifecycle') === 'pending_delete' ? 'pending_delete' : 'active';
  if ((view === 'usage' || view === 'upload' || view === 'upload-limits' || view === 'upload-recovery' || lifecycle === 'pending_delete') && !administrator) return adminError('FORBIDDEN');
  if (view === 'upload-limits') return adminResponse({ maxBytes: imageLimit() });
  if (view === 'upload') {
    const result = z.uuid().safeParse(params.get('id'));
    return result.success ? adminResponse(await readUpload(result.data, actorId)) : validationError(result.error);
  }
  return withDatabase(async (db) => {
    if (view === 'upload-recovery') {
      const page = pageNumber(params.get('page'));
      const rows = await db.select({
        id: uploadTickets.id, state: uploadTickets.state, updatedAt: uploadTickets.updatedAt,
        leaseExpiresAt: uploadTickets.leaseExpiresAt, expectedSize: uploadTickets.expectedSize,
        owned: sql<boolean>`${uploadTickets.actorId} = ${actorId}`,
      }).from(uploadTickets).where(inArray(uploadTickets.state, ['processing', 'retryable', 'reconcile']))
        .orderBy(desc(uploadTickets.updatedAt), desc(uploadTickets.id)).limit(pageSize + 1).offset(page * pageSize);
      return adminResponse(adminPage(rows, page));
    }
    if (view === 'by-id') {
      const parsed = z.array(id).min(1).max(100).safeParse(params.getAll('id'));
      if (!parsed.success) return validationError(parsed.error);
      return adminResponse(await db.select().from(media)
        .where(and(inArray(media.id, [...new Set(parsed.data)]), eq(media.lifecycle, 'active'))).orderBy(desc(media.id)));
    }
    if (view === 'by-url') {
      const parsed = z.array(z.string().min(1).max(2048)).min(1).max(100).safeParse(params.getAll('url'));
      if (!parsed.success) return validationError(parsed.error);
      return adminResponse(await db.select().from(media)
        .where(and(inArray(media.url, [...new Set(parsed.data)]), eq(media.lifecycle, 'active'), isNotNull(media.providerFileId)))
        .orderBy(desc(media.id)));
    }
    if (view === 'usage') {
      const parsed = id.safeParse(params.get('id'));
      if (!parsed.success) return validationError(parsed.error);
      const [asset] = await db.select().from(media).where(eq(media.id, parsed.data));
      return asset ? adminResponse(await mediaUsage(db, asset)) : adminError('NOT_FOUND');
    }
    if (view) return adminError('NOT_FOUND');
    const paged = params.get('format') === 'page';
    const page = pageNumber(params.get('page'));
    const pattern = literalSearch(params.get('q'));
    const rows = await db.select().from(media).where(and(eq(media.lifecycle, paged ? lifecycle : 'active'),
      paged && params.get('verified') === '1' ? isNotNull(media.providerFileId) : undefined,
      paged && pattern !== '%%' ? or(ilike(media.fileName, pattern), ilike(media.filePath, pattern), ilike(media.sourcePath, pattern)) : undefined,
    )).orderBy(desc(media.createdAt), desc(media.id)).limit(paged ? pageSize + 1 : 100).offset(paged ? page * pageSize : 0);
    return adminResponse(paged ? adminPage(rows, page) : rows);
  });
}

async function receiveUpload(request: Request, actorId: string, contentType: string) {
  const token = z.uuid().safeParse(request.headers.get('X-Upload-Ticket'));
  if (!token.success) return adminError('UPLOAD_EXPIRED');
  const bytes = await readBoundedBody(request, imageLimit() + multipartOverhead);
  let form: FormData;
  try {
    form = await new Response(bytes, { headers: { 'Content-Type': contentType } }).formData();
  } catch {
    throw new AdminProblem('UPLOAD_INVALID_FILE');
  }
  const files = form.getAll('file');
  if (files.length !== 1 || !(files[0] instanceof File)) return adminError('UPLOAD_INVALID_FILE');
  const file = files[0];
  const payload = await prepareImage(file, token.data);
  const { asset, created } = await transferUpload(token.data, actorId, payload, file, request.signal);
  return adminResponse(asset, created ? 201 : 200);
}

export async function mediaRequest(request: Request) {
  try {
    const url = new URL(request.url);
    if (request.method === 'POST' && request.headers.get('Origin') !== url.origin) return adminError('FORBIDDEN');
    const member = await staffSession(request.headers);
    if (!member) return adminError('AUTH_REQUIRED');
    const administrator = member.user.role === 'admin';
    const actorId = member.user.id;
    if (request.method === 'GET') return await readMedia(url.searchParams, actorId, administrator);
    if (!administrator) return adminError('FORBIDDEN');

    const contentType = request.headers.get('Content-Type') ?? '';
    if (contentType.toLowerCase().startsWith('multipart/form-data')) return await receiveUpload(request, actorId, contentType);
    const parsed = commands.safeParse(await readAdminJson(request, 8_192));
    if (!parsed.success) return validationError(parsed.error);
    const command = parsed.data;
    switch (command.action) {
      case 'authorize': return adminResponse({ tickets: await authorizeUploads(actorId, command.count), maxBytes: imageLimit() });
      case 'delete': return adminResponse(await deleteMedia(command.id, actorId));
      case 'replace': return adminResponse(await replaceMedia(command.id, command.replacementId, command.expectedUsageRevision, actorId));
      case 'resume-upload': return adminResponse(await resumeUpload(command.id, actorId));
      case 'reconcile-upload': return adminResponse(await reconcileUpload(command.id, actorId));
    }
  } catch (error) {
    return adminFailure(error, 'media');
  }
}
