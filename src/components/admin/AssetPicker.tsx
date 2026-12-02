import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useLanguage } from '../../contexts/LanguageContext';
import type { AdminAsset, AdminPage } from '../../types/admin';
import MediaImage from '../ui/MediaImage';
import { adminMessage, useAdminQuery, useDebouncedValue } from './adminApi';

type Props = {
  title?: string;
  max?: number;
  exclude?: string[];
  verifiedOnly?: boolean;
  disabled?: boolean;
  children?: ReactNode;
  onSelect: (assets: AdminAsset[]) => void;
};

export default function AssetPicker({ title, max = 1, exclude = [], verifiedOnly, disabled, children, onSelect }: Props) {
  const { t, language } = useLanguage();
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [visible, setVisible] = useState(false);
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<AdminAsset[]>([]);
  const settledQuery = useDebouncedValue(query);
  const { data, error, loading, refresh } = useAdminQuery<AdminPage<AdminAsset>>(visible
    ? '/api/admin/media?' + new URLSearchParams({ format: 'page', q: settledQuery, page: String(page), ...(verifiedOnly ? { verified: '1' } : {}) })
    : null);

  useEffect(() => {
    if (visible && !dialog.current?.open) {
      dialog.current?.showModal();
      input.current?.focus();
    }
  }, [visible]);

  function close() {
    dialog.current?.close();
    setVisible(false);
    trigger.current?.focus();
  }

  function apply() {
    if (selected.length > max || selected.some((item) => exclude.includes(item.id))) return;
    onSelect(selected);
    close();
  }

  const label = title || t('admin.chooseImage');
  return <>
    <button ref={trigger} type="button" disabled={disabled || max < 1} className="btn btn-secondary min-h-11"
      onClick={() => { setPage(0); setQuery(''); setSelected([]); setVisible(true); }}>{label}</button>
    <dialog ref={dialog} aria-label={label} onCancel={(event) => { event.preventDefault(); close(); }}
      className="max-h-[90vh] w-[min(46rem,calc(100%-1rem))] rounded-xl border bg-white p-4 backdrop:bg-slate-900/60">
      {visible && <div className="space-y-3">
        <h3 className="text-lg font-semibold">{label}</h3>
        <label className="block">
          {t('admin.search')}
          <input ref={input} type="search" value={query} maxLength={100}
            className="mt-1 min-h-11 w-full rounded border border-slate-300 p-2"
            onKeyDown={(event) => { if (event.key === 'Enter') event.preventDefault(); }}
            onChange={(event) => { setQuery(event.currentTarget.value); setPage(0); }} />
        </label>
        {children}
        {loading && <p role="status">{t('admin.loading')}</p>}
        {!!error && <p role="alert">{adminMessage(error, language)} <button type="button" className="min-h-11 underline" onClick={refresh}>{t('admin.retry')}</button></p>}
        {data?.rows.length === 0 && <p role="status">{t('admin.empty')}</p>}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {data?.rows.map((asset) => {
            const checked = selected.some((item) => item.id === asset.id);
            return <button type="button" key={asset.id} aria-pressed={checked}
              disabled={disabled || query !== settledQuery || exclude.includes(asset.id) || (!checked && max > 1 && selected.length >= max)}
              className={'min-w-0 rounded border p-2 text-left focus-visible:ring-2 disabled:opacity-50 ' + (checked ? 'border-primary-600 bg-primary-50' : 'border-slate-300')}
              onClick={() => setSelected((previous) => checked
                ? previous.filter((item) => item.id !== asset.id)
                : max === 1 ? [asset] : [...previous, asset])}>
              <MediaImage src={asset.url} alt="" width={160} sizes="140px" loading="lazy" className="aspect-square w-full rounded bg-slate-100 object-cover" />
              <span className="block break-all pt-1 text-xs">{asset.fileName}</span>
            </button>;
          })}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex gap-2">
            <button type="button" className="min-h-11 px-2 disabled:opacity-50" disabled={page === 0 || loading} onClick={() => setPage(page - 1)}>{t('admin.previous')}</button>
            <button type="button" className="min-h-11 px-2 disabled:opacity-50" disabled={!data?.more} onClick={() => setPage(page + 1)}>{t('admin.next')}</button>
          </div>
          <p aria-live="polite" className="text-sm">{t('admin.selected')} {selected.length}</p>
          <div className="flex gap-2">
            <button type="button" className="min-h-11 px-2" onClick={close}>{t('admin.cancel')}</button>
            <button type="button" className="btn btn-primary min-h-11 disabled:opacity-50"
              disabled={!selected.length || selected.length > max || selected.some((item) => exclude.includes(item.id)) || disabled} onClick={apply}>{t('admin.done')}</button>
          </div>
        </div>
      </div>}
    </dialog>
  </>;
}
