import { createFileRoute } from '@tanstack/react-router';
import ContactPage from '../pages/ContactPage';
import { pageHead } from '../utils/siteMetadata';

const validateSearch = (search: Record<string, unknown>): { product?: string } => {
  const product = typeof search.product === 'number' && Number.isSafeInteger(search.product) ? String(search.product) : search.product;
  return { product: typeof product === 'string' && product.length <= 100 ? product : undefined };
};

export const Route = createFileRoute('/contact')({
  validateSearch,
  head: () => pageHead('/contact', 'Contact | BIG TRADING'),
  component: ContactRoute,
});

function ContactRoute() {
  const { product } = Route.useSearch();
  return <ContactPage productId={product} />;
}
