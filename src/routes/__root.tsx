import { useCallback, type ReactNode } from 'react';
import { HeadContent, Outlet, Scripts, createRootRoute, useRouter } from '@tanstack/react-router';
import { Analytics } from '@vercel/analytics/react';
import Navbar from '../components/layout/Navbar';
import Footer from '../components/layout/Footer';
import WhatsAppButton from '../components/ui/WhatsAppButton';
import FloatingLanguageSwitcher from '../components/ui/FloatingLanguageSwitcher';
import { LanguageProvider } from '../contexts/LanguageContext';
import NotFoundPage from '../pages/NotFoundPage';
import { getInitialLanguage } from '../utils/initialLanguage';
import { siteOrigin } from '../utils/siteMetadata';
import '../index.css';

const description = 'Leading exporter of high-quality Japanese vehicles, construction machinery, and spare parts. Specialized in Mitsubishi, Toyota, Komatsu, and Caterpillar.';

export const Route = createRootRoute({
  beforeLoad: () => ({ language: getInitialLanguage() }),
  head: () => ({
    meta: [
      { charSet: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1' },
      { title: 'BIG TRADING - Exporter of Motor Vehicles, Spare Parts and Machinery' },
      { name: 'description', content: description },
      { name: 'keywords', content: 'vehicle export, Japanese cars, construction machinery, Mitsubishi, Toyota, Komatsu, Caterpillar, spare parts, used vehicles, international shipping' },
      { property: 'og:type', content: 'website' },
      { property: 'og:site_name', content: 'BIG TRADING' },
      { property: 'og:image', content: `${siteOrigin}/images/logo.png` },
      { property: 'og:description', content: description },
      { name: 'twitter:card', content: 'summary_large_image' },
      { name: 'twitter:description', content: description },
    ],
    links: [{ rel: 'icon', type: 'image/png', href: '/images/logo.png' }],
  }),
  shellComponent: Document,
  component: SiteLayout,
  notFoundComponent: NotFoundPage,
});

function Document({ children }: { children: ReactNode }) {
  const { language } = Route.useRouteContext();

  return (
    <html lang={language}>
      <head><HeadContent /></head>
      <body>
        {children}
        <Analytics />
        <Scripts />
      </body>
    </html>
  );
}

function SiteLayout() {
  const { language } = Route.useRouteContext();
  const router = useRouter();
  const refreshMetadata = useCallback(() => { void router.invalidate(); }, [router]);

  return (
    <LanguageProvider initialLanguage={language} onLanguageChange={refreshMetadata}>
      <div className="flex flex-col min-h-screen">
        <Navbar />
        <main className="flex-grow">
          <Outlet />
        </main>
        <Footer />
        <WhatsAppButton />
        <FloatingLanguageSwitcher />
      </div>
    </LanguageProvider>
  );
}
