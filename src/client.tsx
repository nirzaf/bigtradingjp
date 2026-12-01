import { StrictMode, startTransition } from 'react';
import { hydrateRoot } from 'react-dom/client';
import { StartClient } from '@tanstack/react-start/client';

// Old shared links used a hash route. Request its own document before hydrating.
const { hash, origin } = window.location;
const legacyPath = hash.startsWith('#/') ? hash.slice(1) : '';
const destination = legacyPath && !legacyPath.startsWith('//') ? new URL(`${origin}${legacyPath}`) : null;

if (destination?.origin === origin && !destination.hash.startsWith('#/')) {
  window.location.replace(destination.href);
} else {
  startTransition(() => {
    hydrateRoot(document, <StrictMode><StartClient /></StrictMode>);
  });
}
