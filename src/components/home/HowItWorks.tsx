import { Link } from '@tanstack/react-router';
import { useLanguage } from '../../contexts/LanguageContext';
import SectionHeader from './SectionHeader';
import { formatNumber } from './homeMedia';

const steps = ['choose', 'quote', 'confirm', 'ship'] as const;

export default function HowItWorks() {
  const { t, language } = useLanguage();
  return (
    <section aria-labelledby="home-process" className="home-section bg-brand-ivory">
      <div className="container-custom">
        <SectionHeader id="home-process" eyebrow={t('home.process.eyebrow')} title={t('home.process.title')} className="mb-10 md:mb-14" />
        <ol className="relative grid gap-8 before:absolute before:bottom-8 before:left-5 before:top-4 before:-translate-x-1/2 before:border-l-2 before:border-primary-200 lg:grid-cols-4 lg:before:hidden">
          {steps.map((key, index) => (
            <li key={key} className="relative grid grid-cols-[auto_minmax(0,1fr)] items-start gap-4 lg:block">
              <span aria-hidden="true" className="inline-grid size-10 place-items-center rounded-full bg-brand-ink font-display font-bold text-brand-white lg:mb-4">
                {formatNumber(index + 1, language, false)}
              </span>
              <div>
                <h3 className="home-subheading">{t('home.process.' + key)}</h3>
                <p className="home-prose mt-2 text-secondary-600">{t('home.process.' + key + 'Detail')}</p>
              </div>
            </li>
          ))}
        </ol>
        <Link to="/contact" className="site-button site-primary site-focus mt-8">{t('home.hero.quote')}</Link>
      </div>
    </section>
  );
}
