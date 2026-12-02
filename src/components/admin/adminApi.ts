import { createContext, useContext, useEffect, useEffectEvent, useState } from 'react';
import { adminErrorStatus, adminFieldKeys, type AdminErrorCode, type AdminErrorResponse, type AdminFieldError } from '../../types/admin';
import { translate, type Language } from '../../contexts/LanguageContext';
import type { Bilingual } from '../../db/schema';

export const adminSessionExpired = 'btj:admin-session-expired';
export const adminLookupsChanged = 'btj:admin-lookups-changed';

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
  if (typeof window !== 'undefined' && (response.ok || response.status === 503) && action && path.startsWith('/api/admin/') &&
      !['import-preview', 'authorize', 'resume-upload'].includes(String(action))) {
    window.dispatchEvent(new Event(adminLookupsChanged));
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

type PendingRead = { controller: AbortController; promise: Promise<unknown>; readers: number; lookup: boolean };

// The workspace owns this instance. General record responses only share in-flight requests.
export function createAdminReads() {
  const pending = new Map<string, PendingRead>();
  const lookups = new Map<string, { data: unknown; expires: number }>();
  const abort = (url: string, read: PendingRead) => {
    pending.delete(url);
    read.controller.abort();
  };

  function read<T>(url: string, signal: AbortSignal, lookup: boolean): Promise<T> {
    if (signal.aborted) return Promise.reject(signal.reason);
    const cached = lookup ? lookups.get(url) : undefined;
    if (cached && cached.expires > Date.now()) return Promise.resolve(cached.data as T);
    lookups.delete(url);
    let request = pending.get(url);
    if (!request) {
      const controller = new AbortController();
      const started: PendingRead = { controller, readers: 0, lookup, promise: adminRequest(url, undefined, controller.signal)
        .then((data) => {
          if (started.lookup && pending.get(url) === started && !controller.signal.aborted) {
            if (lookups.size >= 128) lookups.delete(lookups.keys().next().value!);
            lookups.set(url, { data, expires: Date.now() + 300_000 });
          }
          return data;
        }).finally(() => { if (pending.get(url) === started) pending.delete(url); }) };
      pending.set(url, started);
      request = started;
    }
    const active = request;
    active.lookup ||= lookup;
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
    forget: (url: string) => lookups.delete(url),
    clear(lookupOnly = false) {
      lookups.clear();
      for (const [url, entry] of pending) if (!lookupOnly || entry.lookup) abort(url, entry);
    },
  };
}

type ReadScope = { reads: ReturnType<typeof createAdminReads>; lookupVersion: number; sessionVersion: number; paused: boolean };
const ReadContext = createContext<ReadScope | null>(null);
export const AdminReadProvider = ReadContext.Provider;

export function useAdminReadsPaused() { return useContext(ReadContext)?.paused ?? false; }

export function useAdminLookup() {
  const reads = useContext(ReadContext)?.reads;
  return <T,>(url: string, signal: AbortSignal) => reads ? reads.read<T>(url, signal, true) : adminRequest<T>(url, undefined, signal);
}

export function useAdminQuery<T>(url: string | null, { lookup = false, revision = 0 } = {}) {
  const [version, setVersion] = useState(0);
  const scope = useContext(ReadContext);
  const reads = scope?.reads;
  const key = `${version}:${revision}`;
  const lookupVersion = lookup ? scope?.lookupVersion ?? 0 : 0;
  const session = scope?.sessionVersion ?? 0;
  const activeUrl = scope?.paused ? null : url;
  const [result, setResult] = useState<{ url: string; key: string; session: number; lookupVersion: number; data?: T; error?: unknown }>();
  if (result && result.session !== session) setResult(undefined);
  useEffect(() => {
    if (!activeUrl) return;
    const controller = new AbortController();
    const { signal } = controller;
    const request = reads ? reads.read<T>(activeUrl, signal, lookup) : adminRequest<T>(activeUrl, undefined, signal);
    void request.then((data) => { if (!signal.aborted) setResult({ url: activeUrl, key, session, lookupVersion, data }); })
      .catch((error: unknown) => {
        if (signal.aborted) return;
        const denied = error instanceof AdminApiError && (error.status === 401 || error.status === 403);
        setResult((previous) => ({ url: activeUrl, key, session, lookupVersion, error,
          data: !denied && previous?.url === activeUrl && previous.session === session && previous.lookupVersion === lookupVersion ? previous.data : undefined }));
      });
    return () => controller.abort();
  }, [activeUrl, key, lookup, lookupVersion, reads, session]);
  const current = activeUrl && result?.url === activeUrl && result.session === session && result.lookupVersion === lookupVersion ? result : undefined;
  const busy = !!activeUrl && current?.key !== key;
  return { data: current?.data, error: busy ? undefined : current?.error,
    loading: busy && current?.data === undefined, refreshing: busy && current?.data !== undefined,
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
