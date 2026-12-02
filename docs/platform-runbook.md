# Platform runbook

## Targets and limits

The project builds for a standalone Node server, Vercel and Cloudflare Workers. Check the selected account's limits and terms before release. Neon holds catalog, authentication, enquiry and media metadata. ImageKit holds the image files. [Vercel Functions limits](https://vercel.com/docs/functions/limitations) · [Cloudflare Workers limits](https://developers.cloudflare.com/workers/platform/limits/) · [Neon pricing](https://neon.com/pricing) · [ImageKit plans](https://imagekit.io/plans)

ImageKit delivery URLs are public CDN URLs, including images attached to draft products. Staff can select existing images. Administrators can upload, replace, delete and reconcile media. Quotation remains the public pricing flow. Internal pricing, featured and previously traded flags retain their existing data and behavior.

## Migrations and backup

Migrations `0000` through `0003` establish the original platform, media sources and shared authentication limits. Apply the forward migrations in order.

| Migration | Change |
| --- | --- |
| `0004_admin_safety.sql` | Editable-record revisions, media deletion intent, recoverable upload tickets |
| `0005_enquiry_retry_window.sql` | Nullable enquiry payload digest and index for the ten-minute retry window |
| `0006_listing_indexes_and_integrity.sql` | Two measured listing indexes, checks on product numbers, price/currency and user roles, and explicit conversion of null ban flags to false |

Use a dedicated, direct Neon connection for migrations and scripts. Use the environment's pooled URL for application queries. Record the source branch and migration state and take a recoverable backup of the database and provider metadata. Check both a blank database and an upgrade copy with historical rows. Compare product IDs, gallery positions and alt fields, alias mappings, content and enquiries before and after.

Before applying `0006`, run the following read-only preflight on the proposed target. Resolve violations through an explicitly reviewed data repair before attempting the migration. The checks are validated when added, so invalid historical data causes an atomic migration failure.

```sql
select id, reference
from products
where mileage_km < 0 or operating_hours < 0 or price_minor < 0
   or (price_minor is null) <> (currency is null);

select id, role from "user" where role not in ('admin', 'staff');
select count(*) from "user" where banned is null;

select id, reference
from products
where case when jsonb_typeof(specifications) = 'object'
  then (select count(*) from jsonb_object_keys(specifications)) > 100
  else true end;
```

Retain existing oversized specifications for review. The editor displays them and rejects an invalid save with a field error. Back up and reconcile external images independently. A database restore or application rollback cannot restore an ImageKit file that was deleted. If an index causes regressions, remove it with a reviewed corrective migration. Keep the historical migration journal intact.

## Imports and administration

For an isolated target set `BTJ_TARGET_ENV=isolated`, `BTJ_ISOLATED_DB`, and `BTJ_ISOLATED_ENDPOINT` to the database name and direct Neon endpoint ID you verified independently. For an authorized production operation set `BTJ_TARGET_ENV=production`, `BTJ_DATABASE_NAME` and `BTJ_DATABASE_HOST` to the verified database name and full direct hostname. Scripts require `DATABASE_URL_DIRECT` and check the target identity before use.

1. Run `bun --no-env-file --env-file=<isolated-file> run db:migrate` before importing. Keep passwords and connection URLs in ignored environment files or secret storage.
2. Run `db:import` for the repository catalog. Review inserted, skipped, changed and conflicting references. The importer preserves existing gallery rows and staff edits. The guarded legacy translation update applies only while the original description remains untouched.
3. Run `BTJ_IMAGE_IMPORT_MODE=report` with `db:import-images` for a read-only reconciliation summary. The script checks exact hashed paths when a test ImageKit account is configured. Without provider credentials it still reports database mappings and counts groups awaiting provider verification.
4. Run `db:import-images` in apply mode only on the verified target. Use a dedicated provider account and `BTJ_IMAGEKIT_REPOSITORY_FOLDER` under `/bigtradingjp-test/` for an isolated import. The script reconciles the same hash path on retry, retains existing aliases, and reports unresolved groups for review. The repository originals continue to work at their original paths.
5. Bootstrap the first administrator with `ADMIN_NAME`, `ADMIN_EMAIL` and a password on stdin through `db:admin`. Use a dedicated `.test` address in isolation. An existing active administrator or email collision stops provisioning. Use the portal for later accounts.

