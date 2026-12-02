import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useRouter } from '@tanstack/react-router';
import { Archive, Building2, FileText, Images, LayoutDashboard, List, Mail, Menu, NotebookPen, Tags, Users } from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import MediaLibrary from './MediaLibrary';
import ProductEditor from './ProductEditor';
import EnquiryEditor from './EnquiryEditor';
import RecordEditor from './RecordEditor';
import UserEditor from './UserEditor';
import LanguageSwitcher from '../ui/LanguageSwitcher';
import { AdminApiError, AdminReadProvider, adminMessage, adminRequest, adminResourcesChanged, adminSessionExpired, createAdminReads, formatTokyoDate, useAdminQuery, type AdminReadResource } from './adminApi';
import { AdminEditProvider, useWorkspaceEditGuard } from './adminEditing';
import { SectionLoading, SectionRefresh } from './AdminEditorControls';
import { useAdminUploads } from './useAdminUploads';
import { type AdminDashboard, type AdminSearch, type AdminSection, staffSections, validateAdminSearch } from '../../types/admin';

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

export default function AdminWorkspace({ administrator, name, staffId, search }: {
  administrator: boolean; name: string; staffId: string; search: AdminSearch;
}) {
  const { language, t } = useLanguage();
  const ja = language === 'ja';
  const router = useRouter();
  const view = search.section ?? 'dashboard';
  const [openView, setOpenView] = useState<AdminSection | null>(null);
  const open = openView === view;
  const [reads] = useState(createAdminReads);
  const [resourceVersions, setResourceVersions] = useState<Partial<Record<AdminReadResource, number>>>({});
  const [sessionVersion, setSessionVersion] = useState(0);
  const [privateVersion, setPrivateVersion] = useState(0);
  const navigation = useRef<Partial<Record<AdminSection, AdminSearch>>>({});
  const [error, setError] = useState('');
  const [expired, setExpired] = useState(false);
  const [exitPending, setExitPending] = useState(false);
  const signingOut = useRef(false);
  const invalidate = useCallback((resources: readonly AdminReadResource[]) => {
    reads.clear(resources);
    setResourceVersions((previous) => {
      const versions = { ...previous };
      for (const resource of resources) versions[resource] = (versions[resource] ?? 0) + 1;
      return versions;
    });
  }, [reads]);
  const uploadComplete = useCallback(() => invalidate(['media']), [invalidate]);
  const uploads = useAdminUploads(administrator && !expired, uploadComplete);
  const { clear: clearUploads } = uploads;
  const guard = useWorkspaceEditGuard(
    () => window.confirm(t('admin.discard')),
    () => setError(t('admin.finishSaving')),
    signingOut,
  );
  useEffect(() => {
    const showRecovery = () => {
      reads.clear();
      clearUploads();
      setSessionVersion((value) => value + 1);
      setExpired(true);
    };
    const resourcesChanged = (event: Event) => invalidate((event as CustomEvent<AdminReadResource[]>).detail);
    window.addEventListener(adminSessionExpired, showRecovery);
    window.addEventListener(adminResourcesChanged, resourcesChanged);
    return () => {
      reads.clear();
      window.removeEventListener(adminSessionExpired, showRecovery);
      window.removeEventListener(adminResourcesChanged, resourcesChanged);
    };
  }, [clearUploads, invalidate, reads]);
  useEffect(() => { if (!expired) navigation.current[view] = search; }, [expired, search, view]);

  function changeSearch(next: AdminSearch, replace = false) {
    void router.navigate({ to: '/admin', search: next, replace, resetScroll: false });
  }
  function changeSection(section: AdminSection) {
    if (section === view) { setOpenView(null); return; }
    const current = router.parseLocation(router.history.location);
    if (!expired && (current.pathname === '/admin' || current.pathname === '/admin/')) {
      // The URL can already contain a new filter while the route guard is still settling.
      const committedSearch = validateAdminSearch(current.search);
      navigation.current[committedSearch.section ?? 'dashboard'] = committedSearch;
    }
    setError('');
    changeSearch(navigation.current[section] ?? (section === 'dashboard' ? {} : { section }));
  }

  async function signOut() {
    if (!guard.canNavigate()) return;
    if (uploads.items.some((item) => ['queued', 'uploading'].includes(item.state)) && !window.confirm(t('admin.confirmLeavingUploads'))) return;
    signingOut.current = true;
    setExitPending(true);
    setError('');
    try {
      await adminRequest('/api/auth/sign-out', {});
      reads.clear();
      clearUploads();
      navigation.current = {};
      setPrivateVersion((value) => value + 1);
      setSessionVersion((value) => value + 1);
      await router.navigate({ to: '/admin/login', ignoreBlocker: true });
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
      const member = await adminRequest<{ id: string; role: string }>(base + '?view=session');
      if (member.id !== staffId || (member.role === 'admin') !== administrator) {
        reads.clear();
        window.location.reload();
        return;
      }
      setExpired(false);
    } catch (failure) {
      if (failure instanceof AdminApiError && failure.status === 401) {
        navigation.current = {};
        setPrivateVersion((value) => value + 1);
      }
      setError(adminMessage(failure, language));
    }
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
          <p className="min-w-0 break-words text-sm font-semibold">{!expired && name}</p>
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
          <AdminReadProvider value={{ reads, resourceVersions, sessionVersion, paused: expired }}>
            <div key={privateVersion} hidden={expired} inert={expired}>
              {view === 'dashboard' && <Dashboard ja={ja} />}
              {view === 'media' && <MediaLibrary uploads={uploads} administrator={administrator}
                search={search} onSearch={(next) => changeSearch(next, next.q !== search.q)} />}
              {view === 'products' && <ProductEditor search={search} uploads={uploads} administrator={administrator}
                onSearch={(next) => changeSearch(next, next.q !== search.q)} />}
              {view === 'enquiries' && <EnquiryEditor search={search} onSearch={(next) => changeSearch(next, next.q !== search.q)} ja={ja} />}
              {view === 'users' && <UserEditor />}
              {view !== 'users' && (!staffSections.includes(view) || view === 'categories' || view === 'brands')
                ? <RecordEditor key={view} view={view} ja={ja} heading={t('admin.section.' + view)} /> : null}
            </div>
          </AdminReadProvider>
        </main>
      </div>
    </div>
  </AdminEditProvider>;
}

function Dashboard({ ja }: { ja: boolean }) {
  const { data, error, refresh, refreshing } = useAdminQuery<AdminDashboard>(base + '?view=dashboard');
  const { language, t } = useLanguage();
  if (!data) return error
    ? <p role="alert">{adminMessage(error, language)} <button type="button" className="min-h-11 underline" onClick={refresh}>{t('admin.retry')}</button></p>
    : <SectionLoading />;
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
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-2xl font-semibold">{t('admin.section.dashboard')}</h2>
      <SectionRefresh refreshing={refreshing} refresh={refresh} />
    </div>
    {!!error && <p role="alert">{adminMessage(error, language)}</p>}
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
