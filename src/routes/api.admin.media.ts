import { createFileRoute } from '@tanstack/react-router';
import { mediaRequest } from '../server/media.server';
export const Route = createFileRoute('/api/admin/media')({
  server: { handlers: {
    GET: ({ request }) => mediaRequest(request),
    POST: ({ request }) => mediaRequest(request),
  } },
});
