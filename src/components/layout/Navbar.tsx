import MediaImage from '../ui/MediaImage';
import { useState, useEffect, useRef } from 'react';
import { Link, useHydrated, useLocation } from '@tanstack/react-router';
import { Menu, X, Phone, Globe, Car } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { useLanguage } from '../../contexts/LanguageContext';
import LanguageSwitcher from '../ui/LanguageSwitcher';

const navItems = [
  { key: 'home', to: '/', icon: Car },
  { key: 'about', to: '/about', icon: Globe },
  { key: 'contact', to: '/contact', icon: Phone },
] as const;

const Navbar = () => {
  const [openRoute, setOpenRoute] = useState<string | null>(null);
  const [scrolled, setScrolled] = useState(false);
  const [hoveredItem, setHoveredItem] = useState<string | null>(null);
  const menuButton = useRef<HTMLButtonElement>(null);
  const hydrated = useHydrated();
  const locationKey = useLocation({ select: (location) => location.state.__TSR_key ?? location.href });
  const { t, language, setting, mediaUrl } = useLanguage();

  // Route-keyed state closes the menu on navigation without an effect render.
  const isOpen = openRoute === locationKey;
  const setIsOpen = (open: boolean) => setOpenRoute(open ? locationKey : null);

  useEffect(() => {
    const handleScroll = () => {
      if (window.scrollY > 10) {
        setScrolled(true);
      } else {
        setScrolled(false);
      }
    };

    window.addEventListener('scroll', handleScroll);
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  const toggleMenu = () => setIsOpen(!isOpen);
  const closeMenu = () => setIsOpen(false);

  // Handle hover states for menu items
  const handleHover = (item: string | null) => {
    setHoveredItem(item);
  };

  return (
    <motion.nav
      initial={{ y: -100 }}
      animate={{ y: 0 }}
      transition={{ type: 'spring', stiffness: 120, damping: 20 }}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && isOpen) {
          closeMenu();
          menuButton.current?.focus();
        }
      }}
      className={`sticky top-0 z-50 transition-all duration-500 ${scrolled
          ? 'bg-[#FEFEFE] shadow-lg py-2'
          : 'bg-gradient-to-r from-[#FEFEFE]/95 to-[#F7F7EA]/95 backdrop-blur-md py-4'
        }`}
    >
      <div className="container-custom">
        <div className="flex items-center justify-between">
          {/* Logo */}
          <Link
            to="/"
            className="group flex items-center space-x-3"
            onClick={closeMenu}
          >
            <motion.div
              whileHover={{ rotate: [0, -10, 10, -10, 0], scale: 1.05 }}
              transition={{ duration: 0.5 }}
            >
              <MediaImage
                src={mediaUrl(setting("logo"))}
                alt="Bigtrading Logo"
                className="h-12 w-auto drop-shadow-md transition-all duration-300 group-hover:drop-shadow-xl"
                style={{ clipPath: 'inset(0 0 13% 0)' }}
              />
            </motion.div>
            <div className="flex flex-col">
              <motion.span
                className="text-xl font-display font-bold text-[#3E5AC1] uppercase tracking-wider"
                initial={{ opacity: 0, x: -20 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: 0.2 }}
              >
                BIG TRADING
              </motion.span>
              <motion.span
                className="text-xs text-[#1844C6]/80 uppercase tracking-tight hidden md:block"
                initial={{ opacity: 0, x: -20 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: 0.3 }}
              >
                {t('business.navbarTagline')}
              </motion.span>
            </div>
          </Link>

          {/* Desktop Navigation */}
          <div className="hidden md:flex items-center space-x-1">
            <div className="nav-links-container flex items-center">
              {navItems.map(({ key, to }, index) => (
                <motion.div
                  key={key}
                  className="relative"
                  onHoverStart={() => handleHover(key)}
                  onHoverEnd={() => handleHover(null)}
                  initial={{ opacity: 0, y: -20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.1 * (index + 1) }}
                >
                  <Link
                    to={to}
                    activeOptions={{ exact: to === '/', includeSearch: false }}
                    className="relative px-4 py-2 text-sm font-medium transition-all duration-300 rounded-md"
                    activeProps={{ className: 'text-[#F76C09] font-semibold' }}
                    inactiveProps={{ className: 'text-[#3E5AC1] hover:text-[#F76C09]' }}
                  >
                    {t(`nav.${key}`)}
                    {hoveredItem === key && (
                      <motion.div
                        className="absolute bottom-0 left-0 h-0.5 w-full bg-[#F76C09] rounded-full"
                        layoutId="underline"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                      />
                    )}
                  </Link>
                </motion.div>
              ))}
            </div>

            <motion.a
              href={'tel:' + setting('phone').replace(/[^+\d]/g, '')}
              className="ml-6 flex items-center gap-2 px-4 py-2 bg-[#F76C09] text-white rounded-full shadow-md hover:shadow-lg transition-all duration-300 hover:bg-[#E77D2E]"
              whileHover={{ scale: 1.05 }}
              whileTap={{ scale: 0.95 }}
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: 0.5 }}
            >
              <Phone size={16} />
              <span className="text-sm font-medium">{t('cta.callUs')}</span>
            </motion.a>
            <div className="ml-4">
              <LanguageSwitcher className="bg-gray-100 hover:bg-gray-200 text-[#3E5AC1]" />
            </div>
          </div>

          {/* Mobile Menu Button */}
          <div className="md:hidden">
            <motion.button
              ref={menuButton}
              type="button"
              disabled={!hydrated}
              className={`inline-flex items-center justify-center p-2 rounded-full ${isOpen ? 'bg-[#F7F7EA]' : ''} text-[#3E5AC1] hover:text-[#F76C09] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2`}
              aria-expanded={isOpen}
              aria-controls={isOpen ? 'mobile-main-menu' : undefined}
              onClick={toggleMenu}
              whileTap={{ scale: 0.9 }}
              whileHover={{ scale: 1.1 }}
            >
              <span className="sr-only">{language === 'ja'
                ? (isOpen ? 'メインメニューを閉じる' : 'メインメニューを開く')
                : (isOpen ? 'Close main menu' : 'Open main menu')}</span>
              <AnimatePresence mode="wait" initial={false}>
                {isOpen ? (
                  <motion.div
                    key="close"
                    initial={{ rotate: -90, opacity: 0 }}
                    animate={{ rotate: 0, opacity: 1 }}
                    exit={{ rotate: 90, opacity: 0 }}
                    transition={{ duration: 0.2 }}
                  >
                    <X className="block h-6 w-6" aria-hidden="true" />
                  </motion.div>
                ) : (
                  <motion.div
                    key="menu"
                    initial={{ rotate: 90, opacity: 0 }}
                    animate={{ rotate: 0, opacity: 1 }}
                    exit={{ rotate: -90, opacity: 0 }}
                    transition={{ duration: 0.2 }}
                  >
                    <Menu className="block h-6 w-6" aria-hidden="true" />
                  </motion.div>
                )}
              </AnimatePresence>
            </motion.button>
          </div>
        </div>
      </div>

      {/* Mobile Menu */}
      <AnimatePresence>
        {isOpen && (
          <motion.div
            id="mobile-main-menu"
            className="md:hidden overflow-hidden"
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ type: 'spring', stiffness: 300, damping: 30 }}
          >
            <div className="px-4 pt-3 pb-4 space-y-3 bg-gradient-to-b from-[#FEFEFE] to-[#F7F7EA]/90 shadow-lg rounded-b-2xl border-t border-[#3E5AC1]/10">
              {navItems.map(({ key, to, icon: Icon }, index) => (
                <motion.div
                  key={key}
                  initial={{ opacity: 0, x: -20 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: 0.1 * index }}
                >
                  <Link
                    to={to}
                    activeOptions={{ exact: to === '/', includeSearch: false }}
                    className="flex items-center space-x-2 px-3 py-2.5 rounded-xl"
                    activeProps={{ className: 'bg-[#3E5AC1]/10 text-[#F76C09]' }}
                    inactiveProps={{ className: 'text-[#3E5AC1]' }}
                    onClick={closeMenu}
                  >
                    <Icon size={18} />
                    <span>{t(`nav.${key}`)}</span>
                  </Link>
                </motion.div>
              ))}

              <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.4 }}
                className="pt-2 mt-2 border-t border-[#3E5AC1]/10"
              >
                <div className="flex items-center justify-center mb-3 px-2">
                  <LanguageSwitcher className="w-full bg-gray-100 hover:bg-gray-200 text-[#3E5AC1]" />
                </div>

                <a
                  href={'tel:' + setting('phone').replace(/[^+\d]/g, '')}
                  className="flex items-center justify-center gap-2 w-full py-3 bg-[#F76C09] text-white rounded-xl shadow-md hover:bg-[#E77D2E] transition-colors duration-300"
                >
                  <Phone size={16} />
                  <span>{t('cta.callUs')}</span>
                </a>
              </motion.div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.nav>
  );
};

export default Navbar;
