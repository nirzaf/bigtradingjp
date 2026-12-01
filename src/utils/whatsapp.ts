import { useHydrated, useLocation } from '@tanstack/react-router';
import { siteOrigin } from './siteMetadata';

export function useWhatsAppLink() {
  const location = useLocation();
  const hydrated = useHydrated();
  const currentUrl = hydrated
    ? new URL(location.publicHref, window.location.origin).href
    : new URL(`${location.pathname}${location.searchStr}`, siteOrigin).href;

  return (message: string) => `https://wa.me/+818042139008?text=${encodeURIComponent(`${message} ${currentUrl}`)}`;
}
