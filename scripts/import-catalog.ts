import { and, eq, inArray, or, sql } from 'drizzle-orm';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseTargetError, openScriptDatabase } from '../src/db/database.server';
import { lockMedia, requireActiveImages } from '../src/server/media-operations.server';
import { brands, categories, content, media, mediaSources, productImages, products, settings } from '../src/db/schema';
import { categories as originalCategories } from '../src/data/categories';
import { vehicles } from '../src/data/vehicles';
import { initialBusinessCopy, translate } from '../src/contexts/LanguageContext';

import { businessDefaults } from '../src/utils/business';

const slug = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const descriptionKeys = [
  'vehicles.lancer.description', 'vehicles.allion.description', 'vehicles.komatsu.wa70.description',
  'vehicles.caterpillar.320gc.description', 'vehicles.komatsu.d51px.description', 'vehicles.caterpillar.140m.description',
];
const paths = new Set([
  ...originalCategories.map(({ image }) => image),
  ...vehicles.flatMap(({ images }) => [images.main, ...images.gallery]),
]);
const mediaId = (path: string) => createHash('sha256').update(path).digest('hex');
async function importCatalog() {
  const missing = [...paths].filter((path) => !existsSync(join('public', path)));
  if (missing.length) throw new DatabaseTargetError('Missing catalog media\n' + missing.join('\n'));
  const connection = await openScriptDatabase();
  try {
    const results = await connection.db.transaction(async (db) => {
      const legacyReferences = new Map(vehicles.map((vehicle) => ['legacy-' + vehicle.id, vehicle.id]));
      const existing = await db.select({ id: products.id, reference: products.reference }).from(products).where(or(
        inArray(products.id, vehicles.map(({ id }) => id)), inArray(products.reference, [...legacyReferences.keys()]),
      ));
      const collisions = existing.filter(({ id, reference }) => legacyReferences.has(reference) && legacyReferences.get(reference) !== id);
      if (collisions.length) throw new DatabaseTargetError('Conflicting product references (' + collisions.length + ')\n' +
        collisions.map(({ reference }) => reference).join('\n'));
      const aliasRows = await db.select().from(mediaSources).where(inArray(mediaSources.path, [...paths]));
      const aliases = new Map(aliasRows.map(({ path, mediaId }) => [path, mediaId]));
      const wanted = (path: string) => aliases.get(path) ?? mediaId(path);
      const existingCategories = new Set((await db.select({ id: categories.id }).from(categories)
        .where(inArray(categories.id, originalCategories.map(({ id }) => id)))).map(({ id }) => id));
      const existingProducts = new Set(existing.map(({ id }) => id));
      const wantedPaths = new Set([
        ...originalCategories.filter(({ id }) => !existingCategories.has(id)).map(({ image }) => image),
        ...vehicles.filter(({ id }) => !existingProducts.has(id)).flatMap(({ images }) => [images.main, ...images.gallery]),
      ]);
      for (const url of [...wantedPaths].sort()) {
        if (aliases.has(url)) continue;
        await db.insert(media).values({ id: mediaId(url), url, fileName: url.split('/').at(-1) ?? url }).onConflictDoNothing();
      }
      const imageIds = [...wantedPaths].map(wanted);
      requireActiveImages(await lockMedia(db, imageIds), imageIds);
      if (wantedPaths.size) {
        const fresh = new Map((await db.select().from(mediaSources).where(inArray(mediaSources.path, [...wantedPaths])))
          .map(({ path, mediaId }) => [path, mediaId]));
        if ([...wantedPaths].some((path) => fresh.get(path) !== aliases.get(path))) {
          throw new DatabaseTargetError('A media alias changed during the catalog import. Review it and retry.');
        }
      }
      for (const [sortOrder, category] of originalCategories.entries()) {
        if (existingCategories.has(category.id)) continue;
        await db.insert(categories).values({
          id: category.id, slug: slug(category.name), filter: category.filter, sortOrder,
          name: { en: category.name, ja: translate('ja', category.translationKey) }, imageId: wanted(category.image),
        }).onConflictDoNothing();
      }
      await db.insert(settings).values(Object.entries(businessDefaults).map(([key, value]) => ({ key, value }))).onConflictDoNothing();
      await db.insert(content).values(initialBusinessCopy()).onConflictDoNothing();
      let inserted = 0;
      let changed = 0;
      for (const vehicle of vehicles) {
        const brandId = slug(vehicle.make);
        await db.insert(brands).values({ id: brandId, name: vehicle.make }).onConflictDoNothing();
        const category = originalCategories.find(({ filter }) => filter === vehicle.bodyType);
        const vehicleCategory = ['Sedan', 'SUV', 'Coupe', 'Convertible', 'Van', 'Hatchback'].includes(vehicle.bodyType);
        const descriptionKey = descriptionKeys[Number(vehicle.id) - 1];
        const ja = descriptionKey ? translate('ja', descriptionKey) : undefined;
        const description = { en: vehicle.description, ...(ja && ja !== descriptionKey ? { ja } : {}) };
        const [product] = existingProducts.has(vehicle.id) ? [] : await db.insert(products).values({
          id: vehicle.id, reference: 'legacy-' + vehicle.id, categoryId: category?.id ?? (vehicleCategory ? '2' : null),
          brandId, title: { en: vehicle.make + ' ' + vehicle.model }, description,
          make: vehicle.make, model: vehicle.model, year: vehicle.year, mileageKm: vehicleCategory ? vehicle.mileage : null,
          transmission: vehicle.transmission, fuelType: vehicle.fuelType, color: vehicle.color, bodyType: vehicle.bodyType,
          specifications: { ...vehicle.specs, ...(vehicleCategory ? {} : { legacyMeterReading: String(vehicle.mileage) }) },
          features: vehicle.features.map((en) => ({ en })), publication: 'published',
          stock: vehicle.sold ? 'sold' : 'unknown', previouslyTraded: true,
        }).onConflictDoNothing({ target: products.id }).returning({ id: products.id });
        if (!product) {
          if ('ja' in description) changed += (await db.update(products).set({ description, revision: sql`${products.revision} + 1`, updatedAt: new Date() }).where(and(
            eq(products.id, vehicle.id),
            eq(products.reference, 'legacy-' + vehicle.id),
            sql`${products.updatedAt} = ${products.createdAt} and ${products.description} = ${JSON.stringify({ en: vehicle.description })}::jsonb`,
          )).returning({ id: products.id })).length;
          continue;
        }
        inserted++;
        await db.insert(productImages).values([vehicle.images.main, ...vehicle.images.gallery].map((url, position) => ({
          productId: vehicle.id, position, mediaId: wanted(url),
        })));
      }
      return { inserted, changed, skipped: vehicles.length - inserted - changed, conflicting: 0 };
    });
    console.log({ ...results, sourceProducts: vehicles.length, sourceCategories: originalCategories.length, sourceImages: paths.size });
  } finally {
    await connection.close();
  }
}

try { await importCatalog(); }
catch (failure) {
  console.error(failure instanceof DatabaseTargetError ? failure.message : 'Catalog import failed. The transaction was rolled back.');
  process.exitCode = 1;
}
