import type { FormEvent } from 'react';
import { Link, useNavigate, useSearch } from '@tanstack/react-router';
import { SearchX } from 'lucide-react';
import { useInView } from 'react-intersection-observer';
import VehicleCard from '../vehicles/VehicleCard';
import { useLanguage } from '../../contexts/LanguageContext';
import SectionHeader, { ActionArrow } from './SectionHeader';
import type { ShowcaseVehicle } from './homeMedia';

const filters = [
  ['all', 'vehicles.allVehicles'], ['Sedan', 'vehicles.sedans'], ['Construction', 'vehicles.construction'],
  ['Excavator', 'vehicles.excavators'], ['Bulldozer', 'vehicles.bulldozers'], ['Diesel', 'vehicles.diesel'],
] as const;

export default function VehicleGallery({ vehicles, showInventoryLink = false }: { vehicles: ShowcaseVehicle[]; showInventoryLink?: boolean }) {
  const { t } = useLanguage();
  const navigate = useNavigate();
  const { ref, inView } = useInView({ triggerOnce: true, rootMargin: '200px', fallbackInView: true, skip: !showInventoryLink });
  const to = showInventoryLink ? '/' : '/vehicles';
  const activeFilter = useSearch({ strict: false, select: (search) => search.category }) || 'all';
  const category = activeFilter === 'all' ? undefined : activeFilter;
  const cards = showInventoryLink ? vehicles.slice(0, 6) : vehicles;
  const formAction = to + '#vehicle-gallery';

  function filterVehicles(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    const value = submitter instanceof HTMLButtonElement ? submitter.value : 'all';
    void navigate({ to, search: { category: value === 'all' ? undefined : value }, resetScroll: false });
  }

  return (
    <section id="vehicle-gallery" aria-labelledby="vehicle-gallery-title" className="home-section scroll-mt-24 bg-brand-white">
      <div className="container-custom">
        {showInventoryLink ? <SectionHeader id="vehicle-gallery-title" eyebrow={t('home.featured.eyebrow')} title={t('home.featured.title')}
          className="mb-10 md:mb-14"
          action={<Link to="/vehicles" search={{ category }} className="group site-tertiary site-focus hidden shrink-0 md:inline-flex">
            {t('home.featured.all')} <ActionArrow />
          </Link>}
        /> : <div className="mb-10 md:mb-14">
          <h1 id="vehicle-gallery-title" className="home-heading text-brand-ink">{t('vehicles.previousExports')}</h1>
          <p className="home-lead mt-4 text-secondary-600">{t('vehicles.previousExportsDesc')}</p>
        </div>}
        <form aria-label={t('home.featured.filters')} action={formAction} onSubmit={filterVehicles}
          className="mb-8 flex snap-x gap-2 overflow-x-auto px-1 py-2">
          {filters.map(([value, key]) => (
            <button key={value} type="submit" name={value === 'all' ? undefined : 'category'} value={value}
              aria-pressed={activeFilter === value}
              className={'site-focus h-11 min-w-11 shrink-0 snap-start rounded-full border px-4 text-sm font-semibold ' +
                (activeFilter === value ? 'border-brand-ink bg-brand-ink text-brand-white'
                  : 'border-secondary-500 bg-brand-white text-secondary-800 hover:bg-brand-ivory')}>
              {t(key)}
            </button>
          ))}
        </form>
        {cards.length ? <ul ref={ref} className="grid gap-6 md:grid-cols-2 lg:grid-cols-3 lg:gap-8">
          {cards.map((vehicle, index) => (
            <li key={vehicle.id} className="min-w-0">
              <VehicleCard vehicle={vehicle} priority={!showInventoryLink && index === 0} defer={showInventoryLink && !inView} />
            </li>
          ))}
        </ul> : <div className="rounded-xl border border-secondary-200 bg-brand-ivory p-6">
          <div role="status" className="flex items-start gap-4 text-secondary-900">
            <SearchX aria-hidden="true" className="size-6 shrink-0 text-brand-blueSoft" />
            <p className="home-prose">{t('home.featured.empty')}</p>
          </div>
          {activeFilter !== 'all' && <form action={formAction} onSubmit={filterVehicles}>
            <button type="submit" value="all" className="site-button site-secondary site-focus mt-4">{t('home.featured.showAll')}</button>
          </form>}
        </div>}
        {showInventoryLink && <Link to="/vehicles" search={{ category }} className="group site-tertiary site-focus mt-8 md:hidden">
          {t('home.featured.all')} <ActionArrow />
        </Link>}
      </div>
    </section>
  );
}
