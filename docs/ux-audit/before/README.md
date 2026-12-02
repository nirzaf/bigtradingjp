# Before screenshots

Captured at commit `82ebbd4` with Chromium 159 and local fixture data. Browse each language and width below. The HTML captures are full-page JPEGs. The XML sitemap uses the browser viewer. Product and inbox entries are seeded examples.

| Screen | Route | English | Japanese |
| --- | --- | --- | --- |
| Home | `/` | [375](home-en-375.jpg) · [768](home-en-768.jpg) · [1280](home-en-1280.jpg) · [1920](home-en-1920.jpg) | [375](home-ja-375.jpg) · [768](home-ja-768.jpg) · [1280](home-ja-1280.jpg) · [1920](home-ja-1920.jpg) |
| Inventory | `/vehicles` | [375](inventory-en-375.jpg) · [768](inventory-en-768.jpg) · [1280](inventory-en-1280.jpg) · [1920](inventory-en-1920.jpg) | [375](inventory-ja-375.jpg) · [768](inventory-ja-768.jpg) · [1280](inventory-ja-1280.jpg) · [1920](inventory-ja-1920.jpg) |
| Machine detail | `/vehicles/4` | [375](machine-en-375.jpg) · [768](machine-en-768.jpg) · [1280](machine-en-1280.jpg) · [1920](machine-en-1920.jpg) | [375](machine-ja-375.jpg) · [768](machine-ja-768.jpg) · [1280](machine-ja-1280.jpg) · [1920](machine-ja-1920.jpg) |
| Car detail | `/vehicles/1` | [375](car-en-375.jpg) · [768](car-en-768.jpg) · [1280](car-en-1280.jpg) · [1920](car-en-1920.jpg) | [375](car-ja-375.jpg) · [768](car-ja-768.jpg) · [1280](car-ja-1280.jpg) · [1920](car-ja-1920.jpg) |
| About | `/about` | [375](about-en-375.jpg) · [768](about-en-768.jpg) · [1280](about-en-1280.jpg) · [1920](about-en-1920.jpg) | [375](about-ja-375.jpg) · [768](about-ja-768.jpg) · [1280](about-ja-1280.jpg) · [1920](about-ja-1920.jpg) |
| Company information | `/company-info` | [375](company-en-375.jpg) · [768](company-en-768.jpg) · [1280](company-en-1280.jpg) · [1920](company-en-1920.jpg) | [375](company-ja-375.jpg) · [768](company-ja-768.jpg) · [1280](company-ja-1280.jpg) · [1920](company-ja-1920.jpg) |
| Contact | `/contact` | [375](contact-en-375.jpg) · [768](contact-en-768.jpg) · [1280](contact-en-1280.jpg) · [1920](contact-en-1920.jpg) | [375](contact-ja-375.jpg) · [768](contact-ja-768.jpg) · [1280](contact-ja-1280.jpg) · [1920](contact-ja-1920.jpg) |
| Privacy policy | `/privacy-policy` | [375](privacy-en-375.jpg) · [768](privacy-en-768.jpg) · [1280](privacy-en-1280.jpg) · [1920](privacy-en-1920.jpg) | [375](privacy-ja-375.jpg) · [768](privacy-ja-768.jpg) · [1280](privacy-ja-1280.jpg) · [1920](privacy-ja-1920.jpg) |
| Terms of service | `/terms-of-service` | [375](terms-en-375.jpg) · [768](terms-en-768.jpg) · [1280](terms-en-1280.jpg) · [1920](terms-en-1920.jpg) | [375](terms-ja-375.jpg) · [768](terms-ja-768.jpg) · [1280](terms-ja-1280.jpg) · [1920](terms-ja-1920.jpg) |
| Staff login | `/admin/login` | [375](admin-login-en-375.jpg) · [768](admin-login-en-768.jpg) · [1280](admin-login-en-1280.jpg) · [1920](admin-login-en-1920.jpg) | [375](admin-login-ja-375.jpg) · [768](admin-login-ja-768.jpg) · [1280](admin-login-ja-1280.jpg) · [1920](admin-login-ja-1920.jpg) |
| Not found | `/ux-audit-missing-page` | [375](not-found-en-375.jpg) · [768](not-found-en-768.jpg) · [1280](not-found-en-1280.jpg) · [1920](not-found-en-1920.jpg) | [375](not-found-ja-375.jpg) · [768](not-found-ja-768.jpg) · [1280](not-found-ja-1280.jpg) · [1920](not-found-ja-1920.jpg) |
| XML sitemap | `/sitemap.xml` | [375](sitemap-en-375.jpg) · [768](sitemap-en-768.jpg) · [1280](sitemap-en-1280.jpg) · [1920](sitemap-en-1920.jpg) | [375](sitemap-ja-375.jpg) · [768](sitemap-ja-768.jpg) · [1280](sitemap-ja-1280.jpg) · [1920](sitemap-ja-1920.jpg) |
| Staff enquiry inbox | `/admin?section=enquiries` | [375](admin-enquiries-en-375.jpg) · [1280](admin-enquiries-en-1280.jpg) | [375](admin-enquiries-ja-375.jpg) · [1280](admin-enquiries-ja-1280.jpg) |

The desktop and tablet widths use 768 × 1024, 1280 × 900 and 1920 × 1080 viewports. The mobile capture uses 375 × 844. The 320 × 800 pass checked layout and saved the transient About case below. The viewport widths stay fixed during assessment. Some full-page files include overflow pixels. [Layout manifest](../evidence/layout-and-capture.json)

## Interaction and layout evidence

- [Mobile menu and focused toggle](states/home-menu-en-375.jpg)
- [Empty inventory category](states/inventory-empty-en-375.jpg)
- [768 px footer and clipped contact link](states/inventory-footer-tablet-en-768.jpg)
- [Fullscreen with keyboard focus behind the overlay](states/gallery-background-focus-en-375.jpg)
- [Detail with no photos](states/machine-no-photos-en-375.jpg)
- [Enquiry rejected with entered data retained](states/contact-rejected-en-375.jpg)
- [Enquiry accepted after a simulated server response](states/contact-accepted-en-375.jpg)
- [Japanese staff login after a simulated rate limit](states/admin-login-throttled-ja-375.jpg)
- [Japanese inbox after a no-results search](states/inbox-empty-ja-1280.jpg)
- [Home under the reduced-motion preference](states/home-reduced-motion-en-375.jpg)
- [Home with JavaScript disabled](states/ssr-hidden-home-en-375.jpg)
- [Inventory with JavaScript disabled](states/ssr-hidden-inventory-en-375.jpg)
- [Machine detail with JavaScript disabled](states/ssr-hidden-detail-en-375.jpg)
- [About transient 320 px overflow from the initial sweep](states/about-en-320.jpg)
- [About graphic on the settled desktop sample](states/about-accent-en-1280.jpg)

[Audit](../AUDIT.md) · [Proposed implementation plan](../PLAN.md)
