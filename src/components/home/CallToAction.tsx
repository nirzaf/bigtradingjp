import { Link } from '@tanstack/react-router';
import { MessageCircle, Phone } from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import { useWhatsAppLink } from '../../utils/whatsapp';
import SectionHeader from './SectionHeader';

export default function FinalCTA() {
  const { t, setting } = useLanguage();
  const whatsapp = useWhatsAppLink();
  const phone = setting('phone');
  const email = setting('email');
  return (
    <section aria-labelledby="home-contact" className="bg-brand-ink py-16 text-brand-white md:py-20">
      <div className="container-custom grid gap-8 md:grid-cols-2 md:items-start">
        <SectionHeader id="home-contact" eyebrow={t('home.final.eyebrow')} title={t('home.final.title')} lead={t('home.final.lead')} dark />
        <div className="flex min-w-0 flex-col items-start gap-4">
          <Link to="/contact" className="site-button site-primary site-focus-dark">{t('home.final.enquiry')}</Link>
          <a href={whatsapp(t('home.whatsapp.message'))} aria-label={t('home.whatsapp.label')} target="_blank" rel="noopener noreferrer" className="site-button site-whatsapp site-focus-dark">
            <MessageCircle aria-hidden="true" className="size-5" /> {t('home.whatsapp.label')}
          </a>
          {phone && <a href={'tel:' + phone.replace(/[^+\d]/g, '')} className="site-tertiary site-tertiary-dark site-focus-dark">
            <Phone aria-hidden="true" className="size-5" /> <span>{t('home.final.call').replace('{phone}', phone)}</span>
          </a>}
          {email && <p className="break-all text-sm font-medium text-primary-100">{email}</p>}
        </div>
      </div>
    </section>
  );
}
