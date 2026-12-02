import { Link } from '@tanstack/react-router';
import { useLanguage } from '../../contexts/LanguageContext';
import MediaImage from '../ui/MediaImage';
import { formatNumber, homeRendition } from '../home/homeMedia';

const link = 'site-focus-dark inline-flex min-h-11 min-w-11 items-center rounded-lg text-sm font-medium text-primary-100 underline-offset-4 hover:text-brand-white hover:underline';
const heading = 'text-lg font-semibold text-brand-white';
const products = [
  ['footer.motorVehicles', 'vehicles'], ['footer.constructionMachinery', 'Construction'], ['footer.heavyEquipment', 'machinery'],
] as const;

export default function Footer() {
  const { t, language, setting, mediaUrl } = useLanguage();
  const phone = setting('phone');
  const email = setting('email');
  return (
    <footer aria-labelledby="site-footer" className="border-t border-primary-800 bg-brand-ink pb-24 pt-12 text-primary-100 lg:pb-12">
      <div className="container-custom">
        <h2 id="site-footer" className="sr-only">{t('home.footer.title')}</h2>
        <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <Link to="/" className="site-focus-dark mb-4 inline-flex min-h-12 items-center gap-2 rounded-lg font-display font-bold text-brand-white">
              <MediaImage {...homeRendition(mediaUrl(setting('logo')), 192)} alt="" loading="lazy" width={40} height={40}
                className="size-10 object-contain" />
              {t('home.siteName')}
            </Link>
            <p className="home-prose">{t('home.footer.company')}</p>
          </div>
          <div>
            <h3 className={heading}>{t('footer.quickLinks')}</h3>
            <ul className="mt-2">
              <li><Link to="/" className={link}>{t('nav.home')}</Link></li>
              <li><Link to="/vehicles" className={link}>{t('home.nav.inventory')}</Link></li>
              <li><Link to="/about" className={link}>{t('footer.aboutUs')}</Link></li>
              <li><Link to="/contact" className={link}>{t('footer.contactUs')}</Link></li>
            </ul>
          </div>
          <div>
            <h3 className={heading}>{t('footer.ourProducts')}</h3>
            <ul className="mt-2">
              {products.map(([label, category]) => <li key={category}><Link to="/vehicles" search={{ category }} className={link}>{t(label)}</Link></li>)}
              <li><Link to="/contact" className={link}>{t('footer.spareParts')}</Link></li>
            </ul>
          </div>
          <div>
            <h3 className={heading}>{t('footer.contactUs')}</h3>
            <address className="mt-4 not-italic">
              <p className="home-prose">{setting('address')}</p>
              <ul className="mt-2">
                {phone && <li><a className={link} href={'tel:' + phone.replace(/[^+\d]/g, '')}>{phone}</a></li>}
                {email && <li><a className={link + ' break-all'} href={'mailto:' + email}>{email}</a></li>}
                {setting('instagram') && <li><a className={link} href={setting('instagram')} target="_blank" rel="noopener noreferrer">{t('home.instagram.profile')}</a></li>}
              </ul>
            </address>
          </div>
        </div>
        <div className="mt-8 flex flex-col gap-2 border-t border-primary-800 pt-6 text-sm font-medium md:flex-row md:items-center md:justify-between">
          <p>{t('home.footer.copyright').replace('{year}', formatNumber(new Date().getUTCFullYear(), language, false))
            .replace('{company}', setting('name')).replace('{rights}', t('footer.rights'))}</p>
          <ul className="flex flex-wrap gap-x-4">
            <li><Link to="/privacy-policy" className={link}>{t('footer.privacyPolicy')}</Link></li>
            <li><Link to="/terms-of-service" className={link}>{t('footer.termsOfService')}</Link></li>
            <li><a href="https://quadrate.lk" className={link} target="_blank" rel="noopener noreferrer">{t('footer.poweredBy')}</a></li>
          </ul>
        </div>
      </div>
    </footer>
  );
}
