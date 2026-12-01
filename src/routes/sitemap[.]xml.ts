import { createFileRoute } from '@tanstack/react-router';
import { asc, eq } from 'drizzle-orm';
import { products } from '../db/schema';
import { catalogDatabase } from '../server/catalog.server';
import { siteOrigin } from '../utils/siteMetadata';

const publicPaths = ['/', '/about', '/company-info', '/contact', '/vehicles', '/terms-of-service', '/privacy-policy'];
const escapeXml = (value: string) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export const Route = createFileRoute('/sitemap.xml')({
  server: { handlers: {
    GET: async () => {
      const rows = await catalogDatabase().select({ id: products.id }).from(products)
        .where(eq(products.publication, 'published')).orderBy(asc(products.id)).limit(5000);
      const paths = [...publicPaths, ...rows.map(({ id }) => '/vehicles/' + encodeURIComponent(id))];
      const xml = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
        paths.map((path) => '<url><loc>' + escapeXml(new URL(path, siteOrigin).href) + '</loc></url>').join('') + '</urlset>';
      return new Response(xml, { headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=300' } });
    },
  } },
});
