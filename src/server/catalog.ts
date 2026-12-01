import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { readCatalog, readCategories } from './catalog.server';

const language = z.enum(['en', 'ja']);
export const getCatalog = createServerFn().validator(language).handler(({ data }) => readCatalog(data));
export const getCatalogPage = createServerFn().validator(z.object({
  language, category: z.string().max(100).optional(), page: z.number().int().min(1).max(1000),
})).handler(async ({ data }) => {
  const rows = await readCatalog(data.language, undefined, false, { category: data.category, offset: (data.page - 1) * 24 });
  return { vehicles: rows.slice(0, 24), hasNext: rows.length > 24 };
});
export const getCategoryGallery = createServerFn().validator(language).handler(({ data }) => readCategories(data));
export const getProduct = createServerFn().validator(z.object({ language, id: z.string().max(100) }))
  .handler(async ({ data }) => (await readCatalog(data.language, data.id))[0] ?? null);

export const previewProduct = createServerFn().validator(z.object({ language, id: z.string().max(100) }))
  .handler(async ({ data }) => {
    const { getRequest, setResponseHeader } = await import('@tanstack/react-start/server');
    const { staffSession } = await import('./auth.server');
    setResponseHeader('Cache-Control', 'private, no-store');
    if (!await staffSession(getRequest().headers)) return null;
    return (await readCatalog(data.language, data.id, true))[0] ?? null;
  });
