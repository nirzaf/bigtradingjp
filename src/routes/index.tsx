import { getCatalogPage, getCategoryGallery } from '../server/catalog';
import { createFileRoute } from '@tanstack/react-router';
import { getHomeBanners } from '../server/site';
import HomePage from '../pages/HomePage';
import { hasCoverPhoto } from '../components/home/homeMedia';
import { pageHead, siteOrigin } from '../utils/siteMetadata';
import { validateVehicleSearch } from '../utils/vehicleSearch';

export const Route = createFileRoute('/')({
  validateSearch: validateVehicleSearch,
  loaderDeps: ({ search }) => ({ category: search.category }),
  loader: async ({ context, deps }) => {
    const [{ vehicles }, categories, banners] = await Promise.all([
      getCatalogPage({ data: { language: context.language, category: deps.category, page: 1 } }),
      getCategoryGallery({ data: context.language }),
      getHomeBanners(),
    ]);
    const featured = vehicles.slice(0, 6);
    const fallbackVehicle = featured.some(hasCoverPhoto) ? undefined : vehicles.slice(6).find(hasCoverPhoto);
    return { vehicles: featured, categories, banners, fallbackVehicle };
  },
  head: ({ match }) => {
    const japanese = match.context.language === 'ja';
    const title = japanese ? 'BIG TRADING - 高品質な車両・機械輸出' : 'BIG TRADING - Quality Vehicle & Machinery Exports';
    const description = japanese
      ? '高品質の日本車、建設機械、スペアパーツの主要輸出業者。世界中への配送サービスを提供。'
      : 'Leading exporter of high-quality Japanese vehicles, construction machinery, and spare parts with worldwide shipping.';
    const metadata = pageHead('/', title, description);
    const keywords = japanese
      ? '車両輸出, 日本車, 建設機械, 三菱, トヨタ, コマツ, キャタピラー, スペアパーツ, 中古車'
      : 'vehicle export, Japanese cars, construction machinery, Mitsubishi, Toyota, Komatsu, Caterpillar, spare parts, used vehicles';

    return {
      ...metadata,
      meta: [
        ...metadata.meta,
        { name: 'keywords', content: keywords },
        { property: 'og:locale', content: japanese ? 'ja_JP' : 'en_US' },
      ],
      scripts: [
        {
          type: 'application/ld+json',
          children: JSON.stringify({
            '@context': 'https://schema.org',
            '@type': 'Organization',
            name: 'BIG TRADING CO., LTD.',
            url: siteOrigin,
            logo: `${siteOrigin}/images/logo.png`,
            description,
            sameAs: ['https://www.instagram.com/bigjapan_jdm/'],
          }),
        },
        {
          type: 'application/ld+json',
          children: JSON.stringify({
            '@context': 'https://schema.org',
            '@type': 'WebSite',
            name: 'BIG TRADING CO., LTD.',
            url: siteOrigin,
          }),
        },
      ],
    };
  },
  component: HomeRoute,
});

function HomeRoute() {
  return <HomePage {...Route.useLoaderData()} />;
}
