import { createContext, useContext, useEffect, useEffectEvent, useState } from 'react';
import { adminErrorStatus, adminFieldKeys, type AdminErrorCode, type AdminErrorResponse, type AdminFieldError } from '../../types/admin';
import { translate, type Language } from '../../contexts/LanguageContext';
import type { Bilingual } from '../../db/schema';

export const adminSessionExpired = 'btj:admin-session-expired';
export const adminResourcesChanged = 'btj:admin-resources-changed';
export type AdminReadResource = 'inventory' | 'dashboard' | 'categories' | 'brands' | 'staff-options' | 'media';

const recordChanges: Partial<Record<string, AdminReadResource[]>> = {
  product: ['inventory', 'dashboard'], bulk: ['inventory', 'dashboard'], import: ['inventory', 'dashboard'],
  category: ['categories'], brand: ['brands'], user: ['staff-options'], enquiry: ['dashboard'],
};
const mediaChanges: Partial<Record<string, AdminReadResource[]>> = {
  delete: ['media'], 'reconcile-upload': ['media'], replace: ['media', 'inventory', 'categories', 'brands'],
};

function readResource(url: string): AdminReadResource | undefined {
  const [path, query] = url.split('?', 2);
  if (path === '/api/admin/media') return 'media';
  if (path !== '/api/admin/records') return;
  const view = new URLSearchParams(query).get('view');
  switch (view) {
    case 'products': return 'inventory';
    case null: return 'dashboard';
    case 'dashboard': case 'categories': case 'brands': case 'staff-options': return view;
  }
}

export function formatTokyoDate(value: string, japanese: boolean) {
  return new Intl.DateTimeFormat(japanese ? 'ja-JP' : 'en-GB', {
    dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Tokyo',
  }).format(new Date(value));
}

export class AdminApiError extends Error {
  constructor(
    readonly code: AdminErrorCode,
    readonly status: number,
    readonly fieldErrors?: Record<string, AdminFieldError>,
    readonly affectedIds?: string[],
    readonly references?: string[],
    readonly correlationId?: string,
  ) {
    super(code);
  }
}

const fallbackCode = (status: number): AdminErrorCode => {
  if (status === 401) return 'AUTH_REQUIRED';
  if (status === 403) return 'FORBIDDEN';
  if (status === 400) return 'INVALID_INPUT';
  if (status === 404) return 'NOT_FOUND';
  if (status === 409) return 'REVISION_CONFLICT';
  if (status === 413) return 'PAYLOAD_TOO_LARGE';
  if (status === 429) return 'RATE_LIMITED';
  return 'INTERNAL_ERROR';
};

export function adminApiError(status: number, payload?: unknown) {
  if (status === 401 && typeof window !== 'undefined') window.dispatchEvent(new Event(adminSessionExpired));
  const data = payload && typeof payload === 'object' ? payload as Partial<AdminErrorResponse> : {};
  const code = data.code && Object.prototype.hasOwnProperty.call(adminErrorStatus, data.code) && adminErrorStatus[data.code] === status
    ? data.code : fallbackCode(status);
  const fields = data.fieldErrors && typeof data.fieldErrors === 'object'
    ? Object.fromEntries(Object.entries(data.fieldErrors).filter(([, key]) => adminFieldKeys.includes(key)))
    : undefined;
  const strings = (values: unknown) => Array.isArray(values) ? values.filter((value): value is string => typeof value === 'string') : undefined;
  return new AdminApiError(code, status, fields, strings(data.affectedIds), strings(data.references),
    typeof data.correlationId === 'string' ? data.correlationId : undefined);
}

export async function adminRequest<T = unknown>(path: string, data?: unknown, signal?: AbortSignal): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      method: data === undefined ? 'GET' : 'POST', credentials: 'same-origin', signal,
      headers: data === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: data === undefined ? undefined : JSON.stringify(data),
    });
  } catch {
    if (signal?.aborted) throw signal.reason;
    throw adminApiError(0);
  }
  let value: unknown;
  if (response.headers.get('Content-Type')?.includes('application/json')) {
    try { value = await response.json(); }
    catch { if (signal?.aborted) throw signal.reason; }
  }
  signal?.throwIfAborted();
  const action = data && typeof data === 'object' && 'action' in data ? data.action : undefined;
  if (typeof window !== 'undefined' && typeof action === 'string') {
    const changes = path === '/api/admin/records' && response.ok ? recordChanges
      : path === '/api/admin/media' && (response.ok || response.status === 503) ? mediaChanges : undefined;
    if (changes && Object.prototype.hasOwnProperty.call(changes, action)) {
      window.dispatchEvent(new CustomEvent(adminResourcesChanged, { detail: changes[action] }));
    }
  }
  if (!response.ok) throw adminApiError(response.status, value);
  if (value === undefined && response.status !== 204) throw adminApiError(0);
  return value as T;
}

