# BIG TRADING UI and UX audit

Baseline `82ebbd4` on `main`, 2 December 2026. The primary journey is from inventory to machine details to an enquiry. The staff review covers sign-in and the enquiry inbox.

## Evidence and coverage

The installed stack matches the main README claims. The site uses TanStack Start and file-based Router routes, React 19.3, TypeScript 6, Vite 8, Tailwind 3.4, Framer Motion, Lottie and Nitro. Bun installed the locked dependencies. The server uses Drizzle with Neon and Better Auth. `MediaImage` uses the ImageKit React SDK for URLs on the ImageKit origin. The language provider syncs the preference to a cookie and local storage. [Package versions](../../package.json) · [Vite configuration](../../vite.config.ts) · [Tailwind palette](../../tailwind.config.js) · [Platform runbook](../platform-runbook.md) · [Language provider](../../src/contexts/LanguageContext.tsx#L1164)

Playwright used the unmodified app on loopback port 5173 with an in-memory PostgreSQL fixture. It used repository photos and catalog text, 27 published fixture items for two pages, six categories and three fictitious enquiries. The two detail samples cover a machine and a car. Public site settings came from repository defaults. The enquiry form response was simulated to exercise success and failure without sending anything. The staff inbox used a session created entirely in the fixture. The capture blocked third-party requests other than Google Fonts. Live catalog content, production sessions, actual buyers, ImageKit delivery and the live Instagram embed were outside this run.

The [before screenshot index](before/README.md) covers 375, 768, 1280 and 1920 CSS pixels in English and Japanese. The browser also checked the HTML routes at 320 px. Each public HTML page and the staff login has axe results at 375 and 1280 px in both languages. The staff inbox has the same supplemental axe coverage. The sitemap was verified as XML and captured as rendered by Chromium. Its text and browser-provided XML viewer are language-neutral.

| Baseline check | Result |
| --- | --- |
| `bun install --frozen-lockfile` and `bunx playwright install chromium` | Passed with Bun 1.4.5 and Node 26.14.0. Playwright selected its Ubuntu fallback build. |
| `bun run typecheck` | Passed. |
| `bun run lint` | Passed with 13 existing React Fast Refresh warnings and zero errors. |
| `bun run test` | 5 passed. |
| `bun run test:dom` | 28 passed. The 12 database-gated tests skipped under the baseline command. |
| `bun run build` | Passed. |
| `bun run test:browser` | Passed against the seeded dev server, including direct routes, 404s, legacy links, filter scroll behaviour, gallery Escape from inside the overlay, and Japanese switching. |

### Automated accessibility baseline

Axe 4.14.1 ran 48 scans. Two serious rules produced 60 reported failures across 40 scans, with zero critical findings. There were 40 contrast reports and 20 visible-label/name mismatch reports. The 402 affected nodes include repeated controls across viewports and languages. The four login scans reported zero violations. Each of the four staff inbox scans reported one moderate missing-heading finding. The settled capture logged no unhandled page errors, hydration warnings or failed same-origin assets. At 768 px the footer overflowed on all 20 public HTML samples. [Layout and capture manifest](evidence/layout-and-capture.json)

Automated scans were supplemented by keyboard, touch, layout and form-state checks. Some image and gradient pairs were inconclusive in axe. Use the reports' `incomplete` entries for manual verification. The project asks for 44 × 44 px touch targets. WCAG 2.2 AA normally requires 24 × 24 CSS px or sufficient spacing under its exceptions. A control below the project target does not automatically fail AA. [Axe results](evidence/axe/) · [WCAG target size](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html)

### Lighthouse mobile baseline

Median of three cold navigations per page against the local production build on port 4173. Lighthouse 13.6 used its mobile preset at 412 × 823, simulated 150 ms RTT, 1,638.4 Kbps throughput and 4× CPU slowdown. English was the default. Third-party analytics and social embeds were blocked, and images came from the local seeded originals. The fixture's standalone server returned 404 for the Vercel Analytics script. The home run also logged the blocked Instagram embed. These console entries contribute to the loopback Best Practices result.

| Route | Performance | Accessibility | Best Practices | FCP | LCP | CLS | TBT | Transfer |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Home | 61 | 96 | 96 | 3.41 s | 10.34 s | 0.058 | 221 ms | 1.63 MB |
| Inventory | 70 | 96 | 96 | 2.79 s | 10.34 s | 0.000 | 40 ms | 3.36 MB |
| Machine detail | 72 | 96 | 96 | 2.38 s | 10.95 s | 0.000 | 48 ms | 4.45 MB |

TBT measures main-thread blocking in the lab. INP needs interaction data and was not measured here. The timings describe a repeatable local scenario with repository images. They do not measure the Vercel or ImageKit production paths. [All nine Lighthouse runs](evidence/lighthouse-baseline.json) · [Web Vitals field and lab guidance](https://web.dev/articles/vitals)

## Findings

### 1. Information architecture and navigation

**FLOW-01 · CONFIRMED · P1 · M** — Desktop and mobile primary navigation offer Home, About and Contact. Inventory is available through categories, listings and footer links, but absent from the primary menu. The home hero sends buyers to a free-appraisal enquiry before it offers an inventory path. The mobile disclosure does support Escape and restores focus to its toggle. TanStack links expose the active page in the observed menu. Preserve those behaviours when adding the inventory entry. [Open mobile menu](before/states/home-menu-en-375.jpg) · [Navbar.tsx, lines 9–13](../../src/components/layout/Navbar.tsx#L9-L13) · [HeroSection.tsx, lines 194–204](../../src/components/home/HeroSection.tsx#L194-L204)

**A11Y-06 · CONFIRMED · P1 · M** — The public layout provides a `main` landmark, with no keyboard skip link before the repeated header. The inventory opens with an `h2` and axe finds no `h1`. The floating chat link sits outside a landmark. The 404 page jumps from `h1` to footer `h3` headings. These are structural orientation issues on a long, repeated page shell. Detail pages supply a vehicle title but no breadcrumb or direct return affordance. [Public layout, lines 65–75](https://github.com/nirzaf/bigtradingjp/blob/82ebbd417e30ec505bf01e8c905404315bd25abb/src/routes/__root.tsx#L65-L75) · [Inventory heading and landmarks scan](evidence/axe/inventory-en-375.json) · [404 heading scan](evidence/axe/not-found-en-375.json) · [Machine detail](before/machine-en-375.jpg)

### 2. Inventory browsing

**INV-01 · CONFIRMED · P1 · M** — `/vehicles` uses the same “Recently Traded Vehicles” heading and example description as the home showcase, even when a card is marked Available. The six category buttons wrap and the active state uses `aria-pressed`, but there is no result summary, applied-filter label for incoming values such as `Truck`, or context-specific clear action beside the result. The empty state tells people to contact the company without a link. The filter changed 24 cards to four on the fixture and survived reload. A separate Japanese touch run opened the same filter, selected a machine and arrived at the item-linked form. Browser Back restored the `Excavator` filter and scroll position within 2 px. Pagination returned three items on page 2 and kept `page=2` in the URL. There is no public sort selector or mobile filter sheet. A simple responsive disclosure can expose the current options without changing the query contract. [Inventory](before/inventory-en-375.jpg) · [Empty category](before/states/inventory-empty-en-375.jpg) · [VehicleGallery.tsx, lines 36–87](../../src/components/home/VehicleGallery.tsx#L36-L87) · [Pagination route](../../src/routes/vehicles.index.tsx#L16-L29)

**INV-02 · CONFIRMED · P1 · M** — Cards expose make/model through the title, year, mileage or hours, fuel and text stock labels. The compact three-column facts wrap awkwardly on narrow screens and the green chat badge suggests a messaging action even though the whole card opens details. Quotation is the established sales flow. The grid offers no consistent quote cue or machine-specific location, which is absent from the public model. Card images reserve height, crop to fit and lazy-load. The grid has no designed transition placeholder for a pending filter. [Inventory in Japanese](before/inventory-ja-375.jpg) · [VehicleCard.tsx, lines 32–76](../../src/components/vehicles/VehicleCard.tsx#L32-L76) · [Public catalog model](../../src/server/catalog.server.ts#L8-L24)

**INV-03 · HYPOTHESIS · P2 · L** — A catalog-wide sort or search by model, year and hours may help repeat buyers. The current loader is category-filtered and paginated, so sorting only the visible page could be misleading. Validate demand and define scope before considering a catalog-wide change. [Public catalog query](../../src/server/catalog.server.ts#L23-L44)

### 3. Vehicle detail

**A11Y-01 · CONFIRMED · P0 · M** — At 375 px, opening fullscreen with Enter exposes an overlay with no dialog role. The next Tab focuses the concealed quotation link. Focus then reaches other links beneath the overlay. Escape closes the overlay with focus inside it, but does not close it after focus escapes. The browser recorded the focus targets during the interaction. [Fullscreen evidence](before/states/gallery-background-focus-en-375.jpg) · [Interaction results](evidence/journeys.json) · [ImageGallery.tsx, lines 39–51](../../src/components/vehicles/ImageGallery.tsx#L39-L51) · [WAI modal dialog pattern](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/)

**DET-01 · CONFIRMED · P1 · M** — The product-specific form link passes the item ID correctly. Its small underlined presentation competes with a prominent WhatsApp button and two more WhatsApp actions lower on the page. The desktop sticky block does not give mobile readers a persistent product enquiry action. Preserve the same `product` query value and contact destinations while distinguishing the primary form from WhatsApp. [Machine detail](before/machine-en-375.jpg) · [VehicleDetailPage.tsx, lines 43–71](../../src/pages/VehicleDetailPage.tsx#L43-L71) · [Additional actions](../../src/pages/VehicleDetailPage.tsx#L183-L215)

**DET-02 · CONFIRMED · P1 · M** — The carousel has arrows, numbered position, thumbnails and a fullscreen image fitted to the viewport. Enter on the next-image button advances the photo. ArrowRight and a simulated horizontal touch swipe did not advance it. There is no magnification control in the image viewer. The 28 × 28 px controls miss the project target. When a fixture had no images, the gallery rendered the company logo as image 1 of 1. The thumbnail's selected state changes visually without a programmatic indication. [Missing-photo state](before/states/machine-no-photos-en-375.jpg) · [ImageGallery.tsx, lines 61–128](../../src/components/vehicles/ImageGallery.tsx#L61-L128)

**DET-03 · CONFIRMED · P1 · M** — On mobile the key facts follow the description and features. Vehicle information uses visual rows of `div`s, and several values are blank on the sparse fixture. Performance specs already use `dl`. Move key facts closer to the gallery and give missing values clear copy without changing their data. No related-item block renders. Whether buyers need recommendations beyond a return-to-inventory path is unverified. [Machine in Japanese](before/machine-ja-375.jpg) · [VehicleDetailPage.tsx, lines 90–180](../../src/pages/VehicleDetailPage.tsx#L90-L180) · [Related items placeholder](../../src/pages/VehicleDetailPage.tsx#L222)

### 4. Enquiry and conversion

**A11Y-04 · CONFIRMED · P0 · M** — From the submit position at 375 px, both success and error messages appeared above the viewport. Focus returned to `body`. Neither message had a live region or status role, leaving the result unannounced and out of view. In the simulated failure the input stayed intact. The simulated success cleared the controlled fields while leaving Country filled. [Rejected response](before/states/contact-rejected-en-375.jpg) · [Accepted response](before/states/contact-accepted-en-375.jpg) · [ContactPage.tsx, lines 42–60 and 155–173](../../src/pages/ContactPage.tsx#L42-L60) · [WCAG status messages](https://www.w3.org/WAI/WCAG22/Understanding/status-messages.html)

**FORM-01 · CONFIRMED · P1 · S** — The button says “Open email draft” in English and 「メールの下書きを開く」 in Japanese. The current form sends a server enquiry, as observed in the browser. A visitor arriving from the machine detail sees “Product reference 4” with no item name. The generic contact block precedes the form in the mobile layout. Keep direct phone, email and WhatsApp access, and bring the enquiry and item context forward. [Contact in Japanese](before/contact-ja-375.jpg) · [Submit dictionary](../../src/contexts/LanguageContext.tsx#L541-L551) · [Product context](../../src/pages/ContactPage.tsx#L175-L181)

**FORM-02 · CONFIRMED · P1 · M** — The form has six visible fields and four are required. Name and email use browser validation, the phone already uses `type="tel"`, and country uses `autocomplete="country-name"`. Name, email and phone omit autocomplete. There is no international phone example or inline format guidance. The client does not expose the server's message-length limits beside the input. A blank submission did focus Name, so retain that useful order while adding field-specific help and validation. [Contact fields](../../src/pages/ContactPage.tsx#L179-L262) · [Existing validator, lines 8–15](../../src/server/enquiries.ts#L8-L15)

### 5. Visual design and contrast

**A11Y-02 · CONFIRMED · P0 · M** — Contrast failures repeat across the site. The values below are sRGB ratios for the named tokens. Axe measured 2.95:1 for literal `#FFFFFF` call-button text on Pumpkin, 2.27:1 for white card-detail text on green-500 and 3.08:1 for muted footer text on Violet Blue. Gradient text and hover/focus pairs require manual sampling. [Inventory scan](evidence/axe/inventory-en-1280.json) · [Footer styles](../../src/components/layout/Footer.tsx#L114-L137) · [WCAG text contrast](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html) · [WCAG non-text contrast](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html)

| Current pairing | Contrast | Required when conveying information |
| --- | ---: | --- |
| White `#FEFEFE` and Pumpkin `#F76C09` | 2.93:1 | 4.5:1 regular text, 3:1 large text |
| Pumpkin and Ivory `#F7F7EA` | 2.74:1 | 4.5:1 regular text, 3:1 large text |
| White and Safety Orange `#E77D2E` | 2.82:1 | 4.5:1 regular text, 3:1 large text |
| Safety Orange and Ivory | 2.64:1 | 4.5:1 regular text, 3:1 large text |
| White and Tailwind green-500 `#22C55E` | 2.26:1 | 4.5:1 regular text |
| Footer gray-400 `#9CA3AF` and Violet Blue `#1844C6` | 3.09:1 | 4.5:1 regular text |
| Contact gray-300 field border and gray-50 panel | 1.41:1 | 3:1 when the boundary identifies the control |

**VIS-01 · CONFIRMED · P1 · M** — At 375 px the menu toggle measures 40 × 40, the Excavators filter is 36 px high, and photo controls are 28 × 28. Round chat and language buttons float over content without a shared reserved area. The footer screenshot shows the chat launcher covering part of the Terms link at 768 px. The mobile menu already shows a visible focus outline. Standardise hit areas and focus styles and check keyboard positions near fixed elements. [Tablet footer](before/states/inventory-footer-tablet-en-768.jpg) · [Mobile menu focus](before/states/home-menu-en-375.jpg) · [Focused controls and bounds](evidence/journeys.json) · [WCAG focus visibility at sticky elements](https://www.w3.org/WAI/WCAG22/Understanding/focus-not-obscured-minimum.html)

**VIS-02 · CONFIRMED · P1 · M** — At a 768 px viewport, the document grew to 781–782 px across the public shell. The footer's email link reaches the overflowing edge. Hiding the footer in a diagnostic browser run restored the width to 768 px. An earlier sweep also captured transient About overflow while its off-edge graphic was moving. The settled mobile and desktop About checks did not reproduce that second case. Scope the fixes to the offending layouts. [Tablet evidence](before/states/inventory-footer-tablet-en-768.jpg) · [Browser geometry](evidence/journeys.json) · [Footer.tsx, lines 12 and 88–106](../../src/components/layout/Footer.tsx#L88-L106) · [AboutPage.tsx, lines 55–69](../../src/pages/AboutPage.tsx#L55-L69)

**VIS-03 · CONFIRMED · P2 · M** — The site uses Inter for body copy and Montserrat for display. Shared button rules coexist with page-specific pills, gradients and shadows, so the same destination can look like a primary, secondary or chat action. Accent colours are repeated as raw hex values in components. There is a decorative `dark:` variant in the hero, but no theme provider or dark-mode control in the audited shell. Consolidate button and spacing rules while retaining the brand's palette and logos. [Base styles](../../src/index.css#L7-L40) · [Tailwind typography](../../tailwind.config.js) · [Hero presentation](../../src/components/home/HeroSection.tsx#L140-L148)

### 6. Motion and performance

**PERF-01 · CONFIRMED · P0 · M** — With JavaScript disabled in the browser, home, inventory and detail all returned HTTP 200 with their content in the DOM. The effective opacity of the hero heading, first inventory card and detail heading was zero because their entrance styles were part of the SSR response. This delays access to primary content on a slow device even when HTML is ready. The ordinary hydrated runs did not show a React hydration mismatch. [Home with scripts disabled](before/states/ssr-hidden-home-en-375.jpg) · [Inventory with scripts disabled](before/states/ssr-hidden-inventory-en-375.jpg) · [Browser opacity measurements](evidence/journeys.json)

**A11Y-05 · CONFIRMED · P0 · M** — Simulating `prefers-reduced-motion: reduce` still produced decorative hero motion, a repeating WhatsApp pulse and smooth scrolling. The hero mounts six autoplay Lottie illustrations with no visible stop or pause control. These are animations of general vehicle types. The machine viewer itself displays photographs and has no product-specific 3D control. The decorative CSS 3D effects and README's gallery claim should not be used as a buying feature. [Reduced-motion browser state](before/states/home-reduced-motion-en-375.jpg) · [HeroSection.tsx, lines 124–158](../../src/components/home/HeroSection.tsx#L124-L158) · [WhatsAppButton.tsx, lines 44–48](../../src/components/ui/WhatsAppButton.tsx#L44-L48) · [Base scroll style](../../src/index.css#L7-L10)

**PERF-02 · CONFIRMED · P1 · M** — The mobile home lab run transferred a roughly 315 KB Lottie player alongside a 421 KB shared application chunk. Lighthouse attributed the 0.058 home CLS to the hero panel. The hero switches illustration dimensions from 110 px to 70 px after checking the viewport in an effect. The inventory's LCP card was lazy-loaded, and the machine's LCP photo transferred about 1.29 MB from the local original. The audited `MediaImage` path generates ImageKit breakpoints for matching CDN URLs, while local sources use the original with no generated `srcset`. Reserve space with CSS and prioritise the actual initial photo. [Lighthouse network and LCP evidence](evidence/lighthouse-baseline.json) · [Hero viewport effect](../../src/components/home/HeroSection.tsx#L17-L34) · [MediaImage.tsx, lines 17–33](../../src/components/ui/MediaImage.tsx#L17-L33)

**PERF-03 · CONFIRMED · P2 · M** — The home mounts an Instagram script when the component runs, and the blocked-script fixture logged the same load error twice on home. CSS imports Google Fonts on the critical path with `display=swap`. The repeatable Lighthouse setup excluded live social requests, so their real visit cost remains unmeasured. Defer the feed or offer a fixed-size click-to-load surface and measure font changes. [InstagramFeed.tsx, lines 22–83](../../src/components/home/InstagramFeed.tsx#L22-L83) · [Font import](../../src/index.css#L1) · [Lighthouse diagnostics](evidence/lighthouse-baseline.json)

### 7. Accessibility

**A11Y-03 · CONFIRMED · P0 · S** — The language button shows “English” or 「日本語」 as its visible label. Its accessible name instead describes the opposite language in English. Axe flagged the visible-label mismatch at desktop width in both language configurations. The mobile menu contains a second switcher and the site also has a floating icon-and-flag switcher. A single consistently placed language control per surface can expose the actual labels and selected state. [Japanese desktop scan](evidence/axe/company-ja-1280.json) · [LanguageSwitcher.tsx, lines 30–61](../../src/components/ui/LanguageSwitcher.tsx#L30-L61) · [WCAG label in name](https://www.w3.org/WAI/WCAG22/Understanding/label-in-name.html)

### 8. Bilingual UX

**JA-01 · CONFIRMED · P1 · M** — The Japanese detail still shows “Ask a Question”. The image arrows, fullscreen labels, generic image captions, global WhatsApp labels and Instagram discovery/error content also contain English strings. Product stock labels already use the dictionaries. Keep original model names and user-entered copy, and translate defined UI text and known spec labels with the existing language provider. [Machine detail in Japanese](before/machine-ja-1280.jpg) · [VehicleDetailPage.tsx, lines 183–214](../../src/pages/VehicleDetailPage.tsx#L183-L214) · [Gallery labels](../../src/components/vehicles/ImageGallery.tsx#L63-L98) · [Instagram heading](../../src/components/home/InstagramFeed.tsx#L93-L100)

**JA-02 · CONFIRMED · P2 · M** — Switching to Japanese updated `<html lang>`, wrote both preferences, survived refresh, and retained Japanese on the next route. The Contact document title stayed English. The detail description used Japanese fixture data, while several route head functions only contain English titles. `pageHead` emits a shared canonical and no `hreflang`. The public units already use `Intl.NumberFormat` and the inbox timestamps use Tokyo-local formatting. The language typography has no deliberate JP font fallback or line-breaking rules. Localise titles and presentation with existing routes. Locale-specific search indexing would require a separate URL decision. [Switching evidence](evidence/journeys.json) · [Contact metadata](../../src/routes/contact.tsx#L10-L13) · [Shared canonical](../../src/utils/siteMetadata.ts#L11-L32) · [Inventory unit formatting](../../src/components/vehicles/VehicleCard.tsx#L17-L22)

### 9. Trust and credibility

**TRUST-01 · CONFIRMED · P1 · M** — The profile already surfaces the registered name, founding date, Mie address and contact methods. The home lead gives more space to generic claims than to concrete buyer steps. One displayed home feature promises a comprehensive warranty. The repository does not establish the terms or which equipment qualifies. Confirm wording and evidence with the owner before adding warranty, inspection, licensing or shipment claims. Existing corporate information can be easier to reach from product details. [Company profile](before/company-en-375.jpg) · [Visible feature copy](../../src/contexts/LanguageContext.tsx#L358-L361) · [Company facts](../../src/components/about/BilingualAboutContent.tsx#L7-L27) · [Historical publishing decisions](../WEBSITE_AUDIT.md)

**TRUST-02 · HYPOTHESIS · P2 · M** — Verified inspection photos, an export process or a consented case study may reduce uncertainty for overseas buyers. The audit saw the current company narrative and contact channels. It did not verify buyer reactions, certification or permission to publish customer material. [About page](before/about-en-1280.jpg) · [Company history](../company-overview.md)

### 10. Staff admin

**ADMIN-01 · CONFIRMED · P1 · S** — The login fits the sampled mobile and desktop widths and has visible labels, password-manager autocomplete and an error alert. The submit label stays “Sign in” or 「ログイン」 while disabled for a pending request. A simulated 429 displayed a generic Japanese error with no wait or retry guidance. The same code handles credential failures. Preserve endpoint, credentials behaviour and safe generic errors while adding pending and temporary-failure feedback. [Japanese login](before/admin-login-ja-375.jpg) · [Simulated throttling](before/states/admin-login-throttled-ja-375.jpg) · [admin.login.tsx, lines 22–55](../../src/routes/admin.login.tsx#L22-L55)

**ADMIN-02 · CONFIRMED · P1 · M** — The inbox uses a responsive list with labelled search, status and assignee filters. On a Japanese fixture the long subject still wrapped. Status, time and assignee are presented as one dense text line, and the empty-search paragraph lacks a live status. Axe also found no level-one heading. Improve scanning and result feedback while preserving field data, permissions, filters, export and detail actions. [Japanese mobile inbox](before/admin-enquiries-ja-375.jpg) · [Empty inbox filter](before/states/inbox-empty-ja-1280.jpg) · [EnquiryEditor.tsx, lines 79–128](../../src/components/admin/EnquiryEditor.tsx#L79-L128)

## Prioritised backlog

| ID | Finding | Evidence | Severity | Effort | Proposed fix |
| --- | --- | --- | --- | --- | --- |
| A11Y-01 | Fullscreen loses keyboard focus | CONFIRMED, gallery keyboard trace | P0 | M | Use a named modal with focus containment, Escape and focus return. |
| A11Y-02 | Text and control contrast | CONFIRMED, axe and sRGB ratios | P0 | M | Remap semantic button, link, border and footer colours. |
| A11Y-03 | Language label names | CONFIRMED, axe | P0 | S | Name each language choice with its visible text. |
| A11Y-04 | Enquiry outcome not announced or visible | CONFIRMED, mocked response states | P0 | M | Provide a live outcome and take users to it when needed. |
| A11Y-05 | Continuous motion ignores user preference | CONFIRMED, reduced-motion browser | P0 | M | Suppress nonessential loops and respect motion preferences. |
| PERF-01 | SSR renders primary content transparent | CONFIRMED, script-disabled browser | P0 | M | Show critical content in the initial HTML presentation. |
| FLOW-01 | Inventory hard to reach | CONFIRMED, menu and hero | P1 | M | Add a primary Inventory entry and buyer-first CTA. |
| INV-01 | Filter, empty and result feedback gaps | CONFIRMED, inventory journeys | P1 | M | Distinguish browse from showcase and show scoped results and recovery actions. |
| INV-02 | Card facts and detail action unclear | CONFIRMED, seeded mobile cards | P1 | M | Prioritise specs, text stock and quotation context. |
| DET-01 | Product enquiry has weak hierarchy | CONFIRMED, detail interactions | P1 | M | Present one primary enquiry action with a safe mobile sticky placement. |
| DET-02 | Photo controls, selection and missing state | CONFIRMED, keyboard and touch | P1 | M | Improve controls, announce photo position and label the missing-photo state. |
| DET-03 | Key facts buried and some blank | CONFIRMED, sparse and full records | P1 | M | Group essential facts into readable semantic rows. |
| FORM-01 | Email-draft label and raw item context | CONFIRMED, observed request and form | P1 | S | Say “Send enquiry” and bring item context forward. |
| FORM-02 | International input guidance missing | CONFIRMED, fields and validator | P1 | M | Add autocomplete, instructions and inline validation. |
| VIS-01 | Small controls and floating overlap | CONFIRMED, CSS pixel and screenshot evidence | P1 | M | Apply 44 px controls and account for sticky elements. |
| VIS-02 | Tablet footer overflows | CONFIRMED, measured 13–14 px | P1 | M | Allow contact wrapping and adapt footer columns at tablet width. |
| A11Y-06 | Page structure and keyboard skip gap | CONFIRMED, markup and axe | P1 | M | Add skip navigation, headings and named landmarks. |
| JA-01 | Untranslated operational text | CONFIRMED, Japanese UI and code | P1 | M | Use existing EN/JA dictionaries. |
| PERF-02 | Local image and hero cost | CONFIRMED, Lighthouse and source | P1 | M | Prioritise critical assets and stabilise responsive sizing. |
| TRUST-01 | Buyer proof displaced by broad claims | CONFIRMED, rendered copy | P1 | M | Surface existing business facts and verify any new assurances. |
| ADMIN-01 | Sign-in pending and retry feedback | CONFIRMED, simulated 429 | P1 | S | Use a bilingual pending state and guidance for temporary failures. |
| ADMIN-02 | Inbox status and empty-state feedback | CONFIRMED, seeded inbox and axe | P1 | M | Improve hierarchy and announce search results. |
| VIS-03 | Inconsistent styles and action hierarchy | CONFIRMED, CSS and screens | P2 | M | Consolidate existing tokens and variants. |
| JA-02 | SEO titles and Japanese typesetting | CONFIRMED, metadata inspection | P2 | M | Localise supported metadata and set language-aware wrapping. |
| PERF-03 | Eager social script and font dependency | CONFIRMED, network and code | P2 | M | Defer social scripts and measure font loading. |
| INV-03 | Demand for catalog-wide sort and search | HYPOTHESIS, buyer benefit untested | P2 | L | Confirm a server-side scope in a separate decision. |
| TRUST-02 | Buyer benefit from more export proof | HYPOTHESIS, evidence and permissions pending | P2 | M | Gather verified materials before publishing. |
