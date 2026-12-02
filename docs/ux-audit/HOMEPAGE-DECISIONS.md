# BIG TRADING homepage decisions

The homepage follows the approved buyer-first hierarchy. Audit coverage includes FLOW-01, A11Y-02, A11Y-03, A11Y-05, A11Y-06, PERF-01, PERF-02, PERF-03, VIS-01, VIS-03, TRUST-01 and JA-01.

## Content and behavior

- Use “Used machinery and vehicles from Japan” with specific copy on spare parts and exports. The earlier “Heavy Machinery Trading Reimagined” and “Premium Machinery, Exceptional Service” did not identify the offering or next step.
- October 2015, the Mie office and the Kisosaki location come from the company profile and repository business settings. Display the founding year and current company location in the hero and trust strip. Use documented exports and free appraisals as the other trust facts. Omit the historic “1,000+ units yearly” figure because the repository provides no measurement period for that claim. [Company overview](../company-overview.md) · [Business settings](../../src/utils/business.ts) · [Business objectives](../business-objectives-en.md)
- The listing caption opens the first photographed published vehicle, including when the first six cards lack a photo. It uses the original stock status. An existing banner supplies the hero image when the vehicles have no cover. Otherwise the hero keeps the reserved image area with a truck symbol. Banner promos still appear below the seller section.
- The route delivers the first six returned listings and keeps the same homepage props and loader calls. Category cards display their existing names and links because the loader supplies no per-category totals. The showcase label includes previously traded stock because published examples may be sold. Inventory pagination and existing category query values remain available.
- Keep four practical buying steps. The condition step asks buyers to review available machine details and confirm terms. The shipping step asks buyers to confirm documents and routing. This replaces broad assurances with documented trade and export services. [Business objectives in English](../business-objectives-en.md) · [Business objectives in Japanese](../business-objectives-ja.md)
- Remove the homepage's comprehensive warranty, unmatched selection and other unsupported superlatives. The seller section replaces “Highest Payout” and “Any Machines, Any Condition” with descriptions of hard-to-price and non-running machines. Payment wording invites buyers to confirm the available method. The nine topics come from the documented Japan-only purchase process. [Audit evidence](AUDIT.md#9-trust-and-credibility) · [Business objectives](../business-objectives-en.md)
- The hero uses the page's only H1. All subsequent sections use named H2s. The compact trust strip uses a visually hidden H2 and the labels serve as its visible content. The optional promo section keeps the alternating backgrounds by changing the Instagram section's surface when promos exist.
- Use an orange primary action, dark text on orange and the existing blue and green for secondary contact paths. The first screen also has the required small orange eyebrow. The numbered buying steps use round badges and the filter controls use pill shapes. The card body uses the specified 20 px padding.
- WCAG contrast from the unchanged sRGB tokens is 4.93:1 for Navy on Pumpkin, 5.11:1 on Safety Orange, 7.77:1 for White on Violet Blue, 5.29:1 for White on WhatsApp green, 6.03:1 for muted text on Ivory and 5.85:1 for the light-surface orange eyebrow. Secondary-900 on Ivory measures 10.72:1 and Navy on Ivory measures 13.49:1. The two specified body colors meet WCAG AA. Filter chips use the existing secondary-500 border to keep the control outline above 3:1.
- The public header has one language toggle named by its visible target language. The native mobile menu and seller disclosure work without scripts. Query filters submit a standard GET when scripts are disabled. The homepage has one WhatsApp action in its final contact band. Other storefront pages keep a static launcher above the footer. Contact actions and legal links keep their existing destinations.
- The hero serves responsive ImageKit widths at 480, 800 and 1400 px. Bundled photos and the fallback logo have WebP renditions generated from the existing files. The fallback uses the highest available original width for smaller photos. Gallery and category photos load near their sections and retain native lazy loading for scriptless browsers. Favicon settings still allow the configured custom image. [Scripting media query](https://www.w3.org/TR/mediaqueries-5/#scripting)
- The embedded Instagram feed starts within 200 px of its section and shares one script load for a browser visit. The linked profile is available from the initial markup. An unavailable feed keeps the profile link and shows localized status. The audit fixture blocks the third-party script to exercise that path.
- The root links to local Latin WOFF2 renditions of Inter 400–600 and Montserrat 600–700 with font-display swap. This keeps the existing faces and removes the external render-blocking stylesheet. The preconnect points to ImageKit for hosted photos. Both font licenses ship with the assets. Japanese uses the system fallback chain and short phrase breaks in the hero. The homepage can render without Lottie or the shared Framer Motion animation engine. [Google Fonts API](https://developers.google.com/fonts/docs/css2) · [Inter license](../../public/fonts/Inter-OFL.txt) · [Montserrat license](../../public/fonts/Montserrat-OFL.txt)

## New translation keys

The following keys have both English and Japanese entries in the existing dictionary. Product titles, model identifiers, category names, banner text and contact details continue to come from their existing localized data and settings.

### Shared

`home.siteName` · `home.skip`

### Nav

`home.nav.inventory` · `home.nav.label` · `home.nav.open` · `home.nav.close`

### Language

`home.language.english` · `home.language.japanese`

### Hero

`home.hero.eyebrow` · `home.hero.title` · `home.hero.lead` · `home.hero.browse` · `home.hero.quote` · `home.hero.sell`

### Trust

`home.trust.title` · `home.trust.founded` · `home.trust.foundedDetail` · `home.trust.location` · `home.trust.locationDetail` · `home.trust.export` · `home.trust.exportDetail` · `home.trust.appraisal` · `home.trust.appraisalDetail`

### Categories

`home.categories.eyebrow` · `home.categories.title`

### Featured

`home.featured.eyebrow` · `home.featured.title` · `home.featured.all` · `home.featured.filters` · `home.featured.empty` · `home.featured.showAll` · `home.featured.alt` · `home.featured.hours` · `home.featured.hourUnit` · `home.featured.km` · `home.featured.petrol` · `home.featured.hybrid` · `home.featured.electric`

### Process

`home.process.eyebrow` · `home.process.title` · `home.process.choose` · `home.process.chooseDetail` · `home.process.quote` · `home.process.quoteDetail` · `home.process.confirm` · `home.process.confirmDetail` · `home.process.ship` · `home.process.shipDetail`

### Why

`home.why.eyebrow` · `home.why.title` · `home.why.local` · `home.why.localDetail` · `home.why.range` · `home.why.rangeDetail` · `home.why.quote` · `home.why.quoteDetail` · `home.why.export` · `home.why.exportDetail`

### Sellers

`home.sellers.eyebrow` · `home.sellers.title` · `home.sellers.lead` · `home.sellers.cta` · `home.sellers.disclose` · `home.sellers.response` · `home.sellers.responseDetail` · `home.sellers.appraisal` · `home.sellers.appraisalDetail` · `home.sellers.valuation` · `home.sellers.valuationDetail` · `home.sellers.payment` · `home.sellers.paymentDetail` · `home.sellers.collection` · `home.sellers.collectionDetail` · `home.sellers.logos` · `home.sellers.logosDetail` · `home.sellers.documents` · `home.sellers.documentsDetail` · `home.sellers.range` · `home.sellers.rangeDetail` · `home.sellers.condition` · `home.sellers.conditionDetail`

### Promotions

`home.promotions.title`

### Instagram

`home.instagram.eyebrow` · `home.instagram.title` · `home.instagram.detail` · `home.instagram.profile` · `home.instagram.loading` · `home.instagram.unavailable`

### Final

`home.final.eyebrow` · `home.final.title` · `home.final.lead` · `home.final.enquiry` · `home.final.call`

### Whatsapp

`home.whatsapp.label` · `home.whatsapp.message`

### Footer

`home.footer.title` · `home.footer.company` · `home.footer.copyright`
