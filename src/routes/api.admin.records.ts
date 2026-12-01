import { createFileRoute } from '@tanstack/react-router';
import { adminRequest } from '../server/admin.server';

export const Route = createFileRoute('/api/admin/records')({
  server: { handlers: {
    GET: ({ request }) => adminRequest(request),
    POST: ({ request }) => adminRequest(request),
  } },
});
