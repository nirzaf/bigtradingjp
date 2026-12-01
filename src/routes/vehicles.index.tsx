import { createFileRoute, Link } from '@tanstack/react-router';
import { getCatalogPage } from '../server/catalog';
import VehiclesPage from '../pages/VehiclesPage';
import { pageHead } from '../utils/siteMetadata';
import { validateVehicleSearch } from '../utils/vehicleSearch';
import { useLanguage } from '../contexts/LanguageContext';

export const Route = createFileRoute('/vehicles/')({
  validateSearch: validateVehicleSearch,
  loaderDeps: ({ search }) => ({ category: search.category, page: search.page ?? 1 }),
  loader: ({ context, deps }) => getCatalogPage({ data: { language: context.language, ...deps } }),
  head: () => pageHead('/vehicles', 'Vehicles | BIG TRADING'),
  component: CatalogRoute,
});

function CatalogRoute() {
  const { vehicles, hasNext } = Route.useLoaderData();
  const { page = 1, category } = Route.useSearch();
  const { language } = useLanguage();
  return <>
    <VehiclesPage vehicles={vehicles} />
    {(page > 1 || hasNext) && <nav className="flex justify-center gap-4 p-5" aria-label={language === 'ja' ? 'ページ' : 'Catalog pages'}>
      {page > 1 && <Link to="/vehicles" search={{ category, page: page > 2 ? page - 1 : undefined }} className="btn btn-secondary">
        {language === 'ja' ? '前へ' : 'Previous'}
      </Link>}
      {hasNext && <Link to="/vehicles" search={{ category, page: page + 1 }} className="btn btn-primary">
        {language === 'ja' ? '次へ' : 'Next'}
      </Link>}
    </nav>}
  </>;
}
