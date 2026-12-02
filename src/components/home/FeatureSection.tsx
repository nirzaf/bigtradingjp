import { Building2, ClipboardList, Construction, Ship } from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import SectionHeader from './SectionHeader';

const reasons = [[Building2, 'local'], [Construction, 'range'], [ClipboardList, 'quote'], [Ship, 'export']] as const;

export default function WhyBigTrading() {
  const { t } = useLanguage();
  return (
    <section aria-labelledby="home-why" className="home-section bg-brand-white">
      <div className="container-custom">
        <SectionHeader id="home-why" title={t('home.why.title')} eyebrow={t('home.why.eyebrow')} className="mb-10 md:mb-14" />
        <ul className="grid gap-6 md:grid-cols-2 lg:gap-8">
          {reasons.map(([Icon, key]) => (
            <li key={key} className="rounded-xl border border-secondary-200 bg-brand-white p-6 shadow-card">
              <span className="mb-4 inline-grid size-12 place-items-center rounded-lg bg-primary-50 text-brand-blueSoft">
                <Icon aria-hidden="true" className="size-6" />
              </span>
              <h3 className="home-subheading">{t('home.why.' + key)}</h3>
              <p className="home-prose mt-2 text-secondary-600">{t('home.why.' + key + 'Detail')}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
