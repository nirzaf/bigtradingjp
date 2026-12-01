import { createFileRoute } from '@tanstack/react-router';
import AboutPage from '../pages/AboutPage';
import { pageHead } from '../utils/siteMetadata';

export const Route = createFileRoute('/about')({
  head: () => pageHead('/about', 'About | BIG TRADING'),
  component: AboutPage,
});
