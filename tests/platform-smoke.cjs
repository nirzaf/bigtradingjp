const assert = require('node:assert/strict');
const { chromium } = require('playwright');

const base = process.env.SMOKE_BASE_URL || 'http://localhost:5186';
const email = process.env.ADMIN_EMAIL;
const password = process.env.BTJ_TEST_PASSWORD;
if (!email || !password) throw new Error('Use an isolated preview database and supply the test administrator credentials');

(async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.addInitScript(() => localStorage.setItem('big_trading_language', 'en'));
    page.on('pageerror', (error) => console.error('Browser error:', error.message));
    const anon = await page.request.get(base + '/api/admin/media');
    assert.equal(anon.status(), 401, 'private media enumeration');
    assert.equal((await page.request.post(base + '/api/auth/sign-up/email', { data: {} })).status(), 404);
    await page.goto(base + '/admin');
    await page.getByRole('heading', { name: 'Staff sign-in' }).waitFor();
    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Password').fill(password);
    const signedIn = page.waitForResponse((response) => response.url().endsWith('/api/auth/sign-in/email'));
    await page.getByRole('button', { name: 'Sign in' }).click();
    assert.equal((await signedIn).status(), 200, 'browser sign-in');
    await page.getByRole('heading', { name: 'Dashboard' }).waitFor({ timeout: 30_000 });

    const post = (endpoint, data) => page.request.post(base + endpoint, { headers: { Origin: base }, data });
    const invalidOrigin = await page.request.post(base + '/api/admin/media', {
      headers: { Origin: 'https://example.invalid' }, data: { action: 'authorize', count: 1 },
    });
    assert.equal(invalidOrigin.status(), 403);
    const withoutTicket = await page.request.post(base + '/api/admin/media', {
      headers: { Origin: base }, multipart: { file: { name: 'sample.png', mimeType: 'image/png', buffer: Buffer.from('spoofed') } },
    });
    assert.equal(withoutTicket.status(), 403);

    let upload;
    const endpoint = '/api/admin/media';
    const cleanup = async () => {
      if (upload) assert.equal((await post(endpoint, { action: 'delete', id: upload.id })).status(), 200);
    };
    try {
      await page.getByRole('button', { name: 'Media Library' }).click();
      const uploadResult = page.waitForResponse((response) => response.url().endsWith(endpoint) && response.status() === 201);
      await page.getByLabel('Add images').setInputFiles('public/images/logo.png');
      upload = await (await uploadResult).json();
      assert(upload.providerFileId && upload.filePath.startsWith('/bigtradingjp/uploads/'));
      assert(upload.width && upload.height && upload.mimeType === 'image/png');
      const cdn = new URL(upload.url);
      cdn.searchParams.set('tr', 'w-160,f-auto,q-80');
      const rendition = await page.request.get(cdn.href);
      assert(rendition.ok() && rendition.headers()['content-type'].startsWith('image/'));
      const rows = await (await page.request.get(base + endpoint)).json();
      assert(rows.some((row) => row.id === upload.id));
      const catalog = await (await page.request.get(base + '/api/admin/records?view=products')).json();
      const row = catalog.rows.find((item) => item.gallery.length > 1);
      assert(row, 'seeded product with gallery');
      assert(row.coverUrl, 'products list includes the current cover');
      const oldGallery = row.gallery;
      const payload = { ...row, action: 'product', gallery: [{ mediaId: upload.id, alt: { en: 'Preview cover' } }, ...oldGallery] };
      try {
        assert.equal((await post('/api/admin/records', payload)).status(), 200);
        const updated = await (await page.request.get(base + '/api/admin/records?view=products')).json();
        assert.equal(updated.rows.find((item) => item.id === row.id)?.coverUrl, upload.url, 'list thumbnail follows gallery order');
        const referenced = await post(endpoint, { action: 'delete', id: upload.id });
        assert.equal(referenced.status(), 409);
        const detail = await page.request.get(base + '/vehicles/' + row.id);
        assert.equal(detail.status(), 200);
        assert((await detail.text()).includes('Preview cover'));
      } finally {
        assert.equal((await post('/api/admin/records', { ...payload, gallery: oldGallery })).status(), 200);
      }
    } finally {
      await cleanup();
    }
    const testEmail = 'platform-' + Date.now() + '@example.test';
    const passwordStaff = 'local-preview-' + Date.now();
    const staffResult = await post('/api/admin/records', { action: 'user', name: 'Preview Staff', email: testEmail, role: 'staff', password: passwordStaff, enabled: true });
    assert.equal(staffResult.status(), 200);
    const staffResponse = await staffResult.json();
    const staffContext = await browser.newContext();
    try {
      const signIn = await staffContext.request.post(base + '/api/auth/sign-in/email', { headers: { Origin: base }, data: { email: testEmail, password: passwordStaff } });
      assert.equal(signIn.status(), 200);
      const denied = await staffContext.request.post(base + '/api/admin/media', { headers: { Origin: base }, data: { action: 'authorize', count: 1 } });
      assert.equal(denied.status(), 403);
      assert.equal((await staffContext.request.get(base + '/api/admin/records?view=users')).status(), 403);
    } finally {
      await staffContext.close();
      await post('/api/admin/records', { action: 'user', id: staffResponse.id, name: 'Preview Staff', email: testEmail, role: 'staff', enabled: false, revoke: true });
    }

    await page.goto(base + '/contact?product=1');
    await page.waitForFunction(() => !document.querySelector('button[type=submit]')?.disabled);
    await page.locator('input[name="name"]').fill('Preview Test');
    await page.locator('input[name="email"]').fill(testEmail);
    await page.locator('select[name="subject"]').selectOption('Vehicle Information');
    await page.locator('textarea[name="message"]').fill('Verification enquiry for preview only.');
    await page.locator('button[type="submit"]').click();
    await page.getByText('Your enquiry was received.').waitFor();
    const inquiries = await (await page.request.get(base + '/api/admin/records?view=enquiries&q=' + encodeURIComponent(testEmail))).json();
    assert.equal(inquiries.rows.length, 1);
    assert.equal(inquiries.rows[0].productId, '1');
    console.log('PASS: staff sign-in, upload authorization, ImageKit upload/delivery, Neon metadata, cover order, reference-safe deletion, staff restrictions, and product enquiries.');
  } finally {
    await browser.close();
  }
})().catch((error) => { console.error(error); process.exitCode = 1; });
