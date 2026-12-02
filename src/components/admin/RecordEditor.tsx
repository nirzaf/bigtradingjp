import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useRouter } from '@tanstack/react-router';
import { initialBusinessCopy, useLanguage } from '../../contexts/LanguageContext';
import { businessDefaults, editableContent } from '../../utils/business';
import { AdminApiError, adminRequest, bilingualValue, formatTokyoDate, useAdminLookup, useAdminQuery, usePagedSearch } from './adminApi';
import { useAdminForm, useAdminNavigation } from './adminEditing';
import { FormFeedback, Pager, SectionLoading, SectionRefresh } from './AdminEditorControls';
import AssetPicker from './AssetPicker';
import MediaImage from '../ui/MediaImage';
import type { AdminAsset, AdminAudit, AdminBanner, AdminBrand, AdminCategory, AdminContent, AdminPage, AdminSection, AdminSetting } from '../../types/admin';
import type { Bilingual } from '../../db/schema';

const base = '/api/admin/records';
const mediaApi = '/api/admin/media';
const field = 'mt-1 block min-h-11 w-full rounded border border-slate-300 p-2';

type RecordRow = Partial<Omit<AdminCategory & AdminBrand, 'name'> & AdminBanner & AdminSetting & AdminContent & AdminAudit> & {
  name?: string | Bilingual;
};

const defaultCopy = Object.fromEntries(initialBusinessCopy().map(({ key, published }) => [key, published]));
const settingGroups = {
  identity: ['name', 'logo', 'favicon'], contact: ['address', 'phone', 'email', 'whatsapp', 'instagram'],
  hours: ['hours'], seo: ['seoTitle', 'seoDescription'],
};

