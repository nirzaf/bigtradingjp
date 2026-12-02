const assert = require('node:assert/strict');
const { createHash, randomUUID } = require('node:crypto');
const { chromium } = require('playwright');
const { neon } = require('@neondatabase/serverless');

const base = process.env.SMOKE_BASE_URL || 'http://localhost:5186';
const email = process.env.ADMIN_EMAIL;
const password = process.env.BTJ_TEST_PASSWORD;
const dbName = process.env.BTJ_ISOLATED_DB;
const endpoint = process.env.BTJ_ISOLATED_ENDPOINT;
const local = new URL(base);
if (local.protocol !== 'http:' || !['localhost', '127.0.0.1'].includes(local.hostname) ||
    !dbName?.startsWith('btj_review_') || !endpoint?.startsWith('ep-') || !email?.endsWith('.test') || !password) {
  throw new Error('Use a loopback server, verified disposable Neon database and dedicated .test administrator credentials');
}
const url = new URL(process.env.DATABASE_URL ?? 'http://missing.invalid');
if (url.pathname !== '/' + dbName || url.hostname.split('.')[0].replace(/-pooler$/, '') !== endpoint) {
  throw new Error('The Neon URL does not match the independently verified review endpoint and database');
}
if (process.env.IMAGEKIT_PRIVATE_KEY) throw new Error('This smoke test uses database fixtures. Remove provider credentials from its environment.');

const db = neon(process.env.DATABASE_URL);
const records = '/api/admin/records';
const media = '/api/admin/media';

