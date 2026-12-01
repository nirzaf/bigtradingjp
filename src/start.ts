import { createMiddleware, createStart } from '@tanstack/react-start';

const adminHostMiddleware = createMiddleware().server(({ request, next }) => {
  const { hostname, pathname } = new URL(request.url);
  if (hostname !== 'admin.bigtradingjp.com') return next();

  const headers = {
    'Cache-Control': 'private, no-store',
    'X-Robots-Tag': 'noindex, nofollow',
  };
  if (pathname === '/') {
    return new Response(null, { status: 307, headers: { ...headers, Location: '/admin' } });
  }
  if (
    pathname === '/admin' ||
    ['/admin/', '/api/admin/', '/api/auth/', '/_serverFn/', '/assets/', '/images/'].some(
      (prefix) => pathname.startsWith(prefix),
    ) ||
    pathname === '/favicon.ico'
  ) return next();

  return new Response('Not found', { status: 404, headers });
});

export const startInstance = createStart(() => ({ requestMiddleware: [adminHostMiddleware] }));
