import { createFileRoute, Link, notFound, redirect } from '@tanstack/react-router';
import VehicleDetailPage from '../pages/VehicleDetailPage';
import { previewProduct } from '../server/catalog';
import { getStaff } from '../server/staff';
import { useLanguage } from '../contexts/LanguageContext';
import { validateAdminSearch } from '../types/admin';

export const Route = createFileRoute('/admin/products/preview/$productId')({
  validateSearch: validateAdminSearch,
  headers: () => ({ 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex, nofollow' }),
  head: () => ({ meta: [{ title: 'Product preview | BIG TRADING' }, { name: 'robots', content: 'noindex, nofollow' }] }),
  beforeLoad: async () => { if (!await getStaff()) throw redirect({ to: '/admin/login' }); },
  loader: async ({ params, context }) => {
    const product = await previewProduct({ data: { id: params.productId, language: context.language } });
    if (!product) throw notFound();
    return product;
  },
  component: ProductPreview,
});
function ProductPreview() {
  const { language } = useLanguage();
  return <>
    <div className="flex items-center justify-between gap-4 bg-amber-100 px-5 py-3 text-amber-950">
      <p>{language === 'ja' ? '管理者プレビュー' : 'Staff preview'}</p>
      <Link to="/admin" search={Route.useSearch()} className="underline">{language === 'ja' ? '管理画面へ戻る' : 'Back to staff portal'}</Link>
    </div>
    <VehicleDetailPage vehicle={Route.useLoaderData()} preview />
  </>;
}
