// Run with Playwright available: node tests/browser-smoke.cjs
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const baseUrl = process.env.SMOKE_BASE_URL || 'http://localhost:5173';

async function waitForHydration(page) {
 await page.waitForFunction(() => {
  const href = document.querySelector('a[aria-label="Chat on WhatsApp"]')?.href;
  return href && new URL(href).searchParams.get('text')?.endsWith(location.href);
 });
}

async function checkScriptlessHome(browser) {
 const context = await browser.newContext({ viewport: { width: 375, height: 823 }, javaScriptEnabled: false, reducedMotion: 'reduce' });
 try {
  const page = await context.newPage();
  await page.goto(baseUrl);
  await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(() => document.activeElement.getAttribute('href')), '#main');
  const hero = page.locator('section[aria-labelledby="home-hero"]');
  assert(await hero.getByRole('heading', { level: 1 }).isVisible());
  assert.equal(await hero.locator('img[fetchpriority="high"]').count(), 1);
  assert.equal(await hero.locator('img').getAttribute('loading'), 'eager');
  assert.equal(await page.locator('#vehicle-gallery a[href^="/vehicles/"]').count(), 6);
  assert.equal(await hero.getByRole('link', { name: 'Browse inventory', exact: true }).getAttribute('href'), '/vehicles');
  const promotedVehicle = hero.getByRole('link').filter({ hasText: /Mitsubishi/ }).first();
  await promotedVehicle.click();
  await page.waitForURL('**/vehicles/1');
  await page.goto(baseUrl);
  await page.locator('nav summary').click();
  assert(await page.locator('nav details').getByRole('link', { name: 'Inventory' }).isVisible(), 'native menu works without JavaScript');
  await page.locator('nav summary').click();
  await page.getByRole('button', { name: 'Construction', exact: true }).click();
  await page.waitForURL((url) => url.searchParams.get('category') === 'Construction');
  assert.equal(await page.locator('#vehicle-gallery button[aria-pressed="true"]').innerText(), 'Construction');
 } finally { await context.close(); }
}
async function checkMobileSsr(browser, language) {
 const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, javaScriptEnabled: false });
 try {
  await context.addCookies([{ name: 'big_trading_language', value: language, url: baseUrl }]);
  const page = await context.newPage();
  let detailPhotoPath;
  for (const route of ['/vehicles', '/vehicles/1', '/admin/login']) {
   const response = await page.goto(new URL(route, baseUrl).href);
   assert.equal(response.status(), 200, language + ' ' + route);
   assert.equal(await page.locator('html').getAttribute('lang'), language);
   const heading = page.locator('main h1, main h2').first();
   assert((await heading.innerText()).trim());
   assert(await heading.evaluate((node) => {
    for (let element = node; element; element = element.parentElement) {
     const style = getComputedStyle(element);
     if (style.opacity === '0' || style.visibility === 'hidden') return false;
    }
    return node.getBoundingClientRect().height > 0;
   }), 'SSR heading is visible on ' + route);
   assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'SSR viewport fits on ' + route);
   const priority = page.locator('main img[fetchpriority="high"]');
   if (route.startsWith('/vehicles')) {
    assert.equal(await priority.count(), 1, 'one leading image has priority on ' + route);
    assert.equal(await priority.getAttribute('loading'), 'eager');
    assert(await priority.evaluate((image) => image.getBoundingClientRect().height >= 192), 'cover reserves its space');
    if (route === '/vehicles/1') detailPhotoPath = await priority.evaluate((image) => new URL(image.currentSrc || image.src).pathname);

   }
  }
  return detailPhotoPath;
 } finally { await context.close(); }
}

