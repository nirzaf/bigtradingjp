import { Building2, Globe2, MapPin, SearchCheck } from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import SectionHeader from './SectionHeader';
import { formatNumber, foundedYear } from './homeMedia';

const facts = [
  [Building2, 'founded'], [MapPin, 'location'], [Globe2, 'export'], [SearchCheck, 'appraisal'],
] as const;

export default function TrustStrip() {
  const { t, language } = useLanguage();
  return (
    <section aria-labelledby="home-trust" className="border-b border-secondary-200 bg-brand-white py-8">
      <div className="container-custom">
        <SectionHeader id="home-trust" title={t('home.trust.title')} className="sr-only" />
        <ul className="grid grid-cols-2 gap-4 md:grid-cols-4 md:gap-6">
          {facts.map(([Icon, key]) => (
            <li key={key} className="min-w-0">
              <Icon aria-hidden="true" className="mb-2 size-6 text-brand-blueSoft" />
              <p className="text-sm font-semibold text-brand-ink">
                {t('home.trust.' + key).replace('{year}', formatNumber(foundedYear, language, false))}
              </p>
              <p className="mt-2 text-sm font-medium text-secondary-600">{t('home.trust.' + key + 'Detail')}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
