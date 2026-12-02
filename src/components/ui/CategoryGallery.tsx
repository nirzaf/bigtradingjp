import { Link } from '@tanstack/react-router';
import { useInView } from 'react-intersection-observer';
import type { PublicCategory } from '../../server/catalog.server';
import { useLanguage } from '../../contexts/LanguageContext';
import SectionHeader from '../home/SectionHeader';
import { homeRendition } from '../home/homeMedia';
import MediaImage from './MediaImage';

export default function CategoryGallery({ categories }: { categories: PublicCategory[] }) {
  const { t } = useLanguage();
  const { ref, inView } = useInView({ triggerOnce: true, rootMargin: '200px', fallbackInView: true });
  return (
    <section aria-labelledby="home-categories" className="home-section bg-brand-ivory">
      <div className="container-custom">
        <SectionHeader id="home-categories" eyebrow={t('home.categories.eyebrow')} title={t('home.categories.title')} className="mb-10 md:mb-14" />
        <ul ref={ref} className="grid grid-cols-2 gap-4 md:grid-cols-3 md:gap-6 lg:gap-8">
          {categories.map((category) => (
            <li key={category.id} className="min-w-0">
              <Link to="/vehicles" search={{ category: category.filter }}
                className="group site-focus relative isolate block aspect-[4/3] overflow-hidden rounded-xl border border-secondary-200 bg-primary-950 shadow-card transition-shadow hover:shadow-card-hover">
                <MediaImage {...homeRendition(category.image, 800)} alt="" loading="lazy" defer={!inView}
                  sizes="(min-width: 1280px) 390px, (min-width: 768px) 33vw, calc((100vw - 48px) / 2)"
                  className="absolute inset-0 h-full w-full object-cover motion-safe:transition-transform motion-safe:duration-300 motion-safe:group-hover:scale-[1.03]" />
                <div className="absolute inset-0 bg-gradient-to-t from-brand-ink/80 via-brand-ink/20 to-transparent" />
                <h3 className="home-subheading absolute inset-x-0 bottom-0 bg-brand-ink/95 px-4 py-2 text-brand-white">{category.name}</h3>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
