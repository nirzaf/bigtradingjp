import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
import { Archive, Building2, FileText, Images, LayoutDashboard, List, Mail, Menu, NotebookPen, Tags, Users } from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import MediaLibrary, { adminRequest, type Asset } from './MediaLibrary';
import ProductEditor from './ProductEditor';
import LanguageSwitcher from '../ui/LanguageSwitcher';
import { writeCsv } from '../../utils/inventoryCsv';
import type { Bilingual } from '../../db/schema';

const base = '/api/admin/records';
const items = [
  ['dashboard', 'Dashboard', 'ダッシュボード', LayoutDashboard],
  ['products', 'Products', '商品', List],
  ['categories', 'Categories', 'カテゴリー', Tags],
  ['brands', 'Brands', 'ブランド', Archive],
  ['enquiries', 'Enquiries', 'お問い合わせ', Mail],
  ['media', 'Media Library', 'メディアライブラリ', Images],
  ['content', 'Website Content', 'ウェブサイトの内容', FileText],
  ['banners', 'Promotional Banners', 'バナー', Images],
  ['settings', 'Company Settings', '会社設定', Building2],
  ['users', 'Users & Access', 'ユーザーとアクセス', Users],
  ['audit', 'Activity Log', '操作履歴', NotebookPen],
] as const;
type View = typeof items[number][0];
const publicStaffViews: View[] = ['dashboard', 'products', 'categories', 'brands', 'enquiries', 'media'];
const field = 'mt-1 block min-h-11 w-full rounded border border-slate-300 p-2';
const date = (value: string, ja: boolean) => new Intl.DateTimeFormat(ja ? 'ja-JP' : 'en-GB', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Tokyo',
}).format(new Date(value));

export default function AdminWorkspace({ administrator, name }: { administrator: boolean; name: string }) {
  const { language } = useLanguage();
  const ja = language === 'ja';
  const navigate = useNavigate();
  const [view, setView] = useState<View>('dashboard');
  const [assets, setAssets] = useState<Asset[]>([]);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(false);

  const refresh = useCallback(async () => {
    try {
      setAssets(await adminRequest<Asset[]>('/api/admin/media'));
    } catch {
      setError('Could not load media');
    }
  }, []);
  useEffect(() => {
    let current = true;
    void adminRequest<Asset[]>('/api/admin/media').then((data) => { if (current) setAssets(data); })
      .catch(() => { if (current) setError('Could not load media'); });
    return () => { current = false; };
  }, []);

  async function signOut() {
    const response = await fetch('/api/auth/sign-out', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    if (response.ok) await navigate({ to: '/admin/login' });
    else setError('Could not sign out');
  }

  return <div className="min-h-screen bg-slate-50 text-slate-900 md:grid md:grid-cols-[15rem_minmax(0,1fr)]">
    <aside className="bg-primary-900 text-white md:sticky md:top-0 md:h-screen">
      <div className="flex items-center justify-between px-4 py-3">
        <button type="button" className="min-h-11 text-lg font-bold tracking-wide" onClick={() => { setView('dashboard'); setOpen(false); }}>BIG TRADING</button>
        <button type="button" className="min-h-11 rounded px-2 md:hidden" aria-label={ja ? 'メニュー' : 'Menu'} aria-expanded={open} onClick={() => setOpen(!open)}><Menu /></button>
      </div>
      <nav className={open ? 'block' : 'hidden md:block'} aria-label={ja ? '管理メニュー' : 'Staff menu'}>
        {items.filter(([key]) => administrator || publicStaffViews.includes(key)).map(([key, en, jp, Icon]) =>
          <button type="button" key={key} aria-current={view === key ? 'page' : undefined}
            onClick={() => { setView(key); setOpen(false); }}
            className={`flex min-h-11 w-full items-center gap-3 px-4 text-left text-sm hover:bg-white/10 ${view === key ? 'border-l-4 border-accent-400 bg-white/15 font-semibold' : 'border-l-4 border-transparent'}`}>
            <Icon size={18} aria-hidden="true" />{ja ? jp : en}
          </button>)}
      </nav>
    </aside>
    <div className="min-w-0">
      <header className="flex flex-wrap items-center justify-between gap-x-3 border-b bg-white px-4 py-2 md:px-8">
        <p className="min-w-0 break-words text-sm font-semibold">{name}</p>
        <div className="flex items-center">
          <LanguageSwitcher showLabel={false} className="min-h-11 text-primary-800 hover:bg-slate-100" />
          <button type="button" className="min-h-11 px-3" onClick={() => void signOut()}>{ja ? 'ログアウト' : 'Sign out'}</button>
        </div>
      </header>
      <main className="mx-auto max-w-7xl p-4 pb-24 md:p-8">
        {error && <p role="alert" className="mb-3 text-red-700">{error}</p>}
        {view === 'dashboard' && <Dashboard ja={ja} />}
        {view === 'media' && <MediaLibrary assets={assets} refresh={refresh} administrator={administrator} ja={ja} />}
        {view === 'products' && <ProductEditor assets={assets} ja={ja} />}
        {view === 'enquiries' && <EnquiryEditor ja={ja} />}
        {view === 'users' && <UserEditor ja={ja} />}
        {view !== 'users' && (!publicStaffViews.includes(view) || view === 'categories' || view === 'brands')
          ? <RecordEditor key={view} view={view} assets={assets} ja={ja} /> : null}
      </main>
    </div>
  </div>;
}

function useRecords<T>(url: string) {
  const [data, setData] = useState<T>();
  const [revision, setRevision] = useState(0);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    void adminRequest<T>(url).then((result) => { if (active) setData(result); })
      .catch(() => { if (active) setError('Could not load records'); });
    return () => { active = false; };
  }, [url, revision]);
  return { data, error, setError, refresh: () => setRevision((value) => value + 1) };
}