Inventory CSV accepts strict UTF-8 with an optional BOM, up to 200,000 bytes and 100 data rows. Download the eight-header template in Products. The preview checks references and asks for explicit draft conversion of rows marked published because the CSV has no gallery columns. Use the filtered export for up to 1,000 rows and narrow the filter if the portal reports the limit. The BOM and spreadsheet formula protection are intended for spreadsheet interchange. Use the Neon backup for exact recovery.

## Media recovery

The upload endpoint accepts nonempty JPEG, PNG and WebP with matching byte signatures. The default file limit is 5 MiB. `IMAGEKIT_MAX_UPLOAD_BYTES` can lower it or set it up to 25 MiB. The Vercel build advertises at most 4,400,000 file bytes and budgets 32,768 bytes for multipart overhead against the documented 4.5 MB ingress limit. Confirm actual ingress and account limits on an isolated deployment. Verify hosted delivery and transformations separately on the dedicated ImageKit account. The SDK recovery lookup scopes the filename search to the upload folder and verifies the exact returned path and file ID. [ImageKit asset lookup](https://imagekit.io/docs/api-reference/digital-asset-management-dam/list-and-search-assets) · [Vercel request size](https://vercel.com/docs/functions/limitations) · [ImageKit upload API](https://imagekit.io/docs/api-reference/upload-file/upload-file)

- Upload authorization lasts five minutes. The queue runs up to three transfers, accepts up to ten selected files at a time and keeps at most twenty unresolved tickets per administrator. The ticket identifies one logical asset and a deterministic provider path. A retry uses the same file bytes and ticket.
- Open **Media Library → Upload recovery** for a pending provider result. An administrator can check an expired lease or a reconciliation request. The original administrator can resume an absent provider result with the same file. A verified asset is registered once. Completed ticket state is retained for at least 24 hours, and an owned active asset can subsequently be found through its upload audit. Unresolved provider intents are retained for reconciliation.
- **Usage** shows the affected records before a global replacement. Review the usage again if it changes before confirmation. The old asset stays in the library. Resolve conflicting gallery associations in the product editor. The first gallery position is the cover.
- **Pending deletion** shows removals whose provider or database finalization needs recovery. Use **Retry deletion** on an unreferenced asset. Imported originals and current links are protected. A missing provider file counts as already removed, and the database audit identifies completed retries. A pending asset remains unavailable for new associations.

## Local verification and release gates

1. On Node 26.x and Bun 1.4.5 run `bun install --frozen-lockfile`, `bun run typecheck`, `bun run lint`, `bun run test`, `bun run test:dom` and `bun run build`. Run these checks without environment credentials. Declare isolated credentials only in the local integration environment.
2. Use a disposable Neon branch with dedicated test credentials. Start the dev server with its ignored env file, then run `bun run test:browser` with `SMOKE_BASE_URL` set to the loopback URL. Repeat against `bun run start` with `HOST=localhost`, a different port, and `BETTER_AUTH_URL` matching that origin.
3. To run `test:platform`, set `BTJ_ISOLATED_DB` to a verified disposable database with a `btj_review_` prefix, `BTJ_ISOLATED_ENDPOINT`, `ADMIN_EMAIL`, `BTJ_TEST_PASSWORD`, and `SMOKE_BASE_URL`. Use a loopback server and omit `IMAGEKIT_PRIVATE_KEY`. Run `db:import` in the disposable database and seed a synthetic `fixture-product` with reference `older-fixture`, two ordered local image fixtures, and a third asset with ID `fixture-media-2`. Use local `/images/logo.png` URLs with a distinct fixture query for each media row. The smoke test checks environment identity before mutations, restores the fixture gallery and removes the test staff account and enquiries.
4. For the mocked-provider database suite, use the isolated upgrade fixture as documented in `tests/admin-server.test.ts`. Include invisible classifications, a protected media alias, an inactive assignee and records beyond the first lookup page. Include generated inventory and note fixtures to exercise the optional scale assertions. The provider mocks exercise lifecycle failure recovery. Verify real uploads only with a dedicated ImageKit account and test namespace.
5. Run `NITRO_PRESET=vercel bun run build` and inspect the generated server function and static assets. Run `bun run build:cloudflare` and `bunx --no-install wrangler deploy --dry-run` with the installed toolchain and generated Wrangler config. Check browser assets for server-only dependencies and secret references.
6. Before an authorized release, verify HTTPS, host-only secure session cookies and session refresh/revocation on each target. Verify trusted client-address forwarding, multi-instance rate controls, oversized upload behavior, and public response/CDN freshness for publish, archive, media, content and language changes. Keep the existing email limit and honeypot for enquiries until trusted client addresses are proven. The sitemap retains its five-minute cache and its existing 5,000-entry product cap.

The production staff portal normally opens at [admin.bigtradingjp.com](https://admin.bigtradingjp.com/). If a local resolver cannot find that hostname, staff can sign in at [www.bigtradingjp.com/admin](https://www.bigtradingjp.com/admin). Each hostname has its own session cookie.

## Query measurements

Isolated Neon fixtures contained 1,057 products, 3,746 media rows, 131 enquiries, 132 users, 131 content keys and 522 notes for one enquiry. `EXPLAIN (ANALYZE, BUFFERS)` measured the first 26 rows with the portal's sort using five warm samples per query. The temporary candidates were rolled back after measurement.

| First page | Before | With candidate | Decision |
| --- | --- | --- | --- |
| Inventory summary | 0.508 ms, 40 shared blocks | 0.078 ms, 22 shared blocks | Add `(updated_at DESC, id)` |
| Active media | 1.631 ms, 119 shared blocks | 0.058 ms, 3 shared blocks | Add `(created_at DESC, id DESC)` |
| Enquiries | 0.108 ms, 4 shared blocks | 0.058 ms, 15 shared blocks | Keep the existing indexes |

These measurements cover SQL on the disposable database. Hosted pool reuse, root-loader overhead and CDN freshness need isolated runtime measurements before changes to caching or connection lifecycle.

### Local performance review from `86ff8710`

The loopback Node builds used the same disposable Neon fixtures for both versions. Each row below alternates versions over ten requests per client mode. A fresh client uses a new HTTP context. A reused client keeps its connection across the samples. The app and Neon compute were already running. Timings include the full response body, and byte counts are uncompressed. Database counts include the session lookup on the dashboard. The reported p95 is the slowest of ten samples.

| Request | SQL statements before → after | Response bytes before → after | Fresh p50 / p95 in ms before → after | Reused p50 / p95 in ms before → after |
| --- | ---: | ---: | ---: | ---: |
| Staff login HTML | 3 → 1 | 30,303 → 5,941 | 105.8 / 207.7 → 100.5 / 303.2 | 100.8 / 102.3 → 99.3 / 101.9 |
| Dashboard JSON | 7 → 4 | 1,019 → 1,019 | 974.7 / 1,257.8 → 687.6 / 990.6 | 978.0 / 2,055.0 → 714.5 / 1,570.8 |
| Home HTML | 7 → 6 | 322,718 → 310,329 | 216.2 / 417.8 → 138.5 / 324.0 | 210.4 / 392.5 → 115.2 / 307.2 |
| Inventory HTML | 5 → 4 | 125,654 → 119,090 | 204.6 / 260.0 → 114.6 / 130.1 | 201.0 / 204.3 → 105.9 / 108.2 |
| Machine detail HTML | 5 → 5 | 62,299 → 62,114 | 202.7 / 294.5 → 214.2 / 288.8 | 198.9 / 205.9 → 197.7 / 203.0 |

`EXPLAIN (ANALYZE, BUFFERS)` on the same fixture showed that the combined dashboard aggregates returned identical counts and recent enquiries. Dashboard SQL dropped from five statements to two. Five warm plan samples showed about 0.74 → 1.04 ms of database execution time across the statements. Ten fresh single-connection pools showed 754.7 / 821.7 → 476.9 / 522.5 ms end to end for the dashboard query group.

Ten paired Chromium sessions at 390 × 844 used the same isolated administrator and product. On revisits, the cached page appeared first with row controls disabled until revalidation completed. Two occupied reference suggestions were seeded temporarily and removed afterward.

| Mobile action | p50 / p95 in ms before → after |
| --- | ---: |
| Open inventory in a fresh browser context | 1,662.2 / 1,846.0 → 1,499.9 / 1,768.9 |
| Revisit inventory until rows appear | 1,320.6 / 1,323.0 → 317.2 / 822.4 |
| Revisit inventory until actions enable | 1,322.2 / 1,324.9 → 927.0 / 1,145.0 |
| Open duplication form with two collisions | 2,824.7 / 2,832.1 → 1,331.7 / 1,828.1 |

Duplication used four → two API calls and 1,878 → 1,858 response bytes. The reference suggestion uses one lookup, and the save still handles a concurrent `DUPLICATE_REFERENCE`. The workspace holds up to 32 inventory responses for 30 seconds and caches classification, media and staff lookups for five minutes. These caches are in memory and scoped to the current workspace. Affected resources invalidate on writes. Session recovery, logout and changes to the active user or role clear the workspace data.

Three cold Lighthouse mobile runs per page used the same local storefront fixture and simulated slow network. On the performance candidate before the homepage redesign, median LCP moved from 10.61 to 3.40 s on Home and from 10.94 to 8.95 s on Inventory. Detail with the large local originals moved from 10.98 to 12.23 s despite the new priority hint and deferred thumbnails. After the homepage release added bundled WebP renditions and static compression, the local detail implementation reused the smaller covers while preserving the full photo in fullscreen. The detail retest measured 3.75 s median LCP and 2.62 MB transferred, down from 4.45 MB on the original baseline. The homepage release has its own three-run evidence. [Homepage Lighthouse evidence](ux-audit/evidence/lighthouse-home-after.json)

Typecheck, the source suite, lint and the Node build passed. Lint retained 13 Fast Refresh warnings from the baseline. The disposable Neon DOM suite passed all 47 tests, including projection parity, dashboard counts and duplicate collisions. The isolated platform smoke passed sign-in, staff authorization, mobile editing, stale inventory controls, preview and gallery restoration. The combined local working tree also passed typecheck, the browser smoke and the credential-free unit run. Hosted ImageKit delivery and production Web Vitals are outside the local comparison.

## Local audit review

The audit started from `main@3f69e588821a74807f34aff6300a2fa8f414469e`. The initial frozen install, typecheck, lint, source tests, DOM tests and build passed. Lint reported 13 Fast Refresh warnings. The new red checks reproduced unsafe banner input and missing revision enforcement on the pinned version. The standalone Node runtime also reproduced a forwarded-header sign-in rate-limit bypass and executable product JSON-LD markup. Targeted local retests confirmed the fixes. The standalone sign-in limiter now uses Better Auth's shared per-path bucket when the runtime has no trusted client-address source.

| Directive steps and findings | Status | Local result or remaining verification |
| --- | --- | --- |
| Mobile thumbnails and filter scroll | Already fixed | Both were present on the pinned baseline. The summary projection retained thumbnails, and the public browser smoke covered filter scroll after the server-side change. |
| 1–3. API errors, lookup and revision safety (`UX-08`, `UX-25`, `SEC-06`, `UX-26`, `BUG-21`, `BUG-01`, `BUG-07`, `BUG-08`, `BUG-19`, `BUG-02`, `BUG-04`, `UX-24`, `BUG-10`, `BUG-11`) | Complete | Typed no-store errors, independent associations and conditional writes. Isolated tests cover older references, inactive assignment, stale product and bulk writes, and simultaneous administrator changes. |
| 4. Editing and submission (`BUG-05`, `UX-25`, `UX-27`, `BUG-16`) | Partial | The workspace guards drafts and pending operations. The full navigation and session recovery matrix across product, enquiry, record and user forms needs further browser coverage. |
| 5–6. Media references and recovery (`BUG-03`, `UX-13`, `SEC-07`, `BUG-12`, `BUG-13`, `SEC-04`, `UX-14`, `UX-15`) | Partial | Isolated database and provider-mock coverage exercises replacement fingerprints, alias and localized alt preservation, provider/DB failure recovery, upload cancellation and malformed bodies. [Needs Runtime Verification] Live writes and CDN delivery require a dedicated ImageKit account and namespace. |
| 7. Auth, abuse and SSR (`SEC-01`, `SEC-02`, `SEC-03`, `SEC-05`, `SEC-08`, `SEC-09`) | Partial | Local Node login, revocation, loopback cookie properties, cross-instance rate limiting and JSON-LD are covered. [Needs Runtime Verification] Secure cookies, forwarded-address trust and hosted rate controls require isolated host runtimes. The secondary enquiry address limit is blocked on proving that trust. |
| 8. Publication and preview (`UX-05`, `BUG-17`, `UX-07`, `BUG-22`) | Complete | Publication gate and preview rendering exercised locally, with draft visibility checks, CSV draft conversion and restored gallery order. |
| 9–10. Record discovery and inventory (`BUG-06`, `BUG-07`, `BUG-08`, `BUG-09`, `UX-03`, `UX-16`, `UX-18`, `UX-23`, `UX-01`, `BUG-14`, `BUG-16`, `UX-02`, `UX-04`, `UX-06`) | Partial | Bounded listings, scoped selections, summaries, typed product editing and decimal conversions are implemented. The complete operator walkthrough at both viewports and in both languages needs additional coverage. |
| 11. Photo workflows (`UX-09`, `UX-10`, `UX-13`, `UX-11`, `UX-12`, `UX-14`, `UX-15`) | Partial | Shared picker, ordered gallery, bounded queue and recovery UI are implemented. [Needs Runtime Verification] End-to-end upload and gallery attachment need isolated ImageKit delivery and writes. |
| 12. Enquiry, CSV and site operations (`BUG-18`, `BUG-19`, `UX-16`, `UX-17`, `UX-19`, `UX-20`, `UX-21`, `UX-22`) | Partial | Isolated browser and database tests cover enquiry retries, old assignments, activity paging, CSV and conflict rollback. Content, company settings and banners have local editor support. [Needs Runtime Verification] Hosted publish and loader/CDN freshness remain open. |
| 13. Storefront parity (`BUG-14`, `BUG-15`, `BUG-20`, `UX-28`) | Complete | Public SSR, gallery behavior, filters and category link context are exercised on loopback. Hosted nonpublic and CDN behaviors are part of the release gates. |
| 14. Measured scaling and integrity (`PERF-01` through `PERF-08`) | Partial | Two indexes are justified by isolated plans. Fresh and upgrade migrations passed. [Needs Runtime Verification] Production constraint preflight, hosted pool reuse and root-loader latency require target access. The current sitemap remained below the paging threshold. |
| 15. Operational scripts (`BUG-13`, `PERF-05`, `SEC-06`) | Partial | Target guards, repeated isolated catalog import and read-only image reconciliation report are covered. [Needs Runtime Verification] The ImageKit import apply and retry path requires a dedicated provider namespace. |
| 16. Component extraction (`PERF-03`, `UX-22`, `UX-28`) | Complete | Editors are extracted. The release uses the manual verification commands in this runbook. |

### Verification results

| Commands | Result on Node 26.13.1 and Bun 1.4.5 |
| --- | --- |
| `bun install --frozen-lockfile`, `bun run typecheck`, `bun run lint` | Passed. The lockfile stayed unchanged. Lint retained the baseline 13 Fast Refresh warnings. |
| `bun run test`, `bun run test:dom` | Five source tests passed. The default DOM/unit run passed 23 tests and skipped 12 that require an isolated database. With disposable Neon configured, all 35 tests passed. |
| `bun run build`, `NITRO_PRESET=vercel bun run build`, `bun run build:cloudflare`, `bunx --no-install wrangler deploy --dry-run` | Passed. The client scans covered 30 JavaScript files per target and found no server or credential markers from the checked set. Wrangler reported a 973.79 KiB compressed upload for the dry run. |
| `bun run test:browser`, `bun run test:platform` | The public smoke passed against both loopback dev and built servers. The authenticated smoke passed against the built server, covering anonymous and staff boundaries, mobile EN/JA edits, desktop width, scoped selections, simulated session recovery, real stale writes, gallery restore and enquiry deduplication. |
| `bun run db:generate`, isolated `bun run db:migrate` | `0004`–`0006` applied on fresh and upgrade targets. Legacy upgrade fingerprints matched. The final schema generated no additional migration, and the isolated planner used both listing indexes. |
| Isolated `db:import`, `BTJ_IMAGE_IMPORT_MODE=report` with `db:import-images`, and `db:admin` guards | The first catalog import inserted six items and its rerun skipped all six. The read-only image report found 107 paths in 94 groups awaiting provider verification. Provisioning refused an occupied email, an existing administrator, and a missing direct connection. |
| `git diff --check` and protected-path review | Passed. The historical migrations, catalog originals, generated route tree, package versions and hosting configuration were unchanged. |

The browser run verifies a representative product workflow. The acceptance matrix still needs the complete bilingual product, enquiry, content, settings and user walkthrough, including real provider transfers. Hosted cookies, proxy trust, CDN freshness and ingress checks require authorized isolated Vercel and Cloudflare environments. Production data preflight remains a release step.

### Changed paths

```text
README.md
docs/platform-runbook.md
drizzle/0004_admin_safety.sql
drizzle/0005_enquiry_retry_window.sql
drizzle/0006_listing_indexes_and_integrity.sql
drizzle/meta/0004_snapshot.json
drizzle/meta/0005_snapshot.json
drizzle/meta/0006_snapshot.json
drizzle/meta/_journal.json
scripts/import-catalog.ts
scripts/import-imagekit.ts
scripts/provision-admin.ts
src/components/admin/AdminEditorControls.tsx
src/components/admin/AdminWorkspace.tsx
src/components/admin/AssetPicker.tsx
src/components/admin/EnquiryEditor.tsx
src/components/admin/MediaLibrary.tsx
src/components/admin/ProductEditor.tsx
src/components/admin/ProductForm.tsx
src/components/admin/RecordEditor.tsx
src/components/admin/UserEditor.tsx
src/components/admin/adminApi.ts
src/components/admin/adminEditing.ts
src/components/admin/useAdminUploads.ts
src/components/home/VehicleGallery.tsx
src/components/ui/MediaImage.tsx
src/components/vehicles/ImageGallery.tsx
src/components/vehicles/VehicleCard.tsx
src/contexts/LanguageContext.tsx
src/db/database.server.ts
src/db/schema.ts
src/pages/HomePage.tsx
src/pages/VehicleDetailPage.tsx
src/routes/admin.index.tsx
src/routes/admin.products.preview.$productId.tsx
src/routes/api.auth.$.ts
src/routes/index.tsx
src/routes/vehicles.$vehicleId.tsx
src/server/admin-http.server.ts
src/server/admin.server.ts
src/server/auth.server.ts
src/server/catalog.server.ts
src/server/enquiries.ts
src/server/imagekit.server.ts
src/server/media-operations.server.ts
src/server/media.server.ts
src/types/admin.ts
src/utils/business.ts
src/utils/inventoryCsv.ts
src/utils/siteMetadata.ts
tests/admin-server.test.ts
tests/admin.test.tsx
tests/dom-setup.ts
tests/inventoryCsv.test.ts
tests/platform-smoke.cjs
vitest.config.ts
```
