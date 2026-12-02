import type {
  audit, banners, brands, categories, content, enquiries, enquiryActivity, media, productImages, products, settings, uploadTickets, users,
} from '../db/schema';

export const adminErrorStatus = {
  AUTH_REQUIRED: 401,
  FORBIDDEN: 403,
  INVALID_INPUT: 400,
  NOT_FOUND: 404,
  REVISION_REQUIRED: 409,
  REVISION_CONFLICT: 409,
  DUPLICATE_REFERENCE: 409,
  INVALID_MEDIA_REFERENCE: 409,
  MEDIA_IN_USE: 409,
  MEDIA_PROTECTED: 409,
  MEDIA_USAGE_CHANGED: 409,
  MEDIA_REPLACEMENT_CONFLICT: 409,
  LAST_ACTIVE_ADMIN: 409,
  PAYLOAD_TOO_LARGE: 413,
  RATE_LIMITED: 429,
  UPLOAD_EXPIRED: 403,
  UPLOAD_IN_PROGRESS: 409,
  UPLOAD_INVALID_FILE: 422,
  MEDIA_RECONCILIATION_REQUIRED: 503,
  PROVIDER_UNAVAILABLE: 502,
  INTERNAL_ERROR: 500,
} as const;

export type AdminErrorCode = keyof typeof adminErrorStatus;
export const adminFieldKeys = [
  'INVALID_VALUE', 'EN_REQUIRED', 'DUPLICATE_MEDIA', 'PHOTO_REQUIRED', 'INVALID_URL',
  'ACTIVE_ASSIGNEE_REQUIRED', 'IMMUTABLE_FILTER', 'SPECIFICATION_LIMIT', 'PUBLISHED_IMPORT_REQUIRES_DRAFT',
  'CSV_DUPLICATE',
] as const;
export type AdminFieldError = typeof adminFieldKeys[number];
export type AdminErrorResponse = {
  code: AdminErrorCode;
  error: string;
  fieldErrors?: Record<string, AdminFieldError>;
  correlationId?: string;
  affectedIds?: string[];
  references?: string[];
};

export type AdminPage<T> = { rows: T[]; page: number; more: boolean };
export type AdminMutation = { id: string; revision: number };
export type AdminBulkMutation = { affected: number; ids: string[] };
export type AdminImportPreview = { count: number; fieldErrors: Record<string, AdminFieldError> };
export type AdminImportResult = { id: string; count: number; references: string[] };
export type AdminReferenceSuggestion = { reference: string };
export type AdminDashboard = {
  inventory: (Pick<typeof products.$inferSelect, 'publication' | 'stock'> & { total: number })[];
  unresolved: number;
  recent: (Pick<typeof enquiries.$inferSelect, 'id' | 'subject' | 'status'> & { createdAt: string })[];
  missingPhotoDrafts: number;
  untranslatedDrafts: number;
};

type Serialized<T> = T extends Date ? string : T extends object ? { [K in keyof T]: Serialized<T[K]> } : T;

export type AdminAsset = Serialized<typeof media.$inferSelect>;
export type AdminGalleryImage = Serialized<typeof productImages.$inferSelect>;
export type AdminProduct = Serialized<typeof products.$inferSelect> & {
  coverUrl: string | null;
  gallery: AdminGalleryImage[];
};
export type AdminProductDetail = Omit<AdminProduct, 'gallery'> & {
  gallery: (AdminGalleryImage & { asset: AdminAsset | null })[];
  category: Pick<AdminCategory, 'id' | 'name' | 'visible'> | null;
  brand: Pick<AdminBrand, 'id' | 'name' | 'visible'> | null;
};
export type AdminProductSummary = Pick<AdminProduct, 'id' | 'revision' | 'reference' | 'title' | 'stock' | 'publication' | 'coverUrl'>;
export type AdminCategory = Serialized<typeof categories.$inferSelect>;
export type AdminBrand = Serialized<typeof brands.$inferSelect>;
export type AdminBanner = Serialized<typeof banners.$inferSelect>;
export type AdminSetting = Serialized<typeof settings.$inferSelect>;
export type AdminContent = Serialized<typeof content.$inferSelect>;
export type AdminAudit = Serialized<typeof audit.$inferSelect> & { actorName: string | null; targetReference: string | null };
export type StaffOption = Pick<typeof users.$inferSelect, 'id' | 'name'>;
export type AdminUser = StaffOption & Pick<typeof users.$inferSelect, 'email' | 'role' | 'banned' | 'revision'>;
export type AdminEnquiry = Serialized<Omit<typeof enquiries.$inferSelect, 'requestKey' | 'payloadDigest'>> & {
  assignee: (StaffOption & { active: boolean }) | null;
};
export type AdminEnquiryActivity = Serialized<typeof enquiryActivity.$inferSelect> & { actorName: string | null };

