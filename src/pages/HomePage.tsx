import type { getHomeBanners } from '../server/site';
import type { PublicCategory } from '../server/catalog.server';
import { useLanguage } from '../contexts/LanguageContext';
import WideBanner from '../components/ui/WideBanner';
import CategoryGallery from '../components/ui/CategoryGallery';
import HomeHero from '../components/home/HeroSection';
import TrustStrip from '../components/home/TrustStrip';
import VehicleGallery from '../components/home/VehicleGallery';
import HowItWorks from '../components/home/HowItWorks';
import WhyBigTrading from '../components/home/FeatureSection';
import SellYourMachine from '../components/home/BusinessObjectivesSection';
import InstagramFeed from '../components/home/InstagramFeed';
import FinalCTA from '../components/home/CallToAction';
import SectionHeader from '../components/home/SectionHeader';
import type { ShowcaseVehicle } from '../components/home/homeMedia';

export default function HomePage({ vehicles, categories, banners, fallbackVehicle }: {
  vehicles: ShowcaseVehicle[]; categories: PublicCategory[]; banners: Awaited<ReturnType<typeof getHomeBanners>>;
  fallbackVehicle?: ShowcaseVehicle;
}) {
  const { language, t } = useLanguage();
  const firstBanner = banners[0];
  const bannerTitle = (banner: typeof firstBanner) => banner.title[language] || banner.title.en;
  return (
    <>
      <HomeHero vehicles={vehicles} fallbackVehicle={fallbackVehicle}
        banner={firstBanner ? { url: firstBanner.url, title: bannerTitle(firstBanner) } : undefined} />
      <TrustStrip />
      <CategoryGallery categories={categories} />
      <VehicleGallery vehicles={vehicles} showInventoryLink />
      <HowItWorks />
      <WhyBigTrading />
      <SellYourMachine />
      {!!banners.length && <section aria-labelledby="home-promotions" className="home-section bg-brand-white">
        <div className="container-custom grid gap-6 lg:gap-8">
          <SectionHeader id="home-promotions" title={t('home.promotions.title')} />
          {banners.map((banner) => (
            <WideBanner key={banner.id} imageSrc={banner.url} altText={bannerTitle(banner)} link={banner.href ?? undefined} />
          ))}
        </div>
      </section>}
      <InstagramFeed ivory={!!banners.length} />
      <FinalCTA />
    </>
  );
}
