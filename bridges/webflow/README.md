# Nexus Bridge for Webflow

A two-part integration that gives Webflow merchants sync + lightweight storefront features from Nexus.

## Architecture

This bridge is split in two because Webflow's platform model splits the capabilities:

1. **Nexus Connect for Webflow** (`connect-app/`) — a Webflow App that handles OAuth, receives webhooks, calls the Data API for outbound sync, and talks to Nexus over HMAC-signed HTTP.
2. **Nexus Storefront Kit** (`storefront-kit/`) — a single vanilla JS bundle the merchant pastes into their Webflow site's footer custom code. Provides behavioral tracking, cart-abandonment polling, order tracking widget, return request widget, and support chat.

Together they cover the inbound (API/webhook) and outbound (storefront) surfaces. Neither half alone is sufficient — Webflow's app model gives API access but not storefront extension; custom code gives storefront extension but not API access.

## What works

- Real-time order sync via `ecomm_new_order`, `ecomm_order_changed` webhooks
- Real-time inventory sync via `ecomm_inventory_changed` + outbound `PATCH /skus`
- Product sync via `collection_item_created` + Data API backfill
- Behavioral tracking via custom-code tracker (page_view, product_view, add_to_cart, scroll depth, session)
- Browser-side cart abandonment detection (polls `Webflow.commerce.cart` every 5s)
- Order tracking page widget (Shadow DOM isolated)
- Return request widget
- Support chat widget

## What does NOT work (honest limitations)

- **COD blocking at checkout** — Webflow provides no checkout extension API. Not possible. Period.
- **Real-time shipping calculation via Nexus** — Webflow has no Carrier Service equivalent.
- **Native cart-abandonment webhook** — Webflow emits no cart/checkout events. We detect browser-side only; if the tab closes, signal dies. Server-side idle-timeout on Nexus side compensates.
- **Live checkout step events** — no platform events. Tracker JS only.
- **Native payment / refund / dispute webhooks** — connect your payment gateway to Nexus separately.
- **Customer registration events** — not in Webflow's webhook catalog.

## Host / runtime assumptions

- `connect-app/` targets Node 20+. Deployable as a Cloudflare Worker (Hono is runtime-agnostic) or standalone Node container. Persistence via Prisma + Postgres or SQLite.
- `storefront-kit/` builds to a single UMD bundle `dist/nexus-webflow.min.js`, ES2018 target. Loaded via `<script async>` from CDN.
- Both halves read configuration from env (`.env`) or `window.NEXUS_CONFIG`. No URLs hardcoded.

## See also

- `NEXUS_BRIDGES_SHOPIFY_WEBFLOW_SPEC.md` — PART B
- `connect-app/README.md` — setup + limitation matrix
- `storefront-kit/README.md` — paste instructions
