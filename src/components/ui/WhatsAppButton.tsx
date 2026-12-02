import { MessageCircle } from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import { useWhatsAppLink } from '../../utils/whatsapp';

export default function WhatsAppButton() {
  const whatsapp = useWhatsAppLink();
  const { t } = useLanguage();
  return (
    <aside aria-label={t('home.whatsapp.label')} className="pointer-events-none sticky bottom-[max(1rem,env(safe-area-inset-bottom))] z-40 flex h-0 justify-end px-4 lg:px-6">
      <a href={whatsapp(t('home.whatsapp.message'))} target="_blank" rel="noopener noreferrer" aria-label={t('home.whatsapp.label')}
        className="site-focus pointer-events-auto flex size-12 -translate-y-full items-center justify-center rounded-lg bg-success-700 text-brand-white shadow-card-hover transition-colors hover:bg-success-800">
        <MessageCircle aria-hidden="true" className="size-5" />
      </a>
    </aside>
  );
}
