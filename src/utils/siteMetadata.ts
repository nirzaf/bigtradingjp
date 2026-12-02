export const siteOrigin = 'https://www.bigtradingjp.com';

const scriptEscapes: Record<string, string> = {
  '<': '\\u003c', '>': '\\u003e', '&': '\\u0026', '\u2028': '\\u2028', '\u2029': '\\u2029',
};

export function scriptSafeJson(value: object) {
  return JSON.stringify(value).replace(/[<>&\u2028\u2029]/g, (character) => scriptEscapes[character]);
}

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