export default function RecordEditor({ view, ja, heading }: { view: AdminSection; ja: boolean; heading: string }) {
  const { t } = useLanguage();
  const router = useRouter();
  const [editing, setEditing] = useState<RecordRow>();
  const [auditFilters, setAuditFilters] = useState({ action: '', target: '', actor: '', from: '', to: '' });
  const { text: query, setText: setQuery, query: q, page, setPage, settling } = usePagedSearch();
  const lookup = useAdminLookup();
  const filters = view === 'audit' ? auditFilters : {};
  const list = useAdminQuery<AdminPage<RecordRow>>(settling ? null : base + '?' + new URLSearchParams({ view, format: 'page', page: String(page), q, ...filters }));
  const rows = list.data?.rows;
  const [selectedAsset, setSelectedAsset] = useState<AdminAsset | null>(null);
  const [websiteAssets, setWebsiteAssets] = useState<AdminAsset[]>([]);
  const [error, setError] = useState<unknown>();
  const [notice, setNotice] = useState('');
  const [opening, setOpening] = useState(false);
  const prepare = useRef<AbortController | null>(null);
  useEffect(() => () => prepare.current?.abort(), []);
  const keyed = view === 'content' || view === 'settings';

  async function open(candidate: RecordRow) {
    if (prepare.current) return;
    const controller = new AbortController();
    prepare.current = controller;
    setOpening(true);
    setError(undefined);
    setNotice('');
    try {
      const row = keyed && candidate.key
        ? (await adminRequest<RecordRow | null>(base + '?' + new URLSearchParams({ view, format: 'by-key', key: candidate.key }), undefined, controller.signal)) ?? candidate
        : candidate;
      let current: AdminAsset | undefined;
      let website: AdminAsset[] = [];
      const id = row.imageId ?? row.logoId;
      if (id) {
        [current] = await lookup<AdminAsset[]>(mediaApi + '?' + new URLSearchParams({ view: 'by-id', id }), controller.signal);
      } else if (view === 'settings' && ['logo', 'favicon'].includes(row.key ?? '')) {
        const urls = [...new Set(Object.values(row.value ?? {}).filter((value) => value.startsWith('https://')))];
        if (urls.length) {
          const params = new URLSearchParams({ view: 'by-url' });
          for (const url of urls) params.append('url', url);
          website = await lookup<AdminAsset[]>(mediaApi + '?' + params, controller.signal);
        }
      }
      if (!controller.signal.aborted) { setSelectedAsset(current ?? null); setWebsiteAssets(website); setEditing(row); }
    } catch (failure) { if (!controller.signal.aborted) setError(failure); }
    finally {
      if (prepare.current === controller) { prepare.current = null; setOpening(false); }
    }
  }

  const finish = () => { setEditing(undefined); list.refresh(); };
  const saved = () => {
    finish();
    setNotice(t('admin.saved'));
    if (keyed || view === 'banners') void router.invalidate();
  };
  return <section className="space-y-4">
    <div className="flex items-center justify-between gap-2"><h2 className="text-2xl font-semibold">{heading}</h2>
      {view !== 'audit' && !keyed && !editing && <button type="button" className="btn btn-primary min-h-11" disabled={opening} onClick={() => void open({})}>{t('admin.add')}</button>}
    </div>
    {!editing && rows && <SectionRefresh refreshing={list.refreshing} refresh={list.refresh} disabled={opening || settling} />}
    <FormFeedback error={error ?? list.error} />
    {notice && <p role="status">{notice}</p>}
    {(list.loading || opening || settling) && <SectionLoading />}
    {editing ? <RecordForm view={view} row={editing} initialAsset={selectedAsset} initialWebsiteAssets={websiteAssets}
      onClose={() => setEditing(undefined)} onSaved={saved} onReload={finish} /> : <>
      {keyed && <label className="block">{t(view === 'settings' ? 'admin.chooseSetting' : 'admin.chooseCopy')}
        <select className={field} value="" disabled={opening} onChange={(event) => { if (event.currentTarget.value) void open({ key: event.currentTarget.value }); }}>
          <option value="">—</option>
          {view === 'settings' ? Object.entries(settingGroups).map(([group, keys]) => <optgroup key={group} label={t('admin.settingGroup.' + group)}>
            {keys.map((key) => <option key={key} value={key}>{t('admin.setting.' + key)}</option>)}
          </optgroup>) : Object.keys(defaultCopy).map((key) => <option key={key} value={key}>{key}</option>)}
        </select>
      </label>}
      <label className="block">{t('admin.search')}<input type="search" className={field} value={query} maxLength={100}
        onChange={(event) => setQuery(event.currentTarget.value)} /></label>
      {view === 'audit' && <fieldset className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {(['actor', 'target', 'action', 'from', 'to'] as const).map((key) => <label key={key}>{t('admin.auditFilter.' + key)}
          <input type={key === 'from' || key === 'to' ? 'date' : 'text'} className={field} value={auditFilters[key]}
            onChange={(event) => { const value = event.currentTarget.value; setAuditFilters((current) => ({ ...current, [key]: value })); setPage(0); }} />
        </label>)}
      </fieldset>}
      {!!list.error && <button type="button" className="min-h-11 underline" onClick={list.refresh}>{t('admin.retry')}</button>}
      <ul className="divide-y rounded border bg-white">
        {rows?.map((row) => <li className="flex items-center justify-between gap-3 p-3" key={row.id || row.key}>
          <span className="break-words">{view === 'audit' && row.createdAt ? [formatTokyoDate(row.createdAt, ja) + ' JST', row.actorName || t('admin.unavailable'), row.target, row.targetReference || row.targetId, row.action].filter(Boolean).join(' · ') :
            row.key ? view === 'settings' && Object.prototype.hasOwnProperty.call(businessDefaults, row.key) ? t('admin.setting.' + row.key) : row.key :
              (typeof row.name === 'string' ? row.name : (ja ? row.name?.ja : row.name?.en) || row.name?.en || (ja ? row.title?.ja : row.title?.en) || row.title?.en)}</span>
          {view !== 'audit' && (view !== 'settings' || Object.prototype.hasOwnProperty.call(businessDefaults, row.key ?? '')) &&
            (view !== 'content' || editableContent(row.key ?? '')) && <button type="button" className="min-h-11 px-3 text-primary-800"
              disabled={opening || list.loading || list.refreshing || settling} onClick={() => void open(row)}>{t('admin.edit')}</button>}
        </li>)}
        {rows?.length === 0 && <li className="p-3">{t('admin.empty')}</li>}
      </ul>
      <Pager page={page} more={!!list.data?.more} busy={opening || list.loading || list.refreshing || settling} change={setPage} />
    </>}
  </section>;
}

