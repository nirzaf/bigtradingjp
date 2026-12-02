import { GripVertical } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { AdminApiError, adminMessage, adminRequest, bilingualValue, useAdminQuery, usePagedSearch } from './adminApi';
import { useAdminForm, useAdminNavigation } from './adminEditing';
import AssetPicker from './AssetPicker';
import { UploadControls } from './MediaLibrary';
import { FormFeedback } from './AdminEditorControls';
import type { AdminUploads } from './useAdminUploads';
import { currencyMinorDigits, displayMinorAmount, minorUnitAmount } from '../../utils/business';
import { useLanguage } from '../../contexts/LanguageContext';
import MediaImage from '../ui/MediaImage';
import type { Bilingual } from '../../db/schema';
import type { AdminAsset, AdminMutation, AdminPage, AdminProductDetail } from '../../types/admin';
import { productStocks, publicationStates } from '../../types/admin';

type Choice = { id: string; name: string | Bilingual; visible?: boolean };
type GalleryImage = { mediaId: string; alt: Bilingual | null; asset: AdminAsset | null; uploadIndex?: number };
export type ProductDraft = { product?: AdminProductDetail; category?: Choice; brand?: Choice };

const input = 'block min-h-11 w-full rounded border border-slate-300 px-3 py-2';
const records = '/api/admin/records';

function Classification({ view, name, label, initialId, initial }: {
  view: 'categories' | 'brands'; name: string; label: string; initialId?: string | null; initial?: Choice;
}) {
  const { language, t } = useLanguage();
  const [selected, setSelected] = useState<Choice | undefined>(initial ?? (initialId ? { id: initialId, name: initialId, visible: false } : undefined));
  const [browse, setBrowse] = useState(false);
  const { text, setText, query: q, page, setPage, settling } = usePagedSearch();
  const list = useAdminQuery<AdminPage<Choice>>(browse && !settling
    ? records + '?' + new URLSearchParams({ view, format: 'page', q, page: String(page) }) : null, { lookup: true });
  const names = (item: Choice) => typeof item.name === 'string' ? item.name : item.name[language] || item.name.en;
  const options = list.data?.rows.filter((item) => item.visible !== false && item.id !== selected?.id) ?? [];
  return <div className="min-w-0 space-y-1">
    <input type="hidden" name={name} value={selected?.id ?? ''} />
    <label className="block">{label}
      <select value={selected?.id ?? ''} className={input} onFocus={() => setBrowse(true)}
        onChange={(event) => { const item = options.find((option) => option.id === event.currentTarget.value); if (item) setSelected(item); }}>
        <option value="" disabled>—</option>
        {selected && <option value={selected.id}>{names(selected)}{selected.visible === false ? ' · ' + t('admin.unavailable') : ''}</option>}
        {options.map((item) => <option key={item.id} value={item.id}>{names(item)}</option>)}
      </select>
    </label>
    {selected?.visible === false && <p className="text-xs">{t('admin.keepAssociation')}</p>}
    <details onToggle={(event) => { if (event.currentTarget.open) setBrowse(true); }}>
      <summary className="cursor-pointer py-2 text-sm">{t('admin.search')} · {label}</summary>
      <input type="search" aria-label={t('admin.search') + ' · ' + label} className={input} value={text} maxLength={100}
        onChange={(event) => setText(event.currentTarget.value)} onKeyDown={(event) => { if (event.key === 'Enter') event.preventDefault(); }} />
      {(list.loading || settling) && <p role="status">{t('admin.loading')}</p>}
      {!!list.error && <p role="alert">{adminMessage(list.error, language)} <button type="button" className="min-h-11 underline" onClick={list.refresh}>{t('admin.retry')}</button></p>}
      <div className="flex gap-2">
        <button type="button" className="min-h-11 disabled:opacity-40" disabled={page === 0 || list.loading} onClick={() => setPage(page - 1)}>{t('admin.previous')}</button>
        <button type="button" className="min-h-11 disabled:opacity-40" disabled={!list.data?.more} onClick={() => setPage(page + 1)}>{t('admin.next')}</button>
      </div>
    </details>
    {selected && <button type="button" className="min-h-11 text-sm underline" onClick={() => setSelected(undefined)}>{t('admin.removeAssociation')}</button>}
  </div>;
}

