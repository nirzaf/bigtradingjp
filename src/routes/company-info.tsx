import { createFileRoute } from '@tanstack/react-router';
import CompanyInfoPage from '../pages/CompanyInfoPage';
import { pageHead } from '../utils/siteMetadata';

export const Route = createFileRoute('/company-info')({
  head: () => pageHead('/company-info', 'Company Information | BIG TRADING'),
  component: CompanyInfoPage,
});
