import { useState } from 'react';
import { ImagePlus } from 'lucide-react';
import MediaImage from '../ui/MediaImage';
import AssetPicker from './AssetPicker';
import { useLanguage } from '../../contexts/LanguageContext';
import { adminMessage, adminRequest, formatTokyoDate, useAdminQuery, useDebouncedValue } from './adminApi';
import { useAdminForm } from './adminEditing';
import { Pager } from './AdminEditorControls';
import type { AdminAsset, AdminPage, AdminUploadRecovery, AdminUploadStatus, MediaUsage } from '../../types/admin';
import type { AdminUploads } from './useAdminUploads';

export { adminRequest } from './adminApi';
export type Asset = AdminAsset;

const endpoint = '/api/admin/media';

export function UploadControls({ uploads, batch, disabled, maxFiles = 10 }: { uploads: AdminUploads; batch?: string; disabled?: boolean; maxFiles?: number }) {
  const { t } = useLanguage();
  const items = batch ? uploads.items.filter((item) => item.batch === batch) : uploads.items;
  return <div className="space-y-2">
    <div className="flex flex-wrap items-center gap-2">
      <label className="btn btn-primary min-h-11 cursor-pointer gap-2 focus-within:ring-2 focus-within:ring-offset-2"
        onDragOver={(event) => { if (!disabled) event.preventDefault(); }}
        onDrop={(event) => {
          event.preventDefault();
          if (!disabled) uploads.enqueue(event.dataTransfer.files, batch, maxFiles);
        }}>
        <ImagePlus size={18} aria-hidden="true" />{t('admin.addImages')}
        <input type="file" className="sr-only" accept="image/jpeg,image/png,image/webp" multiple disabled={disabled}
          onChange={(event) => {
            if (event.currentTarget.files) uploads.enqueue(event.currentTarget.files, batch, maxFiles);
            event.currentTarget.value = '';
          }} />
      </label>
      {items.some((item) => ['failed', 'cancelled', 'recover'].includes(item.state)) && <button type="button" className="min-h-11 px-2 underline"
        disabled={disabled}
        onClick={() => batch ? items.forEach((item) => uploads.retry(item.id)) : uploads.retry()}>{t('admin.retryFailed')}</button>}
      {!batch && items.some((item) => item.state === 'uploaded') && <button type="button" className="min-h-11 px-2 underline"
        disabled={disabled} onClick={uploads.clearCompleted}>{t('admin.clearCompleted')}</button>}
    </div>
    {uploads.tooMany && <p role="alert" className="text-red-800">{t(maxFiles < 10 ? 'admin.galleryRoom' : 'admin.uploadMaxCount')}</p>}
    {items.length > 0 && <ul className="divide-y rounded border bg-white" aria-live="polite">
      {items.map((item) => <li key={item.id} className="flex flex-wrap items-center gap-2 p-3 text-sm">
        <span className="min-w-0 flex-1 basis-28 break-all">{item.file.name}</span>
        <span>{t('admin.' + item.state)}</span>
        {item.state === 'uploading' && <progress max={100} value={item.progress} aria-label={item.file.name} />}
        {['queued', 'uploading'].includes(item.state) && <button type="button" className="min-h-11 px-2"
          disabled={disabled} onClick={() => uploads.cancel(item.id)}>{t('admin.cancel')}</button>}
        {['failed', 'cancelled', 'recover'].includes(item.state) && <button type="button" className="min-h-11 px-2"
          disabled={disabled} onClick={() => uploads.retry(item.id)}>{t(item.state === 'recover' ? 'admin.recover' : 'admin.retry')}</button>}
        {item.error && <span className="w-full text-red-800">{t('admin.error.' + item.error)}</span>}
      </li>)}
    </ul>}
  </div>;
}

