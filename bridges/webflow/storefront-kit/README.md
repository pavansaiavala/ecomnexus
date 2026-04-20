# Nexus Storefront Kit (Webflow)

A single vanilla JS bundle the merchant pastes into their Webflow site's
footer code. Provides behavioral tracking, browser-side cart abandonment
detection, order tracking widget, return request widget, and support chat —
the pieces Webflow's platform doesn't let us do from the server side.

## Build

```
npm run build
```

Output: `dist/nexus-webflow.min.js` — UMD, ES2018, minified, targeting all
browsers Webflow officially supports.

## Install (merchant instructions)

1. In Webflow Designer, open **Project Settings -> Custom Code -> Footer Code**.
2. Paste the following, replacing the placeholder values supplied by your
   Nexus dashboard:

   ```html
   <script>
     window.NEXUS_CONFIG = {
       tenantId: "tnt_abc123",
       siteId: "site_xyz789",
       trackingKey: "trk_pubkey_def456",
       apiEndpoint: "https://api.ecomnexus.com"
     };
   </script>
   <script src="https://cdn.ecomnexus.com/storefront-kit/v1/nexus-webflow.min.js" async></script>
   ```

3. Publish your site. The tracker boots automatically on every page.

## Widgets

Place any of these anywhere in the Designer via the HTML Embed element.

```html
<!-- Live order tracking -->
<div data-nexus-widget="order-tracking"></div>

<!-- Return request form -->
<div data-nexus-widget="return-request"></div>
```

Each widget mounts into its own Shadow DOM so Webflow theme CSS cannot bleed
in (and vice versa).

The support chat widget injects itself automatically on every page — no
markup required.

## What it tracks

- `page_view` (every page)
- `product_view` (auto-detected via `[data-commerce-product-id]`)
- `add_to_cart` (via Webflow's `add-to-cart` DOM event)
- `scroll_depth` (25 / 50 / 75 / 100 %)
- `cart_updated` (polls `Webflow.commerce.cart` every 5s)
- `cart_abandoned_browser_signal` (30-minute idle after last cart change)

Events are batched and flushed on a 5s interval, on 20-event boundaries, and
on page hide. Requests use `keepalive: true` so they survive navigation.

## Identity

- `visitor_id` — first-party localStorage UUID, stable across sessions.
- `session_id` — localStorage UUID, rotates after 30 minutes of inactivity.
- No third-party cookies. Ever.

## Consent

The script respects a `nexus-consent=0` cookie (set by the merchant's consent
banner) and pauses all tracking while present. Set `respectConsent: false`
on `NEXUS_CONFIG` to bypass.

## Limitations (honest)

- **Cart abandonment only while the tab is open.** If the customer closes
  the tab, the 30-min idle timer dies. Nexus-side server detection
  compensates: if events stop coming for a cart, Nexus marks abandoned
  after its own timeout.
- **No checkout-step events.** Webflow doesn't expose a checkout event API;
  we cannot observe "added address," "selected shipping," etc.
- **No form-field typing telemetry.** We never read form content — by
  policy and because Webflow's DOM does not guarantee stable field IDs.
- **No COD / payment blocking.** Webflow provides no checkout extension.
  Not possible from client-side JS.
- **Widget styling is minimal by design.** Merchants wanting deeper
  customization should use the Nexus Dashboard theming tools — themes are
  served alongside the widget data and render inside Shadow DOM.

## Size

~20-25KB minified. Loaded `async`, so never blocks render.

## Runtime assumptions

- Browser supports ES2018 (all evergreen browsers + Safari 12+).
- `Webflow.commerce.cart.get()` is present on Ecommerce-enabled sites. On
  non-Ecomm sites the cart watcher silently no-ops.
- `crypto.randomUUID()` used when available; fallback UUID v4 otherwise.
- `localStorage` used for identity; blocked storage (Safari private mode)
  falls back to per-pageload IDs gracefully.
