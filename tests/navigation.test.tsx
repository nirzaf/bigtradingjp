import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { createMemoryHistory, RouterProvider } from '@tanstack/react-router';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { getRouter } from '../src/router';
import { getAdminBranding, getSite } from '../src/server/site';

vi.mock('../src/utils/initialLanguage', async () => {
  const { getLanguagePreference } = await import('../src/utils/storage');
  return { getInitialLanguage: () => getLanguagePreference() === 'ja' ? 'ja' : 'en' };
});

vi.mock('../src/server/site', () => ({
  getSite: vi.fn(async () => ({
    settings: { logo: { en: '/images/storefront-brand.png' } },
    content: { 'about.title': { en: 'Storefront company profile' } }, aliases: {},
  })),
  getAdminBranding: vi.fn(async () => ({ settings: { logo: { en: '/images/staff-brand.png' } }, aliases: {} })),
  getHomeBanners: () => Promise.resolve([]),
}));
vi.mock('../src/server/staff', () => ({ getStaff: async () => null }));

vi.mock('../src/server/catalog', async () => {
  const { vehicles } = await import('../src/data/vehicles');
  const { categories } = await import('../src/data/categories');
  return {
    getCatalog: async () => vehicles.map(({ price: _price, ...vehicle }) => vehicle),
    getCatalogPage: async ({ data }: { data: { category?: string } }) => ({
      vehicles: vehicles.filter((vehicle) => !data.category || vehicle.bodyType === data.category)
        .map((vehicle) => ({ ...vehicle, stock: vehicle.sold ? 'sold' : 'available' })),
      hasNext: false,
    }),
    getProduct: async ({ data }: { data: { id: string } }) => vehicles.find((vehicle) => vehicle.id === data.id) ?? null,
    getCategoryGallery: async () => categories,
  };
});

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  localStorage.setItem('big_trading_language', 'en');
  document.cookie = 'big_trading_language=en;path=/';
  host = document.createElement('div'); document.body.append(host); root=createRoot(host);
});
afterEach(async () => { await act(async()=>root.unmount()); host.remove(); });
async function renderRoute(path:string) {
 const router = getRouter();
 // The production document shell is covered by the browser smoke test.
 router.routeTree.update({ shellComponent: ({ children }) => <>{children}</> });
 router.update({ history: createMemoryHistory({ initialEntries: [path] }) });
 await router.load();
 await act(async () => { root.render(<RouterProvider router={router} />); });
 await vi.waitFor(async()=>{ await act(async()=>{ await new Promise(resolve=>setTimeout(resolve,20)); }); expect(host.querySelector('main h1, main h2')).not.toBeNull(); });
 return router;
}
test('direct company route renders verified company profile', async()=>{
 await renderRoute('/about'); expect(host.textContent).toContain('Rikaz Mohamed'); expect(host.textContent).toContain('498-0801');
});
test('navigation changes actual content and resets scroll',async()=>{
 await renderRoute('/about');
 const link=Array.from(host.querySelectorAll('nav a')).find(a=>a.getAttribute('href')==='/contact') as HTMLAnchorElement;
 await act(async()=>link.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true,button:0})));
 await vi.waitFor(async()=>{await act(async()=>{await new Promise(resolve=>setTimeout(resolve,20));});expect(host.querySelector('#subject')).not.toBeNull();});
 expect(window.scrollTo).toHaveBeenCalledWith(expect.objectContaining({ top: 0, left: 0 }));
});
test('query category filters catalog and preserves direct detail routing',async()=>{
 await renderRoute('/vehicles?category=Excavator');
 const gallery=host.querySelector('#vehicle-gallery')!; expect(gallery).not.toBeNull();
 expect(gallery.querySelectorAll('a[href^="/vehicles/"]').length).toBeGreaterThan(0);
 const all=Array.from(gallery.querySelectorAll('button')).find(b=>b.textContent==='All Vehicles')!;
 const count=gallery.querySelectorAll('a[href^="/vehicles/"]').length;
 await act(async()=>all.click()); await vi.waitFor(() => expect(gallery.querySelectorAll('a[href^="/vehicles/"]').length).toBeGreaterThan(count));
});
test('Japanese privacy content remains available',async()=>{
 localStorage.setItem('big_trading_language','ja');document.cookie='big_trading_language=ja;path=/';
 await renderRoute('/privacy-policy'); expect(host.querySelector('main')?.textContent).toMatch(/[\u3040-\u30ff]/);
});

test('home leads with the buyer journey and labels its feature sections', async () => {
  await renderRoute('/');
  expect(host.querySelectorAll('main h1')).toHaveLength(1);
  expect(host.querySelector('main h1')?.textContent).toBe('Used machinery and vehicles from Japan');
  const hero = host.querySelector('section[aria-labelledby="home-hero"]')!;
  expect(hero.querySelector('a[href="/vehicles"]')?.textContent).toBe('Browse inventory');
  expect(hero.querySelector('a[href="/vehicles/1"]')).not.toBeNull();
  const sections = [...host.querySelectorAll('main section')];
  expect(sections.map((section) => section.getAttribute('aria-labelledby'))).toEqual([
    'home-hero', 'home-trust', 'home-categories', 'vehicle-gallery-title', 'home-process',
    'home-why', 'home-sellers', 'home-instagram', 'home-contact',
  ]);
  expect(sections.every((section) => section.querySelector('#' + section.getAttribute('aria-labelledby')))).toBe(true);
});

test('loads branding alone in staff and refreshes the shell when crossing to or from storefront', async () => {
  vi.mocked(getAdminBranding).mockClear();
  vi.mocked(getSite).mockClear();
  const router = await renderRoute('/admin/login');
  expect(getAdminBranding).toHaveBeenCalledOnce();
  expect(getSite).not.toHaveBeenCalled();
  expect(host.querySelector('img')?.getAttribute('src')).toBe('/images/staff-brand.png');

  await act(async () => router.navigate({ to: '/about' }));
  expect(host.textContent).toContain('Storefront company profile');
  expect(host.querySelector('nav img')?.getAttribute('src')).toBe('/images/storefront-brand.png');
  expect(getSite).toHaveBeenCalledOnce();

  await act(async () => router.navigate({ to: '/admin/login' }));
  expect(host.querySelector('img')?.getAttribute('src')).toBe('/images/staff-brand.png');
  expect(getAdminBranding).toHaveBeenCalledTimes(2);
  expect(getSite).toHaveBeenCalledOnce();
});
