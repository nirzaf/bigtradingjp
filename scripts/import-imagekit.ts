import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { basename, extname, join } from 'node:path';
import { eq } from 'drizzle-orm';
import { imagekit, verifyImage } from '../src/server/imagekit.server';
import { openDatabase } from '../src/db/database.server';
import { banners, brands, categories, media, mediaSources, productImages } from '../src/db/schema';

const folder = '/bigtradingjp/repository';
const supported = new Map([['.jpg','image/jpeg'],['.jpeg','image/jpeg'],['.png','image/png'],['.webp','image/webp']]);
const fingerprint = (data: Buffer | string) => createHash('sha256').update(data).digest('hex');

async function scan(dir: string): Promise<string[]> {
  const files: string[] = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) files.push(...await scan(path));
    else if (supported.has(extname(path).toLowerCase())) files.push(path);
  }
  return files.sort();
}

const groups = new Map<string, string[]>();
for (const file of await scan('public')) {
  const hash = fingerprint(await readFile(file));
  const group = groups.get(hash) ?? [];
  group.push(file);
  groups.set(hash, group);
}

const connection = openDatabase(process.env.DATABASE_URL_DIRECT);
try {
  const existing = new Map<string, string>();
  const client = imagekit();
  for (let skip = 0; ; skip += 100) {
    const page = await client.assets.list({ path: folder, type: 'file', limit: 100, skip });
    for (const asset of page) {
      if ('fileId' in asset && asset.fileId && asset.filePath) existing.set(asset.filePath, asset.fileId);
    }
    if (page.length < 100) break;
  }
  let uploaded = 0;
  let reused = 0;
  const entries = [...groups.entries()];
  async function importGroup(entry: [string, string[]]) {
    const [hash, files] = entry;
    const first = files[0];
    const mimeType = supported.get(extname(first).toLowerCase());
    const ext = mimeType === 'image/jpeg' ? '.jpg' : extname(first).toLowerCase();
    const name = hash + ext;
    const remotePath = folder + '/' + name;
    let fileId = existing.get(remotePath);
    if (!fileId) {
      const result = await client.files.upload({
        file: new File([await readFile(first)], name, { type: mimeType }),
        fileName: name, folder, useUniqueFileName: false, overwriteFile: false, tags: ['bigtradingjp-repository'],
      });
      fileId = result.fileId;
      if (!fileId) throw new Error('ImageKit did not return an ID for ' + first);
      uploaded++;
    } else {
      reused++;
    }
    const details = await verifyImage(fileId, remotePath, 25 * 1024 * 1024);
    await connection.db.transaction(async (tx) => {
      const [stored] = await tx.insert(media).values({
        id: 'repository-' + hash, ...details, fileName: basename(first), sourcePath: first.slice('public'.length),
      }).onConflictDoNothing().returning({ id: media.id });
      const id = stored?.id ?? (await tx.select({ id: media.id }).from(media).where(eq(media.providerFileId, details.providerFileId)))[0]?.id;
      if (!id) throw new Error('Image could not be reconciled: ' + first);
      for (const file of files) {
        const path = file.slice('public'.length);
        const [alias] = await tx.insert(mediaSources).values({ path, mediaId: id }).onConflictDoNothing().returning();
        if (!alias) continue;
        const oldId = fingerprint(path);
        await tx.update(productImages).set({ mediaId: id }).where(eq(productImages.mediaId, oldId));
        await tx.update(categories).set({ imageId: id }).where(eq(categories.imageId, oldId));
        await tx.update(brands).set({ logoId: id }).where(eq(brands.logoId, oldId));
        await tx.update(banners).set({ imageId: id }).where(eq(banners.imageId, oldId));
      }
    });
  }
  for (let offset = 0; offset < entries.length; offset += 3) {
    await Promise.all(entries.slice(offset, offset + 3).map(importGroup));
  }
  console.log({ uploaded, reused, uniqueImages: groups.size, repositoryPaths: entries.reduce((total, [, files]) => total + files.length, 0) });
} finally {
  await connection.close();
}
