import { Link, useNavigate } from '@tanstack/react-router';
import { ImageOff, Plus, Search } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AdminApiError, adminMessage, adminRequest, useAdminQuery, usePagedSearch, useScopedSearch } from './adminApi';
import { useAdminForm, useAdminPageSelection } from './adminEditing';
import { SectionLoading, SectionRefresh } from './AdminEditorControls';
import ProductForm, { type ProductDraft } from './ProductForm';
import type { AdminUploads } from './useAdminUploads';
import { useLanguage } from '../../contexts/LanguageContext';
import { csvHeaders, csvMaxBytes, InventoryCsvError, parseInventory, writeCsv } from '../../utils/inventoryCsv';
import MediaImage from '../ui/MediaImage';
import type { Bilingual } from '../../db/schema';
import type { AdminBulkMutation, AdminImportPreview, AdminImportResult, AdminPage, AdminProductDetail, AdminProductSummary, AdminSearch } from '../../types/admin';
import { adminQuery, productStocks, publicationStates, validateAdminSearch } from '../../types/admin';

type Choice = { id: string; name: string | Bilingual; visible?: boolean };
const input = 'block min-h-11 w-full rounded border border-slate-300 px-3 py-2';
const publicationColor = { draft: 'bg-amber-100 text-amber-900', published: 'bg-emerald-100 text-emerald-900', archived: 'bg-slate-100 text-slate-700' };

function ProductThumbnail({ src, fallback }: { src: string | null; fallback: string }) {
  const [failedSource, setFailedSource] = useState<string>();
  return <div className="aspect-square w-full overflow-hidden rounded-lg border border-slate-200 bg-slate-100">
    {src && src !== failedSource
      ? <MediaImage src={src} alt="" width={96} sizes="(min-width: 640px) 88px, 72px" loading="lazy"
          decoding="async" className="h-full w-full object-cover" onError={() => setFailedSource(src)} />
      : <div role="img" aria-label={fallback} className="grid h-full place-items-center text-slate-500">
          <ImageOff size={21} aria-hidden="true" />
        </div>}
  </div>;
}

const records = '/api/admin/records';

function InventoryClassification({ view, value, onChange, enabled }: {
  view: 'categories' | 'brands'; value?: string; onChange: (id: string) => void; enabled: boolean;
}) {
  const { language, t } = useLanguage();
  const { text, setText, query: q, page, setPage, settling } = usePagedSearch();
  const list = useAdminQuery<AdminPage<Choice>>(enabled && !settling
    ? records + '?' + new URLSearchParams({ view, format: 'page', q, page: String(page) }) : null, { lookup: true });
  const current = useAdminQuery<Choice[]>(enabled && value ? records + '?' + new URLSearchParams({ view, format: 'by-id', id: value }) : null, { lookup: true });
  const selected = current.data?.[0];
  const name = (item: Choice) => typeof item.name === 'string' ? item.name : item.name[language] || item.name.en;
  const label = t(view === 'categories' ? 'admin.filterCategory' : 'admin.filterBrand');
  return <div className="min-w-0">
    <label>{label}<select className={input} value={value ?? ''} disabled={settling || list.loading || list.refreshing} onChange={(event) => onChange(event.currentTarget.value)}>
      <option value="">{t('admin.all')}</option>
      {value && <option value={value}>{selected ? name(selected) : value}</option>}
      {list.data?.rows.filter((row) => row.id !== value).map((row) => <option value={row.id} key={row.id}>{name(row)}</option>)}
    </select></label>
    <details>
      <summary className="cursor-pointer py-2 text-sm">{t('admin.search')} · {label}</summary>
      <input type="search" aria-label={t('admin.search') + ' · ' + label} className={input} value={text} maxLength={100}
        onChange={(event) => setText(event.currentTarget.value)} />
      {!!list.error && <p role="alert">{adminMessage(list.error, language)} <button type="button" className="min-h-11 underline" onClick={list.refresh}>{t('admin.retry')}</button></p>}
      <button type="button" className="min-h-11 px-2" disabled={!page || list.loading || settling} onClick={() => setPage(page - 1)}>{t('admin.previous')}</button>
      <button type="button" className="min-h-11 px-2" disabled={!list.data?.more || list.refreshing} onClick={() => setPage(page + 1)}>{t('admin.next')}</button>
    </details>
  </div>;
}