export function adminMessage(error: unknown, language: Language) {
  const problem = error instanceof AdminApiError ? error : adminApiError(0);
  const message = translate(language, 'admin.error.' + problem.code);
  const field = Object.values(problem.fieldErrors ?? {})[0];
  const detail = field && field !== 'INVALID_VALUE' ? translate(language, 'admin.field.' + field) : '';
  const records = problem.references?.join(', ');
  return [message, detail, records, problem.correlationId].filter(Boolean).join(' ');
}

export function bilingualValue(en: string, ja: string, field: string, previous?: Bilingual | null): Bilingual | null {
  if (previous && en === previous.en && ja === (previous.ja ?? '')) return previous;
  if (en.trim()) return { en, ...(ja.trim() ? { ja } : {}) };
  if (ja.trim()) throw new AdminApiError('INVALID_INPUT', 400, { [field + '.en']: 'EN_REQUIRED' });
  return null;
}

type CacheKind = 'lookup' | 'inventory';
type PendingRead = { controller: AbortController; promise: Promise<unknown>; readers: number; cache?: CacheKind };
type CachedRead = { data: unknown; expires: number };

// The workspace owns this instance. General record responses only share in-flight requests.
export function createAdminReads() {
  const pending = new Map<string, PendingRead>();
  const lookups = new Map<string, CachedRead>();
  const inventory = new Map<string, CachedRead>();
  const abort = (url: string, read: PendingRead) => {
    pending.delete(url);
    read.controller.abort();
  };
  const cached = (entries: Map<string, CachedRead>, url: string) => {
    const entry = entries.get(url);
    return entry && entry.expires > Date.now() ? entry : undefined;
  };

  function read<T>(url: string, signal: AbortSignal, cache?: CacheKind): Promise<T> {
    if (signal.aborted) return Promise.reject(signal.reason);
    const lookup = cache === 'lookup' ? cached(lookups, url) : undefined;
    if (lookup) return Promise.resolve(lookup.data as T);
    let request = pending.get(url);
    if (!request) {
      const controller = new AbortController();
      const started: PendingRead = { controller, readers: 0, cache, promise: adminRequest(url, undefined, controller.signal)
        .then((data) => {
          if (started.cache && pending.get(url) === started && !controller.signal.aborted) {
            const isInventory = started.cache === 'inventory';
            const entries = isInventory ? inventory : lookups;
            entries.delete(url);
            if (entries.size >= (isInventory ? 32 : 128)) entries.delete(entries.keys().next().value!);
            entries.set(url, { data, expires: Date.now() + (isInventory ? 30_000 : 300_000) });
          }
          return data;
        }).finally(() => { if (pending.get(url) === started) pending.delete(url); }) };
      pending.set(url, started);
      request = started;
    }
    const active = request;
    active.cache ??= cache;
    active.readers++;
    return new Promise<T>((resolve, reject) => {
      let finished = false;
      const release = () => {
        if (finished) return false;
        finished = true;
        signal.removeEventListener('abort', cancel);
        active.readers--;
        if (!active.readers && pending.get(url) === active) abort(url, active);
        return true;
      };
      const cancel = () => { if (release()) reject(signal.reason); };
      signal.addEventListener('abort', cancel, { once: true });
      void active.promise.then((data) => { if (release()) resolve(data as T); }, (error: unknown) => { if (release()) reject(error); });
    });
  }

  return {
    read,
    peekInventory: <T,>(url: string) => cached(inventory, url)?.data as T | undefined,
    forget(url: string) { lookups.delete(url); inventory.delete(url); },
    clear(resources?: readonly AdminReadResource[]) {
      const matches = (url: string) => {
        const resource = readResource(url);
        return !resources || (resource !== undefined && resources.includes(resource));
      };
      for (const entries of [lookups, inventory]) {
        for (const url of entries.keys()) if (matches(url)) entries.delete(url);
      }
      for (const [url, entry] of pending) if (matches(url)) abort(url, entry);
    },
  };
}