(async () => {
 const browser = await chromium.launch({headless:true, executablePath:process.env.CHROMIUM_PATH || undefined, args:['--no-sandbox']});
 const page = await browser.newPage();
 const errors=[]; page.on('pageerror', e=>errors.push(e.message));
 const failedAssets = new Set();
 page.on('response', (response) => {
  const url = new URL(response.url());
  if (url.origin === new URL(baseUrl).origin && /^\/(assets|images)\//.test(url.pathname) && response.status() >= 400) {
   failedAssets.add(url.pathname);
  }
 });
 await page.addInitScript(() => {
  if (!localStorage.getItem('big_trading_language')) localStorage.setItem('big_trading_language', 'en');
 });
 const about = await page.request.get(`${baseUrl}/about`);
 assert.equal(about.status(), 200);
 assert.match(await about.text(), /Rikaz Mohamed/);
 const japaneseHome = await page.request.get(baseUrl, { headers: { Cookie: 'big_trading_language=ja' } });
 const japaneseHtml = await japaneseHome.text();
 assert.match(japaneseHtml, /<html lang="ja">/);
 assert.match(japaneseHtml, /<title>BIG TRADING - 高品質な車両・機械輸出<\/title>/);
 await checkScriptlessHome(browser);
 const detailPhotoPath = await checkMobileSsr(browser, 'en');
 await checkMobileSsr(browser, 'ja');
 const vehicle = await page.request.get(`${baseUrl}/vehicles/1`);
 const vehicleHtml = await vehicle.text();
 assert.match(vehicleHtml, /<h1[^>]*>Mitsubishi/);
 assert.match(vehicleHtml, /"unitCode":"KMT"/);
 for (const missing of ['/this-route-does-not-exist', '/vehicles/does-not-exist']) {
  assert.equal((await page.request.get(`${baseUrl}${missing}`)).status(), 404);
 }
 for(const route of ['/','/about','/company-info','/vehicles','/contact','/privacy-policy','/terms-of-service']) {
  await page.goto(baseUrl+route); await page.locator('main h1, main h2').first().waitFor();
  assert(!(await page.locator('main').innerText()).includes('Page Not Found'),route);
 }
 await page.goto(`${baseUrl}/#/about`); await page.waitForURL('**/about');
 await page.getByText('Rikaz Mohamed',{exact:false}).first().waitFor();
 await page.goto(baseUrl);
 await waitForHydration(page);
 const whatsappLinks = await page.locator('a[href^="https://wa.me/"]').evaluateAll(links => links.map(link => link.href));
 assert.equal(whatsappLinks.length, 1, 'the homepage contact band offers WhatsApp without a floating duplicate');
 for (const href of whatsappLinks) assert.match(new URL(href).pathname, /^\/\d+$/);
 const construction = page.getByRole('button', { name: 'Construction', exact: true });
 await construction.evaluate(button => button.scrollIntoView({ block: 'center', behavior: 'instant' }));
 await construction.click();
 await page.waitForURL('**/?category=Construction', { waitUntil: 'commit' });
 await page.waitForFunction(() => {
  const button = document.querySelector('#vehicle-gallery button[aria-pressed="true"]');
  if (button?.textContent.trim() !== 'Construction') return false;
  const { top, bottom } = button.getBoundingClientRect();
  return window.scrollY > 0 && top >= 0 && bottom <= window.innerHeight;
 });
 const mobile = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
 await mobile.goto(baseUrl + '/about');
 assert.equal(await mobile.evaluate(() => getComputedStyle(document.documentElement).scrollBehavior), 'auto');
 await waitForHydration(mobile);
 const menu = mobile.locator('nav summary[aria-label="Open main menu"]');
 await menu.click();
 const closeMenu = mobile.locator('nav summary[aria-label="Close main menu"]');
 await closeMenu.waitFor();
 assert.equal(await closeMenu.getAttribute('aria-expanded'), 'true');
 await mobile.keyboard.press('Escape');
 await menu.waitFor();
 assert.equal(await menu.getAttribute('aria-expanded'), 'false');
 assert.equal(await menu.evaluate(button => button === document.activeElement), true);
 const isDetailPhoto = (url) => url.pathname === detailPhotoPath;
 let releasePhoto;
 const photoGate = new Promise((resolve) => { releasePhoto = resolve; });
 const heldPhotos = [];
 const holdPhoto = (route) => {
  const continuation = photoGate.then(() => route.continue());
  heldPhotos.push(continuation);
  return continuation;
 };
 await mobile.route(isDetailPhoto, holdPhoto);
 try {
  await mobile.goto(baseUrl + '/vehicles/1', { waitUntil: 'domcontentloaded' });
  await waitForHydration(mobile);
  assert((await mobile.locator('main button[aria-label]').filter({ hasText: /^\d+$/ }).count()) > 1, 'thumbnail slots remain visible while the cover loads');
  assert.equal(await mobile.locator('main button img').count(), 0, 'thumbnails do not compete with the initial cover');
 } finally {
  releasePhoto();
  await Promise.all(heldPhotos);
  await mobile.unroute(isDetailPhoto, holdPhoto);
 }
 await mobile.locator('main button img').first().waitFor();
 const enterFullscreen = mobile.getByRole('button', { name: 'Enter fullscreen' });
 await enterFullscreen.click();
 const exitFullscreen = mobile.getByRole('button', { name: 'Exit fullscreen' });
 const overlay = await exitFullscreen.evaluate(button => {
  const rect = button.parentElement.getBoundingClientRect();
  return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
 });
 assert.deepEqual(overlay, { x: 0, y: 0, width: 390, height: 844 });
 await mobile.keyboard.press('Escape');
 await enterFullscreen.waitFor();
 await mobile.close();
 await page.goto(`${baseUrl}/vehicles?category=Excavator`);
 await page.locator('#vehicle-gallery').waitFor();
 await waitForHydration(page);
 await page.getByRole('button',{name:'All Vehicles',exact:true}).click();
 await page.waitForURL('**/vehicles');
 await page.goto(`${baseUrl}/vehicles/1`); await page.locator('main h1').waitFor();
 assert(!(await page.locator('main').innerText()).includes('mph'));
 await page.goto(`${baseUrl}/about`);
 await waitForHydration(page);
 await page.evaluate(() => window.scrollTo({ top: 1000, behavior: 'instant' }));
 assert((await page.evaluate(() => window.scrollY)) > 0);
 await page.locator('nav').getByRole('link',{name:'Contact',exact:true}).click();
 await page.waitForURL('**/contact'); await page.locator('#subject').waitFor();
 await page.waitForFunction(() => window.scrollY === 0);
 await page.getByRole('button', { name: '日本語', exact: true }).click();
 await page.waitForFunction(() => document.documentElement.lang === 'ja');
 await page.reload(); await page.locator('#subject').waitFor();
 assert((await page.locator('#subject').innerText()).includes('件名'));
 await page.goto(`${baseUrl}/privacy-policy`); await page.locator('main h1').waitFor();
 assert(/[\u3040-\u30ff]/.test(await page.locator('main').innerText()));
 assert.deepEqual(errors,[]); assert.deepEqual([...failedAssets],[]); await page.screenshot({path:join(tmpdir(), 'big-japanese.png'),fullPage:true});
 await browser.close(); console.log('PASS: SSR and 404 statuses, direct routes, legacy URL, category filters, metric units, navigation/scroll, Japanese contact/privacy, zero runtime errors');
})().catch(e=>{console.error(e);process.exit(1)});
