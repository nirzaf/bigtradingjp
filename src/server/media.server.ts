import { and, desc, eq, gt, lt, ne, sql } from 'drizzle-orm';
import { z } from 'zod';
import { withDatabase } from '../db/database.server';
import { audit, banners, brands, categories, media, mediaSources, productImages, settings, uploadTickets } from '../db/schema';
import { staffSession } from './auth.server';
import { deleteImage, imageLimit, uploadImage } from './imagekit.server';

const maxBatch = 10;
const commands = z.discriminatedUnion('action', [
  z.object({ action: z.literal('authorize'), count: z.number().int().min(1).max(maxBatch) }),
  z.object({ action: z.literal('delete'), id: z.string().max(100) }),
  z.object({ action: z.literal('replace'), id: z.string().max(100), replacementId: z.string().max(100) }),
]);

function json(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });
}

export async function mediaRequest(request: Request) {
  if (request.method === 'POST' && request.headers.get('Origin') !== new URL(request.url).origin) return json({}, 403);
  const member = await staffSession(request.headers);
  if (!member) return json({ error: 'Sign in required' }, 401);
  if (request.method === 'GET') {
    return withDatabase(async (db) => json(await db.select().from(media).orderBy(desc(media.createdAt), desc(media.id)).limit(100)));
  }
  if (member.user.role !== 'admin') return json({ error: 'Administrator access required' }, 403);
  const actorId = member.user.id;
  if (request.headers.get('Content-Type')?.startsWith('multipart/form-data')) {
    const length = Number(request.headers.get('Content-Length'));
    if (length > imageLimit() + 16_384) return json({ error: 'Image exceeds the upload limit' }, 413);
    const token = request.headers.get('X-Upload-Ticket');
    if (!z.uuid().safeParse(token).success || !token) return json({ error: 'Upload authorization required' }, 403);
    const [ticket] = await withDatabase((db) => db.delete(uploadTickets).where(and(
      eq(uploadTickets.id, token), eq(uploadTickets.actorId, actorId), gt(uploadTickets.expiresAt, new Date()),
    )).returning({ id: uploadTickets.id }));
    if (!ticket) return json({ error: 'Upload authorization expired' }, 403);
    const file = (await request.formData()).get('file');
    if (!(file instanceof File)) return json({ error: 'Choose an image' }, 400);
    try {
      const image = await uploadImage(file, token, request.signal);
      try {
        return await withDatabase((db) => db.transaction(async (tx) => {
          const [asset] = await tx.insert(media).values({ id: token, ...image }).returning();
          await tx.insert(audit).values({ id: crypto.randomUUID(), actorId, action: 'upload', target: 'media', targetId: token });
          return json(asset, 201);
        }));
      } catch (error) {
        await deleteImage(image.providerFileId).catch(() => undefined);
        throw error;
      }
    } catch {
      return json({ error: 'Upload failed. Check the image type and size, then retry.' }, 422);
    }
  }
  const parsed = commands.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return json({ error: 'Invalid request' }, 400);
  const command = parsed.data;
  return withDatabase((db) => db.transaction(async (tx) => {
    if (command.action === 'authorize') {
      const now = new Date();
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${actorId}))`);
      await tx.delete(uploadTickets).where(lt(uploadTickets.expiresAt, now));
      const existing = await tx.select({ id: uploadTickets.id }).from(uploadTickets).where(eq(uploadTickets.actorId, actorId)).limit(20);
      if (existing.length + command.count > 20) return json({ error: 'Too many active uploads' }, 429);
      const expiry = new Date(Date.now() + 5 * 60 * 1000);
      const tickets = Array.from({ length: command.count }, () => ({ id: crypto.randomUUID(), actorId, expiresAt: expiry }));
      await tx.insert(uploadTickets).values(tickets);
      return json({ tickets: tickets.map(({ id }) => id), maxBytes: imageLimit() });
    }
    if (command.action === 'replace') {
      if (command.id === command.replacementId) return json({ error: 'Select another image' }, 400);
      await tx.execute(sql`select id from media where id in (${command.id}, ${command.replacementId}) order by id for update`);
      const [previous] = await tx.select({ url: media.url }).from(media).where(eq(media.id, command.id));
      const [replacement] = await tx.select({ id: media.id, url: media.url }).from(media).where(and(eq(media.id, command.replacementId), ne(media.id, command.id)));
      if (!replacement || !previous) return json({ error: 'Replacement image was not found' }, 404);
      await tx.update(productImages).set({ mediaId: replacement.id }).where(eq(productImages.mediaId, command.id));
      await tx.update(categories).set({ imageId: replacement.id }).where(eq(categories.imageId, command.id));
      await tx.update(brands).set({ logoId: replacement.id }).where(eq(brands.logoId, command.id));
      await tx.update(banners).set({ imageId: replacement.id }).where(eq(banners.imageId, command.id));
      await tx.update(settings).set({ value: sql`jsonb_strip_nulls(jsonb_build_object(
        'en', case when value ->> 'en' = ${previous.url} then ${replacement.url} else value ->> 'en' end,
        'ja', case when value ->> 'ja' = ${previous.url} then ${replacement.url} else value ->> 'ja' end))` })
        .where(sql`key in ('logo','favicon') and (value ->> 'en' = ${previous.url} or value ->> 'ja' = ${previous.url})`);
      await tx.update(mediaSources).set({ mediaId: replacement.id }).where(eq(mediaSources.mediaId, command.id));
    } else {
      const [asset] = await tx.select().from(media).where(eq(media.id, command.id)).for('update');
      if (!asset) return json({ error: 'Image was not found' }, 404);
      const dependencies = await tx.execute(sql`select 1 where
        exists (select 1 from product_images where media_id = ${asset.id})
        or exists (select 1 from categories where image_id = ${asset.id})
        or exists (select 1 from brands where logo_id = ${asset.id})
        or exists (select 1 from banners where image_id = ${asset.id})
        or exists (select 1 from media_sources where media_id = ${asset.id})
        or exists (select 1 from company_settings where key in ('logo','favicon') and
          (value ->> 'en' = ${asset.url} or value ->> 'ja' = ${asset.url}))`);
      if (dependencies.rows.length > 0) return json({ error: 'Replace or detach this image before deleting it' }, 409);
      if (asset.sourcePath) return json({ error: 'Imported source images are retained' }, 409);
      if (asset.providerFileId) await deleteImage(asset.providerFileId);
      await tx.delete(media).where(eq(media.id, command.id));
    }
    await tx.insert(audit).values({ id: crypto.randomUUID(), actorId, action: command.action, target: 'media', targetId: command.id });
    return json({ ok: true });
  }));
}
