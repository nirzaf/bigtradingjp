import type { Language } from '../../contexts/LanguageContext';
import renditions from '../../data/homeRenditions.json';
import type { PublicVehicle } from '../../server/catalog.server';

type OriginalPhoto = { images: PublicVehicle['images']; imageAlt?: string[] };
type CoverPhoto = { image: string; imageAlt: string };

export type ShowcaseVehicle = Pick<PublicVehicle, 'id' | 'title' | 'stock' | 'year' | 'mileage' | 'operatingHours' | 'fuelType'> & {
  make?: string;
  model?: string;
} & (OriginalPhoto | CoverPhoto);

export const foundedYear = 2015;

export function coverPhoto(vehicle: ShowcaseVehicle) {
  return 'image' in vehicle ? vehicle.image : vehicle.images.main;
}

export function hasCoverPhoto(vehicle: ShowcaseVehicle) {
  const path = coverPhoto(vehicle).split(/[?#]/, 1)[0];
  return path !== '' && path !== '/images/logo.png';
}

export function vehicleName(vehicle: ShowcaseVehicle) {
  return [vehicle.make, vehicle.model].filter(Boolean).join(' ') || vehicle.title || '';
}

export function formatNumber(value: number, locale: Language, useGrouping = true) {
  return new Intl.NumberFormat(locale === 'ja' ? 'ja-JP' : 'en-US', { useGrouping }).format(value);
}

export function photoAlt(vehicle: ShowcaseVehicle, language: Language, t: (key: string) => string) {
  const name = vehicleName(vehicle);
  return vehicle.year ? t('home.featured.alt')
    .replace('{vehicle}', name).replace('{year}', formatNumber(vehicle.year, language, false)) : name;
}

const bundles: Record<string, (string | number)[][]> = renditions;

export function homeRendition(src: string, maxWidth = 1400) {
  let path = src;
  try { path = decodeURI(path); } catch { /* Keep the source URL when it is already usable by the browser. */ }
  const variants = path.startsWith('/') ? bundles[path]?.filter(([, width]) => Number(width) <= maxWidth) : undefined;
  if (!variants?.length) return { src };
  return {
    src: String(variants[variants.length - 1][0]),
    localSrcSet: variants.length > 1 ? variants.map(([url, width]) => url + ' ' + width + 'w').join(', ') : undefined,
  };
}
