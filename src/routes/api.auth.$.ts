import { createFileRoute } from '@tanstack/react-router';
import { getAuth } from '../server/auth.server';

const getPaths = new Set(['get-session', 'ok']);
const postPaths = new Set(['sign-in/email', 'sign-out']);

async function handle(request: Request) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/^\/api\/auth\//, '');
  const allowed = request.method === 'GET' ? getPaths : postPaths;
  if (!allowed.has(path)) return new Response(null, { status: 404, headers: { 'Cache-Control': 'private, no-store' } });
  if (request.method === 'POST' && request.headers.get('Origin') !== url.origin) {
    return new Response(null, { status: 403, headers: { 'Cache-Control': 'private, no-store' } });
  }
  const result = await getAuth().handler(request);
  const headers = new Headers(result.headers);
  headers.set('Cache-Control', 'private, no-store');
  return new Response(result.body, { status: result.status, headers });
}

export const Route = createFileRoute('/api/auth/$')({
  server: { handlers: { GET: ({ request }) => handle(request), POST: ({ request }) => handle(request) } },
});
