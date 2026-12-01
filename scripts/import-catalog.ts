import { and, eq, sql } from 'drizzle-orm';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { openDatabase } from '../src/db/database.server';
import { brands, categories, content, media, productImages, products, settings } from '../src/db/schema';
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
const missing = [...paths].filter((path) => !existsSync(join('public', path)));
if (missing.length) throw new Error('Missing catalog media:\n' + missing.join('\n'));
const mediaId = (path: string) => createHash('sha256').update(path).digest('hex');
const connection = openDatabase(process.env.DATABASE_URL_DIRECT);
try {
  const inserted = await connection.db.transaction(async (db) => {
    for (const url of paths) {
      await db.insert(media).values({ id: mediaId(url), url, fileName: url.split('/').at(-1) ?? url }).onConflictDoNothing();
    }
    for (const [sortOrder, category] of originalCategories.entries()) {
      await db.insert(categories).values({
        id: category.id, slug: slug(category.name), filter: category.filter, sortOrder,
        name: { en: category.name, ja: translate('ja', category.translationKey) }, imageId: mediaId(category.image),
      }).onConflictDoNothing();
    }
    await db.insert(settings).values(Object.entries(businessDefaults).map(([key, value]) => ({ key, value }))).onConflictDoNothing();
    await db.insert(content).values(initialBusinessCopy()).onConflictDoNothing();
    let count = 0;
    for (const vehicle of vehicles) {
      const brandId = slug(vehicle.make);
      await db.insert(brands).values({ id: brandId, name: vehicle.make }).onConflictDoNothing();
      const category = originalCategories.find(({ filter }) => filter === vehicle.bodyType);
      const vehicleCategory = ['Sedan', 'SUV', 'Coupe', 'Convertible', 'Van', 'Hatchback'].includes(vehicle.bodyType);
      const descriptionKey = descriptionKeys[Number(vehicle.id) - 1];
      const ja = descriptionKey ? translate('ja', descriptionKey) : undefined;
      const description = { en: vehicle.description, ...(ja && ja !== descriptionKey ? { ja } : {}) };
      const [product] = await db.insert(products).values({
        id: vehicle.id, reference: 'legacy-' + vehicle.id, categoryId: category?.id ?? (vehicleCategory ? '2' : null),
        brandId, title: { en: vehicle.make + ' ' + vehicle.model }, description,
        make: vehicle.make, model: vehicle.model, year: vehicle.year, mileageKm: vehicleCategory ? vehicle.mileage : null,
        transmission: vehicle.transmission, fuelType: vehicle.fuelType, color: vehicle.color, bodyType: vehicle.bodyType,
        specifications: { ...vehicle.specs, ...(vehicleCategory ? {} : { legacyMeterReading: String(vehicle.mileage) }) },
        features: vehicle.features.map((en) => ({ en })), publication: 'published',
        stock: vehicle.sold ? 'sold' : 'unknown', previouslyTraded: true,
      }).onConflictDoNothing({ target: products.id }).returning({ id: products.id });
      if (!product) {
        if ('ja' in description) await db.update(products).set({ description }).where(and(
          eq(products.id, vehicle.id),
          eq(products.reference, 'legacy-' + vehicle.id),
          sql`${products.updatedAt} = ${products.createdAt} and ${products.description} = ${JSON.stringify({ en: vehicle.description })}::jsonb`,
        ));
        continue;
      }
      count++;
      await db.insert(productImages).values([vehicle.images.main, ...vehicle.images.gallery].map((url, position) => ({
        productId: vehicle.id, position, mediaId: mediaId(url),
      })));
    }
    return count;
  });
  console.log({ sourceProducts: vehicles.length, insertedProducts: inserted, sourceCategories: originalCategories.length, sourceImages: paths.size });
} finally {
  await connection.close();
}
