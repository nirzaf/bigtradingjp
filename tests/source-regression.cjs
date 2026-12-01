const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const read = p => fs.readFileSync(p,'utf8');
const routeFiles = fs.readdirSync('src/routes');
const registeredPaths = routeFiles.flatMap(file => [
 ...read(`src/routes/${file}`).matchAll(/createFileRoute\('([^']+)'\)/g),
]).map(([, path]) => path === '/' ? path : path.replace(/\/$/, ''));
test('real routes and legacy hash compatibility are configured',()=>{
 assert.match(read('vite.config.ts'),/tanstackStart\(\)/);
 assert.match(read('src/client.tsx'),/window\.location\.replace\(/);
 for(const path of ['/vehicles','/vehicles/$vehicleId','/about','/contact','/privacy-policy','/terms-of-service','/company-info']) assert.ok(registeredPaths.includes(path));
 assert.match(read('src/router.tsx'),/scrollRestoration: true/);
});
test('category links carry filters and gallery reads them',()=>{
 assert.doesNotMatch(read('src/data/categories.ts'),/#/);
 assert.match(read('src/components/ui/CategoryGallery.tsx'),/search=\{\{ category: category\.filter \}\}/);
 assert.match(read('src/components/home/VehicleGallery.tsx'),/useSearch\(.*search\.category/);
});
test('contact draft does not report a simulated delivery',()=>{
 const s=read('src/pages/ContactPage.tsx');assert.match(s,/mailto:bigtradingjp@gmail.com/);assert.doesNotMatch(s,/setTimeout/);
});
test('metric units and corrected profile',()=>{
 assert.doesNotMatch(read('src/data/vehicles.ts'),/mph/);
 assert.match(read('src/routes/vehicles.$vehicleId.tsx'),/KMT/);
 assert.match(read('src/components/about/BilingualAboutContent.tsx'),/Rikaz Mohamed/);
 assert.match(read('src/contexts/LanguageContext.tsx'),/498-0801/);
});
test('sitemap routes exist and no fictional language subpaths',()=>{
 for(const match of read('public/sitemap.xml').matchAll(/bigtradingjp.com([^<]*)</g))assert.ok(registeredPaths.includes(match[1]));
 assert.ok(registeredPaths.every(path => !path.startsWith('/ja/')));
});
