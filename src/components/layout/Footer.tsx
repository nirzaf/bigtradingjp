import Instagram from '../ui/InstagramIcon';
import { Link } from '@tanstack/react-router';
import { Mail, MapPin, Phone, Code } from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';

const Footer = () => {
  const { t } = useLanguage();
  return (
    <footer className="bg-primary-900 text-white pt-12 pb-6"> {/* Violet Blue */}
      <div className="container-custom">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-8">
          {/* Logo and About */}
          <div className="md:col-span-4">
            <Link to="/" className="flex items-center space-x-2 mb-4">
              <img src="/images/logo.png" alt="Bigtrading Logo" className="h-8 w-auto" style={{ clipPath: 'inset(0 0 13% 0)' }} />
              <div className="flex flex-col">
                <span className="text-xl font-display font-bold text-white uppercase tracking-wider">
                  BIG TRADING CO., LTD.
                </span>
                <span className="text-xs text-gray-300 uppercase tracking-tight">
                {t('business.navbarTagline')}
                </span>
              </div>
            </Link>
            <p className="text-gray-300 mb-4">
              {t('footer.companyDescription')}
            </p>
            <div className="flex space-x-4">
              <a href="https://www.instagram.com/bigjapan_jdm/?igsh=MXJqa2x1N3c1MTV0bw%3D%3D&utm_source=qr" target="_blank" rel="noreferrer" className="text-gray-300 hover:text-accent-500 transition-colors"> {/* Pumpkin */}
                <Instagram className="w-5 h-5" />
                <span className="sr-only">Instagram</span>
              </a>
            </div>
          </div>

          {/* Quick Links */}
          <div className="md:col-span-2">
            <h3 className="text-white font-display text-lg font-semibold mb-4">{t('footer.quickLinks')}</h3>
            <ul className="space-y-2">
              <li>
                <Link to="/" className="text-gray-300 hover:text-accent-500 transition-colors">
                  {t('nav.home')}
                </Link>
              </li>
              <li>
                <Link to="/about" className="text-gray-300 hover:text-accent-500 transition-colors">
                  {t('footer.aboutUs')}
                </Link>
              </li>
              <li>
                <Link to="/contact" className="text-gray-300 hover:text-accent-500 transition-colors">
                  {t('nav.contact')}
                </Link>
              </li>
            </ul>
          </div>

          {/* Vehicles */}
          <div className="md:col-span-3">
            <h3 className="text-white font-display text-lg font-semibold mb-4">{t('footer.ourProducts')}</h3>
            <ul className="space-y-2">
              <li>
                <Link to="/vehicles" search={{ category: 'vehicles' }} className="text-gray-300 hover:text-accent-500 transition-colors">
                  {t('footer.motorVehicles')}
                </Link>
              </li>
              <li>
                <Link to="/contact" className="text-gray-300 hover:text-accent-500 transition-colors">
                  {t('footer.spareParts')}
                </Link>
              </li>
              <li>
                <Link to="/vehicles" search={{ category: 'Construction' }} className="text-gray-300 hover:text-accent-500 transition-colors">
                  {t('footer.constructionMachinery')}
                </Link>
              </li>
              <li>
                <Link to="/vehicles" search={{ category: 'machinery' }} className="text-gray-300 hover:text-accent-500 transition-colors">
                  {t('footer.heavyEquipment')}
                </Link>
              </li>
            </ul>
          </div>

          {/* Contact Information */}
          <div className="md:col-span-3">
            <h3 className="text-white font-display text-lg font-semibold mb-4">{t('footer.contactUs')}</h3>
            <ul className="space-y-3">
              <li className="flex items-start">
                <MapPin className="w-5 h-5 text-accent-500 mr-2 mt-0.5" />
                <span className="text-gray-300">
                  〒498-0801, 553 Karoto, Kisosaki-cho, Kuwana-gun, Mie Prefecture, Japan
                </span>
              </li>
              <li className="flex items-center">
                <Phone className="w-5 h-5 text-accent-500 mr-2" />
                <a href="tel:+81804213-9008" className="text-gray-300 hover:text-accent-500 transition-colors">
                  +81 80-4213-9008
                </a>
              </li>
              <li className="flex items-center">
                <Mail className="w-5 h-5 text-accent-500 mr-2" />
                <a href="mailto:bigtradingjp@gmail.com" className="text-gray-300 hover:text-accent-500 transition-colors">
                  bigtradingjp@gmail.com
                </a>
              </li>
            </ul>
          </div>
        </div>

        <hr className="border-gray-700 my-6" />

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-center text-center md:text-left">
          <p className="text-gray-400 text-sm">
            &copy; {new Date().getFullYear()} BIG TRADING. {t('footer.rights')}
          </p>

          <div className="flex items-center justify-center">
            <a
              href="https://quadrate.lk"
              target="_blank"
              rel="noopener noreferrer"
              className="text-gray-400 hover:text-gray-300 text-sm flex items-center group transition-colors duration-300"
            >
              <Code className="w-4 h-4 text-accent-500 group-hover:text-accent-400 mr-1 transition-colors duration-300" />
              {t('footer.poweredBy')}
            </a>
          </div>

          <div className="flex space-x-4 justify-center md:justify-end">
            <Link to="/privacy-policy" className="text-gray-400 hover:text-accent-500 text-sm transition-colors">
              {t('footer.privacyPolicy')}
            </Link>
            <Link to="/terms-of-service" className="text-gray-400 hover:text-accent-500 text-sm transition-colors">
              {t('footer.termsOfService')}
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
};

export default Footer;
