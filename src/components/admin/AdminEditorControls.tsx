import { useState } from 'react';
import { useLanguage } from '../../contexts/LanguageContext';
import { AdminApiError, adminMessage } from './adminApi';
import { useAdminNavigation } from './adminEditing';

export function FormFeedback({ error, onReload, copyValues }: { error: unknown; onReload?: () => void; copyValues?: () => Promise<void> }) {
  const { language, t } = useLanguage();
  const [notice, setNotice] = useState('');
  const canLeave = useAdminNavigation();
  if (!error) return null;
  const conflict = error instanceof AdminApiError && ['REVISION_CONFLICT', 'REVISION_REQUIRED'].includes(error.code);
  return <div role="alert" className="rounded border border-red-200 bg-red-50 p-3 text-red-900">
    <p>{adminMessage(error, language)}</p>
    {error instanceof AdminApiError && error.fieldErrors && <ul className="mt-1 text-sm">
      {Object.entries(error.fieldErrors).map(([field, message]) => <li key={field}>{field} · {t('admin.field.' + message)}</li>)}
    </ul>}
    {conflict && <div className="flex flex-wrap gap-2">
      {onReload && <button type="button" className="min-h-11 underline" onClick={() => { if (canLeave()) onReload(); }}>{t('admin.reloadLatest')}</button>}
      {copyValues && <button type="button" className="min-h-11 underline" onClick={() => {
        void copyValues().then(() => setNotice(t('admin.copied'))).catch((error: unknown) => setNotice(adminMessage(error, language)));
      }}>{t('admin.copyUnsaved')}</button>}
    </div>}
    {notice && <p role="status">{notice}</p>}
  </div>;
}

export function Pager({ page, more, busy, change }: { page: number; more: boolean; busy?: boolean; change: (page: number) => void }) {
  const { t } = useLanguage();
  return <div className="flex flex-wrap items-center gap-3 text-sm">
    <button type="button" className="min-h-11 px-2 disabled:opacity-40" disabled={!page || busy} onClick={() => change(page - 1)}>{t('admin.previous')}</button>
    <span>{page + 1}</span>
    <button type="button" className="min-h-11 px-2 disabled:opacity-40" disabled={!more || busy} onClick={() => change(page + 1)}>{t('admin.next')}</button>
  </div>;
}
