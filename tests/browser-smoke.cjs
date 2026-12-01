// Run with Playwright available: node tests/browser-smoke.cjs
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const baseUrl = process.env.SMOKE_BASE_URL || 'http://localhost:5173';

async function waitForHydration(page) {
 await page.waitForFunction(() => {
  const href = document.querySelector('a[aria-label="Chat on WhatsApp"]')?.href;
  return href && new URL(href).searchParams.get('text')?.endsWith(location.href);
 });
}
(async () => {
 const browser = await chromium.launch({headless:true, executablePath:process.env.CHROMIUM_PATH || undefined, args:['--no-sandbox']});
 const page = await browser.newPage();
 const errors=[]; page.on('pageerror', e=>errors.push(e.message));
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
 await page.getByRole('button', { name: 'Switch to Japanese' }).last().click();
 await page.waitForFunction(() => document.documentElement.lang === 'ja');
 await page.reload(); await page.locator('#subject').waitFor();
 assert((await page.locator('#subject').innerText()).includes('件名'));
 await page.goto(`${baseUrl}/privacy-policy`); await page.locator('main h1').waitFor();
 assert(/[\u3040-\u30ff]/.test(await page.locator('main').innerText()));
 assert.deepEqual(errors,[]); await page.screenshot({path:'/tmp/big-japanese.png',fullPage:true});
 await browser.close(); console.log('PASS: SSR and 404 statuses, direct routes, legacy URL, category filters, metric units, navigation/scroll, Japanese contact/privacy, zero runtime errors');
})().catch(e=>{console.error(e);process.exit(1)});
