import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { basename, extname, join } from 'node:path';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import { findImageFile, imagekit, verifyImage } from '../src/server/imagekit.server';
import { DatabaseTargetError, openScriptDatabase } from '../src/db/database.server';
import { banners, brands, categories, media, mediaSources, productImages, products } from '../src/db/schema';
import { lockMedia, requireActiveImages } from '../src/server/media-operations.server';

const supported = new Map([['.jpg', 'image/jpeg'], ['.jpeg', 'image/jpeg'], ['.png', 'image/png'], ['.webp', 'image/webp']]);
const fingerprint = (data: Buffer | string) => createHash('sha256').update(data).digest('hex');
const maxBytes = 25 * 1024 * 1024;

async function scan(dir: string): Promise<string[]> {
  const files: string[] = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) files.push(...await scan(path));
    else if (supported.has(extname(path).toLowerCase())) files.push(path);
  }
  return files.sort();
}

async function importRepositoryImages() {
  const mode = process.env.BTJ_IMAGE_IMPORT_MODE ?? 'apply';
  if (mode !== 'report' && mode !== 'apply') throw new DatabaseTargetError('Set BTJ_IMAGE_IMPORT_MODE to report or apply.');
  const connection = await openScriptDatabase();
  try {
    const configuredFolder = process.env.BTJ_IMAGEKIT_REPOSITORY_FOLDER;
    const folder = configuredFolder ?? (connection.target === 'production' ? '/bigtradingjp/repository' : undefined);
    if (folder && (!/^\/[a-zA-Z0-9/_-]+$/.test(folder) || folder.endsWith('/'))) {
      throw new DatabaseTargetError('Provide a valid ImageKit repository folder.');
    }
    if (mode === 'apply' && connection.target === 'isolated' && !folder?.startsWith('/bigtradingjp-test/')) {
      throw new DatabaseTargetError('Provide a dedicated ImageKit folder under /bigtradingjp-test/ for isolated imports.');
    }
    const groups = new Map<string, string[]>();
    for (const path of await scan('public')) {
      const hash = fingerprint(await readFile(path));
      const group = groups.get(hash) ?? [];
      group.push(path);
      groups.set(hash, group);
    }
    const entries = [...groups];
    const pending = { completed: 0, reused: 0, uploaded: 0, reconciled: 0, alreadyMapped: 0, needsMapping: 0, needsProvider: 0, providerUnverified: 0, unresolved: 0 };
    const providerConfigured = !!process.env.IMAGEKIT_PRIVATE_KEY;
    if (mode === 'apply' && !providerConfigured) throw new DatabaseTargetError('Set the ImageKit key for the verified target account.');

    async function importGroup([hash, files]: [string, string[]]) {
      const paths = files.map((file) => file.slice('public'.length));
      const aliases = await connection.db.select({ path: mediaSources.path, state: media.lifecycle }).from(mediaSources)
        .innerJoin(media, eq(media.id, mediaSources.mediaId)).where(inArray(mediaSources.path, paths));
      if (aliases.some(({ state }) => state !== 'active')) throw new Error('Mapped image needs recovery');
      if (paths.length === aliases.length) { pending.alreadyMapped++; return; }
      if (!folder || !providerConfigured) { pending.providerUnverified++; return; }
      const first = files[0];
      const mime = supported.get(extname(first).toLowerCase());
      const suffix = mime === 'image/jpeg' ? '.jpg' : extname(first).toLowerCase();
      const name = hash + suffix;
      const remotePath = folder + '/' + name;
      const bytes = await readFile(first);
      if (!bytes.length || bytes.length > maxBytes || fingerprint(bytes) !== hash) throw new Error('Repository bytes changed or exceed the limit');
      let fileId = await findImageFile(remotePath);
      if (fileId) pending.reused++;
      if (mode === 'report') {
        if (fileId) {
          await verifyImage(fileId, remotePath, maxBytes, bytes.length);
          pending.needsMapping++;
        } else pending.needsProvider++;
        return;
      }
      if (!fileId) {
        try {
          const uploaded = await imagekit().files.upload({
            file: new File([bytes], name, { type: mime }), fileName: name, folder, useUniqueFileName: false,
            overwriteFile: false, tags: ['bigtradingjp-repository'],
          });
          fileId = uploaded.fileId ?? null;
          if (fileId) pending.uploaded++;
        } catch {
          // The provider may have stored the file before the request failed.
        }
        if (!fileId) {
          fileId = await findImageFile(remotePath);
          if (!fileId) throw new Error('Provider result is unresolved');
          pending.reconciled++;
        }
      }
      const verified = await verifyImage(fileId, remotePath, maxBytes, bytes.length);
      const intended = 'repository-' + hash;
      await connection.db.transaction(async (tx) => {
        const [created] = await tx.insert(media).values({
          id: intended, ...verified, fileName: basename(first), sourcePath: paths[0],
        }).onConflictDoNothing().returning({ id: media.id });
        const id = created?.id ?? (await tx.select({ id: media.id }).from(media).where(and(
          eq(media.providerFileId, verified.providerFileId), eq(media.url, verified.url),
        )))[0]?.id;
        if (!id) throw new Error('Verified provider asset could not be linked');
        const locked = await lockMedia(tx, [id, ...paths.map(fingerprint)]);
        requireActiveImages(locked, [id]);
        const linked = await tx.insert(mediaSources).values(paths.map((path) => ({ path, mediaId: id })))
          .onConflictDoNothing().returning({ path: mediaSources.path });
        const originals = linked.map(({ path }) => fingerprint(path)).filter((source) => source !== id);
        if (!originals.length) return;
        const productIds = (await tx.selectDistinct({ id: productImages.productId }).from(productImages)
          .where(inArray(productImages.mediaId, originals))).map(({ id }) => id);
        if (productIds.length) {
          await tx.select({ id: products.id }).from(products).where(inArray(products.id, productIds)).orderBy(asc(products.id)).for('update');
          // Retain repeated legacy positions for a single identity. Distinct photos must stay distinct.
          const conflicts = await tx.select({ id: productImages.productId }).from(productImages)
            .where(and(inArray(productImages.productId, productIds), inArray(productImages.mediaId, [id, ...originals])))
            .groupBy(productImages.productId).having(sql`count(distinct ${productImages.mediaId}) > 1`);
          if (conflicts.length) throw new Error('Distinct photos would be merged in a gallery');
        }
        const categoryIds = await tx.select({ id: categories.id }).from(categories)
          .where(inArray(categories.imageId, originals)).orderBy(asc(categories.id)).for('update');
        const brandIds = await tx.select({ id: brands.id }).from(brands)
          .where(inArray(brands.logoId, originals)).orderBy(asc(brands.id)).for('update');
        const bannerIds = await tx.select({ id: banners.id }).from(banners)
          .where(inArray(banners.imageId, originals)).orderBy(asc(banners.id)).for('update');
        const updatedAt = new Date();
        if (productIds.length) {
          await tx.update(productImages).set({ mediaId: id }).where(inArray(productImages.mediaId, originals));
          await tx.update(products).set({ revision: sql`${products.revision} + 1`, updatedAt }).where(inArray(products.id, productIds));
        }
        if (categoryIds.length) await tx.update(categories).set({ imageId: id, revision: sql`${categories.revision} + 1`, updatedAt })
          .where(inArray(categories.id, categoryIds.map((row) => row.id)));
        if (brandIds.length) await tx.update(brands).set({ logoId: id, revision: sql`${brands.revision} + 1`, updatedAt })
          .where(inArray(brands.id, brandIds.map((row) => row.id)));
        if (bannerIds.length) await tx.update(banners).set({ imageId: id, revision: sql`${banners.revision} + 1`, updatedAt })
          .where(inArray(banners.id, bannerIds.map((row) => row.id)));
      });
      pending.completed++;
    }

    for (let offset = 0; offset < entries.length; offset += 3) {
      const batch = entries.slice(offset, offset + 3);
      const outcomes = await Promise.allSettled(batch.map(importGroup));
      outcomes.forEach((result, index) => {
        if (result.status === 'fulfilled') return;
        pending.unresolved++;
        // Only repository paths and content hashes identify a group in operator output.
        const [digest, files] = batch[index];
        console.error('Unresolved image group', { digest, files });
      });
    }
    console.log({ mode, target: connection.target, ...pending, uniqueImages: groups.size, repositoryPaths: entries.reduce((total, [, files]) => total + files.length, 0) });
    if (pending.unresolved) process.exitCode = 1;
  } finally {
    await connection.close();
  }
}

try { await importRepositoryImages(); }
catch (failure) {
  console.error(failure instanceof DatabaseTargetError ? failure.message : 'ImageKit import failed. Run report mode and review the affected image groups.');
  process.exitCode = 1;
}
