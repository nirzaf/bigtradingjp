import { useCallback, useEffect, useRef, useState } from 'react';
import type { AdminAsset, AdminErrorCode, AdminUploadStatus } from '../../types/admin';
import { AdminApiError, adminApiError, adminRequest } from './adminApi';

const endpoint = '/api/admin/media';
const visibleSlots = 3;
const supported = new Set(['image/jpeg', 'image/png', 'image/webp']);

type QueueState = 'queued' | 'uploading' | 'uploaded' | 'cancelled' | 'failed' | 'recover';
export type AdminUploadItem = {
  id: string;
  sequence: number;
  file: File;
  state: QueueState;
  progress: number;
  ticket?: string;
  asset?: AdminAsset;
  error?: AdminErrorCode;
  batch?: string;
};

function transfer(file: File, ticket: string, signal: AbortSignal, progress: (value: number) => void) {
  return new Promise<AdminAsset>((resolve, reject) => {
    if (signal.aborted) { reject(signal.reason); return; }
    const xhr = new XMLHttpRequest();
    const abort = () => xhr.abort();
    xhr.open('POST', endpoint);
    xhr.setRequestHeader('X-Upload-Ticket', ticket);
    xhr.responseType = 'json';
    xhr.timeout = 90_000;
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) progress(Math.min(99, Math.round(100 * event.loaded / event.total)));
    };
    xhr.onloadend = () => {
      signal.removeEventListener('abort', abort);
      if (signal.aborted) reject(signal.reason);
      else if ((xhr.status === 201 || xhr.status === 200) && xhr.response?.id === ticket) resolve(xhr.response as AdminAsset);
      else reject(adminApiError(xhr.status, xhr.response));
    };
    signal.addEventListener('abort', abort, { once: true });
    const data = new FormData();
    data.set('file', file);
    xhr.send(data);
  });
}

