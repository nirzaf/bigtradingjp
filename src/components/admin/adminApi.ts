import { useEffect, useState } from 'react';
import { adminErrorStatus, adminFieldKeys, type AdminErrorCode, type AdminErrorResponse, type AdminFieldError } from '../../types/admin';
import { translate, type Language } from '../../contexts/LanguageContext';
import type { Bilingual } from '../../db/schema';

export const adminSessionExpired = 'btj:admin-session-expired';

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

export function useAdminQuery<T>(url: string | null) {
  const [version, setVersion] = useState(0);
  const [result, setResult] = useState<{ url: string; version: number; data?: T; error?: unknown }>();
  useEffect(() => {
    if (!url) return;
    const controller = new AbortController();
    void adminRequest<T>(url, undefined, controller.signal)
      .then((data) => { if (!controller.signal.aborted) setResult({ url, version, data }); })
      .catch((error: unknown) => { if (!controller.signal.aborted) setResult({ url, version, error }); });
    return () => controller.abort();
  }, [url, version]);
  const current = result?.url === url && result.version === version ? result : undefined;
  return { ...current, loading: url !== null && !current, refresh: () => setVersion((value) => value + 1) };
}

export function useDebouncedValue(value: string, delay = 250) {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    if (settled === value) return;
    const timer = window.setTimeout(() => setSettled(value), delay);
    return () => window.clearTimeout(timer);
  }, [value, delay, settled]);
  return settled;
}

export function useScopedSearch(value: string, onCommit: (value: string) => void) {
  const [draft, setDraft] = useState({ observed: value, text: value, requested: [] as string[] });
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
      onCommit(draft.text);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [draft, onCommit, value]);
  const setText = (text: string) => setDraft((current) => ({ ...current, text: text.slice(0, 100) }));
  return { text: draft.text, setText, settling: draft.text !== value };
}
