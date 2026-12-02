import { useState, type FormEvent } from 'react';
import { useLanguage } from '../../contexts/LanguageContext';
import { adminRequest, useAdminQuery, usePagedSearch } from './adminApi';
import { useAdminForm, useAdminNavigation } from './adminEditing';
import { FormFeedback, Pager, SectionLoading, SectionRefresh } from './AdminEditorControls';
import type { AdminMutation, AdminPage, AdminUser } from '../../types/admin';

const base = '/api/admin/records';
const field = 'mt-1 block min-h-11 w-full rounded border border-slate-300 p-2';

export default function UserEditor() {
  const { t } = useLanguage();
  const { text: query, setText: setQuery, query: q, page, setPage, settling } = usePagedSearch();
  const list = useAdminQuery<AdminPage<AdminUser>>(settling ? null : base + '?' + new URLSearchParams({ view: 'users', format: 'page', page: String(page), q }));
  const [user, setUser] = useState<Partial<AdminUser>>();
  const finish = () => { setUser(undefined); list.refresh(); };
  return <section className="space-y-4">
    <div className="flex items-center justify-between gap-2"><h2 className="text-2xl font-semibold">{t('admin.section.users')}</h2>
      {!user && <button type="button" className="btn btn-primary min-h-11" onClick={() => setUser({})}>{t('admin.user.add')}</button>}
    </div>
    <FormFeedback error={list.error} />
    {(list.loading || settling) && <SectionLoading />}
    {!user && list.data && <SectionRefresh refreshing={list.refreshing} refresh={list.refresh} disabled={settling} />}
    {user ? <UserForm user={user} onClose={() => setUser(undefined)} onSaved={finish} onReload={finish} /> : <>
      <label className="block">{t('admin.search')}<input type="search" className={field} value={query} maxLength={100}
        onChange={(event) => setQuery(event.currentTarget.value)} /></label>
      {!!list.error && <button type="button" className="min-h-11 underline" onClick={list.refresh}>{t('admin.retry')}</button>}
      <ul className="divide-y rounded border bg-white">
      {list.data?.rows.map((member) => <li key={member.id} className="flex flex-wrap items-center justify-between gap-3 p-3">
        <span className="min-w-0 break-words">{member.name} · {member.email} · {t('admin.role.' + member.role)} · {member.banned ? t('admin.inactive') : t('admin.user.active')}</span>
        <button type="button" className="min-h-11 px-3 text-primary-800" disabled={list.refreshing} onClick={() => setUser(member)}>{t('admin.edit')}</button>
      </li>)}
      {list.data?.rows.length === 0 && <li className="p-3">{t('admin.empty')}</li>}
      </ul>
      <Pager page={page} more={!!list.data?.more} busy={list.loading || list.refreshing || settling} change={setPage} />
    </>}
  </section>;
}

function UserForm({ user, onClose, onSaved, onReload }: {
  user: Partial<AdminUser>; onClose: () => void; onSaved: () => void; onReload: () => void;
}) {
  const { t } = useLanguage();
  const { attach, pending, start, finish, markSaved, copyValues } = useAdminForm();
  const canLeave = useAdminNavigation();
  const [error, setError] = useState<unknown>();

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const role = fields.get('role');
    const enabled = fields.has('enabled');
    const revoke = fields.has('revoke');
    const password = fields.get('password') || undefined;
    if ((role === 'admin' && !user.id || !!user.id && (user.role !== role || enabled === !!user.banned || revoke || password)) &&
      !window.confirm(t('admin.confirmUserChanges'))) return;
    if (!start()) return;
    setError(undefined);
    try {
      await adminRequest<AdminMutation>(base, {
        action: 'user', id: user.id, expectedRevision: user.revision, name: fields.get('name'), email: fields.get('email'),
        role, password, enabled, revoke,
      });
      markSaved();
      onSaved();
    } catch (failure) { setError(failure); }
    finally { finish(); }
  }

  return <form ref={attach} className="rounded border bg-white p-4" onSubmit={(event) => void save(event)}>
    <FormFeedback error={error} onReload={onReload} copyValues={copyValues} />
    <fieldset disabled={pending} className="min-w-0 space-y-3">
      <label className="block">{t('admin.user.name')}<input required name="name" defaultValue={user.name} className={field} /></label>
      <label className="block">{t('admin.user.email')}<input required name="email" type="email" defaultValue={user.email} className={field} /></label>
      <label className="block">{t('admin.user.role')}<select name="role" defaultValue={user.role ?? 'staff'} className={field}>
        <option value="staff">{t('admin.role.staff')}</option><option value="admin">{t('admin.role.admin')}</option>
      </select></label>
      <label className="block">{t('admin.user.password')}<input name="password" type="password" minLength={12} maxLength={128} required={!user.id} autoComplete="new-password" className={field} /></label>
      <label className="block"><input type="checkbox" name="enabled" defaultChecked={!user.banned} /> {t('admin.user.active')}</label>
      {user.id && <label className="block"><input type="checkbox" name="revoke" /> {t('admin.user.revoke')}</label>}
      <button type="submit" className="btn btn-primary min-h-11">{pending ? t('admin.saving') : t('admin.save')}</button>
      <button type="button" className="min-h-11 px-4" onClick={() => { if (canLeave()) onClose(); }}>{t('admin.cancel')}</button>
    </fieldset>
  </form>;
}
