import { createFileRoute } from '@tanstack/react-router';
import { getAuth } from '../server/auth.server';

const getPaths = new Set(['get-session', 'ok']);
const postPaths = new Set(['sign-in/email', 'sign-out']);

function handle(request: Request) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/^\/api\/auth\//, '');
  const allowed = request.method === 'GET' ? getPaths : postPaths;
  if (!allowed.has(path)) return new Response(null, { status: 404 });
  if (request.method === 'POST' && request.headers.get('Origin') !== url.origin) {
    return new Response(null, { status: 403, headers: { 'Cache-Control': 'private, no-store' } });
  }
  return getAuth().handler(request);
}

export const Route = createFileRoute('/api/auth/$')({
  server: { handlers: { GET: ({ request }) => handle(request), POST: ({ request }) => handle(request) } },
});
