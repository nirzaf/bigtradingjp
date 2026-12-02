import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useBlocker } from '@tanstack/react-router';

type FormState = { dirty: () => boolean; pending: () => boolean };
type EditGuard = {
  register: (state: FormState) => () => void;
  canNavigate: () => boolean;
};

const EditContext = createContext<EditGuard | null>(null);
export const AdminEditProvider = EditContext.Provider;

export function useWorkspaceEditGuard(confirmDiscard: () => boolean, pendingNotice: () => void, signingOut: { current: boolean }) {
  const forms = useRef(new Set<FormState>());
  const register = useCallback((state: FormState) => {
    forms.current.add(state);
    return () => { forms.current.delete(state); };
  }, []);
  const dirty = () => [...forms.current].some((form) => form.dirty());
  const pending = () => signingOut.current || [...forms.current].some((form) => form.pending());
  const canNavigate = () => {
    if (pending()) { pendingNotice(); return false; }
    return !dirty() || confirmDiscard();
  };
  useBlocker({
    shouldBlockFn: () => !canNavigate(),
    enableBeforeUnload: () => dirty() || pending(),
  });
  return { register, canNavigate };
}

function snapshot(form: HTMLFormElement) {
  return JSON.stringify(Array.from(new FormData(form)).map(([key, value]) =>
    [key, typeof value === 'string' ? value : [value.name, value.size, value.type]]));
}

export function useAdminForm() {
  const register = useContext(EditContext)?.register;
  const form = useRef<HTMLFormElement>(null);
  const baseline = useRef('');
  const lock = useRef(false);
  const submitted = useRef('');
  const [pending, setPending] = useState(false);
  const [changed, setChanged] = useState(false);
  const attach = useCallback((node: HTMLFormElement | null) => {
    form.current = node;
    baseline.current = node ? snapshot(node) : '';
  }, []);
  const dirty = useCallback(() => !!form.current && snapshot(form.current) !== baseline.current, []);
  useEffect(() => register?.({ dirty, pending: () => lock.current }), [dirty, register]);
  useEffect(() => {
    const node = form.current;
    if (!node) return;
    const update = () => { if (!lock.current) setChanged(dirty()); };
    const observer = new MutationObserver(update);
    observer.observe(node, { subtree: true, childList: true, attributes: true, attributeFilter: ['value', 'checked'] });
    node.addEventListener('input', update);
    node.addEventListener('change', update);
    return () => {
      observer.disconnect();
      node.removeEventListener('input', update);
      node.removeEventListener('change', update);
    };
  }, [dirty]);
  const start = useCallback(() => {
    if (lock.current) return false;
    submitted.current = form.current ? snapshot(form.current) : '';
    lock.current = true;
    setPending(true);
    return true;
  }, []);
  const finish = useCallback(() => {
    lock.current = false;
    setPending(false);
  }, []);
  const markSaved = useCallback(() => {
    baseline.current = submitted.current;
    setChanged(false);
  }, []);
  const copyValues = useCallback(async () => {
    if (!form.current) return;
    const entries = Array.from(new FormData(form.current)).filter(([key, value]) =>
      key !== 'password' && typeof value === 'string');
    await navigator.clipboard.writeText(JSON.stringify(entries, null, 2));
  }, []);
  return { attach, pending, changed, start, finish, markSaved, copyValues };
}

export function useAdminNavigation() {
  return useContext(EditContext)?.canNavigate ?? (() => true);
}

export function useAdminPageSelection(scope: string) {
  const [selected, setSelected] = useState<{ scope: string; items: { id: string; expectedRevision: number }[] }>({ scope, items: [] });
  if (selected.scope !== scope) setSelected({ scope, items: [] });
  const items = useMemo(() => selected.scope === scope ? selected.items : [], [scope, selected]);
  const change = (id: string, revision: number, checked: boolean) => setSelected((previous) => {
    const current = previous.scope === scope ? previous.items : [];
    return { scope, items: checked ? [...current.filter((item) => item.id !== id), { id, expectedRevision: revision }] : current.filter((item) => item.id !== id) };
  });
  return { items, change, clear: () => setSelected({ scope, items: [] }) };
}