export type MediaUsage = {
  usageRevision: string;
  protected: boolean;
  counts: Record<'products' | 'categories' | 'brands' | 'banners' | 'aliases' | 'settings', number>;
  references: { type: string; id: string; label: string }[];
};

export type AdminUploadStatus = {
  state: 'issued' | 'processing' | 'retryable' | 'reconcile' | 'complete';
  expiresAt: string | null;
  leaseExpiresAt: string | null;
  errorCode: AdminErrorCode | null;
  asset: AdminAsset | null;
};
export type AdminUploadRecovery = Serialized<Pick<typeof uploadTickets.$inferSelect,
  'id' | 'state' | 'updatedAt' | 'leaseExpiresAt' | 'expectedSize'>> & { owned: boolean };

export const adminSections = ['dashboard', 'products', 'categories', 'brands', 'enquiries', 'media', 'content', 'banners', 'settings', 'users', 'audit'] as const;
export type AdminSection = typeof adminSections[number];
export const staffSections: readonly AdminSection[] = ['dashboard', 'products', 'categories', 'brands', 'enquiries', 'media'];
export const productStocks = ['unknown', 'available', 'reserved', 'sold'] as const;
export const publicationStates = ['draft', 'published', 'archived'] as const;
export const enquiryStates = ['new', 'contacted', 'in-progress', 'resolved', 'closed'] as const;
export const inventorySorts = ['updated', 'reference', 'title', 'year'] as const;
export type AdminSearch = {
  section?: AdminSection;
  q?: string;
  page?: number;
  stock?: typeof productStocks[number];
  publication?: typeof publicationStates[number];
  categoryId?: string;
  brandId?: string;
  from?: string;
  to?: string;
  sort?: typeof inventorySorts[number];
  direction?: 'asc' | 'desc';
  missingPhoto?: true;
  untranslated?: true;
  enquiryStatus?: typeof enquiryStates[number];
  openOnly?: true;
  assigneeId?: string;
  enquiryId?: string;
  mediaView?: 'pending' | 'uploads';
};

const safeIdentifier = (value: unknown) => typeof value === 'string' && value.trim() && value.length <= 100 ? value : undefined;
const flag = (value: unknown) => value === true || value === '1' || value === 'true' ? true as const : undefined;
export function adminDate(value: unknown) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
  const utc = new Date(value + 'T00:00:00Z');
  return Number.isFinite(utc.getTime()) && utc.toISOString().startsWith(value + 'T') ? value : undefined;
}

export function validateAdminSearch(input: Record<string, unknown>): AdminSearch {
  const section = adminSections.find((value) => value !== 'dashboard' && value === input.section);
  const q = typeof input.q === 'string' ? input.q.slice(0, 100) : undefined;
  const page = typeof input.page === 'number' || (typeof input.page === 'string' && /^\d+$/.test(input.page)) ? Number(input.page) : NaN;
  const filters = {
    stock: productStocks.find((value) => value === input.stock),
    publication: publicationStates.find((value) => value === input.publication),
    categoryId: safeIdentifier(input.categoryId),
    brandId: safeIdentifier(input.brandId),
    from: adminDate(input.from),
    to: adminDate(input.to),
    sort: inventorySorts.find((value) => value === input.sort),
    direction: input.direction === 'asc' || input.direction === 'desc' ? input.direction : undefined,
    missingPhoto: flag(input.missingPhoto),
    untranslated: flag(input.untranslated),
    enquiryStatus: enquiryStates.find((value) => value === input.enquiryStatus),
    openOnly: flag(input.openOnly),
    assigneeId: safeIdentifier(input.assigneeId),
    enquiryId: safeIdentifier(input.enquiryId),
    mediaView: section === 'media' && (input.mediaView === 'pending' || input.mediaView === 'uploads') ? input.mediaView : undefined,
  };
  return {
    ...Object.fromEntries(Object.entries(filters).filter(([, value]) => value !== undefined)),
    ...(section ? { section } : {}),
    ...(q ? { q } : {}),
    ...(Number.isSafeInteger(page) && page > 0 ? { page: Math.min(page, 1000) } : {}),
  };
}

export function adminQuery(view: string, search: AdminSearch, format = 'page') {
  const params = new URLSearchParams({ view, format });
  for (const [key, value] of Object.entries(search)) {
    if (key !== 'section' && value !== undefined) params.set(key, String(value));
  }
  return params.toString();
}
