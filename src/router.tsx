import { createRouter } from '@tanstack/react-router';
import { routeTree } from './routeTree.gen';
import type { SiteSurface } from './routes/__root';

export function getRouter() {
  const currentSurface = (): SiteSurface | undefined => router.state.matches.find((match) => match.routeId === '__root__')?.loaderData?.surface;
  const router = createRouter({ routeTree, scrollRestoration: true, context: { currentSurface } });
  return router;
}

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof getRouter>;
  }
}
