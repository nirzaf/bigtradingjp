import WideBanner from '../components/ui/WideBanner';
import type { getHomeBanners } from '../server/site';
import { useLanguage } from '../contexts/LanguageContext';
import { motion } from 'framer-motion';
import HeroSection from '../components/home/HeroSection';
import InstagramFeed from '../components/home/InstagramFeed';
import FeatureSection from '../components/home/FeatureSection';
import VehicleGallery from '../components/home/VehicleGallery';
import CallToAction from '../components/home/CallToAction';
import CategoryGallery from '../components/ui/CategoryGallery';
import BusinessObjectivesSection from '../components/home/BusinessObjectivesSection';
import type { PublicCategory, PublicVehicle } from '../server/catalog.server';
import '../styles/instagram-embed.css';

const HomePage = ({ vehicles, categories, banners }: {
  vehicles: PublicVehicle[]; categories: PublicCategory[]; banners: Awaited<ReturnType<typeof getHomeBanners>>;
}) => {
  const { language } = useLanguage();
  return (
  <motion.div
    initial={{ opacity: 0 }}
    animate={{ opacity: 1 }}
    exit={{ opacity: 0 }}
    transition={{ duration: 0.3 }}
  >
    <HeroSection />
    {banners.map((banner) => (
      <WideBanner key={banner.id} imageSrc={banner.url} altText={banner.title[language] || banner.title.en} link={banner.href ?? undefined} />
    ))}
    <FeatureSection />
    <BusinessObjectivesSection />
    <CategoryGallery categories={categories} />
    <VehicleGallery vehicles={vehicles} serverFiltered showInventoryLink />
    <InstagramFeed />
    <CallToAction />
  </motion.div>
  );
};

export default HomePage;
