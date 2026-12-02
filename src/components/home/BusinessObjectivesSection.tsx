import { Link } from '@tanstack/react-router';
import { Banknote, ClipboardList, Construction, FileCheck2, MessageCircle, Paintbrush, SearchCheck, Truck, Wrench } from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import SectionHeader from './SectionHeader';

const advantages = [
  [MessageCircle, 'response'], [SearchCheck, 'appraisal'], [ClipboardList, 'valuation'], [Banknote, 'payment'],
  [Truck, 'collection'], [Paintbrush, 'logos'], [FileCheck2, 'documents'], [Construction, 'range'], [Wrench, 'condition'],
] as const;

export default function SellYourMachine() {
  const { t } = useLanguage();
  const renderAdvantages = (items: ReadonlyArray<(typeof advantages)[number]>) => items.map(([Icon, key]) => (
    <li key={key} className="flex min-w-0 items-start gap-2">
      <Icon aria-hidden="true" className="size-5 shrink-0 text-brand-blueSoft" />
      <div>
        <p className="text-sm font-semibold text-brand-ink">{t('home.sellers.' + key)}</p>
        <p className="mt-2 text-sm font-medium text-secondary-600">{t('home.sellers.' + key + 'Detail')}</p>
      </div>
    </li>
  ));
  return (
    <section aria-labelledby="home-sellers" className="home-section bg-brand-ivory">
      <div className="container-custom grid items-start gap-8 lg:grid-cols-2">
        <div>
          <SectionHeader id="home-sellers" eyebrow={t('home.sellers.eyebrow')} title={t('home.sellers.title')} lead={t('home.sellers.lead')} />
          <Link to="/contact" className="site-button site-secondary site-focus mt-8">{t('home.sellers.cta')}</Link>
        </div>
        <div className="rounded-xl border border-secondary-200 bg-brand-white p-6 shadow-card">
          <ul className="hidden gap-6 lg:grid lg:grid-cols-3">{renderAdvantages(advantages)}</ul>
          <div className="lg:hidden">
            <ul className="grid grid-cols-2 gap-4">{renderAdvantages(advantages.slice(0, 4))}</ul>
            <details className="mt-4">
              <summary className="site-focus min-h-12 cursor-pointer rounded-lg py-4 text-sm font-semibold text-brand-blue">
                {t('home.sellers.disclose')}
              </summary>
              <ul className="mt-2 grid grid-cols-2 gap-4">{renderAdvantages(advantages.slice(4))}</ul>
            </details>
          </div>
        </div>
      </div>
    </section>
  );
}
