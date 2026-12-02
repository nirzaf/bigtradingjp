import { Link } from '@tanstack/react-router';
import { useLanguage } from '../../contexts/LanguageContext';
import MediaImage from '../ui/MediaImage';
import { ActionArrow } from '../home/SectionHeader';
import { coverPhoto, formatNumber, homeRendition, photoAlt, vehicleName, type ShowcaseVehicle } from '../home/homeMedia';

const stockStyles = {
  available: 'bg-success-700 text-brand-white',
  sold: 'bg-secondary-700 text-brand-white',
  reserved: 'bg-brand-blue text-brand-white',
  unknown: 'bg-brand-white text-brand-ink',
};
const fuelKeys: Record<string, string> = {
  diesel: 'vehicles.diesel', petrol: 'home.featured.petrol', gasoline: 'home.featured.petrol',
  hybrid: 'home.featured.hybrid', electric: 'home.featured.electric',
};

export default function VehicleCard({ vehicle, priority = false, defer }: { vehicle: ShowcaseVehicle; priority?: boolean; defer?: boolean }) {
  const { language, t } = useLanguage();
  const hours = vehicle.operatingHours;
  const reading = hours ?? vehicle.mileage;
  const fuel = fuelKeys[vehicle.fuelType.toLowerCase()];
  const facts = [
    { label: t('vehicles.year'), value: vehicle.year != null ? formatNumber(vehicle.year, language, false) : '' },
    { label: t(hours != null ? 'home.featured.hours' : 'vehicles.mileage'),
      value: reading != null ? formatNumber(reading, language) + ' ' + t(hours != null ? 'home.featured.hourUnit' : 'home.featured.km') : '' },
    { label: t('vehicles.fuelType'), value: fuel ? t(fuel) : vehicle.fuelType },
  ].filter(({ value }) => value);
  return (
    <Link to="/vehicles/$vehicleId" params={{ vehicleId: vehicle.id }}
      className="group site-focus flex h-full min-w-0 flex-col overflow-hidden rounded-xl border border-secondary-200 bg-brand-white shadow-card transition-shadow hover:shadow-card-hover">
      <div className="relative aspect-[4/3] overflow-hidden bg-brand-ivory">
        <MediaImage {...homeRendition(coverPhoto(vehicle), 800)} defer={defer} loading={priority ? 'eager' : 'lazy'} fetchPriority={priority ? 'high' : 'low'}
          sizes="(min-width: 1280px) 384px, (min-width: 1024px) 33vw, (min-width: 768px) 50vw, calc(100vw - 32px)"
          alt={photoAlt(vehicle, language, t)} className="h-full w-full object-cover" />
        <span className={'absolute left-4 top-4 max-w-[calc(100%-2rem)] rounded-lg px-2 py-2 text-sm font-semibold ' + stockStyles[vehicle.stock]}>
          {t('vehicles.stock.' + vehicle.stock)}
        </span>
      </div>
      <div className="flex flex-1 flex-col p-5">
        <h3 className="home-subheading line-clamp-2">{vehicleName(vehicle)}</h3>
        {!!facts.length && <dl className="mt-4 grid grid-cols-2 gap-4 text-sm lg:grid-cols-3">
          {facts.map(({ label, value }) => <div key={label} className="min-w-0">
            <dt className="font-medium text-secondary-600">{label}</dt>
            <dd className="break-words font-semibold text-secondary-900">{value}</dd>
          </div>)}
        </dl>}
        <span className="site-tertiary mt-auto pt-2 group-hover:underline group-focus-visible:underline">
          {t('vehicles.viewDetails')} <ActionArrow />
        </span>
      </div>
    </Link>
  );
}