export default function MediaLibrary({ administrator, uploads, version }: {
  administrator: boolean; uploads: AdminUploads; version: number;
}) {
  const { t, language } = useLanguage();
  const [page, setPage] = useState(0);
  const [query, setQuery] = useState('');
  const [view, setView] = useState<'active' | 'pending' | 'uploads'>('active');
  const pending = view === 'pending';
  const settledQuery = useDebouncedValue(query);
  const [usageFor, setUsageFor] = useState<AdminAsset>();
  const [error, setError] = useState<unknown>();
  const [notice, setNotice] = useState('');
  const { pending: working, start, finish } = useAdminForm();
  const list = useAdminQuery<AdminPage<AdminAsset>>(view === 'uploads' ? null : endpoint + '?' + new URLSearchParams({
    format: 'page', page: String(page), q: settledQuery, ...(pending ? { lifecycle: 'pending_delete' } : {}), v: String(version),
  }));
  const recovery = useAdminQuery<AdminPage<AdminUploadRecovery>>(view === 'uploads'
    ? endpoint + '?view=upload-recovery&format=page&page=' + page + '&v=' + version : null);
  const usage = useAdminQuery<MediaUsage>(usageFor ? endpoint + '?view=usage&id=' + encodeURIComponent(usageFor.id) : null);
  const pageData = view === 'uploads' ? recovery : list;

  async function mutate(data: { action: string; id: string; replacementId?: string; expectedUsageRevision?: string }) {
    if (!start()) return;
    setError(undefined);
    setNotice('');
    try {
      const result = await adminRequest<AdminUploadStatus>(endpoint, data);
      setNotice(t(data.action === 'reconcile-upload' ? 'admin.uploadState.' + result.state : 'admin.saved'));
      setUsageFor(undefined);
    } catch (failure) {
      setError(failure);
      if (usageFor) usage.refresh();
    } finally {
      pageData.refresh();
      finish();
    }
  }

  function replace(assets: AdminAsset[]) {
    if (!usage.data || !usageFor || !assets[0] || !window.confirm(t('admin.confirmReplace'))) return;
    void mutate({ action: 'replace', id: usageFor.id, replacementId: assets[0].id, expectedUsageRevision: usage.data.usageRevision });
  }

  return <section className="space-y-5">
    <h2 className="text-2xl font-semibold">{t('admin.mediaLibrary')}</h2>
    {administrator && <UploadControls uploads={uploads} />}
    {administrator && <div className="flex flex-wrap gap-2">
      {(['active', 'pending', 'uploads'] as const).map((option) => <button type="button" key={option} aria-pressed={view === option}
        disabled={working} className="btn btn-secondary min-h-11" onClick={() => { setView(option); setPage(0); setUsageFor(undefined); setError(undefined); setNotice(''); }}>
        {t(option === 'active' ? 'admin.activeAssets' : option === 'pending' ? 'admin.pendingDelete' : 'admin.uploadRecovery')}
      </button>)}
    </div>}
    {view !== 'uploads' && <label className="block">{t('admin.search')}
      <input type="search" value={query} maxLength={100} disabled={working} className="mt-1 min-h-11 w-full rounded border p-2"
        onChange={(event) => { setQuery(event.currentTarget.value); setPage(0); }} />
    </label>}
    {notice && <p role="status">{notice}</p>}
    {!!error && <p role="alert" className="text-red-800">{adminMessage(error, language)}</p>}
    {usageFor && <div className="space-y-2 rounded border bg-white p-3">
      <h3 className="font-semibold">{usageFor.fileName}</h3>
      {usage.loading && <p role="status">{t('admin.loading')}</p>}
      {!!usage.error && <p role="alert">{adminMessage(usage.error, language)} <button type="button" className="min-h-11 underline" onClick={usage.refresh}>{t('admin.retry')}</button></p>}
      {usage.data && <>
        {usage.data.protected && <p>{t('admin.error.MEDIA_PROTECTED')}</p>}
        <ul className="flex flex-wrap gap-2 text-sm">{Object.entries(usage.data.counts).map(([kind, count]) =>
          <li key={kind} className="rounded bg-slate-100 px-2 py-1">{t('admin.usage.' + kind)} {count}</li>)}</ul>
        <ul className="max-h-56 space-y-1 overflow-y-auto text-sm">{usage.data.references.map((reference, index) =>
          <li key={reference.type + reference.id + index} className="break-words">{t('admin.usage.' + reference.type)} · {reference.label}</li>)}</ul>
        <AssetPicker title={t('admin.replace')} exclude={[usageFor.id]} onSelect={replace} disabled={working || usageFor.lifecycle !== 'active'} />
      </>}
      <button type="button" className="min-h-11 px-3" onClick={() => setUsageFor(undefined)}>{t('admin.cancel')}</button>
    </div>}
    {(pageData.loading || view !== 'uploads' && query !== settledQuery) && <p role="status">{t('admin.loading')}</p>}
    {!!pageData.error && <p role="alert">{adminMessage(pageData.error, language)} <button type="button" className="min-h-11 underline" onClick={pageData.refresh}>{t('admin.retry')}</button></p>}
    {pageData.data?.rows.length === 0 && <p role="status">{t('admin.empty')}</p>}
    {view === 'uploads' && <ul className="space-y-2">
      {recovery.data?.rows.map((row) => <li key={row.id} className="space-y-2 rounded border bg-white p-3">
        <p className="font-medium">{t('admin.uploadState.' + row.state)}</p>
        <p className="break-all text-xs">{row.id} · {formatTokyoDate(row.updatedAt, language === 'ja')} JST</p>
        {row.state === 'retryable' && row.owned ? <label className="block">{t('admin.resumeWithFile')}
          <input type="file" accept="image/jpeg,image/png,image/webp" className="block w-full py-2" disabled={working}
            onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = '';
              if (file) uploads.resumeWithFile(file, row.id);
            }} />
        </label> : row.state !== 'retryable' && <button type="button" className="btn btn-secondary min-h-11" disabled={working}
          onClick={() => void mutate({ action: 'reconcile-upload', id: row.id })}>{t('admin.recover')}</button>}
      </li>)}
    </ul>}
    <ul className="grid grid-cols-2 gap-3 lg:grid-cols-3 2xl:grid-cols-4">
      {list.data?.rows.map((asset) => <li key={asset.id} className="min-w-0 overflow-hidden rounded border bg-white">
        {!pending && <MediaImage src={asset.url} alt="" width={320} sizes="(max-width: 640px) 45vw, 240px" loading="lazy" className="aspect-[4/3] w-full bg-slate-100 object-contain" />}
        <div className="space-y-1 p-3">
          <p className="break-all text-sm font-semibold">{asset.fileName}</p>
          <p className="text-sm text-slate-600">{asset.width && asset.height ? asset.width + ' × ' + asset.height : ''}
            {asset.size === null ? '' : ' · ' + new Intl.NumberFormat(language, { maximumFractionDigits: 1 }).format(asset.size / 1000) + ' kB'}</p>
          <p className="text-xs text-slate-600">{new Intl.DateTimeFormat(language, { dateStyle: 'medium', timeZone: 'Asia/Tokyo' }).format(new Date(asset.createdAt))}
            {' · ' + t(asset.sourcePath ? 'admin.importedAsset' : 'admin.libraryAsset')}</p>
          {administrator && <div className="flex flex-wrap gap-1">
            {!pending && <button type="button" className="min-h-11 px-2 text-sm underline" disabled={working || query !== settledQuery} onClick={() => { setError(undefined); setUsageFor(asset); }}>{t('admin.usage')}</button>}
            <button type="button" className="min-h-11 px-2 text-sm text-red-800 underline" disabled={working || query !== settledQuery || !!asset.sourcePath}
              onClick={() => { if (window.confirm(t('admin.confirmDelete'))) void mutate({ action: 'delete', id: asset.id }); }}>
              {t(pending ? 'admin.retryDeletion' : 'admin.delete')}
            </button>
          </div>}
        </div>
      </li>)}
    </ul>
    <Pager page={page} more={!!pageData.data?.more} busy={working || pageData.loading || (view !== 'uploads' && query !== settledQuery)} change={setPage} />
  </section>;
}
