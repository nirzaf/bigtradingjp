import { createServerFn } from '@tanstack/react-start';
import { asc, eq, inArray, isNotNull } from 'drizzle-orm';
import { banners, content, media, mediaSources, settings } from '../db/schema';
import { catalogDatabase } from './catalog.server';
import { businessDefaults, editableContent } from '../utils/business';

export const getSite = createServerFn().handler(async () => {
  const db = catalogDatabase();
  const [values, copy, assets] = await Promise.all([
    db.select().from(settings).where(inArray(settings.key, Object.keys(businessDefaults))),
    db.select({ key: content.key, published: content.published }).from(content).where(isNotNull(content.published)).limit(400),
    db.select({ path: mediaSources.path, url: media.url }).from(mediaSources)
      .innerJoin(media, eq(mediaSources.mediaId, media.id)).where(inArray(mediaSources.path, ['/images/logo.png'])),
  ]);
  return {
    settings: Object.fromEntries(values.map(({ key, value }) => [key, value])),
    content: Object.fromEntries(copy.filter((item) => editableContent(item.key)).map(({ key, published }) => [key, published])),
    aliases: Object.fromEntries(assets.map(({ path, url }) => [path, url])),
  };
});

export const getHomeBanners = createServerFn().handler(() => catalogDatabase()
  .select({ id: banners.id, title: banners.title, href: banners.href, url: media.url }).from(banners)
  .innerJoin(media, eq(banners.imageId, media.id)).where(eq(banners.publication, 'published'))
  .orderBy(asc(banners.sortOrder)).limit(12));