function Dashboard({ ja }: { ja: boolean }) {
  const { data, error } = useRecords<{
    inventory: { stock: string; publication: string; total: number }[]; unresolved: number;
    recent: { id: string; subject: string; status: string; createdAt: string }[];
  }>(base);
  if (!data) return <p role="status">{error || (ja ? '読み込み中' : 'Loading dashboard')}</p>;
  const sum = (predicate: (row: { stock: string; publication: string }) => boolean) =>
    data.inventory.filter(predicate).reduce((total, row) => total + row.total, 0);
  const cards = [
    [ja ? '在庫あり' : 'Available', sum((row) => row.stock === 'available')],
    [ja ? '公開中' : 'Published', sum((row) => row.publication === 'published')],
    [ja ? '売却済み' : 'Sold', sum((row) => row.stock === 'sold')],
    [ja ? '下書き' : 'Drafts', sum((row) => row.publication === 'draft')],
    [ja ? '未解決' : 'Open enquiries', data.unresolved],
  ];
  return <section className="space-y-5">
    <h2 className="text-2xl font-semibold">{ja ? 'ダッシュボード' : 'Dashboard'}</h2>
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
      {cards.map(([name, value]) => <div className="rounded border bg-white p-4" key={name}>
        <p className="text-sm text-slate-600">{name}</p><p className="mt-2 text-3xl font-semibold">{value}</p>
      </div>)}
    </div>
    <section className="rounded border bg-white p-4">
      <h3 className="font-semibold">{ja ? '最近のお問い合わせ' : 'Recent enquiries'}</h3>
      {data.recent.length === 0 ? <p className="mt-3 text-sm">{ja ? 'お問い合わせはありません。' : 'There are no enquiries yet.'}</p>
        : <ul className="mt-2 divide-y">{data.recent.map((row) => <li className="py-2" key={row.id}>{row.subject} · {date(row.createdAt, ja)}</li>)}</ul>}
    </section>
  </section>;
}

