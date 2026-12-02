import { createServerFn } from '@tanstack/react-start';
import { setResponseHeader } from '@tanstack/react-start/server';
import { asc, eq, inArray, isNotNull, sql } from 'drizzle-orm';
import { banners, content, media, mediaSources, settings, type Bilingual } from '../db/schema';
import { catalogDatabase } from './catalog.server';
import { businessDefaults, editableContent } from '../utils/business';

const logoPath = '/images/logo.png';

export const getSite = createServerFn().handler(async () => {
  const db = catalogDatabase();
  const [values, copy, assets] = await Promise.all([
    db.select().from(settings).where(inArray(settings.key, Object.keys(businessDefaults))),
    db.select({ key: content.key, published: content.published }).from(content).where(isNotNull(content.published)).limit(400),
    db.select({ path: mediaSources.path, url: media.url }).from(mediaSources)
      .innerJoin(media, eq(mediaSources.mediaId, media.id)).where(eq(mediaSources.path, logoPath)),
  ]);
  return {
    settings: Object.fromEntries(values.map(({ key, value }) => [key, value])),
    content: Object.fromEntries(copy.filter((item) => editableContent(item.key)).map(({ key, published }) => [key, published])),
    aliases: Object.fromEntries(assets.map(({ path, url }) => [path, url])),
  };
});

// The login page uses published branding, so this read does not require a staff session.
export const getAdminBranding = createServerFn().handler(async () => {
  setResponseHeader('Cache-Control', 'private, no-store');
  const { rows: [brand] } = await catalogDatabase().execute<{ logo: Bilingual | null; favicon: Bilingual | null; alias: string | null }>(sql`
    select
      (select ${settings.value} from ${settings} where ${settings.key} = 'logo') as logo,
      (select ${settings.value} from ${settings} where ${settings.key} = 'favicon') as favicon,
      (select ${media.url} from ${mediaSources} join ${media} on ${mediaSources.mediaId} = ${media.id}
        where ${mediaSources.path} = ${logoPath}) as alias
  `);
  const branding: Record<string, Bilingual> = {};
  if (brand.logo) branding.logo = brand.logo;
  if (brand.favicon) branding.favicon = brand.favicon;
  const aliases: Record<string, string> = brand.alias ? { [logoPath]: brand.alias } : {};
  return { settings: branding, aliases };
});

export const getHomeBanners = createServerFn().handler(() => catalogDatabase()
  .select({ id: banners.id, title: banners.title, href: banners.href, url: media.url }).from(banners)
  .innerJoin(media, eq(banners.imageId, media.id)).where(eq(banners.publication, 'published'))
  .orderBy(asc(banners.sortOrder)).limit(12));
