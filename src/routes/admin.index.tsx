import { createFileRoute, redirect } from '@tanstack/react-router';
import AdminWorkspace from '../components/admin/AdminWorkspace';
import { getStaff } from '../server/staff';
import { staffSections, validateAdminSearch } from '../types/admin';

export const Route = createFileRoute('/admin/')({
  validateSearch: validateAdminSearch,
  headers: () => ({ 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex, nofollow' }),
  head: () => ({ meta: [{ title: 'Staff portal | BIG TRADING' }, { name: 'robots', content: 'noindex, nofollow' }] }),
  beforeLoad: async ({ search }) => {
    const staff = await getStaff();
    if (!staff) throw redirect({ to: '/admin/login' });
    if (staff.role !== 'admin' && search.section && !staffSections.includes(search.section)) throw redirect({ to: '/admin', search: {} });
    return { staff };
  },
  component: Admin,
});

function Admin() {
  const { staff } = Route.useRouteContext();
  return <AdminWorkspace key={staff.id + ':' + staff.role} administrator={staff.role === 'admin'} name={staff.name} staffId={staff.id} search={Route.useSearch()} />;
}