function EnquiryEditor({ ja }: { ja: boolean }) {
  const [query, setQuery] = useState('');
  const { data, error, setError, refresh } = useRecords<{
    rows: { id: string; name: string; email: string; phone?: string; country?: string; subject: string; message: string; status: string; assigneeId?: string; productId?: string; createdAt: string }[];
    notes: { id: string; enquiryId: string; note?: string; kind: string; createdAt: string }[];
    staff: { id: string; name: string }[];
  }>(base + '?view=enquiries&q=' + encodeURIComponent(query));
  async function save(event: FormEvent<HTMLFormElement>, id: string) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    try {
      await adminRequest(base, { action: 'enquiry', id, status: values.get('status'), note: values.get('note'), assigneeId: values.get('assigneeId') || null });
      form.reset();
      refresh();
    } catch { setError('Could not save enquiry'); }
  }

  return <section className="space-y-4">
    <h2 className="text-2xl font-semibold">{ja ? 'お問い合わせ' : 'Enquiries'}</h2>
    <label className="block">{ja ? '件名またはメールで検索' : 'Search by subject or email'}<input className={field} value={query} onChange={(e) => setQuery(e.target.value)} /></label>
    {error && <p role="alert">{error}</p>}
    {!!data?.rows.length && <button className="min-h-11 underline" onClick={() => writeCsv('enquiries.csv', [
      ['Date','Name','Email','Phone','Country','Subject','Message','Status','Product'],
      ...data.rows.map((row) => [row.createdAt,row.name,row.email,row.phone,row.country,row.subject,row.message,row.status,row.productId]),
    ])}>{ja ? 'CSV を出力' : 'Export enquiries'}</button>}
    {data?.rows.length === 0 && <p>{ja ? 'お問い合わせはありません。' : 'No enquiries match.'}</p>}
    {data?.rows.map((row) => <details className="rounded border bg-white p-4" key={row.id}>
      <summary className="min-h-11 cursor-pointer font-medium">{row.subject} · {row.status} · {date(row.createdAt, ja)}</summary>
      <p className="break-words">{row.name} · <a className="underline" href={'mailto:' + row.email}>{row.email}</a>{row.phone ? ' · ' + row.phone : ''}{row.country ? ' · ' + row.country : ''}</p>
      {row.productId && <Link className="underline" to="/admin/products/preview/$productId" params={{ productId: row.productId }}>{ja ? '対象商品' : 'Linked product'}</Link>}
      <p className="my-3 whitespace-pre-wrap break-words">{row.message}</p>
      <ul className="my-3 space-y-1 text-sm">{data.notes.filter((note) => note.enquiryId === row.id).map((note) => <li key={note.id}>{date(note.createdAt, ja)} · {note.kind} {note.note}</li>)}</ul>
      <form className="grid gap-3 md:grid-cols-2" onSubmit={(event) => void save(event, row.id)} key={row.status + row.assigneeId}>
        <label>{ja ? '状態' : 'Status'}<select name="status" defaultValue={row.status} className={field}>
          {['new','contacted','in-progress','resolved','closed'].map((status) => <option key={status}>{status}</option>)}
        </select></label>
        <label>{ja ? '担当者' : 'Assignee'}<select name="assigneeId" defaultValue={row.assigneeId ?? ''} className={field}>
          <option value="">—</option>{data.staff.map((staff) => <option value={staff.id} key={staff.id}>{staff.name}</option>)}
        </select></label>
        <label className="md:col-span-2">{ja ? '社内メモ' : 'Internal note'}<textarea className={field} name="note" maxLength={3000} /></label>
        <button className="btn btn-primary min-h-11 justify-self-start">{ja ? '保存' : 'Save'}</button>
      </form>
    </details>)}
  </section>;
}