function RecordForm({ view, row, initialAsset, initialWebsiteAssets, onClose, onSaved, onReload }: {
  view: AdminSection; row: RecordRow; initialAsset: AdminAsset | null; initialWebsiteAssets: AdminAsset[];
  onClose: () => void; onSaved: () => void; onReload: () => void;
}) {
  const { t } = useLanguage();
  const { attach, pending, start, finish, markSaved, copyValues } = useAdminForm();
  const canLeave = useAdminNavigation();
  const [error, setError] = useState<unknown>();
  const [assetId, setAssetId] = useState<string | null>(row.imageId ?? row.logoId ?? null);
  const [asset, setAsset] = useState(initialAsset);
  const settings = view === 'settings';
  const content = view === 'content';
  const brand = view === 'brands';
  const banner = view === 'banners';
  const category = view === 'categories';
  const key = row.key ?? '';
  const liveCopy = row.published ?? defaultCopy[key];
  const title = row.value ?? row.draft ?? liveCopy ?? row.title ?? (typeof row.name === 'string' ? { en: row.name } : row.name) ?? businessDefaults[key];
  const [en, setEn] = useState(title?.en ?? '');
  const [jp, setJp] = useState(title?.ja ?? '');
  const [websiteAssets, setWebsiteAssets] = useState(initialWebsiteAssets);
  const chooseWebsiteImage = settings && ['logo', 'favicon'].includes(key);
  const inputType = key === 'email' ? 'email' : key === 'phone' || key === 'whatsapp' ? 'tel' : key === 'instagram' ? 'url' : 'text';
  const changeAsset = (items: AdminAsset[]) => { setAsset(items[0]); setAssetId(items[0].id); };

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const val = (name: string) => String(data.get(name) ?? '');
    const publication = val('publication');
    const publish = (event.nativeEvent as SubmitEvent).submitter?.getAttribute('value') === 'publish';
    if ((publish || (banner && publication === 'published' && row.publication !== 'published')) && !window.confirm(t('admin.confirmPublish'))) return;
    if (banner && row.publication === 'published' && publication !== 'published' &&
      !window.confirm(t(publication === 'archived' ? 'admin.confirmArchive' : 'admin.confirmUnpublish'))) return;
    if (!start()) return;
    setError(undefined);
    try {
      const pair = bilingualValue(en, brand ? '' : jp, 'value', title);
      if (!pair) throw new AdminApiError('INVALID_INPUT', 400, { en: 'EN_REQUIRED' });
      const description = bilingualValue(val('description'), val('descriptionJa'), 'description', row.description);
      const common = { id: row.id, expectedRevision: row.revision, visible: data.has('visible'), sortOrder: Number(val('sortOrder') || '0') };
      let record: unknown;
      if (category) record = { ...common, action: 'category', slug: val('slug'), filter: val('filter'), name: pair, description, imageId: assetId };
      if (brand) record = { ...common, action: 'brand', name: pair.en, description, logoId: assetId };
      if (banner) record = { ...common, action: 'banner', title: pair, imageId: assetId, href: val('href') || null, publication };
      if (settings || content) record = { action: settings ? 'setting' : 'content', key, value: pair, publish,
        ...(row.revision === undefined ? { create: true } : { expectedRevision: row.revision }) };
      await adminRequest(base, record);
      markSaved();
      onSaved();
    } catch (failure) { setError(failure); }
    finally { finish(); }
  }

  function textField(locale: 'en' | 'ja') {
    const isEnglish = locale === 'en';
    const value = isEnglish ? en : jp;
    const setValue = isEnglish ? setEn : setJp;
    const image = websiteAssets.find((item) => item.url === value);
    const multiline = !settings || ['address', 'hours', 'seoDescription'].includes(key);
    return <div className="space-y-2" key={locale}>
      <label className="block">{t(isEnglish ? 'admin.english' : 'admin.japanese')}
        {multiline ? <textarea name={locale} className={field} value={value} maxLength={settings ? 1000 : 20000}
          onChange={(event) => setValue(event.currentTarget.value)} required={isEnglish} /> :
          <input name={locale} type={inputType} readOnly={chooseWebsiteImage} className={field} value={value} maxLength={1000}
            onChange={(event) => setValue(event.currentTarget.value)} required={isEnglish} />}
      </label>
      {chooseWebsiteImage && <div className="flex flex-wrap items-center gap-2">
        {(image || value.startsWith('/images/')) && <MediaImage src={image?.url ?? value} alt="" width={160} sizes="72px" className="h-[72px] w-[72px] rounded object-cover" />}
        {value && !image && value.startsWith('https://') && <p>{t('admin.unavailable')} · {t('admin.keepAssociation')}</p>}
        <AssetPicker verifiedOnly onSelect={([picked]) => { setWebsiteAssets((previous) => [...previous, picked]); setValue(picked.url); }} />
        <button type="button" className="min-h-11 underline" onClick={() => setValue(isEnglish ? businessDefaults[key].en : '')}>
          {t(isEnglish ? 'admin.useDefault' : 'admin.removeAssociation')}
        </button>
      </div>}
    </div>;
  }

  return <form ref={attach} className="rounded border bg-white p-4" onSubmit={(event) => void save(event)}>
    <FormFeedback error={error} onReload={onReload} copyValues={copyValues} />
    <fieldset disabled={pending} className="min-w-0 space-y-3">
      {key && <h3 className="break-words font-semibold">{settings ? t('admin.setting.' + key) : key}</h3>}
      {content && <section className="rounded border bg-slate-50 p-3">
        <h4 className="font-semibold">{t(row.published ? 'admin.publishedCopy' : 'admin.defaultCopy')}</h4>
        <div className="mt-2 grid gap-3 sm:grid-cols-2">
          <p className="whitespace-pre-wrap break-words">{liveCopy?.en || '—'}</p>
          <p className="whitespace-pre-wrap break-words">{liveCopy?.ja || liveCopy?.en || '—'}</p>
        </div>
      </section>}
      {content && <h4 className="font-semibold">{t('admin.draftCopy')}</h4>}
      <div className="grid gap-3 sm:grid-cols-2">{textField('en')}{!brand && textField('ja')}</div>
      {(category || brand) && <>
        <label className="block">{t('admin.product.descriptionEn')}<textarea name="description" className={field} defaultValue={row.description?.en} /></label>
        <label className="block">{t('admin.product.descriptionJa')}<textarea name="descriptionJa" className={field} defaultValue={row.description?.ja} /></label>
        <label><input type="checkbox" name="visible" defaultChecked={row.visible ?? true} /> {t('admin.record.visible')}</label>
      </>}
      {category && <>
        <label className="block">{t('admin.record.slug')}<input name="slug" className={field} defaultValue={row.slug} required /></label>
        <label className="block">{t('admin.record.filter')}<input name="filter" className={field} defaultValue={row.filter} readOnly={!!row.id} required /></label>
      </>}
      {banner && <>
        <label className="block">{t('admin.record.href')}<input name="href" className={field} maxLength={500} defaultValue={row.href ?? ''} /></label>
        <label className="block">{t('admin.product.visibility')}<select name="publication" className={field} defaultValue={row.publication ?? 'draft'}>
          {['draft','published','archived'].map((name) => <option value={name} key={name}>{t('admin.publication.' + name)}</option>)}
        </select></label>
        {!assetId && <p role="status">{t('admin.missingPhoto')}</p>}
      </>}
      {(banner || category) && <label className="block">{t('admin.record.order')}<input name="sortOrder" className={field} type="number" min="0" max="9999" defaultValue={row.sortOrder ?? 0} /></label>}
      {(banner || category || brand) && <div className="space-y-2">
        <input type="hidden" name="asset" value={assetId ?? ''} />
        {asset && <div className="flex items-center gap-2">
          <MediaImage src={asset.url} alt="" width={160} sizes="72px" className="h-[72px] w-[72px] rounded object-cover" />
          <span className="min-w-0 break-all">{asset.fileName}</span>
        </div>}
        {assetId && !asset && <p>{t('admin.unavailable')} · {assetId}. {t('admin.keepAssociation')}</p>}
        <div className="flex flex-wrap gap-2">
          <AssetPicker onSelect={changeAsset} disabled={pending} />
          {assetId && <button type="button" className="min-h-11 px-3 underline" onClick={() => { setAsset(null); setAssetId(null); }}>{t('admin.removeImage')}</button>}
        </div>
      </div>}
      <button type="submit" className="btn btn-primary min-h-11">{pending ? t('admin.saving') : t(content ? 'admin.saveDraft' : 'admin.save')}</button>
      {content && <button type="submit" value="publish" className="btn btn-secondary ml-2 min-h-11">{t('admin.publishNow')}</button>}
      <button type="button" className="min-h-11 px-4" onClick={() => { if (canLeave()) onClose(); }}>{t('admin.cancel')}</button>
    </fieldset>
  </form>;
}
