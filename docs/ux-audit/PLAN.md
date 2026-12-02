# BIG TRADING UI and UX implementation plan

**Approval gate** — Review this plan and the [audit](AUDIT.md) before implementation. The batches below are proposed work. The storefront and staff application remain at the audited commit during this review.

## Design direction

Make inventory a primary destination. Help buyers recognise the machine, check its facts and send a product-specific enquiry in that order. Use the same hierarchy in both languages. Show concrete company information close to the buying journey. Keep branding, published data and quotation-based selling. Use a single responsive language control per surface and reserve space for mobile enquiry actions. Prefer existing shared components and local photos with verified provenance.

Keep all six brand colours. Reassign colours by role so controls and state indicators meet contrast requirements. The ratios below use the existing sRGB values. Check selected, focus, hover and error states against the actual adjacent backgrounds. [Audit contrast evidence](AUDIT.md#5-visual-design-and-contrast) · [WCAG text contrast](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html) · [WCAG non-text contrast](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html)

| Role | Proposed pairing | Contrast |
| --- | --- | ---: |
| Primary action | White `#FEFEFE` on Byzantine Blue `#3E5AC1` | 6.06:1 |
| Primary action hover | White on Violet Blue `#1844C6` | 7.77:1 |
| Link or focus on a light surface | Byzantine Blue on Ivory `#F7F7EA` | 5.66:1 |
| Footer secondary text | Gray-200 `#E5E7EB` on Violet Blue | 6.33:1 |
| Orange label or link when required | Existing accent-800 `#9B4806` on Ivory | 5.85:1 |
| Orange emphasis with dark text | Secondary-950 `#21242C` on Pumpkin `#F76C09` or Safety Orange `#E77D2E` | 5.25:1 or 5.45:1 |
| Essential field boundary | Secondary-500 `#677590` on gray-50 `#F9FAFB` | 4.44:1 for the 3:1 non-text target |

Define semantic colours and focus outlines in Tailwind or the shared stylesheet. Reuse the current spacing scale with consistent section spacing, card radii and restrained shadows. Use fluid heading sizes, a Japanese system font fallback, locale-appropriate line breaking and natural Japanese text alignment. Give standalone controls at least 44 × 44 px. Retain blue and orange as visual accents and use text or icons for states such as stock and validation.

## Proposed batches

Keep the batches in this order. Use small commits within each batch for distinct concerns. Shared component files are provisional names where a focused extraction proves useful. Application dependencies are unchanged.

### 1. Accessibility and P0 fixes

**Findings** A11Y-01 through A11Y-06, PERF-01, VIS-01, VIS-02, ADMIN-01, ADMIN-02

First make fullscreen a named modal with focus containment, background inertness, Escape, focus return and scroll restoration. Reuse the platform dialog pattern already present in the staff picker. Add landmarks, skip link, route headings and visible, legible language controls. Show primary SSR content at first paint, honour reduced motion in CSS and Framer Motion, and stop continuous decorative motion. Use shared contrast and focus tokens. Give the contact form and inbox programmatic result feedback and improve safe sign-in pending and temporary-error states. Correct measured footer reflow and reserve space for fixed controls without clipping the document. Review both locales across the matrix and repeat keyboard, reduced-motion and response-state checks.

**Expected files**

- `src/routes/__root.tsx`, `src/routes/admin.login.tsx`, `src/components/vehicles/ImageGallery.tsx`
- `src/components/layout/{Navbar,Footer}.tsx`, `src/components/ui/{LanguageSwitcher,FloatingLanguageSwitcher,WhatsAppButton,PageHeader}.tsx`, `src/components/home/{HeroSection,VehicleGallery,FeatureSection,BusinessObjectivesSection,InstagramFeed,CallToAction}.tsx`
- `src/components/vehicles/VehicleCard.tsx`, `src/pages/{HomePage,VehicleDetailPage,AboutPage,CompanyInfoPage,ContactPage,PrivacyPolicyPage,TermsOfServicePage,NotFoundPage,VehiclesPage}.tsx`, `src/components/admin/{AdminWorkspace,EnquiryEditor}.tsx`
- `src/contexts/LanguageContext.tsx`, `src/index.css`, `tailwind.config.js`
- `tests/`

### 2. Inventory and detail conversion

**Findings** FLOW-01, INV-01, INV-02, DET-01 through DET-03, FORM-01, FORM-02

Add Inventory to header/footer and make “Browse equipment and vehicles” the buyer entry point. Name the public inventory independently of the home showcase. Group existing filter options in an inline mobile disclosure with an applied filter, clear action, on-page result summary and recovery links. Keep pagination and browser history. Use shared, scannable stock and facts presentation that handles unknown values. Add a breadcrumb and a single primary product enquiry link with a safe mobile sticky placement. Use semantic facts, better photo controls and a labelled placeholder for missing photos. In contact, keep item context useful through refresh, align field limits and guidance with the existing validator, preserve values on failure and clear all fields consistently on success.

**Expected files**

- `src/components/layout/{Navbar,Footer}.tsx`, `src/components/home/{HeroSection,VehicleGallery}.tsx`, `src/components/vehicles/{VehicleCard,ImageGallery}.tsx`
- `src/pages/{VehiclesPage,VehicleDetailPage,ContactPage}.tsx`, `src/routes/{vehicles.index,contact}.tsx`, `src/components/ui/`
- `src/contexts/LanguageContext.tsx`, `tests/`

### 3. Visual consistency

**Findings** VIS-03, JA-01, the verified-copy portion of TRUST-01

Apply shared action variants, focus, card spacing and typography. Move remaining visible and accessible interface strings and WhatsApp prompts into the shared dictionaries. Keep factual company information reachable from the relevant buyer tasks. Use factual short copy in both locales and leave claims awaiting evidence for the owner decision below.

**Expected files**

- `tailwind.config.js`, `src/index.css`, `src/contexts/LanguageContext.tsx`
- `src/components/layout/`, `src/components/home/`, `src/components/ui/`
- `src/components/about/BilingualAboutContent.tsx`, `src/pages/{AboutPage,ContactPage,VehicleDetailPage}.tsx`, `tests/`

### 4. Performance

**Findings** PERF-02, PERF-03

Replace viewport-effect hero sizing with CSS-reserved space. Keep decorative media out of the critical render path. Use responsive `sizes`, intrinsic dimensions or aspect ratios, high priority for the initial LCP image when applicable, and lazy loading below the fold. Keep the ImageKit URL and fallback contract. Reduce redundant thumbnail bytes where evidence supports it. Defer the social embed behind a stable, labelled surface and manage its loading and error state. Test font loading with the same Lighthouse profile before retaining any font change.

**Expected files**

- `src/components/home/{HeroSection,InstagramFeed,VehicleGallery}.tsx`, `src/components/ui/{VehicleAnimation,MediaImage,CategoryGallery,WideBanner}.tsx`, `src/components/vehicles/{ImageGallery,VehicleCard}.tsx`
- `src/index.css`, `src/styles/instagram-embed.css`, `src/routes/__root.tsx`
- `tests/`

### 5. Polish and final evidence

**Findings** JA-02, responsive and visual follow-through

Check longer Japanese headings and values at all sizes. Localise supported metadata using current route context and keep the canonical URLs. Review focus placement and status copy at the ends of the buyer and staff journeys. Rerun the baseline evidence and produce `after/` and `SUMMARY.md` with finding IDs, screenshot pairs, metrics, deferrals and decisions.

**Expected files**

- `src/routes/`, `src/utils/siteMetadata.ts`, `src/contexts/LanguageContext.tsx`
- `src/index.css`, `tests/`, `docs/ux-audit/`

## Risks and boundaries

- **Catalog and URLs.** Keep publication, stock, ordering and the current query values stable. Count visible results as “on this page” unless a reliable total is already available. An existing category kept in a URL must still work from links or Back. Related-item recommendations and true catalog-wide sorting need a separate data decision. A backlink to the existing inventory is in scope.
- **Contact and staff.** Keep the public enquiry payload, validation and server-side delivery behaviour. Reuse safely available item title data for display and retain an item reference fallback. Preserve staff permissions, rate limits and authentication contracts. A temporary error must not reveal which accounts exist.
- **SSR and overlays.** Render essential content and its space on the server. Apply enhancement after hydration with the same initial markup. Use the established cookie preference for titles and content. Reserve room for sticky UI and test native dialog and disclosure interactions on small, touch and keyboard layouts.
- **Assets and performance.** Preserve product image URLs, gallery order, stored alt text and original uploads. Compare app changes using identical fixtures and throttling. Treat hosted ImageKit and live embed performance as separate measurements. Keep external redirects and third-party scripts out of automated enquiry submissions.

## Product decisions

1. Approve the public hierarchy of **Browse inventory** as the main home action, then product-specific **Send an enquiry** as the main detail action, with WhatsApp available as a direct alternative. The existing Japan-only appraisal path can remain in its own section.
2. Confirm which inspection, warranty, shipping and documentation statements may be published and provide approved photos, example materials or consented testimonials if available. Prior publishing instructions exclude a dealer licence number. Until proof is supplied, use current confirmed company and contact details and flag broad warranty language for review.
3. Decide whether a related-inventory feature, catalog-wide search or sort, or separately indexable language URLs belongs in a later project. These would affect data or URL decisions outside this UI-only scope. The current plan keeps quotation-based pricing, existing category values and shared canonical URLs.

## Verification after each approved batch

- Run `bun run typecheck`, `bun run lint`, `bun run test`, `bun run test:dom`, `bun run build`, and the relevant Playwright smoke tests against the isolated fixture. Compare with the recorded lint and test baseline.
- Extend `bun run test:browser` for inventory filters, no results and Back, opening a machine, fullscreen focus, product enquiry rejection and success, and language switching. Exercise both keyboard-only and touch input. Use a controlled response or a disposable seed for submission.
- Run axe on the audited routes in both locales and repeat manual focus, contrast, reduced-motion and status-message checks. Require zero serious or critical violations. Verify no horizontal scrolling at 320, 375, 768, 1280 and 1920 px, including menus, error states, long Japanese labels and fixed actions.
- Repeat three Lighthouse mobile runs per route with matching build, fixture, throttle, locale and external request policy. Compare medians and report each page's Accessibility, Best Practices, Performance, LCP, CLS and TBT. Require at least 95 Accessibility and Best Practices and no Performance regression, and record any runtime metric the setup cannot measure.
- Recapture the screenshot matrix under `after/` at the same viewport and language settings. Use `SUMMARY.md` for the before/after evidence and unresolved decisions.

Implementation begins after approval of this plan or your edits.
