export const siteOrigin = 'https://www.bigtradingjp.com';

export function pageHead(path: string, title: string, description?: string, image = '/images/logo.png') {
  const url = new URL(path, siteOrigin).href;
  const imageUrl = new URL(image, siteOrigin).href;

  return {
    meta: [
      { title },
      { name: 'title', content: title },
      { property: 'og:title', content: title },
      { property: 'og:url', content: url },
      { property: 'og:image', content: imageUrl },
      { name: 'twitter:title', content: title },
      { name: 'twitter:url', content: url },
      { name: 'twitter:image', content: imageUrl },
      ...(description ? [
        { name: 'description', content: description },
        { property: 'og:description', content: description },
        { name: 'twitter:description', content: description },
      ] : []),
    ],
    links: [{ rel: 'canonical', href: url }],
  };
}