type ReadScope = {
  reads: ReturnType<typeof createAdminReads>;
  resourceVersions: Partial<Record<AdminReadResource, number>>;
  sessionVersion: number;
  paused: boolean;
};
const ReadContext = createContext<ReadScope | null>(null);
export const AdminReadProvider = ReadContext.Provider;

export function useAdminReadsPaused() { return useContext(ReadContext)?.paused ?? false; }

export function useAdminLookup() {
  const reads = useContext(ReadContext)?.reads;
  return <T,>(url: string, signal: AbortSignal) => reads ? reads.read<T>(url, signal, 'lookup') : adminRequest<T>(url, undefined, signal);
}

export function useAdminQuery<T>(url: string | null, { lookup = false, inventory = false } = {}) {
  const [version, setVersion] = useState(0);
  const scope = useContext(ReadContext);
  const reads = scope?.reads;
  const resource = url ? readResource(url) : undefined;
  const resourceVersion = resource ? scope?.resourceVersions[resource] ?? 0 : 0;
  const cache = inventory ? 'inventory' : lookup ? 'lookup' : undefined;
  const session = scope?.sessionVersion ?? 0;
  const activeUrl = scope?.paused ? null : url;
  const [result, setResult] = useState<{ url: string; version: number; session: number; resourceVersion: number; data?: T; error?: unknown }>();
  if (result && result.session !== session) setResult(undefined);
  useEffect(() => {
    if (!activeUrl) return;
    const controller = new AbortController();
    const { signal } = controller;
    const request = reads ? reads.read<T>(activeUrl, signal, cache) : adminRequest<T>(activeUrl, undefined, signal);
    void request.then((data) => { if (!signal.aborted) setResult({ url: activeUrl, version, session, resourceVersion, data }); })
      .catch((error: unknown) => {
        if (signal.aborted) return;
        const denied = error instanceof AdminApiError && (error.status === 401 || error.status === 403);
        if (denied) reads?.forget(activeUrl);
        setResult((previous) => ({ url: activeUrl, version, session, resourceVersion, error,
          data: !denied && previous?.url === activeUrl && previous.session === session && previous.resourceVersion === resourceVersion
            ? previous.data : undefined }));
      });
    return () => controller.abort();
  }, [activeUrl, cache, reads, resourceVersion, session, version]);
  const current = activeUrl && result?.url === activeUrl && result.session === session && result.resourceVersion === resourceVersion ? result : undefined;
  const data = current?.data ?? (inventory && activeUrl && !current ? reads?.peekInventory<T>(activeUrl) : undefined);
  const busy = !!activeUrl && current?.version !== version;
  return { data, error: busy ? undefined : current?.error,
    loading: busy && data === undefined, refreshing: busy && data !== undefined,
    refresh: () => { if (lookup && activeUrl) reads?.forget(activeUrl); setVersion((value) => value + 1); } };
}

export function usePagedSearch() {
  const [state, setState] = useState({ text: '', query: '', page: 0 });
  const { text, query } = state;
  useEffect(() => {
    if (text === query) return;
    const timer = window.setTimeout(() => setState((current) => current.text === text ? { text, query: text, page: 0 } : current), 300);
    return () => window.clearTimeout(timer);
  }, [text, query]);
  return { ...state, settling: query !== text,
    setText: (text: string) => setState((previous) => ({ ...previous, text })),
    setPage: (page: number) => setState((previous) => ({ ...previous, page })),
    reset: () => setState({ text: '', query: '', page: 0 }) };
}

export function useScopedSearch(value: string, onCommit: (value: string) => void) {
  const [draft, setDraft] = useState({ observed: value, text: value, requested: [] as string[] });
  const commit = useEffectEvent(onCommit);
  if (value !== draft.observed) {
    setDraft({
      observed: value, text: draft.requested.includes(value) ? draft.text : value,
      requested: draft.requested.filter((entry) => entry !== value),
    });
  }
  useEffect(() => {
    if (draft.text === value || draft.requested.includes(draft.text)) return;
    const timer = window.setTimeout(() => {
      setDraft((current) => ({ ...current, requested: [...current.requested.slice(-4), draft.text] }));
      commit(draft.text);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [draft, value]);
  const setText = (text: string) => setDraft((current) => ({ ...current, text: text.slice(0, 100) }));
  return { text: draft.text, setText, settling: draft.text !== value };
}