export default function ProductForm({ editor, onClose, onSaved, onReload, uploads, administrator }: {
  editor: ProductDraft; onClose: () => void; onSaved: (saved: AdminMutation, preview: boolean) => void; onReload: (id: string) => void;
  uploads: AdminUploads; administrator: boolean;
}) {
  const live = editor.product;
  const [gallery, setGallery] = useState<GalleryImage[]>(live?.gallery ?? []);
  const [batch] = useState(() => crypto.randomUUID());
  const attached = useRef(new Set<string>());
  const dragIndex = useRef<number | null>(null);
  const [specs, setSpecs] = useState(() => Object.entries(live?.specifications ?? {}).map(([key, value], index) => ({ id: 'spec-' + index, key, value })));
  const [features, setFeatures] = useState(() => (live?.features ?? []).map((pair, index) => ({ id: 'feature-' + index, ...pair })));
  const existingDigits = live?.currency ? currencyMinorDigits(live.currency) : undefined;
  const initialPrice = displayMinorAmount(live?.priceMinor ?? null, existingDigits);
  const [error, setError] = useState<unknown>();
  const { attach, pending, changed, start, finish, markSaved, copyValues } = useAdminForm();
  const canLeave = useAdminNavigation();
  const { language, t } = useLanguage();
  const duplicatePhotos = new Set(gallery.map((image) => image.mediaId)).size !== gallery.length;
  const published = live?.publication === 'published';
  const hasPhoto = gallery.some((image) => image.asset?.lifecycle === 'active');
  const fieldErrors = error instanceof AdminApiError ? error.fieldErrors : undefined;

  function move(from: number, to: number) {
    setGallery((rows) => {
      if (to < 0 || to >= rows.length) return rows;
      const ordered = [...rows];
      const [image] = ordered.splice(from, 1);
      ordered.splice(to, 0, image);
      return ordered;
    });
  }

  const activeUploads = uploads.items.filter((item) => item.batch === batch && ['queued', 'uploading'].includes(item.state)).length;
  const uploadPending = activeUploads > 0;
  const galleryRoom = Math.max(0, 30 - gallery.length - activeUploads);
  useEffect(() => {
    if (pending || uploadPending) return;
    const ready = uploads.items.filter((item) => item.batch === batch && item.state === 'uploaded' && item.asset && !attached.current.has(item.id));
    if (!ready.length) return;
    const timer = window.setTimeout(() => {
      for (const item of ready) attached.current.add(item.id);
      setGallery((rows) => {
        const combined = [...rows];
        for (const item of ready) {
          if (!item.asset || combined.length >= 30 || combined.some((photo) => photo.mediaId === item.asset?.id)) continue;
          const newImage = { mediaId: item.asset.id, alt: null, asset: item.asset, uploadIndex: item.sequence };
          const next = combined.findIndex((photo) => photo.uploadIndex !== undefined && photo.uploadIndex > item.sequence);
          combined.splice(next < 0 ? combined.length : next, 0, newImage);
        }
        return combined;
      });
    }, 0);
    return () => window.clearTimeout(timer);
  }, [batch, pending, uploadPending, uploads.items]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const value = (name: string) => String(fields.get(name) ?? '');
    const numeric = (name: string) => value(name) === '' ? null : Number(value(name));
    const pair = (name: string, previous?: Bilingual | null) => bilingualValue(value(name + 'En'), value(name + 'Ja'), name, previous);
    const intent = (event.nativeEvent as SubmitEvent).submitter?.getAttribute('value');
    const preview = intent === 'preview';
    const publication = preview ? live?.publication ?? 'draft' : intent || value('publication');
    if (preview && published && !window.confirm(t('admin.publishedPreview'))) return;
    if (!preview && publication === 'published' && !published && !window.confirm(t('admin.confirmPublish'))) return;
    if (!preview && published && publication !== 'published' && !window.confirm(t(publication === 'archived' ? 'admin.confirmArchive' : 'admin.confirmUnpublish'))) return;
    if (uploadPending || !start()) return;
    setError(undefined);
    try {
      const keys = new Set<string>();
      const specifications = Object.fromEntries(specs.map(({ key, value }, index) => {
        const normalized = key.normalize('NFC').trim().toLowerCase();
        if (!normalized || keys.has(normalized)) throw new AdminApiError('INVALID_INPUT', 400, { ['specifications.' + index]: 'INVALID_VALUE' });
        keys.add(normalized);
        return [key, value];
      }));
      const featureValues = features.map(({ en, ja, id }, index) => bilingualValue(en, ja ?? '', 'features.' + index,
        id === 'feature-' + index ? live?.features[index] : undefined)).filter(Boolean);
      const rawCurrency = value('currency');
      const rawPrice = value('price');
      const untouchedPrice = rawPrice === initialPrice && rawCurrency === (live?.currency ?? '');
      let priceMinor = live?.priceMinor ?? null;
      let currency = live?.currency ?? null;
      if (!untouchedPrice) {
        currency = rawCurrency.trim().toUpperCase() || null;
        const digits = currency ? currencyMinorDigits(currency) : undefined;
        const amount = digits === undefined ? undefined : minorUnitAmount(rawPrice, digits);
        if ((rawPrice.trim() || currency) && amount === undefined) throw new AdminApiError('INVALID_INPUT', 400, { price: 'INVALID_VALUE', currency: 'INVALID_VALUE' });
        priceMinor = amount ?? null;
      }
      const photos = gallery.map(({ mediaId, alt }, index) => ({
        mediaId, alt: bilingualValue(alt?.en ?? '', alt?.ja ?? '', 'gallery.' + index + '.alt', live?.gallery.find((image) => image.mediaId === mediaId)?.alt),
      }));
      const saved = await adminRequest<AdminMutation>(records, {
        action: 'product', id: live?.id || undefined, expectedRevision: live?.id ? live.revision : undefined, gallery: photos, publication,
        reference: value('reference'), title: pair('title', live?.title), description: pair('description', live?.description),
        seoTitle: pair('seoTitle', live?.seoTitle), seoDescription: pair('seoDescription', live?.seoDescription),
        year: numeric('year'), mileageKm: numeric('mileageKm'), operatingHours: numeric('operatingHours'),
        priceMinor, currency, specifications, features: featureValues,
        ...Object.fromEntries(['make', 'model', 'condition', 'color', 'bodyType', 'transmission', 'fuelType', 'brandId', 'categoryId'].map((key) => [key, value(key) || null])),
        stock: value('stock'), featured: fields.has('featured'), previouslyTraded: fields.has('previouslyTraded'), quotation: live?.quotation ?? true,
      });
      markSaved();
      onSaved(saved, preview);
    } catch (failure) {
      setError(failure);
    } finally { finish(); }
  }

  function text(name: string, caption: string, defaultValue?: string | number | null, required?: boolean, numeric?: boolean) {
    const path = name.replace(/(En|Ja)$/, (suffix) => '.' + suffix.toLowerCase());
    return <label key={name}>{caption}<input name={name} className={input} defaultValue={defaultValue ?? ''} required={required} aria-invalid={!!(fieldErrors?.[name] || fieldErrors?.[path])}
      type={numeric ? 'number' : 'text'} min={name === 'year' ? 1800 : numeric ? 0 : undefined}
      max={name === 'year' ? 2200 : numeric ? 2147483647 : undefined} step={numeric ? 1 : undefined}
      maxLength={!numeric ? (name === 'reference' ? 100 : /En$|Ja$/.test(name) ? 20000 : 120) : undefined} /></label>;
  }
  function choice(name: string, caption: string, values: Choice[], selected?: string | null) {
    return <div><label htmlFor={'product-field-' + name}>{caption}</label>
      <select id={'product-field-' + name} name={name} className={input} defaultValue={selected ?? ''}>
      <option value="">—</option>
      {values.map((item) => <option key={item.id} value={item.id}>{typeof item.name === 'string' ? item.name : language === 'ja' ? item.name.ja || item.name.en : item.name.en}</option>)}
      </select>
    </div>;
  }
  return <form ref={attach} onSubmit={save} className="space-y-6 rounded border bg-white p-4 md:p-6">
    <input type="hidden" name="_gallery" value={JSON.stringify(gallery.map(({ mediaId, alt }) => ({ mediaId, alt })))} />
    <input type="hidden" name="_specifications" value={JSON.stringify(specs.map(({ key, value }) => [key, value]))} />
    <input type="hidden" name="_features" value={JSON.stringify(features.map(({ en, ja }) => ({ en, ja })))} />
    <nav className="flex flex-wrap gap-2" aria-label={t('admin.editSections')}>
      {(['information','specifications','photos','publishing'] as const).map((section) =>
        <button key={section} type="button" className="min-h-11 rounded border px-2 text-sm"
          onClick={() => document.getElementById('product-' + section)?.scrollIntoView({ block: 'start' })}>{t('admin.section.' + section)}</button>)}
    </nav>
    <FormFeedback error={error} onReload={live?.id ? () => onReload(live.id) : undefined} copyValues={copyValues} />
      <fieldset id="product-information" disabled={pending} className="grid min-w-0 gap-3 sm:grid-cols-2">
        <legend className="mb-3 font-semibold">{t('admin.section.information')}</legend>
        {text('reference',t('admin.product.reference'),live?.reference,true)}
        {text('titleEn',t('admin.product.titleEn'),live?.title.en,true)}
        {text('titleJa',t('admin.product.titleJa'),live?.title.ja)}
        <Classification view="categories" name="categoryId" label={t('admin.filterCategory')} initialId={live?.categoryId} initial={editor.category} />
        <Classification view="brands" name="brandId" label={t('admin.filterBrand')} initialId={live?.brandId} initial={editor.brand} />
        {text('make',t('admin.product.make'),live?.make)}
        {text('model',t('admin.product.model'),live?.model)}
        {text('year',t('admin.product.year'),live?.year,false,true)}
        {text('bodyType',t('admin.product.type'),live?.bodyType)}
        {text('condition',t('admin.product.condition'),live?.condition)}
        {text('mileageKm',t('admin.product.mileage'),live?.mileageKm,false,true)}
        {text('operatingHours',t('admin.product.hours'),live?.operatingHours,false,true)}
        {text('transmission',t('admin.product.transmission'),live?.transmission)}
        {text('fuelType',t('admin.product.fuel'),live?.fuelType)}
        {text('color',t('admin.product.colour'),live?.color)}
        <label>{t('admin.product.descriptionEn')}<textarea name="descriptionEn" className={input} maxLength={20000} aria-invalid={!!fieldErrors?.['description.en']} defaultValue={live?.description?.en} /></label>
        <label>{t('admin.product.descriptionJa')}<textarea name="descriptionJa" className={input} maxLength={20000} aria-invalid={!!fieldErrors?.['description.ja']} defaultValue={live?.description?.ja} /></label>
      </fieldset>
      <fieldset id="product-specifications" disabled={pending} className="min-w-0 space-y-3">
        <legend className="font-semibold">{t('admin.section.specifications')}</legend>
        <ol className="space-y-2">{specs.map((row, index) => <li key={row.id} className="grid gap-2 rounded border p-2 sm:grid-cols-2">
          <label>{t('admin.specKey')}<input required maxLength={100} className={input} value={row.key}
            aria-invalid={!!(fieldErrors?.['specifications.' + index] || fieldErrors?.['specifications.' + row.key])}
            onChange={(event) => { const key = event.currentTarget.value; setSpecs((items) => items.map((item, position) => index === position ? { ...item, key } : item)); }} /></label>
          <label>{t('admin.specValue')}<textarea maxLength={300} className={input} value={row.value}
            onChange={(event) => { const value = event.currentTarget.value; setSpecs((items) => items.map((item, position) => index === position ? { ...item, value } : item)); }} /></label>
          <button type="button" className="min-h-11 justify-self-start px-2 underline" onClick={() => setSpecs((items) => items.filter((item) => item.id !== row.id))}>{t('admin.removeAssociation')}</button>
        </li>)}</ol>
        <button type="button" className="btn btn-secondary min-h-11" disabled={specs.length >= 100}
          onClick={() => setSpecs((items) => [...items, { id: crypto.randomUUID(), key: '', value: '' }])}>{t('admin.addSpec')}</button>
        <ol className="space-y-2">{features.map((row, index) => <li key={row.id} className="grid gap-2 rounded border p-2 sm:grid-cols-2">
          {(['en','ja'] as const).map((lang) => <label key={lang}>{t('admin.feature.' + lang)}
            <textarea maxLength={20000} className={input} value={row[lang] ?? ''} aria-invalid={!!fieldErrors?.['features.' + index + '.' + lang]} onChange={(event) => {
              const value = event.currentTarget.value;
              setFeatures((items) => items.map((item, position) => position === index ? { ...item, [lang]: value } : item));
            }} />
          </label>)}
          <button type="button" className="min-h-11 justify-self-start px-2 underline" onClick={() => setFeatures((items) => items.filter((item) => item.id !== row.id))}>{t('admin.removeAssociation')}</button>
        </li>)}</ol>
        <button type="button" className="btn btn-secondary min-h-11" disabled={features.length >= 30}
          onClick={() => setFeatures((items) => [...items, { id: crypto.randomUUID(), en: '' }])}>{t('admin.addFeature')}</button>
      </fieldset>
      <fieldset id="product-photos" disabled={pending} className="min-w-0 space-y-2">
        <legend className="mb-2 font-semibold">{t('admin.section.photos')}</legend>
        <p className="text-sm">{t('admin.product.coverHint')}</p>
        <ol className="space-y-2">{gallery.map((image, index) => {
          const asset = image.asset;
          return <li key={image.mediaId + index} className="flex flex-wrap items-center gap-2 rounded border p-2"
            onDragOver={(event) => { if (dragIndex.current !== null) event.preventDefault(); }}
            onDrop={(event) => {
              if (dragIndex.current === null) return;
              event.preventDefault();
              move(dragIndex.current, index);
              dragIndex.current = null;
            }}>
            {asset && <MediaImage src={asset.url} alt="" width={160} sizes="80px" className="h-14 w-20 object-contain" />}
            {index === 0 && <span className="rounded bg-primary-100 px-2 py-1 text-xs">{t('admin.cover')}</span>}
            <button type="button" draggable={!pending} aria-label={t('admin.dragPhoto')} className="grid min-h-11 min-w-11 cursor-grab place-items-center"
              onDragStart={(event) => { dragIndex.current = index; event.dataTransfer.setData('text/plain', String(index)); }}
              onDragEnd={() => { dragIndex.current = null; }}><GripVertical size={18} aria-hidden="true" /></button>
            <span className="min-w-0 break-all text-sm">{asset?.fileName ?? image.mediaId + ' · ' + t('admin.unavailable')}
              {asset?.width && asset.height ? ' · ' + asset.width + ' × ' + asset.height : ''}
            </span>
            <button type="button" className="min-h-11 px-2" disabled={index === 0} onClick={() => move(index, 0)}>{t('admin.product.makeCover')}</button>
            <button type="button" className="min-h-11 px-2" disabled={index === 0} onClick={() => move(index, index - 1)}>{t('admin.product.moveUp')}</button>
            <button type="button" className="min-h-11 px-2" disabled={index === gallery.length - 1} onClick={() => move(index, index + 1)}>{t('admin.product.moveDown')}</button>
            <button type="button" className="min-h-11 px-2" onClick={() => setGallery(gallery.filter((_, i) => index !== i))}>{t('admin.remove')}</button>
            {(['en', 'ja'] as const).map((lang) => <label key={lang} className="w-full">{t('admin.alt.' + lang)}
              <input maxLength={20000} className={input} value={image.alt?.[lang] ?? ''} onChange={(event) => {
                const value = event.currentTarget.value;
                setGallery((rows) => rows.map((item, i) => i === index
                  ? { ...item, alt: { en: item.alt?.en ?? '', ...item.alt, [lang]: value } }
                  : item));
              }} />
            </label>)}
          </li>;
        })}</ol>
        {duplicatePhotos && <p role="alert">{t('admin.field.DUPLICATE_MEDIA')}</p>}
        <AssetPicker max={galleryRoom} exclude={gallery.map(({ mediaId }) => mediaId)} disabled={pending}
          onSelect={(assets) => setGallery((rows) => [...rows, ...assets.filter((asset) => !rows.some((row) => row.mediaId === asset.id))
            .map((asset) => ({ mediaId: asset.id, alt: null, asset }))].slice(0, 30))}>
          {administrator ? <UploadControls uploads={uploads} batch={batch} maxFiles={galleryRoom} disabled={pending || galleryRoom < 1} /> : <p>{t('admin.uploadRestricted')}</p>}
        </AssetPicker>
      </fieldset>
      <fieldset id="product-publishing" disabled={pending} className="grid min-w-0 gap-3 sm:grid-cols-2">
        <legend className="mb-3 font-semibold">{t('admin.section.publishing')}</legend>
        {choice('stock',t('admin.product.stockStatus'),productStocks.map((id) => ({ id, name: t('admin.stock.' + id) })),live?.stock ?? 'unknown')}
        {choice('publication',t('admin.product.visibility'),publicationStates.map((id) => ({ id, name: t('admin.publication.' + id) })),live?.publication ?? 'draft')}
        <details className="rounded border p-2 sm:col-span-2">
          <summary className="cursor-pointer py-2">{t('admin.internalPricing')}</summary>
          <p className="text-sm">{t('admin.internalPricingHelp')}</p>
          {live?.currency && existingDigits === undefined && <p className="text-sm">{t('admin.legacyCurrency')}</p>}
          <div className="grid gap-2 sm:grid-cols-2">
            <label>{t('admin.priceAmount')}<input name="price" inputMode="decimal" defaultValue={initialPrice} maxLength={24} className={input} /></label>
            <label>{t('admin.currencyCode')}<input name="currency" defaultValue={live?.currency ?? ''} maxLength={3} className={input} /></label>
          </div>
        </details>
        {text('seoTitleEn',t('admin.product.seoTitleEn'),live?.seoTitle?.en)}
        {text('seoTitleJa',t('admin.product.seoTitleJa'),live?.seoTitle?.ja)}
        {text('seoDescriptionEn',t('admin.product.seoDescriptionEn'),live?.seoDescription?.en)}
        {text('seoDescriptionJa',t('admin.product.seoDescriptionJa'),live?.seoDescription?.ja)}
        <label><input type="checkbox" name="featured" defaultChecked={live?.featured} /> {t('admin.product.featured')}</label>
        <label><input type="checkbox" name="previouslyTraded" defaultChecked={live?.previouslyTraded} /> {t('admin.product.previouslyTraded')}</label>
      </fieldset>
      {!hasPhoto && <p role="status">{t('admin.missingPhoto')}</p>}
      {hasPhoto && <p className="text-sm">{t('admin.photoReady')}</p>}
      {pending && <p role="status">{t('admin.saving')}</p>}
      {!pending && changed && <p role="status">{t('admin.unsaved')}</p>}
      <div className="sticky bottom-0 z-[55] -mx-4 grid grid-cols-2 gap-2 border-t border-slate-200 bg-white p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:static sm:mx-0 sm:flex sm:flex-wrap sm:p-0 sm:pt-4">
        <button type="submit" className="btn btn-primary min-h-11" disabled={pending || uploadPending || duplicatePhotos}>{t('admin.saveChanges')}</button>
        {!published && <button type="submit" className="btn btn-secondary min-h-11" value="draft" disabled={pending || uploadPending || duplicatePhotos}>{t('admin.saveDraft')}</button>}
        <button type="submit" className="btn btn-secondary min-h-11" value="preview" disabled={pending || uploadPending || duplicatePhotos}>
          {t(!live?.publication || live.publication === 'draft' ? 'admin.saveDraftPreview' : 'admin.saveChangesPreview')}
        </button>
        <button type="submit" className="btn btn-secondary min-h-11" value="published" disabled={pending || uploadPending || duplicatePhotos || !hasPhoto}>{t('admin.publish')}</button>
        <button type="button" className="min-h-11 rounded-md border border-slate-300 px-3 text-sm" disabled={pending}
          onClick={() => { if (canLeave()) onClose(); }}>{t('admin.close')}</button>
      </div>
  </form>;
}
