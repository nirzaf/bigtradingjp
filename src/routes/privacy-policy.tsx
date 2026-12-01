import { createFileRoute } from '@tanstack/react-router';
import PrivacyPolicyPage from '../pages/PrivacyPolicyPage';
import { pageHead } from '../utils/siteMetadata';

export const Route = createFileRoute('/privacy-policy')({
  head: () => pageHead('/privacy-policy', 'Privacy Policy | BIG TRADING'),
  component: PrivacyPolicyPage,
});
