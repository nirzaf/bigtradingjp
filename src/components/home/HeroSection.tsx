import { Link } from '@tanstack/react-router';
import { Globe2, ShieldCheck, Truck } from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import MediaImage from '../ui/MediaImage';
import { ActionArrow } from './SectionHeader';
import { coverPhoto, formatNumber, foundedYear, hasCoverPhoto, homeRendition, photoAlt, vehicleName, type ShowcaseVehicle } from './homeMedia';

const values = [
  [ShieldCheck, 'about.value1Title'], [Globe2, 'about.value2Title'], [Truck, 'about.value3Title'],
] as const;

export default function HomeHero({ vehicles, fallbackVehicle, banner }: {
  vehicles: ShowcaseVehicle[]; fallbackVehicle?: ShowcaseVehicle; banner?: { url: string; title: string };
}) {
  const { language, t } = useLanguage();
  const featured = vehicles.find(hasCoverPhoto) ?? fallbackVehicle;
  const featuredPhoto = featured && coverPhoto(featured);
  const src = featuredPhoto || banner?.url;
  const image = src ? <MediaImage
    {...homeRendition(src)}
    imageBreakpoints={[480, 800, 1400]}
    alt={featured ? photoAlt(featured, language, t) : banner?.title ?? ''}
    loading="eager" fetchPriority="high" width={800} height={600}
    sizes="(min-width: 1280px) 592px, (min-width: 1024px) 48vw, calc(100vw - 32px)"
    className="absolute inset-0 h-full w-full object-cover"
  /> : <div className="grid h-full w-full place-items-center"><Truck aria-hidden="true" className="size-24 text-brand-white/10" /></div>;
  const pictureStyle = 'relative aspect-[4/3] overflow-hidden rounded-xl bg-primary-900 shadow-card-hover';
  return (
    <section aria-labelledby="home-hero" className="bg-brand-ink pb-16 pt-12 text-brand-white lg:pb-24 lg:pt-20">
      <div className="container-custom grid items-center gap-8 lg:grid-cols-12">
        <div className="min-w-0 lg:col-span-6">
          <p className="home-eyebrow mb-4 text-accent-300">
            {t('home.hero.eyebrow').replace('{year}', formatNumber(foundedYear, language, false))}
          </p>
          <h1 id="home-hero" className="home-display whitespace-pre-line text-balance text-brand-white">{t('home.hero.title')}</h1>
          <p className="home-lead mt-6 whitespace-pre-line text-primary-100 lg:max-w-lg">{t('home.hero.lead')}</p>
          <div className="mt-8 flex flex-col gap-4 sm:flex-row">
            <Link to="/vehicles" className="site-button site-primary site-focus-dark">{t('home.hero.browse')}</Link>
            <Link to="/contact" className="site-button site-secondary-dark site-focus-dark">{t('home.hero.quote')}</Link>
          </div>
          <Link to="/contact" className="group site-tertiary site-tertiary-dark site-focus-dark mt-4 text-sm">
            {t('home.hero.sell')} <ActionArrow />
          </Link>
          <ul className="mt-4 flex flex-wrap gap-y-2 text-sm font-medium text-primary-100">
            {values.map(([Icon, key], index) => (
              <li key={key} className={'flex items-center gap-2 ' + (index ? 'border-l border-white/20 px-2 sm:px-4' : 'pr-2 sm:pr-4')}>
                <Icon className="size-4 shrink-0" aria-hidden="true" /> {t(key)}
              </li>
            ))}
          </ul>
        </div>
        <div className="min-w-0 lg:col-span-6">
          {featured ? (
            <Link to="/vehicles/$vehicleId" params={{ vehicleId: featured.id }} aria-labelledby="home-featured-caption"
              className="group site-focus block rounded-xl">
              <figure className={pictureStyle}>
                {image}
                <figcaption id="home-featured-caption" className="absolute bottom-4 left-4 flex min-h-12 max-w-[calc(100%-2rem)] items-center gap-4 rounded-lg bg-brand-white px-4 py-2 text-brand-ink shadow-card">
                  <span>
                    <span className="block text-sm font-semibold">{vehicleName(featured)}</span>
                    <span className="block text-sm font-medium text-secondary-600">{t('vehicles.stock.' + featured.stock)}</span>
                  </span>
                  <span className="hidden sm:inline"><ActionArrow /></span>
                </figcaption>
              </figure>
            </Link>
          ) : <figure className={pictureStyle}>{image}</figure>}
        </div>
      </div>
    </section>
  );
}
