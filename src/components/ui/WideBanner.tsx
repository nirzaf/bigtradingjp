import MediaImage from './MediaImage';

export default function WideBanner({ imageSrc, altText, link }: { imageSrc: string; altText: string; link?: string }) {
  const image = (
    <div className="aspect-[21/9] overflow-hidden rounded-xl bg-brand-ivory shadow-card md:aspect-[32/9]">
      <MediaImage src={imageSrc} alt={altText} loading="lazy" sizes="(min-width: 1280px) 1216px, calc(100vw - 32px)"
        className="h-full w-full object-cover" />
    </div>
  );
  return link ? <a href={link} className="site-focus block rounded-xl">{image}</a> : image;
}
