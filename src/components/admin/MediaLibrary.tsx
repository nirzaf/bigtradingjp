import { useEffect, useRef, useState } from 'react';
import { ImagePlus } from 'lucide-react';
import MediaImage from '../ui/MediaImage';

export type Asset = {
  id: string; url: string; fileName: string; width: number | null; height: number | null;
  size: number | null; filePath: string | null; sourcePath: string | null;
};
type Upload = { id: string; file: File; status: 'queued' | 'uploading' | 'done' | 'failed' | 'cancelled'; progress: number };

export async function adminRequest<T>(url: string, data?: unknown): Promise<T> {
  const response = await fetch(url, data === undefined ? undefined : {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error ?? 'Request failed');
  return result;
}

export default function MediaLibrary({ assets, refresh, administrator, ja }: {
  assets: Asset[]; refresh: () => Promise<void>; administrator: boolean; ja: boolean;
}) {
  const [uploads, setUploads] = useState<Upload[]>([]);
  const [replacing, setReplacing] = useState<Asset | null>(null);
  const [error, setError] = useState('');
  const controllers = useRef(new Map<string, AbortController>());
  const mounted = useRef(false);
  const cancelled = useRef(new Set<string>());
  useEffect(() => {
    const pending = controllers.current;
    mounted.current = true;
    return () => { mounted.current = false; pending.forEach((controller) => controller.abort()); };
  }, []);

  function update(id: string, change: Partial<Upload>) {
    setUploads((rows) => rows.map((row) => row.id === id ? { ...row, ...change } : row));
  }

  async function upload(row: Upload) {
    if (!mounted.current || cancelled.current.has(row.id)) return;
    const controller = new AbortController();
    controllers.current.set(row.id, controller);
    update(row.id, { status: 'uploading', progress: 0 });
    try {
      const info = await adminRequest<{ tickets: string[]; maxBytes: number }>('/api/admin/media', { action: 'authorize', count: 1 });
      controller.signal.throwIfAborted();
      if (row.file.size > info.maxBytes) throw new Error('File is too large');
      await new Promise<void>((resolve, reject) => {
        const request = new XMLHttpRequest();
        const abort = () => request.abort();
        request.open('POST', '/api/admin/media');
        request.setRequestHeader('X-Upload-Ticket', info.tickets[0]);
        request.upload.onprogress = (event) => {
          if (event.lengthComputable) update(row.id, { progress: Math.min(99, Math.round(100 * event.loaded / event.total)) });
        };
        controller.signal.addEventListener('abort', abort, { once: true });
        request.onloadend = () => {
          controller.signal.removeEventListener('abort', abort);
          if (request.status === 201) resolve();
          else reject(new Error('Upload failed'));
        };
        request.timeout = 60_000;
        const data = new FormData();
        data.set('file', row.file);
        request.send(data);
      });
      update(row.id, { status: 'done', progress: 100 });
      void refresh();
    } catch {
      update(row.id, { status: controller.signal.aborted ? 'cancelled' : 'failed' });
    } finally {
      controllers.current.delete(row.id);
    }
  }

  function add(files: FileList | null) {
    if (!files) return;
    if (files.length > 10) {
      setError(ja ? '一度に選択できる画像は10件までです。' : 'Select up to 10 images at a time.');
      return;
    }
    setError('');
    const batch = Array.from(files).slice(0, 10).map((file): Upload => ({
      id: crypto.randomUUID(), file, status: 'queued', progress: 0,
    }));
    setUploads((previous) => [...batch, ...previous]);
    void (async () => {
      for (let i = 0; i < batch.length; i += 3) await Promise.all(batch.slice(i, i + 3).map(upload));
    })();
  }

  async function mutate(action: 'delete' | 'replace', asset: Asset, replacementId?: string) {
    setError('');
    try {
      await adminRequest('/api/admin/media', { action, id: asset.id, replacementId });
      setReplacing(null);
      await refresh();
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Request failed');
    }
  }

  const status = ja
    ? { queued: '待機中', uploading: '送信中', done: '完了', failed: '失敗', cancelled: 'キャンセル済み' }
    : { queued: 'Queued', uploading: 'Uploading', done: 'Uploaded', failed: 'Failed', cancelled: 'Cancelled' };

  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-2xl font-semibold">{ja ? 'メディアライブラリ' : 'Media library'}</h2>
        {administrator && <label className="btn btn-primary min-h-11 cursor-pointer gap-2 focus-within:ring-2 focus-within:ring-offset-2">
          <ImagePlus size={19} aria-hidden="true" />
          {ja ? '画像を追加' : 'Add images'}
          <input type="file" className="sr-only" accept="image/jpeg,image/png,image/webp" multiple
            onChange={(e) => { add(e.currentTarget.files); e.currentTarget.value = ''; }} />
        </label>}
      </div>
      {error && <p role="alert" className="rounded border border-red-200 bg-red-50 p-3 text-red-800">{error}</p>}
      {uploads.length > 0 && <ul className="divide-y rounded border bg-white" aria-live="polite">
        {uploads.map((row) => <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 p-3">
          <span className="min-w-0 break-all text-sm">{row.file.name}</span>
          <span className="text-sm">{status[row.status]}</span>
          {row.status === 'uploading' && <>
            <progress value={row.progress} max={100} aria-label={row.file.name} />
            <button type="button" onClick={() => controllers.current.get(row.id)?.abort()} className="min-h-11 px-3">{ja ? '中止' : 'Cancel'}</button>
          </>}
          {row.status === 'queued' && <button type="button" className="min-h-11 px-3" onClick={() => {
            cancelled.current.add(row.id);
            update(row.id, { status: 'cancelled' });
          }}>{ja ? '中止' : 'Cancel'}</button>}
          {(row.status === 'failed' || row.status === 'cancelled') &&
            <button type="button" onClick={() => { cancelled.current.delete(row.id); void upload(row); }} className="min-h-11 px-3">{ja ? '再試行' : 'Retry'}</button>}
        </li>)}
      </ul>}
      {replacing && <form className="flex flex-wrap items-end gap-3 rounded border bg-white p-4" onSubmit={(event) => {
        event.preventDefault();
        void mutate('replace', replacing, String(new FormData(event.currentTarget).get('replacement')));
      }}>
        <label className="block">{ja ? '差し替える画像' : 'Replace references to'} {replacing.fileName}
          <select name="replacement" className="mt-1 block min-h-11 max-w-full rounded border px-2" required>
            <option value="">{ja ? '画像を選択' : 'Choose an image'}</option>
            {assets.filter((asset) => asset.id !== replacing.id).map((asset) => <option key={asset.id} value={asset.id}>{asset.fileName}</option>)}
          </select>
        </label>
        <button className="btn btn-primary min-h-11">{ja ? '差し替え' : 'Replace'}</button>
        <button type="button" className="min-h-11 px-3" onClick={() => setReplacing(null)}>{ja ? 'キャンセル' : 'Cancel'}</button>
      </form>}
      {assets.length === 0 && <p>{ja ? '画像はありません。' : 'There are no images yet.'}</p>}
      <ul className="grid grid-cols-2 gap-3 lg:grid-cols-3 2xl:grid-cols-4">
        {assets.map((asset) => <li key={asset.id} className="min-w-0 overflow-hidden rounded border bg-white">
          <MediaImage src={asset.url} alt="" width={320} sizes="(max-width: 640px) 45vw, 240px" loading="lazy" className="aspect-[4/3] w-full bg-slate-100 object-contain" />
          <div className="space-y-1 p-3">
            <p className="break-words text-sm font-semibold">{asset.fileName}</p>
            {asset.width && asset.height && <p className="text-sm text-slate-600">{asset.width} × {asset.height}</p>}
            {administrator && <div className="flex flex-wrap gap-2 text-sm">
              <button type="button" className="min-h-11 text-primary-800" onClick={() => setReplacing(asset)}>{ja ? '差し替え' : 'Replace'}</button>
              {!asset.sourcePath && <button type="button" className="min-h-11 text-red-700" onClick={() => {
                if (window.confirm(ja ? 'この画像を削除しますか？' : 'Delete this image?')) void mutate('delete', asset);
              }}>{ja ? '削除' : 'Delete'}</button>}
            </div>}
          </div>
        </li>)}
      </ul>
    </section>
  );
}
