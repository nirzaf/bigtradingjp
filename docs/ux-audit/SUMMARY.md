# BIG TRADING homepage redesign

The homepage leads with current inventory and a featured listing that opens in one tap. The redesign uses the existing brand palette, published catalog, category URLs and enquiry flow.

| Audit findings | Change |
| --- | --- |
| FLOW-01 | Inventory is available from the header, hero, category cards and showcase. The hero photo and caption link to the featured listing. |
| A11Y-02, VIS-03 | The homepage shares consistent button, card, typography and focus styles. The existing tones provide AA text contrast and identifiable controls. |
| A11Y-03, A11Y-06, VIS-01 | The first tab stop skips to the main landmark. The public header has one visibly named language control, and sections have matching heading labels. The WhatsApp action sits in the final band on home. |
| A11Y-05, PERF-01 | The page is visible with scripts disabled. The mobile menu, category GET filters and seller disclosure use native HTML. Home has no decorative motion loops. |
| PERF-02 | The hero reserves a 4:3 area and prioritizes a responsive cover. Additional photos load near their sections. Original images remain available. Static JS and CSS are precompressed by Nitro. |
| PERF-03 | Local Inter and Montserrat subsets avoid an external render-blocking stylesheet. Instagram loads once near its section and keeps the profile link available. |
| TRUST-01, JA-01 | The home uses documented company and purchase facts. The interface and fallback states have both English and Japanese translations, and the hero uses intentional Japanese phrase breaks. |

## Screenshots

| Width | English | Japanese |
| ---: | --- | --- |
| 375 px | [Before](before/home-en-375.jpg) · [After](after/home-en-375.png) | [Before](before/home-ja-375.jpg) · [After](after/home-ja-375.png) |
| 768 px | [Before](before/home-en-768.jpg) · [After](after/home-en-768.png) | [Before](before/home-ja-768.jpg) · [After](after/home-ja-768.png) |
| 1280 px | [Before](before/home-en-1280.jpg) · [After](after/home-en-1280.png) | [Before](before/home-ja-1280.jpg) · [After](after/home-ja-1280.png) |
| 1920 px | [Before](before/home-en-1920.jpg) · [After](after/home-en-1920.png) | [Before](before/home-ja-1920.jpg) · [After](after/home-ja-1920.png) |

## Verification

Typecheck, source and UI tests, the Node and Vercel builds, and the Chromium browser smoke passed. Lint reported the same 13 Fast Refresh warnings as the audit baseline. The credential-free UI test run skipped the existing disposable Neon group. [Local verification](../platform-runbook.md)

Axe reported zero violations in English and Japanese at 375 and 1280 px. The responsive sweep found no horizontal overflow at 320, 375, 768, 1280 and 1920 px in either language. Visible interactive controls measured at least 44 × 44 px. The first focus moved to the skip link and activated the main landmark. The visit deferred Instagram until scroll and requested its script once. The blocked script exercised the localized fallback without losing the profile link. [Axe reports](evidence/axe-home-after/) · [Responsive evidence](evidence/home-responsive-after.json)

## Mobile Lighthouse

Three cold runs used the audit's loopback fixture, Chromium and Lighthouse mobile throttling settings. The lab excludes live Instagram and analytics requests. The result measures local rendering and transfer. Production traffic and third-party delivery are outside this comparison. [Baseline runs](evidence/lighthouse-baseline.json) · [After runs](evidence/lighthouse-home-after.json)

| Metric | Before | After | Target |
| --- | ---: | ---: | ---: |
| Performance | 61 | 94 | ≥85 |
| Accessibility | 96 | 100 | ≥95 |
| Best Practices | 96 | 96 | ≥95 |
| LCP | 10.34 s | 3.10 s | ≤3.00 s |
| CLS | 0.058 | 0 | ≤0.02 |
| TBT | 221 ms | 0 ms | ≤150 ms |
| Transfer | 1,634 KB | 372 KB | ≤900 KB |

The mobile LCP budget remains 0.10 s above target in the simulated profile. Lighthouse identified the eagerly loaded hero cover as the LCP element in all three runs.

## Final review

At 375 px the only orange button above the fold is Browse inventory. The eyebrow retains the requested small orange accent. Tapping the visible part of the hero photo opens the featured machine or vehicle directly. The native disclosure controls and profile link stay usable with scripts disabled. Motion is static before interaction under the reduced-motion preference. The sections alternate light surfaces before the final navy band, which leads into the footer.

The Japanese hero fits its phrases on separate lines and the cards fit the tested widths in both languages. Company and seller claims are tied to the repository sources. The original warranty promise and unsupported superlatives were removed. Live Instagram playback and delivered ImageKit renditions were outside the isolated fixture checks. [Homepage decisions and translation keys](HOMEPAGE-DECISIONS.md)