type Generic = {
  id?: string; key?: string; name?: string | Bilingual; title?: Bilingual; description?: Bilingual;
  draft?: Bilingual; published?: Bilingual; value?: Bilingual; slug?: string; filter?: string;
  imageId?: string; logoId?: string; href?: string; visible?: boolean; publication?: string; sortOrder?: number;
  action?: string; target?: string; targetId?: string; createdAt?: string;
};
function RecordEditor({ view, assets, ja }: { view: View; assets: Asset[]; ja: boolean }) {
  const { data, error, setError, refresh } = useRecords<Generic[]>(base + '?view=' + view);
  const [editing, setEditing] = useState<Generic | null>(null);
  const copy = items.find(([key]) => key === view);
  const heading = copy?.[ja ? 2 : 1] ?? '';
  const settings = view === 'settings';
  const content = view === 'content';
  const brand = view === 'brands';
  const banner = view === 'banners';
  const category = view === 'categories';
  const title = editing?.value ?? editing?.draft ?? editing?.published ?? editing?.title ??
    (typeof editing?.name === 'string' ? { en: editing.name } : editing?.name);
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const val = (name: string) => String(data.get(name) ?? '').trim();
    const pair = { en: val('en'), ja: val('ja') || undefined };
    const description = val('description') ? { en: val('description'), ja: val('descriptionJa') || undefined } : null;
    const asset = val('asset') || null;
    const common = { id: editing?.id, visible: data.has('visible'), sortOrder: Number(val('sortOrder') || '0') };
    let record: unknown;
    if (category) record = { ...common, action: 'category', slug: val('slug'), filter: val('filter'), name: pair, description, imageId: asset };
    if (brand) record = { ...common, action: 'brand', name: pair.en, description, logoId: asset };
    if (banner) record = { ...common, action: 'banner', title: pair, imageId: asset, href: val('href') || null, publication: val('publication') };
    if (settings || content) record = { action: settings ? 'setting' : 'content', key: val('key'), value: pair, publish: data.has('publish') };
    try {
      await adminRequest(base, record);
      setEditing(null);
      refresh();
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Could not save'); }
  }

  return <section className="space-y-4">
    <div className="flex items-center justify-between gap-2"><h2 className="text-2xl font-semibold">{heading}</h2>
      {view !== 'audit' && !editing && <button className="btn btn-primary min-h-11" onClick={() => setEditing({})}>{ja ? '追加' : 'Add'}</button>}
    </div>
    {error && <p role="alert" className="text-red-700">{error}</p>}
    {editing ? <form className="space-y-3 rounded border bg-white p-4" onSubmit={(event) => void save(event)}>
      {(settings || content) && <label className="block">{ja ? '項目' : 'Key'}<input name="key" className={field} defaultValue={editing.key} readOnly={!!editing.key} required /></label>}
      <label className="block">{ja ? '英語' : 'English'}<textarea name="en" className={field} defaultValue={title?.en} required /></label>
      {!brand && <label className="block">{ja ? '日本語' : 'Japanese'}<textarea name="ja" className={field} defaultValue={title?.ja} /></label>}
      {(category || brand) && <>
        <label className="block">{ja ? '説明（英語）' : 'Description (EN)'}<textarea name="description" className={field} defaultValue={editing.description?.en} /></label>
        <label className="block">{ja ? '説明（日本語）' : 'Description (JA)'}<textarea name="descriptionJa" className={field} defaultValue={editing.description?.ja} /></label>
        <label><input type="checkbox" name="visible" defaultChecked={editing.visible ?? true} /> {ja ? '表示' : 'Visible'}</label>
      </>}
      {category && <>
        <label className="block">Slug<input name="slug" className={field} defaultValue={editing.slug} required /></label>
        <label className="block">{ja ? '絞り込みキー' : 'Filter key'}<input name="filter" className={field} defaultValue={editing.filter} readOnly={!!editing.id} required /></label>
      </>}
      {banner && <>
        <label className="block">{ja ? 'リンク' : 'Link'}<input name="href" className={field} defaultValue={editing.href} /></label>
        <label className="block">{ja ? '公開状態' : 'Visibility'}<select name="publication" className={field} defaultValue={editing.publication ?? 'draft'}>
          {['draft','published','archived'].map((name) => <option key={name}>{name}</option>)}
        </select></label>
      </>}
      {(banner || category) && <label className="block">{ja ? '表示順' : 'Display order'}<input name="sortOrder" className={field} type="number" min="0" defaultValue={editing.sortOrder ?? 0} /></label>}
      {(banner || category || brand) && <label className="block">{ja ? 'ライブラリの画像' : 'Library image'}<select name="asset" className={field} defaultValue={editing.imageId || editing.logoId || ''}>
        <option value="">—</option>{assets.map((image) => <option value={image.id} key={image.id}>{image.fileName}</option>)}
      </select></label>}
      {content && <label className="block"><input type="checkbox" name="publish" /> {ja ? '即時公開' : 'Publish now'}</label>}
      <button className="btn btn-primary min-h-11">{ja ? '保存' : 'Save'}</button>
      <button type="button" className="min-h-11 px-4" onClick={() => setEditing(null)}>{ja ? 'キャンセル' : 'Cancel'}</button>
    </form> : <ul className="divide-y rounded border bg-white">
      {data?.map((row) => <li className="flex items-center justify-between gap-3 p-3" key={row.id || row.key}>
        <span>{view === 'audit' && row.createdAt ? date(row.createdAt, ja) + ' · ' + row.target + ' · ' + row.action :
          row.key || (typeof row.name === 'string' ? row.name : row.name?.en || row.title?.en)}</span>
        {view !== 'audit' && <button className="min-h-11 px-3 text-primary-800" onClick={() => setEditing(row)}>{ja ? '編集' : 'Edit'}</button>}
      </li>)}
      {data?.length === 0 && <li className="p-3">{ja ? '項目はありません。' : 'No records yet.'}</li>}
    </ul>}
  </section>;
}

