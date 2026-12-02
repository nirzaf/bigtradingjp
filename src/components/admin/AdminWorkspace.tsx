import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
import { Archive, Building2, FileText, Images, LayoutDashboard, List, Mail, Menu, NotebookPen, Tags, Users } from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import MediaLibrary from './MediaLibrary';
import ProductEditor from './ProductEditor';
import EnquiryEditor from './EnquiryEditor';
import RecordEditor from './RecordEditor';
import UserEditor from './UserEditor';
import LanguageSwitcher from '../ui/LanguageSwitcher';
import { adminMessage, adminRequest, adminSessionExpired, formatTokyoDate, useAdminQuery } from './adminApi';
import { AdminEditProvider, useWorkspaceEditGuard } from './adminEditing';
import { useAdminUploads } from './useAdminUploads';
import { type AdminSearch, type AdminSection, staffSections } from '../../types/admin';

const base = '/api/admin/records';
const items = [
  ['dashboard', 'admin.section.dashboard', LayoutDashboard],
  ['products', 'admin.section.products', List],
  ['categories', 'admin.section.categories', Tags],
  ['brands', 'admin.section.brands', Archive],
  ['enquiries', 'admin.section.enquiries', Mail],
  ['media', 'admin.mediaLibrary', Images],
  ['content', 'admin.section.content', FileText],
  ['banners', 'admin.section.banners', Images],
  ['settings', 'admin.section.settings', Building2],
  ['users', 'admin.section.users', Users],
  ['audit', 'admin.section.audit', NotebookPen],
] as const;

export default function AdminWorkspace({ administrator, name, search }: { administrator: boolean; name: string; search: AdminSearch }) {
  const { language, t } = useLanguage();
  const ja = language === 'ja';
  const navigate = useNavigate();
  const view = search.section ?? 'dashboard';
  const [openView, setOpenView] = useState<AdminSection | null>(null);
  const open = openView === view;
  const [mediaVersion, setMediaVersion] = useState(0);
  const [error, setError] = useState('');
  const [expired, setExpired] = useState(false);
  const [exitPending, setExitPending] = useState(false);
  const signingOut = useRef(false);
  const uploadComplete = useCallback(() => setMediaVersion((value) => value + 1), []);
  const uploads = useAdminUploads(administrator, uploadComplete);
  const guard = useWorkspaceEditGuard(
    () => window.confirm(t('admin.discard')),
    () => setError(t('admin.finishSaving')),
    signingOut,
  );
  useEffect(() => {
    const showRecovery = () => setExpired(true);
    window.addEventListener(adminSessionExpired, showRecovery);
    return () => window.removeEventListener(adminSessionExpired, showRecovery);
  }, []);

  function changeSearch(next: AdminSearch, replace = false) {
    void navigate({ to: '/admin', search: next, replace, resetScroll: false });
  }
  function changeSection(section: AdminSection) {
    if (section === view) { setOpenView(null); return; }
    setError('');
    changeSearch(section === 'dashboard' ? {} : { section });
  }

  async function signOut() {
    if (!guard.canNavigate()) return;
    if (uploads.items.some((item) => ['queued', 'uploading'].includes(item.state)) && !window.confirm(t('admin.confirmLeavingUploads'))) return;
    signingOut.current = true;
    setExitPending(true);
    setError('');
    try {
      await adminRequest('/api/auth/sign-out', {});
      await navigate({ to: '/admin/login', ignoreBlocker: true });
    } catch (failure) {
      setError(adminMessage(failure, language));
    } finally {
      signingOut.current = false;
      setExitPending(false);
    }
  }

  async function checkSession() {
    setError('');
    try {
      await adminRequest(base + '?view=session');
      setExpired(false);
    } catch (failure) { setError(adminMessage(failure, language)); }
  }

  return <AdminEditProvider value={guard}>
    <div className="min-h-screen bg-slate-50 text-slate-900 md:grid md:grid-cols-[15rem_minmax(0,1fr)]">
      <aside className="bg-primary-900 text-white md:sticky md:top-0 md:h-screen">
        <div className="flex items-center justify-between px-4 py-3">
          <button type="button" className="min-h-11 text-lg font-bold tracking-wide" onClick={() => changeSection('dashboard')}>BIG TRADING</button>
          <button type="button" className="min-h-11 rounded px-2 md:hidden" aria-label={t('admin.menu')} aria-expanded={open}
            onClick={() => setOpenView(open ? null : view)}><Menu /></button>
        </div>
        <nav className={open ? 'block' : 'hidden md:block'} aria-label={t('admin.staffMenu')}>
          {items.filter(([key]) => administrator || staffSections.includes(key)).map(([key, label, Icon]) =>
            <button type="button" key={key} aria-current={view === key ? 'page' : undefined}
              onClick={() => changeSection(key)}
              className={`flex min-h-11 w-full items-center gap-3 px-4 text-left text-sm hover:bg-white/10 ${view === key ? 'border-l-4 border-accent-400 bg-white/15 font-semibold' : 'border-l-4 border-transparent'}`}>
              <Icon size={18} aria-hidden="true" />{t(label)}
            </button>)}
        </nav>
      </aside>
      <div className="min-w-0">
        <header className="flex flex-wrap items-center justify-between gap-x-3 border-b bg-white px-4 py-2 md:px-8">
          <p className="min-w-0 break-words text-sm font-semibold">{name}</p>
          <div className="flex items-center">
            <LanguageSwitcher showLabel={false} className="min-h-11 text-primary-800 hover:bg-slate-100" />
            <button type="button" className="min-h-11 px-3 disabled:opacity-50" disabled={exitPending}
              onClick={() => void signOut()}>{t('admin.signOut')}</button>
          </div>
        </header>
        <main className="mx-auto max-w-7xl p-4 pb-24 md:p-8">
          {expired && <div role="alert" className="mb-4 rounded border border-amber-300 bg-amber-50 p-3">
            <p>{t('admin.error.AUTH_REQUIRED')}</p>
            <div className="flex flex-wrap gap-2">
              <a className="btn btn-primary min-h-11" href="/admin/login" target="_blank" rel="noopener noreferrer">{t('admin.signInSeparate')}</a>
              <button type="button" className="min-h-11 px-3 underline" onClick={() => void checkSession()}>{t('admin.checkSession')}</button>
            </div>
          </div>}
          {error && <p role="alert" className="mb-3 text-red-700">{error}</p>}
          {view === 'dashboard' && <Dashboard ja={ja} />}
          {view === 'media' && <MediaLibrary uploads={uploads} version={mediaVersion} administrator={administrator} />}
          {view === 'products' && <ProductEditor search={search} uploads={uploads} administrator={administrator} onSearch={(next) => changeSearch(next, next.q !== search.q)} />}
          {view === 'enquiries' && <EnquiryEditor search={search} onSearch={(next) => changeSearch(next, next.q !== search.q)} ja={ja} />}
          {view === 'users' && <UserEditor />}
          {view !== 'users' && (!staffSections.includes(view) || view === 'categories' || view === 'brands')
            ? <RecordEditor key={view} view={view} ja={ja} heading={t('admin.section.' + view)} /> : null}
        </main>
      </div>
    </div>
  </AdminEditProvider>;
}