export function useAdminUploads(enabled: boolean, completed?: () => void) {
  const [items, setItems] = useState<AdminUploadItem[]>([]);
  const [tooMany, setTooMany] = useState(false);
  const controllers = useRef(new Map<string, AbortController>());
  const alive = useRef(false);
  const limits = useRef<number | undefined>(undefined);
  const sequence = useRef(0);
  const patch = useCallback((id: string, changes: Partial<AdminUploadItem>) =>
    setItems((rows) => rows.map((item) => item.id === id ? { ...item, ...changes } : item)), []);

  const clear = useCallback(() => {
    for (const controller of controllers.current.values()) controller.abort();
    controllers.current.clear();
    limits.current = undefined;
    setItems([]);
    setTooMany(false);
  }, []);

  useEffect(() => {
    const active = controllers.current;
    alive.current = true;
    return () => {
      alive.current = false;
      for (const controller of active.values()) controller.abort();
    };
  }, []);

  const run = useCallback(async (item: AdminUploadItem, controller: AbortController) => {
    const signal = controller.signal;
    let ticket = item.ticket;
    const status = (id: string, check?: AbortSignal) => adminRequest<AdminUploadStatus>(endpoint + '?view=upload&id=' + encodeURIComponent(id), undefined, check);
    const success = (asset: AdminAsset) => {
      if (alive.current && controllers.current.has(item.id)) {
        patch(item.id, { asset, ticket, progress: 100, state: 'uploaded', error: undefined });
        completed?.();
      }
    };
    try {
      if (!item.file.size || !supported.has(item.file.type)) throw new AdminApiError('UPLOAD_INVALID_FILE', 422);
      const maxBytes = limits.current ?? (await adminRequest<{ maxBytes: number }>(endpoint + '?view=upload-limits', undefined, signal)).maxBytes;
      limits.current = maxBytes;
      if (item.file.size > maxBytes) throw new AdminApiError('PAYLOAD_TOO_LARGE', 413);
      if (ticket) {
        let info = await status(ticket, signal);
        if (info.state === 'processing' && info.leaseExpiresAt && Date.parse(info.leaseExpiresAt) > Date.now()) {
          throw new AdminApiError('UPLOAD_IN_PROGRESS', 409);
        }
        if (info.state === 'processing' || info.state === 'reconcile') {
          info = await adminRequest<AdminUploadStatus>(endpoint, { action: 'reconcile-upload', id: ticket }, signal);
        }
        if (info.asset) { success(info.asset); return; }
        if (info.state === 'retryable' && info.expiresAt && Date.parse(info.expiresAt) <= Date.now()) {
          await adminRequest(endpoint, { action: 'resume-upload', id: ticket }, signal);
        }
      } else {
        const issued = await adminRequest<{ tickets: string[]; maxBytes: number }>(endpoint, { action: 'authorize', count: 1 }, signal);
        ticket = issued.tickets[0];
        patch(item.id, { ticket });
        if (item.file.size > issued.maxBytes) throw new AdminApiError('PAYLOAD_TOO_LARGE', 413);
      }
      success(await transfer(item.file, ticket, signal, (value) => patch(item.id, { progress: value })));
    } catch (error) {
      if (!alive.current || !controllers.current.has(item.id)) return;
      const code = error instanceof AdminApiError ? error.code : 'INTERNAL_ERROR';
      if (ticket && (signal.aborted || code === 'INTERNAL_ERROR' || code === 'MEDIA_RECONCILIATION_REQUIRED' || code === 'UPLOAD_IN_PROGRESS')) {
        try {
          const checked = await status(ticket, AbortSignal.timeout(10_000));
          if (checked.asset) { success(checked.asset); return; }
          if (checked.state === 'processing' || checked.state === 'reconcile') {
            patch(item.id, { ticket, state: 'recover', error: code === 'UPLOAD_IN_PROGRESS' ? code : 'MEDIA_RECONCILIATION_REQUIRED' });
            return;
          }
        } catch {
          patch(item.id, { ticket, state: 'recover', error: 'MEDIA_RECONCILIATION_REQUIRED' });
          return;
        }
      }
      patch(item.id, { ticket, state: signal.aborted ? 'cancelled' : 'failed', error: signal.aborted ? undefined : code });
    } finally {
      controllers.current.delete(item.id);
    }
  }, [patch, completed]);

  useEffect(() => {
    if (!enabled || !alive.current) return;
    for (const item of items) {
      if (controllers.current.size >= visibleSlots) break;
      if (item.state !== 'queued' || controllers.current.has(item.id)) continue;
      const controller = new AbortController();
      controllers.current.set(item.id, controller);
      patch(item.id, { state: 'uploading', progress: 0, error: undefined });
      void run(item, controller);
    }
  }, [enabled, items, patch, run]);

  const enqueue = (files: FileList | File[], batch?: string, maxFiles = 10) => {
    if (!enabled) return;
    setTooMany(files.length > Math.min(10, maxFiles));
    if (files.length > Math.min(10, maxFiles)) return;
    const queued = Array.from(files).map((file): AdminUploadItem => ({
      id: crypto.randomUUID(), file, state: 'queued', progress: 0, batch, sequence: sequence.current++,
    }));
    setItems((rows) => [...rows, ...queued]);
  };
  const resumeWithFile = (file: File, ticket: string) => {
    if (!enabled) return;
    const created: AdminUploadItem = { id: crypto.randomUUID(), file, state: 'queued', progress: 0, ticket, sequence: sequence.current++ };
    setItems((rows) => rows.some((row) => row.ticket === ticket)
      ? rows.map((row) => row.ticket === ticket && retryable(row) ? { ...row, file, state: 'queued', error: undefined } : row)
      : [...rows, created]);
  };
  const cancel = (id: string) => {
    const controller = controllers.current.get(id);
    if (controller) controller.abort();
    else setItems((rows) => rows.map((item) => item.id === id && item.state === 'queued' ? { ...item, state: 'cancelled' } : item));
  };
  const retryable = (item: AdminUploadItem) =>
    ['cancelled', 'failed', 'recover'].includes(item.state) && !controllers.current.has(item.id);
  const retry = (id?: string) => setItems((rows) => rows.map((row) =>
    (!id || row.id === id) && retryable(row) ? { ...row, state: 'queued', error: undefined } : row));
  const clearCompleted = () => setItems((rows) => rows.filter((row) => row.state !== 'uploaded'));
  return { items, tooMany, enqueue, resumeWithFile, cancel, retry, clearCompleted, clear };
}

export type AdminUploads = ReturnType<typeof useAdminUploads>;
