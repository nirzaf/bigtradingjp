import { Link } from '@tanstack/react-router';
import { useEffect, useState, type FormEvent } from 'react';
import { adminRequest, type Asset } from './MediaLibrary';
import { csvHeaders, parseInventory, writeCsv } from '../../utils/inventoryCsv';
import MediaImage from '../ui/MediaImage';
import type { Bilingual, products } from '../../db/schema';

type Product = typeof products.$inferSelect & { gallery: { mediaId: string; alt: Bilingual | null }[] };
type Choice = { id: string; name: string | Bilingual };
type Result = { rows: Product[]; more: boolean };

const input = 'block min-h-11 w-full rounded border border-slate-300 px-3 py-2';
const stocks = ['unknown', 'available', 'reserved', 'sold'] as const;
const visibility = ['draft', 'published', 'archived'] as const;

export default function ProductEditor({ assets, ja }: { assets: Asset[]; ja: boolean }) {
  const [result, setResult] = useState<Result>({ rows: [], more: false });
  const [category, setCategory] = useState<Choice[]>([]);
  const [brand, setBrand] = useState<Choice[]>([]);
  const [editing, setEditing] = useState<Product | 'new' | null>(null);
  const [gallery, setGallery] = useState<Product['gallery']>([]);
  const [selection, setSelection] = useState<string[]>([]);
  const [csv, setCsv] = useState<ReturnType<typeof parseInventory>>();
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(0);
  const [revision, setRevision] = useState(0);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const live = editing === 'new' ? null : editing;

  useEffect(() => {
    let active = true;
    void Promise.all([
      adminRequest<Result>('/api/admin/records?view=products&page=' + page + '&q=' + encodeURIComponent(query)),
      adminRequest<Choice[]>('/api/admin/records?view=categories'),
      adminRequest<Choice[]>('/api/admin/records?view=brands'),
    ]).then(([data, categories, brands]) => {
      if (active) { setResult(data); setCategory(categories); setBrand(brands); }
    }).catch(() => { if (active) setError('Could not load inventory'); });
    return () => { active = false; };
  }, [page, query, revision]);

  function open(row: Product | 'new') {
    setEditing(row === 'new' ? row : { ...row });
    setGallery(row === 'new' ? [] : row.gallery);
  }

  function move(from: number, to: number) {
    if (to < 0 || to >= gallery.length) return;
    const ordered = [...gallery];
    const [image] = ordered.splice(from, 1);
    ordered.splice(to, 0, image);
    setGallery(ordered);
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const value = (name: string) => String(fields.get(name) ?? '').trim();
    const pair = (key: string): Bilingual | null => value(key + 'En') ? { en: value(key + 'En'), ja: value(key + 'Ja') || undefined } : null;
    const numeric = (key: string) => value(key) === '' ? null : Number(value(key));
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    const publication = submitter?.getAttribute('value') || value('publication');
    setError('');
    setSaving(true);
    try {
      await adminRequest('/api/admin/records', {
        action: 'product', id: live?.id || undefined, gallery, publication, reference: value('reference'),
        title: pair('title'), description: pair('description'), seoTitle: pair('seoTitle'), seoDescription: pair('seoDescription'),
        year: numeric('year'), mileageKm: numeric('mileageKm'), operatingHours: numeric('operatingHours'),
        priceMinor: numeric('priceMinor'), currency: value('currency').toUpperCase() || null,
        specifications: JSON.parse(value('specifications') || '{}'),
        features: value('features').split('\n').map((line) => line.trim()).filter(Boolean).map((line) => {
          const [en, ja] = line.split('|').map((item) => item.trim());
          return { en, ja: ja || undefined };
        }),
        ...Object.fromEntries(['make', 'model', 'condition', 'color', 'bodyType', 'transmission', 'fuelType', 'brandId', 'categoryId'].map((key) => [key, value(key) || null])),
        stock: value('stock'), featured: fields.has('featured'), previouslyTraded: fields.has('previouslyTraded'), quotation: !fields.has('showPrice'),
      });
      setEditing(null);
      setRevision((x) => x + 1);
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Could not save product');
    } finally { setSaving(false); }
  }

  const label = (en: string, jp: string) => ja ? jp : en;
  const title = label('Products', '商品');
  const buttons = <div className="flex flex-wrap gap-2">
    <button className="btn btn-secondary min-h-11" value="draft" disabled={saving}>{label('Save draft','下書き保存')}</button>
    <button className="btn btn-primary min-h-11" disabled={saving}>{label('Save selection','保存')}</button>
    <button className="btn btn-primary min-h-11" value="published" disabled={saving}>{label('Publish','公開')}</button>
    <button type="button" className="min-h-11 px-3" onClick={() => { if (window.confirm(label('Close the editor and discard unsaved changes?','未保存の変更を破棄しますか？'))) setEditing(null); }}>{label('Close','閉じる')}</button>
  </div>;

  async function bulk(publication?: 'published' | 'archived', stock?: typeof stocks[number]) {
    try {
      await adminRequest('/api/admin/records', { action: 'bulk', ids: selection, publication, stock });
      setSelection([]);
      setRevision((x) => x + 1);
    } catch { setError('Could not update the selection'); }
  }

  async function importCsv() {
    if (!csv) return;
    try {
      await adminRequest('/api/admin/records', { action: 'import', rows: csv });
      setCsv(undefined);
      setRevision((x) => x + 1);
    } catch { setError('Import failed. Check whether a reference already exists.'); }
  }

  function text(name: string, caption: string, defaultValue?: string | number | null, required?: boolean, numeric?: boolean) {
    return <label key={name}>{caption}<input name={name} className={input} defaultValue={defaultValue ?? ''} required={required} type={numeric ? 'number' : 'text'} min={numeric ? 0 : undefined} /></label>;
  }
  function choice(name: string, caption: string, values: Choice[], selected?: string | null) {
    return <label>{caption}<select name={name} className={input} defaultValue={selected ?? ''}>
      <option value="">—</option>
      {values.map((item) => <option key={item.id} value={item.id}>{typeof item.name === 'string' ? item.name : ja ? item.name.ja || item.name.en : item.name.en}</option>)}
    </select></label>;
  }
  return <section className="space-y-5">
    <div className="flex flex-wrap justify-between gap-3">
      <h2 className="text-2xl font-semibold">{title}</h2>
      {editing === null && <button className="btn btn-primary min-h-11" onClick={() => open('new')}>{label('Add product','商品を追加')}</button>}
    </div>
    {error && <p role="alert" className="rounded border border-red-200 bg-red-50 p-3 text-red-800">{error}</p>}
    {editing !== null ? <form onSubmit={save} key={live?.id ?? 'new'} className="space-y-6 rounded border bg-white p-4 md:p-6">
      <fieldset className="grid gap-3 sm:grid-cols-2">
        <legend className="mb-3 font-semibold">{label('Product information','商品情報')}</legend>
        {text('reference',label('Reference','管理番号'),live?.reference,true)}
        {text('titleEn',label('Title (EN)','商品名（英語）'),live?.title.en,true)}
        {text('titleJa',label('Title (JA)','商品名（日本語）'),live?.title.ja)}
        {choice('categoryId',label('Category','カテゴリー'),category,live?.categoryId)}
        {choice('brandId',label('Brand','ブランド'),brand,live?.brandId)}
        {text('make',label('Make','メーカー'),live?.make)}
        {text('model',label('Model','モデル'),live?.model)}
        {text('year',label('Year','年式'),live?.year,false,true)}
        {text('bodyType',label('Type','種類'),live?.bodyType)}
        {text('condition',label('Condition','状態'),live?.condition)}
        {text('mileageKm',label('Mileage (km)','走行距離（km）'),live?.mileageKm,false,true)}
        {text('operatingHours',label('Operating hours','稼働時間'),live?.operatingHours,false,true)}
        {text('transmission',label('Transmission','変速機'),live?.transmission)}
        {text('fuelType',label('Fuel','燃料'),live?.fuelType)}
        {text('color',label('Colour','色'),live?.color)}
        <label>{label('Description (EN)','説明（英語）')}<textarea name="descriptionEn" className={input} defaultValue={live?.description?.en} /></label>
        <label>{label('Description (JA)','説明（日本語）')}<textarea name="descriptionJa" className={input} defaultValue={live?.description?.ja} /></label>
        <label>{label('Specifications (JSON)','仕様（JSON）')}<textarea name="specifications" className={input} defaultValue={JSON.stringify(live?.specifications ?? {}, null, 2)} /></label>
        <label>{label('Features, one EN | JA pair per line','特徴、各行に英語 | 日本語')}<textarea name="features" className={input} defaultValue={live?.features.map(({ en, ja }) => ja ? en + ' | ' + ja : en).join('\n')} /></label>
      </fieldset>
      <fieldset className="space-y-2">
        <legend className="mb-2 font-semibold">{label('Gallery','ギャラリー')}</legend>
        <p className="text-sm">{label('The first image is the cover.','最初の画像がカバーになります。')}</p>
        <ol className="space-y-2">{gallery.map((image, index) => {
          const asset = assets.find((item) => item.id === image.mediaId);
          return <li key={image.mediaId + index} className="flex flex-wrap items-center gap-2 rounded border p-2">
            {asset && <MediaImage src={asset.url} alt="" width={160} sizes="80px" className="h-14 w-20 object-contain" />}
            <span className="min-w-0 break-words text-sm">{asset?.fileName ?? image.mediaId}</span>
            <button type="button" className="min-h-11 px-2" disabled={index === 0} onClick={() => move(index, 0)}>{label('Make cover','カバーにする')}</button>
            <button type="button" className="min-h-11 px-2" disabled={index === 0} onClick={() => move(index, index - 1)}>{label('Move up','上へ')}</button>
            <button type="button" className="min-h-11 px-2" disabled={index === gallery.length - 1} onClick={() => move(index, index + 1)}>{label('Move down','下へ')}</button>
            <button type="button" className="min-h-11 px-2" onClick={() => setGallery(gallery.filter((_, i) => index !== i))}>{label('Remove','削除')}</button>
            <label>{label('Alt text','代替テキスト')}<input className={input} value={image.alt?.en ?? ''} onChange={(event) => {
              const value = event.currentTarget.value;
              setGallery((rows) => rows.map((item, i) =>
                i === index ? { ...item, alt: value ? { en: value, ja: item.alt?.ja } : null } : item,
              ));
            }} /></label>
          </li>;
        })}</ol>
        <label className="block">{label('Add image from library','ライブラリから画像を追加')}
          <select className={input} value="" onChange={(event) => {
            const mediaId = event.currentTarget.value;
            if (mediaId && gallery.length < 30) setGallery([...gallery, { mediaId, alt: null }]);
          }}>
            <option value="">{label('Select image','画像を選択')}</option>
            {assets.map((item) => <option key={item.id} value={item.id}>{item.fileName}</option>)}
          </select>
        </label>
      </fieldset>
      <fieldset className="grid gap-3 sm:grid-cols-2">
        <legend className="mb-3 font-semibold">{label('Availability and SEO','在庫と SEO')}</legend>
        {choice('stock',label('Stock status','在庫状況'),stocks.map((item) => ({ id: item, name: item })),live?.stock ?? 'unknown')}
        {choice('publication',label('Visibility','公開状態'),visibility.map((item) => ({ id: item, name: item })),live?.publication ?? 'draft')}
        {text('priceMinor',label('Price in minor units','最小通貨単位の価格'),live?.priceMinor,false,true)}
        {text('currency',label('Currency code','通貨コード'),live?.currency)}
        {text('seoTitleEn',label('SEO title (EN)','SEO タイトル（英語）'),live?.seoTitle?.en)}
        {text('seoTitleJa',label('SEO title (JA)','SEO タイトル（日本語）'),live?.seoTitle?.ja)}
        {text('seoDescriptionEn',label('SEO description (EN)','SEO 説明（英語）'),live?.seoDescription?.en)}
        {text('seoDescriptionJa',label('SEO description (JA)','SEO 説明（日本語）'),live?.seoDescription?.ja)}
        <label><input type="checkbox" name="featured" defaultChecked={live?.featured} /> {label('Featured','おすすめ')}</label>
        <label><input type="checkbox" name="previouslyTraded" defaultChecked={live?.previouslyTraded} /> {label('Previously traded','取引実績')}</label>
      </fieldset>
      {buttons}
    </form> : <>
      <div className="flex flex-wrap items-end gap-3">
        <label className="block">{label('Import CSV','CSV をインポート')}
          <input className={input} type="file" accept=".csv,text/csv" onChange={async (event) => {
            const file = event.currentTarget.files?.[0];
            if (!file) return;
            try { setError(''); setCsv(parseInventory(await file.text())); }
            catch (failure) { setCsv(undefined); setError(failure instanceof Error ? failure.message : 'Invalid CSV'); }
          }} />
        </label>
        <button className="min-h-11 px-3 underline" onClick={() => writeCsv('products.csv', [[...csvHeaders], ...result.rows.map((row) => [row.reference,row.title.en,row.title.ja,row.make,row.model,row.year,row.stock,row.publication])])}>{label('Export this page','このページをエクスポート')}</button>
      </div>
      {csv && <div className="rounded border bg-white p-4">
        <p className="mb-2">{label('Import preview','インポートのプレビュー')} · {csv.length}</p>
        <ul className="max-h-48 overflow-y-auto">{csv.map((row) => <li key={row.reference}>{row.reference} · {row.titleEn} · {row.publication}</li>)}</ul>
        <button className="btn btn-primary mt-2 min-h-11" onClick={() => void importCsv()}>{label('Import these products','この商品をインポート')}</button>
        <button className="min-h-11 px-3" onClick={() => setCsv(undefined)}>{label('Cancel','キャンセル')}</button>
      </div>}
      {selection.length > 0 && <div className="flex flex-wrap gap-2 rounded border bg-white p-2">
        <button className="min-h-11 px-2 underline" onClick={() => void bulk('published')}>{label('Publish selected','選択を公開')}</button>
        <button className="min-h-11 px-2 underline" onClick={() => void bulk('archived')}>{label('Archive selected','選択をアーカイブ')}</button>
        <button className="min-h-11 px-2 underline" onClick={() => void bulk(undefined, 'sold')}>{label('Mark selected sold','選択を売却済みにする')}</button>
      </div>}
      <label>{label('Search by reference or model','管理番号・モデルで検索')}
        <input className={input} type="search" value={query} onChange={(event) => { setQuery(event.currentTarget.value); setPage(0); }} />
      </label>
      <ul className="divide-y rounded border bg-white">
        {result.rows.map((row) => <li key={row.id} className="flex flex-wrap items-center justify-between gap-3 p-3">
          <div><p className="font-semibold"><input type="checkbox" checked={selection.includes(row.id)} aria-label={row.title.en} onChange={(event) => { const checked = event.currentTarget.checked; setSelection((items) => checked ? [...items, row.id] : items.filter((item) => item !== row.id)); }} /> {ja ? row.title.ja || row.title.en : row.title.en}</p><p className="text-sm">{row.reference} · {row.stock} · {row.publication}</p></div>
          <div>
            <Link to="/admin/products/preview/$productId" params={{ productId: row.id }} className="inline-block px-3 py-3 text-primary-800">{label('Preview','プレビュー')}</Link>
            <button className="min-h-11 px-3 text-primary-800" onClick={() => open({ ...row, id: '', reference: row.reference + '-copy', publication: 'draft' })}>{label('Duplicate','複製')}</button>
            <button className="min-h-11 px-3 text-primary-800" onClick={() => open(row)}>{label('Edit','編集')}</button>
          </div>
        </li>)}
      </ul>
      {result.rows.length === 0 && <p>{label('No matching products.','該当する商品はありません。')}</p>}
      <div className="flex gap-3">
        <button className="min-h-11 disabled:opacity-40" disabled={page === 0} onClick={() => setPage(page - 1)}>{label('Previous','前へ')}</button>
        <button className="min-h-11 disabled:opacity-40" disabled={!result.more} onClick={() => setPage(page + 1)}>{label('Next','次へ')}</button>
      </div>
    </>}
  </section>;
}
