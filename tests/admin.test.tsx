import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { adminMessage, adminRequest, adminSessionExpired, bilingualValue } from '../src/components/admin/adminApi';
import { useAdminPageSelection } from '../src/components/admin/adminEditing';
import { useAdminUploads, type AdminUploads } from '../src/components/admin/useAdminUploads';
import { scriptSafeJson } from '../src/utils/siteMetadata';
import MediaImage from '../src/components/ui/MediaImage';

afterEach(() => vi.unstubAllGlobals());

describe('admin client contracts', () => {
  it('keeps provider HTML and error details out of the visible error', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('<html>provider secret</html>', {
      status: 413, headers: { 'Content-Type': 'text/html' },
    })));
    const declined = await adminRequest('/api/admin/media', {}).catch((error) => error);
    expect(declined).toMatchObject({ code: 'PAYLOAD_TOO_LARGE', status: 413 });
    expect(adminMessage(declined, 'en')).not.toContain('provider secret');
  });

  it('signals session recovery for 401 but not for 403', async () => {
    const expired = vi.fn();
    window.addEventListener(adminSessionExpired, expired);
    const response = vi.fn()
      .mockResolvedValueOnce(new Response(null, { status: 403 }))
      .mockResolvedValueOnce(new Response(null, { status: 401 }));
    vi.stubGlobal('fetch', response);
    try {
      await expect(adminRequest('/api/admin/records')).rejects.toMatchObject({ code: 'FORBIDDEN' });
      expect(expired).not.toHaveBeenCalled();
      await expect(adminRequest('/api/admin/records')).rejects.toMatchObject({ code: 'AUTH_REQUIRED' });
      expect(expired).toHaveBeenCalledTimes(1);
    } finally { window.removeEventListener(adminSessionExpired, expired); }
  });

  it('rejects Japanese-only values and preserves literal symbols and multiline text', () => {
    expect(() => bilingualValue('', '日本語のみ', 'description'))
      .toThrow(expect.objectContaining({ fieldErrors: { 'description.en': 'EN_REQUIRED' } }));
    const original = { en: 'Lift | hoist\nconfiguration', ja: '構成\n仕様' };
    expect(bilingualValue(original.en, original.ja, 'description', original)).toBe(original);
  });

  it('discards selection when returning to a previous page scope', async () => {
    const target = document.createElement('div');
    const root = createRoot(target);
    function Test({ scope }: { scope: string }) {
      const selection = useAdminPageSelection(scope);
      return <button type="button" onClick={() => selection.change('old', 2, true)}>{selection.items.length}</button>;
    }
    await act(async () => root.render(<Test scope="page-a" />));
    await act(async () => target.querySelector('button')!.click());
    expect(target.textContent).toBe('1');
    await act(async () => root.render(<Test scope="page-b" />));
    await act(async () => root.render(<Test scope="page-a" />));
    expect(target.textContent).toBe('0');
    await act(async () => root.unmount());
  });

  it('limits simultaneous transfers across batches and retries a cancelled file using the same ticket', async () => {
    const target = document.createElement('div');
    const root = createRoot(target);
    const started: { name: string; ticket: string; finish: () => void }[] = [];
    let active = 0;
    let peak = 0;
    let nextTicket = 0;
    class FakeTransfer {
      upload = {};
      status = 0;
      response: unknown;
      onloadend?: () => void;
      ticket = '';
      open() {}
      setRequestHeader(_name: string, value: string) { this.ticket = value; }
      send(body: FormData) {
        active++;
        peak = Math.max(peak, active);
        const file = body.get('file') as File;
        started.push({ name: file.name, ticket: this.ticket, finish: () => {
          active--;
          this.status = 201;
          this.response = { id: this.ticket };
          this.onloadend?.();
        } });
      }
      abort() { active--; this.onloadend?.(); }
    }
    vi.stubGlobal('XMLHttpRequest', FakeTransfer);
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      if (url.includes('upload-limits')) return Response.json({ maxBytes: 5000 });
      if (url.includes('view=upload')) return Response.json({ state: 'issued', asset: null });
      return Response.json({ tickets: ['ticket-' + ++nextTicket], maxBytes: 5000 });
    }));
    let uploads: AdminUploads;
    function Harness() { uploads = useAdminUploads(true); return null; }
    const files = (start: number, total: number) => Array.from({ length: total }, (_, index) =>
      new File([Uint8Array.of(1, 2, 3)], 'fixture-' + (start + index) + '.png', { type: 'image/png' }));
    await act(async () => root.render(<Harness />));
    try {
      await act(async () => { uploads.enqueue(files(1, 3), 'first'); uploads.enqueue(files(4, 3), 'second'); });
      expect(started).toHaveLength(3);
      const queued = uploads!.items.find(({ file }) => file.name === 'fixture-6.png')!;
      const current = uploads!.items.find(({ file }) => file.name === 'fixture-1.png')!;
      await act(async () => { uploads.cancel(queued.id); uploads.cancel(current.id); });
      expect(uploads!.items.find(({ id }) => id === current.id)?.state).toBe('cancelled');
      expect(started.some(({ name }) => name === queued.file.name)).toBe(false);
      await act(async () => { uploads.retry(current.id); uploads.retry(current.id); uploads.retry(queued.id); });
      await act(async () => started[1].finish());
      expect(started.filter(({ name }) => name === current.file.name).map(({ ticket }) => ticket)).toEqual([current.ticket, current.ticket]);
      expect(peak).toBe(3);
    } finally { await act(async () => root.unmount()); }
  });

  it('preserves JSON-LD text without creating executable markup', () => {
    const hostile = 'Fixture </script><script data-test-boundary>0</script> & 日本語';
    const parsed = new DOMParser().parseFromString(
      '<script type="application/ld+json">' + scriptSafeJson({ description: hostile }) + '</script>', 'text/html',
    );
    expect(parsed.querySelector('[data-test-boundary]')).toBeNull();
    expect(JSON.parse(parsed.querySelector('script')!.textContent!)).toEqual({ description: hostile });
  });

  it('keeps ImageKit version and transformation parameters, and uses one fallback per source', async () => {
    const target = document.createElement('div');
    const root = createRoot(target);
    const failed = vi.fn();
    const original = 'https://ik.imagekit.io/example/picture.png?updatedAt=123&tr=w-500';
    await act(async () => root.render(<MediaImage src={original} width={180} alt="Fixture" onError={failed} />));
    const generated = new URL(target.querySelector('img')!.src);
    expect(generated.searchParams.get('updatedAt')).toBe('123');
    expect(generated.searchParams.getAll('tr')).toHaveLength(1);
    expect(generated.searchParams.get('tr')).toContain('w-500');
    await act(async () => target.querySelector('img')!.dispatchEvent(new Event('error')));
    expect(target.querySelector('img')?.getAttribute('src')).toBe('/images/logo.png');
    expect(target.querySelector('img')?.alt).toBe('Fixture');
    await act(async () => target.querySelector('img')!.dispatchEvent(new Event('error')));
    expect(failed).toHaveBeenCalledOnce();
    await act(async () => root.render(<MediaImage src="/images/next.png" alt="New source" onError={failed} />));
    expect(target.querySelector('img')?.getAttribute('src')).toBe('/images/next.png');
    await act(async () => root.unmount());
  });
});
