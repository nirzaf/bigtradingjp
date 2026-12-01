import { createFileRoute, redirect } from '@tanstack/react-router';
import AdminWorkspace from '../components/admin/AdminWorkspace';
import { getStaff } from '../server/staff';

export const Route = createFileRoute('/admin/')({
  headers: () => ({ 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex, nofollow' }),
  head: () => ({ meta: [{ title: 'Staff portal | BIG TRADING' }, { name: 'robots', content: 'noindex, nofollow' }] }),
  beforeLoad: async () => {
    const staff = await getStaff();
    if (!staff) throw redirect({ to: '/admin/login' });
    return { staff };
  },
  component: Admin,
});

function Admin() {
  const { staff } = Route.useRouteContext();
  return <AdminWorkspace administrator={staff.role === 'admin'} name={staff.name} />;
}
