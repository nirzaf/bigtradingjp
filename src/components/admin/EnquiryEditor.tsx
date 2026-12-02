import { useState, type FormEvent } from 'react';
import { Link } from '@tanstack/react-router';
import { useLanguage } from '../../contexts/LanguageContext';
import { writeCsv } from '../../utils/inventoryCsv';
import { AdminApiError, adminRequest, formatTokyoDate, useAdminQuery, usePagedSearch, useScopedSearch } from './adminApi';
import { useAdminForm } from './adminEditing';
import { FormFeedback, Pager, SectionLoading, SectionRefresh } from './AdminEditorControls';
import { adminQuery, enquiryStates, type AdminEnquiry, type AdminEnquiryActivity, type AdminPage, type AdminSearch, type StaffOption } from '../../types/admin';

const base = '/api/admin/records';
const field = 'mt-1 block min-h-11 w-full rounded border border-slate-300 p-2';

function StaffSelector({ selection, currentId, onChange, allowUnassign, disabled }: {
  selection?: StaffOption; currentId?: string; onChange: (selected: StaffOption | undefined) => void;
  allowUnassign?: boolean; disabled?: boolean;
}) {
  const { t } = useLanguage();
  const [browse, setBrowse] = useState(false);
  const { text, setText, query: q, page, setPage, settling } = usePagedSearch();
  const staff = useAdminQuery<AdminPage<StaffOption>>(browse && !settling
    ? base + '?' + new URLSearchParams({ view: 'staff-options', format: 'page', q, page: String(page) }) : null, { lookup: true });
  const existing = useAdminQuery<StaffOption[]>(currentId && !selection ? base + '?' + new URLSearchParams({ view: 'staff-options', format: 'by-id', id: currentId }) : null, { lookup: true });
  const current = selection ?? existing.data?.[0];
  const currentValue = current?.id ?? currentId ?? '';
  const label = t('admin.filterAssignee');
  const busy = disabled || staff.loading || staff.refreshing || settling;
  return <div>
    <label>{label}<select className={field} value={currentValue} disabled={disabled} onFocus={() => setBrowse(true)} onChange={(event) => {
      const id = event.currentTarget.value;
      if (!id) onChange(undefined);
      else {
        const chosen = staff.data?.rows.find((row) => row.id === id);
        if (chosen) onChange(chosen);
      }
    }}>
      <option value="" disabled={allowUnassign}>{allowUnassign ? '—' : t('admin.all')}</option>
      {currentValue && <option value={currentValue}>{current?.name ?? currentValue}</option>}
      {staff.data?.rows.filter((row) => row.id !== currentValue).map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
    </select></label>
    <details onToggle={(event) => { if (event.currentTarget.open) setBrowse(true); }}>
      <summary className="cursor-pointer py-2 text-sm">{t('admin.search')} · {label}</summary>
      <input aria-label={t('admin.search') + ' · ' + label} type="search" maxLength={100} className={field} value={text} disabled={disabled}
        onChange={(event) => setText(event.currentTarget.value)} onKeyDown={(event) => { if (event.key === 'Enter') event.preventDefault(); }} />
      {(staff.loading || settling) && <p role="status">{t('admin.loading')}</p>}
      <Pager page={page} more={!!staff.data?.more} busy={busy} change={setPage} />
      <FormFeedback error={staff.error ?? existing.error} />
      {!!staff.error && <button type="button" className="min-h-11 underline" onClick={staff.refresh}>{t('admin.retry')}</button>}
    </details>
    {allowUnassign && currentValue && <button type="button" disabled={disabled} className="min-h-11 underline" onClick={() => onChange(undefined)}>{t('admin.unassign')}</button>}
  </div>;
}

export default function EnquiryEditor({ search, onSearch, ja }: { search: AdminSearch; onSearch: (next: AdminSearch) => void; ja: boolean }) {
  const { t } = useLanguage();
  const query = search.q ?? '';
  const page = search.page ?? 0;
  const selected = search.enquiryId;
  const debounced = useScopedSearch(query, (q) => onSearch({ ...search, q: q || undefined, page: undefined }));
  const list = useAdminQuery<AdminPage<AdminEnquiry>>(selected || debounced.settling ? null : base + '?' + adminQuery('enquiries', search));
  const detail = useAdminQuery<AdminEnquiry>(selected ? base + '?view=enquiry&id=' + encodeURIComponent(selected) : null);
  const [error, setError] = useState<unknown>();
  const exporting = useAdminForm();
  const selectedRow = detail.data;
  const busy = list.loading || list.refreshing || debounced.settling || exporting.pending;
  const close = () => onSearch({ ...search, enquiryId: undefined });
  const exportList = (rows: AdminEnquiry[]) => writeCsv('enquiries.csv', [
    ['Date','Name','Email','Phone','Country','Subject','Message','Status','Product'],
    ...rows.map((row) => [row.createdAt, row.name, row.email, row.phone, row.country, row.subject, row.message, row.status, row.productId]),
  ]);
  async function exportFiltered() {
    if (busy || !exporting.start()) return;
    setError(undefined);
    try {
      const { rows } = await adminRequest<{ rows: AdminEnquiry[] }>(base + '?' + adminQuery('enquiries', search, 'export'));
      exportList(rows);
    } catch (failure) { setError(failure); }
    finally { exporting.finish(); }
  }
  return <section className="space-y-4">
    <h2 className="text-2xl font-semibold">{t('admin.section.enquiries')}</h2>
    {selected ? selectedRow ? <>
      <FormFeedback error={detail.error} />
      {!!detail.error && <button type="button" className="min-h-11 underline" onClick={detail.refresh}>{t('admin.retry')}</button>}
      <EnquiryForm key={selectedRow.id + ':' + selectedRow.revision} row={selectedRow} refreshing={detail.refreshing}
        search={search} onClose={close} onReload={detail.refresh} />
    </> : <>
      <button type="button" className="min-h-11 underline" onClick={close}>{t('admin.backToEnquiries')}</button>
      {detail.loading && <SectionLoading />}
      <FormFeedback error={detail.error} />
      {!!detail.error && <button type="button" className="min-h-11 underline" onClick={detail.refresh}>{t('admin.retry')}</button>}
    </> : <>
      <label className="block">{t('admin.searchEnquiries')}
        <input className={field} type="search" value={debounced.text} disabled={exporting.pending} onChange={(event) => debounced.setText(event.currentTarget.value)} />
      </label>
      <div className="grid gap-2 sm:grid-cols-3">
        <label>{t('admin.filterEnquiryStatus')}<select className={field} value={search.enquiryStatus ?? (search.openOnly ? 'open' : '')}
          disabled={exporting.pending} onChange={(event) => {
            const value = event.currentTarget.value;
            onSearch({ ...search, enquiryStatus: enquiryStates.find((status) => status === value), openOnly: value === 'open' ? true : undefined, page: undefined });
          }}>
          <option value="">{t('admin.all')}</option><option value="open">{t('admin.openEnquiries')}</option>
          {enquiryStates.map((status) => <option key={status} value={status}>{t('admin.enquiry.' + status)}</option>)}
        </select></label>
        <StaffSelector currentId={search.assigneeId} disabled={exporting.pending}
          onChange={(person) => onSearch({ ...search, assigneeId: person?.id, page: undefined })} />
        <button type="button" className="min-h-11 px-2 text-left underline" disabled={exporting.pending}
          onClick={() => { debounced.setText(''); onSearch({ section: 'enquiries' }); }}>{t('admin.clearFilters')}</button>
      </div>
      <FormFeedback error={error ?? list.error} />
      {error instanceof AdminApiError && error.code === 'PAYLOAD_TOO_LARGE' && <p>{t('admin.narrowExport')}</p>}
      {!!list.error && <button type="button" className="min-h-11 underline" onClick={list.refresh}>{t('admin.retry')}</button>}
      {(list.loading || debounced.settling) && <SectionLoading />}
      <div className="flex flex-wrap gap-3">
        {list.data && <SectionRefresh refreshing={list.refreshing} refresh={list.refresh} disabled={exporting.pending || debounced.settling} />}
        <button type="button" className="min-h-11 underline" disabled={busy || !list.data?.rows.length}
          onClick={() => { if (list.data) exportList(list.data.rows); }}>{t('admin.exportPage')}</button>
        <button type="button" className="min-h-11 underline" disabled={busy} onClick={() => void exportFiltered()}>{t('admin.exportFiltered')}</button>
      </div>
      {list.data?.rows.length === 0 && <p>{t('admin.empty')}</p>}
      <ul className="space-y-2">{list.data?.rows.map((row) => <li key={row.id} className="rounded border bg-white p-3">
        <button type="button" className="min-h-11 w-full text-left font-medium" disabled={busy}
          onClick={() => onSearch({ ...search, enquiryId: row.id })}>{row.subject}</button>
        <p className="break-words text-sm text-slate-600">
          {row.name} · {t('admin.enquiry.' + row.status)} · {formatTokyoDate(row.createdAt, ja)} JST
          {row.assignee && ' · ' + row.assignee.name + (row.assignee.active ? '' : ' (' + t('admin.inactive') + ')')}
        </p>
      </li>)}</ul>
      <Pager page={page} more={!!list.data?.more} busy={busy} change={(page) => onSearch({ ...search, page: page || undefined })} />
    </>}
  </section>;
}

function internationalPhone(phone: string | null) {
  if (!phone || !/^(?:\+|00)[\d ().-]+$/.test(phone.trim())) return null;
  const digits = phone.trim().replace(/[ ().-]/g, '').replace(/^00/, '+');
  return /^\+[1-9]\d{7,14}$/.test(digits) ? digits : null;
}

function EnquiryForm({ row, search, onClose, onReload, refreshing }: {
  row: AdminEnquiry; search: AdminSearch; onClose: () => void; onReload: () => void; refreshing: boolean;
}) {
  const { language, t } = useLanguage();
  const ja = language === 'ja';
  const [historyPage, setHistoryPage] = useState(0);
  const history = useAdminQuery<AdminPage<AdminEnquiryActivity>>(base + '?' + new URLSearchParams({
    view: 'enquiry-activity', format: 'page', enquiryId: row.id, page: String(historyPage),
  }));
  const [notice, setNotice] = useState('');
  const phone = internationalPhone(row.phone);
  const [error, setError] = useState<unknown>();
  const [assignee, setAssignee] = useState<StaffOption | undefined>(row.assignee ?? (row.assigneeId ? { id: row.assigneeId, name: row.assigneeId } : undefined));
  const { attach, pending, start, finish, markSaved, copyValues } = useAdminForm();

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (refreshing) return;
    const values = new FormData(event.currentTarget);
    if (!start()) return;
    setError(undefined);
    try {
      await adminRequest(base, {
        action: 'enquiry', id: row.id, expectedRevision: row.revision, status: values.get('status'),
        note: values.get('note'), assigneeId: assignee?.id ?? null,
      });
      markSaved();
      onReload();
    } catch (failure) { setError(failure); }
    finally { finish(); }
  }
  return <article className="space-y-3 rounded border bg-white p-4">
    <button className="min-h-11 underline" type="button" onClick={onClose}>{t('admin.backToEnquiries')}</button>
    <h3 className="text-xl font-semibold">{row.subject}</h3>
    <p className="break-words">{row.name} · {row.email}{row.phone ? ' · ' + row.phone : ''}{row.country ? ' · ' + row.country : ''}</p>
    <div className="flex flex-wrap gap-2">
      <a className="btn btn-secondary min-h-11" href={'mailto:' + encodeURIComponent(row.email).replace(/%40/g, '@')}>{t('admin.replyEmail')}</a>
      <button type="button" className="btn btn-secondary min-h-11" onClick={() => {
        void navigator.clipboard.writeText([row.name, row.email, row.phone, row.country].filter(Boolean).join('\n'))
          .then(() => setNotice(t('admin.contactCopied'))).catch(setError);
      }}>{t('admin.copyContact')}</button>
      {phone && <a className="btn btn-secondary min-h-11" href={'https://wa.me/' + phone.slice(1)} target="_blank" rel="noopener noreferrer">WhatsApp</a>}
    </div>
    {notice && <p role="status">{notice}</p>}
    {row.productId && <Link className="underline" to="/admin/products/preview/$productId" params={{ productId: row.productId }} search={search}>{t('admin.linkedProduct')}</Link>}
    <p className="whitespace-pre-wrap break-words">{row.message}</p>
    <h4 className="font-semibold">{t('admin.enquiryHistory')}</h4>
    {history.loading && <p role="status">{t('admin.loading')}</p>}
    <FormFeedback error={history.error} />
    {!!history.error && <button type="button" className="min-h-11 underline" onClick={history.refresh}>{t('admin.retry')}</button>}
    {history.data?.rows.length === 0 && <p>{t('admin.empty')}</p>}
    <ul className="space-y-3 text-sm">{history.data?.rows.map((note) => <li key={note.id} className="break-words">
      <p className="text-slate-600">{formatTokyoDate(note.createdAt, ja)} JST · {note.actorName || t('admin.unavailable')} · {t('admin.enquiry.' + note.kind)}</p>
      {note.note && <p className="whitespace-pre-wrap">{note.note}</p>}
    </li>)}</ul>
    <Pager page={historyPage} more={!!history.data?.more} busy={history.loading} change={setHistoryPage} />
    <FormFeedback error={error} onReload={onReload} copyValues={copyValues} />
    <form ref={attach} onSubmit={(event) => void save(event)}>
      <fieldset disabled={pending || refreshing} className="grid min-w-0 gap-3 md:grid-cols-2">
        <label>{t('admin.enquiryStatus')}<select name="status" defaultValue={row.status} className={field}>
          {enquiryStates.map((status) => <option value={status} key={status}>{t('admin.enquiry.' + status)}</option>)}
        </select></label>
        <div>
          <input type="hidden" name="assigneeId" value={assignee?.id ?? ''} />
          <StaffSelector selection={assignee && assignee.id === row.assigneeId && !row.assignee?.active
            ? { ...assignee, name: assignee.name + ' · ' + t('admin.inactive') } : assignee}
            onChange={setAssignee} allowUnassign disabled={pending} />
        </div>
        <label className="md:col-span-2">{t('admin.internalNote')}<textarea className={field} name="note" maxLength={3000} /></label>
        <button type="submit" className="btn btn-primary min-h-11 justify-self-start">{pending ? t('admin.saving') : t('admin.save')}</button>
      </fieldset>
    </form>
  </article>;
}