(async () => {
  assert.equal((await db`select current_database() as name`)[0].name, dbName);
  const [identity] = await db`select id, reference from products where id = 'fixture-product'`;
  assert(identity && identity.reference === 'older-fixture', 'verified non-production fixture in the review database');
  const browser = await chromium.launch({ headless: true });
  const pageErrors = [];
  const testEmail = 'platform-' + randomUUID() + '@example.test';
  let staffId;
  let context;
  let secondOperator;
  const bannerFixture = 'perf-banner-' + randomUUID();
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true });
    await page.addInitScript(() => localStorage.setItem('big_trading_language', 'en'));
    page.on('pageerror', (error) => pageErrors.push(error.message));
    const anonymousReads = [records, media,
      ...['products', 'product', 'categories', 'brands', 'banners', 'content', 'settings', 'users', 'audit',
        'enquiries', 'enquiry', 'enquiry-activity', 'staff-options', 'reference-available', 'reference-suggestion', 'session', 'dashboard']
        .map((view) => records + '?format=page&view=' + view),
      ...['by-id', 'by-url', 'usage', 'upload', 'upload-limits', 'upload-recovery'].map((view) => media + '?view=' + view),
      records + '?view=enquiries&format=export', media + '?format=page&lifecycle=pending_delete',
    ];
    const anonymousCommands = [
      ...['product', 'category', 'brand', 'banner', 'enquiry', 'content', 'setting', 'user', 'bulk', 'import-preview', 'import']
        .map((action) => [records, action]),
      ...['authorize', 'delete', 'replace', 'reconcile-upload', 'resume-upload'].map((action) => [media, action]),
    ];
    await Promise.all([
      ...anonymousReads.map(async (url) => assert.equal((await page.request.get(base + url)).status(), 401, url)),
      ...anonymousCommands.map(async ([url, action]) => assert.equal((await page.request.post(base + url, { headers: { Origin: base }, data: { action } })).status(), 401, action)),
    ]);
    assert.equal((await page.request.post(base + '/api/auth/sign-up/email', { data: {} })).status(), 404);
    const anonPreview = await page.request.get(base + '/admin/products/preview/fixture-product', { maxRedirects: 0 });
    assert.equal(anonPreview.status(), 307);
    await page.goto(base + '/admin');
    await page.getByRole('heading', { name: 'Staff sign-in' }).waitFor();
    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Password').fill(password);
    const signedIn = page.waitForResponse((response) => response.url().endsWith('/api/auth/sign-in/email'));
    const dashboardReady = page.waitForResponse((response) => response.url() === base + records + '?view=dashboard');
    await page.getByRole('button', { name: 'Sign in' }).click();
    assert.equal((await signedIn).status(), 200, 'browser sign-in');
    const dashboardResponse = await dashboardReady;
    assert.equal(dashboardResponse.status(), 200, 'the explicit dashboard read');
    assert.equal(dashboardResponse.headers()['cache-control'], 'private, no-store');
    await page.getByRole('heading', { name: 'Dashboard' }).waitFor({ timeout: 30_000 });
    assert.equal(await page.locator('main dl dd').count(), 7, 'dashboard intake and inventory metrics rendered');
    const session = (await page.context().cookies()).find((cookie) => cookie.name.includes('session_token'));
    assert(session && session.httpOnly && session.sameSite === 'Lax' && session.domain === local.hostname);
    assert(Math.abs(session.expires - Date.now() / 1000 - 12 * 3600) < 60, 'local session cookie uses the configured expiration');

    const get = async (path) => {
      const response = await page.request.get(base + path);
      assert.equal(response.status(), 200, path);
      return response.json();
    };
    const post = (path, data) => page.request.post(base + path, { headers: { Origin: base }, data });
    assert.deepEqual(await get(records), await dashboardResponse.json(), 'omitted-view dashboard compatibility');
    const unknownView = await page.request.get(base + records + '?view=unknown');
    assert.equal(unknownView.status(), 404);
    assert.equal((await unknownView.json()).code, 'NOT_FOUND');
    const visibleFixture = await get(records + '?view=product&id=fixture-product');
    assert.equal(visibleFixture.reference, identity.reference, 'the loopback server uses the same isolated fixture database');
    assert.equal((await page.request.post(base + media, {
      headers: { Origin: 'https://example.invalid' }, data: { action: 'authorize', count: 1 },
    })).status(), 403);
    assert.equal((await page.request.post(base + media, {
      headers: { Origin: base }, multipart: { file: { name: 'sample.png', mimeType: 'image/png', buffer: Buffer.from('spoofed') } },
    })).status(), 403);

    const legacy = await get(records + '?view=product&id=1');
    assert(legacy.gallery.length > 1 && legacy.coverUrl, 'legacy product photo and cover');
    const legacyGallery = legacy.gallery.map(({ mediaId, alt }) => ({ mediaId, alt }));
    if (new Set(legacyGallery.map(({ mediaId }) => mediaId)).size < legacyGallery.length) {
      const duplicate = await post(records, { ...legacy, action: 'product', expectedRevision: legacy.revision, gallery: legacyGallery });
      assert.equal(duplicate.status(), 400, 'legacy duplicate gallery requires deliberate repair');
      assert.equal((await duplicate.json()).fieldErrors.gallery, 'DUPLICATE_MEDIA');
    }
    const productPath = records + '?view=product&id=fixture-product';
    const before = await get(productPath);
    assert(before.gallery.length > 1 && before.coverUrl, 'legacy product photo and cover');
    const gallery = before.gallery.map(({ mediaId, alt }) => ({ mediaId, alt }));
    const cover = (await get(media + '?view=by-id&id=fixture-media-2'))[0];
    assert(cover?.id, 'isolated local photo fixture');
    try {
      const saved = await post(records, { ...before, action: 'product', publication: 'published', expectedRevision: before.revision,
        gallery: [{ mediaId: cover.id, alt: { en: 'Isolated smoke cover', ja: '隔離テスト画像' } }, ...gallery] });
      assert.equal(saved.status(), 200, 'publish the disposable fixture and update its cover');
      const list = await get(records + '?view=products&format=page');
      assert.equal(list.rows.find((row) => row.id === before.id).coverUrl, cover.url);
      const blocked = await post(media, { action: 'delete', id: cover.id });
      assert.equal(blocked.status(), 409);
      assert.equal((await blocked.json()).code, 'MEDIA_IN_USE');
      const detail = await page.request.get(base + '/vehicles/' + before.id);
      assert.equal(detail.status(), 200);
      assert((await detail.text()).includes('Isolated smoke cover'));
      await page.goto(base + '/admin/products/preview/' + before.id + '?section=products&q=older-fixture');
      assert.equal(await page.locator('a[href^="https://wa.me/"], a[href^="mailto:"]').count(), 0, 'preview does not render external contact actions');
      await page.getByRole('link', { name: 'Back to staff portal' }).click();
      await page.getByRole('heading', { name: 'Products', exact: true }).waitFor();
      assert.equal(await page.getByRole('searchbox', { name: 'Search products' }).inputValue(), 'older-fixture');
    } finally {
      const current = await get(productPath);
      const restore = await post(records, { ...before, action: 'product', expectedRevision: current.revision, gallery });
      assert.equal(restore.status(), 200);
      assert.deepEqual((await get(productPath)).gallery.map(({ mediaId, alt }) => ({ mediaId, alt })), gallery);
    }

    const inventoryReads = [];
    const watch = (request) => {
      const url = new URL(request.url());
      if (request.method() === 'GET' && url.origin === base && url.pathname.startsWith('/api/admin/')) inventoryReads.push(url);
    };
    page.on('request', watch);
    await page.goto(base + '/admin?section=products&q=older-fixture');
    await page.getByRole('button', { name: 'Edit', exact: true }).waitFor();
    assert(inventoryReads.some((url) => url.searchParams.get('summary') === '1'));
    assert(!inventoryReads.some((url) => url.pathname === media || ['categories','brands'].includes(url.searchParams.get('view'))), 'inventory avoids eager media and classification reads');
    const inventoryRow = page.getByRole('listitem').filter({ has: page.getByRole('button', { name: 'Edit', exact: true }) });
    assert.equal(await inventoryRow.locator('img').count(), 1, 'the mobile product list includes a cover thumbnail');
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'mobile inventory fits its viewport');
    await page.getByRole('button', { name: 'Edit', exact: true }).click();
    await page.getByRole('heading', { name: 'Edit product' }).waitFor();
    assert.equal(inventoryReads.filter((url) => url.searchParams.get('view') === 'product').length, 1);
    assert(!inventoryReads.some((url) => ['categories','brands'].includes(url.searchParams.get('view'))), 'edit resolves attached classifications in its detail response');
    const categoryToggle = page.getByText('Search · Category', { exact: true });
    const choicesReady = page.waitForResponse((response) => response.url().includes('view=categories&format=page'));
    await categoryToggle.click();
    assert.equal((await choicesReady).status(), 200);
    const knownCategory = page.locator('select option[value="1"]').filter({ hasText: 'Excavators' });
    await knownCategory.waitFor({ state: 'attached' });
    await page.getByRole('button', { name: 'Close', exact: true }).click();
    await page.getByRole('button', { name: 'Edit', exact: true }).click();
    await page.getByRole('heading', { name: 'Edit product' }).waitFor();
    await categoryToggle.click();
    await knownCategory.waitFor({ state: 'attached' });
    assert.equal(inventoryReads.filter((url) => url.searchParams.get('view') === 'categories').length, 1, 'reopened editor reuses the workspace lookup');
    page.off('request', watch);
    const condition = page.getByLabel('Condition', { exact: true });
    const draft = 'Unsaved mobile draft ' + randomUUID();
    await condition.fill(draft);
    await page.getByText('Unsaved changes', { exact: true }).waitFor();
    await page.getByRole('button', { name: 'Menu', exact: true }).click();
    let discardPrompt = false;
    page.once('dialog', async (dialog) => { discardPrompt = dialog.message().includes('Discard'); await dialog.dismiss(); });
    await page.getByRole('button', { name: 'Enquiries', exact: true }).click();
    assert(discardPrompt, 'dirty mobile form prompts before a section change');
    assert.equal(await condition.inputValue(), draft);
    await page.getByRole('button', { name: 'Switch to Japanese' }).click();
    await page.getByRole('heading', { name: '商品を編集' }).waitFor();
    assert.equal(await page.getByLabel('状態', { exact: true }).inputValue(), draft);
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'Japanese product form fits at 390px');
    await page.getByRole('button', { name: 'Switch to English' }).click();
    await page.getByRole('heading', { name: 'Edit product' }).waitFor();

    await page.route('**/api/admin/records', (route) => route.request().method() === 'POST'
      ? route.fulfill({ status: 401, json: { code: 'AUTH_REQUIRED', error: 'Fixture session expiration' } })
      : route.continue());
    try {
      await page.getByRole('button', { name: 'Save changes', exact: true }).click();
      const recovery = page.getByRole('link', { name: 'Sign in in a separate tab' });
      await recovery.waitFor();
      assert.equal(await recovery.getAttribute('target'), '_blank');
      assert.equal(await recovery.getAttribute('href'), '/admin/login');
      assert.equal(await condition.inputValue(), draft, 'a 401 leaves the unsaved draft available');
    } finally { await page.unroute('**/api/admin/records'); }
    await page.getByRole('button', { name: 'Check sign-in' }).click();
    await page.getByRole('link', { name: 'Sign in in a separate tab' }).waitFor({ state: 'hidden' });

    secondOperator = await browser.newContext({ viewport: { width: 1366, height: 900 } });
    const independentSignIn = await secondOperator.request.post(base + '/api/auth/sign-in/email', {
      headers: { Origin: base }, data: { email, password },
    });
    assert.equal(independentSignIn.status(), 200);
    const current = await get(productPath);
    const concurrentCondition = 'Second isolated operator ' + randomUUID();
    try {
      const concurrent = await secondOperator.request.post(base + records, {
        headers: { Origin: base }, data: { ...current, action: 'product', expectedRevision: current.revision, condition: concurrentCondition },
      });
      assert.equal(concurrent.status(), 200);
      await page.getByRole('button', { name: 'Save changes', exact: true }).click();
      await page.getByRole('button', { name: 'Copy Unsaved Values' }).waitFor();
      assert.equal(await condition.inputValue(), draft, 'a revision conflict preserves the draft');
      page.once('dialog', (dialog) => dialog.accept());
      await page.getByRole('button', { name: 'Reload Latest' }).click();
      await page.waitForFunction((value) => document.querySelector('input[name=condition]')?.value === value, concurrentCondition);
      await page.getByRole('button', { name: 'Close', exact: true }).click();
      const suggestions = [];
      const watchSuggestions = (request) => {
        const view = new URL(request.url()).searchParams.get('view');
        if (view === 'reference-suggestion' || view === 'reference-available') suggestions.push(view);
      };
      page.on('request', watchSuggestions);
      await page.getByRole('button', { name: 'Duplicate', exact: true }).click();
      await page.getByRole('heading', { name: 'Add product' }).waitFor();
      page.off('request', watchSuggestions);
      assert.deepEqual(suggestions, ['reference-suggestion'], 'one availability request per duplicate');
      assert.equal(await page.getByLabel('Stock status', { exact: true }).inputValue(), 'unknown');
      assert.match(await page.getByLabel('Reference', { exact: true }).inputValue(), /^older-fixture-copy/);
      await page.setViewportSize({ width: 1366, height: 900 });
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'desktop product form fits its viewport');
      await page.getByRole('button', { name: 'Close', exact: true }).click();
      await page.getByRole('checkbox', { name: /^Select / }).check();
      await page.getByText('Selected 1', { exact: true }).waitFor();
      await page.getByRole('searchbox', { name: 'Search products' }).fill('legacy-1');
      await page.waitForURL((url) => url.searchParams.get('q') === 'legacy-1');
      await page.getByText('Selected 1', { exact: true }).waitFor({ state: 'hidden' });
      await page.waitForFunction(() => Array.from(document.querySelectorAll('button')).some((button) => button.textContent === 'Edit' && !button.disabled));
      await page.getByRole('button', { name: 'Media Library', exact: true }).click();
      const mediaSearch = page.getByRole('searchbox', { name: 'Search', exact: true });
      await mediaSearch.fill('scale-photo-');
      await page.waitForURL((url) => url.searchParams.get('q') === 'scale-photo-' && !url.searchParams.has('page'));
      const isInventory = (url) => url.pathname === records && url.searchParams.get('view') === 'products' && url.searchParams.get('q') === 'legacy-1';
      let releaseInventory;
      const gate = new Promise((resolve) => { releaseInventory = resolve; });
      const heldInventory = [];
      const holdInventory = (route) => {
        const continuation = gate.then(() => route.continue());
        heldInventory.push(continuation);
        return continuation;
      };
      await page.route(isInventory, holdInventory);
      try {
        const revalidation = page.waitForRequest((request) => isInventory(new URL(request.url())));
        await page.getByRole('button', { name: 'Products', exact: true }).click();
        await revalidation;
        assert.equal(await page.getByRole('searchbox', { name: 'Search products' }).inputValue(), 'legacy-1');
        const edit = page.getByRole('button', { name: 'Edit', exact: true }).first();
        await edit.waitFor({ timeout: 5_000 });
        assert(await edit.isDisabled(), 'cached rows display while their mutation controls remain disabled');
      } finally {
        releaseInventory();
        await Promise.all(heldInventory);
        await page.unroute(isInventory, holdInventory);
      }
      await page.waitForFunction(() => Array.from(document.querySelectorAll('button')).some((button) => button.textContent === 'Edit' && !button.disabled));
      await page.getByRole('button', { name: 'Media Library', exact: true }).click();
      await mediaSearch.waitFor();
      assert.equal(await mediaSearch.inputValue(), 'scale-photo-', 'section navigation retains media search');
    } finally {
      const edited = await get(productPath);
      const restore = await post(records, { ...current, action: 'product', expectedRevision: edited.revision });
      assert.equal(restore.status(), 200);
    }

    await db`insert into banners (id,title,image_id,publication) values
       (${bannerFixture}, ${JSON.stringify({ en: 'Visible isolated ' + bannerFixture })}::jsonb, 'fixture-media-2', 'published'),
       (${bannerFixture + '-draft'}, ${JSON.stringify({ en: 'Private isolated ' + bannerFixture })}::jsonb, 'fixture-media-2', 'draft')`;
    const homepage = await (await page.request.get(base + '/')).text();
    assert(homepage.includes('Visible isolated ' + bannerFixture) && !homepage.includes('Private isolated ' + bannerFixture));
    const about = await (await page.request.get(base + '/about')).text();
    assert(!about.includes(bannerFixture), 'non-home routes do not serialize homepage banners');

    const [scale] = await db`select id from products where id = 'scale-product-1048'`;
    if (scale) {
      const matching = await page.request.get(base + '/?category=scale-machinery');
      const html = await matching.text();
      assert.equal(matching.status(), 200);
      assert(html.includes('Scale product 1048') && !html.includes('Scale product 1049') && !html.includes('Scale product 1050'));
      assert(html.includes('/vehicles?category=scale-machinery'), 'home inventory link retains its category');
      for (const [id, status] of [[1044, 'Available'], [1045, 'Reserved'], [1046, 'Sold'], [1047, 'Contact for availability']]) {
        const detail = await page.request.get(base + '/vehicles/scale-product-' + id);
        const document = await detail.text();
        assert.equal(detail.status(), 200);
        assert(document.includes(status) && document.includes('Lift | height') && document.includes('Set B'));
        assert(!document.includes('legacyMeterReading') && !document.includes('839102'));
      }
    }

    const staffPassword = randomUUID() + randomUUID();
    const staffResult = await post(records, { action: 'user', name: 'Isolated Review Staff', email: testEmail, role: 'staff', password: staffPassword, enabled: true });
    assert.equal(staffResult.status(), 200);
    const created = await staffResult.json();
    staffId = created.id;
    context = await browser.newContext();
    const signIn = await context.request.post(base + '/api/auth/sign-in/email', { headers: { Origin: base }, data: { email: testEmail, password: staffPassword } });
    assert.equal(signIn.status(), 200);
    for (const view of ['products', 'categories', 'brands', 'enquiries', 'staff-options', 'dashboard', 'reference-suggestion&reference=older-fixture']) {
      assert.equal((await context.request.get(base + records + '?view=' + view + '&format=page')).status(), 200, view);
    }
    for (const view of ['content', 'settings', 'banners', 'users', 'audit']) {
      assert.equal((await context.request.get(base + records + '?view=' + view + '&format=page')).status(), 403, view);
    }
    for (const action of ['content', 'setting', 'banner', 'user']) {
      assert.equal((await context.request.post(base + records, { headers: { Origin: base }, data: { action } })).status(), 403, action);
    }
    assert.equal((await context.request.get(base + media + '?view=upload-recovery')).status(), 403);
    assert.equal((await context.request.get(base + records + '?view=enquiries&format=export&q=' + encodeURIComponent(testEmail))).status(), 200);
    for (const action of ['authorize', 'delete', 'replace', 'reconcile-upload', 'resume-upload']) {
      const denied = await context.request.post(base + media, { headers: { Origin: base }, data: { action } });
      assert.equal(denied.status(), 403, action);
    }
    const revoked = await post(records, { action: 'user', id: staffId, expectedRevision: created.revision,
      name: 'Isolated Review Staff', email: testEmail, role: 'staff', enabled: false, revoke: true });
    assert.equal(revoked.status(), 200);
    assert.equal((await context.request.get(base + records + '?view=products')).status(), 401);

    await page.goto(base + '/contact?product=1');
    await page.waitForFunction(() => !document.querySelector('button[type=submit]')?.disabled);
    await page.locator('input[name="name"]').fill('Isolated Preview Test');
    await page.locator('input[name="email"]').fill(testEmail);
    await page.locator('select[name="subject"]').selectOption('Vehicle Information');
    const message = 'Verification enquiry for the disposable preview database.';
    await page.locator('textarea[name="message"]').fill(message);
    const submitted = page.waitForRequest((req) => req.method() === 'POST' && req.url().includes('/_serverFn/'));
    await page.locator('button[type="submit"]').click();
    await page.getByText('Your enquiry was received.').waitFor();
    const captured = await submitted;
    const replay = () => page.request.post(captured.url(), {
      headers: { ...captured.headers(), Origin: base }, data: captured.postDataBuffer(),
    });
    const inboxPath = records + '?view=enquiries&format=page&q=' + encodeURIComponent(testEmail);
    const inbox = await get(inboxPath);
    assert.equal(inbox.rows.length, 1);
    const enquiryId = inbox.rows[0].id;
    assert.equal(inbox.rows[0].productId, '1');
    const simultaneous = await Promise.all([replay(), replay(), replay()]);
    assert(simultaneous.every((response) => response.status() === 200));
    assert.equal((await get(inboxPath)).rows.length, 1);
    const legacyKey = createHash('sha256').update(JSON.stringify({
      name: 'Isolated Preview Test', email: testEmail, phone: '', country: '', subject: 'Vehicle Information', message, productId: '1',
    })).digest('hex');
    await db`update enquiries set payload_digest = null, request_key = ${legacyKey} where id = ${enquiryId} and email = ${testEmail}`;
    assert.equal((await replay()).status(), 200);
    assert.equal((await get(inboxPath)).rows.length, 1, 'legacy key prevents an immediate duplicate');
    await db`update enquiries set created_at = now() - interval '11 minutes' where id = ${enquiryId} and email = ${testEmail}`;
    assert.equal((await replay()).status(), 200);
    assert.equal((await get(inboxPath)).rows.length, 2, 'a later identical valid enquiry is recorded');
    assert.deepEqual(pageErrors, []);
    console.log('PASS: isolated sign-in, staff permissions, preview and gallery restore, mobile EN/JA editing, stale draft retention, and enquiry deduplication.');
    console.log('ImageKit network delivery and hosting ingress are not exercised here. Use a dedicated test account for those checks.');
  } finally {
    if (context) await context.close();
    if (secondOperator) await secondOperator.close();
    await browser.close();
    // This exact cleanup runs only in the independently verified disposable database.
    await db`delete from banners where id in (${bannerFixture}, ${bannerFixture + '-draft'})`;
    await db`delete from enquiries where email = ${testEmail}`;
    if (staffId) {
      await db`delete from audit_log where target_id = ${staffId} and target = 'user'`;
      await db`delete from "user" where id = ${staffId} and email = ${testEmail}`;
    }
  }
})().catch((error) => { console.error(error.message); process.exitCode = 1; });