function Dashboard({ ja }: { ja: boolean }) {
  const { data, error, refresh } = useAdminQuery<{
    inventory: { stock: string; publication: string; total: number }[]; unresolved: number;
    recent: { id: string; subject: string; status: string; createdAt: string }[];
    missingPhotoDrafts: number; untranslatedDrafts: number;
  }>(base);
  const { language, t } = useLanguage();
  if (!data) return error
    ? <p role="alert">{adminMessage(error, language)} <button type="button" className="min-h-11 underline" onClick={refresh}>{t('admin.retry')}</button></p>
    : <p role="status">{t('admin.loading')}</p>;
  const sum = (predicate: (row: { stock: string; publication: string }) => boolean) =>
    data.inventory.filter(predicate).reduce((total, row) => total + row.total, 0);
  const cards: { caption: string; total: number; search: AdminSearch }[] = [
    { caption: t('admin.publication.published'), total: sum((row) => row.publication === 'published'), search: { section: 'products', publication: 'published' } },
    { caption: t('admin.publication.draft'), total: sum((row) => row.publication === 'draft'), search: { section: 'products', publication: 'draft' } },
    { caption: t('admin.stock.available'), total: sum((row) => row.stock === 'available'), search: { section: 'products', stock: 'available' } },
    { caption: t('admin.stock.sold'), total: sum((row) => row.stock === 'sold'), search: { section: 'products', stock: 'sold' } },
    { caption: t('admin.openEnquiries'), total: data.unresolved, search: { section: 'enquiries', openOnly: true } },
    { caption: t('admin.missingPhotoDrafts'), total: data.missingPhotoDrafts, search: { section: 'products', publication: 'draft', missingPhoto: true } },
    { caption: t('admin.untranslatedDrafts'), total: data.untranslatedDrafts, search: { section: 'products', publication: 'draft', untranslated: true } },
  ];
  return <section className="space-y-4">
    <h2 className="text-2xl font-semibold">{t('admin.section.dashboard')}</h2>
    <dl className="grid grid-cols-2 gap-3 md:grid-cols-3">
      {cards.map(({ caption, total, search }) => <div key={caption} className="rounded border bg-white p-4">
        <dt><Link className="min-h-11 underline" to="/admin" search={search}>{caption}</Link></dt><dd className="text-2xl font-bold">{total}</dd>
      </div>)}
    </dl>
    <h3 className="font-semibold">{t('admin.recentEnquiries')}</h3>
    <ul className="divide-y rounded border bg-white">
      {data.recent.map((row) => <li key={row.id} className="p-3 text-sm">
        <Link className="underline" to="/admin" search={{ section: 'enquiries', enquiryId: row.id }}>{row.subject}</Link>
        {' · ' + t('admin.enquiry.' + row.status) + ' · ' + formatTokyoDate(row.createdAt, ja)} JST
      </li>)}
    </ul>
  </section>;
}
