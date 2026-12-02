import { lazy, Suspense } from 'react';

const FloatingLanguageSwitcher = lazy(() => import('../ui/FloatingLanguageSwitcher'));

export default function StaffLanguageControl() {
  return <Suspense><FloatingLanguageSwitcher /></Suspense>;
}