function UserEditor({ ja }: { ja: boolean }) {
  type Member = { id: string; name: string; email: string; role: string; banned: boolean };
  const { data, error, setError, refresh } = useRecords<Member[]>(base + '?view=users');
  const [user, setUser] = useState<Partial<Member> | null>(null);
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    try {
      await adminRequest(base, {
        action: 'user', id: user?.id, name: fields.get('name'), email: fields.get('email'),
        role: fields.get('role'), password: fields.get('password') || undefined,
        enabled: fields.has('enabled'), revoke: fields.has('revoke'),
      });
      setUser(null);
      refresh();
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'Could not save user');
    }
  }
  return <section className="space-y-4">
    <div className="flex items-center justify-between gap-2"><h2 className="text-2xl font-semibold">{ja ? 'ユーザーとアクセス' : 'Users & Access'}</h2>
      {!user && <button className="btn btn-primary min-h-11" onClick={() => setUser({})}>{ja ? 'スタッフを追加' : 'Add staff member'}</button>}
    </div>
    {error && <p role="alert" className="text-red-700">{error}</p>}
    {user ? <form className="space-y-3 rounded border bg-white p-4" onSubmit={(event) => void save(event)}>
      <label className="block">{ja ? '氏名' : 'Name'}<input required name="name" defaultValue={user.name} className={field} /></label>
      <label className="block">{ja ? 'メール' : 'Email'}<input required name="email" type="email" defaultValue={user.email} className={field} /></label>
      <label className="block">{ja ? '権限' : 'Role'}<select name="role" defaultValue={user.role ?? 'staff'} className={field}>
        <option value="staff">{ja ? 'スタッフ' : 'Staff'}</option><option value="admin">{ja ? '管理者' : 'Administrator'}</option>
      </select></label>
      <label className="block">{ja ? '新しいパスワード' : 'New password'}<input name="password" type="password" minLength={12} maxLength={128} required={!user.id} autoComplete="new-password" className={field} /></label>
      <label className="block"><input type="checkbox" name="enabled" defaultChecked={!user.banned} /> {ja ? '有効' : 'Active'}</label>
      {user.id && <label className="block"><input type="checkbox" name="revoke" /> {ja ? 'すべてのセッションを終了' : 'Sign out all sessions'}</label>}
      <button className="btn btn-primary min-h-11">{ja ? '保存' : 'Save'}</button>
      <button type="button" className="min-h-11 px-4" onClick={() => setUser(null)}>{ja ? 'キャンセル' : 'Cancel'}</button>
    </form> : <ul className="divide-y rounded border bg-white">
      {data?.map((member) => <li key={member.id} className="flex flex-wrap items-center justify-between gap-3 p-3">
        <span>{member.name} · {member.email} · {member.role} · {member.banned ? (ja ? '無効' : 'Inactive') : (ja ? '有効' : 'Active')}</span>
        <button className="min-h-11 px-3 text-primary-800" onClick={() => setUser(member)}>{ja ? '編集' : 'Edit'}</button>
      </li>)}
    </ul>}
  </section>;
}
