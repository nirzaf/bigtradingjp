import { useEffect, useRef, useState } from 'react';
import { useLanguage } from '../../contexts/LanguageContext';
import { businessDefaults } from '../../utils/business';
import SectionHeader from './SectionHeader';
import Instagram from '../ui/InstagramIcon';

declare global {
  interface Window {
    instgrm?: { Embeds: { process: () => void } };
  }
}

let loader: Promise<boolean> | undefined;

function loadInstagram() {
  if (window.instgrm) return Promise.resolve(true);
  return loader ??= new Promise<boolean>((resolve) => {
    const script = document.createElement('script');
    script.src = 'https://www.instagram.com/embed.js';
    script.async = true;
    const timeout = window.setTimeout(() => resolve(false), 8_000);
    script.onload = () => { window.clearTimeout(timeout); resolve(!!window.instgrm); };
    script.onerror = () => { window.clearTimeout(timeout); resolve(false); };
    document.body.append(script);
  });
}

export default function InstagramFeed({ ivory }: { ivory: boolean }) {
  const { t, setting } = useLanguage();
  const section = useRef<HTMLElement>(null);
  const container = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState<'idle' | 'loading' | 'ready' | 'unavailable'>('idle');
  const address = setting('instagram');
  const url = URL.canParse(address) ? new URL(address) : undefined;
  const profile = url?.protocol === 'https:' && ['www.instagram.com', 'instagram.com'].includes(url.hostname)
    ? 'https://www.instagram.com' + url.pathname
    : businessDefaults.instagram.en;
  const title = t('home.instagram.title');

  useEffect(() => {
    if (!section.current || !container.current || !('IntersectionObserver' in window)) return;
    const target = container.current;
    let active = true;
    let changes: MutationObserver | undefined;
    let timeout: number | undefined;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      setStatus('loading');
      void loadInstagram().then((loaded) => {
        if (!active) return;
        if (!loaded || !window.instgrm) {
          setStatus('unavailable');
          return;
        }
        const embed = document.createElement('blockquote');
        embed.className = 'instagram-media';
        embed.dataset.instgrmPermalink = profile;
        embed.dataset.instgrmVersion = '14';
        changes = new MutationObserver(() => {
          const frame = target.querySelector('iframe');
          if (!active || !frame) return;
          frame.title = title;
          frame.addEventListener('load', () => {
            if (!active) return;
            window.clearTimeout(timeout);
            setStatus('ready');
          }, { once: true });
          changes?.disconnect();
        });
        changes.observe(target, { childList: true, subtree: true });
        target.replaceChildren(embed);
        timeout = window.setTimeout(() => {
          changes?.disconnect();
          target.replaceChildren();
          setStatus('unavailable');
        }, 8_000);
        window.instgrm.Embeds.process();
      }).catch(() => { if (active) setStatus('unavailable'); });
    }, { rootMargin: '200px' });
    observer.observe(section.current);
    return () => {
      active = false;
      observer.disconnect();
      changes?.disconnect();
      window.clearTimeout(timeout);
      target.replaceChildren();
    };
  }, [profile, title]);

  return (
    <section ref={section} aria-labelledby="home-instagram" className={'home-section ' + (ivory ? 'bg-brand-ivory' : 'bg-brand-white')}>
      <div className="container-custom">
        <SectionHeader id="home-instagram" title={title} eyebrow={t('home.instagram.eyebrow')} lead={t('home.instagram.detail')} />
        <a href={profile} target="_blank" rel="noopener noreferrer" className="site-button site-secondary site-focus mt-6">
          <Instagram aria-hidden="true" className="size-5 shrink-0" /> {t('home.instagram.profile')}
        </a>
        <div role="status" className="mt-4 text-sm font-medium text-secondary-600">
          {status === 'loading' ? t('home.instagram.loading') : status === 'unavailable' ? t('home.instagram.unavailable') : ''}
        </div>
        <div className={status === 'ready' ? 'relative mt-6 h-80 w-full max-w-xl overflow-hidden rounded-xl border border-secondary-200 sm:h-96' : 'relative h-0 overflow-hidden'}
          aria-hidden={status !== 'ready'}>
          <div ref={container} className="h-full [&_iframe]:!m-0 [&_iframe]:!min-w-0 [&_iframe]:!max-w-full" />
        </div>
      </div>
    </section>
  );
}
