import { useRef, useState } from 'react';
import { Link, useHydrated, useLocation } from '@tanstack/react-router';
import { Menu, X } from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import { homeRendition } from '../home/homeMedia';
import MediaImage from '../ui/MediaImage';

const navItems = [
  { key: 'nav.home', to: '/' },
  { key: 'home.nav.inventory', to: '/vehicles' },
  { key: 'nav.about', to: '/about' },
  { key: 'nav.contact', to: '/contact' },
] as const;
const linkClass = 'site-focus inline-flex min-h-12 items-center rounded-lg px-4 font-semibold text-brand-ink hover:bg-primary-50 aria-[current=page]:bg-primary-50 aria-[current=page]:underline aria-[current=page]:underline-offset-4';

export default function Navbar() {
  const { t, language, setLanguage, setting, mediaUrl } = useLanguage();
  const menu = useRef<HTMLDetailsElement>(null);
  const toggle = useRef<HTMLElement>(null);
  const [open, setOpen] = useState(false);
  const locationKey = useLocation({ select: (location) => location.pathname });
  const hydrated = useHydrated();
  const target = language === 'en' ? 'ja' : 'en';
  const close = () => { if (menu.current) menu.current.open = false; };

  const links = navItems.map(({ key, to }) => (
    <li key={key}>
      <Link to={to} activeOptions={{ exact: to === '/' }} onClick={close} className={linkClass}>{t(key)}</Link>
    </li>
  ));

  return (
    <header className="sticky top-0 z-50 border-b border-secondary-200 bg-brand-white">
      <nav aria-label={t('home.nav.label')} className="container-custom flex min-h-16 items-center gap-2 py-2 sm:gap-4">
        <Link to="/" onClick={close} className="site-focus mr-auto inline-flex min-h-12 items-center gap-2 rounded-lg font-display font-bold text-brand-ink">
          <MediaImage {...homeRendition(mediaUrl(setting('logo')), 192)} alt="" width={48} height={48}
            className="size-12 shrink-0 object-contain" />
          <span className="text-base sm:text-lg">{t('home.siteName')}</span>
        </Link>
        <ul className="hidden items-center gap-2 lg:flex">{links}</ul>
        <button type="button" lang={target} onClick={() => setLanguage(target)} disabled={!hydrated}
          className="site-focus min-h-12 min-w-12 shrink-0 rounded-lg border border-secondary-500 px-2 text-sm font-semibold text-brand-ink hover:bg-primary-50 sm:px-4">
          {t(target === 'ja' ? 'home.language.japanese' : 'home.language.english')}
        </button>
        <details key={locationKey} ref={menu} className="group lg:hidden" onToggle={(event) => setOpen(event.currentTarget.open)}
          onKeyDown={(event) => {
            if (event.key === 'Escape' && menu.current?.open) { close(); toggle.current?.focus(); }
          }}>
          <summary ref={toggle} aria-label={t(open ? 'home.nav.close' : 'home.nav.open')} aria-expanded={hydrated ? open : undefined}
            className="site-focus grid size-12 cursor-pointer list-none place-items-center rounded-lg border border-secondary-500 text-brand-ink [&::-webkit-details-marker]:hidden">
            <Menu aria-hidden="true" className="size-5 group-open:hidden" />
            <X aria-hidden="true" className="hidden size-5 group-open:block" />
          </summary>
          <ul className="absolute inset-x-0 top-full grid gap-2 border-b border-secondary-200 bg-brand-white px-4 py-4 shadow-card">
            {links}
          </ul>
        </details>
      </nav>
    </header>
  );
}
