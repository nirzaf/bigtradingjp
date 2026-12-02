import type { ZodError } from 'zod';
import { adminErrorStatus, adminFieldKeys, type AdminErrorCode, type AdminErrorResponse, type AdminFieldError, type AdminPage } from '../types/admin';

const messages: Record<AdminErrorCode, string> = {
  AUTH_REQUIRED: 'Sign in is required.',
  FORBIDDEN: 'You do not have permission for this action.',
  INVALID_INPUT: 'Check the fields and try again.',
  NOT_FOUND: 'The record could not be found.',
  REVISION_REQUIRED: 'Reload the record before saving it.',
  REVISION_CONFLICT: 'This record changed. Reload the latest version before saving.',
  DUPLICATE_REFERENCE: 'A record already uses this reference.',
  INVALID_MEDIA_REFERENCE: 'One or more selected images are unavailable.',
  MEDIA_IN_USE: 'This image is still in use.',
  MEDIA_PROTECTED: 'An imported original is protected.',
  MEDIA_USAGE_CHANGED: 'Image usage changed. Review it again before replacing.',
  MEDIA_REPLACEMENT_CONFLICT: 'The replacement would duplicate a photo in a gallery.',
  LAST_ACTIVE_ADMIN: 'Keep at least one active administrator.',
  PAYLOAD_TOO_LARGE: 'The request is too large.',
  RATE_LIMITED: 'Too many requests. Try again later.',
  UPLOAD_EXPIRED: 'The upload authorization expired.',
  UPLOAD_IN_PROGRESS: 'An attempt for this upload is already in progress.',
  UPLOAD_INVALID_FILE: 'Choose a valid JPEG, PNG, or WebP file.',
  MEDIA_RECONCILIATION_REQUIRED: 'The media operation needs recovery. Check its status before retrying.',
  PROVIDER_UNAVAILABLE: 'The media provider is temporarily unavailable.',
  INTERNAL_ERROR: 'The request could not be completed.',
};

type Details = Omit<AdminErrorResponse, 'code' | 'error'>;
export class AdminProblem extends Error {
  constructor(readonly code: AdminErrorCode, readonly details?: Details) {
    super(messages[code]);
  }
}

export function adminResponse(data: unknown, status = 200) {
  return Response.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } });
}

export function adminError(code: AdminErrorCode, details?: Details) {
  return adminResponse({ code, error: messages[code], ...details } satisfies AdminErrorResponse, adminErrorStatus[code]);
}

const referenceConstraints = new Set(['products_reference_unique', 'categories_slug_unique', 'categories_filter_unique', 'brands_name_unique', 'user_email_unique']);
const mediaConstraints = new Set([
  'product_images_media_id_media_id_fk', 'categories_image_id_media_id_fk', 'brands_logo_id_media_id_fk', 'banners_image_id_media_id_fk',
]);

export function adminFailure(error: unknown, resource: 'records' | 'media') {
  if (error instanceof AdminProblem) return adminError(error.code, error.details);
  let current = error;
  let dbCode: string | undefined;
  for (let depth = 0; depth < 4 && current && typeof current === 'object'; depth++) {
    const db = current as { code?: string; constraint?: string; cause?: unknown };
    if (typeof db.code === 'string' && /^[A-Z0-9]{5}$/.test(db.code)) dbCode = db.code;
    if (db.code === '23505' && referenceConstraints.has(db.constraint ?? '')) return adminError('DUPLICATE_REFERENCE');
    if (db.code === '23503' && mediaConstraints.has(db.constraint ?? '')) return adminError('INVALID_MEDIA_REFERENCE');
    if (db.code === '23503' && ['products_category_id_categories_id_fk', 'products_brand_id_brands_id_fk'].includes(db.constraint ?? '')) {
      const field = db.constraint?.includes('category') ? 'categoryId' : 'brandId';
      return adminError('INVALID_INPUT', { fieldErrors: { [field]: 'INVALID_VALUE' } });
    }
    if (db.code === '40001' || db.code === '40P01') return adminError('REVISION_CONFLICT');
    current = db.cause;
  }
  const correlationId = crypto.randomUUID();
  console.error('Admin request failed', { resource, correlationId, dbCode });
  return adminError('INTERNAL_ERROR', { correlationId });
}

export function validationError(error: ZodError) {
  const fieldErrors: Record<string, AdminFieldError> = Object.create(null);
  for (const issue of error.issues) {
    const path = issue.path.map(String).join('.');
    if (!path || path in fieldErrors) continue;
    fieldErrors[path] = adminFieldKeys.find((key) => key === issue.message) ?? 'INVALID_VALUE';
  }
  return adminError('INVALID_INPUT', { fieldErrors });
}

export async function readBoundedBody(request: Request, limit: number) {
  const declared = request.headers.get('Content-Length');
  if (declared && /^\d+$/.test(declared) && Number(declared) > limit) throw new AdminProblem('PAYLOAD_TOO_LARGE');
  const reader = request.body?.getReader();
  if (!reader) return new Uint8Array(0);
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > limit) {
        void reader.cancel().catch(() => undefined);
        throw new AdminProblem('PAYLOAD_TOO_LARGE');
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const data = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    data.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return data;
}

export async function readAdminJson(request: Request, limit = 512_000): Promise<unknown> {
  const bytes = await readBoundedBody(request, limit);
  try {
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch {
    throw new AdminProblem('INVALID_INPUT');
  }
}

export const pageSize = 25;
export function pageNumber(value: string | null) {
  return value && /^\d+$/.test(value) ? Math.min(1000, Number(value)) : 0;
}
export const literalSearch = (value: string | null) =>
  '%' + (value ?? '').trim().slice(0, 100).replace(/[\\%_]/g, '\\$&') + '%';

export function adminPage<T>(results: T[], page: number): AdminPage<T> {
  return { rows: results.slice(0, pageSize), page, more: results.length > pageSize };
}
