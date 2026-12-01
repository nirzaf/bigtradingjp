import { createFileRoute } from '@tanstack/react-router';
import TermsOfServicePage from '../pages/TermsOfServicePage';
import { pageHead } from '../utils/siteMetadata';

export const Route = createFileRoute('/terms-of-service')({
  head: () => pageHead('/terms-of-service', 'Terms of Service | BIG TRADING'),
  component: TermsOfServicePage,
});
