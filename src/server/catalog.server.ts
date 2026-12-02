import { and, asc, eq, inArray, or, sql } from 'drizzle-orm';
import { neon } from '@neondatabase/serverless';
import { drizzle } from 'drizzle-orm/neon-http';
import { categories, media, productImages, products } from '../db/schema';
import type { Language } from '../contexts/LanguageContext';
import type { Vehicle } from '../types/vehicle';

export type PublicVehicle = Omit<Vehicle, 'price' | 'mileage' | 'year' | 'transmission' | 'fuelType' | 'bodyType'> & {
  stock: typeof products.$inferSelect.stock;
  specifications: Record<string, string>;
  mileage: number | null;
  operatingHours?: number | null;
  year: number | null;
  transmission: string;
  fuelType: string;
  bodyType: string;
  title?: string;
  categoryFilter?: string | null;
  imageAlt?: string[];
  seoTitle?: string;
  seoDescription?: string;
};

export type PublicCategory = { id: string; name: string; filter: string; image: string };
export type PublicVehicleCard = Pick<PublicVehicle, 'id' | 'description' | 'year' | 'mileage' | 'operatingHours' | 'fuelType' | 'stock'> & {
  title: string;
  image: string;
  imageAlt: string;
};

export function catalogDatabase() {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required');
  return drizzle(neon(process.env.DATABASE_URL));
}

function categoryCondition(filter?: string) {
  const exact = filter ? or(eq(products.bodyType, filter), eq(products.fuelType, filter), eq(categories.filter, filter)) : undefined;
  return filter === 'vehicles' ? or(exact, inArray(products.bodyType, ['Sedan', 'SUV', 'Coupe', 'Convertible', 'Truck', 'Van']))
    : filter === 'machinery' ? or(exact, inArray(products.bodyType, ['Construction', 'Excavator', 'Bulldozer']))
    : !filter || filter === 'all' ? undefined : exact;
}

export async function readCatalogCards(language: Language, offset: number, category?: string): Promise<PublicVehicleCard[]> {
  const db = catalogDatabase();
  const page = db.select({
    id: products.id, title: products.title, description: products.description, make: products.make, model: products.model,
    year: products.year, mileage: products.mileageKm, operatingHours: products.operatingHours, fuelType: products.fuelType,
    stock: products.stock, createdAt: products.createdAt,
  }).from(products).leftJoin(categories, eq(products.categoryId, categories.id))
    .where(and(eq(products.publication, 'published'), categoryCondition(category)))
    .orderBy(asc(products.createdAt), asc(products.id)).limit(25).offset(offset).as('catalog_page');
  const cover = db.select({ url: media.url, alt: productImages.alt }).from(productImages)
    .innerJoin(media, eq(productImages.mediaId, media.id)).where(eq(productImages.productId, page.id))
    .orderBy(asc(productImages.position)).limit(1).as('catalog_cover');
  const rows = await db.select({
    id: page.id, title: page.title, description: page.description, make: page.make, model: page.model,
    year: page.year, mileage: page.mileage, operatingHours: page.operatingHours, fuelType: page.fuelType,
    stock: page.stock, image: cover.url, alt: cover.alt,
  }).from(page)
    .leftJoinLateral(cover, sql`true`).orderBy(asc(page.createdAt), asc(page.id));
  return rows.map((row) => ({
    id: row.id, title: row.title[language] || row.title.en || `${row.make ?? ''} ${row.model ?? ''}`,
    description: row.description?.[language] || row.description?.en || '',
    year: row.year, mileage: row.mileage, operatingHours: row.operatingHours, fuelType: row.fuelType ?? '', stock: row.stock,
    image: row.image ?? '/images/logo.png', imageAlt: row.alt?.[language] || row.alt?.en || '',
  }));
}

export async function readCatalog(language: Language, id?: string, draft = false) {
  const db = catalogDatabase();
  const rows = await db.select({
    id: products.id, title: products.title, description: products.description, make: products.make,
    model: products.model, year: products.year, mileage: products.mileageKm, operatingHours: products.operatingHours,
    transmission: products.transmission, fuelType: products.fuelType, color: products.color,
    bodyType: products.bodyType, specifications: products.specifications, features: products.features,
    seoTitle: products.seoTitle, seoDescription: products.seoDescription,
    stock: products.stock, categoryFilter: categories.filter,
  }).from(products).leftJoin(categories, eq(products.categoryId, categories.id))
    .where(and(draft ? undefined : eq(products.publication, 'published'), id === undefined ? undefined : eq(products.id, id)))
    .orderBy(asc(products.createdAt), asc(products.id)).limit(id === undefined ? 100 : 1);
  if (!rows.length) return [];
  const images = await db.select({ id: productImages.productId, url: media.url, alt: productImages.alt }).from(productImages)
    .innerJoin(media, eq(media.id, productImages.mediaId))
    .where(inArray(productImages.productId, rows.map((row) => row.id)))
    .orderBy(asc(productImages.position));
  const byProduct = new Map<string, typeof images>();
  for (const image of images) {
    const gallery = byProduct.get(image.id) ?? [];
    gallery.push(image);
    byProduct.set(image.id, gallery);
  }
  return rows.map((row): PublicVehicle => {
    const all = byProduct.get(row.id) ?? [];
    const [main, ...gallery] = all;
    const specifications = Object.fromEntries(Object.entries(row.specifications).filter(([key, value]) =>
      key !== 'legacyMeterReading' && key.trim() && typeof value === 'string' && value.trim()));
    return {
      id: row.id, title: row.title[language] || row.title.en, make: row.make ?? '', model: row.model ?? '',
      year: row.year, mileage: row.mileage, operatingHours: row.operatingHours, transmission: row.transmission ?? '',
      fuelType: row.fuelType ?? '', bodyType: row.bodyType ?? '', color: row.color ?? '',
      description: row.description?.[language] || row.description?.en || '',
      stock: row.stock, sold: row.stock === 'sold', categoryFilter: row.categoryFilter, specifications,
      features: row.features.map((item) => item[language] || item.en),
      images: { main: main?.url ?? '/images/logo.png', gallery: gallery.map(({ url }) => url) },
      imageAlt: all.map(({ alt }) => alt?.[language] || alt?.en || ''),
      seoTitle: row.seoTitle?.[language] || row.seoTitle?.en,
      seoDescription: row.seoDescription?.[language] || row.seoDescription?.en,
      specs: {
        engine: specifications.engine ?? '', power: specifications.power ?? '',
        acceleration: specifications.acceleration ?? '', topSpeed: specifications.topSpeed ?? '',
      },
    };
  });
}

export async function readCategories(language: Language): Promise<PublicCategory[]> {
  const rows = await catalogDatabase().select({
    id: categories.id, name: categories.name, filter: categories.filter, image: media.url,
  }).from(categories).leftJoin(media, eq(media.id, categories.imageId)).where(eq(categories.visible, true))
    .orderBy(asc(categories.sortOrder), asc(categories.id)).limit(100);
  return rows.map((row) => ({ ...row, name: row.name[language] || row.name.en, image: row.image ?? '/images/logo.png' }));
}
