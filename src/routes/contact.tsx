import { createFileRoute } from '@tanstack/react-router';
import ContactPage from '../pages/ContactPage';
import { pageHead } from '../utils/siteMetadata';

export const Route = createFileRoute('/contact')({
  head: () => pageHead('/contact', 'Contact | BIG TRADING'),
  component: ContactPage,
});
