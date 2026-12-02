import { useLanguage } from '../../contexts/LanguageContext';

export default function SkipLink() {
  const { t } = useLanguage();
  return <a href="#main" className="site-focus sr-only z-[60] rounded-lg bg-brand-white p-4 font-semibold text-brand-ink focus:not-sr-only focus:fixed focus:left-4 focus:top-2">
    {t('home.skip')}
  </a>;
}
