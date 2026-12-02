import { useCallback, type ReactNode } from 'react';
import { HeadContent, Outlet, Scripts, createRootRouteWithContext, lazyRouteComponent, useLocation, useRouter } from '@tanstack/react-router';
import { Analytics } from '@vercel/analytics/react';
import { SpeedInsights } from '@vercel/speed-insights/react';
import { MotionConfig } from 'framer-motion';
import Navbar from '../components/layout/Navbar';
import Footer from '../components/layout/Footer';
import SkipLink from '../components/layout/SkipLink';
import StaffLanguageControl from '../components/layout/StaffLanguageControl';
import { homeRendition } from '../components/home/homeMedia';
import WhatsAppButton from '../components/ui/WhatsAppButton';
import { LanguageProvider } from '../contexts/LanguageContext';
import { getInitialLanguage } from '../utils/initialLanguage';
import { siteOrigin } from '../utils/siteMetadata';
import { getAdminBranding, getSite } from '../server/site';
import '../index.css';

const description = 'Leading exporter of high-quality Japanese vehicles, construction machinery, and spare parts. Specialized in Mitsubishi, Toyota, Komatsu, and Caterpillar.';
export type SiteSurface = 'admin' | 'public';
const surfaceFor = (pathname: string): SiteSurface => pathname === '/admin' || pathname.startsWith('/admin/') ? 'admin' : 'public';

export const Route = createRootRouteWithContext<{ currentSurface: () => SiteSurface | undefined }>()({
  beforeLoad: () => ({ language: getInitialLanguage() }),
  shouldReload: ({ context, location }) => context.currentSurface() !== surfaceFor(location.pathname),
  loader: {
    staleReloadMode: 'blocking',
    handler: async ({ location }) => surfaceFor(location.pathname) === 'admin'
      ? { surface: 'admin' as const, ...await getAdminBranding() }
      : { surface: 'public' as const, ...await getSite() },
  },
  head: ({ loaderData, match }) => ({
    meta: [
      { charSet: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1' },
      { title: loaderData?.settings.seoTitle?.[match.context.language] ?? loaderData?.settings.seoTitle?.en ?? 'BIG TRADING - Exporter of Motor Vehicles, Spare Parts and Machinery' },
      { name: 'description', content: loaderData?.settings.seoDescription?.[match.context.language] ?? loaderData?.settings.seoDescription?.en ?? description },
      { name: 'keywords', content: 'vehicle export, Japanese cars, construction machinery, Mitsubishi, Toyota, Komatsu, Caterpillar, spare parts, used vehicles, international shipping' },
      { property: 'og:type', content: 'website' },
      { property: 'og:site_name', content: 'BIG TRADING' },
      { property: 'og:image', content: `${siteOrigin}/images/logo.png` },
      { property: 'og:description', content: description },
      { name: 'twitter:card', content: 'summary_large_image' },
      { name: 'twitter:description', content: description },
    ],
    links: [
      { rel: 'icon', href: homeRendition(loaderData?.aliases[loaderData.settings.favicon?.en ?? '/images/logo.png'] ?? loaderData?.settings.favicon?.en ?? '/images/logo.png', 192).src },
      { rel: 'preconnect', href: 'https://ik.imagekit.io' },
      { rel: 'stylesheet', href: '/fonts/site.css' },
      { rel: 'preload', href: '/fonts/inter-latin.woff2', as: 'font', type: 'font/woff2', crossOrigin: 'anonymous' as const },
      ...(match.context.language === 'en' ? [
        { rel: 'preload', href: '/fonts/montserrat-latin.woff2', as: 'font', type: 'font/woff2', crossOrigin: 'anonymous' as const },
      ] : []),
    ],
  }),
  shellComponent: Document,
  component: SiteLayout,
  notFoundComponent: lazyRouteComponent(() => import('../pages/NotFoundPage')),
});

function Document({ children }: { children: ReactNode }) {
  const { language } = Route.useRouteContext();

  return (
    <html lang={language}>
      <head><HeadContent /></head>
      <body>
        {children}
        {import.meta.env.MODE !== 'cloudflare' && <Analytics />}
        {import.meta.env.MODE !== 'cloudflare' && <SpeedInsights />}
        <Scripts />
      </body>
    </html>
  );
}

function SiteLayout() {
  const { language } = Route.useRouteContext();
  const router = useRouter();
  const loaded = Route.useLoaderData();
  const pathname = useLocation({ select: (location) => location.pathname });
  const surface = surfaceFor(pathname);
  const site = loaded?.surface === surface ? loaded : undefined;
  const workspace = pathname === '/admin' || pathname === '/admin/';
  const admin = surface === 'admin';
  const refreshMetadata = useCallback(() => { void router.invalidate(); }, [router]);

  return (
    <LanguageProvider initialLanguage={language} onLanguageChange={refreshMetadata}
      siteContent={site?.surface === 'public' ? site.content : undefined} siteSettings={site?.settings} mediaAliases={site?.aliases}>
      <MotionConfig reducedMotion="user">
        {admin ? <><Outlet />{!workspace && <StaffLanguageControl />}</> : <div className="flex min-h-screen flex-col">
          <SkipLink />
          <Navbar />
          <div className="relative flex flex-grow flex-col">
            <main id="main" tabIndex={-1} className="flex-grow scroll-mt-24">
              <Outlet />
            </main>
            {pathname !== '/' && <WhatsAppButton />}
          </div>
          <Footer />
        </div>}
      </MotionConfig>
    </LanguageProvider>
  );
}
