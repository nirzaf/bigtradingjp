import { useHydrated, useLocation } from '@tanstack/react-router';
import { useLanguage } from '../contexts/LanguageContext';
import { siteOrigin } from './siteMetadata';

export function useWhatsAppLink() {
  const location = useLocation();
  const { setting } = useLanguage();
  const hydrated = useHydrated();
  const currentUrl = hydrated
    ? new URL(location.publicHref, window.location.origin).href
    : new URL(`${location.pathname}${location.searchStr}`, siteOrigin).href;

  return (message: string) => `https://wa.me/${setting("whatsapp").replace(/\D/g, "")}?text=${encodeURIComponent(`${message} ${currentUrl}`)}`;
}