export default function ProductEditor({ search, onSearch, uploads, administrator }: {
  search: AdminSearch; onSearch: (search: AdminSearch) => void; uploads: AdminUploads; administrator: boolean;
}) {
  const { language, t } = useLanguage();
  const query = search.q ?? '';
  const page = search.page ?? 0;
  const setQuery = useCallback((q: string) => onSearch({ ...search, q: q || undefined, page: undefined }), [onSearch, search]);
  const searchInput = useScopedSearch(query, setQuery);
  const scope = adminQuery('products', search);
  const inventory = useAdminQuery<AdminPage<AdminProductSummary>>(searchInput.settling ? null : records + '?' + scope + '&summary=1');
  const result = inventory.data;
  const inventoryBusy = inventory.loading || inventory.refreshing || searchInput.settling;
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [editor, setEditor] = useState<ProductDraft>();
  const [formVersion, setFormVersion] = useState(0);
  const [csv, setCsv] = useState<ReturnType<typeof parseInventory>>();
  const [csvPreview, setCsvPreview] = useState<AdminImportPreview>();
  const [convertPublished, setConvertPublished] = useState(false);
  const [error, setError] = useState<unknown>();
  const [notice, setNotice] = useState('');
  const [opening, setOpening] = useState(false);
  const prepare = useRef<AbortController | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const wasEditing = useRef(false);
  const isEditing = !!editor;
  const selection = useAdminPageSelection(scope);
  const selected = searchInput.settling ? [] : selection.items.filter((item) => result?.rows.some((row) => row.id === item.id && row.revision === item.expectedRevision));
  const changeFilter = (key: string, value: string) => {
    onSearch(validateAdminSearch({ ...search, [key]: value || undefined, page: undefined }));
  };
  const operation = useAdminForm();
  const navigate = useNavigate();
  useEffect(() => {
    if (page > 0 && result?.rows.length === 0 && !inventoryBusy && !editor) {
      onSearch({ ...search, page: page > 1 ? page - 1 : undefined });
    }
  }, [editor, inventoryBusy, onSearch, page, result, search]);


  useEffect(() => () => prepare.current?.abort(), []);
  useEffect(() => {
    if (!isEditing && !wasEditing.current) return;
    wasEditing.current = isEditing;
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView({ block: 'start' });
  }, [isEditing]);

  async function open(id?: string, duplicate?: boolean) {
    if (prepare.current || operation.pending) return;
    setError(undefined);
    setNotice('');
    if (!id) { setEditor({}); return; }
    const controller = new AbortController();
    prepare.current = controller;
    setOpening(true);
    try {
      const path = records + '?view=product&id=' + encodeURIComponent(id);
      const product = await adminRequest<AdminProductDetail>(path, undefined, controller.signal);
      let copyReference: string | undefined;
      if (duplicate) {
        for (let index = 1; index <= 12; index++) {
          const suffix = index === 1 ? '-copy' : '-copy-' + index;
          const reference = product.reference.slice(0, 100 - suffix.length) + suffix;
          const { available } = await adminRequest<{ available: boolean }>(records + '?' + new URLSearchParams({
            view: 'reference-available', reference,
          }), undefined, controller.signal);
          if (available) { copyReference = reference; break; }
        }
        if (!copyReference) throw new AdminApiError('DUPLICATE_REFERENCE', 409);
      }
      if (!controller.signal.aborted) {
        setEditor({
          product: copyReference ? { ...product, id: '', reference: copyReference, revision: 0, publication: 'draft', stock: 'unknown' } : product,
          category: product.category ?? undefined, brand: product.brand ?? undefined,
        });
        setFormVersion((version) => version + 1);
      }
    } catch (failure) {
      if (!controller.signal.aborted) setError(failure);
    } finally {
      if (prepare.current === controller) {
        prepare.current = null;
        setOpening(false);
      }
    }
  }

  async function bulk(publication?: 'published' | 'archived', stock?: typeof productStocks[number]) {
    if (inventoryBusy || !selected.length || !result || operation.pending) return;
    const affected = result.rows.filter((row) => selected.some((item) => item.id === row.id));
    const target = publication ? t('admin.publication.' + publication) : t('admin.stock.' + stock);
    if (!window.confirm(t('admin.confirmBulk') + ' ' + target + '\n' + affected.map((row) => row.reference).join('\n'))) return;
    if (!operation.start()) return;
    setError(undefined);
    setNotice('');
    try {
      const updated = await adminRequest<AdminBulkMutation>(records, { action: 'bulk', items: selected, publication, stock });
      setNotice(t('admin.updated') + ' ' + updated.affected);
      selection.clear();
      inventory.refresh();
    } catch (failure) { setError(failure); }
    finally { operation.finish(); }
  }

  async function importCsv() {
    if (!csv || !csvPreview || Object.keys(csvPreview.fieldErrors).length || !window.confirm(t('admin.confirmImport')) || !operation.start()) return;
    setError(undefined);
    setNotice('');
    try {
      const imported = await adminRequest<AdminImportResult>(records, { action: 'import', rows: csv, convertPublishedToDraft: convertPublished });
      setCsv(undefined);
      setCsvPreview(undefined);
      setNotice(t('admin.imported') + ' ' + imported.count + ' · ' + imported.references.join(', '));
      inventory.refresh();
    } catch (failure) { setCsvPreview(undefined); setError(failure); }
    finally { operation.finish(); }
  }

  async function previewCsv(source: File | NonNullable<typeof csv>, convert = false) {
    if (!operation.start()) return;
    setError(undefined);
    setNotice('');
    setCsvPreview(undefined);
    setConvertPublished(convert);
    if (source instanceof File) setCsv(undefined);
    try {
      if (source instanceof File && source.size > csvMaxBytes) throw new InventoryCsvError('size');
      const rows = source instanceof File ? parseInventory(await source.arrayBuffer()) : source;
      setCsv(rows);
      setCsvPreview(await adminRequest<AdminImportPreview>(records, { action: 'import-preview', rows, convertPublishedToDraft: convert }));
    } catch (failure) { setError(failure); }
    finally { operation.finish(); }
  }

  type ProductExportRow = Pick<AdminProductDetail, 'reference' | 'title' | 'make' | 'model' | 'year' | 'stock' | 'publication'>;
  function downloadProducts(rows: ProductExportRow[]) {
    writeCsv('products.csv', [[...csvHeaders], ...rows.map((row) =>
      [row.reference, row.title.en, row.title.ja, row.make, row.model, row.year, row.stock, row.publication])]);
  }

  async function exportProducts(currentPage = false) {
    if (inventoryBusy || !operation.start()) return;
    setError(undefined);
    const query = adminQuery('products', search, 'export') + (currentPage ? '&scope=page' : '');
    try { downloadProducts((await adminRequest<{ rows: ProductExportRow[] }>(records + '?' + query)).rows); }
    catch (failure) {
      setError(failure);
      if (failure instanceof AdminApiError && failure.code === 'PAYLOAD_TOO_LARGE') setNotice(t('admin.narrowExport'));
    }
    finally { operation.finish(); }
  }

  const title = editor ? (editor.product?.id ? t('admin.product.edit') : t('admin.product.add')) : t('admin.section.products');
  return <section className="space-y-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 ref={heading} tabIndex={-1} className="scroll-mt-4 text-2xl font-semibold">{title}</h2>
      {!editor && result && <SectionRefresh refreshing={inventory.refreshing} refresh={inventory.refresh} disabled={opening || operation.pending || searchInput.settling} />}
      {!editor && <button type="button" className="btn btn-primary min-h-11 gap-1.5" disabled={opening || operation.pending} onClick={() => void open()}>
        <Plus size={16} aria-hidden="true" />{t('admin.product.add')}
      </button>}
    </div>
    {!!error && <p role="alert" className="rounded border border-red-200 bg-red-50 p-3 text-red-800">
      {error instanceof InventoryCsvError ? [t('admin.csv.' + error.issue), error.row && t('admin.csv.row') + ' ' + error.row, error.column].filter(Boolean).join(' · ') : adminMessage(error, language)}
    </p>}
    {notice && <p role="status">{notice}</p>}
    {opening && <p role="status">{t('admin.loading')}</p>}
    {editor ? <ProductForm key={formVersion} editor={editor} uploads={uploads} administrator={administrator} onClose={() => setEditor(undefined)}
      onReload={(id) => { void open(id); }} onSaved={(saved, preview) => {
        setEditor(undefined);
        setNotice(t('admin.saved'));
        inventory.refresh();
        if (preview) void navigate({ to: '/admin/products/preview/$productId', params: { productId: saved.id }, search, ignoreBlocker: true });
      }} /> : <>
      <label className="block font-medium">
        {t('admin.product.search')}
        <span className="relative mt-1 block">
          <Search size={18} aria-hidden="true" className="pointer-events-none absolute left-3 top-3.5 text-slate-500" />
          <input className={input + ' bg-white pl-10 font-normal'} type="search" value={searchInput.text} disabled={operation.pending || opening}
            placeholder={t('admin.product.searchPlaceholder')}
            onChange={(event) => { selection.clear(); searchInput.setText(event.currentTarget.value); }} />
        </span>
      </label>
      <details className="rounded-lg border border-slate-200 bg-white px-3" onToggle={(event) => setFiltersOpen(event.currentTarget.open)}>
        <summary className="cursor-pointer py-3 font-medium">{t('admin.filters')}</summary>
        <fieldset disabled={operation.pending || opening} className="grid min-w-0 gap-3 pb-3 sm:grid-cols-2 lg:grid-cols-3">
          <label>{t('admin.filterStock')}<select className={input} value={search.stock ?? ''} onChange={(event) => changeFilter('stock', event.currentTarget.value)}>
            <option value="">{t('admin.all')}</option>
            {productStocks.map((stock) => <option key={stock} value={stock}>{t('admin.stock.' + stock)}</option>)}
          </select></label>
          <label>{t('admin.filterPublication')}<select className={input} value={search.publication ?? ''} onChange={(event) => changeFilter('publication', event.currentTarget.value)}>
            <option value="">{t('admin.all')}</option>
            {publicationStates.map((state) => <option key={state} value={state}>{t('admin.publication.' + state)}</option>)}
          </select></label>
          <InventoryClassification enabled={filtersOpen} view="categories" value={search.categoryId} onChange={(value) => changeFilter('categoryId', value)} />
          <InventoryClassification enabled={filtersOpen} view="brands" value={search.brandId} onChange={(value) => changeFilter('brandId', value)} />
          <label>{t('admin.updatedFrom')}<input type="date" className={input} value={search.from ?? ''} onChange={(event) => changeFilter('from', event.currentTarget.value)} /></label>
          <label>{t('admin.updatedTo')}<input type="date" className={input} value={search.to ?? ''} onChange={(event) => changeFilter('to', event.currentTarget.value)} /></label>
          <label>{t('admin.sort')}<select className={input} value={search.sort ?? 'updated'} onChange={(event) => changeFilter('sort', event.currentTarget.value)}>
            {['updated','reference','title','year'].map((sort) => <option key={sort} value={sort}>{t('admin.sort.' + sort)}</option>)}
          </select></label>
          <label>{t('admin.direction')}<select className={input} value={search.direction ?? ''} onChange={(event) => changeFilter('direction', event.currentTarget.value)}>
            <option value="">{t('admin.default')}</option><option value="asc">{t('admin.ascending')}</option><option value="desc">{t('admin.descending')}</option>
          </select></label>
          <div className="space-y-2">
            <label className="block"><input type="checkbox" checked={!!search.missingPhoto}
              onChange={(event) => changeFilter('missingPhoto', event.currentTarget.checked ? '1' : '')} /> {t('admin.filterMissingPhoto')}</label>
            <label className="block"><input type="checkbox" checked={!!search.untranslated}
              onChange={(event) => changeFilter('untranslated', event.currentTarget.checked ? '1' : '')} /> {t('admin.filterUntranslated')}</label>
          </div>
        </fieldset>
      </details>
      {Object.keys(search).some((key) => !['section','page'].includes(key)) && <div className="flex flex-wrap items-center gap-2 rounded bg-slate-100 p-2 text-sm">
        <span>{t('admin.activeFilters')}: {Object.keys(search).filter((key) => !['section','page'].includes(key)).map((key) => t('admin.filterKey.' + key)).join(' · ')}</span>
        <button type="button" className="min-h-11 px-2 underline" disabled={operation.pending || opening}
          onClick={() => { searchInput.setText(''); onSearch({ section: 'products' }); }}>{t('admin.clearFilters')}</button>
      </div>}
      <details className="rounded-lg border border-slate-200 bg-white px-3">
        <summary className="cursor-pointer py-3 text-sm font-medium">{t('admin.csv.tools')}</summary>
        <div className="flex flex-wrap items-end gap-3 pb-3">
          <label className="block min-w-0">{t('admin.csv.import')}
            <input className={input} type="file" accept=".csv,text/csv" disabled={operation.pending} onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = '';
              if (file) void previewCsv(file);
            }} />
          </label>
          <button type="button" className="min-h-11 px-3 underline" onClick={() => writeCsv('products-template.csv', [[...csvHeaders]])}>{t('admin.csv.template')}</button>
          <button type="button" className="min-h-11 px-3 underline" disabled={!result || operation.pending || inventoryBusy}
            onClick={() => void exportProducts(true)}>{t('admin.exportPage')}</button>
          <button type="button" className="min-h-11 px-3 underline" disabled={operation.pending || inventoryBusy}
            onClick={() => void exportProducts()}>{t('admin.exportFiltered')}</button>
        </div>
      </details>
      {csv && <div className="rounded border bg-white p-4">
        <p className="mb-2">{t('admin.csv.preview')} · {csv.length}</p>
        <ul className="max-h-48 overflow-y-auto">{csv.map((row, index) => <li key={index}>
          {row.reference} · {row.titleEn} · {t('admin.publication.' + (row.publication === 'published' && convertPublished ? 'draft' : row.publication))}
          {Object.entries(csvPreview?.fieldErrors ?? {}).filter(([path]) => path.startsWith('rows.' + index + '.')).map(([path, key]) =>
            <p key={path} className="text-sm text-red-700">{t('admin.csv.row')} {index + 2} · {path.split('.')[2]} · {t('admin.field.' + key)}</p>)}
        </li>)}</ul>
        {csv.some((row) => row.publication === 'published') && <label className="block"><input type="checkbox" checked={convertPublished} disabled={operation.pending}
          onChange={(event) => void previewCsv(csv, event.currentTarget.checked)} /> {t('admin.field.PUBLISHED_IMPORT_REQUIRES_DRAFT')}</label>}
        {!csvPreview && !operation.pending && <button type="button" className="min-h-11 px-3 underline" onClick={() => void previewCsv(csv, convertPublished)}>{t('admin.retry')}</button>}
        <button className="btn btn-primary mt-2 min-h-11" disabled={operation.pending || !csvPreview || Object.keys(csvPreview.fieldErrors).length > 0}
          onClick={() => void importCsv()}>{t('admin.csv.confirm')}</button>
        <button className="min-h-11 px-3" disabled={operation.pending} onClick={() => { setCsv(undefined); setCsvPreview(undefined); }}>{t('admin.cancel')}</button>
      </div>}
      {selected.length > 0 && <div className="flex flex-wrap items-center gap-2 rounded border bg-white p-2">
        <span aria-live="polite">{t('admin.selected')} {selected.length}</span>
        <button type="button" className="min-h-11 px-2 underline" disabled={operation.pending} onClick={selection.clear}>{t('admin.clearSelection')}</button>
        <button className="min-h-11 px-2 underline" disabled={operation.pending || opening || inventoryBusy} onClick={() => void bulk('published')}>{t('admin.product.publishSelected')}</button>
        <button className="min-h-11 px-2 underline" disabled={operation.pending || opening || inventoryBusy} onClick={() => void bulk('archived')}>{t('admin.product.archiveSelected')}</button>
        <button className="min-h-11 px-2 underline" disabled={operation.pending || opening || inventoryBusy} onClick={() => void bulk(undefined, 'sold')}>{t('admin.product.soldSelected')}</button>
      </div>}
      <ul className="space-y-2">
        {result?.rows.map((row) => {
          const name = row.title[language] || row.title.en;
          return <li key={row.id} className="grid grid-cols-[4.5rem_minmax(0,1fr)] items-center gap-3 rounded-xl border border-slate-200 bg-white p-3 sm:grid-cols-[5.5rem_minmax(0,1fr)] xl:grid-cols-[5.5rem_minmax(0,1fr)_auto]">
            <ProductThumbnail src={row.coverUrl} fallback={t('admin.product.noPhoto')} />
            <div className="flex min-w-0 items-start">
              <div className="min-w-0 flex-1">
                <p className="break-words text-sm font-semibold leading-snug sm:text-base">{name}</p>
                <p className="mt-1 break-all text-xs text-slate-600">{row.reference}</p>
                <div className="mt-2 flex flex-wrap gap-1.5 text-xs font-medium">
                  <span className={publicationColor[row.publication] + ' rounded-full px-2 py-0.5'}>{t('admin.publication.' + row.publication)}</span>
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-slate-700">{t('admin.stock.' + row.stock)}</span>
                </div>
              </div>
              <label className="grid min-h-11 min-w-11 shrink-0 cursor-pointer place-items-center">
                <input type="checkbox" className="h-4 w-4 accent-primary-600" checked={selected.some((item) => item.id === row.id)} disabled={operation.pending || opening || inventoryBusy}
                  aria-label={t('admin.product.select').replace('{name}', name)}
                  onChange={(event) => selection.change(row.id, row.revision, event.currentTarget.checked)} />
              </label>
            </div>
            <div className="col-span-2 grid grid-cols-3 gap-2 xl:col-span-1 xl:flex">
              <button type="button" className="btn btn-primary min-h-11 px-2 disabled:opacity-50" disabled={operation.pending || opening || inventoryBusy}
                onClick={() => void open(row.id)}>{t('admin.edit')}</button>
              <Link to="/admin/products/preview/$productId" params={{ productId: row.id }} search={search} disabled={operation.pending || opening || inventoryBusy} className="btn min-h-11 border-slate-300 px-2 text-primary-800">{t('admin.preview')}</Link>
              <button type="button" className="btn min-h-11 border-slate-300 px-2 text-primary-800 disabled:opacity-50" disabled={operation.pending || opening || inventoryBusy}
                onClick={() => void open(row.id, true)}>
                {t('admin.duplicate')}
              </button>
            </div>
          </li>;
        })}
      </ul>
      {(inventory.loading || searchInput.settling) && <SectionLoading />}
      {!!inventory.error && <p role="alert">{adminMessage(inventory.error, language)} <button type="button" className="min-h-11 underline" onClick={inventory.refresh}>{t('admin.retry')}</button></p>}
      {result?.rows.length === 0 && <p role="status">{t('admin.product.noResults')}</p>}
      {(page > 0 || result?.more) && <div className="flex gap-3">
        <button className="min-h-11 disabled:opacity-40" disabled={page === 0 || inventoryBusy || operation.pending || opening} onClick={() => onSearch({ ...search, page: page > 1 ? page - 1 : undefined })}>{t('admin.previous')}</button>
        <button className="min-h-11 disabled:opacity-40" disabled={!result?.more || operation.pending || opening || inventoryBusy} onClick={() => onSearch({ ...search, page: page + 1 })}>{t('admin.next')}</button>
      </div>}
    </>}
  </section>;
}
